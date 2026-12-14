#!/usr/bin/env python3
"""Air Draw: Unified Three-Mode Interaction System.
Install:  pip install mediapipe opencv-python numpy wordfreq
Run:      python air_draw.py

RULES

ANYWHERE
  Change mode        Both hands open, fingers up, BACKS to the camera, thumbs
  (Drawing ->        outward, for 1.5s. To change again, lower or turn your
  Keyboard ->        hands, wait about 2s, then repeat.
  Gesture)           Or press M.
  Quit               Press Q.

DRAWING MODE
  Start              Raise hand above the yellow line for 0.6s.
  Draw               Index finger only (thumb does not matter).
  Stop and move      Index + pinky.
  Erase              Index, middle, ring and pinky up (eraser is at the palm).
  Undo               Index, middle, ring up and pinky down, for 1s.
  Pause              Fist or V sign.
  Save + send to AI  Lower hand below the line or out of view for 1s.
  Note               Very small drawings are ignored. Two open palms also
                     count as lowering the hand.

KEYBOARD MODE
  Aim                Index finger straight, middle and ring folded.
  Tap key/suggestion Bend the index finger, straighten it for the next tap.
  Delete repeatedly  Keep the finger bent on DEL.
  Clear all          CLR
  Enter              ENT adds a space and prints the text in the console.
  Capital letter     SHF, then the letter.
  Language/numbers   ENG, Bangla, Bangla numbers keys.
  Back to Drawing    EXIT

GESTURE MODE
  Capture            Raise one or two hands, hold roughly still for 0.8s.
  Retake             Move or change the sign, then hold again (at least 2s
                     after the last capture).
  Send to AI         Lower hands below the line or out of view for 1s.

SHARED TEXT (all modes)
  Single letters join (a, b, c -> abc). Words and sentences get spaces.
  AI results from drawings and gestures are added automatically.
  To correct the text, use DEL or CLR in Keyboard mode.
"""
import argparse
import base64
import json
import math
import os
import queue
import re
import sys
import threading
import time
import unicodedata
import urllib.request
from datetime import datetime
from functools import lru_cache
from pathlib import Path
import cv2
import numpy as np

# ---------------- settings ----------------
LINE_Y = 0.80        # hand-down line (fraction of frame height)
START_HOLD = 0.6     # seconds hand must stay raised to start drawing
END_HOLD = 1.0       # seconds hand must stay down to save/submit
TAIL_TRIM = 0.35     # seconds cut from the end (lowering motion)
MIN_LENGTH = 80      # ignore drawings shorter than this (pixels)
OUT_SIZE = 512       # saved image size
THICKNESS = 10       # line thickness in saved image
GESTURE_HOLD = 1.0   # seconds to hold 3 fingers for undo
ERASE_RADIUS = 45    # eraser size on screen (pixels)
API_URL = "http://localhost:5001/v1"
MAX_TOKENS = 600     # room for models that think before answering
AI_TIMEOUT = 300     # seconds (CPU models can be slow)

# ---------------- keyboard settings ----------------
INDEX_OPEN = 1.15    # dist(0,8)/dist(0,6) above this -> index extended (aiming)
INDEX_CLOSE = 0.98   # dist(0,8)/dist(0,6) below this -> index closed (click)
CLICK_COOLDOWN = 0.18
BUBBLE_MAX = 1.45    # focused key magnification factor
AIM_REWIND = 0.12    # a click uses where you aimed this long before the finger bent
REPEAT_DELAY = 0.6   # keep the finger bent on DEL this long to repeat
REPEAT_EVERY = 0.15
SUGGESTIONS = 4      # words offered above the keyboard
WORDS_FILE = Path(__file__).with_name("keyboard_words.json")   # words learned from you
EXTRA_WORDS = Path(__file__).with_name("words.txt")            # optional, one word per line
LIBRARY_WORDS = 30000    # words taken from the wordfreq library, per language

# ---------------- gesture mode settings ----------------
STABILITY_TOLERANCE = 0.30  # allowed shake, x palm length (higher = more forgiving)
STABILITY_GRACE = 0.3       # a jump shorter than this (tremor, bad detection) is ignored
STABILITY_SMOOTH = 0.15     # seconds of smoothing that removes camera jitter
STABILITY_HOLD = 0.8        # seconds hand must be stable to trigger capture
RECAPTURE_COOLDOWN = 2.0    # seconds between auto-recaptures
CROP_PAD = 1.0              # space around the hands in the picture (x palm length)
SHARP_PAD = 0.55            # distance from the hands that stays sharp (x palm length)
BLUR_AMOUNT = 0.15          # background blur strength (x palm length)

# ---------------- after-drawing line optimisation ----------------
STRAY_FRAC = 0.12    # drop strokes shorter than this fraction of the longest stroke
TRIM_PX = 15         # pixels cut from each stroke end (start/stop flicks, small tails)
SMOOTH_WIN = 5       # moving-average window that removes jitter
CHAIKIN_ITERS = 2    # corner-cutting rounds that make curves round

MODEL = Path(__file__).with_name("hand_landmarker.task")
MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
             "hand_landmarker/float16/1/hand_landmarker.task")
FACE_MODEL = Path(__file__).with_name("blaze_face_short_range.tflite")
FACE_MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/face_detector/"
                  "blaze_face_short_range/float16/1/blaze_face_short_range.tflite")

# ---------------- prompts ----------------
PROMPT = """What is drawn in this image? It can be any thing, or an ENGLISH or BENGALI letter or word.
If it is writing, NAME must be the exact letter or word that is written.
Never give a language name (Bangla, Bengali, English) as the NAME.
Reply in exactly these three lines:
NAME: <the letter, word or thing>
TYPE: ALPHABET or DIFFRENT_THING
CONFIDENCE: LOW or MEDIUM or HIGH"""

GESTURE_PROMPT = """This image shows one or two hands. The background and any face are blurred; ignore them.
What are these hands trying to show? It can be a sign-language sign, a common gesture (thumbs up, OK, victory, heart...) or a shape/animal/object made with the hands (bird, dog, flower...).
Reply in exactly these three lines:
NAME: <the gesture, sign or shape>
TYPE: GESTURE or SIGN or SHAPE
CONFIDENCE: LOW or MEDIUM or HIGH"""

# ---------------- Mode Manager ----------------
MODES = ["DRAWING", "KEYBOARD", "GESTURE"]
SWITCH_HOLD = 1.5      # seconds to hold "Both Hands Back" to switch mode
SWITCH_COOLDOWN = 2.0  # seconds cooldown after switching
SWITCH_GRACE = 0.3     # detection may flicker this long without resetting the hold

def is_back_of_hands(hands, w, h):
    """True when two open, upright hands show their BACKS to the camera.
    In the mirrored view, backs facing the camera means both thumb sides point outward.
    (Landmark depth and left/right labels are not needed.)"""
    if len(hands) != 2:
        return False
    left, right = sorted(hands, key=lambda lm: lm[9].x)
    for lm, side in ((left, -1), (right, 1)):
        def pt(i): return (lm[i].x * w, lm[i].y * h)
        size = math.dist(pt(0), pt(9))
        open_fingers = sum(math.dist(pt(0), pt(t)) > math.dist(pt(0), pt(t - 2)) * 1.1
                           for t in (8, 12, 16, 20))
        upright = pt(9)[1] < pt(0)[1] - size * 0.4
        outward = (pt(5)[0] - pt(17)[0]) * side > size * 0.25
        if not (upright and outward and open_fingers >= 3):
            return False
    return True

