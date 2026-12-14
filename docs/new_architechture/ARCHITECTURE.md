Save as `ARCHITECTURE.md`.

---

# WBSL Bridge — The Unified Sign, Draw, Type & Gesture Interface
## Self-Improving West Bengal Sign Language Recognition with Air-Drawing, Air-Typing, Hand-Shape Capture, and Instant Bengali Translation

WBSL Bridge is a local-first, privacy-preserving, multimodal interaction system. It unifies four interaction modes — **sign recognition, air-drawing, air-typing, and hand-shape capture** — behind a single MediaPipe Holistic stream, and feeds them into a self-improving recognition engine that produces instant Bengali output from a frozen glossary. No camera video is ever stored. No LLM is called during recognition. No database is used.

The entire pipeline lives inside the `data_and_train/` folder, producing versioned models that the production application will later consume for fully GUI-controlled operation.

**Closed loop:**

```text
Collect → Extract → Train → Import glossary once → Recognise
→ Feedback → Verify → Remember instantly → Retrain in background
→ Evaluate → Version → Deploy / Rollback
```

**Companion documents:**
- `MODEL_SPEC.md` — full skeleton, feature vector, and network specification.
- `skeletons.html` — visual reference for training (43 landmarks) and avatar (67 landmarks) skeletons.

---

## 1. Core Design Principles

| # | Principle | Rule |
|---|---|---|
| 1 | Landmark-only storage | Only MediaPipe Holistic landmarks are stored. No MP4, no WebM, no FFmpeg anywhere. |
| 2 | Raw archive first | The permanent archive is raw landmark data. Features are always derived from raw. |
| 3 | Path as index | Folder hierarchy and filenames encode language, gloss, type, contributor, and take number. JSON is used only for what naming cannot express. |
| 4 | Privacy | No camera frames are saved. Only landmark coordinates. |
| 5 | Class identity | Recognition classes come from the dataset hierarchy: `GLOSS__type_NN`. Same gloss, different type = different class. |
| 6 | Glossary identity | The Bengali glossary uses the base gloss only. One gloss covers all its types. |
| 7 | Signer-disjoint training | Contributors (`c_NN`) are signer identities. Train and validation never share contributors. |
| 8 | One feature code path | Extraction, live recognition and feedback use the identical `(64, 127)` feature builder. |
| 9 | Reduced skeleton | Training uses 43 landmarks. Finger middle joints are averaged to cut jitter and overfitting. |
| 10 | Explicit feedback only | Live data is saved only when the user presses a feedback button. |
| 11 | Static torso avatar | Avatar animates hands, shoulders, elbows, head, face only. Hips and waist are never used. |
| 12 | Instant Bengali, no runtime LLM | Bengali meaning comes from a frozen `glossary.json` map — a plain dictionary lookup. |
| 13 | Gated deployment | Every model update is evaluated, versioned, and reversible. |
| 14 | Production isolation | All collection, training and model generation occurs strictly inside `data_and_train/`. The production app consumes the final output. |
| 15 | Unified interaction | One camera, one MediaPipe Holistic instance, four modes (SIGN, DRAW, KEYBOARD, GESTURE). |

---

## 2. Identity Rules

### 2.1 Recognition class

```text
data_and_train/Dataset/WBSL/HELLO/type_01/c_01/HELLO_0001.npy  →  class HELLO__type_01
data_and_train/Dataset/WBSL/HELLO/type_02/c_01/HELLO_0001.npy  →  class HELLO__type_02
```

- Variants are visually different signs, therefore different classes: in dataset, features, `classes.json`, memory, avatar and feedback.
- Contributor `c_NN` is the signer ID used for splits — never a class.
- Verified live feedback takes use the reserved contributor `c_99`.

### 2.2 Bengali glossary identity

The glossary ignores type entirely:

```text
HELLO__type_01  →  HELLO  →  নমস্কার
HELLO__type_02  →  HELLO  →  নমস্কার
```

`glossary.json` contains only `{"HELLO": "নমস্কার"}`. No order, no type, no language key, no English field, no metadata.

---

## 3. Full System Architecture Diagram

