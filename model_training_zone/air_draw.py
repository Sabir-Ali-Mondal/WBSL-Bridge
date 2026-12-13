#!/usr/bin/env python3
"""Air Draw: draw in the air with your hand, each drawing is saved as an image.

Install:  pip install mediapipe opencv-python numpy
Run:      python air_draw.py     (images are saved into drawings/)

RAISE hand (fingertip above the yellow line)  -> drawing starts / resumes
  Index finger only         -> DRAW
  Index + thumb (L shape)   -> STOP drawing and move
  Open hand (4 fingers)     -> ERASE under your palm
  3 fingers, hold           -> UNDO last stroke or erase
  Fist                      -> rest
LOWER hand for 1 second     -> SAVE and ask the AI what it is

TWO OPEN HANDS (hold 0.8s)  -> toggle compact bubbling KEYBOARD mode (no AI)
  Point index finger        -> move & magnify keys (bubble focus)
  Close/curl index finger   -> TYPE focused key immediately
  Layouts: ENG+123, বাংলা, বাংলা ১২৩

AI:    OpenAI-style API of a running KoboldCpp (vision model needed).
       --url to change address, --no-ai to disable.
Key:   Q quit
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
import urllib.request
from datetime import datetime
from functools import lru_cache
from pathlib import Path

import cv2
import numpy as np

# ---------------- settings ----------------
LINE_Y = 0.80        # hand-down line (fraction of frame height)
START_HOLD = 0.6     # seconds hand must stay raised to start
END_HOLD = 1.0       # seconds hand must stay down to save
TAIL_TRIM = 0.35     # seconds cut from the end (lowering motion)
MIN_LENGTH = 80      # ignore drawings shorter than this (pixels)
OUT_SIZE = 512       # saved image size
THICKNESS = 10       # line thickness in saved image
GESTURE_HOLD = 1.0   # seconds to hold 3 fingers for undo
ERASE_RADIUS = 45    # eraser size on screen (pixels)
THUMB_OUT = 0.6      # thumb gap that stops drawing
API_URL = "http://localhost:5001/v1"
MAX_TOKENS = 600     # room for models that think before answering
AI_TIMEOUT = 300     # seconds (CPU models can be slow)

# ---------------- keyboard settings ----------------
TWO_HAND_HOLD = 0.8  # seconds two open hands must stay visible to toggle keyboard
INDEX_OPEN = 1.15    # dist(0,8)/dist(0,6) above this -> index extended (aiming)
INDEX_CLOSE = 0.98   # dist(0,8)/dist(0,6) below this -> index closed (click)
CLICK_COOLDOWN = 0.18
BUBBLE_MAX = 1.90    # focused key magnification factor

# ---------------- after-drawing line optimisation ----------------
STRAY_FRAC = 0.12    # drop strokes shorter than this fraction of the longest stroke
TRIM_PX = 15         # pixels cut from each stroke end (start/stop flicks, small tails)
SMOOTH_WIN = 5       # moving-average window that removes jitter
CHAIKIN_ITERS = 2    # corner-cutting rounds that make curves round

MODEL = Path(__file__).with_name("hand_landmarker.task")
MODEL_URL = ("https://storage.googleapis.com/mediapipe-models/hand_landmarker/"
             "hand_landmarker/float16/1/hand_landmarker.task")

# ---------------- simple direct prompt (no chart, no grid) ----------------
# To constrain to Bengali later, add the letter list here as plain text (cheap).
PROMPT = """What is drawn in this image? It can be any thing, or an ENGLISH or BENGALI letter or word.
If it is writing, NAME must be the exact letter or word that is written.
Never give a language name (Bangla, Bengali, English) as the NAME.