# ---------------- Shared text (all modes) ----------------
def is_single_letter(token):
    """One letter/digit, including Bengali letters with vowel signs or conjuncts."""
    bases, joined = 0, False
    for ch in token:
        if ch == "\u09cd":            # hasanta joins the next consonant
            joined = True
        elif unicodedata.category(ch)[0] != "M" and ch not in "\u200c\u200d":
            if not joined:
                bases += 1
            joined = False
    return bases <= 1

class Collector:
    """One text shared by drawing, keyboard and gesture modes."""
    def __init__(self):
        self.clear()

    def clear(self):
        self.text, self.after_word = "", False

    def space(self):
        if self.text and not self.text.endswith(" "):
            self.text += " "
        self.after_word = False

    def backspace(self):
        self.text, self.after_word = self.text[:-1], False

    def current(self):
        """(previous word, half-typed word)"""
        words = self.text.split()
        if not words:
            return "", ""
        if self.text.endswith(" ") or self.after_word or words[-1][-1] in PUNCT:
            return words[-1], ""
        return (words[-2] if len(words) > 1 else ""), words[-1]

    def complete(self, word):
        """A tapped suggestion replaces the half-typed word."""
        prefix = self.current()[1]
        if prefix:
            self.text = self.text[:-len(prefix)]
        elif self.text:
            self.space()
        self.text += word + " "
        self.after_word = False

    def type(self, ch):
        """A key from the on-screen keyboard."""
        if ch == " ":
            self.space()
            return
        if ch in PUNCT and self.text.endswith(" "):     # "hello ." -> "hello."
            self.text, self.after_word = self.text[:-1] + ch, True
            return
        if self.after_word and unicodedata.category(ch)[0] in "LN":
            self.space()
        self.text += ch
        self.after_word = False

    def add(self, token):
        """A result from the AI: a letter joins, a word or sentence gets spaces."""
        token = " ".join(token.strip(" \"'`.<>").split())
        token = re.sub(r"^(?:the )?(?:letter|alphabet|digit|number) ", "", token, flags=re.I).strip(" \"'")
        if not token or token.lower() in ("?", "unknown", "none"):
            return
        if is_single_letter(token):
            if self.after_word:
                self.space()
            self.text += token
            self.after_word = False
        else:
            self.space()
            self.text += token
            self.after_word = True

PUNCT = ".,?!।"

COMMON_EN = """the to and i you a is it of in that for my me we are have this be on with not can what do
your was so but how hello hi yes no please thank thanks sorry good morning night help need want go
going come here there where when why who name water food eat drink home school work today tomorrow
now later time friend family mother father brother sister happy sad fine okay love like know think see
look give take make get call wait stop more some all very much again nice meet doctor hospital money
market phone book read write learn sign language deaf hear speak understand question answer"""

COMMON_BN = """আমি আমার তুমি তোমার আপনি আপনার সে তার আমরা এটা ওটা কি কী কেন কোথায় কখন কে কেমন আছি আছ আছেন আছে
না হ্যাঁ ভালো খুব ধন্যবাদ নমস্কার দয়া করে সাহায্য চাই দরকার যাব যাচ্ছি আসব এসো এখানে সেখানে আজ কাল এখন পরে
সময় বন্ধু পরিবার মা বাবা ভাই বোন জল খাবার খাব বাড়ি স্কুল কাজ নাম ডাক্তার হাসপাতাল টাকা বাজার ফোন বই পড়া লেখা
ভাষা বুঝি বুঝতে পারছি পারি করো করুন করছি হবে হয়েছে এবং কিন্তু আর একটু অনেক"""

PHRASES = ["how are you", "what is your name", "my name is", "i am fine", "thank you very much",
           "good morning", "good night", "i need help", "i want water", "where are you",
           "আমি ভালো আছি", "তুমি কেমন আছ", "আপনি কেমন আছেন", "আমার নাম", "আপনার নাম কি", "সাহায্য করুন"]

def is_bengali(word):
    return any("\u0980" <= c <= "\u09ff" for c in word)

def library_words():
    """Most frequent English and Bengali words from wordfreq, most common first."""
    try:
        from wordfreq import top_n_list
    except ImportError:
        print("For many more suggestions:  pip install wordfreq")
        return []
    return [w for lang in ("en", "bn") for w in top_n_list(lang, LIBRARY_WORDS)
            if not any(c.isdigit() for c in w)]

def nfc(word):
    """One spelling for Bengali letters that have two Unicode forms."""
    return unicodedata.normalize("NFC", word)

class Suggester:
    """Offline word completion and next-word prediction that learns from you."""
    def __init__(self, path=WORDS_FILE):
        self.path = Path(path) if path else None
        words = (COMMON_EN + " " + COMMON_BN).split()
        if EXTRA_WORDS.exists():
            words += EXTRA_WORDS.read_text(encoding="utf-8").split()
        words = [nfc(w) for w in words + library_words()]
        self.base = {w: i for i, w in reversed(list(enumerate(words)))}   # word -> rank
        self.cache = {}
        self.seed = {}
        for phrase in PHRASES:
            parts = phrase.split()
            for a, b in zip(parts, parts[1:]):
                self.seed.setdefault(nfc(a), []).append(nfc(b))
        self.count, self.follow = {}, {}
        try:
            data = json.loads(self.path.read_text(encoding="utf-8"))
            self.count, self.follow = data["words"], data["next"]
        except (OSError, ValueError, KeyError, AttributeError):
            pass

    def learn(self, prev, word):
        word, prev = nfc(word.strip(PUNCT).lower()), nfc(prev.strip(PUNCT).lower())
        if len(word) < 2 or word.isdigit():
            return
        self.cache.clear()
        self.count[word] = self.count.get(word, 0) + 1
        if prev:
            after = self.follow.setdefault(prev, {})
            after[word] = after.get(word, 0) + 1
        if self.path:
            try:
                self.path.write_text(json.dumps({"words": self.count, "next": self.follow},
                                                ensure_ascii=False), encoding="utf-8")
            except OSError as e:
                print("Could not save words:", e)

    def suggest(self, prev, prefix, bengali, n=SUGGESTIONS):
        key, low = nfc(prev.strip(PUNCT).lower()), nfc(prefix.lower())
        cached = (key, prefix, bengali, n)          # this runs every video frame
        if cached in self.cache:
            return self.cache[cached]
        if low:
            bengali = is_bengali(low)
        after = self.follow.get(key, {})
        seeded = self.seed.get(key, [])
        pool = set(self.base) | set(self.count) | set(seeded)
        found = [w for w in pool if is_bengali(w) == bengali and w.startswith(low) and w != low]
        found.sort(key=lambda w: (-after.get(w, 0), w not in seeded, -self.count.get(w, 0),
                                  self.base.get(w, 10**6), w))
        found = found[:n]
        if prefix[:1].isupper():
            found = [w[:1].upper() + w[1:] for w in found]
        found = ["I" if w == "i" else w for w in found]
        self.cache[cached] = found
        return found

def answer_name(answer):
    """The NAME line of an AI answer, or "" for errors."""
    m = re.search(r"^NAME: (.*?)(?:\s+\(\d+s\))?$", answer, flags=re.M)
    return m.group(1) if m else ""

