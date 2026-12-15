
# WBSL Bridge — Unified Sign, Draw, Type & Gesture Intelligence System
## Self-Improving West Bengal Sign Language Recognition with Air-Drawing, Air-Typing, Hand-Shape Capture, Emotion-Aware Bengali Sentence Generation, and Tiered Speech Output

WBSL Bridge is a local-first, privacy-preserving, multimodal interaction system. Four interaction modes — **SIGN, DRAW, KEYBOARD, GESTURE** — share one MediaPipe Holistic stream. Sign recognition runs entirely on-device with no LLM in the loop. Drawing and gesture images are interpreted by a Vision LLM. An emotion classifier samples the speaker's face on a fixed interval and binds a dominant mood to each short segment of speech. All outputs converge into one text area, are shaped into a natural Bengali sentence by an LLM, and are spoken through a selectable TTS tier.

All connection and mode configuration lives in one canonical root `.env`. The training laboratory lives inside `data_and_train/`; the production Next.js + Python application consumes its versioned model artifacts. Continuous learning is **off by default** and never interrupts a person who is simply trying to speak.

**Closed loop:**

```text
Collect → Extract → Train → Import glossary once → Recognise
→ Feedback (only in feedback mode) → Verify → Remember instantly
→ Retrain in background → Evaluate → Version → Deploy / Rollback
```

**Companion documents:** `MODEL_SPEC.md` (skeleton, features, network) · `system_design.html` (system flowchart and visual skeleton reference) · `problems_and_solutions.md` (48-step build and validation plan).

---

## 1. Core Design Principles

| # | Principle | Rule |
|---|---|---|
| 1 | Landmark-only sign archive | Sign takes store MediaPipe landmarks only. No MP4, no WebM, no FFmpeg. |
| 2 | Raw archive first | The permanent archive is raw landmarks. Features are always derived. |
| 3 | Path as index | Folders and filenames encode language, gloss, type, contributor, take, condition. JSON only for what naming cannot express. |
| 4 | Class identity | Recognition class = `GLOSS__type_NN`. Same gloss, different type = different class. |
| 5 | Glossary identity | Bengali glossary uses the base gloss only. One gloss covers all its types. |
| 6 | Signer-disjoint training | Contributors (`c_NN`) are signer identities. Train and validation never share contributors. |
| 7 | One feature code path | Extraction, live recognition and feedback use the identical `(64, 127)` builder. |
| 8 | Reduced skeleton | Training uses 43 landmarks; finger middle joints averaged to cut jitter. |
| 9 | Learning off by default | No feedback prompts, no writes, no fine-tuning unless the user enters `train` or `feedback` mode. |
| 10 | Static torso avatar | Avatar animates hands, shoulders, elbows, head, face. Hips and waist never used. |
| 11 | No LLM in sign recognition | Sign class and instant Bengali come from ONNX + DTW + dictionary lookup. |
| 12 | LLM only for language shaping | Vision LLM interprets images; sentence LLM shapes glosses into fluent Bengali. |
| 13 | Env-driven intelligence | `AI_MODE`, `TTS_MODE`, emotion interval and all endpoints come from the root `.env`. |
| 14 | Tiered speech | Local TTS and Edge TTS are free tiers; natural-voice ElevenLabs is a costly opt-in premium tier. |
| 15 | Emotion per segment | One dominant mood per ≤5-gloss segment, never one mood per frame. |
| 16 | Letters never auto-space | Fingerspelled, drawn or typed letters concatenate; spaces appear only after words or sentences. |
| 17 | Gated deployment | Every model update is evaluated, versioned, reversible. |
| 18 | Production isolation | All training stays in `data_and_train/`. Production imports its functions and reads its artifacts. |
| 19 | Unified interaction | One camera, one MediaPipe instance, four modes. |

---

## 2. Identity Rules

### 2.1 Recognition class

```text
data_and_train/Dataset/WBSL/HELLO/type_01/c_01/HELLO_0001_front_clean.npy  →  HELLO__type_01
data_and_train/Dataset/WBSL/HELLO/type_02/c_01/HELLO_0001_front_clean.npy  →  HELLO__type_02
```

- Variants are visually different signs, therefore different classes in dataset, features, `classes.json`, memory, avatar and feedback.
- Contributor `c_NN` is the signer ID used for splits — never a class.
- Verified live feedback and guided new-gloss sessions use the reserved contributor `c_99` when no registered signer is present.

### 2.2 Bengali glossary identity

```text
HELLO__type_01  →  HELLO  →  নমস্কার
HELLO__type_02  →  HELLO  →  নমস্কার
```

`glossary.json` holds only `{"HELLO": "নমস্কার"}`. No order, no type, no language key, no English field, no metadata.

---

## 3. Configuration Layer — Canonical Root `.env`

One file is the single source of truth for frontend, backend, phone pairing, AI mode, TTS tier and learning consent. Nothing is hardcoded in application code.

### 3.1 Server connections

```env
WBSL_FRONTEND_PORT=3000
WBSL_FRONTEND_HOST=0.0.0.0
WBSL_BACKEND_HOST=0.0.0.0
WBSL_BACKEND_PORT=8200
WBSL_BACKEND_SCHEME=https

WBSL_API_BASE_URL=https://localhost:8200/api
WBSL_WS_BASE_URL=wss://localhost:8200

WBSL_CORS_ORIGINS=http://localhost:3000,http://127.0.0.1:3000
WBSL_NEXT_ALLOWED_DEV_ORIGINS=localhost,127.0.0.1

WBSL_PHONE_PUBLIC_BASE_URL=

WBSL_LAN_PROBE_HOST=8.8.8.8
WBSL_LAN_PROBE_PORT=80
WBSL_CERT_DNS_NAMES=localhost
WBSL_CERT_STATIC_IPS=127.0.0.1

WBSL_LOCAL_AI_HOSTS=localhost,127.0.0.1,0.0.0.0,::1
```

| Variable | Role |
|---|---|
| `WBSL_API_BASE_URL` | Browser-facing REST base, always includes `/api`. |
| `WBSL_WS_BASE_URL` | WebSocket origin for live landmark streaming and model hot-swap events. |
| `WBSL_BACKEND_SCHEME=https` | Mandatory — browser camera access requires a secure context. |
| `WBSL_PHONE_PUBLIC_BASE_URL` | Blank → auto-detect LAN IP + backend port for phone-camera pairing. |
| `WBSL_LAN_PROBE_*` | UDP probe target used only to discover the LAN interface address. No traffic sent. |
| `WBSL_CERT_DNS_NAMES` / `WBSL_CERT_STATIC_IPS` | SAN entries for the locally trusted development certificate. |
| `WBSL_LOCAL_AI_HOSTS` | Hosts treated as local when validating an OpenAI-compatible endpoint. |

### 3.2 AI mode selection

```env
AI_MODE=online
# AI_MODE=offline

AI_ONLINE_BASE_URL=https://openrouter.ai/api/v1
AI_ONLINE_API_KEY=
AI_ONLINE_MODEL_NAME=nvidia/nemotron-3-ultra-550b-a55b:free

AI_OFFLINE_BASE_URL=http://localhost:5001/v1
AI_OFFLINE_API_KEY=KoboldCppApi
AI_OFFLINE_MODEL_NAME=NVIDIA-Nemotron-3.5-Bolt-E4B-UD-Q3_K_XL.gguf

AI_STREAM=false
AI_REASONING=false
AI_REASONING_EFFORT=none
AI_TIMEOUT=180

WBSL_EMOTION_INTERVAL_SECONDS=5
```