Reply in exactly these three lines:
NAME: <the letter, word or thing>
TYPE: ALPHABET or DIFFRENT_THING
CONFIDENCE: LOW or MEDIUM or HIGH"""


class AirDraw:
    """Start / draw / end logic. No camera code, so it is easy to reuse later."""

    def __init__(self):
        self.strokes = []          # each stroke: list of (x, y, time)
        self.history = []          # earlier versions, for undo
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
        """Call once per frame. Returns strokes when the hand has been down."""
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
                cutoff = self.down_since - TAIL_TRIM   # drop the lowering motion
                trimmed = [[p for p in s if p[2] <= cutoff] for s in self.strokes]
                self.strokes = [s for s in trimmed if s]
                self.pause()
                done, self.strokes, self.history = self.strokes, [], []
                return done or None
            return None
        self.down_since = None

        # change gesture only after 3 frames agree (stops flicker)
        self.votes = self.votes + 1 if gesture == self.candidate else 1
        self.candidate = gesture
        changed = False
        if self.votes >= 3 and gesture != self.gesture:
            self.gesture, changed = gesture, True
            self.gesture_since, self.fired = now, False

        # adaptive smoothing: steady when slow, responsive when fast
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
                self.fired = True      # fire once until the gesture changes
                if self.history:
                    self.strokes = self.history.pop()
        return None


def path_len(s):
    """Length of one stroke in pixels."""
    return sum(math.dist(a[:2], b[:2]) for a, b in zip(s, s[1:]))


def stroke_length(strokes):
    return sum(path_len(s) for s in strokes)


def trim_ends(s, px):
    """Cut px pixels off both ends to remove start/stop flicks."""
    i, acc = 0, 0.0
    while i + 1 < len(s) and acc < px:
        acc += math.dist(s[i][:2], s[i + 1][:2]); i += 1
    j, acc = len(s) - 1, 0.0
    while j - 1 > i and acc < px:
        acc += math.dist(s[j][:2], s[j - 1][:2]); j -= 1
    return s[i:j + 1]


def moving_avg(p, win):
    """Average neighbours to kill jitter; keep the two endpoints fixed."""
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
    """Corner-cutting: replaces sharp corners with round curves."""
    for _ in range(iters):
        q = [p[0]]
        for a, b in zip(p, p[1:]):
            q.append((0.75 * a[0] + 0.25 * b[0], 0.75 * a[1] + 0.25 * b[1]))
            q.append((0.25 * a[0] + 0.75 * b[0], 0.25 * a[1] + 0.75 * b[1]))
        q.append(p[-1])
        p = q
    return p


def optimize(strokes):
    """Post-process after drawing: drop strays, trim ends, smooth."""
    ss = [s for s in strokes if len(s) > 1]
    if not ss:
        return []
    longest = max(path_len(s) for s in ss)
    ss = [s for s in ss if path_len(s) >= longest * STRAY_FRAC]  # stray dashes/dots
    ss = [trim_ends(s, TRIM_PX) for s in ss]                     # end flicks/tails
    ss = [chaikin(moving_avg([p[:2] for p in s], SMOOTH_WIN), CHAIKIN_ITERS)
          for s in ss]
    return [s for s in ss if len(s) > 1]


def render(strokes):
    """Black drawing on white, centred and scaled to fill the square."""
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


def clean_answer(reply):
    """Remove thinking blocks and keep the final answer, in screen-safe text."""
    reply = re.sub(r"<think>.*?(</think>|$)", "", reply, flags=re.S)
    reply = re.sub(r"<\|channel>thought.*?(<channel\|>|$)", "", reply, flags=re.S)
    reply = reply.split("</think>")[-1].split("<channel|>")[-1]
    reply = reply.replace("*", "")

    # models often skip the "NAME:" label and just start with the name
    if not re.search(r"NAME\s*:", reply, flags=re.I):
        first = re.split(r"(?:TYPE|CONFIDENCE)\s*:", reply, flags=re.I)[0].strip(" \n|,")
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
    """Draw text with Windows itself, which joins Bengali letters correctly."""
    import ctypes as C
    from ctypes import wintypes as W
    gdi, user = C.WinDLL("gdi32"), C.WinDLL("user32")

    def declare(fn, res, *args):
        fn.restype, fn.argtypes = res, args

    declare(gdi.CreateCompatibleDC, W.HDC, W.HDC)
    declare(gdi.CreateFontW, W.HFONT, *[C.c_int] * 5, *[W.DWORD] * 8, W.LPCWSTR)
    declare(gdi.SelectObject, W.HGDIOBJ, W.HDC, W.HGDIOBJ)
    declare(gdi.CreateDIBSection, W.HBITMAP, W.HDC, C.c_void_p, W.UINT,
            C.POINTER(C.c_void_p), W.HANDLE, W.DWORD)
    declare(gdi.SetTextColor, W.DWORD, W.HDC, W.DWORD)
    declare(gdi.SetBkMode, C.c_int, W.HDC, C.c_int)
    declare(gdi.DeleteObject, W.BOOL, W.HGDIOBJ)
    declare(gdi.DeleteDC, W.BOOL, W.HDC)
    declare(user.DrawTextW, C.c_int, W.HDC, W.LPCWSTR, C.c_int,
            C.POINTER(W.RECT), W.UINT)

    class Header(C.Structure):             # BITMAPINFOHEADER
        _fields_ = [("size", W.DWORD), ("width", W.LONG), ("height", W.LONG),
                    ("planes", W.WORD), ("bits", W.WORD), ("compression", W.DWORD),
                    ("rest", W.DWORD * 5)]

    dc = gdi.CreateCompatibleDC(None)
    font = gdi.CreateFontW(-size, 0, 0, 0, 700, 0, 0, 0, 1, 0, 0, 4, 0, "Nirmala UI")
    old_font = gdi.SelectObject(dc, font)
    flags = 0x20 | 0x800                   # single line, keep "&" as text
    rect = W.RECT()
    user.DrawTextW(dc, msg, -1, C.byref(rect), flags | 0x400)     # measure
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
    """Same job for Linux and macOS."""
    from PIL import Image, ImageDraw, ImageFont
    for name in ("NotoSansBengali-Regular.ttf", "Lohit-Bengali.ttf",
                 "Bangla Sangam MN.ttc", "FreeSans.ttf", "DejaVuSans.ttf"):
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
    """Like text(), but works for any language. (x, y) is the top-left corner."""
    if not msg:
        return
    mask = text_mask(msg, size)
    ih, iw = img.shape[:2]
    mh, mw = mask.shape[:2]
    for dx, dy, c in ((2, 2, (0, 0, 0)), (0, 0, color)):     # shadow, then text
        x1, y1 = max(0, x + dx), max(0, y + dy)
        x2, y2 = min(iw, x + dx + mw), min(ih, y + dy + mh)
        if x1 >= x2 or y1 >= y2:
            continue
        mx1, my1 = x1 - (x + dx), y1 - (y + dy)
        mx2, my2 = mx1 + (x2 - x1), my1 + (y2 - y1)
        area = img[y1:y2, x1:x2]
        a = mask[my1:my2, mx1:mx2, None] / 255.0
        area[:] = (area * (1 - a) + np.array(c) * a).astype(np.uint8)


def draw_answer(img, answer, y=135):
    """Show the name and type, coloured by confidence (no confidence words)."""
    fields = dict(re.findall(r"^(NAME|TYPE|CONFIDENCE): (.*)$", answer, flags=re.M))
    if not fields:                       # error or free-form reply
        unicode_text(img, f"AI: {answer}", 10, y - 20, (255, 255, 255), 26)
        return
    level = fields.get("CONFIDENCE", "").upper()
    color, bars = (255, 255, 255), 0
    for word, c, n in (("HIGH", (0, 220, 0), 3), ("MED", (0, 215, 255), 2),
                       ("LOW", (0, 0, 255), 1)):
        if level.startswith(word):
            color, bars = c, n
    unicode_text(img, fields.get("NAME", "?"), 10, y - 32, color, 46)
    for i in range(3):                   # 3 bars = high, 2 = medium, 1 = low
        x = 10 + i * 34
        cv2.rectangle(img, (x, y + 24), (x + 28, y + 36),
                      color if i < bars else (90, 90, 90), -1)
    text(img, fields.get("TYPE", ""), (10, y + 66), (255, 255, 255), 0.7)


def image_part(path):
    data = base64.b64encode(path.read_bytes()).decode()
    return {"type": "image_url", "image_url": {"url": "data:image/png;base64," + data}}


class Identifier:
    """Sends saved drawings to the model in the background, one at a time."""

    def __init__(self, url):
        self.url = url.rstrip("/")
        self.model = None
        self.jobs, self.results = queue.Queue(), queue.Queue()
        self.pending = 0
        threading.Thread(target=self.work, daemon=True).start()

    def call(self, route, body=None, timeout=AI_TIMEOUT):
        data = None if body is None else json.dumps(body).encode()
        req = urllib.request.Request(self.url + route, data,
                                     {"Content-Type": "application/json"})
        with urllib.request.urlopen(req, timeout=timeout) as r:
            return json.load(r)

    def find_model(self):
        self.model = self.call("/models", timeout=5)["data"][0]["id"]
        print("AI model:", self.model)

    def ask(self, path):
        if self.model is None:
            self.find_model()
        # one image, one plain prompt: no chart, no retry, no chat history
        reply = self.call("/chat/completions", {
            "model": self.model,
            "max_tokens": MAX_TOKENS,
            "temperature": 0.2,
            "messages": [{"role": "user", "content":
                          [{"type": "text", "text": PROMPT}, image_part(path)]}]})
        return clean_answer(reply["choices"][0]["message"]["content"] or "")

    def submit(self, path):
        self.pending += 1
        self.jobs.put(path)

    def work(self):
        try:
            self.find_model()
        except Exception as e:
            print(f"AI server not reachable at {self.url}: {e}")
        while True:
            path = self.jobs.get()
            start = time.monotonic()
            try:
                answer = self.ask(path) or "no answer (raise MAX_TOKENS)"
                if path.exists():
                    path.with_suffix(".txt").write_text(answer, encoding="utf-8")
                answer += f"  ({time.monotonic() - start:.0f}s)"
            except Exception as e:
                answer = f"error: {e}"[:70]
            self.results.put(answer)


def read_hand(lm, w, h):
    """Return fingertip, palm centre, gesture name and raised state."""
    def pt(i):
        return (lm[i].x * w, lm[i].y * h)

    def extended(tip, pip):
        return math.dist(pt(0), pt(tip)) > math.dist(pt(0), pt(pip)) * 1.15

    index, middle = extended(8, 6), extended(12, 10)
    ring, pinky = extended(16, 14), extended(20, 18)
    size = math.dist(pt(0), pt(9))
    thumb_out = (math.dist(pt(4), pt(5)) > size * THUMB_OUT
                 and math.dist(pt(4), pt(17)) > math.dist(pt(3), pt(17)))

    if index and middle and ring and pinky:
        gesture = "erase"
    elif index and middle and ring:
        gesture = "undo"
    elif index and not middle:
        gesture = "move" if thumb_out else "draw"
    else:
        gesture = "idle"
    tip = pt(8)
    return tip, pt(9), gesture, tip[1] < h * LINE_Y


def read_keyboard_hand(lm, w, h):
    """Return (tip, index_ratio, other_fingers_closed) for rapid click-by-closing-index."""
    def pt(i):
        return (lm[i].x * w, lm[i].y * h)

    ratio = math.dist(pt(0), pt(8)) / max(math.dist(pt(0), pt(6)), 1e-5)
    middle = math.dist(pt(0), pt(12)) > math.dist(pt(0), pt(10)) * 1.15
    ring = math.dist(pt(0), pt(16)) > math.dist(pt(0), pt(14)) * 1.15
    return pt(8), ratio, (not middle and not ring)


def text(img, msg, pos, color=(255, 255, 255), size=0.7):
    cv2.putText(img, msg, pos, cv2.FONT_HERSHEY_SIMPLEX, size, (0, 0, 0), 4, cv2.LINE_AA)
    cv2.putText(img, msg, pos, cv2.FONT_HERSHEY_SIMPLEX, size, color, 2, cv2.LINE_AA)


class VirtualKeyboard:
    """Compact centered floating transparent keyboard with bubbling focus & index-close click."""

    CONTROL_ROW = [
        ("ENG", "__MODE_ENG__", 1.15),
        ("বাংলা", "__MODE_BN__", 1.15),
        ("১২৩", "__MODE_BN_NUM__", 1.15),
        ("SPACE", " ", 2.3),
        ("DEL", "__BKSP__", 1.15),
        ("CLR", "__CLR__", 1.0),
        ("ENT", "__ENTER__", 1.05),
        ("EXIT", "__EXIT__", 1.05),
    ]

    def __init__(self):
        self.mode = "ENG"         # "ENG", "BN", "BN_NUM"
        self.shift = False
        self.typed = ""
        self.smooth = None
        self.aim_locked = False
        self.armed = False
        self.click_cooldown = 0.0
        self.hovered_id = None
        self.flash_id = None
        self.flash_until = 0.0
        self.exit_requested = False

    def reset_hover(self):
        self.smooth = None
        self.aim_locked = False
        self.armed = False
        self.hovered_id = None

    def rows(self):
        if self.mode == "ENG":
            r1 = list("QWERTYUIOP" if self.shift else "qwertyuiop")
            r2 = list("ASDFGHJKL" if self.shift else "asdfghjkl") + ["-"]
            r3 = list("ZXCVBNM" if self.shift else "zxcvbnm")
            return [
                [(c, c, 1.0) for c in "1234567890"],
                [(c, c, 1.0) for c in r1],
                [(c, c, 1.0) for c in r2],
                [("SHF", "__SHIFT__", 1.4)] + [(c, c, 1.0) for c in r3] + [(".", ".", 1.0), (",", ",", 1.0)],
                self.CONTROL_ROW,
            ]
        if self.mode == "BN":
            return [
                [(c, c, 1.0) for c in "অআইঈউঊঋএঐওঔংঃঁ"],
                [(c, c, 1.0) for c in "ািীুূৃেৈোৌ্ৎ।,"],
                [(c, c, 1.0) for c in "কখগঘঙচছজঝঞটঠডঢ"],
                [(c, c, 1.0) for c in "ণতথদধনপফবভমযরল"],
                [(c, c, 1.0) for c in "শষসহড়ঢ়য়.?"],
                self.CONTROL_ROW,
            ]
        # BN_NUM
        return [
            [(c, c, 1.0) for c in "১২৩৪৫"],
            [(c, c, 1.0) for c in "৬৭৮৯০"],
            [(c, c, 1.0) for c in "+-×÷=.,।"],
            self.CONTROL_ROW,
        ]

    def layout_keys(self, w, h):
        """Compact centered area away from camera frame edges."""
        kx1, kx2 = int(w * 0.18), int(w * 0.82)
        ky1, ky2 = int(h * 0.25), int(h * 0.72)
        rows = self.rows()
        pad = max(3, int(min(w, h) * 0.005))
        n_rows = len(rows)
        row_h = (ky2 - ky1 - pad * (n_rows + 1)) / n_rows
        keys = []
        for r_idx, row in enumerate(rows):
            y1 = int(ky1 + pad + r_idx * (row_h + pad))
            y2 = int(y1 + row_h)
            total_w = sum(item[2] for item in row)
            avail_w = (kx2 - kx1) - pad * (len(row) + 1)
            cx = float(kx1 + pad)
            for c_idx, (label, action, weight) in enumerate(row):
                kw = avail_w * (weight / total_w)
                x1, x2 = int(cx), int(cx + kw)
                cx += kw + pad
                key_id = (self.mode, r_idx, c_idx, label)
                keys.append((key_id, label, action, (x1, y1, x2, y2)))
        return (kx1, ky1, kx2, ky2), keys

    def trigger(self, action):
        if action == "__MODE_ENG__":
            self.mode = "ENG"
        elif action == "__MODE_BN__":
            self.mode = "BN"
        elif action == "__MODE_BN_NUM__":
            self.mode = "BN_NUM"
        elif action == "__SHIFT__":
            self.shift = not self.shift
        elif action == "__BKSP__":
            self.typed = self.typed[:-1]
        elif action == "__CLR__":
            self.typed = ""
        elif action == "__ENTER__":
            print("TYPED:", self.typed)
            self.typed += "\n"
        elif action == "__EXIT__":
            self.exit_requested = True
        else:
            self.typed += action

    def update(self, kb_hand, w, h, now):
        if kb_hand is None:
            self.hovered_id = None
            self.aim_locked = False
            self.armed = False
            return

        tip, ratio, closed_others = kb_hand
        if not closed_others:
            # Open hand / multi-finger: disarm without clicking
            self.aim_locked = False
            self.armed = False
            self.hovered_id = None
            return

        if ratio >= INDEX_OPEN:
            # Index finger open -> move pointer freely & arm for click
            self.aim_locked = False
            self.armed = True
            if self.smooth is None:
                self.smooth = tip
            else:
                a = min(0.75, 0.22 + math.dist(tip, self.smooth) / 70)
                self.smooth = tuple(s + a * (t - s) for s, t in zip(self.smooth, tip))
        else:
            # Finger starting to bend -> lock pointer so downward curl stays on key
            self.aim_locked = True

        if self.smooth is None:
            return

        sx, sy = self.smooth
        _, keys = self.layout_keys(w, h)
        hit = None
        for key_id, _, action, (x1, y1, x2, y2) in keys:
            if x1 <= sx <= x2 and y1 <= sy <= y2:
                hit = (key_id, action)
                break

        self.hovered_id = hit[0] if hit else None

        if hit and self.armed and ratio <= INDEX_CLOSE and now >= self.click_cooldown:
            self.trigger(hit[1])
            self.flash_id = hit[0]
            self.flash_until = now + 0.28
            self.armed = False
            self.click_cooldown = now + CLICK_COOLDOWN

    def draw(self, frame, now):
        h, w = frame.shape[:2]
        tx1, ty1, tx2, ty2 = int(w * 0.18), int(h * 0.10), int(w * 0.82), int(h * 0.23)
        panel_rect, keys = self.layout_keys(w, h)
        kx1, ky1, kx2, ky2 = panel_rect

        # Compute bubble magnification for keys near pointer
        bubble_r = min(kx2 - kx1, ky2 - ky1) * 0.30
        key_scales = []
        for item in keys:
            key_id, _, _, (x1, y1, x2, y2) = item
            scale = 1.0
            if self.smooth is not None:
                cx, cy = (x1 + x2) * 0.5, (y1 + y2) * 0.5
                d = math.dist(self.smooth, (cx, cy))
                if key_id == self.hovered_id:
                    scale = BUBBLE_MAX
                elif d < bubble_r:
                    t = 0.5 * (1.0 + math.cos(math.pi * d / bubble_r))
                    scale = 1.0 + (BUBBLE_MAX - 1.15) * t
            key_scales.append((scale, item))

        # Base semi-transparent glass layer for text bar, panel, and unbubbled keys
        overlay = frame.copy()
        cv2.rectangle(overlay, (tx1, ty1), (tx2, ty2), (18, 22, 30), -1)
        cv2.rectangle(overlay, (kx1, ky1), (kx2, ky2), (18, 22, 30), -1)

        active_mode_action = {"ENG": "__MODE_ENG__", "BN": "__MODE_BN__", "BN_NUM": "__MODE_BN_NUM__"}[self.mode]
        for scale, (key_id, _, action, (x1, y1, x2, y2)) in key_scales:
            if scale > 1.02:
                continue
            if now < self.flash_until and key_id == self.flash_id:
                fill = (0, 195, 85)
            elif action == active_mode_action or (action == "__SHIFT__" and self.shift):
                fill = (160, 110, 20)
            elif action == "__EXIT__":
                fill = (40, 40, 140)
            else:
                fill = (48, 54, 68)
            cv2.rectangle(overlay, (x1, y1), (x2, y2), fill, -1)

        cv2.addWeighted(overlay, 0.55, frame, 0.45, 0, frame)

        # Borders & header text
        cv2.rectangle(frame, (tx1, ty1), (tx2, ty2), (0, 210, 255), 2)
        cv2.rectangle(frame, (kx1, ky1), (kx2, ky2), (130, 160, 190), 1)
        mode_name = {"ENG": "ENG + 123", "BN": "বাংলা", "BN_NUM": "বাংলা ১২৩"}[self.mode]
        text(frame, f"KEYBOARD [{mode_name}]  |  Point & close index finger to type  |  2 open hands / EXIT to close",
             (tx1, max(24, ty1 - 10)), (0, 220, 255), max(0.45, w / 2200))

        # Typed text display (last 2 lines, trimmed from left if long)
        lines = self.typed.split("\n")[-2:]
        font_sz = max(20, int(h * 0.04))
        max_tw = (tx2 - tx1) - 28
        for idx, ln in enumerate(lines):
            disp = ln + ("|" if idx == len(lines) - 1 else "")
            while len(disp) > 1 and text_mask(disp, font_sz).shape[1] > max_tw:
                disp = disp[1:]
            ly = ty1 + 10 + idx * int(font_sz * 1.3)
            unicode_text(frame, disp, tx1 + 14, ly, (255, 255, 255), font_sz)

        # Draw unbubbled keys first
        for scale, (key_id, label, action, (x1, y1, x2, y2)) in key_scales:
            if scale > 1.02:
                continue
            cv2.rectangle(frame, (x1, y1), (x2, y2), (140, 155, 175), 1)
            kh, kw = y2 - y1, x2 - x1
            ksz = max(12, min(int(kh * (0.38 if action.startswith("__") or action == " " else 0.55)),
                             int(kw * (0.28 if action.startswith("__") or action == " " else 0.58))))
            mask = text_mask(label, ksz)
            mh, mw = mask.shape[:2]
            unicode_text(frame, label, x1 + (kw - mw) // 2, y1 + (kh - mh) // 2, (255, 255, 255), ksz)

        # Draw bubbled keys back-to-front so focused key pops on top at full magnified size
        bubbled = [item for item in key_scales if item[0] > 1.02]
        bubbled.sort(key=lambda item: (item[0], item[1][0] == self.hovered_id))
        for scale, (key_id, label, action, (x1, y1, x2, y2)) in bubbled:
            is_hover = key_id == self.hovered_id
            cx, cy = (x1 + x2) * 0.5, (y1 + y2) * 0.5
            nw, nh = (x2 - x1) * scale, (y2 - y1) * scale
            bx1 = max(0, int(cx - nw * 0.5))
            by1 = max(0, int(cy - nh * 0.5))
            bx2 = min(w, int(cx + nw * 0.5))
            by2 = min(h, int(cy + nh * 0.5))
            if bx1 >= bx2 or by1 >= by2:
                continue

            if now < self.flash_until and key_id == self.flash_id:
                fill = (0, 210, 90)
            elif is_hover:
                fill = (95, 115, 145) if not self.aim_locked else (60, 130, 140)
            elif action == active_mode_action or (action == "__SHIFT__" and self.shift):
                fill = (160, 110, 20)
            elif action == "__EXIT__":
                fill = (50, 50, 155)
            else:
                fill = (62, 70, 88)

            roi = frame[by1:by2, bx1:bx2]
            alpha = 0.86 if is_hover else 0.72
            patch = np.full_like(roi, fill)
            cv2.addWeighted(patch, alpha, roi, 1.0 - alpha, 0, roi)

            border_c = (0, 255, 200) if is_hover else (180, 200, 220)
            cv2.rectangle(frame, (bx1, by1), (bx2, by2), border_c, 3 if is_hover else 1)

            bkw, bkh = bx2 - bx1, by2 - by1
            ksz = max(14, min(int(bkh * (0.38 if action.startswith("__") or action == " " else 0.58)),
                             int(bkw * (0.30 if action.startswith("__") or action == " " else 0.60))))
            mask = text_mask(label, ksz)
            mh, mw = mask.shape[:2]
            unicode_text(frame, label, bx1 + (bkw - mw) // 2, by1 + (bkh - mh) // 2,
                         (255, 255, 255), ksz)

        # Pointer cursor
        if self.smooth is not None:
            px, py = int(self.smooth[0]), int(self.smooth[1])
            dot_c = (0, 255, 255) if self.armed else (170, 170, 170)
            if self.aim_locked and self.armed:
                dot_c = (0, 255, 140)
            cv2.circle(frame, (px, py), 7, dot_c, -1, cv2.LINE_AA)
            cv2.circle(frame, (px, py), 11, (0, 0, 0), 2, cv2.LINE_AA)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--camera", default="0", help="camera number or stream URL")
    ap.add_argument("--out", default="drawings", help="output folder")
    ap.add_argument("--url", default=API_URL, help="OpenAI-compatible API address")
    ap.add_argument("--no-ai", action="store_true", help="only save, do not identify")
    args = ap.parse_args()
    if sys.stdout:     # Bengali answers must never crash console printing
        sys.stdout.reconfigure(errors="replace")

    import mediapipe as mp
    from mediapipe.tasks.python import BaseOptions, vision

    if not MODEL.exists():
        print("Downloading hand model (first run only)...")
        part = MODEL.with_suffix(".part")
        urllib.request.urlretrieve(MODEL_URL, part)
        part.replace(MODEL)

    folder = Path(args.out)
    folder.mkdir(parents=True, exist_ok=True)

    cap = cv2.VideoCapture(int(args.camera) if args.camera.isdigit() else args.camera)
    cap.set(cv2.CAP_PROP_FRAME_WIDTH, 1280)
    cap.set(cv2.CAP_PROP_FRAME_HEIGHT, 720)
    if not cap.isOpened():
        raise SystemExit("Cannot open camera. Try --camera 1")

    win_name = "Air Draw"
    cv2.namedWindow(win_name, cv2.WINDOW_NORMAL)
    cv2.setWindowProperty(win_name, cv2.WND_PROP_FULLSCREEN, cv2.WINDOW_FULLSCREEN)

    options = vision.HandLandmarkerOptions(
        base_options=BaseOptions(model_asset_buffer=MODEL.read_bytes()),
        running_mode=vision.RunningMode.VIDEO,
        num_hands=2,
        min_hand_detection_confidence=0.5,
        min_tracking_confidence=0.5)

    air, saved, preview = AirDraw(), 0, None
    kb = VirtualKeyboard()
    keyboard_mode = False
    two_open_since = None
    two_hand_cooldown = 0.0

    ai = None if args.no_ai else Identifier(args.url)
    answer = ""
    message, message_until, last_ms = "", 0, -1
    start = time.monotonic()

    with vision.HandLandmarker.create_from_options(options) as detector:
        while True:
            ok, frame = cap.read()
            if not ok:
                print("Camera stopped.")
                break
            frame = cv2.flip(frame, 1)          # mirror view feels natural
            h, w = frame.shape[:2]
            now = time.monotonic()
            last_ms = max(last_ms + 1, int((now - start) * 1000))
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            result = detector.detect_for_video(
                mp.Image(image_format=mp.ImageFormat.SRGB, data=rgb), last_ms)

            hands = [read_hand(lm, w, h) for lm in result.hand_landmarks]
            two_open = len(hands) == 2 and all(g == "erase" for _, _, g, _ in hands)

            if two_open and now >= two_hand_cooldown:
                if two_open_since is None:
                    two_open_since = now
                elif now - two_open_since >= TWO_HAND_HOLD:
                    keyboard_mode = not keyboard_mode
                    two_open_since = None
                    two_hand_cooldown = now + 2.0
                    air.pause()
                    kb.reset_hover()
            else:
                two_open_since = None

            if keyboard_mode:
                if ai:
                    while not ai.results.empty():
                        ai.results.get()
                        ai.pending -= 1
                kb_hand = None
                if result.hand_landmarks and not two_open:
                    kb_hand = read_keyboard_hand(result.hand_landmarks[0], w, h)
                kb.update(kb_hand, w, h, now)
                if kb.exit_requested:
                    kb.exit_requested = False
                    keyboard_mode = False
                    two_hand_cooldown = now + 1.5
                    air.pause()
                    kb.reset_hover()
                else:
                    kb.draw(frame, now)
                    if two_open_since is not None:
                        left = max(0.0, TWO_HAND_HOLD - (now - two_open_since))
                        text(frame, f"Closing keyboard in {left:.1f}s...",
                             (int(w * 0.18), h - 24), (0, 220, 255), 0.75)
                    cv2.imshow(win_name, frame)
                    if cv2.waitKey(1) & 0xFF in (ord("q"), ord("Q")):
                        break
                    continue

            tip, palm, gesture, raised = (
                hands[0] if (hands and not two_open) else (None, None, "idle", False)
            )

            done = air.update(tip, palm, gesture, raised, now)
            if done is not None:
                clean = optimize(done)          # polish only the saved copy
                if stroke_length(clean) >= MIN_LENGTH:
                    img = render(clean)
                    path = folder / f"{datetime.now():%Y%m%d_%H%M%S_%f}.png"
                    if cv2.imwrite(str(path), img):
                        saved += 1
                        preview = cv2.cvtColor(img, cv2.COLOR_GRAY2BGR)
                        message = f"Saved {path.name}"
                        if ai:
                            answer = ""
                            ai.submit(path)
                    else:
                        message = "SAVE FAILED - check the folder path"
                else:
                    message = "Too small - not saved"
                print(message)
                message_until = now + 2

            # ---- screen ----
            for s in air.strokes:
                if len(s) > 1:
                    line = np.array([p[:2] for p in s], np.int32)
                    cv2.polylines(frame, [line], False, (0, 255, 0), 6, cv2.LINE_AA)
            y = int(h * LINE_Y)
            cv2.line(frame, (0, y), (w, y), (0, 220, 255), 2)
            text(frame, "lower hand below this line for 1s to save", (10, y + 25), (0, 220, 255), 0.6)
            colors = {"draw": (0, 255, 0), "move": (0, 165, 255),
                      "erase": (0, 0, 255), "undo": (255, 0, 255),
                      "idle": (200, 200, 200)}
            color = colors[air.gesture]
            if tip and air.gesture == "erase":
                cv2.circle(frame, (int(palm[0]), int(palm[1])), ERASE_RADIUS, color, 2)
            elif tip:
                cv2.circle(frame, (int(tip[0]), int(tip[1])), 10, color,
                           -1 if air.gesture == "draw" else 2)

            if two_open_since is not None:
                left = max(0.0, TWO_HAND_HOLD - (now - two_open_since))
                status, color = f"Opening Keyboard in {left:.1f}s...", (0, 220, 255)
            elif air.active and air.down_since is not None and air.strokes:
                left = max(0.0, END_HOLD - (now - air.down_since))
                status, color = f"Saving in {left:.1f}s - raise to continue", (0, 220, 255)
            elif air.active:
                status = air.gesture.upper()
                if air.gesture == "undo":
                    status += " done" if air.fired else " - keep holding"
            elif air.up_since is not None:
                status, color = "Hold still... starting", (0, 220, 255)
            else:
                status, color = "Raise your hand to start", (255, 255, 255)
            text(frame, status, (10, 30), color, 0.9)
            text(frame, f"Saved: {saved}    2 open hands: Keyboard    Q quit", (10, 62), size=0.6)
            if now < message_until:
                text(frame, message, (10, 94), (0, 255, 255))
            if ai:
                while not ai.results.empty():
                    answer = ai.results.get()
                    ai.pending -= 1
                    print("AI:\n" + answer)
                if ai.pending:
                    text(frame, "AI is looking...", (10, 130), (0, 220, 255), 0.8)
                elif answer:
                    draw_answer(frame, answer)
            if preview is not None and w > 200 and h > 200:
                frame[h - 170:h - 10, w - 170:w - 10] = cv2.resize(preview, (160, 160))

            cv2.imshow(win_name, frame)
            if cv2.waitKey(1) & 0xFF in (ord("q"), ord("Q")):
                break

    cap.release()
    cv2.destroyAllWindows()


if __name__ == "__main__":
    main()