import assert from "node:assert/strict";
import test from "node:test";
import { SIGN_DETECTION_CONFIG } from "../src/lib/sign_detection_config.ts";
import {
  evaluateSignBoundary,
  getSignEndDeadline,
  hasMeaningfulSignMovement,
  isSignLongEnoughForRecognition,
  isRecognitionSessionCurrent,
} from "../src/lib/signDetectionRules.ts";

function makePose({
  leftWristY = 0.65,
  rightWristY = 0.65,
  leftWristVisibility = 1,
  rightWristVisibility = 1,
  leftHipVisibility = 1,
  rightHipVisibility = 1,
} = {}) {
  const landmarks = new Float32Array(8 * 5);
  const setPoint = (index, x, y, visibility) => {
    const offset = index * 5;
    landmarks[offset] = x;
    landmarks[offset + 1] = y;
    landmarks[offset + 3] = visibility;
  };
  setPoint(0, 0.4, 0.4, 1);
  setPoint(1, 0.6, 0.4, 1);
  setPoint(4, 0.4, leftWristY, leftWristVisibility);
  setPoint(5, 0.6, rightWristY, rightWristVisibility);
  setPoint(6, 0.4, 0.65, leftHipVisibility);
  setPoint(7, 0.6, 0.65, rightHipVisibility);
  return landmarks;
}

function evaluatePose(options) {
  return evaluateSignBoundary(
    makePose(options),
    8,
    1000,
    1000,
    SIGN_DETECTION_CONFIG,
  );
}

test("either visible raised wrist starts a sign", () => {
  assert.equal(evaluatePose({ leftWristY: 0.3 }).raised, true);
  assert.equal(evaluatePose({ rightWristY: 0.3 }).raised, true);
  const leftOnly = evaluatePose({
    leftWristY: 0.3,
    rightWristVisibility: 0.1,
  });
  assert.equal(leftOnly.validStartPose, true);
  assert.equal(leftOnly.raised, true);
});

test("wrists must cross the waist line to start and drop below it to end", () => {
  const wristsAtWaist = evaluatePose({
    leftWristY: 0.58,
    rightWristY: 0.58,
  });
  assert.equal(wristsAtWaist.raised, false);
  assert.equal(wristsAtWaist.bothDown, false);

  const wristsLowered = evaluatePose({
    leftWristY: 0.61,
    rightWristY: 0.61,
  });
  assert.equal(wristsLowered.raised, false);
  assert.equal(wristsLowered.bothDown, true);
});

test("the fallback waist line rejects visible wrists that are not raised", () => {
  const handsAtRest = evaluatePose({
    leftWristY: 0.6,
    rightWristY: 0.6,
    leftHipVisibility: 0.1,
    rightHipVisibility: 0.1,
  });
  assert.equal(handsAtRest.raised, false);

  const handRaised = evaluatePose({
    leftWristY: 0.53,
    rightWristY: 0.6,
    leftHipVisibility: 0.1,
    rightHipVisibility: 0.1,
  });
  assert.equal(handRaised.raised, true);
});

test("one lowered hand does not end a sign while the other is raised", () => {
  const state = evaluatePose({ leftWristY: 0.7, rightWristY: 0.3 });
  assert.equal(state.raised, true);
  assert.equal(state.bothDown, false);
});