# ---------------- Core Classes ----------------
class AirDraw:
    """Start / draw / end logic for Drawing Mode."""
    def __init__(self):
        self.strokes = []
        self.history = []
        self.pause()

    def pause(self):
        self.active = False
        self.gesture, self.candidate, self.votes = "idle", "idle", 0
        self.smooth = None
        self.up_since = self.down_since = self.gesture_since = None
        self.fired = False

    def remember(self):
        self.history = self.history[-49:] + [[list(s) for s in self.strokes]]

    def erase(self, centre):
        kept = []
        for stroke in self.strokes:
            part = []
            for p in stroke:
                if math.dist(p[:2], centre) > ERASE_RADIUS:
                    part.append(p)
                else:
                    kept.append(part)
                    part = []
            kept.append(part)
        self.strokes = [s for s in kept if len(s) > 1]

    def update(self, tip, palm, gesture, raised, now):
        if not self.active:
            if not raised:
                self.up_since = None
            elif self.up_since is None:
                self.up_since = now
            elif now - self.up_since >= START_HOLD:
                self.pause()
                self.active = True
            return None

        if not raised:
            self.gesture, self.smooth, self.votes = "idle", None, 0
            self.gesture_since = None
            if self.down_since is None:
                self.down_since = now
            elif now - self.down_since >= END_HOLD:
                cutoff = self.down_since - TAIL_TRIM
                trimmed = [[p for p in s if p[2] <= cutoff] for s in self.strokes]
                self.strokes = [s for s in trimmed if s]
                self.pause()
                done, self.strokes, self.history = self.strokes, [], []
                return done or None
            return None

        self.down_since = None
        self.votes = self.votes + 1 if gesture == self.candidate else 1
        self.candidate = gesture
        changed = False
        if self.votes >= 3 and gesture != self.gesture:
            self.gesture, changed = gesture, True
            self.gesture_since, self.fired = now, False

        if self.smooth is None:
            self.smooth = tip
        else:
            a = min(0.85, 0.25 + math.dist(tip, self.smooth) / 80)
            self.smooth = tuple(s + a * (t - s) for s, t in zip(self.smooth, tip))

        if self.gesture == "draw":
            if changed or not self.strokes:
                self.remember()
                self.strokes.append([])
            self.strokes[-1].append((*self.smooth, now))
        elif self.gesture == "erase":
            if changed:
                self.remember()
            self.erase(palm)
        elif self.gesture == "undo" and not self.fired:
            if now - self.gesture_since >= GESTURE_HOLD:
                self.fired = True
                if self.history:
                    self.strokes = self.history.pop()
        return None

class GestureCapture:
    """Hold roughly still to capture, then lower the hand (or remove it) to submit."""
    def __init__(self):
        self.reset()

    def reset(self):
        self.unsettle()
        self.down_since = self.capture = None
        self.capture_time = 0.0

    def unsettle(self):
        self.smooth = self.anchor = self.stable_since = self.away_since = None
        self.last_time = 0.0
        self.taken = False      # this pose has already been captured

    def steady(self, hands, now):
        """Compare all landmarks with where the pose started; small shake is fine."""
        hands = sorted(hands, key=lambda lm: lm[0].x)
        pts = np.array([(p.x, p.y) for lm in hands for p in lm])
        palm = max(math.dist((lm[0].x, lm[0].y), (lm[9].x, lm[9].y)) for lm in hands)
        if self.smooth is None or self.smooth.shape != pts.shape:
            self.smooth = pts
        else:
            a = min(1.0, (now - self.last_time) / STABILITY_SMOOTH)
            self.smooth = self.smooth + a * (pts - self.smooth)
        self.last_time = now
        if self.anchor is not None and self.anchor.shape == pts.shape:
            drift = np.linalg.norm(self.smooth - self.anchor, axis=1).mean()
            if drift <= palm * STABILITY_TOLERANCE:
                self.away_since = None
                return
        if self.anchor is not None:
            if self.away_since is None:
                self.away_since = now
            if now - self.away_since < STABILITY_GRACE:
                return
        # really moved (or just appeared): start again from here
        self.anchor, self.stable_since = self.smooth, now
        self.away_since, self.taken = None, False

    def update(self, hands, now):
        """Returns "capture", "submit" or None. The caller sets self.capture."""
        down = all(lm[9].y > LINE_Y for lm in hands)   # also True with no hands
        if down:
            self.unsettle()
            if self.capture is None:
                self.down_since = None
            elif self.down_since is None:
                self.down_since = now
            elif now - self.down_since >= END_HOLD:
                self.down_since = None
                return "submit"
            return None

        self.down_since = None
        self.steady(hands, now)
        if (not self.taken and self.away_since is None
                and now - self.stable_since >= STABILITY_HOLD
                and (self.capture is None or now - self.capture_time > RECAPTURE_COOLDOWN)):
            self.taken, self.capture_time = True, now
            return "capture"
        return None

# ---------------- Drawing Utilities ----------------
def path_len(s):
    return sum(math.dist(a[:2], b[:2]) for a, b in zip(s, s[1:]))

def stroke_length(strokes):
    return sum(path_len(s) for s in strokes)

def trim_ends(s, px):
    i, acc = 0, 0.0
    while i + 1 < len(s) and acc < px:
        acc += math.dist(s[i][:2], s[i + 1][:2]); i += 1
    j, acc = len(s) - 1, 0.0
    while j - 1 > i and acc < px:
        acc += math.dist(s[j][:2], s[j - 1][:2]); j -= 1
    return s[i:j + 1]

def moving_avg(p, win):
    if len(p) < 3 or win < 2:
        return p
    h, out = win // 2, []
    for i in range(len(p)):
        seg = p[max(0, i - h):min(len(p), i + h + 1)]
        out.append((sum(q[0] for q in seg) / len(seg),
                    sum(q[1] for q in seg) / len(seg)))
    out[0], out[-1] = p[0], p[-1]
    return out

def chaikin(p, iters):
    for _ in range(iters):
        q = [p[0]]
        for a, b in zip(p, p[1:]):
            q.append((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]))
            q.append((0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))
        q.append(p[-1])
        p = q
    return p

def optimize(strokes):
    ss = [s for s in strokes if len(s) > 1]
    if not ss:
        return []
    longest = max(path_len(s) for s in ss)
    ss = [s for s in ss if path_len(s) >= longest * STRAY_FRAC]
    ss = [trim_ends(s, TRIM_PX) for s in ss]
    ss = [chaikin(moving_avg([p[:2] for p in s], SMOOTH_WIN), CHAIKIN_ITERS) for s in ss]
    return [s for s in ss if len(s) > 1]

def render(strokes):
    pts = np.array([p[:2] for s in strokes for p in s], dtype=float)
    lo, hi = pts.min(axis=0), pts.max(axis=0)
    scale = OUT_SIZE * 0.8 / max(*(hi - lo), 1)
    offset = OUT_SIZE / 2 - (lo + hi) / 2 * scale
    big = np.full((OUT_SIZE * 2, OUT_SIZE * 2), 255, np.uint8)
    for s in strokes:
        line = ((np.array([p[:2] for p in s]) * scale + offset) * 2).astype(np.int32)
        if len(line) == 1:
            cv2.circle(big, tuple(map(int, line[0])), THICKNESS, 0, -1, cv2.LINE_AA)
        else:
            cv2.polylines(big, [line], False, 0, THICKNESS * 2, cv2.LINE_AA)
    return cv2.resize(big, (OUT_SIZE, OUT_SIZE), interpolation=cv2.INTER_AREA)