| Variable | Effect |
|---|---|
| `AI_MODE` | `online` → OpenRouter. `offline` → KoboldCpp. Applies to both Vision LLM and sentence LLM. |
| `AI_STREAM=false` | Non-streaming; the sentence arrives complete before TTS. |
| `AI_REASONING=false` | Reasoning traces disabled — lower latency, no trace leakage into output. |
| `AI_TIMEOUT=180` | Generous ceiling for slow local CPU inference. |
| `WBSL_EMOTION_INTERVAL_SECONDS=5` | Emotion classifier samples the face every 5 s, never per sign. |

### 3.3 TTS tier selection

```env
TTS_MODE=local
ELEVENLABS_API_KEY=
```

| Tier | Selected by | Cost | Quality | Network |
|---|---|---|---|---|
| **Local** | `TTS_MODE=local` | Free | BanglaTTS, functional but flat | Fully offline |
| **Online** | `TTS_MODE=online` | Free | Edge TTS, natural Bengali neural voices | Cloud required |
| **Premium** | `TTS_MODE=premium` + `ELEVENLABS_API_KEY` | **Paid per character** | Most natural, expressive | Cloud required |

Premium is opt-in and never a silent default. If the key is absent or the call fails, the router falls back to the configured free tier and logs the reason.

### 3.4 Proposed additions — not yet in the file

Required to fully express this architecture. Marked clearly as proposals.

```env
# --- Learning consent (proposed) ---
WBSL_LEARNING_ENABLED=false
WBSL_APP_MODE=translate              # translate | train | feedback

# --- TTS tier detail (proposed) ---
TTS_MODE=local                       # extend allowed values: local | online | premium
TTS_EDGE_VOICE=bn-IN-TanishaaNeural
TTS_LOCAL_MODEL=banatts
TTS_PREMIUM_VOICE_ID=
TTS_PREMIUM_MAX_CHARS=400            # hard cost guard per utterance

# --- Vision-capable model override (proposed) ---
AI_VISION_MODEL_NAME=                # blank → reuse AI_*_MODEL_NAME

# --- Emotion (proposed) ---
WBSL_EMOTION_ENABLED=true
WBSL_EMOTION_MIN_CONFIDENCE=0.55
WBSL_EMOTION_SEGMENT_MAX_WORDS=5
WBSL_EMOTION_DOMINANCE_MIN=0.40

# --- Token joining (proposed) ---
WBSL_LETTER_RUN_TIMEOUT_MS=1200
WBSL_SENTENCE_END_PAUSE_MS=2500

# --- New gloss contribution (proposed) ---
WBSL_NEW_GLOSS_MIN_TAKES=15
WBSL_NEW_GLOSS_PROMPT_ONCE=true

# --- Lab paths (proposed) ---
WBSL_DATA_TRAIN_DIR=./data_and_train
WBSL_ACTIVE_MODEL_FILE=./data_and_train/models/active.json
```

**Vision constraint.** The offline Nemotron GGUF is a text model. DRAW and GESTURE identification needs a multimodal model. Either set `AI_VISION_MODEL_NAME` to a vision-capable model, or run `AI_MODE=online` for image interpretation. If neither is available, DRAW and GESTURE still save their PNGs and remain fully usable — only the automatic gloss suggestion is skipped, and the user types the result in KEYBOARD mode.

---

## 4. Master File Structure

```text
WBSL_BRIDGE/
├── .env                            # CANONICAL config — servers, AI mode, TTS, learning
├── ARCHITECTURE.md
├── MODEL_SPEC.md
├── system_design.html
├── problems_and_solutions.md
├── frontend/                       # Next.js production app (port 3000)
│   ├── app/                        # routes: live translate, sign studio, settings
│   ├── components/                 # camera, skeleton overlay, text area, TTS controls
│   └── lib/                        # env reader, WSS client, MediaPipe JS wrapper
├── backend/                        # Python production API (port 8200, HTTPS/WSS)
│   ├── main.py                     # FastAPI app, CORS, cert, routers
│   ├── routers/                    # sign, draw, gesture, keyboard, tts, models, pairing
│   ├── services/                   # inference, emotion, vision, sentence, tts_router
│   └── ws/                         # live landmark stream, active-version broadcast
└── data_and_train/                 # ISOLATED LABORATORY
    ├── index.html                  # collection studio + live UI (single file)
    ├── collector.py                # FastAPI raw landmark collection
    ├── extract.py                  # raw → (64,127) features
    ├── train.py                    # TCN-BiLSTM-Attention + ONNX export
    ├── avatar_extract.py           # avatar library generation
    ├── bridge.py                   # live recognition + feedback + learner + glossary panel
    ├── modes.py                    # mode manager
    ├── capture_rules.py            # span rule contract, versioned (§26)
    ├── capture_repair.py           # lighting, rescue, repair (§25)
    ├── draw_processor.py           # air-drawing
    ├── keyboard_processor.py       # air-typing
    ├── gesture_processor.py        # hand-shape capture
    ├── text_collector.py           # token joining + emotion segmentation
    ├── tts_router.py               # local / online / premium selection
    ├── requirements.txt
    ├── settings.json               # collector UI state
    ├── glossary.json               # global Bengali meanings
    ├── text_buffer.json            # shared accumulated text across modes
    ├── static/
    │   ├── head_hand_body.svg
    │   └── mediapipe/              # vendored Holistic JS + WASM, fully offline
    ├── Dataset/                    # raw landmark takes — permanent archive
    │   └── WBSL/<GLOSS>/<type_NN>/<c_NN>/
    │       ├── <GLOSS>_####_<condition>_<taketype>.npy
    │       └── conditions.json     # one per contributor folder
    ├── drawings/                   # air-drawn PNGs
    ├── gestures/                   # hand-shape PNGs (face blurred)
    ├── data/
    │   ├── features/<extract_id>/<GLOSS>__<type_NN>__<c_NN>.npy
    │   └── golden/<GLOSS>__<type_NN>__<c_NN>.npy
    ├── feedback/
    │   ├── pending.npy
    │   └── pending.json
    ├── memory/<CLASS>/<GLOSS>_####.npy
    ├── models/
    │   ├── active.json
    │   └── versions/v001/
    │       ├── model.onnx          # (batch,64,127) → logits
    │       ├── model.pt
    │       ├── classes.json
    │       ├── report.json
    │       ├── confusion_matrix.json
    │       └── avatar/
    │           ├── pose.npy        # (ΣF,4,4) shoulders + elbows
    │           ├── hands.npy       # (ΣF,42,3)
    │           ├── face.npy        # (ΣF,21,3) float16
    │           ├── t.npy
    │           └── index.json
    └── logs/learning.log
```

---

## 5. Unified Interaction — Four Modes, One Stream

### 5.1 Single detector

One camera, one MediaPipe Holistic instance. Every frame yields pose 33, hands 21×2, face 468. The mode manager routes the stream to exactly one processor.

```text
┌──────────────────────────────────────────────────────────┐
│  MediaPipe Holistic — one instance                       │
│  pose 33 · hands 21×2 · face 468 · per frame             │
└───────────────────────┬──────────────────────────────────┘
        ┌───────────────┼───────────────┬───────────────┐
        ▼               ▼               ▼               ▼
     SIGN            DRAW           KEYBOARD        GESTURE
  span → 64 fr     index tip       aim + tap       hold steady
  → 127-d          → stroke        → text          → crop
  → .npy           → PNG           (transient)     → PNG
```

### 5.2 Mode switching

| Trigger | Action |
|---|---|
| Both hands open, backs to camera, held 1.5 s | Cycle to next mode |
| `M` | Cycle to next mode |
| `1` / `2` / `3` / `4` | Jump to SIGN / DRAW / KEYBOARD / GESTURE |
| `Q` / `Esc` | Quit cleanly |

