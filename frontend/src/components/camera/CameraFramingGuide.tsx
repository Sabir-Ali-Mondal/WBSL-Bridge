"use client";
import React, { useEffect, useRef, useState } from "react";
import { live } from "@/lib/liveStore";
import { SIGN_DETECTION_CONFIG } from "@/lib/sign_detection_config";
import { Camera, CameraOff, Timer } from "lucide-react";

type Status =
  | "pose_incomplete"
  | "no_face"
  | "face_lost"
  | "face_outside"
  | "hands_missing"
  | "good";

type SignPhase = "ready" | "active" | "ended" | "awaiting_release";

const MESSAGE: Record<Status, string> = {
  pose_incomplete: "Center your upper body",
  no_face: "Face not detected",
  face_lost: "Face tracking lost",
  face_outside: "Move face into frame",
  hands_missing: "Keep both hands in frame",
  good: "Framing ready",
};

const REQUIRED_POSE_POINTS = [0, 1, 2, 3, 4, 5];
const REQUIRED_HAND_POINTS = [0, 1, 4, 5, 8, 9, 12, 13, 16, 17, 20];
const FACE_RESULT_FRESH_MS = 350;

function isPointVisible(point: number[] | null | undefined): boolean {
  return !!point && Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

export function CameraFramingGuide({
  cameraActive,
  inactivityFallbackS,
  processing = false,
  startDisabled = false,
  onCameraToggle,
}: {
  cameraActive: boolean;
  inactivityFallbackS: number;
  processing?: boolean;
  startDisabled?: boolean;
  onCameraToggle: () => void;
}) {
  const [status, setStatus] = useState<Status>("pose_incomplete");
  const [signPhase, setSignPhase] = useState<SignPhase>("ready");
  const [elapsedS, setElapsedS] = useState(0);
  const [inactivityS, setInactivityS] = useState(0);
  const wasSigningRef = useRef(false);
  const lastFaceDetectedAtRef = useRef(0);
  const endedUntilRef = useRef(0);

  useEffect(() => {
    if (!cameraActive) {
      wasSigningRef.current = false;
      lastFaceDetectedAtRef.current = 0;
      endedUntilRef.current = 0;
      return;
    }

    const id = setInterval(() => {
      const now = performance.now();
      const signing = live.state === "SIGN";
      if (signing) {
        wasSigningRef.current = true;
        setSignPhase("active");
        setElapsedS(live.recS);
        setInactivityS(live.inactivityS);
      } else {
        if (wasSigningRef.current) {
          wasSigningRef.current = false;
          endedUntilRef.current = now + 1400;
        }
        setElapsedS(0);
        setInactivityS(0);
        if (live.awaitingRelease) setSignPhase("awaiting_release");
        else if (now < endedUntilRef.current) setSignPhase("ended");
        else setSignPhase("ready");
      }

      const sk = live.skeleton;
      const fresh = !!sk && performance.now() - live.skeletonAt < 500;
      let next: Status;
      const poseVisible =
        fresh &&
        !!sk &&
        REQUIRED_POSE_POINTS.every((index) => {
          const point = sk.pose[index];
          return (
            isPointVisible(point) &&
            (point?.[3] ?? 0) >=
              SIGN_DETECTION_CONFIG.TRACKING.POSE_VISIBILITY_THRESHOLD
          );
        });
      const faceVisible =
        fresh &&
        !!sk &&
        now - live.skeletonAt <= FACE_RESULT_FRESH_MS &&
        live.faceOk &&
        (sk.face_full ?? sk.face).length === 21 &&
        (sk.face_full ?? sk.face).every(isPointVisible);
      const facePoints = sk ? (sk.face_full ?? sk.face) : [];
      const faceOutside =
        faceVisible &&
        facePoints.some(
          (point) =>
            (point?.[0] ?? 0) < 0 ||
            (point?.[0] ?? 0) > 1 ||
            (point?.[1] ?? 0) < 0 ||
            (point?.[1] ?? 0) > 1,
        );
      if (faceVisible && !faceOutside) lastFaceDetectedAtRef.current = now;
      const faceTemporarilyLost =
        !faceVisible &&
        lastFaceDetectedAtRef.current > 0 &&
        now - lastFaceDetectedAtRef.current < 450;
      const handsVisible =
        fresh &&
        !!sk &&
        sk.hands.length >= 2 &&
        [0, 1].every((handIndex) => {
          const hand = sk.hands[handIndex];
          return (
            !!hand &&
            REQUIRED_HAND_POINTS.every((pointIndex) =>
              isPointVisible(hand[pointIndex])
            )
          );
        });

      if (faceOutside) next = "face_outside";
      else if (!poseVisible) next = "pose_incomplete";
      else if (!faceVisible) next = faceTemporarilyLost ? "face_lost" : "no_face";
      else if (!handsVisible) next = "hands_missing";
      else next = "good";

      setStatus(next);
    }, 100);

    return () => clearInterval(id);
  }, [cameraActive]);

  const maximumDurationS =
    SIGN_DETECTION_CONFIG.RECORDING.MAX_DURATION_MS / 1000;
  const timerProgress = Math.min(
    1,
    Math.max(
      inactivityS / Math.max(inactivityFallbackS, 0.1),
      elapsedS / maximumDurationS,
    ),
  );
  const remainingS = Math.min(
    Math.max(0, inactivityFallbackS - inactivityS),
    Math.max(0, maximumDurationS - elapsedS),
  );
  const signMessage =
    signPhase === "active"
      ? `Recording · ${elapsedS.toFixed(1)}s`
      : processing
        ? "Processing…"
        : signPhase === "awaiting_release"
          ? "Lower both hands"
          : signPhase === "ended"
            ? "Ready for next sign"
            : "Waiting for sign";

  const active = cameraActive && signPhase === "active";

  /* ========================================================
     STATE 1: CAMERA IS OFF
     ======================================================== */
  if (!cameraActive) {
    return (
      <div className="pointer-events-none absolute bottom-4 left-1/2 z-40 w-[min(90%,22rem)] -translate-x-1/2">
        <div className="pointer-events-auto flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#12161f] p-3.5 shadow-2xl ring-1 ring-black/20 backdrop-blur-xl">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">Turn camera on</p>
          </div>
          <button
            type="button"
            onClick={onCameraToggle}
            disabled={startDisabled}
            aria-label="Turn camera on"
            title={startDisabled ? "Backend offline" : "Turn camera on"}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-accent-primary px-3 text-xs font-semibold text-[#07120d] shadow-sm transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Camera size={14} />
            Start Camera
          </button>
        </div>
      </div>
    );
  }

  /* ========================================================
     STATE 2: CAMERA IS ON (Exact same container and design)
     ======================================================== */
  return (
    <div
      className="pointer-events-none absolute bottom-4 left-1/2 z-40 w-[min(90%,22rem)] -translate-x-1/2"
      aria-live="polite"
    >
      <div className="pointer-events-auto relative overflow-hidden rounded-2xl border border-white/10 bg-[#12161f] p-3.5 shadow-2xl ring-1 ring-black/20 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-4">
          {/* Status Text Info */}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">
              {signMessage}
            </p>
            <p className="text-xs text-gray-400 truncate">
              {MESSAGE[status]}
            </p>
          </div>

          {/* Action Button & Timer */}
          <div className="flex shrink-0 items-center gap-2">
            {active && (
              <span
                title={`Inactivity fallback: ${remainingS.toFixed(1)}s`}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs tabular-nums text-white/70"
              >
                <Timer size={12} />
                {remainingS.toFixed(1)}s
              </span>
            )}
            <button
              type="button"
              onClick={onCameraToggle}
              aria-label="Stop camera"
              title="Stop camera"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 text-xs font-semibold text-red-400 shadow-sm transition hover:bg-red-500/20 active:scale-[0.98]"
            >
              <CameraOff size={14} />
              Stop Camera
            </button>
          </div>
        </div>

        {/* Subtle timer line during active recording */}
        {active && (
          <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/5">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-[width] duration-100"
              style={{ width: `${timerProgress * 100}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}