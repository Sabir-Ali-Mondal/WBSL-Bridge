"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  X,
  Download,
  Plus,
  Square,
  NotebookPen,
  Loader2,
} from "lucide-react";
import { toast } from "sonner";
import html2canvas from "html2canvas";
import { jsPDF } from "jspdf";

export interface ConversationEntry {
  id: string;
  aiInputGloss: string;
  aiInputEmotion: string | null;
  aiOutput: string;
  failed?: boolean;
  /** "ai" = request actually sent; "expected" = glosses noted without translation */
  kind?: "ai" | "expected";
  recordNumber: number;
  timestamp: string;
}

interface Props {
  open: boolean;
  onClose: () => void;
  recording: boolean;
  entries: ConversationEntry[];
  onToggleRecording: () => void;
  onNewConversation: () => void;
}

/* ─── Document color system (paper) ───────────────────────── */
const P = {
  accent: "#0F766E",
  accentDeep: "#115E59",
  output: "#4338CA",
  expected: "#B45309",
  ink: "#0F172A",
  body: "#334155",
  meta: "#64748B",
  label: "#475569",
  faint: "#94A3B8",
  rule: "#E2E8F0",
  ruleSoft: "#CBD5E1",
  panel: "#F8FAFC",
  white: "#FFFFFF",
} as const;

const EMOTION_PAPER: Record<string, { bg: string; fg: string; bd: string }> = {
  happy: { bg: "#FFFBEB", fg: "#B45309", bd: "#FDE68A" },
  sad: { bg: "#F0F9FF", fg: "#0369A1", bd: "#BAE6FD" },
  angry: { bg: "#FFF1F2", fg: "#BE123C", bd: "#FECDD3" },
  fear: { bg: "#F5F3FF", fg: "#6D28D9", bd: "#DDD6FE" },
  surprise: { bg: "#ECFEFF", fg: "#0E7490", bd: "#A5F3FC" },
  disgust: { bg: "#F7FEE7", fg: "#4D7C0F", bd: "#D9F99D" },
  neutral: { bg: "#F8FAFC", fg: "#475569", bd: "#E2E8F0" },
};

const EXPECTED_CHIP = { bg: "#FFFBEB", fg: "#B45309", bd: "#FDE68A" };
const FAILED_CHIP = { bg: "#FFF1F2", fg: "#BE123C", bd: "#FECDD3" };

const VIEWER_BG = "bg-[#16181d]";

/* ─── Chrome button system ────────────────────────────────── */
const btnBase =
  "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg px-3 text-[11px] font-semibold transition-colors active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";
const btnNeutral = `${btnBase} bg-white/[0.06] text-text-secondary hover:bg-white/[0.12] hover:text-text-primary`;
const btnRecord = `${btnBase} bg-accent-primary/15 text-accent-primary hover:bg-accent-primary/25`;
const btnStop = `${btnBase} bg-status-error/15 text-status-error hover:bg-status-error/25`;

/* ─── Helpers ─────────────────────────────────────────────── */

function formatTimeOfDay(iso: string): string {
  try {
    const d = new Date(iso);
    const time = d.toLocaleTimeString("en-IN", {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit",
      hour12: true,
    });
    const tz =
      Intl.DateTimeFormat("en-IN", { timeZoneName: "short" })
        .formatToParts(d)
        .find((p) => p.type === "timeZoneName")?.value ?? "";
    return `${time} ${tz}`.trim();
  } catch {
    return iso;
  }
}

function formatFullTimestamp(iso: string): string {
  try {
    return new Date(iso).toLocaleString("en-IN", {
      dateStyle: "medium",
      timeStyle: "medium",
    });
  } catch {
    return iso;
  }
}

/* ─── Paper blocks ────────────────────────────────────────── */

function DocHeader({ meta }: { meta?: string }) {
  return (
    <header data-pdf-block data-pdf-gap="12">
      <p
        className="text-[9px] font-semibold uppercase tracking-[0.22em]"
        style={{ color: P.accent }}
      >
        WBSL Bridge · Sign-to-Text
      </p>
      <h1
        className="mt-1.5 text-[22px] font-bold tracking-tight"
        style={{ color: P.ink }}
      >
        Conversation Record
      </h1>
      <p className="mt-1 text-[11px] italic" style={{ color: P.meta }}>
        Exact AI communication history — inputs sent, outputs returned, and
        expected inputs noted without translation
      </p>
      {meta ? (
        <p className="mt-2 font-mono text-[10px]" style={{ color: P.meta }}>
          {meta}
        </p>
      ) : null}
      <div
        className="mt-3.5 h-[3px] w-full"
        style={{ backgroundColor: P.accent }}
      />
      <div className="mt-[3px] h-px w-full" style={{ backgroundColor: P.rule }} />
    </header>
  );
}

