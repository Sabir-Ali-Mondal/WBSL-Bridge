# WBSL Bridge — System Architecture
## Multimodal Sign-to-Text (Sign, Draw, Type, Gesture & Tiered Bengali TTS) and Text-to-Sign (STT, Gloss Planner & 3D Avatar)

WBSL Bridge is a local-first, privacy-preserving, two-way sign language communication system built around two independent pipelines:

1. **Sign-to-Text**: Captures from a **PC webcam** or **optional phone camera** (direct WebRTC P2P), runs MediaPipe Holistic in a PC browser Web Worker with 3-second device speed adaptation, routes across four interaction modes (**SIGN, DRAW, KEYBOARD, GESTURE**), samples facial mood every `5 s` into `≤5`-gloss windows, joins confirmed tokens in a **Unified text collector**, generates one fluent Bengali sentence per utterance via an **LLM sentence builder**, and speaks through a **TTS router** (`local` BanglaTTS, `online` Edge TTS, or app-opt-in `premium` ElevenLabs).
2. **Text-to-Sign (3D Avatar)**: Runs **Live Mode** (`Voice [optional]` $\rightarrow$ `STT [Local or ElevenLabs Cloud]` $\rightarrow$ `Text Input Box` $\rightarrow$ `Gloss Planner [Fuzzy NLP algorithm or LLM]` $\rightarrow$ `3D Avatar Player`) and **Learn Mode** (`Pick sign from list` $\rightarrow$ same `3D Avatar Player`), sharing one **Avatar Database** (`hands.npy`, `pose.npy`, `face.npy`).

Normal mode is strictly read-only translation and never prompts the user. All dataset recording, Quality Gate checks, DTW memory updates, clip-hash pool assignment, and avatar exports happen exclusively in **Contributor Mode**.

Companion documents: `MODEL_SPEC.md` (skeletons, 166/235 features, 5-stream ONNX, Part-by-Part DTW, Pairwise Check, Stacker, constants) · `system_design.html` (interactive 10-slide presentation & live 3D rigs) · `problems_and_solutions.md` (build and validation plan).

---

## 0. Visual Reference — `system_design.html`

This document carries full technical contracts and schemas; all visual flowcharts and interactive 3D skeletons live in `system_design.html`.

```markdown
[Open the full system design deck](./system_design.html)
```

---

## 1. Core Architectural Principles

| # | Principle | Rule |
|---|---|---|
| 1 | Normal users are never asked | Normal mode (`translate`) never displays feedback prompts and never writes DTW memory, pools, or Avatar DB. |
| 2 | Dual-camera flexibility | Switch anytime between PC webcam and rear phone camera (direct WebRTC video via Signal Relay; video never crosses the backend). |
| 3 | Edge landmarks & speed scaling | PC browser runs MediaPipe Holistic in a Web Worker, sends `(x, y, z)` + capture timestamps, and adapts via a 3-second speed test. |
| 4 | Landmark-only sign archive | Sign takes store raw 3D MediaPipe landmarks and timestamps only. No MP4, no WebM, no FFmpeg. |
| 5 | Path as index | Folders and filenames encode gloss, type, contributor, take number, condition, and take type. JSON holds only what paths cannot express. |
| 6 | Class & glossary identity | Recognition class = `GLOSS__type_NN`. Bengali glossary (`glossary.json`) uses base `GLOSS` only across all variants. |
| 7 | Strict pool isolation | Clips split deterministically by video / signer / session and clip hash into `train`, `val`, and `held_out`. **DL never sees `held_out`**. |
| 8 | One feature code path | Live inference and offline extraction call the exact same `(64, 166..235)` shoulder-box feature builder (`backend/recognition/features.py`). |
| 9 | DL proposes, DTW verifies | Multi-stream ONNX proposes top `10` (+ new contributor glosses); Part-by-Part DTW and Pairwise Check verify kinematically. |
| 10 | Calibrated stacker decision | Stacker fit strictly on `held_out` decides `Recognised`, `Low Confidence` (held back), or `Unknown` (ignored). |
| 11 | Confirmed tokens only to LLM | Unified text collector aggregates confirmed outputs from all 4 modes; LLM receives the complete utterance in one call with mood annotations. |
| 12 | Emotion window cap | One dominant mood per window of at most `5` glosses. Windows are annotations, never LLM split points. |
| 13 | Letters never auto-space | Fingerspelled, drawn, or typed letters/graphemes concatenate; spaces appear only after words or sentences. |
| 14 | Two-way instant growth | Quality-gated contributor clips update DTW memory immediately (`SIGN`) and export the cleanest rep to Avatar DB (`Text-to-Sign`). |
| 15 | Gated, atomic model deployment | Retrained models deploy via atomic `active.json` swap only if they beat the active model on `held_out`. |
| 16 | Static torso avatar | Avatar DB stores `67` points (`hands.npy`, `pose.npy`, `face.npy`); torso is static so body shape never distorts playback. |
| 17 | Shared Text Box for Text-to-Sign | Voice STT (local or ElevenLabs) writes directly into the same Text Input Box as typed text before Gloss Planner runs. |
| 18 | Env-driven configuration | Topology, AI endpoints, `TTS_MODE`, `STT_MODE`, planner mode, emotion intervals, and consent live in the root `.env`. |

