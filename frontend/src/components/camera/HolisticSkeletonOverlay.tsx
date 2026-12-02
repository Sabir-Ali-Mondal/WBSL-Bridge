"use client";
import React, { useEffect, useRef } from "react";
import { live, V2Skeleton } from "@/lib/liveStore";

const VIS_MIN = 0.5;

const SMOOTH_TAU_MS = 35; // pose/hands smoothing
const MAX_HOLD_MS = 600;
const DROPOUT_GRACE_MS = 150;
const FACE_RESULT_FRESH_MS = 350;

// ── face box tuning ──
const FACE_POS_MIN_CUTOFF = 1.5;
const FACE_POS_BETA = 0.05;
const FACE_SIZE_MIN_CUTOFF = 0.8;
const FACE_SIZE_BETA = 0.01;
const FACE_RENDER_TAU_MS = 35;
const FACE_STROKE_W = 0.8; // thin line
const FACE_CORNER_LEN = 0.16; // bracket arm length as fraction of box width
const FACE_HEIGHT_RATIO = 1.35; // height = width * this
const FACE_SHIFT_UP = 0.12; // moves box up to cover the forehead

const POSE_EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [2, 4],
  [1, 3],
  [3, 5],
];
const HAND_EDGES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

const POSE_DOT_R = 3;
const POSE_LINE_W = 1.2;
const HAND_DOT_R = 1.7;
const HAND_WRIST_DOT_R = 2.2;
const HAND_LINE_W = 1.6;
const COL_POSE_LINE = "rgba(255, 255, 255, 0.20)";
const COL_POSE_OK = "rgba(0, 255, 0, 0.75)";
const COL_POSE_LOW = "rgba(255, 165, 0, 0.75)";
const COL_HAND_LINE = "rgba(74, 222, 128, 0.78)";
const COL_HAND_DOT = "rgba(134, 239, 172, 0.95)";
const FACE_COLORS = {
  detected: COL_HAND_LINE, // same as hand
  lost: "rgba(251, 191, 36, 1)",
  outside: "rgba(248, 113, 113, 1)",
};

type Pt = number[] | null;

function isPointUsable(point: Pt): point is number[] {
  return !!point && Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function lerpPt(a: Pt, b: Pt, k: number): Pt {
  if (!a) return b;
  if (!b) return a;
  return a.map((v, i) => v + ((b[i] ?? v) - v) * k);
}

function lerpSk(a: V2Skeleton, b: V2Skeleton, k: number): V2Skeleton {
  return {
    ...b,
    pose: b.pose.map((p, i) => lerpPt(a.pose[i] ?? null, p, k)),
    hands: b.hands.map((hb, h) => {
      const ha = a.hands[h];
      if (!hb) return null;
      if (!ha) return hb;
      return hb.map((p, i) => lerpPt(ha[i] ?? null, p, k));
    }),
    // face is NOT smoothed here: the box has its own adaptive filter.
    face_full: b.face_full,
  };
}

// ── One Euro filter: strong smoothing when still, almost none when moving ──
function smoothingFactor(dtSec: number, cutoff: number) {
  const r = 2 * Math.PI * cutoff * dtSec;
  return r / (r + 1);
}

class OneEuro {
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev = 0;
  constructor(
    private minCutoff: number,
    private beta: number,
    private dCutoff = 1,
  ) {}
  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
  }
  filter(x: number, tMs: number) {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.tPrev = tMs;
      return x;
    }
    const dt = Math.max((tMs - this.tPrev) / 1000, 1e-3);
    this.tPrev = tMs;
    const dx = (x - this.xPrev) / dt;
    this.dxPrev += smoothingFactor(dt, this.dCutoff) * (dx - this.dxPrev);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dxPrev);
    this.xPrev += smoothingFactor(dt, cutoff) * (x - this.xPrev);
    return this.xPrev;
  }
}

interface Props {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  cameraActive: boolean;
  visible: boolean;
  showRestLine?: boolean;
  mirrored?: boolean;
  fit?: "cover" | "contain";
}

