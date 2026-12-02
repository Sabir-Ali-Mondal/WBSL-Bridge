import {
  FilesetResolver,
  HandLandmarker,
  HolisticLandmarker,
  type HolisticLandmarkerResult,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import { enhanceForDetection } from "./imageEnhancement";
import { SIGN_DETECTION_CONFIG } from "../lib/sign_detection_config";
import { getWaistLineY } from "../lib/signDetectionRules";

type InitMessage = { type: "init" };
type FrameMessage = {
  type: "frame";
  bitmap: ImageBitmap;
  seq: number;
  captureTime: number;
  maxSpanS: number;
};
type WorkerRequest = InitMessage | FrameMessage | { type: "close" };

type WorkerResponse =
  | { type: "ready"; provider: "GPU" | "CPU"; handRescueWarning?: string }
  | { type: "closed" }
  | {
      type: "warning";
      feature: "hand-recovery" | "image-enhancement";
      message: string;
    }
  | {
      type: "frame";
      seq: number;
      captureTime: number;
      maxSpanS: number;
      width: number;
      height: number;
      poseCount: number;
      leftCount: number;
      rightCount: number;
      rawLeftCount: number;
      rawRightCount: number;
      faceCount: number;
      inferenceMs: number;
      landmarks: ArrayBuffer;
      rawLandmarks: ArrayBuffer;
      features: number[];
    }
  | { type: "error"; message: string; fatal: boolean };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
  close(): void;
};

const POSE_INDICES = [11, 12, 13, 14, 15, 16, 23, 24];
const FACE_INDICES = [
  10, 152, 234, 454, 70, 105, 107, 300, 334, 336, 159, 145, 386, 374, 1, 61,
  291, 0, 17, 13, 14,
];
const VALUES_PER_POINT = 5;
const LANDMARK_VALUE_COUNT = (8 + 21 + 21 + 21) * VALUES_PER_POINT;
const HAND_WRIST_INDICES: [number, number] = [15, 16];

type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
type HandPoints = NormalizedLandmark[] | undefined;
type HeldHandState = {
  age: number;
  wristX: number;
  wristY: number;
  points: NormalizedLandmark[];
};

let landmarker: HolisticLandmarker | null = null;
let handLandmarker: HandLandmarker | null = null;
let initializing: Promise<void> | null = null;
let busy = false;
let closed = false;
let closeSent = false;
let lastTimestampMs = 0;
let enhancementDisabled = false;
const heldHands: [HeldHandState | null, HeldHandState | null] = [null, null];

function sendError(message: string, fatal: boolean) {
  scope.postMessage({ type: "error", message, fatal });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function createLandmarker(
  fileset: VisionFileset,
  delegate: "GPU" | "CPU",
) {
  return HolisticLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: "/mediapipe/holistic_landmarker.task",
      delegate,
    },
    runningMode: "VIDEO",
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minPoseDetectionConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HOLISTIC_POSE_CONFIDENCE,
    minPosePresenceConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HOLISTIC_POSE_CONFIDENCE,
    minHandLandmarksConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HOLISTIC_HAND_LANDMARKS_CONFIDENCE,
    outputPoseSegmentationMasks: false,
    outputFaceBlendshapes: false,
  });
}

async function createHandLandmarker(
  fileset: VisionFileset,
  delegate: "GPU" | "CPU",
) {
  return HandLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: "/mediapipe/hand_landmarker.task",
      delegate,
    },
    runningMode: "IMAGE",
    numHands: SIGN_DETECTION_CONFIG.TRACKING.HAND_LANDMARKER_MAX_HANDS,
    minHandDetectionConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_DETECTION_CONFIDENCE,
    minHandPresenceConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_PRESENCE_CONFIDENCE,
    minTrackingConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_TRACKING_CONFIDENCE,
  });
}

function finishClose() {
  if (closeSent) return;
  closeSent = true;
  handLandmarker?.close();
  handLandmarker = null;
  landmarker?.close();
  landmarker = null;
  scope.postMessage({ type: "closed" });
  scope.close();
}