---

## 2. Identity Rules

### 2.1 Recognition Class Identity

```text
storage/dataset/HELLO/type_01/c_01/HELLO_0001_front_clean.npy  →  HELLO__type_01
storage/dataset/HELLO/type_02/c_01/HELLO_0001_front_clean.npy  →  HELLO__type_02
```

- Variants are visually distinct signs and therefore distinct classes across features, `classes.json`, DTW memory, DTW scales, calibration, and Avatar DB.
- `c_NN` identifies the contributor/signer for split isolation—never a target class.

### 2.2 Bengali Glossary Identity

```text
HELLO__type_01  →  HELLO  →  নমস্কার
HELLO__type_02  →  HELLO  →  নমস্কার
```

`storage/glossary.json` holds only `{"HELLO": "নমস্কার"}`—no order, no type, no language key, no English field, no extra metadata.

---

## 3. Canonical Configuration — Root `.env`

One file is the single source of truth for servers, AI endpoints, TTS/STT engines, planner mode, emotion windows, and app mode. Nothing is hardcoded in application code.

### 3.1 Server & WebRTC Pairing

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
| `WBSL_WS_BASE_URL` | WebSocket origin for live landmark streaming, WebRTC signalling, and model hot-swap events. |
| `WBSL_BACKEND_SCHEME=https` | Mandatory — browser camera access requires a secure context. |
| `WBSL_PHONE_PUBLIC_BASE_URL` | Blank $\rightarrow$ auto-detect LAN IP + backend port for phone pairing QR/URL. |
| `WBSL_LAN_PROBE_*` | UDP socket probe target used only to discover the active LAN interface IP (no traffic sent). |
| `WBSL_CERT_DNS_NAMES` / `WBSL_CERT_STATIC_IPS` | SAN entries for the locally trusted TLS certificate. |

### 3.2 AI Services (Sentence LLM & Vision LLM)

```env
AI_MODE=online                       # online | offline
AI_ONLINE_BASE_URL=https://openrouter.ai/api/v1
AI_ONLINE_API_KEY=
AI_ONLINE_MODEL_NAME=nvidia/nemotron-3-ultra-550b-a55b:free

AI_OFFLINE_BASE_URL=http://localhost:5001/v1
AI_OFFLINE_API_KEY=KoboldCppApi
AI_OFFLINE_MODEL_NAME=NVIDIA-Nemotron-3.5-Bolt-E4B-UD-Q3_K_XL.gguf
AI_VISION_MODEL_NAME=                # optional multimodal override for DRAW / GESTURE

AI_STREAM=false
AI_REASONING=false
AI_REASONING_EFFORT=none
AI_TIMEOUT=180
```

- `AI_MODE` switches both Vision LLM and Sentence LLM between OpenRouter (`online`) and KoboldCpp (`offline`).
- If the offline model is text-only and `AI_VISION_MODEL_NAME` is unset, `DRAW` and `GESTURE` still save their PNGs and remain usable—the user supplies the token in `KEYBOARD` mode.

### 3.3 Speech, Avatar, Emotion, Token Joining & Mode

```env
# --- Sign-to-Text TTS (machine-capability switch; voice & premium are in-app) ---
TTS_MODE=local                       # local (BanglaTTS) | online (Edge TTS)
ELEVENLABS_API_KEY=                  # secret only; used by opt-in premium TTS or cloud STT

# --- Text-to-Sign (3D Avatar) ---
STT_MODE=local                       # local | elevenlabs
GLOSS_PLANNER_MODE=fuzzy             # fuzzy | llm

# --- Emotion & Token Collector ---
WBSL_EMOTION_ENABLED=true
WBSL_EMOTION_INTERVAL_SECONDS=5
WBSL_EMOTION_MIN_CONFIDENCE=0.55
WBSL_EMOTION_WINDOW_MAX_GLOSSES=5
WBSL_EMOTION_DOMINANCE_MIN=0.40
WBSL_LETTER_RUN_TIMEOUT_MS=1200
WBSL_SENTENCE_END_PAUSE_MS=2500

# --- Mode & Storage Paths ---
WBSL_APP_MODE=translate              # translate | contributor
WBSL_NEW_GLOSS_MIN_TAKES=15
WBSL_STORAGE_DIR=./storage
WBSL_ACTIVE_MODEL_FILE=./storage/models/active.json
```

---

## 4. Scalable Repository Structure

> **`frontend/` is kept exact to the existing production tree and will be updated later.** Backend, training, and storage are cleanly modularized for scalability.

