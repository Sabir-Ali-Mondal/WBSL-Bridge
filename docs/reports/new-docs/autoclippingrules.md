# Browser Sign Detection, Auto-Clipping, and Landmark Protocol

This is the canonical reference for browser sign capture, automatic sign
boundaries, the active recognition request, and the retained browser-landmark
WebSocket compatibility protocol.

## Status and active data flow

The sign-to-text page currently uses browser extraction. A browser worker runs
MediaPipe on native-resolution frames. The page calculates 98-feature vectors
locally for sign boundaries and activity, but buffers raw landmark groups for
the recognition request:

```text
Camera -> full-size bitmap -> adaptive enhancement -> Holistic + hand rescue
       -> raw pose/hand/face landmarks -> browser auto-clipping state machine
       -> POST raw landmark sequence once per completed sign
       -> backend hand repair + v2-style filtering/feature extraction
       -> FastAPI recognition -> result in the browser UI
```

The active page does not send camera images for sign recognition. It sends one
JSON request per completed sign containing that sign's raw landmark frames;
partial landmark groups are represented as `null` for backend repair. The
binary `/api/stream/landmarks` WebSocket is retained for compatibility and is
not called by the current browser sign-capture path. Its protocol is documented
separately below so it is not mistaken for the production path.

The browser clipping parameters are centralized in
[`sign_detection_config.ts`](../../../frontend/src/lib/sign_detection_config.ts);
the pure pose-boundary and timeout rules are in
[`signDetectionRules.ts`](../../../frontend/src/lib/signDetectionRules.ts).

Emotion is a separate, optional path: the page sends a resized JPEG to
`/api/stream/emotion-frame` no more often than every 5 seconds. The backend
enforces a minimum 5-second interval, a 1 MB request limit, and image dimension
limits. Emotion requests do not enter the sign-frame or recognition queue.

Relevant implementation:

- [sign-to-text page](../../../frontend/src/app/sign-to-text/page.tsx)
- [Holistic worker](../../../frontend/src/workers/signToTextHolistic.worker.ts)
- [FastAPI routes](../../../backend/main.py)
- [legacy stream state machine](../../../backend/streaming.py)

### Landmark quality and hand recovery

The browser worker receives the camera's decoded frame at its native video
resolution; the page requests up to 1920 × 1080 when supported and does not
shrink or JPEG-encode frames before Holistic inference. The worker samples a
small 64 × 64 copy only to assess lighting. When needed, adaptive gamma and
tiled contrast enhancement are applied to a full-size inference copy; the
preview is unchanged. The actual camera input size remains device- and
browser-dependent.

When Holistic misses a raised wrist's hand, the worker uses a separate
MediaPipe Hand Landmarker at 0.4 detection/presence/tracking confidence. It
tries square crops centered on the wrist at 30%, 45%, and 60% of the larger
frame dimension at their native pixel size, then falls back to a full-frame
hand detection. Recovered hand coordinates are mapped back to the original frame.
If tracking still drops a hand, the last landmarks follow the pose wrist for
at most four processed frames; they are not held indefinitely.

Rescue is limited to raised wrists with usable shoulder/wrist pose landmarks,
so missing hands at rest do not trigger repeated hand-model inference. Rescued
and briefly held points support the local 98-feature clip rules and drawing.
The recognition request instead carries the raw groups before the browser's
short hold; the backend applies its own short hand repair, then runs the
existing v2-style `build_clip2` repair, completeness filtering, resampling, and
98-feature extraction before recognition. Browser inference time includes the
rescue work. If the optional hand model cannot initialize or fails at runtime,
the UI reports that hand recovery is unavailable while ordinary Holistic
tracking continues.

Each JSON raw frame contains `width`, `height`, `pose`, `left_hand`,
`right_hand`, and `face`. Pose points carry `x, y, z, visibility`; hand and
selected face points carry `x, y, z`. Groups must have exactly 8, 21, 21, and
21 points respectively, or be `null` when unavailable. The page preserves the
worker's fixed point slots: pose 0–7, left hand 8–28, right hand 29–49, and
selected face 50–70.

The additional model is served locally as
[`hand_landmarker.task`](../../../frontend/public/mediapipe/hand_landmarker.task)
and was obtained from the official
[MediaPipe model asset](https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task).

## Active browser auto-clipping rules

### Detection and confidence

- The worker must provide all eight configured pose points. Both shoulders
  must have finite coordinates and visibility of at least `0.5`. Either wrist
  can start a sign when it has finite coordinates, visibility of at least
  `0.5`, and is above the raised-hand threshold. This supports one-hand signs
  even when the other wrist is temporarily unavailable.
- A lowered pose requires both wrists to have finite coordinates and
  visibility of at least `0.25`. Missing or low-confidence wrists are tracking
  loss, never evidence that both hands are down.
- A visible hip pair supplies the resting hand-height reference. If either hip
  is not visible at `0.5` or higher, the reference falls back to the shoulder
  midpoint plus `1.3` shoulder widths.
- A wrist is considered raised when it is more than `0.05` shoulder widths
  above the resting reference. Either raised wrist starts a candidate sign.
