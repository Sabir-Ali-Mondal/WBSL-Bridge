# Task: Auto Sign-Clipping Rulebook with Continuous Detection

Implement a reliable, real-time, continuous sign detection and auto-clipping system in the existing live sign-to-text pipeline.

The main objective is to ensure that signs are automatically recorded, finalized, submitted for recognition, and immediately followed by detection of the next sign without stopping the camera or MediaPipe pipeline.

## 1. Instant Sign Start Rules

1. **Instant Start:** Either left or right hand raised must immediately start a new recording.
2. **Single-Hand Support:** Do not require both hands to rise before starting a sign.
3. **IDLE State:** When neither hand is raised, remain in `IDLE` without recording unnecessary frames.
4. **Fresh Buffer:** Every new sign must start with a completely independent recording buffer.

## 2. Continuous Landmark Recording Rules

5. **Continuous Recording:** Once recording starts, continuously collect MediaPipe landmark frames.
6. **One Hand Down:** If only one hand goes down, continue recording. Do not end the sign.
7. **Both Hands Down:** Both hands being clearly detected as down is the normal sign-ending condition.
8. **Frame Preservation:** Maintain the correct chronological order of valid landmark frames.
9. **No Recording Interruption:** Do not pause recording because of previous recognition tasks or temporary landmark variations.

## 3. Instant Sign Ending Rules

10. **Immediate Finalization:** The moment both hands are clearly detected as down, immediately finalize the current sign.
11. **No Ending Delay:** Do not wait for an inactivity timer, minimum duration, or additional confirmation period.
12. **Inactivity Fallback:** Use inactivity timeout only when both hands never return to the down position.
13. **Immediate Submission:** Transfer the completed recording to the independent recognition queue immediately.
14. **Immediate Reset:** Reset the clipping state to `IDLE` after safely transferring ownership of the completed buffer.
15. **Next Sign:** The next hand raise must immediately start a completely new recording.

## 4. Maximum Recording Duration

Set the maximum sign recording duration to exactly **6 seconds (6000 ms)**.

Rules:
- If both hands go down before 6 seconds, end immediately.
- If both hands never go down, automatically finalize the recording when 6 seconds are reached.
- Never allow an individual sign recording to exceed 6 seconds.
- Do not wait for the inactivity timeout if the 6-second maximum is reached.
- Do not extend the recording because recognition is still processing.

The 6-second maximum is a hard safety limit. Both hands down remains the primary ending condition.

## 5. Hand Tracking and False Detection Prevention

16. **Temporary Tracking Loss:** Missing MediaPipe landmarks must not automatically mean both hands are down.
17. **Tracking Grace Period:** Apply a short configurable grace period for temporary landmark loss.
18. **Actual Hand Position:** Distinguish clearly detected down hands from missing or unavailable landmarks.
19. **Confidence Thresholds:** Use configurable confidence thresholds for reliable hand detection.
20. **Minimal Debouncing:** Avoid unnecessary start delays and false detection.
21. **No End Debouncing:** Clearly detected both-hands-down condition must trigger immediate finalization without an artificial delay.

## 6. Recording Validation and Buffer Management

22. **Short Sign Support:** Accept valid short signs without unnecessary minimum-duration restrictions.
23. **Valid Frames:** Require at least one valid landmark frame before submission.
24. **Empty Clip Prevention:** Never submit empty landmark sequences.
25. **Independent Buffers:** Every sign must have its own independent recording buffer.
26. **No Frame Mixing:** Never mix frames from consecutive signs.
27. **Exactly-Once Submission:** Each completed sign must be submitted exactly once.

## 7. Continuous Repeat Detection — Most Important

The detection pipeline must NEVER stop between consecutive signs during an active session.

28. **Permanent Detection Loop:** Camera capture, browser MediaPipe extraction, and live landmark processing must continue throughout the active session.

29. **Immediate Repeat Cycle:** After finalizing one sign, immediately return to `IDLE` and allow the next sign to start.

30. **No Recognition Waiting:** Never wait for the previous recognition result before detecting or recording the next sign.

31. **No Global Busy Lock:** Do not use a global recognition-busy flag or processing lock that prevents the next sign from starting.

32. **No Camera Restart:** Do not restart or recreate the camera or MediaPipe pipeline after every sign.

33. **No Extraction Restart:** Do not stop and restart landmark extraction between recordings.

34. **Independent Recognition Queue:** Submit completed signs to an asynchronous recognition queue.

35. **Recognition Order:** Preserve the original sign submission order when presenting recognition results.

36. **Recognition Failure Isolation:** Recognition errors, timeouts, and backend failures must never stop live sign detection.

37. **Queue Management:** Manage pending recognition tasks and memory safely without blocking live landmark extraction or recording.

38. **Buffer Isolation:** Previous recognition tasks must never modify or clear the currently active recording buffer.

39. **Automatic Recovery:** Recover from individual recognition failures without requiring the user to restart detection.

**Required continuous workflow:**

`IDLE → RECORDING → FINALIZE → SUBMIT → IDLE → RECORDING → FINALIZE → SUBMIT → IDLE → ...`

This cycle must repeat continuously until the user manually stops the session or a genuine camera/extraction failure occurs.