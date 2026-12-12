# WBSL Bridge — Release 1.0
## Technical Documentation, System Architecture & Roadmap

West Bengal Sign Language Translation & Research System

| Document control | |
|---|---|
| Release | 1.0 (first public/academic release, evaluated prototype) |
| Document date | 12 December 2026 |
| Live evaluation | 29 November 2026 (Section 12) |
| Scope | backend, Sign-to-Text frontend, Text-to-Sign frontend, model training zone |
| Status | Working end-to-end prototype; known limitations documented honestly (Section 15) |

---

## 1. Project Identification

**Academic title:**
WBSL Bridge: Intent-Aware Bidirectional Sign Language Communication for the Deaf
Community of West Bengal with Unknown Sign Handling and Community-Driven Growth

| Role | Name | Roll number | Responsibility |
|---|---|---|---|
| Project Lead & System Developer | Sabir Ali Mondal | 34900123032 | Architecture and complete system implementation |
| Dataset Building | Koushaki Singha | 34900124074 | First WBSL dataset collection, West Bengal |
| Dataset Building | Monirul Halder | 34900123021 | First WBSL dataset collection, West Bengal |
| Dataset Building | Firdos Shakih | 34900123011 | First WBSL dataset collection, West Bengal |

**Mentor:** Prof. Prabir Kr. Naskar
**Department:** Computer Science and Engineering, Cooch Behar Government Engineering College
**Year:** 2026

---

## 2. Abstract

WBSL Bridge is a bidirectional, real-time sign language communication platform for
the Deaf community of West Bengal, where WBSL, ISL and BdSL varieties are used —
often mixed. The forward path converts camera signing into glosses using a hybrid
BiLSTM + part-robust DTW recogniser, then into natural West Bengal Bengali via a
constrained LLM, and finally into speech. The reverse path converts typed or
spoken Bengali/English into a vocabulary-verified gloss sequence played by a
landmark-driven 3D avatar. The system runs core recognition on CPU-only budget
hardware, transmits only landmark coordinates for recognition (privacy-first),
and offers user-selectable local or cloud AI at every stage. A dedicated data
collector tool and field survey produced the first continuous WBSL-focused
dataset for the region. A 29-minute live evaluation on 29 November 2026 observed
93.44% vocabulary coverage (57/61 classes recognised at least once after retries;
this is coverage, not formal accuracy).

---

## 3. Problem Statement & Research Gaps

The literature review identified 18 gaps; 14 remain fully open. Verified context:

- Zero systems handling continuous signs for the West Bengal region.
- Zero tools supporting mixed WBSL/ISL/BdSL signing.
- Zero WBSL/ISL/BdSL → Bengali translators; zero projects from WB universities.
- Existing "Bengali Sign Language" technology targets Bangladesh BdSL or Delhi
  ISL — linguistically distinct varieties (Johnson & Johnson, 2016).
- Only prior regional resource: approximately 170 Wikisigns entries.

| Gap | Statement | Status at project start |
|---|---|---|
| G4 | No AI/ML work on WBSL/ISL/BdSL as used in West Bengal | Verified |
| G15 | WBSL ≠ ISL ≠ BdSL: linguistic distinctness ignored by existing tech | Verified |
| G6 | No sign → grammatically correct Bengali translation for WB | Open |
| G7 | No sign system uses an LLM with anti-hallucination constraints | Open |
| G10 | Bidirectional communication undeployed (Google SL2T is forward-only) | Open |
| G13 | Low-resource transfer: what works without 100,000+ hours of data? | Open |

**Positioning:** WBSL Bridge does not replicate Google DeepMind SL2T scale. It
investigates whether high-resource architectural principles transfer to a
severely low-resource, regionally specific ecosystem with Bengali output,
budget-device deployment and bidirectional communication.

---

## 4. Objectives & Scope

### Objectives
1. Collect the missing regional data (dedicated collector tool + field survey).
2. Recognise continuous signs robustly on CPU, without buttons or pauses.
3. Generate grammatically correct West Bengal Bengali, online or fully offline.
4. Communicate both ways: sign → Bengali speech, and Bengali text/speech → sign.
5. Keep every AI provider user-selectable; never use paid services implicitly.
6. Preserve privacy: landmark-only recognition; optional, throttled emotion images.
7. Make every model artefact verifiable, versioned and inspectable.

### In scope (Release 1.0)
- Live Sign-to-Text with auto-clipping, PC or phone camera (WebRTC, LAN).
- Hybrid recognition over a 61-class active vocabulary (model-dependent).
- Bengali NLG (streamed), free/premium TTS, local/premium STT.
- Text-to-Sign translation, Learn Signs mode, continuous 3D avatar playback.
- Optional 7-class facial emotion (separate from recognition).
- Admin model registry, reports, confusion matrix, training-data viewer with
  per-clip prediction; conversation notes with exact AI input/output records.
- Training pipeline: extraction, BiLSTM training, ONNX verification, deployment.

### Out of scope (Release 1.0)
- Full unknown-sign honesty layer UI (foundations exist; roadmap v1.5).
- Community contribution intake and human-review workflow (roadmap v1.5).
- Cross-network phone links (no STUN/TURN), account authentication.
- Simultaneous full-duplex conversation: the two directions are separate,
  user-selected workflows.

