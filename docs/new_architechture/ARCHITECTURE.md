# WBSL Bridge — Technical Architecture
## Raw Landmark Collection, Continuous Learning, Adaptive Vocabulary Growth, Instant Bengali Output
**Release 1.0**

WBSL Bridge is a local-first, privacy-preserving sign language recognition system. It collects raw MediaPipe Holistic landmarks only, trains a sequence model on signer-disjoint data, recognises signs live, improves itself from explicit user feedback, and produces instant Bengali output through a gloss-only translation map created once after training.

No camera video is ever stored. No database is used. Tensors are `.npy` files, metadata is `.json` files, folders are categories. No LLM is called during live recognition.

**Closed loop:**

```text
Collect → Extract → Train → Import glossary once → Recognise
→ Feedback → Verify → Remember instantly → Retrain in background
→ Evaluate → Version → Deploy / Rollback
```

---

## 1. Core Design Principles

| # | Principle | Rule |
|---|---|---|
| 1 | Landmark-only storage | Only MediaPipe Holistic landmarks are stored. No MP4, no WebM, no FFmpeg anywhere. |
| 2 | Raw archive first | The permanent archive is raw landmark data. Features are always derived from raw. |
| 3 | No database | Filesystem folders, `.npy` tensors, `.json` metadata only. |
| 4 | Privacy | No camera frames are saved. Only landmark coordinates. |
| 5 | Class identity | Recognition classes come from the dataset hierarchy: `GLOSS__type_NN`. Same gloss, different type = different class. |
| 6 | Glossary identity | The Bengali glossary uses the base gloss only. One gloss covers all its types. No order, no type, no nesting. |
| 7 | Signer-disjoint training | Contributors (`c_NN`) are signer identities. Train and validation never share contributors. |
| 8 | One feature code path | Extraction, live recognition and feedback use the identical `(64, 160)` feature builder. |
| 9 | Explicit feedback only | Live data is saved only when the user presses a feedback button. |
| 10 | Static torso avatar | Avatar animates hands, shoulders, elbows, head, face only. Hips and waist are never used. |
| 11 | Instant Bengali, no runtime LLM | Bengali meaning comes from a frozen `glossary.json` map — a plain dictionary lookup. |
| 12 | Gated deployment | Every model update is evaluated, versioned, and reversible. |

---

## 2. Identity Rules

### 2.1 Recognition class

```text
Dataset/WBSL/HELLO/type_01/c_01/HELLO_0001.npy  →  class HELLO__type_01
Dataset/WBSL/HELLO/type_02/c_01/HELLO_0001.npy  →  class HELLO__type_02
```

- Variants are visually different signs, therefore different classes: in dataset, features, `classes.json`, memory, avatar and feedback.
- Contributor `c_NN` is the signer ID used for splits — never a class.
- Variants must be visually distinct; the training report flags same-gloss variant pairs with high mutual confusion for review.

### 2.2 Bengali glossary identity

The glossary ignores type entirely:

```text
HELLO__type_01  →  HELLO  →  নমস্কার
HELLO__type_02  →  HELLO  →  নমস্কার
```

`glossary.json` contains only `{"HELLO": "নমস্কার"}`. No `order`, no `type_01`, no language key, no English field, no metadata.

---

## 3. Full System Architecture Diagram

