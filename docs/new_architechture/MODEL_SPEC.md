# Proposed New Architecture of WBSL Bridge — Model & System Specification
## Skeletons, Feature Vectors, Multi-Stream ONNX, Part-by-Part DTW, Stacker, Avatar Rig & Runtime Contracts

Companion to `system_design.html`. This document is the single source of truth for every landmark, feature count, model layer, DTW weight, calibration rule, avatar file, and runtime parameter in the proposed architecture.

---

## 1. Capture, Speed Adaptation & Tensor Shapes

| Stage | Shape / Format | Notes |
|---|---|---|
| Camera source | PC webcam or Phone (WebRTC video only) | Switchable anytime; Signal Relay pairs phone and PC without routing video through backend |
| Browser extraction | 3D landmarks `(x, y, z)` + capture timestamps | MediaPipe Holistic runs in a PC browser web worker (GPU or CPU) |
| Sign span input | Variable `F` frames | Resampled with gap repair to 64 frames |
| Model input tensor (base) | `(batch, 64, 166)` `float32` | Expandable up to `~235` with optional scalar groups |
| Model output heads | Logits `(batch, C)` + Embedding `(batch, 128)` | Margin classifier scores + 128-d embedding |

### 1.1 Device Speed Adaptation (3-Second Test)

The PC browser runs a 3-second benchmark on startup and steps down only as far as needed:

| Step | Setting |
|---|---|
| Baseline | Full Holistic model and resolution |
| Step 1 | Switch to lighter Holistic model |
| Step 2 | Reduce frame width to `480` |
| Step 3 | Turn hand rescue off |
| Fallback | Display slow-device notice (switch camera or use server) |

---

## 2. Recognition Skeleton — 47 Base Points (48 Optional)

Every tracked point carries `(x, y, z)` in the global shoulder box.

| Part | Points | Tracked Landmarks |
|---|---|---|
| Hands (incl. wrists) | 32 (`16 × 2`) | Wrist + Base, Centre, Tip per finger on each hand |
| Shoulders + Elbows | 4 | Left & right shoulders (define shoulder box) and elbows |
| Head anchors | 6 | Forehead, chin, left ear, right ear, left eye, right eye |
| Mouth | 4 | Upper lip, lower lip, left corner, right corner |
| Waist centre | 1 | Hip midpoint (or `1.3` shoulder widths below shoulders if hips are out of frame) |
| **Base total** | **47** | |
| Chest *(optional)* | +1 | Torso-centerline anchor (for optional hand-to-body group only) |

### 2.1 Finger Index Map (16 Points per Hand)

| Finger | Base | Centre | Tip |
|---|---|---|---|
| Thumb | 2 (MCP) | 3 (IP, used directly) | 4 |
| Index | 5 (MCP) | mean(6, 7) (PIP & DIP) | 8 |
| Middle | 9 (MCP) | mean(10, 11) (PIP & DIP) | 12 |
| Ring | 13 (MCP) | mean(14, 15) (PIP & DIP) | 16 |
| Pinky | 17 (MCP) | mean(18, 19) (PIP & DIP) | 20 |

**Middle rule:** PIP and DIP joints are averaged into one centre point to capture the main finger bend while cancelling per-joint jitter. The thumb uses its single IP joint directly. With `1` wrist + `5 × 3 = 15` finger joints = `16` points per hand (`32` total).

### 2.2 Torso Centerline Rule

Both **waist centre** and optional **chest** sit on the neutral vertical torso centerline (`x = 0, z = 0` from neck through shoulder midpoint to waist). No torso mesh, belly shape, or chest-depth volume is tracked, preventing body build from distorting features.

---

## 3. Span Detection & 64-Frame Clip Builder

| Parameter | Value |
|---|---|
| Raise trigger | `3` frames above active threshold |
| Lower latch | `6` frames returning below rest threshold |
| Max span duration | `6 s` hard stop |
| Timing | Per-frame capture timestamps sent with landmarks |
| Resampling | `64` frames; selects the first complete frame at or after each target position |
| Gap repair | Applied during clip construction before feature extraction |

Missing-hand frames are marked via hand presence flags (`0`) and masked in part-by-part DTW so missing frames incur zero distance penalty for that part.

---

## 4. Coordinate Systems

### 4.1 Global Shoulder Box

| Item | Definition |
|---|---|
| Origin `(0, 0, 0)` | Midpoint between left and right shoulders |
| `x`-axis | Along the shoulder line |
| `y`-axis | Perpendicular to shoulder line in the image plane |
| `z`-axis | Depth (face `z` retained only if held-out evaluation confirms gain) |
| Unit | One shoulder width |

