# WBSL Bridge: Privacy-Preserving Community Data Verification

**Document:** community-data-verification.md
**MVT Phase:** phase-7 

---

## 1. Objective

Community-submitted sign data may have wrong labels, corrupted landmarks, accidental uploads, or deliberate false data. WBSL Bridge therefore **never adds a submission to the training dataset automatically**.

> **Automated analysis gives evidence. A human makes the final decision.**

---

## 2. Workflow

```text
Community Submission (landmarks only, video deleted on device)
        |
Hybrid Check: DL + non-DL (same algorithm as the live recogniser)
        |
Evidence Panel + Animated Skeleton Replay (2D now, 3D future)
        |
Human Review
        |
ACCEPT / REJECT / NEEDS REVIEW
        |
Trusted Dataset (only if ACCEPT)
```

A high score never approves a sample. A low score never rejects one.

---

## 3. Privacy-First Submission

1. The camera feed is processed on the user's device with MediaPipe Holistic.
2. Landmarks are extracted and preprocessed locally (64 frames x 98 features).
3. The original video is deleted on the device.
4. Only the landmark sequence and required metadata are submitted. The server never receives raw video.

Landmark sequences are not fully anonymous, so only data needed for verification and research is sent.

**Required metadata:** signer consent (opt-in), data ownership declaration, timestamp and device type, provenance ID, reviewer decision history.

---

## 4. Automatic Check: Hybrid DL + Non-DL

The verifier reuses the live recogniser's hybrid algorithm unchanged. It is run on the submitted landmarks to test whether the **submitted label** agrees with what the system sees.

| Component | Method | Role |
| :--- | :--- | :--- |
| DL | BiLSTM + temporal attention (ONNX), with 4 time-warped query variants (TTA) | Top-5 class probabilities |
| Non-DL screen | Part-robust multi-view DTW (LH, RH, BOTH, BODY, FACE, REST + joint) against all classes, about 3 references per class | DTW's own top-5 |
| Non-DL deep check | Wider-band DTW (k=5) plus Chamfer distance on close finalists | Resolve near ties |
| Fusion | DL and DTW scores fused 50/50; DTW score is `(r_min / r)^3` | Combined ranking |
| Decision | DL top-5 intersected with DTW top-5; flags: consensus, rescued, DL kept, DTW led | Predicted class and confidence |

**Evidence produced for the reviewer:**

- Rank of the submitted label in the hybrid ranking, and whether it is in the DL top-5, the DTW top-5, or both (consensus)
- Decision flag and confidence for the top prediction
- DTW distance of the submitted label versus its class scale (normalised, near or below 1.0 is good)
- Quality notes: missing hands, held or filled frames, very short clip, single frame
- Geometry and temporal flags: impossible joint distances, abnormal coordinates, large frame jumps, unnaturally smooth trajectories (possible synthetic data)

**New or unknown signs:** if the label is not in the trained classes, the hybrid cannot confirm it. The result is shown as "no match", which routes to NEEDS REVIEW (WBSL expert), not rejection.

---

## 5. Manual Confirmation Interface (Required)

Every submission is confirmed by a human through a visual interface.

- **Now:** animated 2D skeleton replay with play, pause, frame scrubbing and speed control.
- **Future:** 3D skeleton replay with rotation.
- **Handshape fidelity:** all 21 landmarks per hand must be clearly visible, so the reviewer can judge finger configuration, not just arm motion.

```text
Submitted Label:  DRINK
[ 2D skeleton replay: PLAY ]   Frame 17 / 30
Hybrid result:  rank of label 1 | DL top-5: yes | DTW top-5: yes | flag: consensus
Confidence 78% | DTW normalised distance 0.9
Flags: none
[ ACCEPT ]  [ REJECT ]  [ NEEDS REVIEW ]
```

The interface states: **"Scores are advisory only. They do not approve or reject this submission."**

---

## 6. Human Decisions

| Decision | Result |
| :--- | :--- |
| ACCEPT | Label correct and data useful. Sample enters the Trusted Dataset. |
| REJECT | Wrong label, corrupted, suspicious or low quality. Not used for training. |
| NEEDS REVIEW | Reviewer unsure, or label not in known classes. Goes to a second reviewer or WBSL expert. |

**Consensus rule:** for ambiguous cases, a decision is final only when a set number of reviewers agree (for example, 2 of 3).

**Limit of automation:** the hybrid and the replay show what movement was submitted and whether it resembles the claimed label. A realistic movement with a wrong label can still score well, and a real regional sign can score poorly. Physical validity is not semantic correctness, so the human decides.

---

## 7. Privacy vs Verification Tradeoff

Deleting the video protects privacy but removes one source of truth. If landmarks alone are ambiguous, the sample is marked NEEDS REVIEW. The system never asks for the video again.

---

## 8. Legal Compliance (DPDP Act 2023)

Landmark sequences are treated as biometric-adjacent data. WBSL Bridge:

- Collects only landmarks, never raw video
- Requires explicit signer consent before submission
- Lets contributors request deletion of their data
- Stores no personally identifiable visual information
- Uses data only for research and model improvement

---

## 9. Research Questions

1. Can privacy-preserving landmark reconstruction give human experts enough evidence to verify community sign data without the original video?
2. How well does a hybrid DL + non-DL check assist reviewers without replacing them?

---

## 10. Final Design Principle

> **The hybrid DL + non-DL recogniser (DL top-5, part-robust multi-view DTW, Chamfer, fused decision) is a decision-support tool only. No community sign enters the trusted training dataset without manual confirmation by a human reviewer through the visual replay interface.**

**Privacy-first:** original video is never uploaded or retained.
**Trust-first:** no automated system declares community data correct.