```mermaid
flowchart TD
    CAM1["Webcam"] --> MP_JS["MediaPipe Holistic JS - Browser"]
    MP_JS --> BUF["Landmark Buffer and Live Quality Meter"]
    BUF -->|POST takes upload| API["FastAPI Backend - Validate and Atomic Save"]
    API --> RAW[("Raw Dataset - F by 1663 NPY")]
    API -->|Append row| TAKES[("takes.json")]

    RAW -->|Read NPY directly - no video| EXT["extract.py - Span State Machine - 64 Frames"]
    EXT -->|160D features| FEAT[("Features - N by 64 by 160 and report.json")]
    GOLD[("Frozen Golden Test Set")] --> TRN
    FEAT -->|Contributor disjoint split and quality gate| TRN["train.py - BiLSTM and Attention - AdamW"]
    TRN -->|ONNX parity check| V1[("Model Version v001")]
    V1 --> AVT["avatar_extract.py"]
    RAW -->|Best take per class| AVT
    AVT --> AVDIR[("Avatar Data inside Version - Hands Pose Face Index")]

    V1 --> CLASSES[("classes.json - Class ID List")]
    V1 -->|First deploy| ACT[("Active Model Registry - active.json")]
    V1 --> TEMPLATE["Ready Made Gloss Only JSON - _instruction field"]
    TEMPLATE --> FILL["AI Batch Fill or Manual Edit"]
    FILL -->|Validate and save| GLOSS[("glossary.json - Gloss to Bengali")]

    CAM2["Webcam"] --> MP_PY["MediaPipe Holistic Python"]
    MP_PY --> SPAN["Span State Machine - Shared with Extract"]
    SPAN --> FEAT_L["160D Feature Builder"]
    FEAT_L --> LSTM["ONNX LSTM Inference"]
    CLASSES --> LSTM
    FEAT_L --> DTW["KNN and DTW Memory - 13 Motion Channels - K3"]
    LSTM --> FUSE["Fusion Engine - Alpha LSTM plus One Minus Alpha DTW"]
    DTW --> FUSE
    FUSE --> UI["Live UI - Class, Top 3, Confidence"]
    GLOSS -->|Instant Bengali lookup - No LLM| UI
    AVDIR -->|Keyed by class| UI

    UI -->|Explicit user feedback| FB{"Feedback Type"}
    FB -->|Correct| PEND[("Pending Feedback Raw Span")]
    FB -->|Incorrect with corrected class| PEND
    FB -->|New Gloss| PEND
    FB -->|New Variant| PEND

    PEND --> VER["Auto Verifier"]
    VER -->|Build 64 by 160 features| MEM[("Verified Memory and Raw Samples")]
    MEM -->|Immediate learning for next sign| DTW

    MEM -->|25 verified samples or nightly idle| BG["Background Learner - Max 2 CPU Workers"]
    FEAT -->|Replay medoids 10 to 20 per class| BG
    BG -->|Fine tune lr 0.0002 - grow head for new class| CAND["Candidate Model vNNN plus 1"]
    CAND --> EVAL{"Evaluation Gate - Disjoint Val, Golden, F1 Drop Max 2 Percent, ONNX Parity"}
    GOLD --> EVAL
    EVAL -->|Pass| NEW_V[("New Self Contained Model Version")]
    EVAL -->|Fail| LOG[("Append Only Learning Event Log")]
    NEW_V -->|Atomic swap| ACT
    NEW_V -->|Updated class list| CLASSES
    NEW_V -->|Copy parent glossary - new glosses untranslated| GLOSS
    ACT --> LSTM
    ACT -.->|Rollback to previous version| LSTM

    classDef storage fill:#1e2a1e,stroke:#4a7a4a,color:#d4e8d4
    classDef process fill:#1e1e2e,stroke:#5a5a8a,color:#d4d4e8
    classDef decision fill:#2e1e1e,stroke:#8a5a5a,color:#e8d4d4

    class RAW,FEAT,PEND,MEM,V1,NEW_V,ACT,AVDIR,TAKES,LOG,GOLD,GLOSS,CLASSES storage
    class EXT,TRN,AVT,MP_JS,MP_PY,BUF,API,SPAN,FEAT_L,LSTM,DTW,FUSE,UI,BG,CAND,VER,TEMPLATE,FILL process
    class FB,EVAL decision
```

---

## 4. Master File Structure