Cycle order `SIGN → DRAW → KEYBOARD → GESTURE → SIGN`. A 2 s cooldown follows each switch; hands must lower before the next gesture switch is armed.

### 5.3 Mode responsibilities

| Mode | Landmarks used | Output | Stores |
|---|---|---|---|
| SIGN | Pose wrists 15/16 for span; 43-pt skeleton for features | Class + variant + Bengali | `Dataset/.../*.npy` |
| DRAW | Hand index tip (8) | Stroke → PNG → Vision LLM gloss | `drawings/*.png` |
| KEYBOARD | Index bend ratio `d(0,8)/d(0,6)` | Typed text | `text_buffer.json` |
| GESTURE | All 21 × 2 for stability | Crop → PNG → Vision LLM gloss | `gestures/*.png` |

### 5.4 Hand landmark adapter

Air-draw logic was written for the HandLandmarker task API. Holistic exposes the same 21 indices, so only the source changes:

```python
def to_hand_list(result):
    hands = []
    for hl in (result.left_hand_landmarks, result.right_hand_landmarks):
        if hl:
            hands.append(hl.landmark)
    return hands
```

`extended()`, `is_back_of_hands()`, `read_keyboard_hand()` work unchanged.

### 5.5 Privacy boundary — the one documented exception

| Path | Image stored? |
|---|---|
| SIGN | **Never.** Landmarks only. |
| Emotion sampling | **Never.** Face crop lives in memory, is classified, then discarded. Only the mood label survives. |
| DRAW | Yes — the rendered stroke PNG. No camera pixels. |
| GESTURE | Yes — the hand crop PNG, background blurred and face heavily blurred. |

This reconciles step 13 of `problems_and_solutions.md` with the merged Air Draw modes.

---

## 6. Data Collection — `collector.py` + `index.html`

### 6.1 Capture pipeline

```text
webcam or paired phone
  → MediaPipe Holistic JS in browser
  → capture robustness layer (§25)
  → per-frame landmark buffer + live quality meter
  → take ends after duration_sec or span close
  → POST /api/takes/upload  (binary Float32Array + JSON meta)
  → np.frombuffer → reshape (F,1663) → validate → atomic np.save
```

The browser detects; the server validates and writes. No transcoding step exists.

### 6.2 Raw take format — `raw_v1`, `(F, 1663)` float32

| Columns | Content |
|---|---|
| 0 | Timestamp `t`, seconds from take start |
| 1–132 | Pose 33 × (x, y, z, visibility) |
| 133–195 | Left hand 21 × (x, y, z) |
| 196–258 | Right hand 21 × (x, y, z) |
| 259–1662 | Face mesh 468 × (x, y, z) |

- Coordinates exactly as MediaPipe returns them, normalised image space.
- Missing hand or face block → `NaN`.
- Always un-mirrored; mirror is display-only.
- Full pose and face retained so any future feature design is re-extractable.

Size ≈ 6.65 KB/frame; a 4 s take at 30 fps ≈ 0.8 MB.

### 6.3 Auto-shot loop

| Setting | Default |
|---|---|
| Target shots | 100 |
| Prep gap | 1.5 s with beep cue |
| Take duration | 4 s |
| Numbering | `max(take_number) + 1` from disk scan |
| Between repetitions | Hands must fully lower — enforced by the 6-frame release latch |
| After each take | Animated skeleton preview, Accept or Redo |

### 6.4 Live quality meter

Per frame: shoulders and elbows visibility ≥ 0.5, face mesh present, all hand landmarks of every in-use hand detected, measured FPS, lighting score. Green / amber / red with a specific hint. After a poor take the reason is shown within a second; the take is kept and flagged, never deleted.

### 6.5 REST API

| Endpoint | Method | Description |
|---|---|---|
| `/` | GET | Studio |
| `/head_hand_body.svg` | GET | Framing guide |
| `/api/system-status` | GET | numpy, dataset root, disk health |
| `/api/settings` | GET / POST | Fetch / persist `settings.json` |
| `/api/categories` | GET | Scanned glosses, types, contributors |
| `/api/next-sequence-preview` | GET | Next filename and destination |
| `/api/takes/upload` | POST | Landmarks → validate → save `.npy` |
| `/api/takes/{path}` | GET | Frames as JSON for skeleton replay |
| `/api/directory-tree` | GET | Dataset tree |
| `/api/takes/{path}` | DELETE | One take, manual only |
| `/api/glosses` | POST | New gloss folder with `type_01` |
| `/api/sign-types` | POST | Next variant folder = new class |
| `/api/contributors` | POST | Register contributor, record consent |
| `/api/reset-memory` | POST | Settings only; dataset preserved |

Validation: `F > 0`, exactly 1663 columns, monotonic timestamps. Invalid → 422, nothing written.

### 6.6 Shortcuts

| Key | Action |
|---|---|
| Space | Start / pause / resume auto-shot |
| P | Pause / resume between takes |
| R | Delete only the last take, reshoot |
| F | Toggle framing guide |
| M | Toggle mirror preview |
| Esc | Close modal / pause |

### 6.7 Safety rules

Zero automated bulk deletion. Deletion only via single-take trash, `R`, or manual filesystem action. `reset-memory` touches settings only. Clips are never deleted for quality.

---

## 7. Feature Extraction — `extract.py`

Reads raw `.npy` directly. No MediaPipe re-run, no video decode. Parallel workers, in-place progress, fresh extraction id per run.

### 7.1 Shoulder box

Origin = shoulder midpoint (pose 11, 12). x-axis along the shoulder line, y-axis perpendicular in the image plane. Unit = one shoulder width.

### 7.2 Span state machine

Governed by the versioned contract in §26. Time-based at any frame rate. Hips never used for the rest line. No valid span → take rejected and logged.

### 7.3 Frame completeness

Every in-use hand has all landmarks with no `NaN`; shoulders and elbows visibility ≥ 0.5; face anchors readable. A hand is in use when its pose wrist is above the rest line by > 0.05. Not-in-use hands are zeros with flag 0. Filled or rescued points are marked and counted, never silently treated as detected.

### 7.4 Frame selection (64)

`position[i] = round(i × (F−1) / 63)`. First complete frame at or after each position. Reject if any position needs a frame > 5 late or none is complete. `F < 64` → frames repeat.

### 7.5 Training skeleton — 43 landmarks

| Part | Points | Source |
|---|---|---|
| Head frame | 4 | Face 10, 152, 234, 454 |
| Eyes | 1 | Midpoint of face 159 and 386 |
| Mouth opening | 2 | Face 13, 14 |
| Arm chain | 3 per arm | Shoulder 11/12, elbow 13/14, wrist hand-0 |
| Fingers | 3 per finger × 5 per hand | Base (MCP), mid, tip |
| Pose wrists 15,16 | check only | In-use detection |

**Finger middle rule.** Average the two middle joints (PIP + DIP) into one point. This tracks the whole central bend and cancels per-landmark jitter. Thumb uses its single IP joint directly.

Per hand = 1 wrist + 15 finger points = 16. Both hands 32 + arms 6 + face 7 = **43**. Hips, legs, brows, mouth corners and DIP joints are not used.

### 7.6 Feature vector — `(64, 127)` float32

| Group | Computation | # |
|---|---|---|
| Handshape | 15 non-wrist pts × x,y,z × 2 hands; wrist-relative, palm-scaled, rotation-aligned | 90 |
| Palm direction + facing | Unit wrist→middle-base + unit palm normal, per hand | 12 |
| Wrist position | x,y in shoulder box × 2 | 4 |
| Elbows | x,y in shoulder box × 2 | 4 |
| Wrist→face distances | Each wrist to forehead, mouth centre, chin | 6 |
| Head pose | Eyes x,y + yaw + pitch + roll | 5 |
| Mouth | Centre x,y + opening `d(13,14)/face-height` | 3 |
| Hand flags | In-use and complete | 2 |
| Clip duration | Seconds, repeated across 64 frames | 1 |
| **Total** | | **127** |