### 4.2 Derived Facial & Torso Quantities

| Quantity | Definition |
|---|---|
| Mouth opening | `inner-lip gap / mouth width` (tracked every frame with lip corners) |
| Head angle | Head tilt from vertical |
| Shoulder twist | Left minus right shoulder `z`-depth difference |
| Waist height reference | Hip midpoint, or `1.3 × shoulder width` below shoulder origin when hips are not visible |

---

## 5. Feature Vector — `(64, 166)` float32 (Base) & Optional Groups (`~235`)

### 5.1 Base Feature Groups (`166` features per frame)

| # | Group | Count | Type | Specification |
|---|---|---|---|---|
| 1 | Hand shape | 96 | 3D pts | `16` points × `2` hands (`wrist` + `base, centre, tip` × 5 fingers), `(x, y, z)` |
| 2 | Palm direction & normal | 12 | 3D vec | 3D unit vectors from left & right palm planes (`dir` + `normal` × 2 hands) |
| 3 | Wrist & elbow positions | 12 | 3D pts | Left & right wrist and elbow `(x, y, z)` in shoulder box |
| 4 | Head anchors | 18 | 3D pts | Forehead, chin, 2 ears, 2 eyes `(x, y, z)` |
| 5 | Mouth | 14 | 3D + 2D | 4 lip/corner points `(x, y, z)` (`12`) + mouth opening ratio (`1`) + mouth width (`1`) |
| 6 | Head angle & shoulder twist | 2 | Scalar | Tilt from vertical (`1`) + left-right shoulder `z` gap (`1`) |
| 7 | Waist centre | 3 | 3D pts | Torso-centerline height reference `(x, y, z)` |
| 8 | Wrist-to-face distances | 6 | Scalar | 3D distances from each wrist to forehead, mouth, chin (`3 × 2`) |
| 9 | Hand flags & duration | 3 | Flag | Left hand active flag (`1`), right hand active flag (`1`), span duration (`1`) — **never augmented** |
| | **Base Total** | **166** | | **Model input `(64, 166)`** |

### 5.2 Optional Feature Groups (Add One at a Time)

Each optional group is added individually and kept **only** if both the held-out confident-wrong rate and look-alike pair accuracy improve:

| Group | Count | Type | Specification |
|---|---|---|---|
| Hand to body | +40 | Scalar | Wrist & index tip distances to ears, eyes, mouth, chest, waist centre |
| Hand to hand | +3 | Scalar | Inter-hand gaps: wrist-to-wrist, index-tip-to-index-tip, thumb-tip-to-thumb-tip |
| Finger detail | +26 | Scalar | Finger bend angles, thumb-to-finger gaps, finger spread |
| Velocity | In-model | 3D/dt | Computed inside the ONNX front end per joint, including mouth opening delta |
| **All Groups Total** | **~235** | | Maximum feature dimension `(64, ~235)` |

---

## 6. Neural Network — Multi-Stream TCN-BiLSTM-Attention (Single ONNX Model)

All deep learning proposals come from one unified ONNX model with two output heads:

| Stage | Architecture Details |
|---|---|
| Input | `(batch, 64, 166)` `float32` (up to `~235` with optional groups) |
| Front end (5 streams) | 1. **Hand Shape** (finger bends) · 2. **Hand to Body** (anchor distances) · 3. **Hand to Hand** (wrist & tip gaps) · 4. **Face & Mouth** (mouth opening & anchors) · 5. **Motion** (in-model velocity per joint) |
| Per-frame fusion | Joint attention or small GCN combining all 5 stream representations at each frame |
| Temporal Conv (TCN) | `4` residual blocks with dilations `1, 2, 4, 8` to capture multi-scale local motion pieces |
| Sequence model (BiLSTM) | `2` bidirectional LSTM layers, hidden size `128` (`256`-d bidirectional output) |
| Temporal pooling | `4`-head attention pooling + mean pooling + max pooling, followed by `LayerNorm` |
| Regularisation | Dropout `0.3` |
| Output head 1 | Margin classifier scores (proposes top `10` candidates, temperature scaled) |
| Output head 2 | `128`-d metric embedding |

---

## 7. Data Pools, Training Recipe & Deploy Gate

### 7.1 Data Pool Isolation

| Pool | Assignment Rule | Usage |
|---|---|---|
| Train | Split by video (by signer or session when possible); contributor clips assigned by **clip hash** | ONNX model training |
| Validation | Split by video / clip hash | Early stopping & checkpoint selection |
| Held-out | Split by video / clip hash — **never seen by DL** | Calibration, stacker fitting, leave-one-out DTW eval, and Deploy Gate |

