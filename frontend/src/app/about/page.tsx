"use client";

import React from "react";
import Link from "next/link";
import { PageContainer } from "@/components/layout/PageContainer";
import {
  ShieldCheck,
  HelpCircle,
  Users,
  BookOpen,
  Cpu,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  ArrowRight,
  Lock,
  ArrowUpRight,
  Rocket,
  Lightbulb,
  Globe,
} from "lucide-react";

/* ─────────────────────────────────────────────────────────────
   SECTION WRAPPER — floating 3D card with mouse tilt + glare
   (h-full + flex-col so side-by-side cards share one height)
   ───────────────────────────────────────────────────────────── */
function Section({
  id,
  children,
  className = "",
}: {
  id?: string;
  children: React.ReactNode;
  className?: string;
}) {
  const tiltRef = React.useRef<HTMLDivElement>(null);
  const uid = React.useId();

  // deterministic stagger so each section floats out of phase (SSR-safe)
  const delay = React.useMemo(() => {
    let h = 0;
    for (const ch of uid) h = (h + ch.charCodeAt(0)) % 7;
    return `${-h * 0.9}s`;
  }, [uid]);

  const handleMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "touch") return;
    const el = tiltRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    const px = (e.clientX - r.left) / r.width - 0.5;
    const py = (e.clientY - r.top) / r.height - 0.5;
    el.style.transform = `rotateX(${(-py * 6).toFixed(2)}deg) rotateY(${(px * 6).toFixed(2)}deg) translateZ(18px)`;
    el.style.setProperty("--gx", `${(px + 0.5) * 100}%`);
    el.style.setProperty("--gy", `${(py + 0.5) * 100}%`);
    el.style.setProperty("--glare", "1");
  };

  const handleLeave = () => {
    const el = tiltRef.current;
    if (!el) return;
    el.style.transform = "";
    el.style.setProperty("--glare", "0");
  };

  return (
    <section
      id={id}
      className="float-scene h-full"
      style={{ animationDelay: delay }}
    >
      <div
        ref={tiltRef}
        onPointerMove={handleMove}
        onPointerLeave={handleLeave}
        className={`
          float-card relative flex h-full flex-col rounded-xl border border-white/[0.08]
          bg-white/[0.025] p-6 sm:p-8 backdrop-blur-sm
          ${className}
        `}
      >
        {/* glare that follows the cursor */}
        <div className="float-glare pointer-events-none absolute inset-0 rounded-xl" />
        {children}
      </div>
    </section>
  );
}

/* ─────────────────────────────────────────────────────────────
   SECTION HEADER — accent icon + label
   ───────────────────────────────────────────────────────────── */
function SectionHeader({
  icon: Icon,
  label,
  title,
  accent = "emerald",
  badge,
}: {
  icon: React.ComponentType<{ size?: number; className?: string }>;
  label: string;
  title: string;
  accent?: "emerald" | "blue" | "sky" | "violet";
  badge?: string;
}) {
  const accentMap = {
    emerald: "bg-emerald-400/10 text-emerald-400 border-emerald-400/20",
    blue: "bg-blue-400/10 text-blue-400 border-blue-400/20",
    sky: "bg-sky-400/10 text-sky-400 border-sky-400/20",
    violet: "bg-violet-400/10 text-violet-400 border-violet-400/20",
  };
  return (
    <div className="mb-6 flex items-start gap-4">
      <div
        className={`
          flex h-11 w-11 shrink-0 items-center justify-center
          rounded-lg border ${accentMap[accent]}
        `}
      >
        <Icon size={18} />
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <div className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400">
            {label}
          </div>
          {badge && (
            <span className="rounded border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider text-amber-300">
              {badge}
            </span>
          )}
        </div>
        <h2 className="mt-0.5 text-xl font-extrabold tracking-tight text-white sm:text-2xl">
          {title}
        </h2>
      </div>
    </div>
  );
}

/* ─────────────────────────────────────────────────────────────
   PAGE
   ───────────────────────────────────────────────────────────── */