Face-height = `d(10,152)`.

### 7.7 Output

```text
data/features/<extract_id>/<GLOSS>__<type_NN>__<c_NN>.npy   # (N,64,127)
```

Class and contributor parsed from the filename. Rejections print to console with reason codes.

---

## 8. Model Training — `train.py`

### 8.1 Preventing fake perfect accuracy

| Mechanism | Rule |
|---|---|
| Contributor-disjoint split | Group by `c_NN`; validation signers never trained on |
| Two-tier quality gate | Integrity failures reject; quality score only weights |
| Near-duplicate check | Feature hash / DTW distance across splits |
| Frozen golden set | Held-out contributors, never trained on, never fed by feedback |
| Reduced skeleton | 43 landmarks with averaged finger midpoints |

Expected: a realistic 80–95 % validation curve, not 100 % at epoch 2.

### 8.2 Architecture — TCN-BiLSTM-Attention

```text
Input (batch, 64, 127)
  → Conv1D(127→128, k=3) + BatchNorm + GELU + Dropout(0.2)
  → Conv1D(128→128, k=3) + BatchNorm + GELU + Dropout(0.2)
  → BiLSTM(input=128, hidden=128, layers=2, dropout=0.3)
  → LayerNorm(256)
  → Temporal Attention Pooling → (batch, 256)
  → Dropout(0.3) → Linear(256 → num_classes)
  → logits
```

≈ 650 K parameters. The TCN front-end extracts local motion before the sequence model, which removes the fake-100 % saturation a pure BiLSTM shows on clean data. Attention pooling weights the informative frames instead of averaging uniformly.

### 8.3 Recipe

| Parameter | Value |
|---|---|
| Optimiser | AdamW |
| Learning rate | 1 × 10⁻³ |
| Weight decay | 1 × 10⁻² |
| Batch size | 32 |
| Max epochs | 20 |
| Label smoothing | 0.1 |
| LR schedule | One-cycle |
| Gradient clipping | max norm 1.0 |
| Early stop | 10 epochs without val improvement |
| Loss | `CrossEntropyLoss(label_smoothing=0.1)` |

### 8.4 Augmentation — numeric groups only

Flags and duration are never touched. Four augmented copies per training take.

| Augmentation | Range |
|---|---|
| Gaussian noise on positions | σ = 0.01 |
| Time stretch | 0.6× – 1.6× |
| Global scale jitter | 0.8 – 1.2 |
| In-plane rotation | ±8° |
| Viewpoint turn | ±30° |
| Limb / hand rescale | ±10 – 15 % |
| Dropped points / whole-hand blocks | 3 – 8 frames |
| Hard negatives | Deliberate pairing of known confusable signs |

Add one augmentation at a time and keep only what improves unseen-signer accuracy. Full detail in §29.

### 8.5 Evaluation and export

Per-class P/R/F1 + macro; confusion matrix to `confusion_matrix.json`; metrics to `report.json`. Clean and hard subsets reported separately. ONNX parity on held-out sequences must show max abs logit diff < 1 × 10⁻³ or the run aborts before deployment.

---

## 9. Avatar System — `avatar_extract.py`

One take per class (highest complete-frame share; ties → first sorted). Every complete frame kept with timestamps, no resampling. All classes concatenated, offsets in one index.

| File | Shape | Content |
|---|---|---|
| `hands.npy` | (ΣF, 42, 3) | 21 × 2, all hand landmarks |
| `pose.npy` | (ΣF, 4, 4) | Shoulders + elbows only (11,12,13,14) |
| `face.npy` | (ΣF, 21, 3) float16 | 19 base + inner lips 13,14 |
| `t.npy` | (ΣF,) | Seconds |
| `index.json` | — | class → offset, frames, fps, source |

**67 points total.** Animated: hands, shoulders/elbows, head, face; inner lips drive mouth opening. Torso static — no hips or waist exist in the data, so contributor body shape cannot distort the simulation. Throat anchor and head pivot are derived at render time from chin (152) + shoulder midpoint. Each class has its own animation.

---

## 10. Bengali Glossary — Post-Training, One-Time Import

### 10.1 Final file — `data_and_train/glossary.json`

```json
{
  "HELLO": "নমস্কার",
  "THANKS": "ধন্যবাদ",
  "HOME": "বাড়ি",
  "WATER": "জল",
  "SCHOOL": "বিদ্যালয়"
}
```

Global, version-independent. New model versions do not copy it; rollback does not revert it.

### 10.2 AI-ready template — gloss-only with instruction field

```json
{
  "_instruction": "Fill every empty value with the natural Bengali meaning of its gloss key. Return ONLY a valid JSON object. Keep the gloss keys exactly unchanged. Remove _instruction. Do not add order, type, markdown, explanations, or extra keys. One gloss applies to all of its sign types.",
  "HELLO": "",
  "THANKS": "",
  "HOME": "",
  "WATER": "",
  "SCHOOL": ""
}
```

Workflow: Glossary panel → Copy gloss list for AI → paste once → review the Bengali → paste back → Validate and Merge. Only gloss strings leave the machine.

### 10.3 Validation

| Check | Rule |
|---|---|
| Shape | Object, string keys → string values |
| Forbidden keys | `order`, any `_`-prefixed key, any key containing `__` or `type_` |
| Known keys | Must match base glosses of the active model |
| Values | Non-empty, trimmed, UTF-8 Bengali |
| Merge | Partial batches allowed; overwrite only with non-empty values |
| Write | Atomic tmp + rename |
| Missing | Listed as untranslated; runtime falls back to gloss text |

### 10.4 Runtime lookup

`predicted class → split on "__" → base gloss → glossary[gloss]`. O(1), no model call, no network. Noto Sans Bengali fallback; JSON written with `ensure_ascii=False`.

---

## 11. Live Recognition — Sign Path

### 11.1 Pipeline

```text
camera → Holistic → capture robustness → mode manager → sign processor
→ span machine → 64 frames → 127-d features
→ ONNX + DTW memory → fusion → class + Bengali + avatar
```

Identical span logic and feature code as extraction. **No LLM anywhere in this path.**

### 11.2 Fusion

DTW on ~13 motion channels (wrist x,y, palm direction, mouth opening, head yaw/roll), k = 3.

`final = α·LSTM + (1−α)·DTW`

| Situation | α |
|---|---|
| Normal class | 0.6 |
| Class with ≥10 verified samples | 0.85 |
| Memory-only class | 0.0 (DTW only, stricter threshold) |

### 11.3 Confidence gates

| Condition | Output |
|---|---|
| Top < 0.5 | Not sure |
| Gap to second < 0.15 | Not sure |
| Incomplete clip | Hands not clear, try again |
| Valid | Class, variant tag, Bengali, top-3, confidence |

Never a crash on incomplete input. Calibration and unknown handling in §30.

---

## 12. Emotion — Interval Sampling, Segment Binding

Emotion is never a floating per-frame label. It is bound to a **segment** of at most five glosses, or to a sentence, whichever closes first.

### 12.1 Two independent clocks

| Clock | Behaviour |
|---|---|
| Sampler | Every `WBSL_EMOTION_INTERVAL_SECONDS` (5 s). Emits `{mood, confidence, t}`. Never blocks recognition. |
| Segmenter | Accumulates glosses. Closes on five glosses, sentence end, or long pause. |

### 12.2 Classifier