```mermaid
flowchart TD
    CAM["Single Webcam"] --> MP["MediaPipe Holistic - Single Instance"]
    MP --> MM["Mode Manager - SIGN / DRAW / KEYBOARD / GESTURE"]

    MM -->|SIGN mode| SIGN["Sign Processor - Span Detect + 127-d Features"]
    MM -->|DRAW mode| DRAW["Draw Processor - Index Finger Stroke + PNG"]
    MM -->|KEYBOARD mode| KB["Keyboard Processor - Air Typing + Suggestions"]
    MM -->|GESTURE mode| GEST["Gesture Processor - Hand-Shape Crop + PNG"]

    SIGN -->|raw F,1663| RAW[("Dataset/WBSL/.../<GLOSS>_####.npy")]
    DRAW -->|PNG| DRW[("drawings/")]
    KB -->|text| TXT[("text_buffer.json")]
    GEST -->|PNG| GST[("gestures/")]

    RAW -->|Read NPY directly| EXT["extract.py - Span State Machine - 64 Frames"]
    EXT -->|127D features| FEAT[("data/features/<id>/<GLOSS>__<type_NN>__<c_NN>.npy")]
    GOLD[("data/golden/ - Frozen Test Set")] --> TRN
    FEAT -->|Contributor disjoint split| TRN["train.py - TCN-BiLSTM-Attention - AdamW"]
    TRN -->|ONNX parity check| V1[("models/versions/vNNN")]
    V1 --> AVT["avatar_extract.py"]
    RAW -->|Best take per class| AVT
    AVT --> AVDIR[("vNNN/avatar/ - Hands Pose Face Index")]

    V1 --> CLASSES[("classes.json")]
    V1 --> REPORT[("report.json")]
    V1 --> CONFUSION[("confusion_matrix.json")]
    V1 --> ACT[("models/active.json")]
    V1 --> TEMPLATE["Gloss-only JSON with _instruction"]
    TEMPLATE --> FILL["AI Batch Fill or Manual Edit"]
    FILL --> GLOSS[("glossary.json - Gloss to Bengali")]

    SIGN --> LSTM["ONNX TCN-BiLSTM Inference"]
    CLASSES --> LSTM
    SIGN --> DTW["KNN and DTW Memory"]
    LSTM --> FUSE["Fusion Engine"]
    DTW --> FUSE
    FUSE --> UI["Live UI - Class + Bengali + Avatar"]
    GLOSS -->|Instant lookup| UI
    AVDIR --> UI

    UI --> FB{"User Feedback"}
    FB --> PEND[("feedback/pending.npy + .json")]
    PEND --> VER["Auto Verifier"]
    VER --> MEM[("memory/<CLASS>/ - Rebuildable Cache")]
    MEM -->|Instant learning| DTW

    MEM --> BG["Background Learner - Max 2 CPU Workers"]
    FEAT -->|Replay medoids| BG
    BG --> CAND["Candidate vNNN+1"]
    CAND --> EVAL{"Evaluation Gate"}
    GOLD --> EVAL
    EVAL -->|Pass| NEW_V[("New Self Contained Version")]
    EVAL -->|Fail| LOG[("logs/learning.log")]
    NEW_V --> ACT
    ACT --> LSTM
    ACT -.->|Rollback| LSTM

    classDef storage fill:#1e2a1e,stroke:#4a7a4a,color:#d4e8d4
    classDef process fill:#1e1e2e,stroke:#5a5a8a,color:#d4d4e8
    classDef decision fill:#2e1e1e,stroke:#8a5a5a,color:#e8d4d4

    class RAW,FEAT,PEND,MEM,V1,NEW_V,ACT,AVDIR,GOLD,GLOSS,CLASSES,REPORT,CONFUSION,DRW,GST,TXT storage
    class EXT,TRN,AVT,MP,MM,SIGN,DRAW,KB,GEST,SPAN,FEAT_L,LSTM,DTW,FUSE,UI,BG,CAND,VER,TEMPLATE,FILL process
    class FB,EVAL decision
```

---

## 4. Master File Structure

All operations occur inside the root `data_and_train/` directory. This isolates the research and training pipeline from the production application.