export default function AboutPage() {
  const techStack = [
    {
      category: "Vision",
      items:
        "MediaPipe Tasks Vision (browser worker) · MediaPipe + OpenCV (backend extraction)",
    },
    {
      category: "Recognition",
      items:
        "98-feature, 64-frame sequences · BiLSTM ONNX Runtime (CPU) + multi-view DTW hybrid · optional Numba acceleration",
    },
    {
      category: "Emotion",
      items:
        "Optional ViT ONNX classifier · available when models/emotion/vit_emotion.onnx is installed",
    },
    {
      category: "Language",
      items:
        "Gloss-to-Bengali NLG via configured OpenAI-compatible provider · AI_MODE selects online or offline endpoint",
    },
    {
      category: "Speech",
      items:
        "HIMA ONNX + Silero VAD for local STT · edge-tts / BanglaTTS for TTS · optional ElevenLabs services",
    },
    {
      category: "Avatar",
      items:
        "Active-model per-gloss landmark sequences · Three.js rendering with React Three Fiber",
    },
    {
      category: "Frontend",
      items:
        "Next.js 16 · React 19 · TypeScript · Tailwind CSS · TanStack Query · Zustand · Framer Motion · Recharts · Zod",
    },
    {
      category: "Backend",
      items:
        "FastAPI · Python · NumPy · OpenCV · MediaPipe · ONNX Runtime · REST, WebSocket, and server-sent events",
    },
  ];

  const gaps = [
    {
      id: "G4",
      label: "WB Regional Sign Focus",
      status: "VERIFIED",
      detail:
        "Zero AI/ML projects exist for WBSL, ISL, or BdSL as used in West Bengal.",
    },
    {
      id: "G15",
      label: "WBSL ≠ ISL ≠ BdSL",
      status: "VERIFIED",
      detail:
        "Johnson & Johnson (2016) proved linguistic distinctness. Existing tech targets Bangladesh or Delhi.",
    },
    {
      id: "G6",
      label: "Sign → Bengali Translation",
      status: "OPEN",
      detail:
        "No system produces grammatically correct Bengali from signs for the WB region.",
    },
    {
      id: "G7",
      label: "Constrained LLM Integration",
      status: "OPEN",
      detail: "No sign language system uses LLM with anti-hallucination constraints.",
    },
    {
      id: "G10",
      label: "Bidirectional Communication",
      status: "OPEN",
      detail: "Google SL2T is forward-only. Reverse path not deployed anywhere.",
    },
    {
      id: "G13",
      label: "Low-Resource Transfer",
      status: "OPEN",
      detail: "Google uses 100,000+ hours. WB region has near-zero. What works without scale?",
    },
  ];

  const solution = [
    {
      title: "Collect the missing data",
      desc: "A dedicated data collector tool and a field survey build the first continuous WBSL/ISL/BdSL dataset for West Bengal.",
      accent: "emerald" as const,
    },
    {
      title: "Recognise robustly on CPU",
      desc: "A multi-view DTW + BiLSTM hybrid runs on budget devices, with no GPU and no cloud needed for core recognition.",
      accent: "blue" as const,
    },
    {
      title: "Speak correct Bengali",
      desc: "A constrained LLM turns recognised signs into grammatical Bengali text and voice, online or fully offline.",
      accent: "violet" as const,
    },
    {
      title: "Communicate both ways",
      desc: "Bengali text—or speech after transcription—is mapped to supported signs and replayed by a 3D avatar.",
      accent: "sky" as const,
    },
  ];

  const solutionAccent: Record<"emerald" | "blue" | "violet" | "sky", string> = {
    emerald: "border-emerald-400/20 bg-emerald-400/[0.04]",
    blue: "border-blue-400/20 bg-blue-400/[0.04]",
    violet: "border-violet-400/20 bg-violet-400/[0.04]",
    sky: "border-sky-400/20 bg-sky-400/[0.04]",
  };

  const solutionDot: Record<"emerald" | "blue" | "violet" | "sky", string> = {
    emerald: "bg-emerald-400",
    blue: "bg-blue-400",
    violet: "bg-violet-400",
    sky: "bg-sky-400",
  };

  const currentStatus = [
    {
      label: "Live sign recognition",
      desc: "Camera capture streams to the backend over WebSocket; browser-landmark and server-extraction paths are supported.",
    },
    {
      label: "Landmark and feature pipeline",
      desc: "MediaPipe tracks hands, pose, and face; shoulder-normalized 98-value features are assembled into 64-frame model inputs.",
    },
    {
      label: "Hybrid sign classifier",
      desc: "BiLSTM ONNX scores are combined with multi-view DTW matching; inference uses the CPU execution provider.",
    },
    {
      label: "Optional emotion recognition",
      desc: "A 7-class ViT ONNX model can classify face crops when its model file is installed.",
    },
    {
      label: "Sign-to-Bengali output",
      desc: "Recognized glosses feed streamed Bengali generation, followed by configurable text-to-speech.",
    },
    {
      label: "Bengali-to-sign input",
      desc: "Typed text or microphone transcription can be mapped to the active vocabulary, with optional LLM gloss planning and unsupported-concept reporting.",
    },
    {
      label: "Avatar-based sign learning",
      desc: "The /text-to-sign Learn Signs mode lets users search the active vocabulary and preview selected signs with the 3D avatar; generated sign sequences use the same playback system.",
    },
    {
      label: "Training-data visualization",
      desc: "The admin viewer browses archived clips and dialects, animates their feature-based skeleton frames, and shows active-model predictions and confidence.",
    },
  ];

  type RoadmapStatus = "active" | "done" | "planned";

  const roadmap: {
    label: string;
    desc: string;
    status: RoadmapStatus;
  }[] = [
    {
      label: "WBSL Data Collector Tool",
      desc: "Dedicated data collector tool built for the first continuous WBSL/ISL/BdSL dataset.",
      status: "done",
    },
    {
      label: "Field Survey",
      desc: "Survey completed — real-world community verification data collected.",
      status: "done",
    },
    {
      label: "Expanded Sign Vocabulary",
      desc: "Growing the training dataset with more WBSL-specific signs.",
      status: "active",
    },
    {
      label: "Community Contributions",
      desc: "Privacy-first landmark submission with human verification pipeline.",
      status: "planned",
    },
  ];

  const roadmapDot: Record<RoadmapStatus, string> = {
    active: "bg-sky-400",
    done: "bg-emerald-400",
    planned: "bg-white/10",
  };

  const roadmapCard: Record<RoadmapStatus, string> = {
    active: "border-sky-400/20 bg-sky-400/[0.04]",
    done: "border-emerald-400/20 bg-emerald-400/[0.04]",
    planned: "border-white/[0.08] bg-white/[0.02]",
  };

  const futurePlan = [
    {
      icon: HelpCircle,
      title: "Unknown Sign Handling",
      desc: "Honesty layer for signs outside the vocabulary: the system reports “Not sure” with tentative candidates instead of forcing a classification.",
      accent: "violet" as const,
    },
    {
      icon: ShieldCheck,
      title: "Community Data Collection",
      desc: "Build a privacy-first contribution and human-review workflow. The existing admin training-data viewer can help reviewers inspect animated samples and model predictions once submissions are connected; contribution intake and review are not implemented yet.",
      accent: "sky" as const,
    },
    {
      icon: Globe,
      title: "Pan-India Regional Sign Languages",
      desc: "The same data collector tool can be reused across India to build datasets for other regional sign languages, WBSL included.",
      accent: "emerald" as const,
    },
    {
      icon: BookOpen,
      title: "Per-sign visual references",
      desc: "Add an image, looping GIF, or short reference video for each sign in the Learn Signs area, alongside avatar playback, to make handshape and movement easier to understand.",
      accent: "violet" as const,
    },
  ];

  const futureAccent: Record<"violet" | "sky" | "emerald", string> = {
    violet: "border-violet-400/20 bg-violet-400/[0.04] text-violet-400",
    sky: "border-sky-400/20 bg-sky-400/[0.04] text-sky-400",
    emerald: "border-emerald-400/20 bg-emerald-400/[0.04] text-emerald-400",
  };

  return (
    <main className="relative min-h-screen w-full overflow-hidden bg-background">
      {/* ─── 3D FLOATING EFFECT STYLES ─── */}
      <style>{`
        .float-scene {
          perspective: 1200px;
          animation: fs-float 7s ease-in-out infinite;
          will-change: transform;
        }
        .float-card {
          transform-style: preserve-3d;
          transition: transform 0.25s ease-out, box-shadow 0.35s ease, border-color 0.35s ease;
          box-shadow:
            0 1px 0 rgba(255,255,255,0.06) inset,
            0 10px 25px -8px rgba(0,0,0,0.55),
            0 30px 60px -20px rgba(0,0,0,0.6),
            0 0 40px -18px rgba(52,211,153,0.25);
        }
        .float-card:hover {
          border-color: rgba(255,255,255,0.16);
          box-shadow:
            0 1px 0 rgba(255,255,255,0.1) inset,
            0 18px 35px -10px rgba(0,0,0,0.6),
            0 50px 90px -25px rgba(0,0,0,0.7),
            0 0 60px -15px rgba(52,211,153,0.35);
        }
        .float-glare {
          opacity: var(--glare, 0);
          transition: opacity 0.3s ease;
          background: radial-gradient(
            420px circle at var(--gx, 50%) var(--gy, 50%),
            rgba(255,255,255,0.08),
            transparent 60%
          );
        }

        /* inner cards pop out of the surface on hover */
        .float-card [class*="rounded-lg"] {
          transition: transform 0.3s ease, box-shadow 0.3s ease;
        }
        .float-card [class*="rounded-lg"]:hover {
          transform: translateY(-3px) translateZ(28px);
          box-shadow: 0 14px 28px -10px rgba(0,0,0,0.6);
        }

        @keyframes fs-float {
          0%, 100% { transform: translateY(0); }
          50%      { transform: translateY(-8px); }
        }

        @media (prefers-reduced-motion: reduce) {
          .float-scene { animation: none; }
          .float-card, .float-card * { transition: none !important; }
        }
      `}</style>

      {/* ─── BACKGROUND (matches Home) ─── */}
      <div className="pointer-events-none fixed inset-0 overflow-hidden">
        <video
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          aria-hidden="true"
          tabIndex={-1}
          className="
            absolute inset-0 h-full w-full
            select-none object-cover opacity-[0.45]
          "
        >
          <source src="/background.mp4" type="video/mp4" />
        </video>
        <div className="absolute inset-0 bg-[#05090d]/75" />
        <div
          className="
            absolute inset-0
            [background:radial-gradient(ellipse_at_center,transparent_30%,rgba(3,7,10,0.75)_100%)]
          "
        />
        <div
          className="
            absolute inset-x-0 bottom-0 h-[22%]
            bg-gradient-to-t from-background/95 to-transparent
          "
        />
      </div>

      {/* ─── CONTENT ─── */}
      <PageContainer className="relative z-10 py-12 sm:py-16 lg:py-20">
        <div className="mx-auto max-w-6xl space-y-10">
          {/* ───────────────── HERO ───────────────── */}
          <header className="space-y-6">
            {/* Label badge */}
            <div className="inline-flex items-stretch overflow-hidden rounded-md border border-white/15 bg-black/30 text-[11px]">
              <span className="bg-emerald-400 px-3 py-1.5 font-mono font-bold tracking-wider text-[#05090d]">
                ABOUT
              </span>
              <span className="flex items-center gap-2 px-3 py-1.5 font-medium text-slate-300">
                <BookOpen size={12} />
                Academic Research · CSE · 7th Semester · 2026
              </span>
            </div>

            <div>
              {/* Project Title */}
              <h1 className="text-[2.5rem] font-extrabold leading-[1.05] tracking-[-0.03em] text-white sm:text-[3.5rem] md:text-[4rem] xl:text-[4.5rem]">
                WBSL Bridge
              </h1>

              {/* Academic Title */}
              <p className="mt-5 max-w-3xl text-[15px] leading-relaxed text-slate-300 sm:text-[17px]">
                <span className="font-semibold text-white">WBSL Bridge:</span> Intent-Aware Bidirectional Sign Language Communication for the Deaf Community of West Bengal with Unknown Sign Handling and Community-Driven Growth
              </p>
            </div>

            {/* Quick nav */}
            <nav className="flex flex-wrap gap-x-5 gap-y-2 border-t border-white/[0.08] pt-5 text-[12px] font-medium text-slate-400">
              {[
                ["Problem", "#problem"],
                ["Gaps", "#gaps"],
                ["Solution", "#solution"],
                ["Status", "#status"],
                ["Stack", "#stack"],
                ["Flow", "#flow"],
                ["Communication", "#communication"],
                ["Team", "#team"],
              ].map(([label, href]) => (
                <a
                  key={href}
                  href={href}
                  className="transition-colors hover:text-white"
                >
                  {label}
                </a>
              ))}
              <Link
                href="/"
                className="ml-auto inline-flex items-center gap-1 text-emerald-400 transition-colors hover:text-emerald-300"
              >
                Back to home <ArrowUpRight size={12} />
              </Link>
            </nav>
          </header>

          {/* ───────────────── THE PROBLEM ───────────────── */}
          <Section id="problem">
            <SectionHeader
              icon={AlertTriangle}
              label="Context"
              title="The Verified Technological Void"
              accent="violet"
            />

            <p className="max-w-3xl text-sm leading-relaxed text-slate-300">
              The Deaf community in West Bengal uses WBSL, ISL and BdSL — often
              mixed. An exhaustive search confirmed the following:
            </p>

            <div className="mt-6 grid gap-4 lg:grid-cols-[2fr_1fr]">
              <div className="grid auto-rows-fr grid-cols-1 gap-2 sm:grid-cols-2">
                {[
                  "Zero systems handling continuous signs for WB region",
                  "Zero tools supporting mixed WBSL/ISL/BdSL signing",
                  "Zero WBSL/ISL/BdSL → Bengali translators",
                  "Zero projects from WB universities",
                  "Only resource: 170 Wikisigns entries",
                  "Existing tech targets Bangladesh or Delhi only",
                ].map((item) => (
                  <div
                    key={item}
                    className="
                      flex items-center gap-2.5 rounded-lg
                      border border-white/[0.08] bg-white/[0.02]
                      px-3 py-2.5
                    "
                  >
                    <XCircle
                      size={14}
                      className="shrink-0 text-rose-400/80"
                    />
                    <span className="text-[12.5px] leading-snug text-slate-300">
                      {item}
                    </span>
                  </div>
                ))}
              </div>

              {/* Pull quote */}
              <aside
                className="
                  relative flex flex-col justify-center rounded-lg
                  border-l-2 border-emerald-400/40
                  bg-emerald-400/[0.04] p-4
                "
              >
                <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-emerald-400">
                  Key finding
                </div>
                <p className="mt-2 text-[12.5px] leading-relaxed text-slate-200">
                  Every existing &ldquo;Bengali Sign Language&rdquo; project
                  originates from Bangladesh and targets Bangladesh BdSL — a
                  linguistically separate sign language — not the WBSL, ISL or BdSL
                  varieties actually used in West Bengal, India.
                </p>
              </aside>
            </div>
          </Section>

          {/* ───────────────── RESEARCH GAPS ───────────────── */}
          <Section id="gaps">
            <SectionHeader
              icon={HelpCircle}
              label="Research"
              title="Verified Research Gaps"
              accent="violet"
            />
            <p className="mb-5 max-w-3xl text-sm text-slate-300">
              18 gaps identified through exhaustive literature review. 14 remain
              completely open.
            </p>

            <div className="grid auto-rows-fr gap-2.5 sm:grid-cols-2">
              {gaps.map((gap) => (
                <div
                  key={gap.id}
                  className="
                    group flex items-start gap-3
                    rounded-lg border border-white/[0.08]
                    bg-white/[0.02] p-3.5
                    transition-colors hover:border-violet-400/30
                    hover:bg-white/[0.04]
                  "
                >
                  <span
                    className="
                      shrink-0 rounded border border-violet-400/25
                      bg-violet-400/10 px-1.5 py-0.5
                      font-mono text-[10px] font-bold text-violet-300
                    "
                  >
                    {gap.id}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2">
                      <span className="truncate text-[13px] font-semibold text-slate-100">
                        {gap.label}
                      </span>
                      <span
                        className={`
                          shrink-0 rounded px-1.5 py-0.5
                          text-[9px] font-mono font-bold uppercase tracking-wider
                          ${
                            gap.status === "VERIFIED"
                              ? "bg-emerald-400/10 text-emerald-300"
                              : "bg-amber-400/10 text-amber-300"
                          }
                        `}
                      >
                        {gap.status}
                      </span>
                    </div>
                    <p className="mt-1 text-[12px] leading-relaxed text-slate-400">
                      {gap.detail}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </Section>

          {/* ───────────────── SOLUTION ───────────────── */}
          <Section id="solution">
            <SectionHeader
              icon={Lightbulb}
              label="Our Answer"
              title="The Solution: WBSL Bridge"
              accent="emerald"
            />
            <p className="mb-5 max-w-3xl text-sm leading-relaxed text-slate-300">
              WBSL Bridge closes these gaps with a low-resource, CPU-only,
              offline-capable system that works in both directions between sign
              and Bengali.
            </p>

            <div className="grid auto-rows-fr gap-3 sm:grid-cols-2">
              {solution.map((item, i) => (
                <div
                  key={item.title}
                  className={`flex flex-col justify-center rounded-lg border p-4 ${solutionAccent[item.accent]}`}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className={`h-1.5 w-1.5 rounded-full ${solutionDot[item.accent]}`}
                    />
                    <span className="text-[11px] font-mono font-bold text-slate-400">
                      0{i + 1}
                    </span>
                    <span className="text-[13px] font-semibold text-slate-100">
                      {item.title}
                    </span>
                  </div>
                  <p className="mt-2 text-[12px] leading-relaxed text-slate-400">
                    {item.desc}
                  </p>
                </div>
              ))}
            </div>
          </Section>

          {/* ───────────────── STATUS + ROADMAP (equal columns, equal heights) ───────────────── */}
          <div
            id="status"
            className="grid items-stretch gap-6 lg:grid-cols-2"
          >
            {/* Current status */}
            <Section>
              <SectionHeader
                icon={CheckCircle2}
                label="Shipped"
                title="Current Implementation Status"
                accent="emerald"
              />
              <ul className="flex flex-1 flex-col gap-2">
                {currentStatus.map((item) => (
                  <li
                    key={item.label}
                    className="
                      group flex flex-1 items-start gap-3
                      rounded-lg border border-white/[0.08]
                      bg-white/[0.02] px-3.5 py-3
                      transition-colors hover:border-emerald-400/30
                      hover:bg-white/[0.04]
                    "
                  >
                    <span
                      className="
                        mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center
                        rounded-full bg-emerald-400/15 text-emerald-400
                      "
                    >
                      <CheckCircle2 size={12} />
                    </span>
                    <div className="min-w-0 flex-1">
                      <div className="text-[13px] font-semibold text-slate-100">
                        {item.label}
                      </div>
                      <div className="mt-0.5 text-[12px] leading-relaxed text-slate-400">
                        {item.desc}
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            </Section>

            {/* Roadmap */}
            <Section>
              <SectionHeader
                icon={ArrowRight}
                label="Progress"
                title="Roadmap"
                accent="sky"
              />
              <ol className="relative flex flex-1 flex-col gap-3 border-l border-white/[0.08] pl-5">
                {roadmap.map((item) => (
                  <li key={item.label} className="relative flex flex-1 flex-col">
                    {/* Timeline dot */}
                    <span
                      className={`
                        absolute -left-[27px] top-4
                        flex h-4 w-4 items-center justify-center
                        rounded-full border-2 border-background
                        ${roadmapDot[item.status]}
                      `}
                    />
                    <div
                      className={`
                        flex flex-1 flex-col justify-center rounded-lg border px-3.5 py-3
                        ${roadmapCard[item.status]}
                      `}
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-[13px] font-semibold text-slate-100">
                          {item.label}
                        </span>
                        {item.status === "active" && (
                          <span className="ml-auto rounded border border-sky-400/30 bg-sky-400/10 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider text-sky-300">
                            Active
                          </span>
                        )}
                        {item.status === "done" && (
                          <span className="ml-auto rounded border border-emerald-400/30 bg-emerald-400/10 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider text-emerald-300">
                            Done
                          </span>
                        )}
                      </div>
                      <p className="mt-1 text-[12px] leading-relaxed text-slate-400">
                        {item.desc}
                      </p>
                    </div>
                  </li>
                ))}
              </ol>
            </Section>
          </div>

          {/* ───────────────── TECH STACK ───────────────── */}
          <Section id="stack">
            <SectionHeader
              icon={Cpu}
              label="Engineering"
              title="Technology Stack"
              accent="emerald"
            />

            <div className="overflow-hidden rounded-lg border border-white/[0.08]">
              {techStack.map((row, i) => (
                <div
                  key={row.category}
                  className={`
                    flex flex-col gap-1 px-4 py-3
                    sm:flex-row sm:items-center sm:gap-6
                    ${i % 2 === 0 ? "bg-white/[0.02]" : "bg-white/[0.04]"}
                    border-b border-white/[0.06] last:border-b-0
                  `}
                >
                  <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-400 sm:w-28 sm:shrink-0">
                    {row.category}
                  </span>
                  <span className="font-mono text-[12px] text-slate-300">
                    {row.items}
                  </span>
                </div>
              ))}
            </div>

            <p className="mt-4 text-[11.5px] font-mono text-slate-500">
              Recognition runs locally with CPU inference. LLM and premium speech
              services depend on the provider configured in .env; offline use
              requires the corresponding local models.
            </p>
          </Section>

          {/* ───────────────── SYSTEM FLOW + FUTURE PLAN ───────────────── */}
          <div className="grid items-stretch gap-6 lg:grid-cols-2">
            {/* Flow and bidirectional communication */}
            <Section id="flow">
              <SectionHeader
                icon={ArrowRight}
                label="Flow"
                title="End-to-End System Flow"
                accent="emerald"
              />

              <div id="communication" className="mt-1">
                <h3 className="text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400">
                  Bidirectional Communication
                </h3>
                <p className="mt-2 text-[12px] leading-relaxed text-slate-400">
                  These are two separate user-selected workflows, not a
                  simultaneous full-duplex conversation.
                </p>
              </div>

              <div className="mt-4 grid flex-1 gap-3">
                <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.04] p-4">
                  <div className="flex items-center gap-2">
                    <ArrowRight size={14} className="text-emerald-400" />
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-emerald-300">
                      Sign → Bengali
                    </span>
                  </div>
                  <ol className="mt-3 space-y-2 text-[12px] leading-relaxed text-slate-300">
                    <li>
                      <span className="font-semibold text-slate-100">1. Capture:</span>{" "}
                      A webcam or linked phone supplies the signing video. MediaPipe
                      runs in the browser worker or backend, depending on stream mode.
                    </li>
                    <li>
                      <span className="font-semibold text-slate-100">2. Prepare:</span>{" "}
                      Landmarks are normalized to the signer&apos;s shoulders and
                      converted into 98-value frames; span detection forms
                      64-frame recognition clips.
                    </li>
                    <li>
                      <span className="font-semibold text-slate-100">3. Recognize:</span>{" "}
                      The active BiLSTM ONNX model and multi-view DTW hybrid rank
                      signs and return gloss predictions with confidence.
                    </li>
                    <li>
                      <span className="font-semibold text-slate-100">4. Translate:</span>{" "}
                      When translation is requested, the recognized gloss sequence
                      and available emotion context are sent to streamed Bengali
                      generation using the configured AI mode.
                    </li>
                    <li>
                      <span className="font-semibold text-slate-100">5. Respond:</span>{" "}
                      Bengali text appears in the interface and can be spoken using
                      the selected TTS engine.
                    </li>
                  </ol>
                </div>

                <div className="rounded-lg border border-blue-400/20 bg-blue-400/[0.04] p-4">
                  <div className="flex items-center gap-2">
                    <ArrowRight size={14} className="text-blue-400" />
                    <span className="text-[11px] font-mono font-bold uppercase tracking-wider text-blue-300">
                      Bengali → Sign · Translation and sign learning
                    </span>
                  </div>
                  <ol className="mt-3 space-y-2 text-[12px] leading-relaxed text-slate-300">
                    <li>
                      <span className="font-semibold text-slate-100">1. Provide input:</span>{" "}
                      Type Bengali text, or record speech; speech is transcribed
                      before sign generation.
                    </li>
                    <li>
                      <span className="font-semibold text-slate-100">2. Plan signs:</span>{" "}
                      Use active-vocabulary matching or the optional LLM gloss
                      planner. Unsupported concepts are reported instead of
                      being presented as supported signs.
                    </li>
                    <li>
                      <span className="font-semibold text-slate-100">3. Play:</span>{" "}
                      The app loads available landmark sequences for the resulting
                      glosses, joins them, and animates the sequence with the 3D
                      avatar.
                    </li>
                  </ol>
                  <p className="mt-3 text-[12px] leading-relaxed text-slate-300">
                    The dedicated Learn Signs mode is also available without
                    entering a sentence: search the active vocabulary, select a
                    sign, and preview it directly on the avatar.
                  </p>
                  <Link
                    href="/text-to-sign"
                    className="mt-3 inline-flex items-center gap-1 text-[12px] font-semibold text-blue-300 transition-colors hover:text-blue-200"
                  >
                    Open Text → Sign and Learn Signs <ArrowUpRight size={12} />
                  </Link>
                </div>
              </div>
            </Section>

            {/* Future plan */}
            <Section>
              <SectionHeader
                icon={Rocket}
                label="Future"
                title="Future Plan"
                accent="sky"
                badge="Coming shortly"
              />

              <div className="flex flex-1 flex-col gap-3">
                {futurePlan.map((item) => (
                  <div
                    key={item.title}
                    className={`flex flex-1 flex-col justify-center rounded-lg border p-4 ${futureAccent[item.accent]}`}
                  >
                    <div className="flex items-center gap-2">
                      <item.icon size={14} />
                      <span className="text-[13px] font-semibold text-slate-100">
                        {item.title}
                      </span>
                      <span className="ml-auto rounded border border-amber-400/30 bg-amber-400/10 px-1.5 py-0.5 text-[9px] font-mono font-bold uppercase tracking-wider text-amber-300">
                        Soon
                      </span>
                    </div>
                    <p className="mt-2 text-[12px] leading-relaxed text-slate-400">
                      {item.desc}
                    </p>
                  </div>
                ))}
              </div>

              <div
                className="
                  mt-4 flex items-center gap-2 rounded-lg
                  border border-white/[0.08] bg-white/[0.02]
                  px-3 py-2.5
                "
              >
                <Lock size={13} className="shrink-0 text-sky-400" />
                <span className="font-mono text-[11px] text-slate-400">
                  AUTOMATE · ANALYSE · EXPLAIN · SIMULATE · EVIDENCE · HUMAN
                  DECIDES
                </span>
              </div>
            </Section>
          </div>

          {/* ───────────────── TEAM ───────────────── */}
          <Section id="team">
            <SectionHeader
              icon={Users}
              label="People"
              title="Project Research Team"
              accent="emerald"
            />

            <div className="grid auto-rows-fr gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                {
                  name: "Sabir Ali Mondal",
                  roll: "34900123032",
                  role: "Project Lead & System Developer",
                  explanation: "Architected and built the complete system",
                },
                {
                  name: "Koushaki Singha",
                  roll: "34900124074",
                  role: "Dataset Building",
                  explanation: "Building the first WBSL dataset in West Bengal",
                },
                {
                  name: "Monirul Halder",
                  roll: "34900123021",
                  role: "Dataset Building",
                  explanation: "Building the first WBSL dataset in West Bengal",
                },
                {
                  name: "Firdos Shakih",
                  roll: "34900123011",
                  role: "Dataset Building",
                  explanation: "Building the first WBSL dataset in West Bengal",
                },
              ].map((m) => (
                <div
                  key={m.name}
                  className="
                    relative h-full overflow-hidden rounded-xl
                    border border-white/[0.08]
                    bg-white/[0.02] p-5
                  "
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-[13px] font-semibold text-slate-100">
                        {m.name}
                      </div>
                      <div className="mt-1.5">
                        <div className="text-[10px] font-mono font-bold uppercase tracking-wider text-slate-400">
                          {m.role}
                        </div>
                        <div className="mt-0.5 text-[11px] leading-snug text-slate-500">
                          {m.explanation}
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0 font-mono text-[10px] text-slate-500">
                      {m.roll}
                    </span>
                  </div>
                </div>
              ))}
            </div>

            {/* Mentor strip */}
            <div
              className="
                mt-4 flex flex-col gap-2 rounded-lg
                border border-white/[0.08] bg-white/[0.02]
                p-4 sm:flex-row sm:items-center sm:justify-between
              "
            >
              <div>
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  Mentor
                </span>
                <div className="text-[13px] font-semibold text-slate-100">
                  Prof. Prabir Kr. Naskar
                </div>
              </div>
              <div className="sm:text-right">
                <span className="text-[10px] font-mono uppercase tracking-wider text-slate-500">
                  Department
                </span>
                <div className="text-[13px] text-slate-300">
                  CSE, Cooch Behar Government Engineering College
                </div>
              </div>
            </div>
          </Section>

          {/* ───────────────── SCOPE / FOOTER ───────────────── */}
          <Section>
            <div className="mb-3 text-[11px] font-mono font-bold uppercase tracking-wider text-slate-400">
              Scope
            </div>
            <p className="max-w-4xl text-[13px] leading-relaxed text-slate-300">
              WBSL Bridge does not attempt to replicate the scale of Google
              DeepMind&rsquo;s SL2T (100,000+ hours, ASL → English, Pixel 11).
              It investigates whether the architectural principles demonstrated
              at high-resource scale can be adapted to a severely low-resource,
              linguistically distinct, regionally specific sign language
              ecosystem (WBSL, ISL, BdSL) with Bengali-language output,
              budget-device deployment and bidirectional communication — none
              of which currently exists.
            </p>

            <div className="mt-5 flex items-center justify-between border-t border-white/[0.08] pt-4">
              <Link
                href="/"
                className="
                  inline-flex items-center gap-1.5 text-[12px]
                  font-medium text-emerald-400
                  transition-colors hover:text-emerald-300
                "
              >
                <ArrowUpRight size={13} /> Back to home
              </Link>
              <span className="font-mono text-[10px] text-slate-500">
                WBSL BRIDGE · 2026
              </span>
            </div>
          </Section>
        </div>
      </PageContainer>
    </main>
  );
}