### 7.2 Training Hyperparameters

| Parameter | Value |
|---|---|
| Optimiser | `AdamW` |
| Learning rate | `2 × 10⁻³` |
| Weight decay | `1 × 10⁻²` |
| Weights tracking | Exponential Moving Average (`EMA`) |
| LR schedule | One-cycle |
| Max epochs | `15` |
| Early stopping | `10` epochs without validation improvement |
| Batch size | `32` |
| Gradient clipping | Clip norm `1.0` |
| Loss function | Label smoothing (`0.1`) + Supervised Contrastive (`SupCon`) |

### 7.3 Augmentation (Numeric Features Only — Flags & Duration Never Augmented)

| Augmentation | Value / Range |
|---|---|
| Gaussian noise | `0.01` |
| Temporal crop | `0 – 10%` |
| Rotation | `±8°` (`x, y` plane only) |
| Spatial scale | `0.95 – 1.05` |
| Hand dropout | Drop single-hand stream/frames |
| Horizontal mirror | Left-right flip with hand label swap |
| Time warp | Non-linear temporal resampling |

### 7.4 Inference Ensembling & Export Parity

| Check / Setting | Requirement |
|---|---|
| Test-time inference | `3` seeds × `4` time-warped views, temperature-scaled |
| ONNX export parity | Max absolute difference between ONNX Runtime and PyTorch `< 1 × 10⁻³` |
| Deploy Gate | Retrained challenger model is deployed **only if** it beats the active champion model on the **held-out pool** |

---

## 8. Part-by-Part DTW Verification & Pairwise Check

### 8.1 Candidate Generation

DL proposes its **top 10** classes. The candidate set checked by DTW is:
`DL Top 10` $\cup$ `New Contributor Glosses` (glosses added to DTW memory that DL has not been retrained on yet).

### 8.2 Part Channels & Weights

DTW computes position + velocity distances across 6 part channels plus 1 full-joint channel. Frames where a hand is not detected cost `0` for that hand channel. Reference outliers beyond `3 MAD` are pruned.

| Channel | Weight | Notes |
|---|---|---|
| Left hand (`LH`) | `1.00` | Masked on missing-LH frames |
| Right hand (`RH`) | `1.00` | Masked on missing-RH frames |
| Both hands (`both`) | `0.85` | Two-hand coordination |
| Body | `0.55` | Wrists, elbows, shoulders |
| Face (with mouth) | `0.35` | Head anchors + mouth opening |
| Rest | `0.70` | Remaining kinematic features |
| Joint DTW | `0.45` blend | Full feature vector together |

### 8.3 Normalisation, Aggregation & Two-Stage Search

- **Per-class normalisation:** Each part distance is divided by that class's leave-one-out (`LOO`) scale.
- **Part aggregation:** Quiet part weighted `×0.35`, worst part down-weighted `×0.45`.
- **Final DTW score:** `0.45 × Joint_DTW + 0.55 × Aggregated_Parts` (lower is better).

| Stage | Candidates | Band | References | Extras |
|---|---|---|---|---|
| Stage 1 | DL top 10 + new glosses | `10`, end slack `4` | `3` or `4` cover refs = `min(4, budget / candidates)` (capped by available refs) | Fast part-by-part filter |
| Stage 2 | Top `3` from Stage 1 | Deep band `16`, end slack `4` | Average of `5` refs (deep) | Chamfer blend `0.20` |
| Pairwise check | Top `2` candidates | — | — | Compares specifically the parts that differ to split look-alike signs |

---

## 9. Calibrated Stacker & 4-Mode Sign-to-Text Runtime

### 9.1 Calibrated Stacker

Fit strictly on **held-out clips** (using leave-one-out when a clip is also a DTW reference). Combines DL classifier/embedding evidence, DTW Stage 1 & 2 distances, and Pairwise Check scores into one calibrated confidence and three discrete outcomes:

| Outcome | Behaviour |
|---|---|
| `Recognised` | Confirmed gloss sent to **Unified text collector** |
| `Low Confidence` | Held back from collector |
| `Unknown` | Ignored (skip / small hint; no noise enters collector) |

### 9.2 Full Sign-to-Text Pipeline (4 Modes)