def hand_only_crop(frame, landmarks, faces=()):
    """One wide crop around all hands. Near and between the hands stays sharp,
    the background is blurred, and faces (x, y, width, height) are blurred heavily."""
    h, w = frame.shape[:2]
    hands = [np.array([(p.x * w, p.y * h) for p in lm], np.float32) for lm in landmarks]
    if not hands:
        return None
    pts = np.concatenate(hands).astype(np.int32)
    size = max(float(np.linalg.norm(q[9] - q[0])) for q in hands)   # palm length
    pad = int(size * CROP_PAD)
    x1, y1 = np.maximum(pts.min(axis=0) - pad, 0)
    x2, y2 = np.minimum(pts.max(axis=0) + pad, (w, h))
    if x2 - x1 < 40 or y2 - y1 < 40:
        return None
    crop = frame[y1:y2, x1:x2].copy()
    # one outline around ALL hands, so the space between two hands is kept too
    mask = np.zeros(crop.shape[:2], np.uint8)
    cv2.fillConvexPoly(mask, cv2.convexHull(pts - np.array((x1, y1), np.int32)), 255)
    # sharp up to SHARP_PAD from the hands, then fade smoothly into the blur
    dist = cv2.distanceTransform(255 - mask, cv2.DIST_L2, 5)
    fade = max(size * 0.3, 1.0)
    keep = np.clip(1 - (dist - size * SHARP_PAD) / fade, 0, 1)[..., None]
    blur = cv2.GaussianBlur(crop, (0, 0), max(size * BLUR_AMOUNT, 1.0))
    out = (crop * keep + blur * (1 - keep)).astype(np.uint8)
    if not len(faces):
        return out
    # the hands themselves are never blurred, even in front of a face
    skin = np.zeros(crop.shape[:2], np.uint8)
    for q in hands:
        cv2.fillConvexPoly(skin, cv2.convexHull(q.astype(np.int32) - np.array((x1, y1), np.int32)), 255)
    grow = max(3, int(size * 0.15)) | 1
    skin = cv2.dilate(skin, np.ones((grow, grow), np.uint8))
    for fx, fy, fw, fh in faces:
        centre = (int(fx + fw / 2 - x1), int(fy + fh * 0.4 - y1))
        area = np.zeros_like(skin)
        cv2.ellipse(area, centre, (int(fw * 0.75), int(fh * 0.9)), 0, 0, 360, 255, -1)
        rows, cols = np.nonzero(area)
        if not len(rows):
            continue
        box = (slice(rows.min(), rows.max() + 1), slice(cols.min(), cols.max() + 1))
        # shrink to a few pixels and enlarge again: no facial detail survives
        tiny = cv2.resize(crop[box], (6, 6), interpolation=cv2.INTER_AREA)
        soft = cv2.resize(tiny, (area[box].shape[1], area[box].shape[0]), interpolation=cv2.INTER_CUBIC)
        hide = (area[box] > 0) & (skin[box] == 0)
        out[box][hide] = soft[hide]
    return out

# ---------------- AI & Text Utilities ----------------
def clean_answer(reply):
    reply = re.sub(r"<think>.*?(</think>|$)", "", reply, flags=re.S)
    reply = re.sub(r"<\|channel>thought.*?(<channel\|>|$)", "", reply, flags=re.S)
    reply = reply.split("</think>")[-1].split("<channel|>")[-1]
    reply = reply.replace("*", "")
    if not re.search(r"NAME\s*:", reply, flags=re.I):
        first = re.split(r"(?:TYPE|CONFIDENCE)\s*:", reply, flags=re.I)[0].strip("\n|,")
        if first and first != reply.strip():
            reply = "NAME: " + reply.lstrip()
    found = []
    for key in ("NAME", "TYPE", "CONFIDENCE"):
        m = re.search(key + r"\s*:[ \t]*\n?[ \t]*(.*?)(?=\s*(?:\||,)?\s*(?:TYPE|CONFIDENCE)\s*:|\n|$)",
                      reply, flags=re.I)
        if m and m.group(1).strip():
            found.append(f"{key}: {m.group(1).strip()[:60]}")
    return "\n".join(found) if found else " ".join(reply.split())[:70]

def windows_mask(msg, size):
    import ctypes as C
    from ctypes import wintypes as W
    gdi, user = C.WinDLL("gdi32"), C.WinDLL("user32")
    def declare(fn, res, *args): fn.restype, fn.argtypes = res, args
    declare(gdi.CreateCompatibleDC, W.HDC, W.HDC)
    declare(gdi.CreateFontW, W.HFONT, *[C.c_int] * 5, *[W.DWORD] * 8, W.LPCWSTR)
    declare(gdi.SelectObject, W.HGDIOBJ, W.HDC, W.HGDIOBJ)
    declare(gdi.CreateDIBSection, W.HBITMAP, W.HDC, C.c_void_p, W.UINT, C.POINTER(C.c_void_p), W.HANDLE, W.DWORD)
    declare(gdi.SetTextColor, W.DWORD, W.HDC, W.DWORD)
    declare(gdi.SetBkMode, C.c_int, W.HDC, C.c_int)
    declare(gdi.DeleteObject, W.BOOL, W.HGDIOBJ)
    declare(gdi.DeleteDC, W.BOOL, W.HDC)
    declare(user.DrawTextW, C.c_int, W.HDC, W.LPCWSTR, C.c_int, C.POINTER(W.RECT), W.UINT)
    class Header(C.Structure):
        _fields_ = [("size", W.DWORD), ("width", W.LONG), ("height", W.LONG),
                    ("planes", W.WORD), ("bits", W.WORD), ("compression", W.DWORD), ("rest", W.DWORD * 5)]
    dc = gdi.CreateCompatibleDC(None)
    font = gdi.CreateFontW(-size, 0, 0, 0, 700, 0, 0, 0, 1, 0, 0, 4, 0, "Nirmala UI")
    old_font = gdi.SelectObject(dc, font)
    flags = 0x20 | 0x800
    rect = W.RECT()
    user.DrawTextW(dc, msg, -1, C.byref(rect), flags | 0x400)
    w, h = max(rect.right, 1) + 4, max(rect.bottom, 1)
    header = Header(C.sizeof(Header), w, -h, 1, 32, 0)
    bits = C.c_void_p()
    bitmap = gdi.CreateDIBSection(dc, C.byref(header), 0, C.byref(bits), None, 0)
    old_bitmap = gdi.SelectObject(dc, bitmap)
    gdi.SetTextColor(dc, 0xFFFFFF)
    gdi.SetBkMode(dc, 1)
    user.DrawTextW(dc, msg, -1, C.byref(W.RECT(0, 0, w, h)), flags)
    gdi.GdiFlush()
    pixels = C.cast(bits, C.POINTER(C.c_uint8))
    mask = np.ctypeslib.as_array(pixels, (h, w, 4))[:, :, 1].copy()
    gdi.SelectObject(dc, old_bitmap)
    gdi.SelectObject(dc, old_font)
    gdi.DeleteObject(bitmap)
    gdi.DeleteObject(font)
    gdi.DeleteDC(dc)
    return mask