```text
WBSL_BRIDGE/
└── data_and_train/
    ├── index.html                  # Single-file collection studio and live UI
    ├── collector.py                # FastAPI backend for raw landmark collection
    ├── extract.py                  # Raw landmarks → (64,127) features
    ├── train.py                    # Contributor-disjoint TCN-BiLSTM-Attention training + ONNX export
    ├── avatar_extract.py           # Avatar library generation
    ├── bridge.py                   # Live recognition + feedback + verifier + learner + glossary panel
    ├── modes.py                    # Mode manager (SIGN / DRAW / KEYBOARD / GESTURE)
    ├── draw_processor.py           # Air-drawing processor
    ├── keyboard_processor.py       # Air-typing processor + shared text collector
    ├── gesture_processor.py        # Hand-shape capture processor
    ├── requirements.txt
    ├── settings.json               # Collector UI state
    ├── glossary.json               # Global Bengali meanings
    ├── text_buffer.json            # Shared accumulated text across modes
    ├── static/
    │   ├── head_hand_body.svg      # Framing guide overlay
    │   └── mediapipe/              # Vendored Holistic JS + WASM, fully offline
    ├── Dataset/                    # Raw landmark takes — permanent archive
    │   └── WBSL/
    │       └── <GLOSS>/
    │           └── <type_NN>/
    │               └── <c_NN>/     # c_99 reserved for verified live feedback
    │                   └── <GLOSS>_####.npy
    ├── drawings/                   # Air-drawn PNGs
    │   └── 20261214_143005.png
    ├── gestures/                   # Captured hand-shape PNGs
    │   └── 20261214_143112.png
    ├── data/
    │   ├── features/
    │   │   └── <extract_id>/
    │   │       └── <GLOSS>__<type_NN>__<c_NN>.npy
    │   └── golden/                 # Frozen test set — never trained on
    │       └── <GLOSS>__<type_NN>__<c_NN>.npy
    ├── feedback/                   # Unverified submissions, transient
    │   ├── pending.npy             # raw spans, appended ONLY on submit
    │   └── pending.json
    ├── memory/                     # Verified learning memory cache
    │   └── <CLASS>/
    │       └── <GLOSS>_####.npy    # (64,127) verified features
    ├── models/
    │   ├── active.json             # {"active":"v003","previous":"v002"}
    │   └── versions/
    │       └── v001/
    │           ├── model.onnx      # (batch,64,127) → logits
    │           ├── model.pt        # fine-tune / class-growth seed
    │           ├── classes.json    # plain array of class IDs, logit order
    │           ├── report.json     # metrics, gate results, lineage
    │           ├── confusion_matrix.json # validation confusion matrix
    │           └── avatar/
    │               ├── pose.npy    # (ΣF,4,4) shoulders + elbows only
    │               ├── hands.npy   # (ΣF,42,3)
    │               ├── face.npy    # (ΣF,21,3) float16
    │               ├── t.npy       # (ΣF,) seconds
    │               └── index.json  # class → frame offsets, fps, source
    └── logs/
        └── learning.log            # plain text, append-only event log
```

---

## 5. Unified Interaction — Four Modes, One Stream

### 5.1 The single MediaPipe Holistic instance

One camera, one detector, four processors. Every frame produces pose (33), hands (21×2), and face (468) landmarks. The mode manager routes this single stream to exactly one processor at a time.

```text
┌─────────────────────────────────────────────────────────────┐
│  Single MediaPipe Holistic instance (Python, in bridge.py)  │
│  → pose (33) + hands (21×2) + face (468) per frame         │
└─────────────────────────┬───────────────────────────────────┘
                          │ landmarks stream
          ┌───────────────┼───────────────┬───────────────┐
          ▼               ▼               ▼               ▼
    ┌──────────┐   ┌──────────┐   ┌──────────┐   ┌──────────┐
    │ SIGN     │   │ DRAWING  │   │ KEYBOARD │   │ GESTURE  │
    │          │   │          │   │          │   │          │
    │ span     │   │ index    │   │ index    │   │ hands    │
    │ detect   │   │ finger   │   │ finger   │   │ stability│
    │ → 64 fr  │   │ tip      │   │ aim+tap  │   │ detect   │
    │ → 127-d  │   │ → stroke │   │ → text   │   │ → crop   │
    │ → .npy   │   │ → PNG    │   │ (trans.) │   │ → PNG    │
    └──────────┘   └──────────┘   └──────────┘   └──────────┘
```

### 5.2 Mode switching

| Trigger | Action |
|---|---|
| Both hands open, backs to camera, held 1.5 s | Cycle to next mode |
| Press `M` | Cycle to next mode |
| Press `1` / `2` / `3` / `4` | Jump directly to SIGN / DRAW / KEYBOARD / GESTURE |
| Press `Q` / `Esc` | Quit cleanly |

Modes cycle: `SIGN` → `DRAW` → `KEYBOARD` → `GESTURE` → `SIGN` → …

### 5.3 What each mode does

| Mode | Uses | Saves to | Purpose |
|---|---|---|---|
| SIGN | Pose wrists 15/16 for span detection; full Holistic stream | `Dataset/WBSL/<GLOSS>/<type_NN>/<c_NN>/<GLOSS>_####.npy` | Sign language training data |
| DRAW | Hand index-finger tip (landmark 8) as pen | `drawings/` PNGs | Air-drawn images |
| KEYBOARD | One hand's index finger for aim + bend-to-tap | `text_buffer.json` | Air-typing, transient |
| GESTURE | Both hands, hold steady 0.8 s | `gestures/` PNGs | Hand-shape capture |

### 5.4 Hand landmark adapter

The air-draw code expects `landmark.x, landmark.y` from the HandLandmarker task API. Holistic gives the same structure under `result.right_hand_landmarks` / `result.left_hand_landmarks`. One small adapter:

```python
def to_hand_list(result):
    hands = []
    for hand_landmarks in (result.left_hand_landmarks, result.right_hand_landmarks):
        if hand_landmarks:
            hands.append(hand_landmarks.landmark)
    return hands
```

