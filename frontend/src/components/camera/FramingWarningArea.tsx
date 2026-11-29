"use client";
import React, { useEffect, useRef, useState } from "react";
import { CheckCircle2, AlertCircle, Info } from "lucide-react";
import { live } from "@/lib/liveStore";

type Kind = "good" | "info" | "warning";

export function FramingWarningArea({ cameraActive }: { cameraActive: boolean }) {
  const [msg, setMsg] = useState("Framing looks good.");
  const [kind, setKind] = useState<Kind>("good");
  const missRef = useRef(0);
  const lastChangeRef = useRef(0);

  useEffect(() => {
    if (!cameraActive) return;
    const id = setInterval(() => {
      const fresh = live.skeleton && performance.now() - live.skeletonAt < 600;
      let next = "Framing looks good.";
      let nextKind: Kind = "good";

      if (!fresh) {
        missRef.current += 1;
        if (missRef.current >= 3) {
          next = "Tracking lost — hold still.";
          nextKind = "warning";
        } else return;
      } else if (!live.faceOk) {
        missRef.current += 1;
        if (missRef.current >= 3) {
          next = "Face may be outside the frame.";
          nextKind = "warning";
        } else return;
      } else {
        missRef.current = 0;
        if (live.handsVisible === 1) {
          next = "One hand not detected — keep both hands in view.";
          nextKind = "info";
        } else if (live.handsVisible === 0) {
          next = "No hands detected — keep your upper body in view.";
          nextKind = "info";
        } else if (!live.raised) {
          next = "Raise hands above the green line to sign.";
          nextKind = "info";
        }
      }

      const now = Date.now();
      if (
        next !== msg &&
        (now - lastChangeRef.current > 2000 || nextKind === "good")
      ) {
        setMsg(next);
        setKind(nextKind);
        lastChangeRef.current = now;
      }
    }, 250);
    return () => clearInterval(id);
  }, [cameraActive, msg]);

  if (!cameraActive) return null;
  const cls =
    kind === "good"
      ? "bg-accent-primary/10 text-accent-primary"
      : kind === "warning"
      ? "bg-status-error/10 text-status-error"
      : "bg-black/20 text-text-secondary";

  return (
    <div
      className={`flex items-center gap-2.5 rounded-xl px-3.5 py-2.5 text-xs font-medium transition-colors duration-300 ${cls}`}
      role="status"
      aria-live="polite"
    >
      {kind === "good" ? (
        <CheckCircle2 size={14} className="shrink-0" />
      ) : kind === "warning" ? (
        <AlertCircle size={14} className="shrink-0" />
      ) : (
        <Info size={14} className="shrink-0 text-text-muted" />
      )}
      <span className="truncate">{msg}</span>
    </div>
  );
}