- A single qualifying raised-wrist frame starts a recording; no multi-frame
  start debounce is applied.
- For local sign activity and clip gating, a usable feature frame must have a
  valid pose, the required face landmarks, at least one detected hand, and 98
  finite features with a hand-presence flag. The raw sequence separately
  retains frames with missing groups as `null`, so the backend can attempt its
  configured repair rather than silently dropping the frame.

### Recording, boundaries, and timeout

- Starting a sign creates a fresh buffer. Frames from the prior sign are never
  reused.
- Recording continues if only one hand is lowered.
- Both hands down ends the sign on the first valid lowered-pose frame in which
  each wrist is within `0.18` shoulder widths of the resting
  reference or below it. This wider end threshold is deliberate hysteresis
  from the `0.05` start threshold, so lowering hands does not have to cross
  the exact start boundary. Shoulder visibility must remain at least `0.5`;
  lowered wrists can confirm at visibility `0.25` or higher.
- A `250ms` tracking-loss grace period delays only the inactivity fallback
  after observed pose loss. It never interprets missing landmarks as hands
  down, and it never extends the hard maximum.
- The default inactivity timeout is 6 seconds. The Options control can set it
  from 2 to 6 seconds in 0.5-second increments. If neither hand-down detection
  nor the selected inactivity timeout ends the sign, the hard maximum still
  finalizes it at exactly 6 seconds from recording start.
- The hard maximum is independent of movement and recognition processing.
  Valid activity may refresh the inactivity clock but can never extend a sign
  beyond 6 seconds.
- Inactivity is refreshed only by meaningful changes in the hand-related
  feature groups, measured against the last meaningful-motion anchor rather
  than the immediately previous frame. The thresholds are RMS deltas:

  | Feature range | Meaning | Threshold |
  | --- | --- | ---: |
  | `[0, 66)` | Two hand shapes | `0.03` |
  | `[66, 78)` | Palm directions | `0.04` |
  | `[78, 82)` | Wrist positions | `0.025` |

  Elbow, face-distance, head, presence-flag, and duration features are excluded
  from this activity check. Each hand's groups are measured separately, and a
  hand is compared only when present in both the anchor and current frame.
  Hand appearance/disappearance moves the anchor but does not refresh the
  inactivity clock. This prevents hand-tracking flicker and small landmark
  jitter in unrelated features from continually resetting the clock. A
  threshold crossing refreshes the clock and moves the anchor; sub-threshold
  drift does not.
- The capture scheduler checks both deadlines even when a video frame is
  unchanged or the worker is busy. If a browser pause delays the check,
  finalization still uses the original deadline, not the later callback time.
- If inactivity or the hard maximum expires before both hands are detected
  down, the current sign is finalized and a release latch is set. Detection
  does not start another sign until both hands are down for six valid frames.
  This prevents a held-up hand from immediately creating repeated clips.
- A finalized clip must be at least `1000ms` long to be sent for recognition.
  Shorter clips are discarded, and the UI explains why they were not submitted.

### Submission and recovery

- Finalization clears the active buffers before submitting them. A non-empty
  raw landmark sequence at least `1000ms` long is posted once to
  `/api/recognize/landmark-sequence`; shorter clips are discarded before the
  request. The backend rejects sequences it cannot repair or use.
- Recognition requests run in a FIFO asynchronous promise queue with a
  15-second request timeout. The detector never waits for the queue; results
  are presented in submission order, and a failed request does not block the
  next one.
- Stop/restart invalidates pending camera starts, aborts the in-flight
  recognition request, and prevents queued requests from submitting under an
  old session. An unfinished active sign is discarded.
- Each sign ends by a boundary, fallback, or hard maximum; its raw buffer is
  independently capped at 600 frames. The browser keeps
  evaluating every processed frame for boundaries and activity; if the raw
  recognition buffer reaches 600, it retains alternating samples and doubles
  its sampling stride. This bounds request size while respecting the 6-second
  hard maximum.
- Recognition is queued independently of capture. A previous sign can be
  processing while the user records the next sign.
- Recognition errors are shown in the UI and do not stop future detection.
- Manual camera stop discards an unfinished sign and does not submit it.
- Camera and worker errors are surfaced to the UI; they must not be presented
  as successful recognition.

## State flow

```mermaid
stateDiagram-v2
    [*] --> Waiting
    Waiting --> Recording: either wrist raised in 1 valid frame
    Recording --> Recording: one hand down / valid activity
    Recording --> Finalizing: both hands down in 1 valid frame
    Recording --> Finalizing: inactivity fallback reached
    Recording --> Finalizing: 6-second hard maximum reached
    Finalizing --> Waiting: normal end; queue non-empty buffer once, discard empty
    Finalizing --> ReleaseRequired: fallback or maximum before hands-down
    ReleaseRequired --> Waiting: both hands down for 6 valid frames
    Waiting --> [*]: camera stopped
    Recording --> [*]: camera stopped; discard unfinished buffer
```

Capture and recognition are separate states: finalizing a sign does not pause
the camera detector or the next recording.

