# Sign-to-Text: Current System

```text
CAMERA
  PC camera or phone camera (WebRTC video track)
    |
    v
  <video> element
    |
    +-- Each available frame, one inference at a time:
    |     create native-resolution ImageBitmap (no JPEG or downscale)
    |       |
    |       v
    |     browser Web Worker
    |       |
    |       +-- inspect a small sample for lighting/contrast
    |       +-- adaptive gamma + tiled contrast enhancement when needed
    |       |   (enhancement is full-size; camera preview is untouched)
    |       |
    |       v
    |     MediaPipe Holistic (GPU, CPU fallback)
    |       |
    |       +-- pose + left/right hand + selected face points
    |       +-- if a raised-wrist hand is missed:
    |           separate Hand Landmarker on native-pixel wrist crops,
    |           then a full-frame fallback
    |       +-- briefly hold/translate a dropped hand for up to 4 frames
    |       |
    |       +-------------------------------+
    |       |                               |
    |       v                               v
    |     PAGE / SIGN RULES               LIVE DRAWING
    |       |                               |
    |       +-- unpack fixed point slots:    +-- pose skeleton
    |       |   pose 0-7                     +-- hand wireframes
    |       |   left hand 8-28               +-- face focus brackets
    |       |   right hand 29-49             +-- smooth motion and briefly
    |       |   selected face 50-70              bridge tracking dropouts
    |       |
    |       +-- calculate 98 features locally for
    |       |   sign start, activity, and clip boundaries
    |       +-- buffer raw landmark groups for each sign
    |       +-- finish on both-hands-down or inactivity timeout
    |       |
    |       v
    |     FINALIZE ONE SIGN
    |       |
    |       +-- POST raw landmark frames + duration once
    |           /api/recognize/landmark-sequence
    |               |
    |               v
    |           FASTAPI BACKEND
    |               +-- validate pose/hand/face groups
    |               +-- repair short hand dropouts
    |               +-- v2-style sequence repair, completeness filtering,
    |               |   resampling, and 98-feature extraction
    |               +-- run recognition model
    |               |
    |               v
    |           label/confidence/error -> browser result UI
    |
    +-- separate emotion path, at most every 5 seconds:
          resize image to 480 px -> JPEG -> /api/stream/emotion-frame
          (not used for sign detection or recognition)

Phone camera video is transported to the desktop by WebRTC; the desktop runs
the same worker and rules as for a PC camera. Sign inference uses full-size
image bitmaps and raw landmarks, not JPEG frames. Recognition is queued
independently, so another sign can be recorded while an earlier one is processed.
Stopping the camera discards an unfinished sign.
```