def pillow_mask(msg, size):
    from PIL import Image, ImageDraw, ImageFont
    for name in ("NotoSansBengali-Regular.ttf", "Lohit-Bengali.ttf", "Bangla Sangam MN.ttc", "FreeSans.ttf", "DejaVuSans.ttf"):
        try:
            font = ImageFont.truetype(name, size)
            break
        except OSError:
            pass
    else:
        font = ImageFont.load_default(size)
    left, top, right, bottom = font.getbbox(msg)
    w = max(right - min(0, left), 1) + 4
    h = max(bottom - min(0, top), 1) + 4
    img = Image.new("L", (w, h), 0)
    ImageDraw.Draw(img).text((-min(0, left), -min(0, top)), msg, fill=255, font=font)
    return np.array(img)

@lru_cache(maxsize=1024)
def text_mask(msg, size):
    return windows_mask(msg, size) if os.name == "nt" else pillow_mask(msg, size)

def unicode_text(img, msg, x, y, color, size):
    if not msg: return
    mask = text_mask(msg, size)
    ih, iw = img.shape[:2]
    mh, mw = mask.shape[:2]
    for dx, dy, c in ((2, 2, (0, 0, 0)), (0, 0, color)):
        x1, y1 = max(0, x + dx), max(0, y + dy)
        x2, y2 = min(iw, x + dx + mw), min(ih, y + dy + mh)
        if x1 >= x2 or y1 >= y2: continue
        mx1, my1 = x1 - (x + dx), y1 - (y + dy)
        mx2, my2 = mx1 + (x2 - x1), my1 + (y2 - y1)
        area = img[y1:y2, x1:x2]
        a = mask[my1:my2, mx1:mx2, None] / 255.0
        area[:] = (area * (1 - a) + np.array(c) * a).astype(np.uint8)

def fit_tail(msg, size, width):
    """Keep the newest part of a long line (auto-scroll)."""
    while len(msg) > 1 and text_mask(msg, size).shape[1] > width:
        msg = msg[1:]
    return msg

def draw_answer(img, answer, y=135):
    fields = dict(re.findall(r"^(NAME|TYPE|CONFIDENCE): (.*)$", answer, flags=re.M))
    if not fields:
        unicode_text(img, f"AI: {answer}", 10, y - 20, (255, 255, 255), 26)
        return
    level = fields.get("CONFIDENCE", "").upper()
    color, bars = (255, 255, 255), 0
    for word, c, n in (("HIGH", (0, 220, 0), 3), ("MED", (0, 215, 255), 2), ("LOW", (0, 0, 255), 1)):
        if level.startswith(word): color, bars = c, n
    unicode_text(img, fields.get("NAME", "?"), 10, y - 32, color, 46)
    for i in range(3):
        x = 10 + i * 34
        cv2.rectangle(img, (x, y + 24), (x + 28, y + 36), color if i < bars else (90, 90, 90), -1)
    text(img, fields.get("TYPE", ""), (10, y + 66), (255, 255, 255), 0.7)

def image_part(path):
    data = base64.b64encode(path.read_bytes()).decode()
    return {"type": "image_url", "image_url": {"url": "data:image/png;base64," + data}}