---

## 5. Design Principles

| Principle | Implementation |
|---|---|
| Never stop the live loop | Detection, recording and recognition fully decoupled; async recognition queue |
| Train/serve parity | One 98-feature contract implemented identically in training, backend, browser; asserted and numerically verified |
| Landmark-only privacy | Active recognition transmits coordinates, not images; emotion snapshots optional, ≥5 s apart |
| Local-first, selectable AI | LLM/STT/TTS each local or cloud; premium engines never auto-fallback |
| Fail-fast configuration | Root `.env` validated at import; nothing hardcoded |
| Verifiable artefacts | Versioned runs, JSON reports, ONNX parity gate, atomic deployment |

---

## 6. Numbered Architecture Diagrams

### Diagram 1 — End-to-End System Architecture

```text
+------------------------------------ CLIENT DEVICES ------------------------------------+
|  PC BROWSER (Next.js frontend)                     PHONE BROWSER (/phone page)           |
|  +-------------------------------+   QR pairing    +------------------------------+      |
|  | Sign-to-Text page             |<--------------->| getUserMedia (rear camera)   |      |
|  |  <video> PC cam / remote track|  WebRTC video   | 1080p30, 720p fallback       |      |
|  |  Holistic Web Worker (GPU/CPU)|================>| torch / flip / wake-lock     |      |
|  |  Rule engine + raw buffers    |  peer-to-peer   | NO recognition on phone      |      |
|  |  Async recognition queue      |                 +--------------+---------------+      |
|  +---------------+---------------+                                |                      |
|  +---------------+---------------+                 JSON signalling| (offer/answer/ICE)   |
|  | Text-to-Sign page             |                                |                      |
|  |  Mic -> 5 s WAV slices        |                                |                      |
|  |  Gloss planner + 3D avatar    |                                |                      |
|  +---------------+---------------+                                |                      |
+------------------|------------------------------------------------|----------------------+
                   | HTTPS / WSS / SSE                              | WSS relay only
                   v                                                v
+--------------------------------- FASTAPI BACKEND (HTTPS, LAN) ---------------------------+
|  /ws/signal/{room}/{role}   1:1 room relay (video never passes through backend)            |
|  /api/phone/link            persistent or temporary room + QR URL                          |
|                                                                                          |
|  RECOGNITION                              AI SERVICES                ADMIN / OPS           |
|  /api/recognize/landmark-sequence         /api/nlg/stream (SSE)      /api/admin/models     |
|    validate -> hand-hold repair           /api/nlg/generate-seq      /rescan /activate     |
|    build_clip2 (repair ladder)            /api/text-to-sign[/llm]    /report /confusion    |
|    hybrid_recognize:                      /api/stt (VAD+HIMA)        /training-data clips  |
|      DL: ONNX BiLSTM, 4 TTA variants      /api/tts/generate          /api/system/health    |
|      DTW: screen -> deep + chamfer        /api/simulation/frames       (model contract)    |
|      fuse -> decide -> label+confidence   /api/stream/emotion-frame                        |
|                                                                                          |
|  LEGACY COMPAT: /api/stream/ws (JPEG), /api/stream/landmarks (WBLS v1 binary)              |
+------------------+---------------------------+-------------------------------------------+
                   v                           v
+------ MODEL ARTEFACTS (versioned) ------+   +------ EXTERNAL / LOCAL AI PROVIDERS -------+
| models/onnx_models/<id>/                |   | LLM: local server OR cloud (AI_MODE)       |
|   sign_daily_lstm.onnx (64x98->logits)  |   | STT: HIMA local ONNX OR ElevenLabs Scribe  |
|   sign_daily_classes.json               |   | TTS: BanglaTTS/local-en OR Edge (TTS_MODE) |
|   en-to-bn-stock.json (gloss->bn)       |   |      OR ElevenLabs v3 (independent)        |
|   daily_report / confusion_matrix       |   | Explicit selection; no silent fallback     |
|   training_data/features (DTW refs)     |   | between local, online, and premium engines |
|   avatar/<GLOSS>/ hands/pose/face/t.npy |   +--------------------------------------------+
| models/emotion/vit_emotion.onnx         |
| models/active_model.json                |
+-------------------^---------------------+
                    | atomic deploy after verification
+-------------------+---------------------+
| MODEL TRAINING ZONE                       |
|  extract.py: ISL_VIDEO -> (N,64,98) npy   |
|  train.py:  BiLSTM train -> ONNX -> gate  |
|  avatar_extract.py: cached landmarks->3D  |
+-------------------------------------------+
```

### Diagram 2 — Sign-to-Text Continuous Detection & Recognition