export function HolisticSkeletonOverlay({
  videoRef,
  cameraActive,
  visible,
  showRestLine = true,
  mirrored = true,
  fit = "cover",
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const faceSvgRef = useRef<SVGSVGElement | null>(null);
  const facePathRef = useRef<SVGPathElement | null>(null);
  const smoothRef = useRef<V2Skeleton | null>(null);
  const lastDrawRef = useRef(0);
  const lastPoseAtRef = useRef(0);
  const lastHandAtRef = useRef([0, 0]);
  const lastFaceAtRef = useRef(0);

  // face box filter state
  const fxRef = useRef(new OneEuro(FACE_POS_MIN_CUTOFF, FACE_POS_BETA));
  const fyRef = useRef(new OneEuro(FACE_POS_MIN_CUTOFF, FACE_POS_BETA));
  const fsRef = useRef(new OneEuro(FACE_SIZE_MIN_CUTOFF, FACE_SIZE_BETA));
  const faceTargetRef = useRef<{ cx: number; cy: number; sz: number } | null>(
    null,
  );
  const faceShownRef = useRef<{ cx: number; cy: number; sz: number } | null>(
    null,
  );
  const lastSampleAtRef = useRef(-1);

  useEffect(() => {
    const resetFace = () => {
      fxRef.current.reset();
      fyRef.current.reset();
      fsRef.current.reset();
      faceTargetRef.current = null;
      faceShownRef.current = null;
      lastSampleAtRef.current = -1;
      faceSvgRef.current?.setAttribute("visibility", "hidden");
    };

    if (!cameraActive || !visible) {
      const c = canvasRef.current;
      c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
      resetFace();
      smoothRef.current = null;
      lastPoseAtRef.current = 0;
      lastHandAtRef.current = [0, 0];
      lastFaceAtRef.current = 0;
      lastDrawRef.current = 0;
      return;
    }
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const cvs = canvasRef.current;
      const video = videoRef.current;
      if (!cvs || !video || !video.videoWidth) {
        faceSvgRef.current?.setAttribute("visibility", "hidden");
        return;
      }
      const ctx = cvs.getContext("2d");
      if (!ctx) return;

      const w = video.videoWidth,
        h = video.videoHeight;
      if (cvs.width !== w || cvs.height !== h) {
        cvs.width = w;
        cvs.height = h;
      }
      ctx.clearRect(0, 0, w, h);

      const now = performance.now();
      const incoming = live.skeleton;
      if (!incoming || now - live.skeletonAt > MAX_HOLD_MS) {
        resetFace();
        smoothRef.current = null;
        lastPoseAtRef.current = 0;
        lastHandAtRef.current = [0, 0];
        lastFaceAtRef.current = 0;
        return;
      }

      const previous = smoothRef.current;
      const hasPose =
        incoming.pose.length >= 8 &&
        incoming.pose.slice(0, 8).every((point) => isPointUsable(point));
      if (hasPose) lastPoseAtRef.current = now;
      const pose =
        hasPose ||
        !previous ||
        now - lastPoseAtRef.current > DROPOUT_GRACE_MS
          ? incoming.pose
          : previous.pose;

      const hands = incoming.hands.slice(0, 2).map((hand, index) => {
        const hasHand =
          !!hand && hand.length === 21 && hand.every(isPointUsable);
        if (hasHand) lastHandAtRef.current[index] = now;
        return hasHand ||
          !previous?.hands[index] ||
          now - lastHandAtRef.current[index] > DROPOUT_GRACE_MS
          ? hand
          : previous.hands[index];
      });

      const faceFull = incoming.face_full ?? [];
      const hasFace =
        now - live.skeletonAt <= FACE_RESULT_FRESH_MS &&
        faceFull.length === 21 &&
        faceFull.every(isPointUsable);
      if (hasFace) lastFaceAtRef.current = now;
      const temporarilyLost =
        !hasFace &&
        previous?.face_full?.length === 21 &&
        lastFaceAtRef.current > 0 &&
        now - lastFaceAtRef.current <= DROPOUT_GRACE_MS;
      const stableFace = hasFace
        ? faceFull
        : temporarilyLost
          ? previous.face_full
          : [];
      const faceOutside =
        hasFace &&
        faceFull.some(
          (point) =>
            point[0] < 0 || point[0] > 1 || point[1] < 0 || point[1] > 1,
        );
      const faceBoxState = faceOutside
        ? "outside"
        : hasFace
          ? "detected"
          : temporarilyLost
            ? "lost"
            : null;
      const sk: V2Skeleton = { ...incoming, pose, hands, face_full: stableFace };

      const dt = lastDrawRef.current ? now - lastDrawRef.current : 16;
      lastDrawRef.current = now;
      const alpha = 1 - Math.exp(-dt / SMOOTH_TAU_MS);
      smoothRef.current = previous ? lerpSk(previous, sk, alpha) : sk;
      const s = smoothRef.current;

      const X = (nx: number) => (mirrored ? 1 - nx : nx) * w;
      const Y = (ny: number) => ny * h;
      const u = w / 480;
      const dot = (p: Pt, r: number, fill: string) => {
        if (!p) return;
        ctx.beginPath();
        ctx.arc(X(p[0]), Y(p[1]), r * u, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
      };
      const line = (a: Pt, b: Pt, color: string, lw: number) => {
        if (!a || !b) return;
        ctx.beginPath();
        ctx.moveTo(X(a[0]), Y(a[1]));
        ctx.lineTo(X(b[0]), Y(b[1]));
        ctx.strokeStyle = color;
        ctx.lineWidth = lw * u;
        ctx.lineCap = "round";
        ctx.stroke();
      };

      // ── face: thin sharp corner brackets ──
      const svg = faceSvgRef.current;
      const path = facePathRef.current;
      if (faceBoxState && svg && path) {
        // Feed the filter only when a NEW inference result arrives.
        if (hasFace && live.skeletonAt !== lastSampleAtRef.current) {
          lastSampleAtRef.current = live.skeletonAt;
          const pts = faceFull;
          const xs = pts.map((p) => X(p[0]) / u);
          const ys = pts.map((p) => Y(p[1]) / u);
          const minX = Math.min(...xs),
            maxX = Math.max(...xs);
          const minY = Math.min(...ys),
            maxY = Math.max(...ys);
          const t = live.skeletonAt;
          faceTargetRef.current = {
            cx: fxRef.current.filter((minX + maxX) / 2, t),
            cy: fyRef.current.filter((minY + maxY) / 2, t),
            sz: fsRef.current.filter(
              Math.max(maxX - minX, maxY - minY) * 1.08,
              t,
            ),
          };
        }

        const target = faceTargetRef.current;
        if (target) {
          const shown = faceShownRef.current;
          const k = 1 - Math.exp(-dt / FACE_RENDER_TAU_MS);
          const cur = shown
            ? {
                cx: shown.cx + (target.cx - shown.cx) * k,
                cy: shown.cy + (target.cy - shown.cy) * k,
                sz: shown.sz + (target.sz - shown.sz) * k,
              }
            : target;
          faceShownRef.current = cur;

          const width = cur.sz * u;
          const height = width * FACE_HEIGHT_RATIO;
          const cx = cur.cx * u;
          const cy = cur.cy * u - width * FACE_SHIFT_UP;

          if (width > 0) {
            const l = cx - width / 2;
            const r = cx + width / 2;
            const t = cy - height / 2;
            const b = cy + height / 2;
            const c = width * FACE_CORNER_LEN;
            const d = [
              `M ${l} ${t + c} V ${t} H ${l + c}`,
              `M ${r - c} ${t} H ${r} V ${t + c}`,
              `M ${l} ${b - c} V ${b} H ${l + c}`,
              `M ${r - c} ${b} H ${r} V ${b - c}`,
            ].join(" ");
            svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
            svg.setAttribute("visibility", "visible");
            path.setAttribute("d", d);
            path.setAttribute("stroke", FACE_COLORS[faceBoxState]);
            path.setAttribute("stroke-width", String(FACE_STROKE_W * u));
          }
        }
      } else {
        fxRef.current.reset();
        fyRef.current.reset();
        fsRef.current.reset();
        faceTargetRef.current = null;
        faceShownRef.current = null;
        lastSampleAtRef.current = -1;
        svg?.setAttribute("visibility", "hidden");
      }

      // ── pose ──
      const posePt = (idx: number): Pt => {
        if (idx === 4 && s.hands[0]?.[0]) return s.hands[0][0];
        if (idx === 5 && s.hands[1]?.[0]) return s.hands[1][0];
        return s.pose[idx] ?? null;
      };
      for (const [i, j] of POSE_EDGES) {
        line(posePt(i), posePt(j), COL_POSE_LINE, POSE_LINE_W);
      }
      s.pose.forEach((p, idx) => {
        if (!p) return;
        if ((idx === 4 && s.hands[0]?.[0]) || (idx === 5 && s.hands[1]?.[0])) {
          return;
        }
        dot(p, POSE_DOT_R, (p[3] ?? 0) >= VIS_MIN ? COL_POSE_OK : COL_POSE_LOW);
      });

      // ── hands ──
      s.hands.forEach((hand) => {
        if (!hand) return;
        for (const [i, j] of HAND_EDGES)
          line(hand[i], hand[j], COL_HAND_LINE, HAND_LINE_W);
        hand.forEach((p, k) =>
          dot(p, k === 0 ? HAND_WRIST_DOT_R : HAND_DOT_R, COL_HAND_DOT),
        );
      });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cameraActive, visible, showRestLine, mirrored, videoRef]);

  if (!cameraActive || !visible) return null;
  return (
    <>
      <canvas
        ref={canvasRef}
        className={`pointer-events-none absolute inset-0 z-10 h-full w-full ${
          fit === "contain" ? "object-contain" : "object-cover"
        }`}
        aria-hidden="true"
      />
      <svg
        ref={faceSvgRef}
        className={`pointer-events-none absolute inset-0 z-[11] h-full w-full ${
          fit === "contain" ? "object-contain" : "object-cover"
        }`}
        viewBox="0 0 1 1"
        preserveAspectRatio={
          fit === "contain" ? "xMidYMid meet" : "xMidYMid slice"
        }
        shapeRendering="crispEdges"
        style={{ overflow: "visible" }}
        visibility="hidden"
        aria-hidden="true"
      >
        <path
          ref={facePathRef}
          fill="none"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
      </svg>
    </>
  );
}