test("inactivity refreshes only when configured hand, palm, or wrist movement is meaningful", () => {
  const anchor = new Array(98).fill(0);
  anchor[95] = 1;
  const belowThreshold = [...anchor];
  belowThreshold.fill(
    SIGN_DETECTION_CONFIG.END.HAND_SHAPE_MOVEMENT_RMS_THRESHOLD - 0.001,
    0,
    33,
  );
  assert.equal(
    hasMeaningfulSignMovement(
      anchor,
      belowThreshold,
      SIGN_DETECTION_CONFIG,
    ),
    false,
  );

  const movedShape = [...anchor];
  movedShape.fill(
    SIGN_DETECTION_CONFIG.END.HAND_SHAPE_MOVEMENT_RMS_THRESHOLD,
    0,
    33,
  );
  assert.equal(
    hasMeaningfulSignMovement(anchor, movedShape, SIGN_DETECTION_CONFIG),
    true,
  );

  const movedPalm = [...anchor];
  movedPalm.fill(
    SIGN_DETECTION_CONFIG.END.PALM_MOVEMENT_RMS_THRESHOLD,
    66,
    72,
  );
  assert.equal(
    hasMeaningfulSignMovement(anchor, movedPalm, SIGN_DETECTION_CONFIG),
    true,
  );

  const movedWrist = [...anchor];
  movedWrist.fill(
    SIGN_DETECTION_CONFIG.END.WRIST_MOVEMENT_RMS_THRESHOLD,
    78,
    80,
  );
  assert.equal(
    hasMeaningfulSignMovement(anchor, movedWrist, SIGN_DETECTION_CONFIG),
    true,
  );
});

test("both clearly lowered wrists end immediately at the lower confidence floor", () => {
  const state = evaluatePose({
    leftWristY: 0.7,
    rightWristY: 0.7,
    leftWristVisibility: 0.3,
    rightWristVisibility: 0.3,
  });
  assert.equal(state.validLoweredPose, true);
  assert.equal(state.bothDown, true);
});

test("missing or non-finite wrists are never interpreted as both hands down", () => {
  const missing = evaluatePose({
    leftWristY: 0.7,
    rightWristY: 0.7,
    rightWristVisibility: 0.1,
  });
  assert.equal(missing.bothDown, false);

  const malformedLandmarks = makePose({ leftWristY: 0.7, rightWristY: 0.7 });
  malformedLandmarks[26] = Number.NaN;
  assert.equal(
    evaluateSignBoundary(
      malformedLandmarks,
      8,
      1000,
      1000,
      SIGN_DETECTION_CONFIG,
    ).bothDown,
    false,
  );
});

test("inactivity ends at its fallback deadline, but valid motion cannot exceed the hard cap", () => {
  assert.deepEqual(
    getSignEndDeadline(4500, 1000, 2500, 2000, null, SIGN_DETECTION_CONFIG),
    { endedAt: 4500, reason: "inactivity" },
  );
  assert.deepEqual(
    getSignEndDeadline(7000, 1000, 6999, 6000, null, SIGN_DETECTION_CONFIG),
    { endedAt: 7000, reason: "maximum" },
  );
});

test("tracking grace delays only the inactivity fallback, never the hard cap", () => {
  assert.equal(
    getSignEndDeadline(3100, 1000, 1000, 2000, 2900, SIGN_DETECTION_CONFIG),
    null,
  );
  assert.deepEqual(
    getSignEndDeadline(3150, 1000, 1000, 2000, 2900, SIGN_DETECTION_CONFIG),
    { endedAt: 3150, reason: "inactivity" },
  );
  assert.deepEqual(
    getSignEndDeadline(7000, 1000, 1000, 6000, 6999, SIGN_DETECTION_CONFIG),
    { endedAt: 7000, reason: "maximum" },
  );
});

test("recognition callbacks cannot submit or publish against an inactive or replaced session", () => {
  assert.equal(isRecognitionSessionCurrent(true, "session-a", "session-a", 3, 3), true);
  assert.equal(isRecognitionSessionCurrent(false, "session-a", "session-a", 3, 3), false);
  assert.equal(isRecognitionSessionCurrent(true, "session-b", "session-a", 3, 3), false);
  assert.equal(isRecognitionSessionCurrent(true, "session-a", "session-a", 4, 3), false);
});

test("clips shorter than 1 second are rejected before recognition", () => {
  assert.equal(
    isSignLongEnoughForRecognition(999, SIGN_DETECTION_CONFIG),
    false,
  );
  assert.equal(
    isSignLongEnoughForRecognition(1000, SIGN_DETECTION_CONFIG),
    true,
  );
  assert.equal(
    isSignLongEnoughForRecognition(Number.NaN, SIGN_DETECTION_CONFIG),
    false,
  );
});