```text
WBSL_Bridge/
├── .env                                    # Canonical configuration
├── ARCHITECTURE.md                         # System architecture (this file)
├── MODEL_SPEC.md                           # Skeletons, 166/235 features, ONNX, DTW, stacker & constants
├── system_design.html                      # Interactive 10-slide presentation & 3D rigs
│
├── frontend/                               # EXISTING UI (kept exact; updated later)
│   └── src/
│       ├── app/
│       │   ├── sign-to-text/page.tsx
│       │   └── text-to-sign/page.tsx
│       ├── components/
│       │   ├── camera/
│       │   │   ├── CameraFramingGuide.tsx
│       │   │   └── HolisticSkeletonOverlay.tsx
│       │   └── simulation/
│       │       ├── ContinuousSignSimulation.tsx
│       │       ├── HandRig.tsx
│       │       ├── HeadFaceRig.tsx
│       │       ├── LandmarkSimulation.tsx
│       │       ├── RigUtils.ts
│       │       ├── simulationConstants.ts
│       │       └── TorsoRig.tsx
│       ├── lib/
│       │   ├── constants.ts
│       │   ├── liveStore.ts
│       │   ├── pose.ts
│       │   ├── server-config.ts
│       │   ├── sign_detection_config.ts
│       │   ├── signDetectionRules.ts
│       │   ├── threeSetup.ts
│       │   └── types.ts
│       └── workers/
│           ├── imageEnhancement.ts
│           └── signToTextHolistic.worker.ts
│
├── backend/                                # Modular FastAPI server (port 8200, HTTPS/WSS)
│   ├── main.py                             # FastAPI app factory, CORS, router mounting, active.json watcher
│   ├── run.py                              # TLS cert + Uvicorn entry point
│   ├── core/
│   │   ├── config.py                       # Typed .env settings loader
│   │   ├── lan_cert.py                     # LAN probe & local HTTPS cert generator
│   │   └── landmark_protocol.py            # Binary/JSON landmark & WSS payload schemas
│   ├── api/
│   │   ├── ws.py                           # WSS landmark stream, WebRTC signal relay & model hot-swap
│   │   ├── recognize.py                    # POST /api/recognize/landmark-sequence
│   │   ├── multimodal.py                   # /api/draw, /api/gesture, /api/sentence, /api/tts
│   │   ├── avatar.py                       # /api/stt, /api/avatar/plan, /api/avatar/{gloss}
│   │   ├── contributor.py                  # /api/contributor/* (guided session, quality gate, promote)
│   │   └── admin.py                        # /api/admin/* (health, versions, rollback, clip inspect, rescan)
│   ├── recognition/                        # Shared kinematics & SIGN inference pipeline
│   │   ├── features.py                     # Shoulder-box normaliser & (64, 166..235) builder
│   │   ├── streaming.py                    # Versioned span state machine & capture repair
│   │   ├── onnx_engine.py                  # Multi-stream ONNX Runtime (3 seeds x 4 warps, top 10 + 128-d emb)
│   │   ├── dtw_engine.py                   # Part-by-part DTW (Stage 1 & 2, LOO scales, chamfer, 3-MAD prune)
│   │   ├── pairwise.py                     # Top-2 look-alike part comparator
│   │   └── stacker.py                      # Held-out-fit calibrated stacker (Recognised | Low Conf | Unknown)
│   └── services/                           # AI, speech, collector, avatar & contributor services
│       ├── emotion_engine.py               # 5s ViT-ONNX mood sampler & <=5-gloss dominance windower
│       ├── collector.py                    # Unified text collector, grapheme joining & glossary lookup
│       ├── llm_engine.py                   # Vision LLM (DRAW/GESTURE) + whole-utterance sentence builder
│       ├── tts_engine.py                   # Tiered TTS router (BanglaTTS | Edge TTS | opt-in ElevenLabs)
│       ├── stt_engine.py                   # Local or ElevenLabs cloud STT -> Text Input Box
│       ├── gloss_planner.py                # Fuzzy NLP algorithm or LLM -> avatar gloss sequence
│       ├── avatar_store.py                 # Loads & caches Avatar DB (hands.npy, pose.npy, face.npy)
│       └── contributor_service.py          # Quality gate, clip-hash pool split, DTW & avatar promotion
│
├── model_training_zone/                    # Isolated offline training & evaluation pipeline
│   ├── config.py                           # Pool paths, feature group flags, training hyperparameters
│   ├── extract.py                          # Raw dataset + contributor clips -> pooled (64, 166..235) arrays
│   ├── train.py                            # Multi-stream ONNX training + ONNX vs PyTorch parity (< 1e-3)
│   ├── calibrate.py                        # Fits stacker, temp & DTW LOO scales on held_out only
│   ├── deploy_gate.py                      # Champion vs challenger on held_out -> atomic active.json swap
│   └── avatar_extract.py                   # Raw takes & cleanest contributor rep -> storage/avatar/
│
└── storage/                                # Separated data archive, pools, DTW, avatar & versioned models
    ├── dataset/                            # Permanent raw landmarks: <GLOSS>/<type_NN>/<c_NN>/*.npy + conditions.json
    ├── pools/                              # Deterministic clip-hash manifests: train.json, val.json, held_out.json
    ├── features/                           # Derived feature arrays grouped by extract_id & pool
    ├── memory/                             # Instant DTW reference clips: <CLASS>/<take>.npy
    ├── avatar/                             # Shared Avatar DB: <CLASS>/{hands.npy, pose.npy, face.npy, t.npy} + index.json
    ├── glossary.json                       # Global base-gloss -> Bengali UTF-8 dictionary
    ├── text_buffer.json                    # Shared accumulated collector tokens & window tags
    ├── captures/                           # Non-sign PNGs: drawings/*.png, gestures/*.png (face-blurred)
    ├── logs/                               # learning.log & deploy gate reports
    └── models/
        ├── active.json                     # Atomic pointer: {"active": "v002", "previous": "v001"}
        └── versions/
            └── v001/                       # Immutable, self-contained deployable bundle
                ├── model.onnx              # Multi-stream ONNX (input 64x166..235 -> logits + 128-d emb)
                ├── model.pt                # PyTorch checkpoint (retrain / rollback seed)
                ├── classes.json            # Logit-ordered class IDs (GLOSS__type_NN)
                ├── calibration.json        # Held-out-fit stacker & temperature parameters
                ├── dtw_scales.json         # Per-class leave-one-out scales for part-by-part DTW
                └── report.json             # Validation & held-out metrics, confusion matrix, gate status
```