Landmark indices (0–20 per hand) are identical, so the finger-detection logic (`extended()`, `is_back_of_hands()`, `read_keyboard_hand()`) works unchanged — only the data source changes.

### 5.5 Shared text buffer

`Collector` from the air-draw codebase becomes the shared text across all modes. AI results from drawings and gestures feed into it. Keyboard mode edits it. Stored in `text_buffer.json`.

---

## 6. Data Collection — `collector.py` + `index.html`

Collection stores landmarks only. No glossary or translation work happens here.

### 6.1 Capture pipeline

```text
webcam
  → MediaPipe Holistic JS in browser
  → per-frame landmark buffer
  → live quality meter
  → take ends after duration_sec
  → POST /api/takes/upload (binary Float32Array + JSON meta)
  → server: np.frombuffer → reshape (F,1663) → validate → atomic np.save
  → return {filename, path}
```

The browser performs all detection. The server is a validator and file writer. Upload is instant; there is no transcoding step.

### 6.2 Raw take format — `raw_v1`

One `float32` `.npy` per take, shape **(F, 1663)**:

| Columns | Content |
|---|---|
| 0 | Timestamp `t`, seconds from take start |
| 1–132 | Pose 33 × (x, y, z, visibility) |
| 133–195 | Left hand 21 × (x, y, z) |
| 196–258 | Right hand 21 × (x, y, z) |
| 259–1662 | Face mesh 468 × (x, y, z) |

Rules:
- Coordinates stored exactly as MediaPipe returns them, normalised image space.
- Missing hand or face block stored as `NaN`.
- Always stored un-mirrored; mirror is display-only.
- Full pose and full face kept even though training uses subsets.

Size: ≈ 6.65 KB per frame. A 4 s take at 30 fps ≈ **0.8 MB**.

### 6.3 Auto-shot loop

| Setting | Default |
|---|---|
| Target shots | 100 |
| Prep gap | 1.5 s with beep cue |
| Take duration | User-defined, default 4 s |
| Numbering | Scans existing files, resumes from `max(take_number) + 1` |

All glosses, types and contributors are auto-discovered from disk on startup.

### 6.4 Live quality meter

Per frame the browser checks: shoulders and elbows visibility ≥ 0.5, face mesh present, all hand points of every in-use hand detected. Green / amber / red bar with hints.

### 6.5 REST API

| Endpoint | Method | Description |
|---|---|---|
| `/` | GET | Serves the studio |
| `/head_hand_body.svg` | GET | Framing guide overlay |
| `/api/system-status` | GET | numpy, dataset root, disk health |
| `/api/settings` | GET / POST | Fetch / persist `settings.json` |
| `/api/categories` | GET | Scanned glosses, types, contributors |
| `/api/next-sequence-preview` | GET | Next filename and destination |
| `/api/takes/upload` | POST | Landmark payload → validate → save `.npy` |
| `/api/takes/{path}` | GET | Take frames as JSON for skeleton replay |
| `/api/directory-tree` | GET | Dataset tree for Browser tab |
| `/api/takes/{path}` | DELETE | Deletes ONE take manually |
| `/api/glosses` | POST | New gloss folder with default `type_01` |
| `/api/sign-types` | POST | Next variant folder (`type_02`, …) = new class |
| `/api/contributors` | POST | Registers contributor |
| `/api/reset-memory` | POST | Resets settings only; dataset preserved |

Upload validation: `F > 0`, exactly 1663 columns, monotonic timestamps. Invalid payloads rejected with 422.

### 6.6 Shortcuts

| Key | Action |
|---|---|
| Space | Start / pause / resume auto-shot loop |
| P | Pause / resume between takes |
| R | Delete only the immediate last take, reshoot |
| F | Toggle framing guide |
| M | Toggle mirror preview (display only) |
| Esc | Close modal / pause recording |

### 6.7 `settings.json`

```json
{
  "language_id": "WBSL",
  "language_code": "wbsl",
  "gloss": "HELLO",
  "sign_type": "type_01",
  "contributor": "c_01",
  "target_shots": 100,
  "duration_sec": 4.0
}
```

### 6.8 Safety rules

- Zero automated bulk deletion; no endpoint deletes in bulk.
- Deletion only via Browser trash (single take), `R` (last take), or manual filesystem action.
- `reset-memory` touches settings only.

---

## 7. Feature Extraction — `extract.py`

Reads raw `.npy` directly. No MediaPipe re-execution, no video decoding. Parallel workers, in-place progress line. Fresh extraction id per run.

### 7.1 Shoulder box
- Origin: shoulder midpoint (pose 11, 12). x-axis along shoulder line, y-axis perpendicular in image plane. Unit: one shoulder width.

### 7.2 Span state machine (time-based, any fps)