| Aspect | Rule |
|---|---|
| Model | ViT-ONNX emotion classifier |
| Input | Face crop from the live frame, in memory only |
| Output | happy, sad, neutral, angry, surprised |
| Gate | Below `WBSL_EMOTION_MIN_CONFIDENCE` (0.55) → no sample emitted |
| Storage | Crop discarded immediately. Only label, confidence and timestamp survive. |
| Failure | No face, low light or classifier error → silently skip. Recognition unaffected. |

### 12.3 Segment close conditions

| Trigger | Rule |
|---|---|
| Word cap | Fifth gloss closes the segment |
| Sentence end | Pause ≥ `WBSL_SENTENCE_END_PAUSE_MS` (2500) or explicit ENT |
| Mode switch | Closes and flushes |
| Manual clear | CLR discards the segment and its samples |

### 12.4 What counts as one gloss

| Input | Counts as |
|---|---|
| `hello` | 1 |
| `good_evening` (underscore compound) | **1** — never split |
| `bye_bye` | **1** |
| `R` + `A` + `M` fingerspelled | **1** — the whole letter run is one word |
| `র` + `া` + `ম` | **1** — one grapheme cluster |
| Vision LLM returns a full sentence | 1 (treated as a sentence segment) |

Underscore compounds are the deliberate escape hatch: a long phrase occupies one slot instead of five.

### 12.5 Dominant emotion vote

On segment close, take every sample whose `t` falls inside `[segment_start, segment_end]`.

```text
weight(mood) = Σ confidence of samples voting for that mood
winner       = argmax(weight)
dominance    = weight(winner) / Σ weight(all)
```

| Condition | Result |
|---|---|
| `dominance ≥ WBSL_EMOTION_DOMINANCE_MIN` (0.40) | Emit winner |
| Below threshold | Emit nothing — mixed affect, do not guess |
| No samples above min confidence | Emit nothing |
| Tie | Most recent high-confidence sample wins |
| Segment shorter than one interval | Carry the nearest sample within ±1 interval, else emit nothing |

A long segment therefore carries the mood the speaker held **most**, not the mood of the last frame.

---

## 13. Vision LLM — DRAW and GESTURE

| Aspect | Rule |
|---|---|
| Trigger | DRAW: hand lowers below the line for 1 s. GESTURE: capture then lower for 1 s. |
| Payload | One PNG per event, base64, plus a fixed prompt |
| Endpoint | `AI_MODE=online` → OpenRouter; `offline` → KoboldCpp |
| Model | `AI_VISION_MODEL_NAME` if set, else the active `AI_*_MODEL_NAME` |
| Response contract | Exactly three lines: `NAME`, `TYPE`, `CONFIDENCE` |
| Timeout | `AI_TIMEOUT` (180 s) |
| Worker | Background queue; the camera loop never waits |
| Result | `NAME` enters the text collector as a LETTER or WORD token (§14) |

**DRAW prompt intent.** Identify the drawing — an object, or an English/Bengali letter or word. If it is writing, `NAME` must be the exact text, never a language name.

**GESTURE prompt intent.** Identify what the hands show — a sign, a common gesture, or a hand shadow shape. Background and face are blurred and must be ignored.

**Degradation.** If no vision-capable model is reachable, the PNG is still saved and the mode stays fully usable. The user supplies the word through KEYBOARD mode. Nothing crashes and nothing is lost.

---

## 14. Unified Text Collector — Token Joining

One text area receives every mode's output.

| Source | Contribution |
|---|---|
| SIGN | Class → base gloss; Bengali from `glossary.json` |
| DRAW | Vision LLM `NAME` — letter, word or object |
| KEYBOARD | Typed characters, words, suggestions |
| GESTURE | Vision LLM `NAME` — gesture or shape |
| Emotion | Segment mood tag, if available (§12) |

### 14.1 Token types

| Type | Source | Behaviour |
|---|---|---|
| `LETTER` | Fingerspelled, drawn or typed single character | Appends with **no space** |
| `WORD` | Sign gloss, compound gloss, Vision LLM word, typed word | Inserts one space before it |
| `BOUNDARY` | Pause, ENT, sentence end | Closes the current run |

### 14.2 Joining state machine

```text
        ┌──────────────┐
        │    EMPTY     │
        └──────┬───────┘
     LETTER    │    WORD
   ┌───────────┴───────────┐
   ▼                       ▼
┌──────────────┐    ┌──────────────┐
│ LETTER_RUN   │    │  WORD_MODE   │
│ append raw   │    │ append " " + │
│ no space     │    │ word         │
└──────┬───────┘    └──────┬───────┘
       │ WORD              │ LETTER
       │ close run + " "   │ close word + " "
       └────────►◄─────────┘
```

| Transition | Action |
|---|---|
| LETTER → LETTER | Concatenate directly. `R`+`A`+`M` → `RAM` |
| LETTER_RUN → WORD | Close run, insert one space, then the word |
| WORD → WORD | Insert one space |
| WORD → LETTER | Insert one space, open a new letter run |
| Pause ≥ `WBSL_LETTER_RUN_TIMEOUT_MS` (1200) | Close the letter run |
| Sentence end | Close everything, append `.` |

**Auto-space appears only after a word or a sentence. Never between letters.** DEL and CLR in KEYBOARD mode correct the buffer. Persisted to `text_buffer.json`.

### 14.3 Bengali grapheme rule

A Bengali letter is one **grapheme cluster**, not one codepoint. Vowel signs, hasanta-joined consonants, chandrabindu and nukta stay attached to their base.

| Sequence | Clusters | Joined |
|---|---|---|
| `র` `া` `ম` | 2 (`রা`, `ম`) | `রাম` |
| `ক` `্` `ষ` | 1 (`ক্ষ`) | `ক্ষ` |
| `ন` `ম` `স` `্` `ক` `া` `র` | 3 | `নমস্কার` |

Segment by grapheme, never by `len()`. Bengali digits `১২৩` join like letters.

### 14.4 Worked example

Input stream:

```text
hi + hello + good_evening + come + drink + R + A + M + bye_bye
```

| Step | Token | Type | Buffer | Words |
|---|---|---|---|---|
| 1 | hi | WORD | `hi` | 1 |
| 2 | hello | WORD | `hi hello` | 2 |
| 3 | good_evening | WORD | `hi hello good_evening` | 3 |
| 4 | come | WORD | `… come` | 4 |
| 5 | drink | WORD | `… drink` | 5 → **close, vote → happy** |
| 6 | R | LETTER | `R` | new segment |
| 7 | A | LETTER | `RA` | — |
| 8 | M | LETTER | `RAM` | 1 |
| 9 | bye_bye | WORD | `RAM bye_bye` | 2 → sentence end → **vote → happy** |

Output:

```text
hi hello good_evening come drink [happy] RAM. bye_bye [happy]
```

Bengali line, same segmentation:

```text
হাই হ্যালো শুভ সন্ধ্যা এসো জল [happy] রাম. বিদায় [happy]
```

Display shows three lines: gloss/word sequence, instant Bengali, mood tags. The sentence LLM receives the segments **with** their tags, so phrasing matches affect per chunk rather than one global mood.

---

## 15. LLM Sentence Builder

| Aspect | Rule |
|---|---|
| Input | Segmented gloss sequence + instant Bengali words + per-segment mood tags |
| Task | Produce fluent, grammatical Bengali respecting each segment's affect |
| Endpoint | `AI_MODE` selection, same as Vision LLM |
| Streaming | `AI_STREAM=false` — one complete response before TTS |
| Reasoning | `AI_REASONING=false` — no trace in output |
| Timeout | `AI_TIMEOUT` |
| Fallback | On error or timeout, speak the instant Bengali gloss line directly |

Sign grammar differs from Bengali prose, so this is a genuine translation step, not concatenation. Mood tags let phrasing match the speaker's affect — an urgent request versus a calm statement. Where a tag is absent the phrasing is neutral.