## 98-feature vector layout

The local worker vector used for clipping, and the backend vector rebuilt from
raw landmarks for recognition, use the same order. Feature indices use
half-open ranges:

| Indices | Values |
| --- | --- |
| `[0, 66)` | 11 selected hand landmarks × 3 values for each hand |
| `[66, 78)` | Palm direction vectors, 6 values per hand |
| `[78, 82)` | Wrist positions, 2 values per hand |
| `[82, 86)` | Left and right elbow positions |
| `[86, 92)` | Wrist-to-face distances |
| `[92, 95)` | Head position/orientation |
| `[95, 97)` | Left- and right-hand presence flags |
| `[97, 98)` | Duration; replaced with the completed sign duration before recognition |

The backend validates raw group shapes and values, applies its hand repair and
v2-style sequence processing, rebuilds this vector, replaces its duration
value with the completed duration, and resamples to the loaded model's expected
frame count before recognition. The legacy feature-vector request format
remains accepted for compatibility.

## Retained binary landmark WebSocket protocol (compatibility)

`/api/stream/landmarks?session_id=<id>` accepts version 1 binary packets. This
endpoint is not used by the current browser sign-capture path. In particular,
its `max_span_s` field controls the compatibility stream's maximum span; it is
separate from the active browser inactivity fallback and 6-second recording
maximum described above.

The packet uses little-endian fields. Its fixed header is 38 bytes, followed
by the UTF-8 session ID and then the present landmark groups as float32 values.

| Offset | Type | Field |
| ---: | --- | --- |
| 0 | 4 bytes | Magic `WBLS` |
| 4 | uint8 | Protocol version (`1`) |
| 5 | uint8 | Flags: bit 0 = manual mode; bit 1 = recording |
| 6 | uint16 | Header size including session ID |
| 8 | uint32 | Frame sequence number |
| 12 | float64 | Capture timestamp in monotonic seconds |
| 20 | float32 | Maximum span duration in seconds (`2`–`12`) |
| 24 | uint16 | Processed frame width |
| 26 | uint16 | Processed frame height |
| 28 | uint8 | Pose count: `0` or `8` |
| 29 | uint8 | Left-hand count: `0` or `21` |
| 30 | uint8 | Right-hand count: `0` or `21` |
| 31 | uint8 | Face count: `0` or `21` |
| 32 | uint16 | UTF-8 session ID length (`1`–`64` bytes) |
| 34 | float32 | Browser inference duration in milliseconds |
| 38 | variable | UTF-8 session ID |
| Header size | variable | Landmark groups in the order below |

Only groups with a non-zero count are included. Each point is five float32
values in `x, y, z, visibility, presence` order; an unavailable presence value
is `-1`.

1. Eight pose points from MediaPipe indices `[11, 12, 13, 14, 15, 16, 23, 24]`:
   left shoulder, right shoulder, left elbow, right elbow, left wrist, right
   wrist, left hip, right hip.
2. 21 left-hand points.
3. 21 right-hand points.
4. 21 selected face points in this order:
   `[10, 152, 234, 454, 70, 105, 107, 300, 334, 336, 159, 145, 386, 374, 1, 61, 291, 0, 17, 13, 14]`.

The backend validates packet size, magic/version, flags, session identity,
sequence order, group counts, dimensions, timeout range, finite values, and
visibility/presence ranges. Each WebSocket connection retains at most one
waiting packet; a newer packet replaces an unprocessed packet.

Implementation references:

- [protocol encoder](../../../frontend/src/lib/landmarkProtocol.ts)
- [protocol parser](../../../backend/landmark_protocol.py)
- [compatibility WebSocket endpoint](../../../backend/main.py)

## Manual verification checklist

1. Raise only the left hand, then only the right hand; each should start a
   sign on its first qualifying pose frame, including when the opposite wrist
   is temporarily unavailable.
2. Lower one hand while keeping the other raised; recording should continue.
3. Lower both hands; the sign should finalize on the first valid lowered-pose
   frame, without waiting for the inactivity timeout.
4. End a sign before `1000ms`; it should be discarded and not sent for
   recognition. End a sign at or after `1000ms`; it should be submitted.
5. Keep moving past six seconds; the sign must finalize at the hard maximum.
6. Hold a valid sign pose without meaningful hand movement; the selected
   inactivity fallback should finalize it before the hard maximum when set
   below six seconds.
7. After a timeout or hard cap, keep a hand raised; no second sign should
   start until both hands are down for six valid frames.
8. Briefly obscure a wrist; the missing/low-confidence pose must not count as
   both hands down, and the short tracking grace should apply only to fallback.
9. Remove face or hand tracking briefly; local clip rules should ignore
   unusable feature frames, while the backend should repair short dropouts or
   visibly report that the submitted sequence could not be used.
10. Start a new sign while the previous sign is being recognized; detection
   must continue and results must remain in submission order.
11. Cause a recognition failure; the error should be visible and the next sign
   should still be recordable.
12. Stop the camera during a sign; the unfinished sign should be discarded,
    no queued request may be submitted after stop, and restart should be clean.

