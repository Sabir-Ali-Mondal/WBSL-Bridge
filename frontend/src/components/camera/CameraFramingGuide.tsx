"use client";
import React, { useEffect, useRef, useState } from "react";
import { live } from "@/lib/liveStore";

type Status = "offline" | "no_person" | "no_face" | "hands_low" | "good";

const MESSAGE: Record<Status, string> = {
  offline: "Camera offline",
  no_person: "Step back — keep shoulders and hips in frame",
  no_face: "Keep your face inside the frame",
  hands_low: "Raise your hands above the green rest line to start",
  good: "Framing good — sign above the green line",
};

export function CameraFramingGuide({ cameraActive }: { cameraActive: boolean }) {
  const [status, setStatus] = useState<Status>("offline");
  const [visible, setVisible] = useState(false);
  const introUntilRef = useRef(0);
  const badSinceRef = useRef(0);

  useEffect(() => {
    if (!cameraActive) {
      setVisible(false);
      setStatus("offline");
      return;
    }
    introUntilRef.current = performance.now() + 4500;
    setVisible(true);

    const id = setInterval(() => {
      const sk = live.skeleton;
      const fresh = sk && performance.now() - live.skeletonAt < 500;
      let next: Status;
      if (!fresh || !sk?.pose?.[0] || !sk?.pose?.[1]) next = "no_person";
      else if (!live.faceOk) next = "no_face";
      else if (!live.raised) next = "hands_low";
      else next = "good";

      setStatus(next);
      const now = performance.now();
      if (next === "good") {
        badSinceRef.current = 0;
      } else if (!badSinceRef.current) {
        badSinceRef.current = now;
      }

      const inIntro = now < introUntilRef.current;
      const persistentlyBad =
        badSinceRef.current > 0 && now - badSinceRef.current > 1200;
      setVisible(inIntro || persistentlyBad);
    }, 200);

    return () => clearInterval(id);
  }, [cameraActive]);

  if (!cameraActive) return null;

  return (
    <div
      className={`pointer-events-none absolute inset-0 z-20 flex items-end justify-center pb-24 transition-opacity duration-500 ${
        visible ? "opacity-100" : "opacity-0"
      }`}
      aria-hidden="true"
    >
      <div
        className={`rounded-full px-4 py-1.5 text-xs font-medium backdrop-blur-md ${
          status === "good"
            ? "bg-emerald-500/20 text-emerald-200"
            : "bg-black/55 text-text-primary"
        }`}
      >
        {MESSAGE[status]}
      </div>
    </div>
  );
}