| State | Condition | Behaviour |
|---|---|---|
| IDLE | Both hands below rest line | Nothing recorded |
| SIGN | Wrist above rest line ~0.1 s | Recording starts, ~0.27 s pre-roll kept |
| End → IDLE | Both hands below rest line ~0.33 s | Trailing cut, keep ~0.07 s, clip closed |

Rest line = shoulder-mid + 1.3 × shoulder-width. Hips never used. No valid span → take rejected.

### 7.3 Frame completeness
- Every in-use hand: all hand landmarks detected, no `NaN`.
- Shoulders and elbows visibility ≥ 0.5.
- Face mesh present, face anchors readable.
- Hand in use: pose wrist (15/16) above rest line by > 0.05. Not-in-use hands stored as zeros, flag = 0.

### 7.4 Frame selection (64)
- `position[i] = round(i × (F−1) / 63)`, i = 0…63.
- First complete frame at or after each position.
- Reject if any position needs a frame > 5 positions late, or none complete.
- `F < 64` → frames repeat.

### 7.5 Training skeleton (43 landmarks)

| Part | Points | MediaPipe Source |
|---|---|---|
| Head frame | 4 | Face 10, 152, 234, 454 |
| Eyes | 1 | Midpoint of face 159 and 386 |
| Mouth opening | 2 | Face 13, 14 |
| Arm chain | 3 per arm | Shoulder 11/12, elbow 13/14, wrist hand-0 |
| Fingers | 3 per finger × 5 per hand | Base (MCP), mid (average of PIP+DIP), tip |
| Pose wrists 15,16 | check only | In-use detection |

Hips, legs, brows, mouth corners, and DIP joints are not used.

**Finger middle point rule:** for each finger, the two middle joints (PIP and DIP) are averaged into one point. This captures the central bend more stably than a single joint and reduces per-point jitter. Thumb uses its single IP joint directly as the middle point.

Per hand: 1 wrist + 15 finger points = 16. Both hands = 32. Arms = 6. Face = 7. Total = 43.

### 7.6 Feature vector — (64, 127) float32

All spatial features are expressed in the shoulder box. Full detail in `MODEL_SPEC.md`.

| Group | Computation | # |
|---|---|---|
| Handshape | 15 non-wrist pts × x,y,z × 2 hands; wrist-relative, palm-scaled, rotation-aligned | 90 |
| Palm direction + facing | Unit vector wrist→middle-base + unit palm normal, per hand | 12 |
| Wrist position | x, y in shoulder box × 2 hands | 4 |
| Elbows | x, y in shoulder box × 2 | 4 |
| Wrist-to-face distances | Each wrist to forehead, mouth centre, chin | 6 |
| Head pose | Eyes x,y + yaw + pitch + roll | 5 |
| Mouth | Centre x,y + opening ratio d(13,14)/face-height | 3 |
| Hand flags | In-use and complete boolean | 2 |
| Clip duration | Seconds of sign span, repeated across 64 frames | 1 |
| **Total** | | **127** |

Face-height = d(10,152).

### 7.7 Output

```text
data_and_train/data/features/<extract_id>/
└── <GLOSS>__<type_NN>__<c_NN>.npy      # (N,64,127)
```

Class and contributor are parsed directly from the filename. Rejection reasons print to console.

---

## 8. Model Training — `train.py`

### 8.1 Preventing fake perfect accuracy

100% accuracy at epoch 2–3 means leakage, not quality. Controls:

| Mechanism | Rule |
|---|---|
| Contributor-disjoint split | Group by `c_NN` parsed from filename; validation contributors never seen in training |
| Two-tier quality gate | Integrity failures reject; quality score only weights |
| Near-duplicate check | Feature hash / DTW distance across splits |
| Frozen golden set | `data/golden/` — held-out contributors, never trained on |
| Reduced skeleton | 43 landmarks with averaged finger midpoints reduce overfitting surface |

Expected: realistic 80–95% validation curve.

### 8.2 Architecture — TCN-BiLSTM-Attention

```text
Input (batch, 64, 127)
  → Conv1D(127→128) + BatchNorm + GELU + Dropout(0.2)
  → Conv1D(128→128) + BatchNorm + GELU + Dropout(0.2)
  → BiLSTM(input=128, hidden=128, layers=2, dropout=0.3)
  → LayerNorm(256)
  → Temporal Attention Pooling → (batch, 256)
  → Dropout(0.3) → Linear(256 → num_classes)
  → logits
```

About 650K parameters — light enough for CPU background fine-tuning. The TCN front-end extracts local motion before the sequence model sees it, which prevents the fake-100% saturation a pure BiLSTM shows on clean data at epoch 2–3. Attention pooling focuses on the most informative frames.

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
| Loss | CrossEntropyLoss(label_smoothing=0.1) |