```text
CAMERA (PC getUserMedia OR phone WebRTC track)
   v
<video> ---- capture tick 33 ms (skip unchanged currentTime)
   v  native-resolution ImageBitmap (zero-copy transfer, no JPEG)
+--------------------------- BROWSER WEB WORKER (one inference at a time) -----------------+
| 1. Lighting sample 64x64; if mean in (90,170) and std>50 skip,                            |
|    else adaptive gamma + 8x8 tiled CLAHE in LAB (pure TypeScript)                        |
| 2. HolisticLandmarker.detectForVideo (GPU, CPU fallback) -> pose/hands/face              |
| 3. Hand-in-use: pose wrist above waist line by >0.05 shoulder-widths                     |
| 4. Missing raised hand -> HandLandmarker rescue crops 0.30/0.45/0.60 (min 64 px),        |
|    full-frame fallback; accept dist<0.30, reject duplicates <0.03                        |
| 5. Motion-hold last hand with pose wrist up to 4 frames                                  |
| 6. Pack landmarks + compute 98 features locally                                          |
+---------------------------+--------------------------------------------------------------+
                            v postMessage (transferables)
+--------------------------- PAGE RULE ENGINE ----------------------------------------------+
|  IDLE -- either wrist raised (vis>=0.5, 1 frame) --> RECORDING                            |
|  RECORDING: raw buffer (cap 600 -> stride x2); movement RMS refresh                       |
|    shape>=0.03 / palm>=0.04 / wrist>=0.025; tracking-loss grace 250 ms                    |
|   +-- both wrists below waist by 0.18 sw (1 frame) --> FINALIZE (instant)                 |
|   +-- inactivity fallback 2-6 s (default 6 s) --------> FINALIZE + release latch          |
|   +-- HARD CAP 6000 ms -------------------------------> FINALIZE + release latch          |
|  FINALIZE: detach buffer, reset to IDLE same frame; guards: >=1 valid frame,              |
|    duration >=1000 ms submission guard; latch = 6 both-down frames before re-arm          |
+---------------------------+--------------------------------------------------------------+
                            v exactly-once submit, session/generation-guarded
+--------------------------- ASYNC RECOGNITION QUEUE ---------------------------------------+
| ordered promise chain; 15 s timeout; AbortController on stop; stale results dropped        |
+---------------------------+--------------------------------------------------------------+
                            v POST /api/recognize/landmark-sequence
+--------------------------- FASTAPI BACKEND -----------------------------------------------+
| validate groups -> hand-holder repair -> build_clip2 ladder:                               |
|   nearest-valid fill -> completeness select 64 (gap<=5) -> stretch -> pose-only            |
|   -> single-frame (quality note); per-part masks LH/RH/BOTH/BODY/FACE/REST                 |
| HYBRID: DL softmax over 4 TTA warps (.40/.20/.20/.20)                                      |
|   DTW screen (3 cover-refs/class) -> union DL top5 + screen top8 -> banded part-DTW        |
|   (band10,k3) -> LOO scale -> fuse 0.5/0.5 -> decide v2; close finalists:                  |
|   deep DTW (band16,k5) + chamfer 0.20 -> label, confidence, margin, top3, low flag         |
+---------------------------+--------------------------------------------------------------+
                            v
RESULT UI -> auto-append (threshold) -> speech-bubble gloss chips (Bengali above English
from model en-to-bn-stock.json) -> optional Simple Gloss Reader (/api/tts/generate is_gloss=true)
-> /api/nlg/stream (SSE, emotion summary) -> Bengali text -> /api/tts/generate -> audio

SIDE PATH (never blocks signs): every >=5 s, 480 px JPEG -> /api/stream/emotion-frame
(rate-limited, 1 MB cap, non-blocking lock) -> ViT emotion -> summarised for NLG
```

### Diagram 3 — Training, Verification & Model Lifecycle

```text
ISL_VIDEO/<GLOSS>/*.mp4  (collected via WBSL Data Collector + field survey)
   v
+--------------------------- extract.py (process pool, workers <= 16) ---------------------+
| detectors created once per worker; tracking reset per video; console silenced             |
| cache key sha1(version|path|size|mtime_ns); avatar_extract reuses (never detect twice)    |
| decode (downscale >960 px) -> Holistic -> hand rescue (nearest wrist <0.30)               |
| span machine: TRIGGER 3, PRE-ROLL 8, END 10, KEEP-TAIL 2; longest span; unclosed flagged  |
| completeness: face ok, shoulders/elbows vis>=0.5, sw>1 px, in-use hands all-21, palm>1 px |
| 64 evenly-spaced complete frames (gap<=5) -> 98 features/frame                            |
| crash tolerance: pool break -> requeue; 2 strikes -> solo run -> blame video              |
+---------------------------+--------------------------------------------------------------+
                            v
features/<run_id>/<GLOSS>.npy (N,64,98) + extract_report.json
   v
+--------------------------- train.py ------------------------------------------------------+
| split BY VIDEO 20% (min 2/class); norm stats train-only, in-use frames for hand columns    |
| aug x4/epoch: crop<=10%/end, rot +/-8deg, scale 0.95-1.05, noise 0.01 (gated;              |
|   never flags/duration/unused zeros)                                                       |
| SignNet: [baked mean/std + gate buffers] -> BiLSTM 2x128 bi -> LayerNorm                   |
|   -> attention (masked to active frames) -> dropout 0.3 -> logits                          |
| AdamW 2e-3 / wd 1e-2, OneCycle, batch 32, <=15 epochs, early-stop 10,                       |
| label smoothing 0.1, clip 1.0, seed 42; best epoch by val acc then loss                    |
+---------------------------+--------------------------------------------------------------+
                            v
EXPORT GATE: ONNX opset 17, raw (batch,64,98) -> logits;
  PyTorch vs ORT max |diff| < 1e-3 incl. batch-1; FAIL -> nothing deployed
  PASS -> atomic os.replace(.staging_<id> -> <id>)
                            v
models/onnx_models/<id>/ (onnx, classes, report, confusion, training_data, avatar)
        +-------------------+----------------------+
        v                                          v
avatar_extract.py (cache -> 3D arrays)      ModelRegistry: contract validation,
                                            active_model.json, hot-swap + rollback,
                                            health contract, DTW PartBank preload,
                                            numba warmup + dummy recognition
```