| Stage | Specification |
|---|---|
| Mode manager | Switches via backs of hands (`1.5 s`) or keyboard shortcuts between `SIGN`, `DRAW`, `KEYBOARD`, `GESTURE` |
| `SIGN` | Span machine $\rightarrow$ `64 × 166` 3D clip $\rightarrow$ ONNX top 10 + DTW verify + Pairwise + Calibrated Stacker |
| `DRAW` | Index fingertip stroke $\rightarrow$ Chaikin smoothing $\rightarrow$ PNG $\rightarrow$ Vision LLM (drawing to letter/word) |
| `KEYBOARD` | Index aim, bend to tap $\rightarrow$ ENG / BN virtual keys (adapts to user vocabulary) |
| `GESTURE` | Hold steady `0.8 s` $\rightarrow$ crop hands, blur faces $\rightarrow$ PNG $\rightarrow$ Vision LLM (hand shape to gloss) |
| `Emotion ViT-ONNX` | Mood tag every `5 s` fed to collector / sentence builder |
| `Unified text collector` | Joins confirmed tokens from all 4 modes in 5-gloss windows; glossary gives instant Bengali |
| `LLM sentence builder` | Receives collected outputs from Unified text collector (`1` call per utterance); builds mood-aware fluent Bengali |
| `TTS router` | `.env` selects `local` (BanglaTTS, offline free), `online` (Edge TTS, free), or `premium` (ElevenLabs, opt-in) $\rightarrow$ Speaker |

### 9.3 Normal Mode vs Contributor Mode

| Mode | Behaviour |
|---|---|
| Normal | Everyday translation only. Never asks the user anything; never writes to DTW memory, training pools, or Avatar DB. |
| Contributor | Prompts a gloss, records repetitions, runs **Quality Gate** (hands visible, no MAD > 3 outliers), writes immediately to **DTW Memory** (so new glosses work at once in SIGN), assigns clips to **Train / Val / Held-out** pools by clip hash, and exports the **best clean repetition** via `avatar_extract.py` to the **Avatar Database**. |

---

## 10. Avatar Rig & Text-to-Sign Pipeline — 67 Points

### 10.1 Avatar Storage Files (Playback Only)

| Part | Points | Saved File | Notes |
|---|---|---|---|
| Hands | `21 × 2 = 42` | `hands.npy` | Full 21 MediaPipe landmarks per hand (wrist + 4 joints per finger) |
| Shoulders + Elbows | `4` | `pose.npy` | Left & right shoulders and elbows |
| Face (19 + inner lips) | `21` | `face.npy` | `19` facial contour/feature points + pink inner lips `13, 14` |
| Torso / hips / waist | `0` | Static mesh | Fixed neutral mesh; torso never moves so body shape cannot distort simulation |
| Throat / head pivot | Derived | Render time | Derived between static shoulder midpoint and chin |

Pink inner lips `13, 14` drive mouth-opening animation during avatar playback. Full raw frame rates are preserved (not downsampled to 64 frames) for smooth 3D motion.

### 10.2 Text-to-Sign Pipeline

| Mode / Stage | Flow |
|---|---|
| Live Voice / Text Mode | `Voice (Optional)` $\rightarrow$ `STT (Local or ElevenLabs Cloud)` $\rightarrow$ **Text Input Box** (STT writes into the same box as typed text) $\rightarrow$ **Gloss Planner** (`Fuzzy NLP algorithm` or `LLM`) $\rightarrow$ **3D Avatar Player** |
| Learn Mode | User picks a gloss from the list $\rightarrow$ played in the **same 3D Avatar Player** |
| Shared Database | Both Live and Learn modes read `hands.npy`, `pose.npy`, `face.npy` from the **same Avatar Database**, populated offline from videos and live from best contributor reps via `avatar_extract.py` |

---

## 11. Master Constants Reference