### 8.4 Augmentation (numeric groups only; flags and duration untouched)
- Gaussian noise σ = 0.01 on positions.
- Temporal crop/speed: trim 0–10% of span ends before resampling.
- In-plane rotation ±8° on shoulder-box x,y vectors.
- Scale jitter 0.95–1.05.
- 4 augmented copies per training take.

### 8.5 Evaluation and export
- Per-class precision / recall / F1 + macro averages.
- Confusion matrix saved as `confusion_matrix.json`.
- Detailed metrics saved as `report.json`.
- ONNX parity: PyTorch vs ONNX on held-out sequences; accepted only if max abs logit diff < 1 × 10⁻³, else run aborts.

### 8.6 Output

```text
data_and_train/models/versions/v001/
├── model.onnx              # (batch,64,127) → logits
├── model.pt                # fine-tune / class-growth seed
├── classes.json            # plain array of class IDs
├── report.json             # metrics, gate results, lineage
├── confusion_matrix.json   # validation confusion matrix
└── avatar/                 # written next by avatar_extract.py
```

---

## 9. Avatar System — `avatar_extract.py` + Playback

### 9.1 Selection
One take per class: highest complete-frame share in its span (ties → first sorted). Every complete frame kept with timestamps. No resampling. Written into the same version folder.

### 9.2 Consolidated library — all classes concatenated, offsets in one index

| File | Shape | Content |
|---|---|---|
| `hands.npy` | (ΣF, 42, 3) | 21 × 2, all hand landmarks |
| `pose.npy` | (ΣF, 4, 4) | Shoulders + elbows only (11,12,13,14). No wrists, no hips. |
| `face.npy` | (ΣF, 21, 3) float16 | 10,152,234,454,70,105,107,300,334,336,159,145,386,374,1,61,291,0,17 + inner lips 13,14 |
| `t.npy` | (ΣF,) | Seconds |
| `index.json` | — | class → frame offsets, fps, source take |

### 9.3 Rendering rules
- Animated: hands, shoulders/elbows, head, face. Inner lips 13,14 drive mouth opening.
- Torso static. No hips/waist in the data.
- Throat/neck anchor and head pivot derived at render time from chin (152) + shoulder midpoint.
- Each class has its own animation.

---

## 10. Bengali Glossary — Post-Training, One-Time Import

Added only after training. Never during collection, never during feedback saving.

### 10.1 Final saved file

`data_and_train/glossary.json`:

```json
{
  "HELLO": "নমস্কার",
  "THANKS": "ধন্যবাদ",
  "HOME": "বাড়ি",
  "WATER": "জল",
  "SCHOOL": "বিদ্যালয়"
}
```

Keys are base glosses only. Values are Bengali strings only. Global file, independent of model versions. Meanings belong to the language, so new versions do not copy it and rollback does not revert it.

### 10.2 AI-ready input template — gloss-only, with instruction field

JSON has no real comments, so the template carries an `_instruction` field. Generated after training from the unique base glosses, values empty:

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

Expected AI output:

```json
{
  "HELLO": "নমস্কার",
  "THANKS": "ধন্যবাদ",
  "HOME": "বাড়ি",
  "WATER": "জল",
  "SCHOOL": "বিদ্যালয়"
}
```

Workflow: bridge Glossary panel → Copy gloss list for AI → paste into AI once → review → paste back → Validate and Merge. Whole vocabulary translated at once. Only gloss strings leave the machine.

### 10.3 Validation and merge

| Check | Rule |
|---|---|
| Shape | JSON object, string keys → string values |
| Forbidden keys | `order`, any `_`-prefixed key, any key containing `__` or `type_` |
| Known keys | Must match base glosses of the active model |
| Values | Non-empty, trimmed, UTF-8 Bengali |
| Merge | Partial batches allowed; existing entries overwritten only by non-empty values |
| Write | Atomic tmp + rename into `glossary.json` |
| Missing | Listed as untranslated in panel; runtime falls back to gloss text |

### 10.4 Runtime lookup

```text
predicted class      base gloss    Bengali output
HELLO__type_01   →   HELLO     →   নমস্কার
HELLO__type_02   →   HELLO     →   নমস্কার
THANKS__type_01  →   THANKS    →   ধন্যবাদ
```

O(1) dictionary lookup. No model call, no network, no LLM. Sentence builder joins Bengali meanings in sign order. Noto Sans Bengali font fallback; JSON written UTF-8, `ensure_ascii=False`.

---

## 11. Live Recognition — `bridge.py`

### 11.1 Pipeline

```text
webcam → Holistic Python → mode manager → sign processor
→ span state machine → 64-frame selection → 127-d features
→ TCN-BiLSTM ONNX + DTW memory → fusion → result
→ Bengali lookup → avatar playback
```