---

## 5. Edge Capture, Camera Switching & Device Speed Adaptation

### 5.1 PC Webcam or Phone Camera (WebRTC)

Users can switch freely between the **PC Webcam** and **Phone Camera** at any time:
- **PC Webcam**: Captured directly inside the PC browser.
- **Phone Camera**: Rear camera streams raw video only over peer-to-peer WebRTC directly to the PC browser. The backend **Signal Relay** (`backend/api/ws.py`) exchanges SDP/ICE pairing messages only; video frames never pass through the backend.

### 5.2 Holistic Web Worker & 3-Second Speed Test

The PC browser runs MediaPipe Holistic inside a dedicated Web Worker (GPU or CPU) and attaches exact per-frame capture timestamps (`t`) to every landmark frame. On session start, a 3-second speed benchmark selects the minimum step-down required:

| Level | Browser Setting |
|---|---|
| Baseline | Full Holistic model and native resolution |
| Step 1 | Lighter Holistic model |
| Step 2 | Frame width `480` |
| Step 3 | Hand rescue disabled |
| Fallback | Slow-device notice (switch camera or use server) |

---

## 6. Capture Robustness Layer (`backend/recognition/streaming.py`)

Shared identically across live recognition, contributor capture, and offline extraction:

| Mechanism | Rule |
|---|---|
| Lighting fix | Sample a `64×64` patch; apply gamma/contrast correction only when mean is outside `90–170` or std `< 50`. |
| Hand rescue | On a missed hand, retry detection on wrist-centred crops at `30%`, `45%`, `60%` of frame (minimum `64 px`), falling back to full frame. |
| Rescue hold | A rescued hand may be carried forward at most `4` frames before requiring re-detection. |
| Filled marking | Every interpolated or rescued point is flagged `filled`; filled share is tracked as a quality metric, never silently treated as raw detection. |
| Gap repair | Fills short gaps (`≤ 5–8` frames) without smoothing genuine fast motion; longer gaps remain masked (`0` hand flag). |
| Junk-span gate | Rejects spans with measured FPS `< 3` or `> 50%` missing-hand frames; prompts retry in live mode and flags `hard` in contributor mode. |
| Time base | Resampling and duration guards are strictly time-based using capture timestamps, never fixed frame-count assumptions. |

---

## 7. Span Rule Contract — Versioned (`backend/recognition/streaming.py`)

| Parameter | Value |
|---|---|
| Rest line / height reference | Shoulder midpoint + `1.3 ×` shoulder width |
| Raise trigger | Either wrist active for `3` consecutive frames above threshold |
| Lower latch | `6` consecutive frames below rest threshold before span closes |
| Pre-roll / trailing keep | `~0.27 s` before trigger / `~0.07 s` after end |
| Short-sign guard | Spans `< 1000 ms` flagged |
| Hard stop | `6 s` force-close |
| Resampling | `64` frames (`position[i] = round(i × (F − 1) / 63)`, first complete frame at or after each position) |
| Versioning | Every clip records `rule_version` and `[start, end]` cut indices in `conditions.json` so archived raw takes are deterministically reproducible |

---

## 8. Unified Interaction — Four Modes, One Stream

### 8.1 Mode Switching

One Holistic stream feeds all four modes (`SIGN → DRAW → KEYBOARD → GESTURE → SIGN`), switched by holding **backs of both hands open toward the camera for `1.5 s`** (`2 s` cooldown; hands must lower before re-arming) or via keyboard shortcuts (`1–4`, `M`).

### 8.2 Mode Responsibilities & Privacy Boundary

| Mode | Landmarks Used | Processing | Output Token | Stored Media |
|---|---|---|---|---|
| **SIGN** | `47` base 3D points in shoulder box (`48` w/ opt. chest) | `64 × 166..235` features $\rightarrow$ ONNX + Part DTW + Pairwise + Stacker | Confirmed gloss + Bengali (`WORD` / `LETTER`) | **Landmarks only** (never video/PNG) |
| **DRAW** | Index fingertip (`8`) | Chaikin smoothing $\rightarrow$ rendered PNG on `1 s` hand lower $\rightarrow$ Vision LLM | Vision LLM `NAME` (`LETTER` / `WORD`) | Rendered stroke PNG (`storage/captures/drawings/`) |
| **KEYBOARD** | Index bend ratio `d(0,8)/d(0,6)` | Virtual `ENG` / `BN` keys (adapts to user vocabulary) | Typed characters / words | `storage/text_buffer.json` |
| **GESTURE** | All `21 × 2` hand landmarks | Hold steady `0.8 s` $\rightarrow$ crop hands, blur background & face $\rightarrow$ Vision LLM | Vision LLM `NAME` (`WORD`) | Face-blurred crop PNG (`storage/captures/gestures/`) |