function SectionLabel({ text, color }: { text: string; color: string }) {
  return (
    <p
      className="flex items-center text-[10px] font-semibold uppercase tracking-[0.16em]"
      style={{ color: P.label }}
    >
      <span
        className="mr-1.5 inline-block h-[6px] w-[6px]"
        style={{ backgroundColor: color }}
      />
      {text}
    </p>
  );
}

function Chip({
  text,
  tone,
}: {
  text: string;
  tone: { bg: string; fg: string; bd: string };
}) {
  return (
    <span
      className="inline-flex rounded-full border px-2.5 py-[2px] text-[10px] font-semibold"
      style={{
        backgroundColor: tone.bg,
        color: tone.fg,
        borderColor: tone.bd,
      }}
    >
      {text}
    </span>
  );
}

function RecordBlock({
  entry,
  isLast,
}: {
  entry: ConversationEntry;
  isLast: boolean;
}) {
  const num = String(entry.recordNumber).padStart(3, "0");
  const expected = entry.kind === "expected";
  const failed = !expected && (entry.failed || !entry.aiOutput);
  const emoKey = (entry.aiInputEmotion ?? "").toLowerCase();
  const ec = EMOTION_PAPER[emoKey] ?? EMOTION_PAPER.neutral;
  const railColor = expected ? P.expected : P.accent;

  return (
    <section
      data-pdf-block
      data-pdf-gap="10"
      className="rounded-md border border-l-[3px] px-5 py-4"
      style={{
        backgroundColor: P.panel,
        borderColor: P.rule,
        borderLeftColor: railColor,
      }}
    >
      <div className="flex items-baseline justify-between gap-4">
        <div className="flex items-baseline gap-2">
          <h2
            className="font-mono text-[13px] font-bold tracking-[0.08em]"
            style={{ color: expected ? P.expected : P.accentDeep }}
          >
            RECORD {num}
          </h2>
          {expected ? <Chip text="Expected" tone={EXPECTED_CHIP} /> : null}
        </div>
        <span className="font-mono text-[10px]" style={{ color: P.meta }}>
          {formatTimeOfDay(entry.timestamp)}
        </span>
      </div>

      <div className="mt-3">
        <SectionLabel
          text={expected ? "Expected Input" : "AI Input"}
          color={railColor}
        />
        <p
          className="mt-1.5 rounded border bg-white px-3 py-2 font-mono text-[12px] font-medium leading-relaxed"
          style={{ borderColor: P.rule, color: P.body }}
        >
          {entry.aiInputGloss}
        </p>
        {entry.aiInputEmotion ? (
          <p
            className="mt-2 flex items-center gap-1.5 text-[10.5px]"
            style={{ color: P.meta }}
          >
            Emotion
            <span
              className="rounded-full border px-2 py-[1px] text-[10px] font-semibold capitalize"
              style={{
                backgroundColor: ec.bg,
                color: ec.fg,
                borderColor: ec.bd,
              }}
            >
              {entry.aiInputEmotion}
            </span>
          </p>
        ) : null}
      </div>

      <div className="mt-3.5">
        <SectionLabel
          text="AI Output"
          color={expected ? P.expected : P.output}
        />
        {expected ? (
          <div className="mt-1.5">
            <Chip text="Translation not performed" tone={EXPECTED_CHIP} />
          </div>
        ) : failed ? (
          <div className="mt-1.5">
            <Chip text="Output unavailable" tone={FAILED_CHIP} />
          </div>
        ) : (
          <div
            className="mt-1.5 rounded border border-l-[3px] bg-white px-3 py-2"
            style={{ borderColor: P.rule, borderLeftColor: P.output }}
          >
            <p
              className="text-[15.5px] leading-relaxed"
              style={{
                color: P.ink,
                fontFamily: "'Noto Sans Bengali', sans-serif",
              }}
            >
              {entry.aiOutput}
            </p>
          </div>
        )}
      </div>

      {isLast ? (
        <p
          className="mt-5 flex items-center justify-center gap-3 text-[10px] uppercase tracking-[0.2em]"
          style={{ color: P.faint }}
        >
          <span className="h-px w-10" style={{ backgroundColor: P.ruleSoft }} />
          End of record
          <span className="h-px w-10" style={{ backgroundColor: P.ruleSoft }} />
        </p>
      ) : null}
    </section>
  );
}