```text
wbsl_bridge/
├── index.html                  # Single-file collection studio and live UI
├── collector.py                # FastAPI backend for raw landmark collection
├── extract.py                  # Raw landmarks → (64,160) features
├── train.py                    # Contributor-disjoint BiLSTM training + ONNX export
├── avatar_extract.py           # Avatar library generation
├── bridge.py                   # Live recognition + feedback + verifier + learner + glossary panel
├── requirements.txt
├── settings.json               # Collector UI state only — no glossary here
├── static/
│   ├── head_hand_body.svg      # Framing guide overlay (PNG fallback)
│   └── mediapipe/              # Vendored Holistic JS + WASM, fully offline
├── Dataset/                    # Raw landmark takes — permanent archive
│   └── WBSL/
│       └── <GLOSS>/
│           └── <type_NN>/
│               └── <c_NN>/
│                   ├── <GLOSS>_####.npy      # raw_v1 (F,1663) float32
│                   └── takes.json            # ONE metadata index per folder
├── data/
│   ├── features/
│   │   └── <extract_id>/
│   │       ├── <CLASS>.npy                   # (N,64,160) float32
│   │       └── report.json                   # kept/rejected, quality, contributor ids
│   └── golden/                               # Frozen test set — never trained on
│       ├── golden.npy
│       └── golden.json
├── feedback/                                   # Unverified submissions, transient
│   ├── pending.npy                             # raw spans, appended ONLY on submit
│   └── pending.json
├── memory/                                     # Verified learning memory
│   ├── <CLASS>.npy                             # (N,64,160) verified features
│   ├── raw/
│   │   └── <CLASS>.npy                         # (ΣF,1663) verified raw spans
│   └── index.json
├── models/
│   ├── active.json                             # {"active":"v003","previous":"v002"}
│   └── versions/
│       └── v001/
│           ├── model.onnx                      # (batch,64,160) → logits
│           ├── model.pt                        # fine-tune / class-growth seed
│           ├── classes.json                    # plain array of class IDs, logit order
│           ├── glossary.json                   # {"HELLO":"নমস্কার", ...} gloss → Bengali
│           ├── report.json                     # metrics + gate results + lineage
│           └── avatar/
│               ├── pose.npy                    # (ΣF,4,4) shoulders + elbows only
│               ├── hands.npy                   # (ΣF,42,3)
│               ├── face.npy                    # (ΣF,21,3) float16
│               ├── t.npy                       # (ΣF,) seconds
│               └── index.json                  # class → frame offsets, fps, source
└── logs/
    └── learning.json                           # single append-only event log
```

---

## 5. Data Collection — `collector.py` + `index.html`

Collection stores landmarks only. No glossary or translation work happens here.

### 5.1 Capture pipeline

```text
webcam
  → MediaPipe Holistic JS in browser
  → per-frame landmark buffer
  → live quality meter
  → take ends after duration_sec
  → POST /api/takes/upload (binary Float32Array + JSON meta)
  → server: np.frombuffer → reshape (F,1663) → validate → atomic np.save
  → append row to takes.json
  → return {filename, path}
```

The browser performs all detection. The server is a validator and file writer — numpy is its only processing dependency. Upload is instant; there is no transcoding step.

### 5.2 Raw take format — `raw_v1`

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
- Full pose and full face kept even though training uses subsets — any future feature design is re-extractable without re-shooting.

Size: ≈ 6.65 KB per frame. A 4 s take at 30 fps ≈ **0.8 MB**. 100 takes ≈ 80 MB per contributor·variant.

### 5.3 `takes.json` row

```json
{
  "file": "HELLO_0001.npy",
  "take": 1,
  "frames": 118,
  "fps": 29.7,
  "duration_sec": 3.97,
  "complete_share": 0.94,
  "schema": "raw_v1",
  "created": "2026-12-12T14:30:05",
  "language": "WBSL",
  "gloss": "HELLO",
  "sign_type": "type_01",
  "contributor": "c_01"
}
```

### 5.4 Auto-shot loop

| Setting | Default |
|---|---|
| Target shots | 100 |
| Prep gap | 1.5 s with beep cue |
| Take duration | User-defined, default 4 s |
| Numbering | Scans existing files, resumes from `max(take_number) + 1` |

All glosses, types and contributors are auto-discovered from disk on startup and on changes.

### 5.5 Live quality meter

Per frame the browser checks: shoulders and elbows visibility ≥ 0.5, face mesh present, all 21 points of every in-use hand detected. Green / amber / red bar with hints ("left hand missing", "move closer"). `complete_share` written to `takes.json` as advisory; extraction re-checks independently.

### 5.6 REST API

| Endpoint | Method | Description |
|---|---|---|
| `/` | GET | Serves the studio |
| `/head_hand_body.svg` | GET | Framing guide overlay |
| `/api/system-status` | GET | numpy, dataset root, disk health |
| `/api/settings` | GET / POST | Fetch / persist `settings.json` |
| `/api/categories` | GET | Scanned glosses, types, contributors |
| `/api/next-sequence-preview` | GET | Next filename and destination |
| `/api/takes/upload` | POST | Landmark payload → validate → save `.npy` + index row |
| `/api/takes/{path}` | GET | Take frames as JSON for skeleton replay |
| `/api/directory-tree` | GET | Dataset tree for Browser tab |
| `/api/takes/{path}` | DELETE | Deletes ONE take + its row, manual only |
| `/api/glosses` | POST | New gloss folder with default `type_01` |
| `/api/sign-types` | POST | Next variant folder (`type_02`, …) = new class |
| `/api/contributors` | POST | Registers contributor |
| `/api/reset-memory` | POST | Resets settings only; dataset preserved |