Emotion sampling (`5 s`) keeps face crops strictly in memory and discards them immediately after classification—only `{mood, confidence, t}` survives.

---

## 9. SIGN Recognition Engine (Summary — Details in `MODEL_SPEC.md`)

1. **Feature Builder (`backend/recognition/features.py`)**: Produces `(64, 166)` base 3D features (`Hand shape 96`, `Palm dir/normal 12`, `Wrists/elbows 12`, `Head anchors 18`, `Mouth 14`, `Head angle & shoulder twist 2`, `Waist centre 3`, `Wrist-to-face 6`, `Flags & duration 3`), expandable up to `~235` with optional scalar groups (`Hand to body +40`, `Hand to hand +3`, `Finger detail +26`) + in-model per-joint velocity.
2. **Multi-Stream ONNX (`backend/recognition/onnx_engine.py`)**: `5` streams (`Hand Shape`, `Hand to Body`, `Hand to Hand`, `Face & Mouth`, `Motion`) $\rightarrow$ Per-frame fusion $\rightarrow$ `4`-block TCN (`dilations 1, 2, 4, 8`) $\rightarrow$ `2`-layer BiLSTM (`hidden 128`) $\rightarrow$ `4`-head attention + mean + max pool (`LayerNorm`, dropout `0.3`) $\rightarrow$ Margin classifier + `128`-d embedding. Runs `3` seeds × `4` time-warped views (temperature scaled) to propose **top 10**.
3. **Part-by-Part DTW (`backend/recognition/dtw_engine.py`)**: Checks `DL top 10` $\cup$ `New Contributor Glosses` across `6` weighted part channels (`LH 1.00`, `RH 1.00`, `both 0.85`, `body 0.55`, `face+mouth 0.35`, `rest 0.70`, missing-hand frames cost `0`) + `Joint DTW` (`0.45 joint + 0.55 parts`). Normalises each part by class LOO scale (`quiet ×0.35`, `worst ×0.45`), prunes refs `> 3 MAD`. Stage 1 (`band 10`, `3–4` cover refs = `min(4, budget/candidates)`, slack `4`) $\rightarrow$ Stage 2 (`top 3`, `deep band 16`, `5` refs, `chamfer 0.20`).
4. **Pairwise Check (`backend/recognition/pairwise.py`)**: Compares top `2` candidates on their differing body/hand parts to split look-alike signs.
5. **Calibrated Stacker (`backend/recognition/stacker.py`)**: Fit strictly on `held_out` clips (LOO for shared DTW refs). Outputs:
   - `Recognised` $\rightarrow$ sent to **Unified text collector**
   - `Low Confidence` $\rightarrow$ held back from collector
   - `Unknown` $\rightarrow$ ignored

---

## 10. Emotion — Interval Sampling & Five-Gloss Windows (`backend/services/emotion_engine.py`)

### 10.1 Two Independent Clocks

| Clock | Behaviour |
|---|---|
| Sampler | Runs ViT-ONNX every `WBSL_EMOTION_INTERVAL_SECONDS` (`5 s`) on an in-memory face crop. Emits `{mood, confidence, t}` if confidence `≥ 0.55` (`happy`, `sad`, `neutral`, `angry`, `surprised`). Silently skips on low light / missing face. |
| Windower | Accumulates confirmed glosses and closes a window on: 5th gloss (**hard cap**), sentence pause (`≥ 2500 ms` or `ENT`), mode switch, or manual `CLR` (which discards window samples). |

### 10.2 What Counts as One Gloss & Dominance Vote

- Single signs (`hello`), underscore compounds (`good_evening`, `bye_bye`), full fingerspelled runs (`R`+`A`+`M` $\rightarrow$ `RAM`), and single Bengali grapheme runs (`র`+`া`+`ম`) each count as **1 gloss**.
- On window close, samples inside `[window_start, window_end]` vote by confidence:
  `weight(mood) = Σ confidence`, `winner = argmax(weight)`, `dominance = weight(winner) / Σ weight(all)`.
- If `dominance ≥ 0.40`, the window attaches `[winner]`; otherwise no mood tag is emitted (treated as neutral). Ties break to the most recent high-confidence sample. Windows shorter than one interval carry the nearest sample within `±1` interval if available.

---

## 11. Vision LLM — DRAW & GESTURE (`backend/services/llm_engine.py`)

| Aspect | Rule |
|---|---|
| Trigger | `DRAW`: hand lowers below rest threshold for `1 s`. `GESTURE`: `0.8 s` hold capture then lower `1 s`. |
| Payload | Base64 PNG + mode-specific prompt (`DRAW`: letter, word, or object—exact text if writing; `GESTURE`: hand sign/shape ignoring blurred background & face). |
| Response contract | Exactly three lines: `NAME`, `TYPE` (`LETTER` / `WORD`), `CONFIDENCE`. |
| Queue | Background async worker so the camera loop never blocks. |
| Graceful fallback | If no vision-capable model is reachable, PNG is saved and user enters the word via `KEYBOARD`. |