The fallback matters: **the system always produces speech, even with no LLM reachable.** The glossary line is already valid Bengali.

---

## 16. TTS Router — Three Tiers

```text
sentence text
   │
   ▼
┌──────────────────────────────────────────┐
│ TTS Router — reads TTS_MODE from .env    │
└───────┬──────────────┬──────────────┬────┘
        │ local        │ online       │ premium
        ▼              ▼              ▼
   BanglaTTS       Edge TTS      ElevenLabs
   offline         cloud         cloud, PAID
   free            free          opt-in only
        └──────────────┴──────────────┘
                       ▼
                  Bengali speech
```

| Tier | Engine | Cost | Quality | Requires |
|---|---|---|---|---|
| `local` | BanglaTTS | Free | Functional, flat prosody | Nothing — fully offline |
| `online` | Edge TTS | Free | Natural Bengali neural voice | Internet |
| `premium` | ElevenLabs | **Paid per character** | Most natural, expressive | Internet + `ELEVENLABS_API_KEY` |

### 16.1 Selection and fallback

1. `TTS_MODE=premium` with key present and character guard passing → ElevenLabs.
2. Otherwise honour `TTS_MODE`: `local` → BanglaTTS, `online` → Edge TTS.
3. Selected cloud tier fails (network, quota, auth) → fall back to `local`, log the reason.
4. BanglaTTS unavailable → show Bengali text on screen and log. Speech is best-effort; **text output is guaranteed**.

### 16.2 Cost guards for premium

| Guard | Purpose |
|---|---|
| Explicit opt-in only | Never default, never auto-selected |
| `TTS_PREMIUM_MAX_CHARS` | Hard cap per utterance |
| Per-session character counter | Visible in the UI so spend is never invisible |
| Cache by sentence hash | Identical sentences are not re-billed |
| Silent downgrade on failure | Cost or quota problems degrade to a free tier, never to silence |

### 16.3 Voice defaults

Edge TTS Bengali voices: `bn-IN-TanishaaNeural` (female, India — default for WBSL), `bn-IN-BashkarNeural` (male, India), `bn-BD-NabanitaNeural` (female, Bangladesh), `bn-BD-PradeepNeural` (male, Bangladesh). Selectable through `TTS_EDGE_VOICE`.

---

## 17. Application Modes — Learning Consent

Continuous learning must never interrupt a person who is simply trying to speak.

### 17.1 Three modes

| Mode | Feedback prompts | Writes | Learner | Purpose |
|---|---|---|---|---|
| `translate` (default) | **Never** | None | Idle | Normal conversation |
| `train` | Quality hints only | Dataset takes | Idle | Supervised collection |
| `feedback` | Full correction UI | Pending + memory | May run | Deliberate improvement session |

### 17.2 Rules

- `WBSL_LEARNING_ENABLED=false` by default. Nothing is captured, verified, written or fine-tuned.
- In `translate` mode the UI shows **no** Correct / Incorrect / New Gloss buttons, no toasts, no "was this right?" dialogs.
- Recognition still reads any existing verified memory — read-only, silent, no prompts.
- Switching to `feedback` is an explicit user action from settings, never a suggestion from the app.
- The background learner runs only when learning is enabled **and** the mode is `feedback`, or on an explicit idle schedule.

### 17.3 What the user sees

| Mode | Screen |
|---|---|
| translate | Camera, gloss line, Bengali line, mood tags, Speak button. Nothing else. |
| train | Adds take counter, quality meter, Accept / Redo. |
| feedback | Adds Correct / Incorrect / New Gloss / New Variant. |

---

## 18. Feedback and Continuous Learning

### 18.1 Feedback types — explicit submit only

Available only in `feedback` mode. On submit, the raw span `(F, 1663)` is appended to `feedback/pending.npy` with a row in `pending.json`. No video, no meaning prompts.

| Type | User action | Verification | Effect |
|---|---|---|---|
| Correct | Confirms predicted class | 1 submission | Reinforces class in memory |
| Incorrect | Picks corrected gloss + variant | 2 consistent (or DTW agreement) | Joins corrected class |
| New Gloss | Types new gloss name | Guided session (§19) | Creates `GLOSS/type_01`, untranslated until batch import |
| New Variant | Existing gloss, new type | Guided session (§19) | Creates `GLOSS/type_NN+1`, inherits parent meaning |

New Gloss and New Variant also create the dataset folder, keeping the collector in sync. Pending never trains anything until verified; stale pending pruned after 30 days.

### 18.2 Verified memory — instant improvement

On verification: build `(64,127)` → write `memory/<CLASS>/<take>.npy`; simultaneously save the raw span into `Dataset/WBSL/<GLOSS>/<type_NN>/<c_NN>/<take>.npy`.

- Usable by DTW on the **very next sign**. No retraining required.
- The memory folder is a **rebuildable cache** — deleting it and re-extracting the archived takes regenerates it exactly.

---

## 19. New Gloss Contribution — One Dialog, Fifteen Repetitions

Continuous vocabulary growth stays in the same interface. No separate tool, no repeated questioning.

### 19.1 Entry

Available only in `train` or `feedback` mode. Triggered by pressing **Add new sign**, or by accepting a "Not sure" result as a new sign.

### 19.2 The single dialog — asked once

| Field | Example | Required |
|---|---|---|
| Gloss name | `GOOD_EVENING` | Yes — uppercase, single underscores allowed |
| Sign type / variant | `type_01` (auto-next if the gloss exists) | Yes |
| Category | greeting / food / action / place / question / number / other | Yes |
| Region | Kolkata / Nadia / Murshidabad / 24-Parganas / other | Yes |
| Contributor | `c_01` (current signer, pre-filled) | Yes |

After confirmation, **nothing else is asked** until all repetitions complete.

### 19.3 Guided capture loop

```text
15 repetitions, fully automatic:

  beep → "raise hand"
       → span machine detects raise
       → sign
       → both hands down (6-frame latch)
       → span closes, quality checked
       → counter 1/15 … 15/15
       → 1.5 s prep gap
       → next repetition
```

| Rule | Value |
|---|---|
| Minimum accepted takes | `WBSL_NEW_GLOSS_MIN_TAKES=15` |
| Hands must lower between reps | Enforced by the release latch |
| Poor take | Flagged `hard`, kept, **does not count** toward the 15 |
| Redo | `R` replaces only the last rep |
| Progress | Live counter, no dialogs |
| Abort | Esc keeps whatever was captured, marked incomplete |

### 19.4 Where the metadata lives

Path stays exactly as the dataset already is — class identity unchanged:

```text
Dataset/WBSL/GOOD_EVENING/type_01/c_01/GOOD_EVENING_0001_front_clean.npy
```

Region and category cannot enter the path without breaking class parsing, so they go into the **existing** `conditions.json` in that contributor folder. No new file:

```json
{
  "gloss": "GOOD_EVENING",
  "sign_type": "type_01",
  "contributor": "c_01",
  "region": "Kolkata",
  "category": "greeting",
  "rule_version": "span-1.3-v1",
  "takes": [
    { "file": "GOOD_EVENING_0001_front_clean.npy", "fps": 29.8, "filled_share": 0.03, "cut": [42, 131] }
  ]
}
```

### 19.5 Promotion path — gates unchanged

| Stage | Requirement |
|---|---|
| Contribution complete | 15 accepted takes from this signer |
| Memory class (DTW usable) | Immediate — the guided session verifies them |
| LSTM class promotion | Still needs ≥10 verified takes from **more than one contributor** plus a second checker (§30) |
| Bengali meaning | Added at the next one-time glossary batch import |