Upload validation: `F > 0`, exactly 1663 columns, monotonic timestamps. Invalid payloads rejected with 422; nothing written.

### 5.7 Shortcuts

| Key | Action |
|---|---|
| Space | Start / pause / resume auto-shot loop |
| P | Pause / resume between takes |
| R | Delete only the immediate last take, reshoot |
| F | Toggle framing guide |
| M | Toggle mirror preview (display only) |
| Esc | Close modal / pause recording |

### 5.8 `settings.json`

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

### 5.9 Safety rules

- Zero automated bulk deletion; no endpoint deletes in bulk.
- Deletion only via Browser trash (single take), `R` (last take), or manual filesystem action.
- `reset-memory` touches settings only.
- "Play Last" renders a canvas skeleton replay of the last take.

---

## 6. Feature Extraction — `extract.py`

Reads raw `.npy` directly. No MediaPipe re-execution, no video decoding — pure numerics. Parallel workers, in-place progress line, per-take report. Fresh extraction id per run; each id is complete and independent.

### 6.1 Shoulder box
- Origin: shoulder midpoint (pose 11, 12). x-axis along shoulder line, y-axis perpendicular in image plane. Unit: one shoulder width.

### 6.2 Span state machine (time-based, any fps)

| State | Condition | Behaviour |
|---|---|---|
| IDLE | Both hands below rest line | Nothing recorded |
| SIGN | Wrist above rest line ~0.1 s | Recording starts, ~0.27 s pre-roll kept |
| End → IDLE | Both hands below rest line ~0.33 s | Trailing cut, keep ~0.07 s, clip closed |

Rest line = shoulder-mid + 1.3 × shoulder-width. **Hips never used.** No valid span → take rejected.

### 6.3 Frame completeness
- Every in-use hand: all 21 points, no `NaN`.
- Shoulders and elbows visibility ≥ 0.5.
- Face mesh present, 13 anchors readable.
- Hand in use: pose wrist (15/16) above rest line by > 0.05. Not-in-use hands stored as zeros, flag = 0.

### 6.4 Frame selection (64)
- `position[i] = round(i × (F−1) / 63)`, i = 0…63.
- First complete frame at or after each position.
- Reject if any position needs a frame > 5 positions late, or none complete.
- `F < 64` → frames repeat.

### 6.5 Training skeleton

| Part | Points | Purpose |
|---|---|---|
| Hands | all 21 × 2 | Full finger bend: MCP, PIP, DIP, tips |
| Shoulders / Elbows | pose 11,12 / 13,14 | Origin, scale, arm context |
| Face | 13 anchors: 10, 152, 234, 454, 1, 13, 14, 61, 291, 70, 300, 159, 386 | Head pose, mouthing, brows |
| Pose wrists 15,16 | check only | In-use detection |
| Hips, legs | never used | No body-shape bias |

### 6.6 Feature vector — (64, 160) float32

| Group | Computation | # |
|---|---|---|
| Handshape | 20 non-wrist pts × x,y,z × 2 hands; wrist-relative, palm-scaled, rotation-aligned | 120 |
| Palm direction + facing | Unit wrist→middle-base + unit palm normal, per hand | 12 |
| Wrist position | x,y in shoulder box × 2 | 4 |
| Elbows | x,y × 2 | 4 |
| Wrist→face distances | Forehead (10), mouth mid(13,14), chin (152) × 2 hands | 6 |
| Head pose | Nose x,y + yaw, pitch, roll | 5 |
| Mouth | Centre x,y + opening d(13,14)/face-height + width d(61,291)/face-width | 4 |
| Brows | Left (70) / right (300) raise above eye line — WBSL non-manual markers | 2 |
| Hand flags | In use & complete | 2 |
| Clip duration | Seconds, repeated across 64 frames | 1 |
| **Total** | | **160** |

Face-height = d(10,152); face-width = d(234,454).