---

## 12. Unified Text Collector & Token Joining (`backend/services/collector.py`)

### 12.1 Collector Display & Persistence

Receives confirmed tokens from `SIGN`, `DRAW`, `KEYBOARD`, and `GESTURE`, attaches mood-window tags, looks up Bengali in `storage/glossary.json`, displays both gloss and instant Bengali lines, and persists to `storage/text_buffer.json`. `DEL` and `CLR` in `KEYBOARD` edit the buffer.

```text
hi hello good_evening come drink_water [happy] RAM how_are_you family good bye_bye [neutral]
হাই হ্যালো শুভ সন্ধ্যা এসো জল খাও [happy] রাম কেমন আছ পরিবার ভালো বিদায় [neutral]
```

### 12.2 Token Joining & Bengali Grapheme Cluster Rules

| Transition | Action |
|---|---|
| `LETTER` $\rightarrow$ `LETTER` | Concatenate directly with **no space** (`R`+`A`+`M` $\rightarrow$ `RAM`) |
| `LETTER_RUN` $\rightarrow$ `WORD` | Close run, insert one space, append word |
| `WORD` $\rightarrow$ `WORD` | Insert one space |
| `WORD` $\rightarrow$ `LETTER` | Insert one space, start new letter run |
| Pause `≥ 1200 ms` | Close active letter run |
| Sentence boundary (`≥ 2500 ms` or `ENT`) | Close run & utterance, append `.`, trigger LLM + TTS |

**Bengali grapheme rule:** Segment by **grapheme cluster**, never Unicode codepoint length. Vowel signs, hasanta conjuncts (`ক`+`্`+`ষ` = `ক্ষ`), chandrabindu, and nukta stay bound to their base; Bengali digits (`১২৩`) join like letters.

---

## 13. LLM Sentence Builder (`backend/services/llm_engine.py`)

- Called **once per complete utterance** (never split at mood windows).
- Receives full `glosses[]`, aligned instant `bengali[]`, and ordered `mood_windows[]` (`{from, to, mood}`):

```json
{
  "glosses": ["hi", "hello", "good_evening", "come", "drink_water", "RAM", "how_are_you", "family", "good", "bye_bye"],
  "bengali": ["হাই", "হ্যালো", "শুভ সন্ধ্যা", "এসো", "জল খাও", "রাম", "কেমন আছ", "পরিবার", "ভালো", "বিদায়"],
  "mood_windows": [
    { "from": 0, "to": 4, "mood": "happy" },
    { "from": 5, "to": 9, "mood": "neutral" }
  ]
}
```

- Uses `AI_MODE` (`AI_STREAM=false`, `AI_REASONING=false`, `AI_TIMEOUT=180`).
- **Guaranteed fallback:** On LLM error or timeout, speaks the instant Bengali glossary line directly so speech output never fails.

---

## 14. TTS Router (`backend/services/tts_engine.py`)

### 14.1 Selection Order & Tiers

1. If in-app **premium toggle** is on, `ELEVENLABS_API_KEY` is present, and utterance passes character cap (`400`) $\rightarrow$ **ElevenLabs** (paid per char).
2. Else honour `TTS_MODE` from `.env`: `local` $\rightarrow$ **BanglaTTS** (offline, free) or `online` $\rightarrow$ **Edge TTS** (free neural voices: default `bn-IN-TanishaaNeural`, plus `bn-IN-BashkarNeural`, `bn-BD-NabanitaNeural`, `bn-BD-PradeepNeural` selectable in app settings).
3. Cloud error/quota $\rightarrow$ silent fallback to `local`; if BanglaTTS unavailable $\rightarrow$ text remains guaranteed on screen.

### 14.2 Premium Cost Guards

Explicit in-app opt-in only (never via `.env`), `400`-character cap per utterance, visible per-session character counter, sentence-hash audio cache to avoid re-billing identical sentences, and automatic silent downgrade to the free tier on failure.

---

## 15. Text-to-Sign (3D Avatar) Pipeline (`backend/services/`)

### 15.1 Two Modes, One Shared Text Box, One Player & Database

1. **Live Mode**:
   - **Voice Input (Optional)** $\rightarrow$ `stt_engine.py` (`local` or `elevenlabs` cloud STT) writes recognized text directly into the **Text Input Box** (the exact same box where users type normal text).
   - **Text Input Box** $\rightarrow$ `gloss_planner.py` (`Fuzzy NLP algorithm` or `LLM`, configured via `GLOSS_PLANNER_MODE`) resolves the text into an ordered gloss sequence.
   - **3D Avatar Player** streams the gloss sequence from `avatar_store.py`.
2. **Learn Mode**:
   - User chooses any gloss from the vocabulary list $\rightarrow$ played in the **same 3D Avatar Player** from the **same Avatar Database**.

### 15.2 Avatar Storage (`storage/avatar/<CLASS>/`, `67` Tracked Points)

Extracted by `model_training_zone/avatar_extract.py` at full capture frame rate (no 64-frame resampling):