### Diagram 4 — Text/Speech-to-Sign Reverse Pipeline

```text
MICROPHONE                                  TEXTAREA (Bengali/English)
   v AudioContext PCM -> 5 s slices -> 16 kHz -> client PCM16 WAV      |
   v POST /api/stt                                                     |
+----------------- STT ENGINE -----------------+                     |
| Silero VAD speech chunks; HIMA-ASR INT8 CPU: |                     |
| encoder ONCE -> language head -> decoder     |                     |
| ONE native-script transcript; loop-cut +     |                     |
| boundary dedup; ElevenLabs explicit-only     |                     |
+-----------------+----------------------------+                     |
                  v ordered commit, retries (local x2),              |
                    failed-slice retry, auto-stop 4 silent slices    |
                  +-------------> input text <----------------------+
                 v                                       v
   OFFLINE MATCHER (/api/text-to-sign)      LLM PLANNER (/api/text-to-sign/llm)
   exact phrase -> fuzzy (>=0.88, margin    strict AVAILABLE list; JSON output;
   0.08) -> word (>=0.85, margin 0.10)      post-validate: drop non-vocabulary
                 +-------------------+-------------------+
                                     v
              gloss_sequence + unsupported_concepts (red highlight)
                                     v GET /api/simulation/frames (parallel, unique)
              hands (T,42,3) + pose (T,8,4) + face (T,19,3) + t -> concat segments
+----------------- 3D AVATAR (react-three-fiber) -----------------+
| solver: median-torso alignment, z-clamp, wrist snap, head       |
| fallback, face fit, outlier rejection; exponential smoothing    |
| rigs: procedural torso/head/arms/articulated hands/face lines   |
| 30 fps playback, segment progress; Learn Signs single-gloss     |
| WebGL probe -> graceful unavailable fallback                    |
+-----------------------------------------------------------------+
```

---

## 7. Repository & Module Map

```text
WBSL Bridge
├── backend/
│   ├── config.py            Fail-fast root .env loader
│   ├── run.py               HTTPS runner (--reload, --force-cert)
│   ├── lan_cert.py          LAN TLS certificate, auto-regenerated on IP change
│   ├── main.py              Routes: recognition, streaming, NLG, STT, TTS, phone, admin
│   ├── extract.py           Live 98-feature extraction (mirrors training math)
│   ├── pose.py              8-point pose contract
│   ├── streaming.py         Per-session state (legacy server-frame path, LRU 64)
│   ├── dtw_engine.py        Hybrid part-robust DTW + DL engine (numba kernels)
│   ├── landmark_protocol.py WBLS v1 binary packet parser/validator
│   ├── emotion_engine.py    Optional ViT ONNX emotion (7 classes)
│   ├── llm_engine.py        Bengali NLG + gloss planner (OpenAI-compatible)
│   ├── stt_engine.py        HIMA-ASR INT8 + Silero VAD; optional ElevenLabs Scribe
│   └── tts_engine.py        Central TTS router (TTS_MODE, en-to-bn-stock, EN/BN, ElevenLabs v3)
├── frontend/src/
│   ├── app/sign-to-text/page.tsx        Live page, speech bubble, word search, voice panel, notes
│   ├── app/text-to-sign/page.tsx        Translate + Learn tabs, continuous voice STT
│   ├── app/about/page.tsx               Research framing, gaps, team, roadmap
│   ├── workers/signToTextHolistic.worker.ts  Holistic + rescue + hold + 98 features
│   ├── workers/imageEnhancement.ts      Pure-TS gamma + tiled CLAHE (LAB)
│   ├── lib/signDetectionRules.ts        Boundary, deadlines, movement, session guards
│   ├── lib/sign_detection_config.ts     Single source of truth for thresholds
│   ├── lib/liveStore.ts                 Mutable live state, low-frequency subscribers
│   ├── components/camera/               Framing guide, smoothed skeleton overlay
│   ├── components/simulation/           Avatar solver, rigs, continuous player
│   └── components/notes/                Conversation notes + exact AI record
└── model_training_zone/
    ├── extract.py           Video -> (N,64,98), crash-tolerant pool, cache
    ├── train.py             BiLSTM training, ONNX export, verification gate
    └── avatar_extract.py    Cached landmarks -> per-gloss 3D arrays
```

---

## 8. Technology Stack