### 6.7 Output

```text
data/features/<extract_id>/
├── <CLASS>.npy      # (N,64,160)
└── report.json      # kept/rejected + reasons, quality scores, contributor ids, class counts
```

---

## 7. Model Training — `train.py`

### 7.1 Preventing fake perfect accuracy

100% accuracy at epoch 2–3 means leakage, not quality. Controls:

| Mechanism | Rule |
|---|---|
| Contributor-disjoint split | Group by `c_NN`; validation contributors never seen in training |
| Two-tier quality gate | Integrity failures reject; quality score only weights — hard-but-valid takes kept |
| Near-duplicate check | Feature hash / DTW distance across splits |
| Frozen golden set | `data/golden/` — held-out contributors, never trained on, never touched by feedback |
| Rich features | Head pose, mouthing, brows, full fingers give real linguistic signal |

Expected: realistic 80–95% validation curve. Train–val gap logged in `report.json`.

### 7.2 Architecture
BiLSTM + attention pooling. Hidden 128, 2 layers, dropout 0.3, LayerNorm before pooling. Input `(batch, 64, 160)` → logits. Hand flags read from flag columns.

### 7.3 Recipe

| Parameter | Value |
|---|---|
| Optimiser | AdamW |
| Learning rate | 2 × 10⁻³ |
| Weight decay | 1 × 10⁻² |
| Batch size | 32 |
| Max epochs | 15 |
| Label smoothing | 0.1 |
| LR schedule | One-cycle |
| Gradient clipping | max norm 1.0 |
| Early stop | 10 epochs without val improvement |
| Best checkpoint | saved on validation accuracy |

### 7.4 Augmentation (numeric groups only; flags and duration untouched)
- Gaussian noise σ = 0.01 on positions.
- Temporal crop/speed: trim 0–10% of span ends before resampling.
- In-plane rotation ±8° on shoulder-box x,y vectors.
- Scale jitter 0.95–1.05.
- 4 augmented copies per training take.

### 7.5 Evaluation and export
- Per-class precision / recall / F1 + macro averages; confusion matrix folded into `report.json`.
- Variant-pair confusion flag for same-gloss variants.
- ONNX parity: PyTorch vs ONNX on held-out sequences; accepted only if max abs logit diff < 1 × 10⁻³, else run aborts before deployment.

### 7.6 Output

```text
models/versions/v001/
├── model.onnx       # (batch,64,160) → logits
├── model.pt         # fine-tune / class-growth seed
├── classes.json     # plain array, e.g. ["HELLO__type_01","HELLO__type_02","THANKS__type_01"]
├── glossary.json    # created post-training (§9)
├── report.json      # acc, P/R/F1, confusion, train–val gap, ONNX diff, features id
└── avatar/          # written next by avatar_extract.py
```

---

## 8. Avatar System — `avatar_extract.py` + Playback

### 8.1 Selection
One take per class: highest complete-frame share in its span (ties → first sorted). Every complete frame kept with timestamps. No resampling. Written into the same version folder.

### 8.2 Consolidated library — all classes concatenated, offsets in one index

| File | Shape | Content |
|---|---|---|
| `hands.npy` | (ΣF, 42, 3) | 21 × 2, all hand landmarks |
| `pose.npy` | (ΣF, 4, 4) | **Shoulders + elbows only** (11,12,13,14). No wrists, no hips. |
| `face.npy` | (ΣF, 21, 3) float16 | 10,152,234,454,70,105,107,300,334,336,159,145,386,374,1,61,291,0,17 + inner lips 13,14 |
| `t.npy` | (ΣF,) | Seconds |
| `index.json` | — | class → frame offsets, fps, source take |

### 8.3 Rendering rules
- Animated: hands, shoulders/elbows, head, face. Inner lips 13,14 drive mouth opening.
- **Torso static.** No hips/waist in the data, so contributor body shape never distorts the simulation.
- Throat/neck anchor and head pivot derived at render time from chin (152) + shoulder midpoint. Nothing extra stored.
- Each class has its own animation: `HELLO__type_01` and `HELLO__type_02` play differently.

---

## 9. Bengali Glossary — Post-Training, One-Time Import

Added only after training. Never during collection, never during feedback saving, never in dataset files.

### 9.1 Final saved file

`models/versions/vNNN/glossary.json`:

