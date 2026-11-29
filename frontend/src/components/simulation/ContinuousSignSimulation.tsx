"use client";

import React, { useCallback, useMemo, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import axios from "axios";
import { RotateCcw } from "lucide-react";
import { LandmarkSimulation } from "@/components/simulation/LandmarkSimulation";
import { APP_CONFIG } from "@/lib/constants";
import type { PosePoint } from "@/lib/pose";

const API_BASE = APP_CONFIG.apiUrl;

interface LandmarkReplay {
  frames: number[][][];
  pose?: PosePoint[][];
  face_avatar?: number[][][];
  count: number;
  source: string;
}

interface Segment {
  gloss: string;
  start: number;
  end: number;
}

interface ReplaySequence {
  frames: number[][][];
  pose?: PosePoint[][];
  faceAvatar?: number[][][];
  segments: Segment[];
}

interface Props {
  glosses: string[];
  playing: boolean;
  restartToken: number;
  onSegmentChange: (index: number) => void;
  onComplete: () => void;
  viewResetToken: number;
  onResetView: () => void;
}

async function fetchContinuousSequence(glosses: string[]): Promise<ReplaySequence> {
  const uniqueGlosses = [...new Set(glosses)];
  const entries = await Promise.all(
    uniqueGlosses.map(async (gloss) => {
      const { data } = await axios.get<LandmarkReplay>(
        `${API_BASE}/simulation/frames`,
        { params: { label: gloss } },
      );
      if (!data.frames?.length) {
        throw new Error(`The active model has no landmark sequence for ${gloss}.`);
      }
      return [gloss, data] as const;
    }),
  );

  const replayByGloss = new Map(entries);
  const frames: number[][][] = [];
  const poses: PosePoint[][] = [];
  const faceAvatar: number[][][] = [];
  const segments: Segment[] = [];
  let allHavePose = true;
  let hasAnyFaceAvatar = false;

  for (const gloss of glosses) {
    const replay = replayByGloss.get(gloss);
    if (!replay) throw new Error(`Could not load the ${gloss} landmark sequence.`);
    const start = frames.length;
    frames.push(...replay.frames);
    segments.push({ gloss, start, end: frames.length });

    if (replay.pose?.length === replay.frames.length) {
      poses.push(...replay.pose);
    } else {
      allHavePose = false;
    }

    if (replay.face_avatar?.length === replay.frames.length) {
      faceAvatar.push(...replay.face_avatar);
      hasAnyFaceAvatar ||= replay.face_avatar.some((frame) => frame.length > 0);
    } else {
      faceAvatar.push(...replay.frames.map(() => []));
    }
  }

  return {
    frames,
    pose: allHavePose ? poses : undefined,
    faceAvatar: hasAnyFaceAvatar ? faceAvatar : undefined,
    segments,
  };
}

export function ContinuousSignSimulation({
  glosses,
  playing,
  restartToken,
  onSegmentChange,
  onComplete,
  viewResetToken,
  onResetView,
}: Props) {
  const normalizedGlosses = useMemo(() => glosses.filter(Boolean), [glosses]);
  const [activeSegment, setActiveSegment] = useState(0);
  const reportedSegment = useRef(-1);

  const { data, isLoading, isError } = useQuery({
    queryKey: ["text-to-sign-continuous", normalizedGlosses],
    queryFn: () => fetchContinuousSequence(normalizedGlosses),
    enabled: normalizedGlosses.length > 0,
    retry: false,
    staleTime: Infinity,
  });

  const handleFrameChange = useCallback(
    (frame: number) => {
      if (!data) return;
      const index = data.segments.findIndex(
        (segment) => frame >= segment.start && frame < segment.end,
      );
      if (index >= 0 && index !== reportedSegment.current) {
        reportedSegment.current = index;
        setActiveSegment(index);
        onSegmentChange(index);
      }
    },
    [data, onSegmentChange],
  );

  const handleComplete = useCallback(() => {
    onComplete();
  }, [onComplete]);

  if (!normalizedGlosses.length) return null;

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {/* Header: fixed height, never compresses */}
      <div className="flex shrink-0 items-start justify-between gap-3 px-1">
        <div className="flex items-center gap-2">
          <div className="inline-flex w-fit items-center rounded border border-border/80 bg-surface px-2 py-0.5 text-[10px] font-mono font-bold uppercase tracking-wider text-text-secondary">
            <span className="text-[10px] font-mono tabular-nums text-text-secondary">
              {data ? `${activeSegment + 1}/${data.segments.length}` : "—"} SIGNS
            </span>
          </div>
        </div>
        <div className="flex items-center gap-2 pt-0.5">
          <button
            type="button"
            onClick={onResetView}
            className="inline-flex items-center gap-1 rounded border border-border/80 bg-surface/80 px-2.5 py-1 text-[9px] font-mono uppercase tracking-wider text-text-secondary transition-colors hover:border-border hover:text-text-primary"
            aria-label="Reset simulation view"
            title="Reset simulation view"
          >
            <RotateCcw size={15} />
          </button>
        </div>
      </div>

      {isLoading ? (
        <div className="flex min-h-0 w-full flex-1 items-center justify-center rounded-xl border border-border bg-background text-xs font-mono text-text-muted">
          Loading model sequences...
        </div>
      ) : isError || !data ? (
        <div className="flex min-h-0 w-full flex-1 items-center justify-center rounded-xl border border-status-error/30 bg-background px-6 text-center text-xs font-mono text-status-error">
          Could not load every active-model landmark sequence.
        </div>
      ) : (
        <div className="flex min-h-0 flex-1 flex-col">
          {/* Stage: absorbs ALL remaining height.
              Descendant overrides defeat any aspect-ratio / height lock on the
              simulation root so the canvas fills the column edge-to-edge. */}
          <div className="flex min-h-0 w-full flex-1 flex-col overflow-hidden rounded-xl [&>*]:!aspect-auto [&>*]:!h-full [&>*]:!min-h-0 [&>*]:!w-full">
            <LandmarkSimulation
              frames={data.frames}
              pose={data.pose}
              faceAvatar={data.faceAvatar}
              fps={30}
              defaultCameraDistanceScale={0.92}
              defaultCameraVerticalOffset={0.06}
              minimal
              loop={false}
              autoPlay={playing}
              restartToken={restartToken}
              onFrameChange={handleFrameChange}
              onComplete={handleComplete}
              horizontalOnly
              viewResetToken={viewResetToken}
            />
          </div>

          {/* Progress: pinned to the bottom, fixed height */}
          <div
            className="grid shrink-0 gap-2 pt-2"
            style={{
              gridTemplateColumns: `repeat(${data.segments.length}, minmax(0, 1fr))`,
            }}
            aria-label="Model landmark sequence progress"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={data.segments.length}
            aria-valuenow={activeSegment + 1}
          >
            {data.segments.map((segment, index) => (
              <div
                key={`${segment.gloss}-${index}`}
                className="min-w-0"
                title={segment.gloss}
              >
                <div
                  className={`h-1.5 rounded-full transition-colors duration-200 ${
                    index < activeSegment
                      ? "bg-accent-primary"
                      : index === activeSegment
                      ? "bg-accent-secondary"
                      : "bg-[#133827]"
                  }`}
                />
                <div
                  className={`mt-1.5 truncate text-center text-[10px] font-mono ${
                    index === activeSegment
                      ? "font-bold text-text-primary"
                      : "text-text-muted"
                  }`}
                >
                  {segment.gloss}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}