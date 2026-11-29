"use client";
import React, { useEffect, useRef } from "react";
import { live, V2Skeleton } from "@/lib/liveStore";

// v2 constants (extract.py / dl_nondl_recognize_v2.py)
const RAISE_START_MARGIN = 0.1;
const RAISE_STOP_MARGIN = 0.05;
const REST_SHOULDER_FACTOR = 1.3;
const VIS_MIN = 0.5;

const SMOOTH_TAU_MS = 45;
const MAX_HOLD_MS = 160;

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

// Soft, fine overlay styling: small dots, thin low-alpha strokes
const POSE_DOT_R = 3;
const POSE_LINE_W = 1.2;
const HAND_DOT_R = 1.6;
const HAND_WRIST_DOT_R = 2.2;
const HAND_LINE_W = 1.0;
const FACE_DOT_R = 1.2;
const COL_POSE_LINE = "rgba(255, 255, 255, 0.20)";
const COL_POSE_OK = "rgba(0, 255, 0, 0.75)";
const COL_POSE_LOW = "rgba(255, 165, 0, 0.75)";
const COL_HAND_LINE = "rgba(134, 239, 172, 0.35)";
const COL_HAND_DOT = "rgba(134, 239, 172, 0.80)";
const COL_FACE = "rgba(96, 165, 250, 0.55)";

type Pt = number[] | null;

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
    face_full: b.face_full ?? a.face_full,
  };
}

/** Exact rest-line geometry from raise_levels() in the research script. */
function restGeometry(sk: V2Skeleton, w: number, h: number) {
  const L = sk.pose[0],
    R = sk.pose[1];
  if (!L || !R) return null;
  const slx = L[0] * w,
    sly = L[1] * h,
    srx = R[0] * w,
    sry = R[1] * h;
  const sw = Math.hypot(slx - srx, sly - sry);
  if (!(sw > 1e-6)) return null;
  const lh = sk.pose[6],
    rh = sk.pose[7];
  let restY: number;
  if (lh && rh && (lh[2] ?? 0) >= VIS_MIN && (rh[2] ?? 0) >= VIS_MIN) {
    restY = ((lh[1] + rh[1]) / 2) * h;
  } else {
    restY = (sly + sry) / 2 + REST_SHOULDER_FACTOR * sw;
  }
  return {
    restY,
    startY: restY - RAISE_START_MARGIN * sw,
    stopY: restY - RAISE_STOP_MARGIN * sw,
    sw,
  };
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
  const smoothRef = useRef<V2Skeleton | null>(null);
  const lastDrawRef = useRef(0);

  useEffect(() => {
    if (!cameraActive || !visible) {
      const c = canvasRef.current;
      c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
      smoothRef.current = null;
      return;
    }
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const cvs = canvasRef.current;
      const video = videoRef.current;
      if (!cvs || !video || !video.videoWidth) return;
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
      const sk = live.skeleton;
      if (!sk || now - live.skeletonAt > MAX_HOLD_MS) {
        smoothRef.current = null;
        return;
      }

      const dt = lastDrawRef.current ? now - lastDrawRef.current : 16;
      lastDrawRef.current = now;
      const alpha = 1 - Math.exp(-dt / SMOOTH_TAU_MS);
      smoothRef.current = smoothRef.current
        ? lerpSk(smoothRef.current, sk, alpha)
        : sk;
      const s = smoothRef.current;

      // Video element may be CSS-mirrored; mirror coordinates to match.
      const X = (nx: number) => (mirrored ? 1 - nx : nx) * w;
      const Y = (ny: number) => ny * h;
      const u = w / 480; // keep apparent sizes constant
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

      // ── rest line + hysteresis margins (v2 framing contract) ──
      if (showRestLine) {
        const g = restGeometry(s, w, h);
        if (g) {
          ctx.save();
          ctx.setLineDash([6 * u, 6 * u]);
          ctx.strokeStyle = live.raised
            ? "rgba(0,255,0,0.85)"
            : "rgba(0,255,0,0.45)";
          ctx.lineWidth = 1.2 * u;
          ctx.beginPath();
          ctx.moveTo(0, g.restY);
          ctx.lineTo(w, g.restY);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = "rgba(255,255,255,0.30)";
          ctx.lineWidth = 1.0 * u;
          ctx.beginPath();
          ctx.moveTo(0, g.startY);
          ctx.lineTo(w, g.startY);
          ctx.stroke();
          ctx.font = `${11 * u}px ui-monospace, monospace`;
          ctx.fillStyle = live.raised ? "#00ff00" : "rgba(255,255,255,0.65)";
          ctx.fillText(
            live.raised ? "RAISED" : "RAISE ABOVE",
            8 * u,
            g.startY - 6 * u
          );
          ctx.restore();
        }
      }

      // ── face: fine, low-alpha blue points ──
      for (const p of s.face_full ?? []) dot(p, FACE_DOT_R, COL_FACE);

      // ── pose: thin lines, small dots (anchor wrists to hand[0] when hand is present) ──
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
          return; // wrist is drawn once as the hand's wrist anchor
        }
        dot(p, POSE_DOT_R, (p[2] ?? 0) >= VIS_MIN ? COL_POSE_OK : COL_POSE_LOW);
      });

      // ── hands: soft pastel wire, tiny dots, slightly larger wrist anchor ──
      s.hands.forEach((hand) => {
        if (!hand) return;
        for (const [i, j] of HAND_EDGES)
          line(hand[i], hand[j], COL_HAND_LINE, HAND_LINE_W);
        hand.forEach((p, k) =>
          dot(p, k === 0 ? HAND_WRIST_DOT_R : HAND_DOT_R, COL_HAND_DOT)
        );
      });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cameraActive, visible, showRestLine, mirrored, videoRef]);

  if (!cameraActive || !visible) return null;
  return (
    <canvas
      ref={canvasRef}
      className={`pointer-events-none absolute inset-0 z-10 h-full w-full ${
        fit === "contain" ? "object-contain" : "object-cover"
      }`}
      aria-hidden="true"
    />
  );
}