Identical span logic and feature code as extraction.

### 11.2 Fusion
DTW on ~13 motion channels (wrist x,y, palm direction, mouth opening, head yaw/roll), k = 3.

`final = α·LSTM + (1−α)·DTW`

| Situation | α |
|---|---|
| Normal LSTM class | 0.6 |
| Class with ≥10 verified samples | 0.85 |
| Memory-only class, not yet in LSTM | 0.0 (DTW only, stricter threshold) |

### 11.3 Confidence gates

| Condition | Output |
|---|---|
| Top < 0.5 | Not sure |
| Gap to second < 0.15 | Not sure |
| Incomplete clip | Hands not clear, try again |
| Valid | Class, variant tag, Bengali, top-3, confidence |

Never a crash on incomplete input.

### 11.4 UI
Shows class + variant tag + Bengali meaning, top-3, confidence, inference latency, webcam FPS, detection state, avatar. Glossary panel: untranslated list, Copy-for-AI, paste box, Validate and Merge.

| Key | Action |
|---|---|
| SPACE | Start / stop manual recording |
| M | Toggle auto ↔ manual mode |
| 1 / 2 / 3 / 4 | Jump to SIGN / DRAW / KEYBOARD / GESTURE |
| Q / ESC | Quit cleanly |

### 11.5 Robustness
Startup lists exactly which model file is missing/invalid; `classes.json` schema-checked; invalid `glossary.json` falls back to gloss text with a warning. Camera failure → clear message, clean exit. MediaPipe and camera closed on every exit path. New active version picked up at next idle moment.

---

## 12. Feedback and Continuous Learning

### 12.1 Feedback types

Nothing saved without explicit submit. On submit, the raw landmark span `(F, 1663)` is appended to `feedback/pending.npy` + a row in `pending.json`. No video, no meaning prompts.

| Type | User action | Verification | Effect |
|---|---|---|---|
| Correct | Confirms predicted class | 1 submission | Reinforces class in memory |
| Incorrect | Picks corrected gloss + variant | 2 consistent submissions (or DTW agreement) | Joins corrected class |
| New Gloss | Types new gloss name | 3 consistent → memory class; ≥10 → LSTM class | Creates `GLOSS/type_01`; untranslated until batch import |
| New Variant | Existing gloss, new type | Same as New Gloss | Creates `GLOSS/type_NN+1`; inherits parent gloss meaning |

New Gloss / New Variant also create the dataset folder under contributor `c_99`, keeping the collector in sync. Pending never trains anything until verified; stale pending pruned after 30 days.

### 12.2 Verified memory — instant improvement

On verification: build `(64,127)` from raw → write to `memory/<CLASS>/<take_name>.npy`. The raw span is simultaneously saved into `Dataset/WBSL/<GLOSS>/<type_NN>/c_99/<take_name>.npy`.

- Usable by DTW immediately by reading the `memory/<CLASS>/` folder. No retraining needed.
- The memory folder is a rebuildable cache. If deleted, running extraction over the `c_99` dataset takes regenerates it perfectly.

---

## 13. Background Learner

Low-priority thread inside `bridge.py`.

| Aspect | Rule |
|---|---|
| Trigger | +25 new verified samples OR nightly idle window |
| Resources | ≤2 CPU workers, low priority, one job at a time |
| Camera | Pauses entirely while webcam active |
| Anti-forgetting | Replay medoids: 10–20 representative originals per class (DTW centroid) from `data/features/`, mixed into every fine-tune |
| Fine-tune | From active `model.pt`, lr 1 × 10⁻⁴, 5–8 epochs, early stop |
| Vocabulary growth | Any class with ≥10 verified samples → head classes+1, copy old weights, train |
| Glossary | Parent glossary remains global; new glosses left untranslated until next batch import |

---

## 14. Evaluation Gate, Versioning, Rollback

### 14.1 Gate — all must pass

| Check | Rule |
|---|---|
| Contributor-disjoint validation | accuracy ≥ parent − 1% |
| Frozen golden set | accuracy ≥ parent |
| Regression | no old-class F1 drop > 2 points |
| ONNX parity | max abs logit diff < 1 × 10⁻³ |

Pass → new self-contained version folder. Fail → active unchanged, reason logged.

### 14.2 Deployment
`models/active.json` atomic swap: `{"active":"v003","previous":"v002"}`. Live loop loads it at the next idle moment. `report.json` and `confusion_matrix.json` carry the evaluation details.

### 14.3 Rollback
Point `active.json` back to `previous`. No files copied. Model, classes, report, confusion matrix and avatar revert together. Keep last 5 versions; older pruned only after a successful newer deploy.

### 14.4 Event log
Every event appended to `logs/learning.log` as plain text lines. No JSON parsing required for append operations.

---

## 15. JSON Inventory