| Constant | Value |
|---|---|
| Recognition clip shape (base / max) | `(64, 166)` / `(64, ~235)` `float32` |
| Recognition tracked points | `47` base (`48` with optional chest) |
| Avatar tracked points | `67` (`42` hands + `4` pose + `21` face) |
| Speed test duration / step width | `3 s` / `480 px` |
| Span raise / lower / max | `3` frames / `6` frames / `6 s` |
| ONNX front-end streams | `5` + per-frame fusion |
| TCN residual blocks / dilations | `4` blocks / `1, 2, 4, 8` |
| BiLSTM layers / hidden size | `2` layers / `128` (`256` bidirectional) |
| Attention pooling / dropout | `4`-head + mean + max (`LayerNorm`) / `0.3` |
| Embedding dimension | `128`-d |
| Train optimiser / lr / wd | `AdamW` / `2e-3` / `1e-2` (`EMA`) |
| Train schedule / epochs / stop / batch | One-cycle / `15` max / `10` patience / `32` |
| Loss / clip norm | Label smoothing `0.1` + `SupCon` / `1.0` |
| Inference views | `3` seeds × `4` time-warped views |
| ONNX parity threshold | `< 1 × 10⁻³` max diff |
| DL candidate count | Top `10` (+ new contributor glosses) |
| DTW part weights | LH `1.00`, RH `1.00`, both `0.85`, body `0.55`, face `0.35`, rest `0.70` |
| DTW aggregation weights | Quiet `×0.35`, worst `×0.45`; final `0.45` joint + `0.55` parts |
| DTW Stage 1 band / refs / slack | `10` / `3–4` cover refs = `min(4, budget/cand)` / `4` |
| DTW Stage 2 band / refs / chamfer | `16` / `5` refs / `0.20` |
| Outlier reference pruning | `> 3 MAD` |
| Emotion tag cadence | Every `5 s` |
| Collector window | `5` glosses |

---

Here is what each stage in our **Multi-Stream TCN-BiLSTM-Attention (ONNX)** + **Part-by-Part DTW** + **Stacker** pipeline solves in the proposed WBSL Bridge architecture:

| Stage | Where | What it solves | Concrete example in our app |
|---|---|---|---|
| **5 Feature Streams + Per-Frame Fusion** | In ONNX | Separates **Hand Shape**, **Hand-to-Body**, **Hand-to-Hand**, **Face & Mouth**, and **Motion** (in-model velocity), then fuses them per frame so spatial relationships stay sharp. | *"The index finger is bent near the eye anchor while the mouth opens — not a flat palm near the chin."* |
| **TCN** (`4` residual blocks, dilations `1, 2, 4, 8`) | In ONNX | Captures short-to-medium **local motion pieces** across multiple time scales before sequence ordering. | *"The wrist flicks outward quickly over 6–8 frames while the fingers close."* |
| **BiLSTM** (`2` layers, hidden `128`) | In ONNX | Learns the **exact temporal order** of those motion pieces across the 64-frame clip, forward and backward. | *"Hand rises to the forehead first, then moves outward — reversing that order means a different sign."* |
| **4-Head Attention + Mean + Max Pool** | In ONNX | Focuses 4 attention heads on the **decisive moments** while preserving overall (`mean`) and peak (`max`) signal. | *"The brief hold at the forehead and peak mouth opening matter most; raising and lowering the arm don't."* |
| **Margin Classifier + 128-d Embedding** | In ONNX | Proposes the **top 10 candidate classes** (with 3-seed × 4-warp temperature-scaled confidence) and produces a `128`-d clip embedding. | *"Narrows the full vocabulary down to the 10 most plausible signs in one fast pass."* |
| **Part-by-Part DTW** (Stage 1 & Stage 2) | Separate verifier | Matches DL's **top 10 + any new contributor glosses** against stored verified clips at **any signing speed**, scoring `LH`, `RH`, `both`, `body`, `face+mouth`, and `rest` separately (missing-hand frames cost `0`; Stage 2 refines top 3 with deep band `16` + chamfer `0.20`). | *"Even if signed twice as fast or the left hand drops out of frame, the right-hand + mouth path still matches confirmed clips — including brand-new glosses DL hasn't retrained on yet."* |
| **Pairwise Check** | Inside DTW | Splits the **top 2 look-alike signs** by comparing specifically the parts that differ between them. | *"Two signs share the same arm motion to the face, so it compares finger spread and mouth opening — the exact parts that separate them."* |
| **Calibrated Stacker** | Decision layer (held-out fit) | Combines DL + DTW + Pairwise evidence into **one honest confidence** and decides `Recognised` (to Unified text collector), `Low Confidence` (held back), or `Unknown` (ignored). | *"ONNX is confident, but DTW + Pairwise show the handshape doesn't match — the stacker marks it Low Confidence so a wrong sign never reaches the collector or LLM."* |

### Why Both Together
- **ONNX (DL)** gives **speed and global context**: it turns raw 3D coordinates + in-model velocity into a shortlist of **10 candidates** across the whole vocabulary in milliseconds.
- **Part-by-Part DTW + Pairwise** gives **speed-invariant, interpretable verification & instant growth**: it checks exact kinematic trajectories against real contributor examples, protects against missing hands or one noisy body part, and makes **newly contributed glosses work immediately** before the next scheduled ONNX retrain.
- **Calibrated Stacker** ensures neither side blindly overrides the other—only genuinely reliable signs enter the **Unified text collector**.