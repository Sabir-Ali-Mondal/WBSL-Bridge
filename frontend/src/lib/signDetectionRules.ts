import type { SignDetectionConfig } from "./sign_detection_config";

export interface SignBoundaryState {
  validStartPose: boolean;
  validFeaturePose: boolean;
  validLoweredPose: boolean;
  raised: boolean;
  bothDown: boolean;
}

interface SignDeadline {
  endedAt: number;
  reason: "inactivity" | "maximum";
}

export function isRecognitionSessionCurrent(
  cameraActive: boolean,
  currentSessionId: string,
  submittedSessionId: string,
  currentGeneration: number,
  submittedGeneration: number,
): boolean {
  return (
    cameraActive &&
    currentSessionId === submittedSessionId &&
    currentGeneration === submittedGeneration
  );
}

export function isSignLongEnoughForRecognition(
  durationMs: number,
  config: SignDetectionConfig,
): boolean {
  return (
    Number.isFinite(durationMs) &&
    durationMs >= config.RECORDING.MIN_SUBMISSION_DURATION_MS
  );
}

export function getWaistLineY(
  shoulderY: number,
  hipY: number | null,
  shoulderWidth: number,
  config: SignDetectionConfig,
): number {
  if (hipY === null) {
    return (
      shoulderY +
      config.TRACKING.WAIST_LINE_FALLBACK_SHOULDER_FACTOR * shoulderWidth
    );
  }
  return (
    shoulderY +
    (hipY - shoulderY) * config.START.WAIST_LINE_TORSO_FRACTION
  );
}

export function hasMeaningfulSignMovement(
  anchor: readonly number[],
  current: readonly number[],
  config: SignDetectionConfig,
): boolean {
  if (anchor.length !== 98 || current.length !== 98) return false;

  const rmsDelta = (start: number, end: number) => {
    let squaredDelta = 0;
    for (let index = start; index < end; index++) {
      const delta = current[index] - anchor[index];
      if (!Number.isFinite(delta)) return 0;
      squaredDelta += delta * delta;
    }
    return Math.sqrt(squaredDelta / (end - start));
  };

  const handGroups = [
    { flag: 95, shape: [0, 33], palm: [66, 72], wrist: [78, 80] },
    { flag: 96, shape: [33, 66], palm: [72, 78], wrist: [80, 82] },
  ] as const;

  return handGroups.some(({ flag, shape, palm, wrist }) => {
    if (anchor[flag] !== 1 || current[flag] !== 1) return false;
    return (
      rmsDelta(shape[0], shape[1]) >=
        config.END.HAND_SHAPE_MOVEMENT_RMS_THRESHOLD ||
      rmsDelta(palm[0], palm[1]) >=
        config.END.PALM_MOVEMENT_RMS_THRESHOLD ||
      rmsDelta(wrist[0], wrist[1]) >=
        config.END.WRIST_MOVEMENT_RMS_THRESHOLD
    );
  });
}

function isVisiblePoint(
  landmarks: Float32Array,
  index: number,
  minVisibility: number,
): boolean {
  const offset = index * 5;
  return (
    Number.isFinite(landmarks[offset]) &&
    Number.isFinite(landmarks[offset + 1]) &&
    Number.isFinite(landmarks[offset + 3]) &&
    landmarks[offset + 3] >= minVisibility
  );
}

export function evaluateSignBoundary(
  landmarks: Float32Array,
  poseCount: number,
  width: number,
  height: number,
  config: SignDetectionConfig,
): SignBoundaryState {
  const emptyState: SignBoundaryState = {
    validStartPose: false,
    validFeaturePose: false,
    validLoweredPose: false,
    raised: false,
    bothDown: false,
  };
  if (
    poseCount !== 8 ||
    landmarks.length < 40 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return emptyState;
  }

  const startVisibility = config.START.POSE_VISIBILITY_THRESHOLD;
  const shoulderVisibility = config.TRACKING.POSE_VISIBILITY_THRESHOLD;
  const lowerVisibility = config.END.LOWERED_WRIST_VISIBILITY_THRESHOLD;
  const shouldersVisible =
    isVisiblePoint(landmarks, 0, shoulderVisibility) &&
    isVisiblePoint(landmarks, 1, shoulderVisibility);
  const leftStartVisible = isVisiblePoint(landmarks, 4, startVisibility);
  const rightStartVisible = isVisiblePoint(landmarks, 5, startVisibility);
  const leftLowerVisible = isVisiblePoint(landmarks, 4, lowerVisibility);
  const rightLowerVisible = isVisiblePoint(landmarks, 5, lowerVisibility);

  const shoulderWidth = Math.hypot(
    (landmarks[0] - landmarks[5]) * width,
    (landmarks[1] - landmarks[6]) * height,
  );
  if (
    !shouldersVisible ||
    !Number.isFinite(shoulderWidth) ||
    shoulderWidth <
      config.TRACKING.MIN_SHOULDER_WIDTH_PX
  ) {
    return emptyState;
  }

  const leftHipVisible = isVisiblePoint(landmarks, 6, shoulderVisibility);
  const rightHipVisible = isVisiblePoint(landmarks, 7, shoulderVisibility);
  const shoulderY = ((landmarks[1] + landmarks[6]) / 2) * height;
  const hipY =
    leftHipVisible &&
    rightHipVisible &&
    Number.isFinite(landmarks[31]) &&
    Number.isFinite(landmarks[36])
      ? ((landmarks[31] + landmarks[36]) / 2) * height
      : null;
  const waistY = getWaistLineY(
    shoulderY,
    hipY,
    shoulderWidth,
    config,
  );
  const leftLevel = waistY - landmarks[21] * height;
  const rightLevel = waistY - landmarks[26] * height;
  const validStartPose = leftStartVisible || rightStartVisible;
  const validFeaturePose = leftStartVisible && rightStartVisible;
  const validLoweredPose = leftLowerVisible && rightLowerVisible;
  const raiseMargin =
    config.START.HAND_RAISE_MARGIN_SW * shoulderWidth;
  const lowerMargin =
    config.END.HAND_LOWER_MARGIN_SW * shoulderWidth;

  return {
    validStartPose,
    validFeaturePose,
    validLoweredPose,
    raised:
      (leftStartVisible && leftLevel > raiseMargin) ||
      (rightStartVisible && rightLevel > raiseMargin),
    bothDown:
      validLoweredPose &&
      leftLevel <= -lowerMargin &&
      rightLevel <= -lowerMargin,
  };
}

export function getSignEndDeadline(
  now: number,
  startedAt: number,
  lastMovementAt: number,
  inactivityTimeoutMs: number,
  trackingLostAt: number | null,
  config: SignDetectionConfig,
): SignDeadline | null {
  const maximumDeadline =
    startedAt + config.RECORDING.MAX_DURATION_MS;
  if (now >= maximumDeadline) {
    return { endedAt: maximumDeadline, reason: "maximum" };
  }
  if (!config.END.INACTIVITY_FALLBACK_ENABLED) return null;

  const inactivityDeadline = lastMovementAt + inactivityTimeoutMs;
  if (now < inactivityDeadline) return null;
  if (
    trackingLostAt !== null &&
    now < trackingLostAt + config.TRACKING.HAND_LOSS_GRACE_MS
  ) {
    return null;
  }

  return {
    endedAt:
      trackingLostAt === null
        ? inactivityDeadline
        : Math.max(
            inactivityDeadline,
            trackingLostAt + config.TRACKING.HAND_LOSS_GRACE_MS,
          ),
    reason: "inactivity",
  };
}