| File | Shape | Content |
|---|---|---|
| `hands.npy` | `(ΣF, 42, 3)` | `21 × 2` full MediaPipe hand landmarks |
| `pose.npy` | `(ΣF, 4, 4)` | Shoulders + elbows (`11, 12, 13, 14`) |
| `face.npy` | `(ΣF, 21, 3)` `float16` | `19` contour/feature landmarks + pink inner lips `13, 14` (drive mouth-opening animation) |
| `t.npy` | `(ΣF,)` | Capture timestamps (seconds) |
| `index.json` | — | Class $\rightarrow$ offset, frame count, fps, source file |

Torso, hips, and waist are `0` stored points (static neutral mesh); the throat/head pivot is derived at render time so contributor body shape cannot distort avatar playback.

---

## 16. Glossary Management (`storage/glossary.json`)

- Global, version-independent UTF-8 JSON (`ensure_ascii=False`) mapping base glosses to Bengali.
- **One-time AI batch workflow**: Export untranslated base glosses with `_instruction` template $\rightarrow$ review returned Bengali $\rightarrow$ validate (reject `_`-prefixed keys, `order`, `__`, `type_`, or unknown base glosses; merge non-empty values) $\rightarrow$ atomic temp + rename write.
- **Runtime lookup**: `class.split("__")[0] → glossary[gloss]` in $O(1)$ (falls back to gloss text if untranslated).

---

## 17. Normal Mode vs Contributor Mode (`backend/services/contributor_service.py`)

| Aspect | Normal Mode (`translate`) | Contributor Mode (`contributor`) |
|---|---|---|
| Purpose | Everyday live communication | Dataset collection, new gloss addition & system growth |
| UI prompts | **None** | Prompted gloss / single "Add new sign" dialog |
| Writes | **None** (read-only DTW/ONNX/Avatar) | Raw takes, `conditions.json`, `pools/`, `memory/`, `avatar/` |

### 17.1 Guided New-Gloss / Repetition Flow

1. **Single Dialog (asked once)**: `Gloss name` (uppercase, underscores allowed), `Sign type` (`type_01` or auto-next), `Category`, `Region`, `Contributor ID` (`c_NN`).
2. **Automatic Capture Loop (`WBSL_NEW_GLOSS_MIN_TAKES=15`)**: Beep $\rightarrow$ raise $\rightarrow$ sign $\rightarrow$ 6-frame lower latch $\rightarrow$ `1.5 s` prep gap (`R` redoes last rep; `Esc` saves partial progress).
3. **Quality Gate**: Verifies hands visible, FPS `≥ 3`, missing-hand share `≤ 50%`, and checks against `> 3 MAD` outliers. Low-quality takes are kept as `hard` and do not count toward clean reference targets.
4. **Three Immediate Outputs**:
   - **DTW Memory (`storage/memory/<CLASS>/`)**: `(64, 166..235)` clip written at once—new signs work live in `SIGN` mode immediately.
   - **Clip-Hash Pool Split (`storage/pools/`)**: Assigned deterministically by clip hash (grouped by video / signer / session) to `train`, `val`, or `held_out`.
   - **Avatar Database & Gloss Planner**: Cleanest repetition runs through `avatar_extract.py` to write `hands.npy`, `pose.npy`, `face.npy` into `storage/avatar/<CLASS>/` and register the gloss in `gloss_planner.py`.

---

## 18. Offline Training Zone, Calibration & Deploy Gate (`model_training_zone/`)

Offline training never blocks live inference and runs strictly inside `model_training_zone/` (`≤ 2` CPU workers or GPU, paused if live camera is active):

1. **`extract.py`**: Reads `storage/dataset/` + `storage/pools/` and computes `(N, 64, 166..235)` feature arrays via `backend/recognition/features.py` (exact shared path).
2. **`train.py`**: Trains the **5-Stream TCN-BiLSTM-Attention** ONNX model (`AdamW` `lr 2e-3`, `wd 1e-2`, `EMA`, one-cycle `15` epochs, early stop `10`, batch `32`, clip norm `1.0`, label smoothing `0.1` + `SupCon`; numeric-only augmentation) strictly on `train` and `val`. **Never sees `held_out`.** Verifies PyTorch vs ONNX Runtime parity (`< 1e-3` max abs diff).
3. **`calibrate.py`**: Evaluates strictly on `held_out` (with leave-one-out for clips also present in DTW memory) to compute per-class DTW LOO scales (`dtw_scales.json`), temperature scaling, and **Calibrated Stacker** weights (`calibration.json`).
4. **`deploy_gate.py` (Champion vs Challenger)**: Promotes `versions/vNNN/` and swaps `models/active.json` **only if** the challenger beats the active champion on `held_out` (overall accuracy, confident-wrong rate, and look-alike pair split, with no old-class F1 regression). Failures append reasons to `storage/logs/learning.log`.
5. **`avatar_extract.py`**: Rebuilds or updates `storage/avatar/` (`hands.npy`, `pose.npy`, `face.npy`, `t.npy`, `index.json`).

---

## 19. Model Versioning, Hot-Swap & Rollback