Fifteen repetitions from one person make the sign **recognisable immediately** through DTW. They do not by themselves promote it into the neural model, because a single signer cannot prove generalisation.

---

## 20. Background Learner

| Aspect | Rule |
|---|---|
| Precondition | `WBSL_LEARNING_ENABLED=true` and mode `feedback` or explicit idle schedule |
| Trigger | +25 new verified samples OR nightly idle window |
| Resources | ≤2 CPU workers, low priority, one job at a time |
| Camera | Pauses entirely while the camera is active |
| Anti-forgetting | 10–20 replay medoids per class (DTW centroid) from `data/features/` |
| Fine-tune | From active `model.pt`, lr 1 × 10⁻⁴, 5–8 epochs, early stop |
| Vocabulary growth | Any class with ≥10 verified samples from >1 contributor → head classes+1, copy old weights |
| Glossary | Remains global; new glosses untranslated until the next batch import |
| Process model | In production a **separate worker**, never inside the request-handling server |

---

## 21. Evaluation Gate, Versioning, Rollback

### 21.1 Gate — all must pass

| Check | Rule |
|---|---|
| Contributor-disjoint validation | accuracy ≥ parent − 1 % |
| Frozen golden set | accuracy ≥ parent |
| Regression | no old-class F1 drop > 2 points |
| ONNX parity | max abs logit diff < 1 × 10⁻³ |

Pass → new self-contained version. Fail → active unchanged, reason to `logs/learning.log`.

### 21.2 Deployment

`models/active.json` atomic swap: `{"active":"v003","previous":"v002"}`. The live loop picks it up at the next idle moment. In production the backend broadcasts the change over `WBSL_WS_BASE_URL` so connected clients hot-swap without a restart.

### 21.3 Rollback

Point `active.json` back to `previous`. No files copied. Model, classes, report, confusion matrix and avatar revert together. Keep the last 5 versions; prune older ones only after a successful newer deploy.

---

## 22. JSON Inventory

| # | File | Phase | Purpose |
|---|---|---|---|
| 1 | `settings.json` | before train | Collector UI state |
| 2 | `Dataset/.../<c_NN>/conditions.json` | collection | FPS, lighting, device, dominant hand, filled share, rule version, cut indices, region, category |
| 3 | `glossary.json` | after train | Global Bengali meanings |
| 4 | `text_buffer.json` | runtime | Shared accumulated text and segment tags |
| 5 | `feedback/pending.json` | runtime | Votes, corrections, offsets |
| 6 | `models/active.json` | runtime | Deploy pointer |
| 7 | `versions/vNNN/classes.json` | post-train | Class IDs in logit order |
| 8 | `versions/vNNN/report.json` | post-train | Metrics, gate, lineage |
| 9 | `versions/vNNN/confusion_matrix.json` | post-train | Validation confusion matrix |
| 10 | `versions/vNNN/avatar/index.json` | post-train | Avatar frame offsets |

Everything else is encoded in folder names, filenames or `.npy` shapes. Configuration is in `.env`, not JSON.

---

## 23. Production Application Integration

### 23.1 Topology

| Component | Port | Scheme | Role |
|---|---|---|---|
| Next.js frontend | 3000 | HTTP (dev) | Camera capture, MediaPipe JS, skeleton overlay, text area, TTS controls |
| Python backend | 8200 | HTTPS + WSS | Inference, emotion, vision, sentence, TTS routing, model registry |
| Phone camera | — | HTTPS | Paired via `WBSL_PHONE_PUBLIC_BASE_URL` or detected LAN IP |
| KoboldCpp (offline AI) | 5001 | HTTP | Local OpenAI-compatible endpoint |

HTTPS on the backend is mandatory: browsers only expose `getUserMedia` in a secure context. The locally trusted certificate is generated with `WBSL_CERT_DNS_NAMES` and `WBSL_CERT_STATIC_IPS` as SAN entries.

### 23.2 Live landmark flow

```text
phone or laptop browser
  → MediaPipe Holistic JS
  → landmarks over WSS (WBSL_WS_BASE_URL)
  → backend span machine + 127-d features
  → ONNX + DTW fusion
  → class + Bengali pushed back over WSS
  → frontend renders result and avatar
```

Only landmarks travel over the socket for the sign path. No frames are uploaded.

### 23.3 Handshake contract

`data_and_train/models/active.json` is the single handshake file. The backend watches it; on change it reloads ONNX, classes and avatar, then broadcasts `model_version_changed` so every connected client updates without a restart.

### 23.4 GUI-only operation roadmap

| Stage | Control surface |
|---|---|
| Now | CLI scripts in `data_and_train/` |
| Next | Backend imports `extract`, `train`, `avatar_extract` as callable functions; GUI buttons trigger jobs |
| Then | Collection, training, fine-tuning, evaluation and deployment fully driven from the production interface |
| Throughout | Hyperparameters and thresholds move from code constants into GUI state backed by `.env` |

The laboratory is never merged into production and never deleted. It remains the offline place to prove a model before promotion.

### 23.5 Safe modification protocol

1. Commit or copy the production app before the first change.
2. Add the inference endpoint read-only; existing routes untouched.
3. Add the frontend route behind a feature flag.
4. Add feedback and learning, still behind the flag.
5. Enable the flag.

Rollback is then a flag flip or a Git revert — not a file restore.

---

## 24. Run Order

**Laboratory bootstrap:**

```bash
cd data_and_train
pip install -r requirements.txt
python collector.py        # collect raw takes
py extract.py              # raw npy → (64,127) features
py train.py                # contributor-disjoint → models/versions/v001/
py avatar_extract.py       # avatar library
py bridge.py               # import Bengali glossary once → go live
```

**Production:**

```bash
# root .env already configured
cd backend  && uvicorn main:app --host 0.0.0.0 --port 8200 --ssl-keyfile ... --ssl-certfile ...
cd frontend && npm run dev
```

**Daily use:** `py bridge.py` in the laboratory, or the production app. Default mode is `translate` — no prompts, no captures.

---

## 25. Capture Robustness Layer

Sits between MediaPipe and the mode manager. Shared by collector, extraction and live — one implementation, imported never copied.

| Mechanism | Rule |
|---|---|
| Lighting fix | Sample a 64×64 patch. Correct only when mean falls outside 90–170 or std below 50. Otherwise leave the frame untouched. |
| Hand rescue | On a missed hand, retry detection on wrist-centred crops at 30 %, 45 %, 60 % of frame, minimum 64 px. Fall back to the full frame. |
| Rescue hold | A rescued hand may be carried at most 4 frames, then must be re-detected. |
| Filled marking | Every interpolated or rescued point is marked `filled`. Filled share is a quality signal, never silently treated as detected. |
| Shared repair | One function fills gaps up to 5–8 frames and marks them. Longer gaps stay missing. Repair must not smooth genuine fast movement. |
| Junk-span gate | Do not classify a span with measured FPS below 3 or more than 50 % missing-hand frames. Show "retry", save the take flagged. |
| Time base | Resampling and all thresholds are time-based, never frame-count based. |

---

## 26. Span Rule Contract — Versioned

The rest-line disagreement between older documents is resolved here and frozen in `capture_rules.py`.

| Parameter | Value |
|---|---|
| Rest line | shoulder-mid + **1.3** × shoulder-width |
| Start | Either wrist more than **0.05** shoulder-widths above the rest line |
| End | Both wrists within **0.18** of the rest line |
| Release latch | **6 frames** of hands-down before the span closes |
| Pre-roll | ~0.27 s retained before the trigger |
| Trailing keep | ~0.07 s retained after the last signing frame |
| Short-sign guard | Spans under **1000 ms** flagged, not silently accepted |
| Fallback duration | Minimum 2 s, maximum 6 s when no clean span is found |
| Hard stop | **6 s** — force-close and flag |
| Hips | Never used for the rest line |

