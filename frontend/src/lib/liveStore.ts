export interface V2Skeleton {
  pose: (number[] | null)[];
  hands: ((number[] | null)[] | null)[];
  face: (number[] | null)[];
  face_full?: (number[] | null)[];
  face_ok?: boolean;
  hands_present?: boolean[];
  held?: boolean[];
  W?: number;
  H?: number;
}

export interface V2Debug {
  rule: string;
  part_on: boolean;
  win: number;
  candidates: string[];
  ranking: number[];
  dl_order: number[];
  dtw_order: number[];
  fused: number[];
  p: number[];
  r: (number | null)[];
  part_names: string[];
  part_r: (number | null)[];
  p1: number;
  dl_margin: number;
  d_margin: number;
  gap: number;
  deep: boolean;
  mask_fallback: boolean;
}

export interface V2Result {
  label: string;
  confidence: number;
  flag?: string;
  low?: boolean;
  note?: string;
  tta_stability?: number;
  r_best?: number | null;
  dtw_active?: boolean;
  infer_ms?: number;
  debug?: V2Debug | null;
}

export interface LiveState {
  skeleton: V2Skeleton | null;
  skeletonAt: number;
  state: string;
  mode: string;
  raised: boolean;
  awaitingRelease: boolean;
  faceOk: boolean;
  handsVisible: number;
  handsRaised: number;
  recS: number;
  recN: number;
  inactivityS: number;
  processFps: number;
  captureFps: number;
  droppedFrames: number;
  inferMs: number;
  result: V2Result | null;
  resultAt: number;
}

export const live: LiveState = {
  skeleton: null,
  skeletonAt: 0,
  state: "IDLE",
  mode: "auto",
  raised: false,
  awaitingRelease: false,
  faceOk: false,
  handsVisible: 0,
  handsRaised: 0,
  recS: 0,
  recN: 0,
  inactivityS: 0,
  processFps: 0,
  captureFps: 0,
  droppedFrames: 0,
  inferMs: 0,
  result: null,
  resultAt: 0,
};

export function setLive(patch: Partial<LiveState>) {
  Object.assign(live, patch);
}

type Listener = () => void;
const listeners = new Set<Listener>();

/** Called only when a finished recognition arrives (low frequency). */
export function emitResult() {
  listeners.forEach((l) => l());
}

export function subscribeResult(l: Listener) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function resetLive() {
  setLive({
    skeleton: null,
    skeletonAt: 0,
    state: "IDLE",
    raised: false,
    awaitingRelease: false,
    faceOk: false,
    handsVisible: 0,
    handsRaised: 0,
    recS: 0,
    recN: 0,
    inactivityS: 0,
    processFps: 0,
    droppedFrames: 0,
    inferMs: 0,
    result: null,
    resultAt: 0,
  });
  emitResult();
}
