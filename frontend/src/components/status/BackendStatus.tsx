"use client";

import React, { useEffect, useState } from "react";
import { toast } from "sonner";

interface Props {
  backendOnline: boolean;
}

/**
 * Backend status indicator.
 *
 * Three states:
 *  - connected:   renders nothing.
 *  - "loading":   amber "Please Wait: Model Server Loading..." — shown
 *                 immediately when the backend is offline, with a pulsing dot.
 *  - "offline":   red "Backend Offline · Retry" — shown after the backend has
 *                 been offline for 10 s. Clicking copies the start command.
 *
 * Implementation: the timer lives in a single `useEffect` keyed on
 * `backendOnline`. On disconnect it schedules one 10 s tick that flips the
 * state to confirmed-offline; on reconnect (or unmount) the cleanup cancels
 * it and the parent re-render removes the indicator immediately. Because all
 * hooks live inside this component, hook ordering in the parent page is
 * unaffected.
 */
export function BackendStatus({ backendOnline }: Props) {
  const [confirmedOffline, setConfirmedOffline] = useState(false);

  useEffect(() => {
    if (backendOnline) {
      // Reconnected — reset escalation via cleanup-free path (render-time
      // guard below hides the indicator immediately; state reset happens
      // lazily on the next disconnect through the reset-on-schedule effect).
      return;
    }
    // Fresh offline period: start the 10 s escalation timer. Resetting the
    // stale "confirmed" flag inside the timeout callback keeps setState out
    // of the effect body (no cascading render).
    let cancelled = false;
    const id = setTimeout(() => {
      if (!cancelled) setConfirmedOffline(true);
    }, 10_000);
    return () => {
      cancelled = true;
      clearTimeout(id);
      setConfirmedOffline(false);
    };
  }, [backendOnline]);

  if (backendOnline) return null;

  if (!confirmedOffline) {
    return (
      <div
        title="Waiting for the model server to come online"
        className="flex items-center gap-2 rounded-md border border-amber-400/30 bg-surface/90 px-4 py-2 text-xs font-medium text-amber-300 shadow-lg backdrop-blur-xl"
      >
        <span className="relative flex h-2 w-2">
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-amber-400 opacity-60" />
          <span className="relative inline-flex h-2 w-2 rounded-full bg-amber-400" />
        </span>
        Please Wait: Model Server Loading...
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard
          ?.writeText("python -m backend.run --reload")
          .then(() => toast.success("Start command copied"))
          .catch(() => {});
      }}
      title="Backend is not running. Click to copy: python -m backend.run --reload"
      className="flex items-center gap-2 rounded-md border border-status-error/30 bg-surface/90 px-4 py-2 text-xs font-medium text-status-error shadow-lg backdrop-blur-xl transition-colors hover:bg-status-error/20"
    >
      <span className="h-2 w-2 rounded-full bg-status-error" />
      Backend Offline · Retry
    </button>
  );
}