Only these JSON files exist in the entire system:

| # | File | Phase | Purpose |
|---|---|---|---|
| 1 | `settings.json` | before train | Collector UI state |
| 2 | `glossary.json` | after train | Global Bengali meanings |
| 3 | `text_buffer.json` | runtime | Shared accumulated text across modes |
| 4 | `feedback/pending.json` | runtime | Votes, corrections, offsets |
| 5 | `models/active.json` | runtime | Deploy pointer |
| 6 | `models/versions/vNNN/classes.json` | post-train | Class IDs in logit order |
| 7 | `models/versions/vNNN/report.json` | post-train | Metrics, gate results, lineage |
| 8 | `models/versions/vNNN/confusion_matrix.json` | post-train | Validation confusion matrix |
| 9 | `models/versions/vNNN/avatar/index.json` | post-train | Avatar frame offsets |

All other data is encoded in folder names, file names, or `.npy` tensor shapes.

---

## 16. Run Order

All commands execute from inside the `data_and_train/` directory.

**Bootstrap:**

```bash
cd data_and_train
pip install -r requirements.txt
python collector.py        # collect raw takes at http://127.0.0.1:8000
py extract.py              # raw npy → features (64,127)
py train.py                # contributor-disjoint → models/versions/v001/
py avatar_extract.py       # avatar library into v001/avatar/
py bridge.py               # Glossary panel → import Bengali JSON once → go live
```

**Daily operation:**

```bash
cd data_and_train
py bridge.py               # everything else is automatic
```

---

## 17. Production Application Integration

The `data_and_train/` folder acts as an isolated laboratory. The production application (frontend and backend) operates outside this folder.

Once a model version passes the evaluation gate and becomes active, the production application consumes the contents of `models/versions/<active>/`.

Future architecture plans dictate that the production application will eventually control this entire pipeline via GUI alone. To support this transition:
- All CLI scripts (`extract.py`, `train.py`, `avatar_extract.py`) expose functions that can be imported and triggered programmatically by the production backend.
- Configuration parameters currently hardcoded or passed via CLI will be routed through the production application's GUI state.
- The `active.json` pointer serves as the single handshake file: when the production app detects a change in `active.json`, it hot-swaps the loaded ONNX model, classes, and avatar without restarting.
- Manual coding or codebase modifications will become unnecessary; data collection, training, fine-tuning, and next-model generation will be fully controllable from the production interface.

---

## 18. Full Flow — One Screen at a Time

```text
WBSL Bridge — Full Flow
(read top to bottom,
 then loops back)

┌──────────────────────────────┐
│ 1. COLLECT                   │
│ Camera → landmarks in browser│
│ Save raw .npy, never video   │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 2. EXTRACT                   │
│ Find sign span, pick 64      │
│ frames, build 127 features   │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 3. TRAIN                     │
│ TCN-BiLSTM-Attention on      │
│ signer-disjoint data → ONNX  │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 4. GLOSSARY                  │
│ One-shot import: gloss →     │
│ Bengali map                  │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 5. GO LIVE                   │
│ Model + classes + avatar +   │
│ glossary = active version    │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 6. RECOGNISE                 │
│ Webcam → span → features →   │
│ model + DTW memory → fusion  │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 7. RESULT                    │
│ Show class + Bengali +       │
│ avatar; user gives feedback  │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 8. VERIFY                    │
│ Correct / wrong / new gloss /│
│ new variant → auto-check     │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 9. MEMORY                    │
│ Verified sample improves     │
│ recognition on the next sign │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 10. RETRAIN                  │
│ Background fine-tune every   │
│ 25 verified or nightly       │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 11. EVALUATE                 │
│ Strict gate: val, golden,    │
│ F1 drop, ONNX parity         │
└──────────────┬───────────────┘
               │
               ▼
┌──────────────────────────────┐
│ 12. DEPLOY / ROLLBACK        │
│ Pass → swap active.json      │
│ Fail → keep old, rollback    │
└──────────────────────────────┘
               │
               └──── loops back
                     to step 6
```

**What each step means, in one line:**

1. **Collect** — browser reads the webcam and saves only raw landmarks.
2. **Extract** — cuts each sign, resamples to 64 frames, builds features.
3. **Train** — builds the model on clean, signer-separated data.
4. **Glossary** — attaches Bengali meanings to each gloss once.
5. **Go live** — bundles everything into one active version.
6. **Recognise** — reads a live sign and scores it.
7. **Result** — shows the answer and asks the user if it is right.
8. **Verify** — checks repeated feedback before trusting it.
9. **Memory** — confirmed feedback helps immediately, no retrain.
10. **Retrain** — quietly improves the model in the background.
11. **Evaluate** — blocks any model that is worse than the current one.
12. **Deploy / rollback** — switches to the better model, or goes back.