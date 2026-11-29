"use client";
import React, { useEffect, useState } from "react";
import { live, subscribeResult, V2Result } from "@/lib/liveStore";

const pct = (v: number) => Math.round(v * 100);
const fx = (v: number | null | undefined, d = 2) =>
  v === null || v === undefined || !Number.isFinite(v) ? "--" : v.toFixed(d);

export function V2DebugPanel({
  visible,
  embedded = false,
}: {
  visible: boolean;
  embedded?: boolean;
}) {
  const [, force] = useState(0);
  const [res, setRes] = useState<V2Result | null>(live.result);

  useEffect(() => subscribeResult(() => setRes(live.result)), []);
  useEffect(() => {
    if (!visible) return;
    const id = setInterval(() => force((n) => n + 1), 100);
    return () => clearInterval(id);
  }, [visible]);

  if (!visible) return null;
  const d = res?.debug;
  const tag = `HYBRID ${d?.part_on === false ? "JOINT" : "PART"}`;
  const top = d ? Math.max(d.fused[d.ranking[0]] ?? 0, 1e-9) : 1;
  const ageS = live.resultAt ? (performance.now() - live.resultAt) / 1000 : 0;

  const Row = ({ children }: { children: React.ReactNode }) => (
    <div className="whitespace-pre-wrap break-words">{children}</div>
  );

  const shell = embedded
    ? "w-full font-mono text-[11px] leading-[1.45] text-text-secondary"
    : "pointer-events-auto w-full max-w-[390px] overflow-hidden rounded-2xl bg-[#0C0D10]/90 p-3 font-mono text-[11px] leading-[1.45] text-text-secondary shadow-2xl backdrop-blur-xl sm:w-[390px]";
  return (
    <div className={shell}>
      <Row>
        <span className="text-sky-300">
          mode {live.mode.toUpperCase()} state {live.state}
        </span>
        <span className="text-text-muted"> [{tag}]</span>
      </Row>
      <Row>
        fps {live.processFps.toFixed(1)} infer {live.inferMs.toFixed(1)} ms
      </Row>
      <Row>
        hand raise:{" "}
        <span className={live.raised ? "text-emerald-400" : "text-text-muted"}>
          {live.raised ? "YES" : "no"}
        </span>
        <span className="text-text-muted"> hands {live.handsVisible}/2</span>
      </Row>
      {live.state === "SIGN" && (
        <Row>
          <span className="text-rose-400">
            REC {live.recS.toFixed(1)}s frames {String(live.recN).padStart(3, " ")}
          </span>
        </Row>
      )}

      {res && d && (
        <>
          <div className="my-2 h-px bg-white/10" />
          <div
            className={`text-[15px] font-semibold ${
              res.low ? "text-sky-300" : "text-emerald-300"
            }`}
          >
            {res.label}
            {res.low ? " (low)" : ""}
          </div>
          <Row>
            conf {pct(res.confidence)}% {res.flag}
            <span className="text-text-muted"> {ageS.toFixed(1)}s ago</span>
          </Row>

          <div className="mt-1.5 space-y-0.5">
            {d.ranking.slice(0, 3).map((i, k) => (
              <Row key={i}>
                <span className="text-text-primary">
                  {k + 1}. {d.candidates[i].padEnd(14).slice(0, 14)}
                </span>
                {String(Math.round((d.fused[i] / top) * 100)).padStart(4)}
                <span className="text-emerald-300">
                  {" "}
                  DL {String(pct(d.p[i])).padStart(3)}%
                </span>
                <span className="text-amber-300"> r={fx(d.r[i])}x</span>
              </Row>
            ))}
          </div>

          {d.part_r.some((v) => v !== null) && (
            <Row>
              <span className="text-amber-300">
                parts:{" "}
                {d.part_names
                  .map((n, i) =>
                    d.part_r[i] === null ? null : `${n} ${fx(d.part_r[i])}`
                  )
                  .filter(Boolean)
                  .join("  ")}
              </span>
            </Row>
          )}

          <Row>
            DL : {d.dl_order.slice(0, 5).map((i) => d.candidates[i]).join(" ")}
          </Row>
          <Row>
            DTW:{" "}
            {d.dtw_order.slice(0, 5).map((i) => d.candidates[i]).join(" ") ||
              "--"}
          </Row>
          <Row>
            tta {pct(res.tta_stability ?? 0)}% p1 {pct(d.p1)}% rbest{" "}
            {fx(res.r_best)}
            {d.deep ? <span className="text-sky-300"> [deep]</span> : null}
          </Row>
          {res.note && res.note !== "ok" && (
            <Row>
              <span className="text-orange-400">QUALITY: {res.note}</span>
            </Row>
          )}
          {!res.dtw_active && (
            <Row>
              <span className="text-status-error">
                DTW INACTIVE — ONNX only
              </span>
            </Row>
          )}
        </>
      )}
    </div>
  );
}