Every clip is stamped with `rule_version`. Changing any threshold bumps the version. Because the full raw take is archived, older takes can be re-cut under a new version and must reproduce the stored cut when re-run under the old one. The chosen start and end frame indices are persisted in `conditions.json`, so re-cutting is verifiable rather than re-derived.

---

## 27. Data Governance

| Item | Rule |
|---|---|
| Consent | Recorded once per signer before the first take. Signer IDs are pseudonyms. |
| Split assignment | A signer is assigned to train, validation or test **at join time**. Some signers held out entirely. No signer appears in two splits. |
| Golden set | Locked at bootstrap. Never trained on, never fed by feedback, never composed of legacy material. |
| Variety plan | Per sign: front-normal, 20°, 30°, slow, fast, dim, nearer, farther. Roughly 60–70 % clean, 30–40 % deliberately varied. |
| Coverage target | 10–20+ signers, 3+ takes per signer per condition. **More signers beats more repeats.** |
| Human review | Reviewer marks accept, hard, or reject. Reject only wrong or unusable signs — never "poor quality". |
| Second checker | Required for every newly added sign. |
| Audit re-sample | 5 % of accepted clips re-reviewed. |
| Retention | Clips never deleted for quality. Quality is scored; clean and hard subsets built from the same archive. |

---

## 28. Clip Metadata — Path-as-Index Resolution

Path carries language, gloss, type, contributor and take number. Condition and take type are encoded in the filename; everything else goes into one sidecar per contributor folder.

```text
Dataset/WBSL/HELLO/type_01/c_01/HELLO_0001_front_clean.npy
Dataset/WBSL/HELLO/type_01/c_01/HELLO_0002_a30_hard.npy
Dataset/WBSL/HELLO/type_01/c_01/conditions.json
```

| Token | Values |
|---|---|
| Condition | `front`, `a20`, `a30`, `slow`, `fast`, `dim`, `near`, `far` |
| Take type | `clean`, `hard` (deliberate), `acc` (accidental-hard), `manual` |

`conditions.json` holds only what a filename cannot: measured FPS, lighting score, device, dominant hand, filled share, `rule_version`, cut indices, region, category. One file per contributor folder — not per take. Every take stays self-describing on sight.

---

## 29. Normalisation and Augmentation Additions

| Addition | Rule |
|---|---|
| Viewpoint correction | Estimate body turn from the shoulder line, smooth it, clip to ±35°, rotate to front. Train with random turns of ±30°. Same code in training and live. |
| Hips | May be read from the **raw archive** as a turn-estimation backup only. Never a model feature. |
| Minimum hand size | Below the threshold, mark scale `unknown` rather than normalising by noise. |
| Dropped points | Single points and whole-hand dropouts of 3–8 frame blocks. Training only. |
| Limb / hand rescale | ±10–15 %, independent of global scale. |
| Hard negatives | Deliberate pairing of known confusable signs during training. |

These ranges supersede all earlier narrower values and are already reflected in §8.4. Add one augmentation at a time; keep only what improves unseen-signer accuracy.

---

## 30. Confidence Calibration and Unknown Handling

| Item | Rule |
|---|---|
| Calibration set | A held-out **hard** subset, not the clean validation split |
| Decision signal | Gap between best and second-best, alongside top probability |
| Sink classes | Classes that absorb unrelated input are identified and down-weighted |
| Output states | Confident, tentative, or "Not sure" with candidates |
| Review queue | Every "Not sure" and every tentative result enters a queue for human labelling — visible only in `feedback` mode |
| New-sign gate | ≥10 checked takes from **more than one contributor**, plus a second checker, before LSTM promotion |

---

## 31. Continuous Sentence Signing

The span machine assumes hands lower between signs. It cannot cut fluent signing where hands stay up.

Add a three-state labeller: `SIGN`, `TRANSITION`, `REST`. Transition frames are excluded from feature windows; rest frames close a phrase rather than a single sign. This is the mechanism that makes sentence-level capture work.

Until it is built, signs made below the rest line or with hands held up are marked `manual` in the vocabulary list and captured in manual mode.

---

## 32. Model Upgrade Path — Conditional

The TCN-BiLSTM-Attention baseline is kept unless the evaluation grid proves a successor wins on unseen signers and angles.

| Candidate | Trigger |
|---|---|
| Richer features — bone directions, motion, finger angles, fingertip distances, neck point, graph edges | Confusable pairs still fail after augmentation |
| Three-part model — body/arms, left hand, right hand + face; backward-looking time convolutions; 128-d fingerprint; 1–2 M parameters | Grid shows a clear win over baseline |
| Variable-length ONNX with masked attention | Speed and duration failures persist |

Keep the baseline if the gain is small. Every candidate passes the same gate: contributor-disjoint validation, golden set, per-class regression, ONNX parity, and a full timing run on the target laptop.

---

## 33. Known Constraints and Open Items

| Item | Status | Note |
|---|---|---|
| Offline vision model | **Open** | Offline Nemotron GGUF is text-only. Set `AI_VISION_MODEL_NAME` to a multimodal model or use `AI_MODE=online` for DRAW/GESTURE. |
| `TTS_MODE=premium` | **Proposed** | Current `.env` documents `local \| online` only; premium is the third value to add. |
| Emotion accuracy on WBSL signers | **Untested** | Validate on real camera across lighting and head angles before trusting the mood tag. |
| Emotion segment dominance threshold | **Untested** | 0.40 is a starting value; tune on real segments. |
| Signs made below the rest line | **Open** | Mark `manual` in the vocabulary list; the span machine will not cut them. |
| Air Draw camera acceptance | **Open** | Steps 38–48 of `problems_and_solutions.md` are built but need real-camera validation across hands, distances and dim light. |
| Duration feature | **Watch** | Can become a shortcut. A/B test with and without on unseen signers. |
| Bengali grapheme segmentation | **Verify** | Must use grapheme clusters, not codepoints. Test conjuncts and hasanta. |
| Premium TTS spend | **Guarded** | Opt-in, capped, counted, cached, silently downgraded on failure. |
| Sentence labeller | **Not built** | Required for hands-up continuous signing (§31). |

---

## 34. Conflict Register — Freeze Before Coding

| Conflict | Resolution |
|---|---|
| Rest line 1.3 vs 0.8 / 0.65 | **1.3**, frozen in `capture_rules.py` with a version number |
| Fixed 64 frames vs variable-length ONNX | **64 for now**; variable length is the conditional upgrade in §32 |
| Duration feature kept vs dropped | Kept, but **A/B tested** on unseen signers before trusting it |
| Scale jitter 0.95–1.05 vs 0.8–1.2 | **0.8–1.2** |
| Time stretch trim 0–10 % vs 0.6×–1.6× | **0.6×–1.6×** |
| Hips removed vs hips as turn backup | Hips readable from raw for turn estimation only, never a feature |
| No images saved vs Air Draw PNGs | Sign path stores no images. DRAW and GESTURE store PNGs by design, faces blurred. Documented exception. |
| Path-as-index vs rich clip metadata | Condition and take type in filename; one `conditions.json` per contributor folder |
| Frame-based vs time-based thresholds | **Time-based everywhere** |
| Mood per frame vs per utterance | **Per ≤5-gloss segment**, weighted dominance vote |
| Auto-space after every token | **Letters concatenate**; space only after words or sentences |
| Feedback always available | **Off by default**; only in `train` / `feedback` mode |
| New gloss needs 3 consistent samples | Guided session captures **15**; memory class immediate, LSTM gate unchanged |
| Region and category had no home | Stored in the existing `conditions.json`, no new file |