class Identifier:
    def __init__(self, url):
        self.url = url.rstrip("/")
        self.model = None
        self.jobs, self.results = queue.Queue(), queue.Queue()
        self.pending = 0
        threading.Thread(target=self.work, daemon=True).start()

    def call(self, route, body=None, timeout=AI_TIMEOUT):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(self.url + route, data, {"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)

    def find_model(self):
        self.model = self.call("/models", timeout=5)["data"][0]["id"]
        print("AI model:", self.model)

    def ask(self, path, prompt=PROMPT):
        if self.model is None: self.find_model()
        reply = self.call("/chat/completions", {
            "model": self.model, "max_tokens": MAX_TOKENS, "temperature": 0.2,
            "messages": [{"role": "user", "content": [{"type": "text", "text": prompt}, image_part(path)]}]})
        return clean_answer(reply["choices"][0]["message"]["content"] or "")

    def submit(self, path, prompt=PROMPT):
        self.pending += 1
        self.jobs.put((path, prompt))

    def work(self):
        try: self.find_model()
        except Exception as e: print(f"AI server not reachable at {self.url}: {e}")
        while True:
            path, prompt = self.jobs.get()
            start = time.monotonic()
            try:
                answer = self.ask(path, prompt) or "no answer (raise MAX_TOKENS)"
                if path.exists(): path.with_suffix(".txt").write_text(answer, encoding="utf-8")
                answer += f"  ({time.monotonic() - start:.0f}s)"
            except Exception as e: answer = f"error: {e}"[:70]
            self.results.put(answer)

# ---------------- Hand Tracking ----------------
def read_hand(lm, w, h):
    def pt(i): return (lm[i].x * w, lm[i].y * h)
    def extended(tip, pip): return math.dist(pt(0), pt(tip)) > math.dist(pt(0), pt(pip)) * 1.15
    index, middle = extended(8, 6), extended(12, 10)
    ring, pinky = extended(16, 14), extended(20, 18)
    if index and middle and ring and pinky: gesture = "erase"
    elif index and middle and ring: gesture = "undo"
    elif pinky and not middle: gesture = "move"      # pinky up = stop drawing
    elif index and not middle: gesture = "draw"      # thumb position is ignored
    else: gesture = "idle"
    return pt(8), pt(9), gesture, pt(8)[1] < h * LINE_Y

def read_keyboard_hand(lm, w, h):
    def pt(i): return (lm[i].x * w, lm[i].y * h)
    ratio = math.dist(pt(0), pt(8)) / max(math.dist(pt(0), pt(6)), 1e-5)
    middle = math.dist(pt(0), pt(12)) > math.dist(pt(0), pt(10)) * 1.15
    ring = math.dist(pt(0), pt(16)) > math.dist(pt(0), pt(14)) * 1.15
    return pt(8), ratio, (not middle and not ring)

def text(img, msg, pos, color=(255, 255, 255), size=0.7):
    cv2.putText(img, msg, pos, cv2.FONT_HERSHEY_SIMPLEX, size, (0, 0, 0), 4, cv2.LINE_AA)
    cv2.putText(img, msg, pos, cv2.FONT_HERSHEY_SIMPLEX, size, color, 2, cv2.LINE_AA)

# ---------------- Keyboard ----------------
class VirtualKeyboard:
    CONTROL_ROW = [
        ("ENG", "__MODE_ENG__", 1.15), ("বাংলা", "__MODE_BN__", 1.15),
        ("১২৩", "__MODE_BN_NUM__", 1.15), ("SPACE", " ", 2.3),
        ("DEL", "__BKSP__", 1.15), ("CLR", "__CLR__", 1.0),
        ("ENT", "__ENTER__", 1.05), ("EXIT", "__EXIT__", 1.05),
    ]
    def __init__(self, collector, suggester):
        self.collector = collector
        self.suggester = suggester
        self.words = []
        self.trail = []          # recent aim positions
        self.repeat_at = None
        self.mode = "ENG"
        self.shift = False
        self.smooth = None
        self.aim_locked = False
        self.armed = False
        self.click_cooldown = 0.0
        self.hovered_id = None
        self.flash_id = None
        self.flash_until = 0.0
        self.exit_requested = False

    def reset_hover(self):
        self.smooth = None; self.aim_locked = False; self.armed = False; self.hovered_id = None
        self.trail, self.repeat_at = [], None

    def rows(self):
        if self.mode == "ENG":
            r1 = list("QWERTYUIOP" if self.shift else "qwertyuiop")
            r2 = list("ASDFGHJKL" if self.shift else "asdfghjkl") + ["-"]
            r3 = list("ZXCVBNM" if self.shift else "zxcvbnm")
            return [[(c, c, 1.0) for c in "1234567890"], [(c, c, 1.0) for c in r1],
                    [(c, c, 1.0) for c in r2],
                    [("SHF", "__SHIFT__", 1.4)] + [(c, c, 1.0) for c in r3] + [(".", ".", 1.0), (",", ",", 1.0)],
                    self.CONTROL_ROW]
        if self.mode == "BN":
            return [[(c, c, 1.0) for c in "অআইঈউঊঋএঐওঔংঃঁ"], [(c, c, 1.0) for c in "ািীুূৃেৈোৌ্ৎ।,"],
                    [(c, c, 1.0) for c in "কখগঘঙচছজঝঞটঠডঢ"], [(c, c, 1.0) for c in "ণতথদধনপফবভমযরল"],
                    [(c, c, 1.0) for c in "শষসহড়ঢ়য়.?"], self.CONTROL_ROW]
        return [[(c, c, 1.0) for c in "১২৩৪৫"], [(c, c, 1.0) for c in "৬৭৮৯০"],
                [(c, c, 1.0) for c in "+-×÷=.,।"], self.CONTROL_ROW]

    def layout_keys(self, w, h):
        kx1, kx2 = int(w * 0.12), int(w * 0.88)
        ky1, ky2 = int(h * 0.32), int(h * 0.83)
        rows = self.rows()
        pad = max(3, int(min(w, h) * 0.005))
        n_rows = len(rows)
        row_h = (ky2 - ky1 - pad * (n_rows + 1)) / n_rows
        keys = []
        for r_idx, row in enumerate(rows):
            y1 = int(ky1 + pad + r_idx * (row_h + pad)); y2 = int(y1 + row_h)
            total_w = sum(item[2] for item in row)
            avail_w = (kx2 - kx1) - pad * (len(row) + 1)
            cx = float(kx1 + pad)
            for c_idx, (label, action, weight) in enumerate(row):
                kw = avail_w * (weight / total_w)
                x1, x2 = int(cx), int(cx + kw); cx += kw + pad
                keys.append(((self.mode, r_idx, c_idx, label), label, action, (x1, y1, x2, y2)))
        # suggestion row
        prev, prefix = self.collector.current()
        self.words = self.suggester.suggest(prev, prefix, self.mode != "ENG")
        sw = (kx2 - kx1 - pad * (SUGGESTIONS - 1)) / SUGGESTIONS
        for i, word in enumerate(self.words):
            x1 = int(kx1 + i * (sw + pad))
            keys.append((("SUG", i), word, f"__SUG__{word}",
                         (x1, int(h * 0.24), int(x1 + sw), int(h * 0.305))))
        return (kx1, ky1, kx2, ky2), keys

    def finish_word(self):
        prev, word = self.collector.current()
        if word:
            self.suggester.learn(prev, word)

    def trigger(self, action):
        if action == "__MODE_ENG__": self.mode = "ENG"
        elif action == "__MODE_BN__": self.mode = "BN"
        elif action == "__MODE_BN_NUM__": self.mode = "BN_NUM"
        elif action == "__SHIFT__": self.shift = not self.shift
        elif action == "__BKSP__": self.collector.backspace()
        elif action == "__CLR__": self.collector.clear()
        elif action == "__ENTER__":
            self.finish_word(); print("TEXT:", self.collector.text); self.collector.space()
        elif action == "__EXIT__": self.exit_requested = True
        elif action.startswith("__SUG__"):
            word = action[len("__SUG__"):]
            self.suggester.learn(self.collector.current()[0], word)
            self.collector.complete(word)
        else:
            if action == " " or action in PUNCT: self.finish_word()
            self.collector.type(action)
            self.shift = False          # shift lasts for one key

    def key_at(self, pos, w, h):
        for key_id, _, action, (x1, y1, x2, y2) in self.layout_keys(w, h)[1]:
            if x1 <= pos[0] <= x2 and y1 <= pos[1] <= y2:
                return key_id, action
        return None

    def update(self, kb_hand, w, h, now):
        if kb_hand is None or not kb_hand[2]:
            if kb_hand is None: self.smooth = None
            self.hovered_id = None; self.aim_locked = False; self.armed = False
            self.trail, self.repeat_at = [], None
            return
        tip, ratio, _ = kb_hand
        if ratio >= INDEX_OPEN:                      # aiming
            self.aim_locked, self.armed, self.repeat_at = False, True, None
            if self.smooth is None: self.smooth = tip
            else:
                a = min(0.75, 0.22 + math.dist(tip, self.smooth) / 70)
                self.smooth = tuple(s + a * (t - s) for s, t in zip(self.smooth, tip))
            self.trail = [p for p in self.trail if now - p[0] <= 0.5] + [(now, self.smooth)]
        else:                                        # bending: freeze the aim
            if not self.aim_locked and self.trail:
                older = [pos for t, pos in self.trail if now - t >= AIM_REWIND]
                self.smooth = older[-1] if older else self.trail[0][1]
            self.aim_locked = True
        if self.smooth is None: return
        hit = self.key_at(self.smooth, w, h)
        self.hovered_id = hit[0] if hit else None
        if not (hit and self.aim_locked and ratio <= INDEX_CLOSE):
            return
        if self.armed and now >= self.click_cooldown:
            self.armed = False
            self.repeat_at = now + REPEAT_DELAY if hit[1] == "__BKSP__" else None
        elif self.repeat_at is not None and now >= self.repeat_at and hit[1] == "__BKSP__":
            self.repeat_at = now + REPEAT_EVERY
        else:
            return
        self.trigger(hit[1])
        self.flash_id = hit[0]; self.flash_until = now + 0.28
        self.click_cooldown = now + CLICK_COOLDOWN

    def draw(self, frame, now):
        h, w = frame.shape[:2]
        tx1, ty1, tx2, ty2 = int(w * 0.12), int(h * 0.145), int(w * 0.88), int(h * 0.23)
        panel_rect, keys = self.layout_keys(w, h)
        kx1, ky1, kx2, ky2 = panel_rect
        bubble_r = min(kx2 - kx1, ky2 - ky1) * 0.30
        key_scales = []
        for item in keys:
            key_id, _, _, (x1, y1, x2, y2) = item
            scale = 1.0
            if self.smooth is not None:
                cx, cy = (x1 + x2) * 0.5, (y1 + y2) * 0.5
                d = math.dist(self.smooth, (cx, cy))
                if key_id == self.hovered_id: scale = BUBBLE_MAX
                elif d < bubble_r:
                    t = 0.5 * (1.0 + math.cos(math.pi * d / bubble_r))
                    scale = 1.0 + (BUBBLE_MAX - 1.15) * t
            key_scales.append((scale, item))

        overlay = frame.copy()
        cv2.rectangle(overlay, (tx1, ty1), (tx2, ty2), (18, 22, 30), -1)
        cv2.rectangle(overlay, (kx1, ky1), (kx2, ky2), (18, 22, 30), -1)
        active_mode_action = {"ENG": "__MODE_ENG__", "BN": "__MODE_BN__", "BN_NUM": "__MODE_BN_NUM__"}[self.mode]
        for scale, (key_id, _, action, (x1, y1, x2, y2)) in key_scales:
            if scale > 1.02: continue
            if now < self.flash_until and key_id == self.flash_id: fill = (0, 195, 85)
            elif action == active_mode_action or (action == "__SHIFT__" and self.shift): fill = (160, 110, 20)
            elif action == "__EXIT__": fill = (40, 40, 140)
            else: fill = (48, 54, 68)
            cv2.rectangle(overlay, (x1, y1), (x2, y2), fill, -1)
        cv2.addWeighted(overlay, 0.55, frame, 0.45, 0, frame)

        cv2.rectangle(frame, (tx1, ty1), (tx2, ty2), (0, 210, 255), 2)
        cv2.rectangle(frame, (kx1, ky1), (kx2, ky2), (130, 160, 190), 1)
        mode_name = {"ENG": "ENG + 123", "BN": "বাংলা", "BN_NUM": "বাংলা ১২৩"}[self.mode]
        unicode_text(frame, f"{mode_name}  |  aim with index, bend to tap  |  hold on DEL to repeat",
                     kx1, ky2 + 6, (0, 220, 255), max(16, int(h * 0.025)))

        font_sz = max(20, int(h * 0.04))
        disp = fit_tail(self.collector.text + "|", font_sz, (tx2 - tx1) - 28)
        unicode_text(frame, disp, tx1 + 14, ty1 + 10, (255, 255, 255), font_sz)

        for scale, (key_id, label, action, (x1, y1, x2, y2)) in key_scales:
            if scale > 1.02: continue
            cv2.rectangle(frame, (x1, y1), (x2, y2), (140, 155, 175), 1)
            kh, kw = y2 - y1, x2 - x1
            ksz = max(12, min(int(kh * (0.38 if action.startswith("__") or action == " " else 0.55)),
                              int(kw * (0.28 if action.startswith("__") or action == " " else 0.58))))
            mask = text_mask(label, ksz); mh, mw = mask.shape[:2]
            if action.startswith("__SUG__"):          # words get a bigger font
                ksz = max(14, int(kh * 0.55))
                mask = text_mask(label, ksz); mh, mw = mask.shape[:2]
            unicode_text(frame, label, x1 + (kw - mw) // 2, y1 + (kh - mh) // 2, (255, 255, 255), ksz)

        bubbled = [item for item in key_scales if item[0] > 1.02]
        bubbled.sort(key=lambda item: (item[0], item[1][0] == self.hovered_id))
        for scale, (key_id, label, action, (x1, y1, x2, y2)) in bubbled:
            is_hover = key_id == self.hovered_id
            cx, cy = (x1 + x2) * 0.5, (y1 + y2) * 0.5
            nw, nh = (x2 - x1) * scale, (y2 - y1) * scale
            bx1 = max(0, int(cx - nw * 0.5)); by1 = max(0, int(cy - nh * 0.5))
            bx2 = min(w, int(cx + nw * 0.5)); by2 = min(h, int(cy + nh * 0.5))
            if bx1 >= bx2 or by1 >= by2: continue
            if now < self.flash_until and key_id == self.flash_id: fill = (0, 210, 90)
            elif is_hover: fill = (95, 115, 145) if not self.aim_locked else (60, 130, 140)
            elif action == active_mode_action or (action == "__SHIFT__" and self.shift): fill = (160, 110, 20)
            elif action == "__EXIT__": fill = (50, 50, 155)
            else: fill = (62, 70, 88)
            roi = frame[by1:by2, bx1:bx2]
            alpha = 0.86 if is_hover else 0.72
            patch = np.full_like(roi, fill)
            cv2.addWeighted(patch, alpha, roi, 1.0 - alpha, 0, roi)
            border_c = (0, 255, 200) if is_hover else (180, 200, 220)
            cv2.rectangle(frame, (bx1, by1), (bx2, by2), border_c, 3 if is_hover else 1)
            bkw, bkh = bx2 - bx1, by2 - by1
            ksz = max(14, min(int(bkh * (0.38 if action.startswith("__") or action == " " else 0.58)),
                              int(bkw * (0.30 if action.startswith("__") or action == " " else 0.60))))
            mask = text_mask(label, ksz); mh, mw = mask.shape[:2]
            unicode_text(frame, label, bx1 + (bkw - mw) // 2, by1 + (bkh - mh) // 2, (255, 255, 255), ksz)

        if self.smooth is not None:
            px, py = int(self.smooth[0]), int(self.smooth[1])
            dot_c = (0, 255, 255) if self.armed else (170, 170, 170)
            if self.aim_locked and self.armed: dot_c = (0, 255, 140)
            cv2.circle(frame, (px, py), 7, dot_c, -1, cv2.LINE_AA)
            cv2.circle(frame, (px, py), 11, (0, 0, 0), 2, cv2.LINE_AA)

# ---------------- Main ----------------
def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--camera", default="0", help="camera number or stream URL")
    ap.add_argument("--out", default="drawings", help="output folder")
    ap.add_argument("--url", default=API_URL, help="OpenAI-compatible API address")
    ap.add_argument("--no-ai", action="store_true", help="only save, do not identify")
    args = ap.parse_args()
    if sys.stdout: sys.stdout.reconfigure(errors="replace")

    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision

    for model, url in ((MODEL, MODEL_URL), (FACE_MODEL, FACE_MODEL_URL)):
        if not model.exists():
            print(f"Downloading {model.name} (first run only)...")
            part = model.with_suffix(".part")
            urllib.request.urlretrieve(url, part)
            part.replace(model)
    face_finder = vision.FaceDetector.create_from_options(vision.FaceDetectorOptions(
        base_options=BaseOptions(model_asset_buffer=FACE_MODEL.read_bytes()),
        min_detection_confidence=0.4))

    folder = Path(args.out); folder.mkdir(parents=True, exist_ok=True)
    gfolder = folder / "gestures"; gfolder.mkdir(parents=True, exist_ok=True)

    cap = cv2.VideoCapture(int(args.camera) if args.camera.isdigit() else args.camera)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280); cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
    if not cap.isOpened(): raise SystemExit("Cannot open camera. Try --camera 1")

    win_name = "Air Draw"
    cv2.namedWindow(win_name, cv2.WINDOW_NORMAL)
    cv2.setWindowProperty(win_name, cv2.WND_PROP_FULLSCREEN, cv2.WINDOW_FULLSCREEN)

    options = vision.HandLandmarkerOptions(
        base_options=BaseOptions(model_asset_buffer=MODEL.read_bytes()),
        running_mode=vision.RunningMode.VIDEO, num_hands=2,
        min_hand_detection_confidence=0.5, min_tracking_confidence=0.5)

    air, saved, preview = AirDraw(), 0, None
    collector = Collector()
    kb = VirtualKeyboard(collector, Suggester())
    signs = GestureCapture()

    current_mode = "DRAWING"
    switch_since, switch_seen, switch_cooldown = None, 0.0, 0.0
    switch_armed = True   # hands must be released before the next switch

    ai = None if args.no_ai else Identifier(args.url)
    answer = ""
    message, message_until, last_ms = "", 0, -1
    start = time.monotonic()

    def switch_mode(target, now):
        nonlocal current_mode, switch_since, switch_cooldown, message, message_until, preview
        current_mode = target
        switch_since = None
        switch_cooldown = now + SWITCH_COOLDOWN
        air.pause(); kb.reset_hover(); signs.reset()
        preview = None
        message, message_until = f"Switched to {target} Mode", now + 2

    def next_mode():
        return MODES[(MODES.index(current_mode) + 1) % len(MODES)]

    with vision.HandLandmarker.create_from_options(options) as detector:
        while True:
            ok, frame = cap.read()
            if not ok: print("Camera stopped."); break
            frame = cv2.flip(frame, 1)
            h, w = frame.shape[:2]
            now = time.monotonic()
            last_ms = max(last_ms + 1, int((now - start) * 1000))
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            result = detector.detect_for_video(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), last_ms)
            landmarks = result.hand_landmarks

            # --- MODE SWITCHING (Priority) ---
            backs = is_back_of_hands(landmarks, w, h)
            if backs:
                switch_seen = now
                if switch_armed and now >= switch_cooldown:
                    if switch_since is None: switch_since = now
                    elif now - switch_since >= SWITCH_HOLD:
                        switch_mode(next_mode(), now)
                        switch_armed = False
            elif now - switch_seen > SWITCH_GRACE:
                switch_since, switch_armed = None, True
            switching = backs or switch_since is not None

            status, color = "", (255, 255, 255)

            # --- MODE SPECIFIC LOGIC ---
            if current_mode == "DRAWING":
                hands = [] if switching else [read_hand(lm, w, h) for lm in landmarks]
                two_open = len(hands) == 2 and all(g == "erase" for _, _, g, _ in hands)
                tip, palm, gesture, raised = (hands[0] if (hands and not two_open) else (None, None, "idle", False))

                # while switching, freeze the drawing instead of counting it as "hand down"
                done = None if switching else air.update(tip, palm, gesture, raised, now)
                if done is not None:
                    clean = optimize(done)
                    if stroke_length(clean) >= MIN_LENGTH:
                        img = render(clean)
                        path = folder / f"{datetime.now():%Y%m%d_%H%M%S_%f}.png"
                        if cv2.imwrite(str(path), img):
                            saved += 1
                            preview = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
                            message = f"Saved {path.name}"
                            if ai:
                                answer = ""
                                ai.submit(path, PROMPT)
                        else: message = "SAVE FAILED"
                    else: message = "Too small - not saved"
                    print(message); message_until = now + 2

                for s in air.strokes:
                    if len(s) > 1:
                        line = np.array([p[:2] for p in s], np.int32)
                        cv2.polylines(frame, [line], False, (0, 255, 0), 6, cv2.LINE_AA)

                colors = {"draw": (0, 255, 0), "move": (0, 165, 255), "erase": (0, 0, 255), "undo": (255, 0, 255), "idle": (200, 200, 200)}
                color = colors[air.gesture]
                if tip and air.gesture == "erase": cv2.circle(frame, (int(palm[0]), int(palm[1])), ERASE_RADIUS, color, 2)
                elif tip: cv2.circle(frame, (int(tip[0]), int(tip[1])), 10, color, -1 if air.gesture == "draw" else 2)

                if air.active and air.down_since is not None and air.strokes:
                    left = max(0.0, END_HOLD - (now - air.down_since))
                    status, color = f"Saving in {left:.1f}s - raise to continue", (0, 220, 255)
                elif air.active:
                    status = air.gesture.upper()
                    if air.gesture == "undo": status += " done" if air.fired else " - keep holding"
                elif air.up_since is not None: status, color = "Hold still... starting", (0, 220, 255)
                else: status, color = "Raise your hand to start", (255, 255, 255)

            elif current_mode == "KEYBOARD":
                kb_hand = None
                if landmarks and not switching:
                    kb_hand = read_keyboard_hand(landmarks[0], w, h)
                kb.update(kb_hand, w, h, now)
                if kb.exit_requested:
                    kb.exit_requested = False
                    switch_mode("DRAWING", now)
                else:
                    kb.draw(frame, now)

            elif current_mode == "GESTURE":
                action = None if switching else signs.update(landmarks, now)
                if action == "capture":
                    found = face_finder.detect(mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb))
                    boxes = [d.bounding_box for d in found.detections]
                    faces = [(b.origin_x, b.origin_y, b.width, b.height) for b in boxes]
                    crop = hand_only_crop(frame, landmarks, faces)
                    if crop is not None:
                        path = gfolder / f"{datetime.now():%Y%m%d_%H%M%S_%f}.png"
                        if cv2.imwrite(str(path), crop):
                            signs.capture, preview = path, crop
                            message, message_until = "Sign captured! Lower hand to submit.", now + 2
                elif action == "submit":
                    if ai:
                        answer = ""
                        ai.submit(signs.capture, GESTURE_PROMPT)
                        message = f"Submitted {signs.capture.name}"
                    else:
                        message = "Saved (AI is off)"
                    print(message); message_until = now + 2
                    signs.capture, preview = None, None

                for lm in landmarks:
                    for pt in lm:
                        cv2.circle(frame, (int(pt.x * w), int(pt.y * h)), 3, (0, 255, 255), -1)

                if signs.down_since is not None:
                    status, color = f"Sending in {max(0, END_HOLD - (now - signs.down_since)):.1f}s", (0, 220, 255)
                elif signs.capture is not None:
                    status, color = "Captured! Lower hand below line to submit.", (0, 255, 0)
                elif signs.stable_since is not None and not signs.taken:
                    status, color = f"Stabilizing... {max(0, STABILITY_HOLD - (now - signs.stable_since)):.1f}s", (255, 255, 0)
                else:
                    status = "Show your sign and hold steady"

            # --- AI RESULTS (collected in every mode) ---
            if ai:
                while not ai.results.empty():
                    answer = ai.results.get(); ai.pending -= 1
                    print("AI:\n" + answer)
                    collector.add(answer_name(answer))
                    print("TEXT:", collector.text)

            # --- COMMON UI ---
            text(frame, f"MODE: {current_mode}", (10, 30), (255, 255, 0), 0.9)
            text(frame, f"Saved: {saved}    Both hand backs / M: switch mode    Q: quit", (10, 62), size=0.6)
            if switch_since is not None:
                left = max(0.0, SWITCH_HOLD - (now - switch_since))
                text(frame, f"Switching to {next_mode()} in {left:.1f}s", (10, 94), (0, 255, 0))
            elif now < message_until:
                text(frame, message, (10, 94), (0, 255, 255))

            if current_mode != "KEYBOARD":
                y = int(h * LINE_Y)
                cv2.line(frame, (0, y), (w, y), (0, 220, 255), 2)
                text(frame, status, (10, y + 25), color, 0.6)
                # shared text box (the keyboard mode shows it at the top)
                x2 = max(60, w - 190)
                cv2.rectangle(frame, (10, h - 62), (x2, h - 10), (30, 22, 18), -1)
                cv2.rectangle(frame, (10, h - 62), (x2, h - 10), (0, 210, 255), 2)
                unicode_text(frame, fit_tail(collector.text + "|", 30, x2 - 40), 22, h - 54, (255, 255, 255), 30)

            if ai:
                if ai.pending: text(frame, "AI is looking...", (10, 130), (0, 220, 255), 0.8)
                elif answer and current_mode != "KEYBOARD": draw_answer(frame, answer)

            if preview is not None and w > 200 and h > 200:
                frame[h - 170:h - 10, w - 170:w - 10] = cv2.resize(preview, (160, 160))

            cv2.imshow(win_name, frame)
            key = cv2.waitKey(1) & 0xFF
            if key in (ord("q"), ord("Q")): break
            if key in (ord("m"), ord("M")):
                switch_mode(next_mode(), now)

    cap.release()
    cv2.destroyAllWindows()

if __name__ == "__main__":
    main()