| Layer | Technology |
|---|---|
| Frontend | Next.js 16, React 19, TypeScript, Tailwind CSS, TanStack Query, Zustand, Framer Motion, Recharts, Zod |
| Browser ML | MediaPipe Tasks Vision (Holistic + Hand Landmarker), Web Worker, GPU delegate with CPU fallback |
| 3D | three.js, @react-three/fiber, drei |
| Backend | FastAPI, Uvicorn (HTTPS), ONNX Runtime (CPU), numba, NumPy, OpenCV, MediaPipe |
| Sign model | BiLSTM 2×128 bidirectional + LayerNorm + attention, ONNX opset 17 |
| Fusion | Part-robust DTW over archived training references + DL probability fusion |
| Emotion | ViT ONNX + FaceMesh crop (optional model file) |
| STT | HIMA-ASR ONNX INT8 + Silero VAD; optional ElevenLabs Scribe |
| NLG | OpenAI-compatible LLM; AI_MODE offline (local) / online (cloud) |
| TTS | `TTS_MODE=local` (BanglaTTS Bengali + Windows `System.Speech` offline English) or `online` (Edge TTS `bn-BD` / `en-IN`); `ElevenLabs eleven_v3`; per-model `en-to-bn-stock.json` |
| Transport | WebRTC (phone video P2P), WebSocket (binary landmarks / legacy JPEG), SSE |

---

## 9. Core Data Contracts

### 9.1 The 98-feature vector (per frame)

Shoulder box: origin = shoulder midpoint; x-axis = right-to-left shoulder line;
y up; unit = shoulder width; z positive towards camera. Handshape additionally
wrist-relative, palm-length scaled, rotation-canonicalised; left palm normal
mirrored. Hand-to-face distances are 2-D (hand z and face z are not comparable).

| Offset | Width | Group | Meaning |
|---|---|---|---|
| 0 | 66 | handshape | 2 hands × 11 points × xyz, canonicalised |
| 66 | 12 | palm_dir_normal | per hand: direction xyz + palm normal xyz |
| 78 | 4 | wrist_pos | Lx,Ly,Rx,Ry |
| 82 | 4 | elbows | Lx,Ly,Rx,Ry |
| 86 | 6 | wrist_face_dist | per hand: forehead, mouth, chin |
| 92 | 3 | head | mouth x,y; forehead–chin tilt |
| 95 | 2 | hand_flags | left/right in use |
| 97 | 1 | duration | span seconds |

Model input `sequence (batch, 64, 98) float32 RAW`; standardisation and unused-hand
gating are baked into the ONNX graph as buffers. Zero runtime preprocessing drift.

### 9.2 WBLS v1 binary landmark packet (legacy stream)

Little-endian header (magic, version, flags, seq u32, capture f64, max-span f32,
W/H u16, group counts, session id, inference f32) + float32 points
(x, y, z, visibility, presence). Groups 8/21/21/21; ≈1.5 KB max; strict validation
including wrap-safe monotonic sequence and session match.

### 9.3 API surface

| Group | Endpoints |
|---|---|
| Recognition | `POST /api/recognize/landmark-sequence` (active); `/api/stream/frame`, `WS /api/stream/ws`, `WS /api/stream/landmarks` (compat) |
| Emotion | `POST /api/stream/emotion-frame` (≥5 s, ≤1 MB, ≤4096 px) |
| NLG | `/api/nlg/stream` (SSE), `/generate`, `/generate-sequence`, `/status` |
| Text-to-Sign | `/api/text-to-sign`, `/api/text-to-sign/llm`, `/vocabulary` |
| Avatar | `/api/simulation/frames`, `/api/coverage` (includes `stock_translation` from `en-to-bn-stock.json`) |
| STT / TTS | `/api/stt`, `/api/stt/status`; `/api/tts/generate` (`is_gloss`, global `voice`), `/voices` (`tts_mode`), `/audio/{file}` (`no-store`) |
| Phone | `/api/phone/link`, `/phone`, `WS /ws/signal/{room}/{role}` |
| Admin / Ops | `/api/system/health` (contract + `tts_mode`), `/api/admin/models` (+rescan/activate), `/report`, `/confusion`, `/training-data` (+per-clip classify), `/api/admin/stats` |

---

## 10. Release 1.0 Feature Inventory

| Feature | State |
|---|---|
| Live sign recognition, button-free auto-clipping, continuous repeat detection | Shipped |
| PC camera + phone camera (QR-paired WebRTC, LAN) | Shipped |
| Landmark pipeline: shoulder-normalised 98 features, 64-frame clips | Shipped |
| Hybrid BiLSTM ONNX + multi-view part-robust DTW, CPU inference | Shipped |
| Optional 7-class emotion (installable model) | Shipped (optional) |
| Sign → streamed Bengali NLG → centralised TTS (`TTS_MODE` + global Female/Male voice) | Shipped |
| Simple Gloss Reader with per-model `en-to-bn-stock.json` & language-aware EN/BN TTS | Shipped |
| Searchable Sign-to-Text speech bubble (Bengali above English chips) & voice panel | Shipped |
| Bengali text/speech → vocabulary-verified gloss sequence, unsupported reporting | Shipped |
| Learn Signs: search active vocabulary, avatar preview | Shipped |
| Continuous multi-sign avatar playback with segment progress | Shipped |
| Admin training-data viewer: clips, dialects, animated frames, per-clip prediction | Shipped |
| Conversation notes: exact AI input gloss + emotion + output records | Shipped |
| Model registry: hot-swap, rollback, reports, health contract | Shipped |
| WBSL Data Collector tool + field survey | Done (dataset phase) |
| Unknown-sign honesty layer (full UI) | Roadmap v1.5 (foundations: low flags, tentative marking) |
| Community contribution intake + human review | Roadmap v1.5 (viewer ready) |