function PaperContent({
  entries,
  meta,
}: {
  entries: ConversationEntry[];
  meta?: string;
}) {
  return (
    <>
      <DocHeader meta={meta} />
      <div className="mt-6 space-y-4">
        {entries.map((entry, i) => (
          <RecordBlock
            key={entry.id}
            entry={entry}
            isLast={i === entries.length - 1}
          />
        ))}
      </div>
    </>
  );
}

/* ─── Modal ───────────────────────────────────────────────── */

export function ConversationNotesModal({
  open,
  onClose,
  recording,
  entries,
  onToggleRecording,
  onNewConversation,
}: Props) {
  const scrollRef = useRef<HTMLDivElement | null>(null);
  const printRootRef = useRef<HTMLDivElement | null>(null);
  const [confirmingNew, setConfirmingNew] = useState(false);
  const [exporting, setExporting] = useState(false);

  const handleClose = () => {
    setConfirmingNew(false);
    onClose();
  };

  useEffect(() => {
    if (open && scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [entries.length, open]);

  const handleExportPdf = async () => {
    if (!entries.length || exporting) return;
    setExporting(true);
    try {
      await (document as Document & { fonts?: FontFaceSet }).fonts?.ready;

      const root = printRootRef.current;
      if (!root) throw new Error("PDF render root missing");

      const rootRect = root.getBoundingClientRect();
      const blocks = Array.from(
        root.querySelectorAll<HTMLElement>("[data-pdf-block]")
      );
      const breaks = blocks.map((b) => {
        const r = b.getBoundingClientRect();
        return { top: r.top - rootRect.top, bottom: r.bottom - rootRect.top };
      });

      const canvas = await html2canvas(root, {
        backgroundColor: "#ffffff",
        scale: 3,
        logging: false,
      });

      const pdf = new jsPDF({ unit: "mm", format: "a4", compress: true });
      pdf.setProperties({
        title: "Conversation Record",
        subject: "WBSL Bridge — Exact AI communication history",
        creator: "WBSL Bridge",
      });

      const pageW = 210;
      const pageH = 297;
      const margin = 16;
      const contentW = pageW - margin * 2;
      const usableH = pageH - margin * 2;
      const pxPerMm = canvas.width / contentW;
      const usablePx = Math.floor(usableH * pxPerMm);
      const docPx = canvas.height;

      const cuts: number[] = [0];
      let cursor = 0;
      while (cursor + usablePx < docPx) {
        const target = cursor + usablePx;
        let safe = target;
        for (let i = 0; i < breaks.length - 1; i++) {
          const gapStart = breaks[i].bottom;
          const gapEnd = breaks[i + 1].top;
          if (gapStart <= target && target <= gapEnd) {
            safe = Math.round((gapStart + gapEnd) / 2);
            break;
          }
        }
        if (safe <= cursor) safe = target;
        cuts.push(safe);
        cursor = safe;
      }
      cuts.push(docPx);

      for (let i = 0; i < cuts.length - 1; i++) {
        const y0 = cuts[i];
        const y1 = cuts[i + 1];
        const slice = document.createElement("canvas");
        slice.width = canvas.width;
        slice.height = y1 - y0;
        slice
          .getContext("2d")!
          .drawImage(
            canvas,
            0,
            y0,
            canvas.width,
            y1 - y0,
            0,
            0,
            canvas.width,
            y1 - y0
          );
        if (i > 0) pdf.addPage();
        pdf.addImage(
          slice.toDataURL("image/jpeg", 0.92),
          "JPEG",
          margin,
          margin,
          contentW,
          (y1 - y0) / pxPerMm
        );
      }

      const total = pdf.getNumberOfPages();
      for (let i = 1; i <= total; i++) {
        pdf.setPage(i);
        pdf.setDrawColor(15, 118, 110);
        pdf.setLineWidth(0.6);
        pdf.line(margin, pageH - 11, pageW - margin, pageH - 11);
        pdf.setFont("helvetica", "normal");
        pdf.setFontSize(8);
        pdf.setTextColor(100, 116, 139);
        pdf.text(`Page ${i} of ${total}`, pageW / 2, pageH - 7, {
          align: "center",
        });
        if (i > 1) {
          pdf.setFillColor(15, 118, 110);
          pdf.rect(margin, 8.2, 2, 2, "F");
          pdf.setFontSize(7.5);
          pdf.setTextColor(100, 116, 139);
          pdf.text("Conversation Record — WBSL Bridge", margin + 4, 10);
        }
      }

      const stamp = new Date().toISOString().slice(0, 19).replace(/[:T]/g, "-");
      pdf.save(`conversation-record-${stamp}.pdf`);
      toast.success("PDF exported");
    } catch {
      toast.error("PDF export failed. Try again.");
    } finally {
      setExporting(false);
    }
  };

  if (!open) return null;

  const pdfMeta = `Exported ${formatFullTimestamp(new Date().toISOString())}  ·  ${
    entries.length
  } ${entries.length === 1 ? "record" : "records"}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      {/* Off-screen A4-width render root */}
      <div
        ref={printRootRef}
        aria-hidden="true"
        className="fixed left-[-10000px] top-0 w-[794px] bg-white"
      >
        <PaperContent entries={entries} meta={pdfMeta} />
      </div>

      <div className="flex h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-2xl border border-white/[0.08] bg-[#0C0D10] shadow-2xl">
        {/* Single-row chrome */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/[0.06] px-4 py-3">
          <div className="flex min-w-0 items-center gap-2">
            <NotebookPen size={15} className="shrink-0 text-accent-primary" />
            <h2 className="truncate text-sm font-semibold tracking-tight text-text-primary">
              Conversation Record
            </h2>
            <span
              title={`${entries.length} ${entries.length === 1 ? "record" : "records"}`}
              className="shrink-0 rounded-md bg-white/[0.06] px-1.5 py-0.5 font-mono text-[10px] text-text-muted"
            >
              {entries.length}
            </span>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleRecording}
              className={recording ? btnStop : btnRecord}
              title={recording ? "Stop recording" : "Start recording"}
            >
              {recording ? (
                <Square size={10} />
              ) : (
                <span className="h-1.5 w-1.5 rounded-full bg-accent-primary" />
              )}
              {recording ? "Stop" : "Record"}
            </button>

            <button
              type="button"
              onClick={() => void handleExportPdf()}
              disabled={entries.length === 0 || exporting}
              className={btnNeutral}
              title="Export PDF"
            >
              {exporting ? (
                <Loader2 size={12} className="animate-spin" />
              ) : (
                <Download size={12} />
              )}
              PDF
            </button>

            <button
              type="button"
              onClick={() => {
                if (entries.length === 0) {
                  onNewConversation();
                  return;
                }
                setConfirmingNew(true);
              }}
              className={btnNeutral}
              title="New conversation"
            >
              <Plus size={12} />
              New
            </button>

            <span className="mx-0.5 h-4 w-px bg-white/[0.08]" aria-hidden="true" />

            <button
              type="button"
              onClick={handleClose}
              className="rounded-lg p-1.5 text-text-muted transition-colors hover:bg-white/[0.06] hover:text-text-primary"
              title="Close"
            >
              <X size={15} />
            </button>
          </div>
        </div>

        {/* Confirm banner */}
        {confirmingNew && (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-amber-400/20 bg-amber-400/[0.07] px-4 py-2.5">
            <p className="text-[11px] text-amber-200">
              Clear {entries.length}{" "}
              {entries.length === 1 ? "record" : "records"} and start fresh?
            </p>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setConfirmingNew(false)}
                className="h-7 rounded-lg bg-white/[0.06] px-2.5 text-[11px] font-medium text-text-secondary transition-colors hover:bg-white/[0.12]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmingNew(false);
                  onNewConversation();
                }}
                className="h-7 rounded-lg bg-status-error/15 px-2.5 text-[11px] font-semibold text-status-error transition-colors hover:bg-status-error/25"
              >
                Clear
              </button>
            </div>
          </div>
        )}

        {/* Document viewer */}
        <div
          ref={scrollRef}
          className={`flex-1 overflow-y-auto ${VIEWER_BG} [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.18)_transparent]`}
        >
          {entries.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-3 text-center">
              <NotebookPen size={28} className="text-neutral-500" />
              <p className="text-sm font-medium text-neutral-300">
                No records yet
              </p>
              <p className="max-w-xs text-xs leading-relaxed text-neutral-500">
                Press{" "}
                <span className="font-semibold text-neutral-300">Record</span>{" "}
                — AI requests and unsent gloss sequences will both be logged
                here.
              </p>
            </div>
          ) : (
            <div className="px-6 py-8 sm:px-10">
              <div className="mx-auto max-w-2xl rounded-[3px] bg-white px-8 py-10 shadow-[0_4px_24px_rgba(0,0,0,0.45)] sm:px-12">
                <PaperContent entries={entries} />
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}