```json
{
  "HELLO": "নমস্কার",
  "THANKS": "ধন্যবাদ",
  "HOME": "বাড়ি",
  "WATER": "জল",
  "SCHOOL": "বিদ্যালয়"
}
```

Keys are base glosses only. Values are Bengali strings only. No `order`, no `type`, no class suffix, no language nesting, no English field, no metadata. One gloss covers all variants.

### 9.2 AI-ready input template — gloss-only, with instruction field

JSON has no real comments, so the template carries an `_instruction` field. It exists only to guide the AI and is removed before saving. Generated after training from the unique base glosses, values empty:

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

Workflow: bridge Glossary panel → **Copy gloss list for AI** → paste into any AI once → review the Bengali → paste back → **Validate and Merge**. Whole vocabulary translated at once. Only gloss strings ever leave the machine — never landmarks, never frames.

### 9.3 Manual path
Write the same map by hand and paste it, or edit `glossary.json` directly. Validated at load.

### 9.4 Validation and merge

| Check | Rule |
|---|---|
| Shape | JSON object, string keys → string values |
| Forbidden keys | `order`, any `_`-prefixed key, any key containing `__` or `type_` |
| Known keys | Must match base glosses of the active model |
| Values | Non-empty, trimmed, UTF-8 Bengali |
| Merge | Partial batches allowed; existing entries overwritten only by non-empty values |
| Write | Atomic tmp + rename into active version's `glossary.json` |
| Missing | Listed as untranslated in panel; runtime falls back to gloss text |

### 9.5 Lifecycle across versions
- First training → import once.
- Background learner copies parent glossary into every new version; new glosses appear untranslated.
- Re-run the batch only for the untranslated remainder.
- Rollback restores that version's glossary — versions are self-contained.

### 9.6 Runtime lookup

```text
predicted class      base gloss    Bengali output
HELLO__type_01   →   HELLO     →   নমস্কার
HELLO__type_02   →   HELLO     →   নমস্কার
THANKS__type_01  →   THANKS    →   ধন্যবাদ
```

O(1) dictionary lookup. No model call, no network, no LLM. Sentence builder joins Bengali meanings in sign order (faithful gloss-sequence translation, not prose rewriting). The same map serves Bengali text → gloss lookup for the reverse path later. Noto Sans Bengali font fallback; JSON written UTF-8, `ensure_ascii=False`.

---

## 10. Live Recognition — `bridge.py`

### 10.1 Pipeline

```text
webcam → Holistic Python → span state machine → 64-frame selection
→ 160-d features → LSTM ONNX + DTW memory → fusion → result
→ Bengali lookup → avatar playback
```

Identical span logic and feature code as extraction.

### 10.2 Fusion
DTW on ~13 motion channels (wrist x,y, palm direction, mouth opening, head yaw/roll), k = 3.

`final = α·LSTM + (1−α)·DTW`

| Situation | α |
|---|---|
| Normal LSTM class | 0.6 |
| Class with ≥10 verified samples | 0.85 |
| Memory-only class, not yet in LSTM | 0.0 (DTW only, stricter threshold) |

### 10.3 Confidence gates

| Condition | Output |
|---|---|
| Top < 0.5 | Not sure |
| Gap to second < 0.15 | Not sure |
| Incomplete clip | Hands not clear, try again |
| Valid | Class, variant tag, Bengali, top-3, confidence |

Never a crash on incomplete input.

### 10.4 UI
Shows class + variant tag + Bengali meaning (e.g. **HELLO type_02 — নমস্কার**), top-3, confidence, inference latency, webcam FPS, detection state, avatar. Glossary panel: untranslated list, Copy-for-AI, paste box, Validate and Merge.

| Key | Action |
|---|---|
| SPACE | Start / stop manual recording |
| M | Toggle auto ↔ manual mode |
| Q / ESC | Quit cleanly |

### 10.5 Robustness
Startup lists exactly which model file is missing/invalid; `classes.json` schema-checked; invalid `glossary.json` falls back to gloss text with a warning. Camera failure → clear message, clean exit. MediaPipe and camera closed on every exit path. New active version picked up at next idle moment.

---

## 11. Feedback and Continuous Learning

### 11.1 Feedback types

Nothing saved without explicit submit. On submit, the raw landmark span `(F, 1663)` is appended to `feedback/pending.npy` + a row in `pending.json`. No video, no meaning prompts.