---

## 11. Technical Challenges Solved

**C1. Continuous detection that never stalls.** Permanent 33 ms capture loop;
`IDLE → RECORDING → FINALIZE → SUBMIT → IDLE` with no global busy lock. Buffer
detached and state reset in the same frame; ordered promise-chain queue (15 s
timeout); exactly-once submission; session-id + camera-generation guards;
AbortControllers; recognition failure never stops detection.
*Files: sign-to-text/page.tsx, signDetectionRules.ts, rule.md.*

**C2. Train/serve/browser feature parity.** One shoulder-box contract implemented
three times; layout asserted at training import; normalisation/gating inside the
ONNX graph; export gate PyTorch vs ORT max logit diff < 1e-3 (incl. batch-1) or
nothing deploys. *Files: train.py, both extractors, worker.*

**C3. Signer/camera invariance.** Shoulder-width units, palm-canonical handshape,
2-D hand-face distances, body-relative rest line (hip line, shoulder fallback).

**C4. Button-free boundaries matching real signing.** Instant start (either
wrist, vis ≥ 0.5, margin 0.05 sw); instant end (both down, margin 0.18 sw, vis
floor 0.25); hard 6 s cap; adjustable 2–6 s inactivity fallback refreshed by RMS
movement; 250 ms tracking-loss grace; 6-frame release latch after timeout.

**C5. Hand dropout recovery.** Multi-scale wrist-crop rescue (0.30/0.45/0.60,
min 64 px) + full-frame fallback with 0.30 distance gate and duplicate
suppression; 4-frame motion hold; server repair ladder (fill → select → stretch
→ pose-only → single-frame) with quality notes and per-part validity masks.

**C6. Poor lighting.** Adaptive gamma + 8×8 tiled CLAHE with bilinear blending,
applied only when a 64×64 sample is outside mean 90–170 / std 50; pure-TS LAB
implementation in the worker; preview untouched; OpenCV mirror on legacy path.

**C7. Honest validation on a small dataset.** Split strictly by video (20%, min
2/class); group-aware augmentation (flags/duration/unused zeros never touched);
dropout 0.3, wd 1e-2, label smoothing 0.1, clipping, OneCycle, early stopping,
best-epoch checkpoint; per-class P/R/F1, top-3 and confusion matrix shipped.

**C8. Confusable-sign accuracy.** DL branch: softmax averaged over 4 temporal
TTA warps (.40/.20/.20/.20) with stability. DTW branch: weighted body-part
channels (LH 1.0, RH 1.0, BOTH 0.85, BODY 0.55, FACE 0.35, REST 0.70),
outlier-pruned refs, cover-set screening, banded alignment (10, k3), LOO
per-class scales, deep pass (16, k5) + chamfer 0.20 tie-break. Transparent
decision (consensus/rescued/DL-kept/DTW-led), calibrated confidence + low flag.
Graceful pure-ONNX fallback without API change.

**C9. Real-time performance and backpressure.** Worker inference off main thread
(GPU→CPU), one-inference guard, zero-copy transfers; UI flush 10 Hz; legacy WS
latest-frame-only queue with seq-ledger window (3 frames / 256 KB, 1.5 s ack
timeout); raw buffer stride doubling at 600; numba warmup; PartBank preload;
hot model swap.

**C10. Phone camera without server video load.** Pure sender page (1080p30,
maintain-resolution, 6 Mbps, wake-lock, torch, flip + mirror metadata); FastAPI
relays only JSON signalling; video is peer-to-peer; LAN TLS certificate
auto-covers current IPs (getUserMedia requires HTTPS).

**C11. Privacy and selectable AI.** Landmark-only recognition (one POST per
sign); emotion is the only image path (≥5 s, 480 px, ≤1 MB, non-blocking 202);
LLM/STT/TTS independently local or cloud; premium consent modals; never silent
fallback (including zero Edge↔BanglaTTS or browser `speechSynthesis` fallback).

**C12. Robust Bengali speech input.** Client-side 16 kHz PCM16 WAV slices;
Silero VAD; HIMA encoder run once, shared by language head and decoder; one
native-script transcript (no transliteration); loop-cut + boundary dedup;
in-order commit, bounded retries, failed-slice retry, silence auto-stop.

**C13. Meaning-faithful NLG and vocabulary-safe reverse mapping.** Strict
Bengali system prompt (subjects, tense, negation scope, question status,
fingerspelling resolution, justified emotion tags only); SSE streaming;
tentative-uncertainty marking. Planner constrained to AVAILABLE and
post-validated; offline matcher with ambiguity margins (0.08/0.10); unsupported
concepts highlighted, never guessed.

**C14. Landmark-driven 3D avatar.** Procedural rigs from 8 pose + 42 hand + 19
face points; median-torso alignment, z-clamp, wrist snap, head fallback,
smoothing; unique glosses fetched once, concatenated timeline, 30 fps instanced
rendering; WebGL fallback; avatar reuses the extraction cache.

**C15. Crash-tolerant, reproducible operations.** Pool strike isolation blames
the exact crashing video; content-keyed atomic caches; numeric versioned runs
with full JSON reports; staging → verify → atomic deploy; registry validation,
persisted active model, hot activation with rollback; admin introspection.

