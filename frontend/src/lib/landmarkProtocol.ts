export interface BrowserLandmarkFrame {
  sessionId: string;
  seq: number;
  captureTime: number;
  maxSpanS: number;
  width: number;
  height: number;
  poseCount: number;
  leftCount: number;
  rightCount: number;
  faceCount: number;
  inferenceMs: number;
  landmarks: Float32Array;
}

const MAGIC = [0x57, 0x42, 0x4c, 0x53]; // WBLS
const VERSION = 1;
const FIXED_HEADER_BYTES = 38;
const SESSION_ID_MAX_BYTES = 64;
const VALUES_PER_POINT = 5;
const POSE_VALUE_COUNT = 8 * VALUES_PER_POINT;
const HAND_VALUE_COUNT = 21 * VALUES_PER_POINT;
const FACE_VALUE_COUNT = 21 * VALUES_PER_POINT;
const LANDMARKS_PER_FRAME = POSE_VALUE_COUNT + 2 * HAND_VALUE_COUNT + FACE_VALUE_COUNT;
const encoder = new TextEncoder();

export function encodeBrowserLandmarkFrame(
  frame: BrowserLandmarkFrame,
): ArrayBuffer {
  if (frame.landmarks.length !== LANDMARKS_PER_FRAME) {
    throw new Error("Unexpected browser landmark payload size.");
  }
  const sessionBytes = encoder.encode(frame.sessionId);
  if (!sessionBytes.length || sessionBytes.length > SESSION_ID_MAX_BYTES) {
    throw new Error("Session ID must fit in the landmark protocol header.");
  }

  const chunks: Float32Array[] = [];
  if (frame.poseCount === 8) {
    chunks.push(frame.landmarks.subarray(0, POSE_VALUE_COUNT));
  }
  if (frame.leftCount === 21) {
    chunks.push(
      frame.landmarks.subarray(
        POSE_VALUE_COUNT,
        POSE_VALUE_COUNT + HAND_VALUE_COUNT,
      ),
    );
  }
  if (frame.rightCount === 21) {
    chunks.push(
      frame.landmarks.subarray(
        POSE_VALUE_COUNT + HAND_VALUE_COUNT,
        POSE_VALUE_COUNT + 2 * HAND_VALUE_COUNT,
      ),
    );
  }
  if (frame.faceCount === 21) {
    chunks.push(
      frame.landmarks.subarray(
        POSE_VALUE_COUNT + 2 * HAND_VALUE_COUNT,
        POSE_VALUE_COUNT + 2 * HAND_VALUE_COUNT + FACE_VALUE_COUNT,
      ),
    );
  }

  const valueCount = chunks.reduce((total, chunk) => total + chunk.length, 0);
  const headerSize = FIXED_HEADER_BYTES + sessionBytes.length;
  const packet = new ArrayBuffer(headerSize + valueCount * Float32Array.BYTES_PER_ELEMENT);
  const bytes = new Uint8Array(packet);
  const view = new DataView(packet);
  MAGIC.forEach((value, index) => {
    bytes[index] = value;
  });
  view.setUint8(4, VERSION);
  view.setUint8(5, 0);
  view.setUint16(6, headerSize, true);
  view.setUint32(8, frame.seq >>> 0, true);
  view.setFloat64(12, frame.captureTime, true);
  view.setFloat32(20, frame.maxSpanS, true);
  view.setUint16(24, frame.width, true);
  view.setUint16(26, frame.height, true);
  view.setUint8(28, frame.poseCount);
  view.setUint8(29, frame.leftCount);
  view.setUint8(30, frame.rightCount);
  view.setUint8(31, frame.faceCount);
  view.setUint16(32, sessionBytes.length, true);
  view.setFloat32(34, frame.inferenceMs, true);
  bytes.set(sessionBytes, FIXED_HEADER_BYTES);

  let floatOffset = headerSize;
  for (const chunk of chunks) {
    for (const value of chunk) {
      view.setFloat32(floatOffset, value, true);
      floatOffset += Float32Array.BYTES_PER_ELEMENT;
    }
  }
  return packet;
}