- **Self-contained bundle (`storage/models/versions/vNNN/`)**: `model.onnx`, `model.pt`, `classes.json`, `calibration.json`, `dtw_scales.json`, `report.json`. Keep the latest `5` versions.
- **Atomic deployment (`storage/models/active.json`)**: `{"active": "v002", "previous": "v001"}` swapped via atomic temp-write + rename.
- **Live hot-swap**: `backend/main.py` watches `active.json`, reloads `onnx_engine`, `dtw_engine`, `stacker`, and `avatar_store`, and broadcasts `model_version_changed` over `WSS /ws/landmarks`.
- **Rollback**: Repoint `active` back to `previous` in `active.json`—instant, zero file copies.

---

## 20. Data Governance & Clip Metadata

- **Consent & pseudonymity**: Recorded once per contributor (`c_NN`).
- **Deterministic split**: Assigned by video / signer / session and clip hash at ingestion; no clip or signer leaks across `train`, `val`, and `held_out`.
- **Variety plan**: `60–70%` `clean`, `30–40%` deliberately varied (`front`, `a20`, `a30`, `slow`, `fast`, `dim`, `near`, `far`; take types `clean`, `hard`, `acc`, `manual`). Target `10–20+` signers per sign.
- **Retention & audit**: Clips are never bulk-deleted for quality; `5%` of accepted clips are re-audited; newly added glosses require a second checker before full ONNX promotion (`≥ 10` verified takes from `> 1` contributor).
- **`conditions.json` (one per contributor folder)**: Stores FPS, lighting score, device, dominant hand, filled share, `rule_version`, `[start, end]` cut indices, `region`, and `category`.

---

## 21. Backend API, WebSocket & JSON Inventory

### 21.1 Backend Endpoints (`port 8200`, HTTPS/WSS)

| Router | Endpoint | Purpose |
|---|---|---|
| `ws.py` | `WSS /ws/landmarks` | Live landmark streaming, recognition push, `model_version_changed` broadcast |
| `ws.py` | `WSS /ws/signal-relay` | Phone-to-PC WebRTC SDP/ICE pairing (video stays P2P) |
| `recognize.py` | `POST /api/recognize/landmark-sequence` | Clip builder $\rightarrow$ ONNX $\rightarrow$ DTW Stage 1/2 $\rightarrow$ Pairwise $\rightarrow$ Calibrated Stacker |
| `multimodal.py` | `POST /api/draw`, `POST /api/gesture` | Saves stroke/blurred-crop PNG + queues Vision LLM |
| `multimodal.py` | `POST /api/sentence`, `POST /api/tts` | Single-call Bengali utterance builder + tiered TTS audio |
| `avatar.py` | `POST /api/stt`, `POST /api/avatar/plan`, `GET /api/avatar/{class}` | Local/11Labs STT $\rightarrow$ Text Box, Fuzzy/LLM Gloss Planner, serves `hands/pose/face.npy` |
| `contributor.py` | `GET /api/contributor/prompt`, `POST /api/contributor/submit` | Guided session, Quality Gate, DTW memory write, pool assignment, Avatar export |
| `admin.py` | `GET /api/admin/health`, `/models`, `/clips`, `POST /activate`, `/rollback`, `/rescan` | Ops, inspection, manual single-take management, version control |

### 21.2 JSON File Inventory

| # | File | Purpose |
|---|---|---|
| 1 | `storage/dataset/.../<c_NN>/conditions.json` | Recording metadata, FPS, lighting, filled share, `rule_version`, cut indices, region, category |
| 2 | `storage/pools/{train,val,held_out}.json` | Deterministic clip-hash split manifests |
| 3 | `storage/glossary.json` | Global base-gloss $\rightarrow$ Bengali UTF-8 dictionary |
| 4 | `storage/text_buffer.json` | Persisted collector glosses, Bengali line, and mood windows |
| 5 | `storage/models/active.json` | Atomic active/previous version pointer |
| 6 | `storage/models/versions/vNNN/classes.json` | Logit-ordered class IDs (`GLOSS__type_NN`) |
| 7 | `storage/models/versions/vNNN/calibration.json` | Held-out-fit stacker weights & temperature scaling |
| 8 | `storage/models/versions/vNNN/dtw_scales.json` | Per-class LOO scales for part-by-part DTW |
| 9 | `storage/models/versions/vNNN/report.json` | Validation & held-out metrics, Deploy Gate status, confusion matrix |
| 10 | `storage/avatar/index.json` | Avatar frame offsets, fps, and source clip map |

---

## 22. Continuous Sentence Signing Extension

Signs performed below the rest line or with hands held continuously up are marked `manual` in vocabulary metadata and captured via manual triggers until the 3-state transition labeller (`SIGN`, `TRANSITION`, `REST`) separates fluent mid-air transitions.

---

## 23. Execution Order

**Offline Training & Calibration (`model_training_zone/`):**
```bash
python -m model_training_zone.extract        # dataset + contributor clips -> pooled features
python -m model_training_zone.train          # train multi-stream ONNX + parity check (< 1e-3)
python -m model_training_zone.calibrate      # fit stacker, temp & DTW LOO scales on held_out
python -m model_training_zone.deploy_gate    # deploy only if challenger beats active on held_out
python -m model_training_zone.avatar_extract # build/refresh storage/avatar/
```

**Production Runtime:**
```bash
python -m backend.run                        # FastAPI HTTPS + WSS on port 8200
cd frontend && npm run dev                   # Next.js existing UI on port 3000
```