**C16. Environment-controlled TTS & per-model gloss reading.** Standard TTS
routes strictly via `TTS_MODE` (`local` default vs `online`) with no fallback,
while `ElevenLabs eleven_v3` remains independent. Each model bundle stores its
own `en-to-bn-stock.json` (61/61 glosses for `onnx_models/5`), cached in memory
by `(path, mtime_ns)` so live edits or model swaps apply immediately without
affecting recognition. Exact normalised matches speak Bengali; missing/empty
entries retain the original English gloss and route to English pronunciation
(`System.Speech` offline in `local` mode, `en-IN` voices in `online` mode) with
all-caps glosses lowercased to prevent letter-by-letter spelling. A single
centralised `Female`/`Male` selector controls every engine, and the Sign-to-Text
sidebar pairs a speech-bubble chip display (Bengali over English, searchable
word picker) with a collapsible voice panel.

---

## 12. Evaluation & Results

### 12.1 Automated quality gates (every run)

| Gate | Threshold | Enforcement |
|---|---|---|
| Feature layout parity | offsets asserted vs extract.layout_offsets() | train.py import |
| Model contract | rank 3, 64 frames, 98 width, class list | registry discovery/activation |
| ONNX numerical parity | max abs logit diff < 1e-3 (incl. batch-1) | pre-deploy verification |
| Clip sanity | finite, exact (64,98) | load + admin routes |
| Packet integrity | magic/version/counts/ranges/session/seq | landmark_protocol.parse |
| Browser clip integrity | group counts, finite, consistent dimensions | recognition route |
| Traceability | extract_report, daily_report, confusion_matrix, val_rows | every run/model id |

### 12.2 Live session — 29 November 2026

Single continuous session, 20:22–20:51 IST (~29 minutes), tester: Sabir Ali
Mondal. All 61 active-model glosses attempted; results interpreted from the
backend recognition log. Full visual report: `assets/evaluation_2026-11-29.svg`.

| Metric | Value | Status |
|---|---|---|
| Vocabulary coverage (recognised ≥ once, after retries) | 57/61 = 93.44% | Observed |
| Unresolved classes | BUSY, CARROT, CROCODILE, TIGER (6.56%) | Observed |
| Per-attempt correct | ~35% | Estimate (log interpretation) |
| First-attempt correct | 14/61 ≈ 23% | Estimate (log interpretation) |
| Recognition processing time | 38–367 ms | Observed log range |
| Observed processing rate | 1.2–18.1 FPS | Observed log range |

**Coverage after retries is not formal model accuracy.** Attempt counts include
ghost-span artifacts, so the per-attempt estimate is a pessimistic bound.

### 12.3 Key findings

1. **Ghost spans:** ~30 wrong predictions were short spurious spans right after a
   sign request (1.2–2 FPS, 250–370 ms, 50–70% missing-hand frames) — artifacts,
   not genuine sign failures.
2. **Sink classes:** VOLCANO, KNIFE, MAYBE, DEER, MONKEY absorb wrong predictions
   disproportionately (e.g. TIGER→VOLCANO ×3, BUSY→KNIFE ×6).
3. **Confidence is not calibrated:** wrong at 96–100% (MAYBE, KNIFE, WIFE, KEY);
   correct at 41–58% (SPARROW, STILL, TURTLE, CAULIFLOWER). Confidence alone
   cannot gate acceptance.
4. **Consensus overrides:** the hybrid rule occasionally overrode a correct DL
   top-1 (BUSY, TIGER) — rescue thresholds need review.
5. **Session teardown:** WebSocket send-after-close errors at session end in the
   streaming path.

### 12.4 Evaluation caveats

- Results depend on the tester's signing ability: form, speed, hand visibility.
- Counts and per-attempt rates were derived by LLM-assisted analysis of terminal
  output; they are interpretations, not automated metrics, independently
  unverified. A scripted per-attempt protocol (roadmap v1.1) will replace these
  estimates with measured values.

---

## 13. Configuration & Deployment

All configuration lives in the repository-root `.env`, validated at import
(`backend/config.py`): hosts/ports, scheme, CORS origins, Next dev origins, phone
public base URL, LAN probe, certificate DNS/IPs, local-AI host allowlist. The
frontend requires the API/WS base URLs and freezes parsed origins.

```powershell
# Backend (HTTPS required for phone camera)
python -m backend.run --reload
python -m backend.run --force-cert        # after changing network

# Training pipeline
py model_training_zone/extract.py --workers 12
py model_training_zone/train.py
py model_training_zone/avatar_extract.py
```

Runtime knobs: `WBSL_EMOTION_INTERVAL_SECONDS`, `WBSL_EMOTION_ON_SPAN_END`,
`EXTRACT_WORKERS`, `WBSL_DTW_FEATURES_DIR`, `WBSL_DTW_PART_MAP`, `WBSL_DTW_TUNED`,
`AI_MODE` + provider URLs/keys, `TTS_MODE` (`local` default / `online`), `ELEVENLABS_API_KEY`.

Phone pairing: same Wi-Fi/hotspot; scan QR; accept the self-signed certificate on
both devices; tap Start camera on the phone within the 120 s desktop wait.

---

## 14. Failure Handling Matrix