async function initialize() {
  if (landmarker || closed) return;
  if (initializing) return initializing;

  initializing = (async () => {
    try {
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      let provider: "GPU" | "CPU" = "GPU";
      try {
        landmarker = await createLandmarker(fileset, provider);
      } catch (gpuError) {
        if (closed) return;
        console.warn("[Sign-to-Text] Browser MediaPipe GPU init failed; trying CPU.", gpuError);
        provider = "CPU";
        landmarker = await createLandmarker(fileset, provider);
      }
      if (closed) return;

      let handRescueWarning: string | undefined;
      try {
        handLandmarker = await createHandLandmarker(fileset, provider);
      } catch (primaryError) {
        if (closed) return;
        const fallbackProvider = provider === "GPU" ? "CPU" : "GPU";
        console.warn(
          `[Sign-to-Text] Hand recovery ${provider} init failed; trying ${fallbackProvider}.`,
          primaryError,
        );
        try {
          handLandmarker = await createHandLandmarker(fileset, fallbackProvider);
        } catch (fallbackError) {
          handRescueWarning =
            `Hand recovery could not initialize with ${provider} or ${fallbackProvider}: ` +
            `${errorMessage(primaryError)}; ${errorMessage(fallbackError)}`;
          console.error("[Sign-to-Text] Browser hand recovery is unavailable.", fallbackError);
        }
      }
      if (closed) return;
      scope.postMessage({ type: "ready", provider, handRescueWarning });
    } catch (error) {
      if (!closed) {
        sendError(`Could not initialize MediaPipe: ${errorMessage(error)}`, true);
      }
    } finally {
      initializing = null;
      if (closed && !busy) finishClose();
    }
  })();
  return initializing;
}

function getHandInUse(
  pose: NormalizedLandmark[] | undefined,
  width: number,
  height: number,
): [boolean, boolean] {
  if (!pose) return [false, false];
  const leftShoulder = pose[11];
  const rightShoulder = pose[12];
  const leftWrist = pose[HAND_WRIST_INDICES[0]];
  const rightWrist = pose[HAND_WRIST_INDICES[1]];
  const usable = (
    point: NormalizedLandmark | undefined,
  ): point is NormalizedLandmark =>
    Boolean(
      point &&
        Number.isFinite(point.x) &&
        Number.isFinite(point.y) &&
        point.visibility >=
          SIGN_DETECTION_CONFIG.TRACKING.POSE_VISIBILITY_THRESHOLD,
    );
  if (!usable(leftShoulder) || !usable(rightShoulder)) {
    return [false, false];
  }

  const shoulderLeft = [leftShoulder.x * width, leftShoulder.y * height];
  const shoulderRight = [rightShoulder.x * width, rightShoulder.y * height];
  const shoulderWidth = Math.hypot(
    shoulderLeft[0] - shoulderRight[0],
    shoulderLeft[1] - shoulderRight[1],
  );
  if (
    shoulderWidth <
    SIGN_DETECTION_CONFIG.TRACKING.MIN_SHOULDER_WIDTH_PX
  ) {
    return [false, false];
  }

  const leftHip = pose[23];
  const rightHip = pose[24];
  const hipY =
    usable(leftHip) && usable(rightHip)
      ? ((leftHip.y + rightHip.y) / 2) * height
      : null;
  const waistY = getWaistLineY(
    (shoulderLeft[1] + shoulderRight[1]) / 2,
    hipY,
    shoulderWidth,
    SIGN_DETECTION_CONFIG,
  );
  const raiseMargin =
    SIGN_DETECTION_CONFIG.START.HAND_RAISE_MARGIN_SW * shoulderWidth;
  return [
    usable(leftWrist) &&
      waistY - leftWrist.y * height > raiseMargin,
    usable(rightWrist) &&
      waistY - rightWrist.y * height > raiseMargin,
  ];
}

function mapCropHands(
  hands: NormalizedLandmark[][],
  x0: number,
  y0: number,
  cropSize: number,
  width: number,
  height: number,
): NormalizedLandmark[][] {
  return hands.map((points) =>
    points.map((point) => ({
      ...point,
      x: (x0 + point.x * cropSize) / width,
      y: (y0 + point.y * cropSize) / height,
      z: (point.z * cropSize) / width,
      visibility: point.visibility ?? 1,
      presence: point.presence ?? 1,
    })),
  );
}

function handIsAlreadyTracked(
  candidate: NormalizedLandmark[],
  hands: [HandPoints, HandPoints],
): boolean {
  return hands.some(
    (tracked) =>
      tracked?.[0] &&
      Math.hypot(
        tracked[0].x - candidate[0].x,
        tracked[0].y - candidate[0].y,
      ) < SIGN_DETECTION_CONFIG.TRACKING.HAND_DUPLICATE_DISTANCE,
  );
}