| Type | User action | Verification | Effect |
|---|---|---|---|
| Correct | Confirms predicted class | 1 submission | Reinforces class in memory |
| Incorrect | Picks corrected gloss + variant | 2 consistent submissions (or DTW agreement with target prototypes) | Joins corrected class |
| New Gloss | Types new gloss name | 3 consistent → memory class; ≥10 → LSTM class | Creates `GLOSS/type_01`; untranslated until next batch import |
| New Variant | Existing gloss, new type | Same as New Gloss | Creates `GLOSS/type_NN+1`; inherits parent gloss meaning |

New Gloss / New Variant also create the dataset folder, keeping the collector in sync. Pending never trains anything until verified; stale pending pruned after 30 days (pending only).

`pending.json` row:

```json
{
  "id": "HELLO__type_01_20261212T143005_a3f2",
  "offset": 0,
  "frames": 96,
  "type": "incorrect",
  "predicted": "HELLO__type_01",
  "corrected": "HELLO__type_02",
  "votes": 1,
  "ts": "2026-12-12T14:30:05",
  "status": "pending"
}
```

### 11.2 Verified memory — instant improvement

On verification: build `(64,160)` from raw → append to `memory/<CLASS>.npy`; append raw to `memory/raw/<CLASS>.npy`; update `memory/index.json`; compact pending.

- Usable by DTW from the **very next sign** — no retraining needed.
- Raw kept so the whole memory can be rebuilt if the feature design changes.
- Append = rewrite that class's single `.npy` + index row (~40 KB features, ~0.8 MB raw per sample).

`memory/index.json` row fields: `id, class, source, contributor, ts, quality, feature_row, raw_offset, raw_frames, verified_by`.

---

## 12. Background Learner

Low-priority thread inside `bridge.py`.

| Aspect | Rule |
|---|---|
| Trigger | +25 new verified samples OR nightly idle window |
| Resources | ≤2 CPU workers, low priority, one job at a time |
| Camera | Pauses entirely while webcam active |
| Anti-forgetting | Replay medoids: 10–20 representative originals per class (DTW centroid) from `data/features/`, mixed into every fine-tune |
| Fine-tune | From active `model.pt`, lr 2 × 10⁻⁴, 5–8 epochs, early stop |
| Vocabulary growth | Any class with ≥10 verified samples → head classes+1, copy old weights, train |
| Glossary | Parent map copied to child version; new glosses left untranslated |

---

## 13. Evaluation Gate, Versioning, Rollback

### 13.1 Gate — all must pass

| Check | Rule |
|---|---|
| Contributor-disjoint validation | accuracy ≥ parent − 1% |
| Frozen golden set | accuracy ≥ parent |
| Regression | no old-class F1 drop > 2 points |
| ONNX parity | max abs logit diff < 1 × 10⁻³ |

Pass → new self-contained version. Fail → active unchanged, reason logged.

### 13.2 Deployment
`models/active.json` atomic swap: `{"active":"vNNN+1","previous":"vNNN"}`. Live loop loads it at the next idle moment. `report.json` carries lineage: parent version, memory rows used, features id, confusion matrix folded in.

### 13.3 Rollback
Point `active.json` back to `previous`. No files copied. Model, classes, glossary and avatar revert together. Keep last 5 versions; older pruned only after a successful newer deploy.

### 13.4 Event log
Every event — submit, verify, memory update, train start, gate pass/fail, deploy, rollback, glossary import — appended to `logs/learning.json`, the single append-only audit trail.

---

## 14. Run Order

**Bootstrap (once):**

```bash
pip install -r requirements.txt
python collector.py        # collect raw takes at http://127.0.0.1:8000
py extract.py              # raw npy → features (64,160)
py train.py                # contributor-disjoint → models/versions/v001/
py avatar_extract.py       # avatar library into v001/avatar/
py bridge.py               # Glossary panel → import Bengali JSON once → go live
```

**Daily operation:**

```bash
py bridge.py               # everything else is automatic
```

After bootstrap the loop runs itself: corrections improve recognition instantly via memory, new glosses and variants become classes, the LSTM grows and re-versions in the background with full evaluation and rollback safety, and Bengali output stays instant through the frozen glossary — with occasional one-time batch imports only for newly added glosses.