| Failure | Behaviour |
|---|---|
| Recognition error/timeout | Notice; live loop unaffected; queue continues; abort on stop |
| Stale result after restart/clear | Dropped via session + generation guard |
| Hand tracking loss | 250 ms grace; rescue + hold; never treated as hands-down |
| Sign never ends | Hard 6 s cap; release latch prevents instant re-trigger |
| GPU unavailable | CPU fallback; rescue failure disables rescue only |
| numba / DTW refs missing | Pure ONNX, identical response shape |
| Model swap fails contract | 409; previous model rolled back |
| ONNX verification fails | Nothing deployed; staging preserved |
| Worker native crash (extract) | Requeue; repeat offender isolated and reported |
| Emotion busy / rate-limited | 202; retried later; signs unaffected |
| TTS / Premium STT failure | Explicit `config_error` / `tts_unavailable` / error; never silent fallback across engines or browser `speechSynthesis` |
| Missing/empty `en-to-bn-stock.json` | Graceful empty stock; original English gloss spoken via English TTS without error |
| WebGL unavailable | Avatar unavailable state; rest of page functional |

---

## 15. Known Limitations (Honest Scope)

1. **LAN-only phone link:** `iceServers: []`; no STUN/TURN; cross-network unsupported.
2. **Room security:** URL possession is the only credential; temporary rooms have no expiry timer.
3. **Desktop signalling reconnect:** phone retries its socket; the desktop viewer does not after initial connect.
4. **Phone-source UI quirk:** reliable phone start is the QR button; the main toggle may target the PC camera on a fresh page.
5. **Short-sign guard:** clips under 1000 ms are discarded (`MIN_SUBMISSION_DURATION_MS`) — stricter than the rulebook's short-sign intent; under review.
6. **Legacy paths retained:** server JPEG/landmark streaming remains for compatibility; the active path is browser-extracted raw landmarks.
7. **Boundary threshold nuance:** browser waist fallback (0.8 factor / 0.65 torso fraction) differs from the training rest-line fallback (1.3); feature math identical, heuristics tuned per context.
8. **Confidence calibration and sink classes:** documented in Section 12; fixes scheduled in the roadmap.
9. **Device dependence:** phone resolution, frame rate, torch and background behaviour are requested, not guaranteed.
10. **Bidirectional, not full-duplex:** the two translation directions are separate user-selected workflows.

---

## 16. Roadmap

### 16.1 Completed and active (dataset programme)

| Milestone | Status |
|---|---|
| WBSL Data Collector tool (first continuous WBSL/ISL/BdSL dataset for WB) | Done |
| Field survey with community verification data | Done |
| Expanded sign vocabulary (more WBSL-specific signs) | Active |

### 16.2 Release train

| Release | Theme | Contents |
|---|---|---|
| **v1.0** | This release | Everything in Section 10 |
| **v1.1** | Evaluation quick wins | Ghost-span gate (reject spans with FPS < 3 and > 50% missing-hand frames); guard WebSocket sends after close; log intended label per attempt; scripted evaluation protocol (first-attempt accuracy, mean attempts-to-success, latency percentiles) to replace LLM estimates; review the 1000 ms short-sign guard |
| **v1.2** | Data & model quality | More samples for BUSY, CARROT, CROCODILE, TIGER; hard negatives vs KNIFE, VOLCANO; calibrate/down-weight sink classes (MAYBE, KNIFE, VOLCANO, DEER, MONKEY); review consensus/rescue thresholds where DL top-1 was overridden; confidence calibration; continue vocabulary expansion |
| **v1.5** | Honesty & community | Unknown-sign handling: report "Not sure" with tentative candidates instead of forcing a classification (builds on existing low flags and tentative marking); privacy-first landmark contribution intake + human-review workflow (admin viewer already supports animated inspection and predictions); per-sign visual references (image/GIF/short video) alongside avatar playback in Learn Signs |
| **v2.0** | Reach & robustness | Pan-India regional sign languages via the reusable collector tool; STUN/TURN and authenticated rooms for cross-network phone links; desktop signalling reconnection; phone-source toggle fix; broader dialect coverage |

### 16.3 Guiding constraint

AUTOMATE · ANALYSE · EXPLAIN · SIMULATE · EVIDENCE · HUMAN DECIDES

Community data stays privacy-first (landmarks, not video); human verification
gates every contribution; the system reports uncertainty rather than inventing
signs or meanings.

---

## 17. References (selected)

1. Johnson & Johnson (2016) — linguistic distinctness of sign varieties in the
   Bengal region (as cited in the project literature review).
2. Hochreiter, S. & Schmidhuber, J. (1997). Long Short-Term Memory. *Neural Computation*.
3. Sakoe, H. & Chiba, S. (1978). Dynamic programming algorithm optimization for
   spoken word recognition. *IEEE Trans. ASSP*.
4. Lugaresi, C. et al. (2019). MediaPipe: A Framework for Building Perception
   Pipelines. arXiv:1906.08172.
5. ONNX Runtime — Microsoft, onnxruntime.ai.
6. HIMA-ASR ONNX (Prahaladha), Silero VAD, Edge TTS, BanglaTTS, ElevenLabs —
   engine documentation as integrated in `stt_engine.py` / `tts_engine.py`.

---

*WBSL Bridge · Release 1.0 · CSE, Cooch Behar Government Engineering College · 2026*