function nearestHand(
  candidates: NormalizedLandmark[][],
  wrist: NormalizedLandmark,
  hands: [HandPoints, HandPoints],
): NormalizedLandmark[] | undefined {
  let nearest: NormalizedLandmark[] | undefined;
  let nearestDistance: number =
    SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_MAX_DISTANCE;
  for (const candidate of candidates) {
    if (candidate.length !== 21 || handIsAlreadyTracked(candidate, hands)) continue;
    const distance = Math.hypot(
      candidate[0].x - wrist.x,
      candidate[0].y - wrist.y,
    );
    if (distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  return nearest;
}

async function detectCropHands(
  detector: HandLandmarker,
  bitmap: ImageBitmap,
  center: NormalizedLandmark,
  scale: number,
): Promise<NormalizedLandmark[][]> {
  const width = bitmap.width;
  const height = bitmap.height;
  const cropSize = Math.floor(
    Math.min(
      Math.max(
        scale * Math.max(width, height),
        SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_MIN_CROP_SIZE_PX,
      ),
      Math.min(width, height),
    ),
  );
  const x0 = Math.max(
    0,
    Math.min(width - cropSize, Math.round(center.x * width - cropSize / 2)),
  );
  const y0 = Math.max(
    0,
    Math.min(height - cropSize, Math.round(center.y * height - cropSize / 2)),
  );
  const cropBitmap = await createImageBitmap(
    bitmap,
    x0,
    y0,
    cropSize,
    cropSize,
  );
  try {
    const result = detector.detect(cropBitmap);
    return mapCropHands(
      result.landmarks,
      x0,
      y0,
      cropSize,
      width,
      height,
    );
  } finally {
    cropBitmap.close();
  }
}

async function rescueMissingHands(
  detector: HandLandmarker,
  bitmap: ImageBitmap,
  pose: NormalizedLandmark[] | undefined,
  hands: [HandPoints, HandPoints],
  inUse: [boolean, boolean],
) {
  if (!pose || !inUse.some(Boolean)) return;
  for (let side = 0; side < 2; side++) {
    if (!inUse[side] || hands[side]?.length === 21) continue;
    const wrist = pose[HAND_WRIST_INDICES[side]];
    if (!wrist) continue;
    for (const scale of SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_ROI_SCALES) {
      const candidates = await detectCropHands(detector, bitmap, wrist, scale);
      if (closed || handLandmarker !== detector) return;
      const recovered = nearestHand(candidates, wrist, hands);
      if (recovered) {
        hands[side] = recovered;
        break;
      }
    }
  }

  const stillMissing = [0, 1].filter(
    (side) => inUse[side] && hands[side]?.length !== 21,
  );
  if (stillMissing.length === 0) return;

  const fullFrame = detector.detect(bitmap).landmarks;
  const matches = fullFrame.flatMap((candidate, candidateIndex) => {
    if (candidate.length !== 21 || handIsAlreadyTracked(candidate, hands)) return [];
    return stillMissing.map((side) => ({
      candidate,
      candidateIndex,
      side,
      distance: Math.hypot(
        candidate[0].x - pose[HAND_WRIST_INDICES[side]].x,
        candidate[0].y - pose[HAND_WRIST_INDICES[side]].y,
      ),
    }));
  });
  matches.sort((a, b) => a.distance - b.distance);
  const usedCandidates = new Set<number>();
  for (const match of matches) {
    if (
      match.distance <
        SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_MAX_DISTANCE &&
      !usedCandidates.has(match.candidateIndex) &&
      hands[match.side]?.length !== 21 &&
      !handIsAlreadyTracked(match.candidate, hands)
    ) {
      hands[match.side] = match.candidate.map((point) => ({ ...point }));
      usedCandidates.add(match.candidateIndex);
    }
  }
}

function applyHandHold(
  pose: NormalizedLandmark[] | undefined,
  hands: [HandPoints, HandPoints],
) {
  for (let side = 0; side < 2; side++) {
    const wrist = pose?.[HAND_WRIST_INDICES[side]];
    const currentHand = hands[side];
    if (
      currentHand?.length === 21 &&
      wrist &&
      Number.isFinite(wrist.x) &&
      Number.isFinite(wrist.y)
    ) {
      const points = currentHand.map((point) => ({ ...point }));
      heldHands[side] = {
        age: 0,
        wristX: wrist.x,
        wristY: wrist.y,
        points,
      };
      continue;
    }

    const previous = heldHands[side];
    if (!previous) continue;
    previous.age += 1;
    if (
      previous.age >
        SIGN_DETECTION_CONFIG.TRACKING.HAND_HOLD_MAX_AGE_FRAMES ||
      !wrist ||
      !Number.isFinite(wrist.x) ||
      !Number.isFinite(wrist.y)
    ) {
      if (
        previous.age >
        SIGN_DETECTION_CONFIG.TRACKING.HAND_HOLD_MAX_AGE_FRAMES
      ) {
        heldHands[side] = null;
      }
      continue;
    }

    const dx = wrist.x - previous.wristX;
    const dy = wrist.y - previous.wristY;
    const translatedPoints = previous.points.map((point) => ({
      ...point,
      x: point.x + dx,
      y: point.y + dy,
    }));
    hands[side] = translatedPoints;
    heldHands[side] = {
      age: previous.age,
      wristX: wrist.x,
      wristY: wrist.y,
      points: translatedPoints,
    };
  }
}

function copyPoint(
  output: Float32Array,
  offset: number,
  point: { x: number; y: number; z: number; visibility: number; presence?: number },
) {
  output[offset] = point.x;
  output[offset + 1] = point.y;
  output[offset + 2] = point.z;
  output[offset + 3] = point.visibility;
  output[offset + 4] = point.presence ?? -1;
}

function packLandmarks(
  result: HolisticLandmarkerResult,
  hands: [HandPoints, HandPoints],
) {
  const landmarks = new Float32Array(LANDMARK_VALUE_COUNT);
  landmarks.fill(Number.NaN);
  let poseCount = 0;
  let leftCount = 0;
  let rightCount = 0;
  let faceCount = 0;
  let offset = 0;

  const pose = result.poseLandmarks[0];
  if (pose && POSE_INDICES.every((index) => pose[index])) {
    for (const index of POSE_INDICES) {
      copyPoint(landmarks, offset, pose[index]);
      offset += VALUES_PER_POINT;
    }
    poseCount = 8;
  }

  if (!poseCount) {
    return {
      landmarks,
      poseCount,
      leftCount,
      rightCount,
      faceCount,
    };
  }

  offset = 8 * VALUES_PER_POINT;
  const leftHand = hands[0];
  if (leftHand?.length === 21) {
    for (const point of leftHand) {
      copyPoint(landmarks, offset, point);
      offset += VALUES_PER_POINT;
    }
    leftCount = 21;
  }

  offset = 8 * VALUES_PER_POINT + 21 * VALUES_PER_POINT;
  const rightHand = hands[1];
  if (rightHand?.length === 21) {
    for (const point of rightHand) {
      copyPoint(landmarks, offset, point);
      offset += VALUES_PER_POINT;
    }
    rightCount = 21;
  }

  offset = 8 * VALUES_PER_POINT + 2 * 21 * VALUES_PER_POINT;
  const face = result.faceLandmarks[0];
  if (face && FACE_INDICES.every((index) => face[index])) {
    for (const index of FACE_INDICES) {
      copyPoint(landmarks, offset, face[index]);
      offset += VALUES_PER_POINT;
    }
    faceCount = 21;
  }

  return { landmarks, poseCount, leftCount, rightCount, faceCount };
}

function build98Features(
  result: HolisticLandmarkerResult,
  hands: [HandPoints, HandPoints],
  width: number,
  height: number,
  duration: number,
): number[] {
  const pose = result.poseLandmarks[0];
  if (!pose) return new Array(98).fill(0);

  const point = (index: number) => {
    const p = pose[index];
    return p ? [p.x * width, p.y * height, p.z * width] : [NaN, NaN, NaN];
  };
  const leftShoulder = point(11);
  const rightShoulder = point(12);
  if (![leftShoulder, rightShoulder].every((p) => p.every(Number.isFinite))) {
    return new Array(98).fill(0);
  }
  const origin = [
    (leftShoulder[0] + rightShoulder[0]) / 2,
    (leftShoulder[1] + rightShoulder[1]) / 2,
  ];
  const shoulderX = leftShoulder[0] - rightShoulder[0];
  const shoulderY = leftShoulder[1] - rightShoulder[1];
  const shoulderWidth = Math.hypot(shoulderX, shoulderY);
  if (shoulderWidth < 1) return new Array(98).fill(0);
  const xAxis = [shoulderX / shoulderWidth, shoulderY / shoulderWidth];
  const yAxis = [xAxis[1], -xAxis[0]];

  const boxPoint = (p: { x: number; y: number; z: number }) => {
    const dx = p.x * width - origin[0];
    const dy = p.y * height - origin[1];
    return [
      (dx * xAxis[0] + dy * xAxis[1]) / shoulderWidth,
      (dx * yAxis[0] + dy * yAxis[1]) / shoulderWidth,
      -(p.z * width) / shoulderWidth,
    ];
  };
  const face = result.faceLandmarks[0];
  const facePoint = (index: number) => face?.[index] ?? null;
  const forehead = facePoint(10);
  const chin = facePoint(152);
  const mouthLeft = facePoint(13);
  const mouthRight = facePoint(14);
  if (!forehead || !chin || !mouthLeft || !mouthRight) {
    return new Array(98).fill(0);
  }
  const foreheadBox = boxPoint(forehead);
  const mouthBox = boxPoint({
    x: (mouthLeft.x + mouthRight.x) / 2,
    y: (mouthLeft.y + mouthRight.y) / 2,
    z: (mouthLeft.z + mouthRight.z) / 2,
  });
  const chinBox = boxPoint(chin);
  const faceBox = [foreheadBox, mouthBox, chinBox];

  const handIndices = [0, 1, 4, 5, 8, 9, 12, 13, 16, 17, 20];
  const handshape = [new Array(33).fill(0), new Array(33).fill(0)];
  const palmDirection = [new Array(6).fill(0), new Array(6).fill(0)];
  const wristPosition = [new Array(2).fill(0), new Array(2).fill(0)];
  const wristFaceDistance = [new Array(3).fill(0), new Array(3).fill(0)];
  const handFlags = [0, 0];
  for (let h = 0; h < 2; h++) {
    const landmarks = hands[h];
    if (!landmarks?.length) continue;
    const selected = handIndices.map((index) => boxPoint(landmarks[index]));
    const relative = selected.map((p) => [
      p[0] - selected[0][0],
      p[1] - selected[0][1],
      p[2] - selected[0][2],
    ]);
    const middleBase = relative[5];
    const palm = Math.hypot(middleBase[0], middleBase[1], middleBase[2]) + 1e-9;
    const phi = Math.atan2(middleBase[0], middleBase[1]);
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const rotated = relative.map((p) => {
      const px = p[0] / palm;
      const py = p[1] / palm;
      const pz = p[2] / palm;
      return [px * c - py * s, px * s + py * c, pz];
    });
    handshape[h] = rotated.flat();
    palmDirection[h].splice(
      0,
      3,
      middleBase[0] / palm,
      middleBase[1] / palm,
      middleBase[2] / palm,
    );
    const indexBase = relative[3];
    const pinkyBase = relative[8];
    let normal = [
      indexBase[1] * pinkyBase[2] - indexBase[2] * pinkyBase[1],
      indexBase[2] * pinkyBase[0] - indexBase[0] * pinkyBase[2],
      indexBase[0] * pinkyBase[1] - indexBase[1] * pinkyBase[0],
    ];
    if (h === 0) normal = normal.map((v) => -v);
    const normalLength = Math.hypot(normal[0], normal[1], normal[2]) + 1e-9;
    palmDirection[h].splice(
      3,
      3,
      normal[0] / normalLength,
      normal[1] / normalLength,
      normal[2] / normalLength,
    );
    wristPosition[h] = [selected[0][0], selected[0][1]];
    for (let k = 0; k < 3; k++) {
      wristFaceDistance[h][k] = Math.hypot(
        selected[0][0] - faceBox[k][0],
        selected[0][1] - faceBox[k][1],
      );
    }
    handFlags[h] = 1;
  }

  const leftElbow = pose[13];
  const rightElbow = pose[14];
  const elbowPoint = (p: typeof leftElbow) => {
    const b = boxPoint(p);
    return [b[0], b[1]];
  };
  const elbows = [...elbowPoint(leftElbow), ...elbowPoint(rightElbow)];
  const headVector = [
    foreheadBox[0] - chinBox[0],
    foreheadBox[1] - chinBox[1],
  ];
  const headLength = Math.hypot(headVector[0], headVector[1]);
  const head = [
    mouthBox[0],
    mouthBox[1],
    headLength > 1e-6 ? Math.atan2(headVector[0], headVector[1]) : 0,
  ];

  const features = [
    ...handshape[0], ...handshape[1],
    ...palmDirection[0], ...palmDirection[1],
    ...wristPosition[0], ...wristPosition[1],
    ...elbows,
    ...wristFaceDistance[0], ...wristFaceDistance[1],
    ...head,
    ...handFlags,
    duration,
  ];
  return features.length === 98 ? features : new Array(98).fill(0);
}

async function processFrame(message: FrameMessage) {
  if (closed) {
    message.bitmap.close();
    return;
  }
  if (!landmarker) {
    message.bitmap.close();
    sendError("MediaPipe worker is not initialized.", false);
    return;
  }
  if (busy) {
    message.bitmap.close();
    sendError("Frame skipped because inference is busy.", false);
    return;
  }

  busy = true;
  let enhancedBitmap: ImageBitmap | null = null;
  try {
    const timestampMs = Math.max(message.captureTime * 1000, lastTimestampMs + 1);
    lastTimestampMs = timestampMs;
    const start = performance.now();
    if (!enhancementDisabled) {
      try {
        enhancedBitmap = await enhanceForDetection(message.bitmap);
      } catch (error) {
        enhancementDisabled = true;
        scope.postMessage({
          type: "warning",
          feature: "image-enhancement",
          message: errorMessage(error),
        });
      }
    }
    const detectionBitmap = enhancedBitmap ?? message.bitmap;
    const result = landmarker.detectForVideo(detectionBitmap, timestampMs);
    const pose = result.poseLandmarks[0];
    const hands: [HandPoints, HandPoints] = [
      result.leftHandLandmarks[0]?.slice(),
      result.rightHandLandmarks[0]?.slice(),
    ];
    const inUse = getHandInUse(
      pose,
      message.bitmap.width,
      message.bitmap.height,
    );
    const detector = handLandmarker;
    if (detector) {
      try {
        await rescueMissingHands(
          detector,
          detectionBitmap,
          pose,
          hands,
          inUse,
        );
      } catch (error) {
        if (handLandmarker === detector) {
          handLandmarker = null;
          detector.close();
        }
        scope.postMessage({
          type: "warning",
          feature: "hand-recovery",
          message: `Hand recovery stopped after an inference error: ${errorMessage(error)}`,
        });
      }
    }
    const rawPacked = packLandmarks(result, hands);
    applyHandHold(pose, hands);
    const inferenceMs = performance.now() - start;
    const packed = packLandmarks(result, hands);
    const features = build98Features(
      result,
      hands,
      message.bitmap.width,
      message.bitmap.height,
      message.maxSpanS,
    );
    const buffer = packed.landmarks.buffer;
    const rawBuffer = rawPacked.landmarks.buffer;
    scope.postMessage(
      {
        type: "frame",
        seq: message.seq,
        captureTime: message.captureTime,
        maxSpanS: message.maxSpanS,
        width: message.bitmap.width,
        height: message.bitmap.height,
        poseCount: packed.poseCount,
        leftCount: packed.leftCount,
        rightCount: packed.rightCount,
        rawLeftCount: rawPacked.leftCount,
        rawRightCount: rawPacked.rightCount,
        faceCount: packed.faceCount,
        inferenceMs,
        landmarks: buffer,
        rawLandmarks: rawBuffer,
        features,
      },
      [buffer, rawBuffer],
    );
  } catch (error) {
    const messageText =
      error instanceof Error ? error.message : "MediaPipe inference failed.";
    sendError(messageText, false);
  } finally {
    enhancedBitmap?.close();
    message.bitmap.close();
    busy = false;
    if (closed) finishClose();
  }
}

scope.onmessage = (event) => {
  if (event.data.type === "init") {
    void initialize();
    return;
  }
  if (event.data.type === "close") {
    closed = true;
    if (!initializing && !busy) finishClose();
    return;
  }
  if (event.data.type === "frame") {
    void processFrame(event.data);
  }
};
