export const SIGN_DETECTION_CONFIG = {
  START: {
    // Estimate the waist line this far down the torso from shoulders to hips.
    WAIST_LINE_TORSO_FRACTION: 0.65,
    // A wrist must clear this margin above the waist line to start.
    HAND_RAISE_MARGIN_SW: 0.05,
    // Shoulders and the raised wrist must meet this visibility to start.
    POSE_VISIBILITY_THRESHOLD: 0.5,
    // Start on the first qualifying frame; this avoids an artificial delay.
    CONFIRMATION_FRAMES: 1,
  },
  END: {
    // Both wrists must clear this margin below the waist line to end.
    HAND_LOWER_MARGIN_SW: 0.18,
    // Lowered wrists use a lower confidence floor than raised wrists.
    LOWERED_WRIST_VISIBILITY_THRESHOLD: 0.25,
    // End on the first frame where both wrists are clearly lowered.
    BOTH_HANDS_DOWN_CONFIRMATION_FRAMES: 1,
    // Enable the inactivity timeout as a fallback to the hands-down boundary.
    INACTIVITY_FALLBACK_ENABLED: true,
    // The fallback defaults to six seconds of inactivity.
    INACTIVITY_TIMEOUT_DEFAULT_MS: 6000,
    // The fallback slider cannot be set below two seconds.
    INACTIVITY_TIMEOUT_MIN_MS: 2000,
    // The fallback setting is capped at six seconds.
    INACTIVITY_TIMEOUT_MAX_MS: 6000,
    // The fallback slider changes in half-second steps.
    INACTIVITY_TIMEOUT_STEP_MS: 500,
    // After timeout finalization, require this many down frames before re-arming.
    RELEASE_LATCH_CONFIRMATION_FRAMES: 6,
    // Hand-shape movement at or above this RMS delta refreshes inactivity.
    HAND_SHAPE_MOVEMENT_RMS_THRESHOLD: 0.03,
    // Palm-direction movement at or above this RMS delta refreshes inactivity.
    PALM_MOVEMENT_RMS_THRESHOLD: 0.04,
    // Wrist movement at or above this RMS delta refreshes inactivity.
    WRIST_MOVEMENT_RMS_THRESHOLD: 0.025,
  },
  RECORDING: {
    // A sign can never be recorded for longer than six seconds.
    MAX_DURATION_MS: 6000,
    // At least one valid landmark frame is required before recognition.
    MIN_VALID_LANDMARK_FRAMES: 1,
    // Shorter clips are discarded instead of being sent for recognition.
    MIN_SUBMISSION_DURATION_MS: 1000,
    // Bound each raw landmark buffer by reducing its sampling stride.
    MAX_RAW_LANDMARK_FRAMES: 600,
  },
  TRACKING: {
    // Brief loss pauses only the inactivity fallback, never the hard cap.
    HAND_LOSS_GRACE_MS: 250,
    // Holistic pose output must meet this confidence for tracking decisions.
    POSE_VISIBILITY_THRESHOLD: 0.5,
    // Holistic pose detection and presence use this model confidence.
    HOLISTIC_POSE_CONFIDENCE: 0.5,
    // Holistic hand landmarks use this model confidence threshold.
    HOLISTIC_HAND_LANDMARKS_CONFIDENCE: 0.5,
    // Rescue hand detection uses this minimum detection confidence.
    HAND_RESCUE_DETECTION_CONFIDENCE: 0.4,
    // Rescue hand detection uses this minimum presence confidence.
    HAND_RESCUE_PRESENCE_CONFIDENCE: 0.4,
    // Rescue hand tracking uses this minimum tracking confidence.
    HAND_RESCUE_TRACKING_CONFIDENCE: 0.4,
    // Estimate the waist line this far below shoulders when hips are not visible.
    WAIST_LINE_FALLBACK_SHOULDER_FACTOR: 0.8,
    // Recovered hands farther from their wrist anchor are rejected.
    HAND_RESCUE_MAX_DISTANCE: 0.3,
    // Candidate hands closer than this are treated as duplicate detections.
    HAND_DUPLICATE_DISTANCE: 0.03,
    // Wrist-centered rescue crops are never smaller than this.
    HAND_RESCUE_MIN_CROP_SIZE_PX: 64,
    // Both clipping and hand recovery require this minimum shoulder width.
    MIN_SHOULDER_WIDTH_PX: 1,
    // The rescue detector can return both hands in one inference.
    HAND_LANDMARKER_MAX_HANDS: 2,
    // These native-pixel crop proportions are tried for wrist-centered rescue.
    HAND_RESCUE_ROI_SCALES: [0.3, 0.45, 0.6],
    // Held hand landmarks expire after this many processed frames.
    HAND_HOLD_MAX_AGE_FRAMES: 4,
  },
  RECOGNITION: {
    // A single slow recognition request cannot hold the queue indefinitely.
    REQUEST_TIMEOUT_MS: 15000,
  },
  CONTINUOUS_DETECTION: {
    // Schedule capture at approximately 30 frames per second.
    CAPTURE_INTERVAL_MS: 33,
    // Bound outstanding frames when using the retained server-stream path.
    MAX_PENDING_STREAM_FRAMES: 3,
    // Bound serialized image data waiting in the retained server-stream path.
    MAX_PENDING_STREAM_BYTES: 256 * 1024,
    // Reset server-stream frame backpressure after this long without an ack.
    STREAM_ACK_TIMEOUT_MS: 1500,
    // Bound per-frame send-time metadata kept for server-stream acknowledgements.
    MAX_FRAME_TIMESTAMPS: 12,
  },
  SESSION: {
    // Queued recognition work must not submit after its camera session stops.
    PREVENT_POST_STOP_SUBMISSIONS: true,
  },
} as const;

export type SignDetectionConfig = typeof SIGN_DETECTION_CONFIG;
