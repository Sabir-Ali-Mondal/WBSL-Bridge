"use client";

import React, { useState, useEffect, useRef } from "react";
import { CameraFramingGuide } from "@/components/camera/CameraFramingGuide";

import { HolisticSkeletonOverlay } from "@/components/camera/HolisticSkeletonOverlay";
import { V2DebugPanel } from "@/components/camera/V2DebugPanel";
import { live, setLive, emitResult, resetLive } from "@/lib/liveStore";
import { SIGN_DETECTION_CONFIG } from "@/lib/sign_detection_config";
import {
  evaluateSignBoundary,
  getSignEndDeadline,
  hasMeaningfulSignMovement,
  isSignLongEnoughForRecognition,
  isRecognitionSessionCurrent,
} from "@/lib/signDetectionRules";
import { SERVER_CONFIG } from "@/lib/server-config";
import {
  CameraOff,
  Volume2,
  Trash2,
  Loader2,
  ArrowLeft,
  Plus,
  ChevronDown,
  ChevronUp,
  ShieldAlert,
  SlidersHorizontal,
  NotebookPen,
  Monitor,
  ScanFace,
  Smartphone,
  QrCode,
  RefreshCw,
  X,
  Square,
  Circle,
} from "lucide-react";
import { toast } from "sonner";
import axios from "axios";
import { QRCodeSVG } from "qrcode.react";
import {
  ConversationNotesModal,
  type ConversationEntry,
} from "@/components/notes/ConversationNotesModal";
import { BackendStatus } from "@/components/status/BackendStatus";

const API_BASE = SERVER_CONFIG.apiOrigin;
const WS_BASE = SERVER_CONFIG.wsBaseUrl;
const NOTES_STORAGE_KEY = "wbsl-conversation-notes";
const JPEG_QUALITY = 0.95;
const LIVE_UI_FLUSH_MS = 100;
const BROWSER_EMOTION_JPEG_QUALITY = 0.82;

interface Prediction {
  detected: boolean;
  label: string;
  confidence: number;
  top5: { label: string; confidence: number }[];
  emotion?: EmotionResult | null;
  flag?: string;
  low?: boolean;
  note?: string;
  dtw_active?: boolean;
  tta_stability?: number;
}

type CameraSource = "pc" | "phone";
type ExtractionMode = "server" | "browser";
const BROWSER_EMOTION_INTERVAL_SECONDS = 5;

function hasHandTrackingChanged(
  anchor: readonly number[],
  current: readonly number[],
): boolean {
  return anchor[95] !== current[95] || anchor[96] !== current[96];
}

type BrowserWorkerResponse =
  | {
      type: "ready";
      provider: "GPU" | "CPU";
      handRescueWarning?: string;
    }
  | { type: "closed" }
  | {
      type: "warning";
      feature: "hand-recovery" | "image-enhancement";
      message: string;
    }
  | {
      type: "frame";
      seq: number;
      captureTime: number;
      maxSpanS: number;
      width: number;
      height: number;
      poseCount: number;
      leftCount: number;
      rightCount: number;
      faceCount: number;
      rawLeftCount: number;
      rawRightCount: number;
      inferenceMs: number;
      landmarks: ArrayBuffer;
      rawLandmarks: ArrayBuffer;
      features: number[];
    }
  | { type: "error"; message: string; fatal: boolean };

interface BrowserRawLandmarkFrame {
  width: number;
  height: number;
  pose: number[][] | null;
  left_hand: number[][] | null;
  right_hand: number[][] | null;
  face: number[][] | null;
}

function unpackBrowserRawFrame(
  message: Extract<BrowserWorkerResponse, { type: "frame" }>,
): BrowserRawLandmarkFrame {
  const values = new Float32Array(message.rawLandmarks);
  const readGroup = (
    firstPoint: number,
    count: number,
    expectedCount: number,
    dimensions: number,
  ): number[][] | null => {
    if (count !== expectedCount) return null;
    const points: number[][] = [];
    for (let point = 0; point < expectedCount; point++) {
      const start = (firstPoint + point) * 5;
      const coordinates = Array.from(
        values.subarray(start, start + dimensions),
      );
      if (!coordinates.every(Number.isFinite)) return null;
      points.push(coordinates);
    }
    return points;
  };

  return {
    width: message.width,
    height: message.height,
    pose: readGroup(0, message.poseCount, 8, 4),
    left_hand: readGroup(8, message.rawLeftCount, 21, 3),
    right_hand: readGroup(29, message.rawRightCount, 21, 3),
    face: readGroup(50, message.faceCount, 21, 3),
  };
}

interface PhoneLink {
  url: string;
  room: string;
  temporary?: boolean;
  ip: string;
  port: number;
}

interface EmotionResultShape {
  dominant: string;
  confidence: number;
  scores: Record<string, number>;
}

type EmotionResult = EmotionResultShape;

function summarizeEmotionCounts(
  counts: Record<string, number>
): EmotionResult | null {
  const total = Object.values(counts).reduce((sum, count) => sum + count, 0);
  if (!total) return null;
  const scores = Object.fromEntries(
    Object.entries(counts).map(([name, count]) => [name, count / total])
  );
  const [dominant, confidence] = Object.entries(counts).sort(
    (left, right) => right[1] - left[1]
  )[0];
  return { dominant, confidence: confidence / total, scores };
}

interface DetectedSign {
  gloss: string;
}

interface StreamResult {
  ready: boolean;
  type?: string;
  label?: string;
  confidence?: number;
  margin?: number;
  emotion?: EmotionResult | null;
  detail?: string;
  buffered?: number;
  state?: string;
  hands_detected?: number;
  top3?: { label: string; confidence: number }[];
  flag?: string;
  low?: boolean;
  note?: string;
  dtw_active?: boolean;
  tta_stability?: number;
  infer_ms?: number;
  r_best?: number | null;
  debug?: any;
  raised?: boolean;
  face_ok?: boolean;
  hands_visible?: number;
  hands_raised?: number;
  rec_s?: number;
  rec_n?: number;
  awaiting_release?: boolean;
  seq?: number;
  process_fps?: number;
  dropped_frames?: number;
  profile?: Record<string, number>;
  skeleton?: any;
  emotion_fresh?: boolean;
  emotion_status?: string;
}

interface CatalogSign {
  label: string;
  bengali_meaning?: string;
  stock_translation?: string | null;
}

function normalizeGlossKey(gloss: string): string {
  return gloss.trim().replace(/[\s_-]+/g, "_").toUpperCase();
}

const floatPanelCls =
  "rounded-2xl bg-[#0C0D10]/85 backdrop-blur-xl shadow-2xl";
const insetCls = "rounded-xl bg-black/35";
const softPillBtn =
  "inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:bg-white/10 hover:text-text-primary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";
const segCls = "flex rounded-lg bg-black/40 p-1";
const segBtnCls = "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors";
const segActiveCls = "bg-white/10 text-text-primary";
const segIdleCls = "text-text-muted hover:text-text-secondary";

const EMOTION_ORDER = [
  "happy",
  "sad",
  "angry",
  "fear",
  "surprise",
  "disgust",
  "neutral",
];

const EMOTION_BADGE_CLASSES: Record<string, string> = {
  happy: "border-amber-300/25 bg-[#111318] text-amber-200",
  sad: "border-sky-300/25 bg-[#111318] text-sky-200",
  angry: "border-rose-300/25 bg-[#111318] text-rose-200",
  fear: "border-violet-300/25 bg-[#111318] text-violet-200",
  surprise: "border-cyan-300/25 bg-[#111318] text-cyan-200",
  disgust: "border-lime-300/25 bg-[#111318] text-lime-200",
  neutral: "border-slate-300/20 bg-[#111318] text-slate-200",
};

const EMOTION_FACE_EMOJIS: Record<string, string> = {
  happy: "😄",
  sad: "😢",
  angry: "😠",
  fear: "😨",
  surprise: "😲",
  disgust: "🤢",
  neutral: "😐",
};

// Normalize gloss labels for TTS: GOOD_MORNING -> "good morning"
function normalizeGlossSpeech(gloss: string): string {
  return gloss.replace(/[_-]+/g, " ").replace(/\s+/g, " ").trim();
}

function formatGlossLabel(gloss: string): string {
  return normalizeGlossSpeech(gloss)
    .toLowerCase()
    .replace(/^[a-z]/, (letter) => letter.toUpperCase());
}

function emotionScore(
  scores: Record<string, number> | undefined,
  name: string
) {
  if (!scores) return 0;
  const key = Object.keys(scores).find((k) => k.toLowerCase() === name);
  return key ? scores[key] : 0;
}

export default function SignToTextPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wsRef = useRef<WebSocket | null>(null);
  const browserWorkerRef = useRef<Worker | null>(null);
  const extractionModeRef = useRef<ExtractionMode>("browser");
  const browserWorkerBusyRef = useRef(false);
  const browserWorkerReadyRef = useRef(false);
  const browserWorkerGenerationRef = useRef(0);
  const wsReconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsReconnectAttemptRef = useRef(0);
  const cameraActiveRef = useRef(false);
  const cameraStartGenerationRef = useRef(0);
  const pendingFramesRef = useRef(0);
  const frameSeqRef = useRef(0);
  const frameSentAtRef = useRef(new Map<number, number>());
  const profileSamplesRef = useRef<Record<string, number>[]>([]);
  const lastWsMsgAtRef = useRef(0);
  const lastHttpResultAtRef = useRef(0);
  const httpResultEmaSecondsRef = useRef(0.05);
  const browserEmotionInFlightRef = useRef(false);
  const lastBrowserEmotionAtRef = useRef(0);
  const emotionAvailableRef = useRef(true);
  const lastVideoTimeRef = useRef(-1);
  const lastCaptureAtRef = useRef(0);
  const captureEmaDtRef = useRef(1 / 30);
  const isProcessingRef = useRef(false);
  const historyScrollRef = useRef<HTMLDivElement | null>(null);
  const bengaliScrollRef = useRef<HTMLDivElement | null>(null);
  const liveUiRef = useRef<{
    buffered: number;
    hands: number;
    fps: number;
  } | null>(null);
  const lastStateRef = useRef("IDLE");
  const realtimeRawFramesRef = useRef<BrowserRawLandmarkFrame[]>([]);
  const realtimeRawFrameIndexRef = useRef(0);
  const realtimeRawFrameStrideRef = useRef(1);
  const realtimeRecordingStartRef = useRef<number | null>(null);
  const realtimeLastFeatureRef = useRef<number[] | null>(null);
  const realtimeLastMovementAtRef = useRef(0);
  const realtimeRaisedConfirmRef = useRef(0);
  const realtimeLowerConfirmRef = useRef(0);
  const realtimeNeedLowerRef = useRef(false);
  const realtimeTrackingLostAtRef = useRef<number | null>(null);
  const realtimeSignCounterRef = useRef(0);
  const realtimeRecognitionQueueRef = useRef<Promise<void>>(Promise.resolve());
  const realtimeRecognitionAbortControllerRef =
    useRef<AbortController | null>(null);

  const recordProfileSample = (profile: Record<string, number>) => {
    profileSamplesRef.current.push(profile);
    if (profileSamplesRef.current.length < 60) return;

    const samples = profileSamplesRef.current;
    const keys = new Set(samples.flatMap((sample) => Object.keys(sample)));
    const summary: Record<string, { mean: number; p95: number }> = {};
    for (const key of keys) {
      const values = samples
        .map((sample) => sample[key])
        .filter((value): value is number => Number.isFinite(value))
        .sort((left, right) => left - right);
      if (!values.length) continue;
      summary[key] = {
        mean: Number(
          (values.reduce((sum, value) => sum + value, 0) / values.length).toFixed(2)
        ),
        p95: Number(values[Math.ceil(values.length * 0.95) - 1].toFixed(2)),
      };
    }
    console.info(
      `[Sign-to-Text] ${extractionModeRef.current} mode: last 60 processed-frame profile`,
      summary,
    );
    profileSamplesRef.current = [];
  };

  const sessionIdRef = useRef<string>(
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : "pending-session"
  );

  const newSessionId = () =>
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;

  // Phone camera state
  const [cameraSource, setCameraSource] = useState<CameraSource>("pc");
  const cameraSourceRef = useRef<CameraSource>("pc");
  const [videoDevices, setVideoDevices] = useState<MediaDeviceInfo[]>([]);
  const [deviceId, setDeviceId] = useState("");
  const deviceIdRef = useRef("");
  const [videoMirrored, setVideoMirrored] = useState(true);
  const [phoneLink, setPhoneLink] = useState<PhoneLink | null>(null);
  const [phoneStatus, setPhoneStatus] = useState("idle");
  const [showQr, setShowQr] = useState(false);
  const [certNeeded, setCertNeeded] = useState(false);
  const phoneSigRef = useRef<WebSocket | null>(null);
  const phonePcRef = useRef<RTCPeerConnection | null>(null);
  const phoneStreamCancelRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    sessionIdRef.current = newSessionId();
  }, []);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [showOptions, setShowOptions] = useState(false);
  const [prediction, setPrediction] = useState<Prediction | null>(null);
  const [detectedHistory, setDetectedHistory] = useState<DetectedSign[]>([]);
  const [, setIsProcessing] = useState(false);
  const [backendOnline, setBackendOnline] = useState(false);
  const [handsDetected, setHandsDetected] = useState(0);

  const [, setLivePrediction] = useState<{
    label: string;
    confidence: number;
    margin: number;
  } | null>(null);

  const [liveSpeak, setLiveSpeak] = useState(true);
  const liveSpeakRef = useRef(true);
  const liveAudioRef = useRef<HTMLAudioElement | null>(null);
  const liveSpeakSeqRef = useRef(0);
  const mainAudioRef = useRef<HTMLAudioElement | null>(null);
  const [autoDetect, setAutoDetect] = useState(true);
  const autoDetectRef = useRef(autoDetect);
  const [streamState, setStreamState] = useState("IDLE");
  const [recognitionNotice, setRecognitionNotice] = useState<string | null>(
    null
  );
  const [catalog, setCatalog] = useState<CatalogSign[]>([]);
  const [stockTranslations, setStockTranslations] = useState<Record<string, string>>({});
  const [wordSearchOpen, setWordSearchOpen] = useState(false);
  const [wordQuery, setWordQuery] = useState("");
  const [wordHighlightIdx, setWordHighlightIdx] = useState(0);
  const wordPickerRef = useRef<HTMLDivElement | null>(null);
  const wordInputRef = useRef<HTMLInputElement | null>(null);
  const [emotion, setEmotion] = useState<EmotionResult | null>(null);
  const [emotionAvailable, setEmotionAvailable] = useState(true);
  const [emotionCounts, setEmotionCounts] = useState<Record<string, number>>(
    {}
  );
  const emotionCountsRef = useRef<Record<string, number>>({});
  const emotionCollectionActiveRef = useRef(false);
  const emotionSummary = summarizeEmotionCounts(emotionCounts);
  const panelEmotion = emotionSummary?.dominant ?? emotion?.dominant ?? "neutral";
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.30);
  const confidenceThresholdRef = useRef(confidenceThreshold);
  const [timeThreshold, setTimeThreshold] = useState(
    SIGN_DETECTION_CONFIG.END.INACTIVITY_TIMEOUT_DEFAULT_MS / 1000,
  );
  const timeThresholdRef = useRef(timeThreshold);

  const [buffered, setBuffered] = useState(0);
  const [captureFps, setCaptureFps] = useState(0);
  const [, setProcessFps] = useState(0);
  const [hudView, setHudView] = useState<"simple" | "detailed">("simple");

  const [bengaliOutput, setBengaliOutput] = useState("");
  const hasBengaliOutput = Boolean(bengaliOutput.trim());
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [voiceGender, setVoiceGender] = useState<"female" | "male">("female");
  const voiceGenderRef = useRef<"female" | "male">(voiceGender);
  const [standardTtsLabel, setStandardTtsLabel] = useState<string>("BanglaTTS");
  const [ttsEngine, setTtsEngine] = useState<"free" | "elevenlabs">("free");
  const [ttsSettingsOpen, setTtsSettingsOpen] = useState(false);
  const [showTtsPremiumModal, setShowTtsPremiumModal] = useState(false);
  const [contract, setContract] = useState<{
    frames: number;
    feature_width?: number | null;
  }>({
    frames: 64,
    feature_width: 98,
  });

  // Conversation Notes state
  const [showNotes, setShowNotes] = useState(false);
  const [notesRecording, setNotesRecording] = useState(false);
  const [notesEntries, setNotesEntries] = useState<ConversationEntry[]>(
    () => {
      if (typeof window === "undefined") return [];
      try {
        const raw = window.localStorage.getItem(NOTES_STORAGE_KEY);
        return raw ? (JSON.parse(raw) as ConversationEntry[]) : [];
      } catch {
        return [];
      }
    }
  );
  const notesRecordingRef = useRef(notesRecording);
  const notesRecordNumberRef = useRef(0);
  const detectedHistoryRef = useRef<DetectedSign[]>([]);
  const lastSentGlossRef = useRef("");

  useEffect(() => {
    notesRecordingRef.current = notesRecording;
  }, [notesRecording]);

  useEffect(() => {
    detectedHistoryRef.current = detectedHistory;
  }, [detectedHistory]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(
        NOTES_STORAGE_KEY,
        JSON.stringify(notesEntries)
      );
    } catch {
      // storage full / unavailable — ignore
    }
  }, [notesEntries]);

  useEffect(() => {
    autoDetectRef.current = autoDetect;
  }, [autoDetect]);
  useEffect(() => {
    voiceGenderRef.current = voiceGender;
  }, [voiceGender]);
  useEffect(() => {
    liveSpeakRef.current = liveSpeak;
    if (!liveSpeak) {
      liveSpeakSeqRef.current += 1;
      if (liveAudioRef.current) {
        liveAudioRef.current.pause();
        liveAudioRef.current.currentTime = 0;
        liveAudioRef.current = null;
      }
    }
  }, [liveSpeak]);
  useEffect(() => {
    return () => {
      if (liveAudioRef.current) {
        liveAudioRef.current.pause();
        liveAudioRef.current = null;
      }
      if (mainAudioRef.current) {
        mainAudioRef.current.pause();
        mainAudioRef.current = null;
      }
    };
  }, []);
  useEffect(() => {
    confidenceThresholdRef.current = confidenceThreshold;
  }, [confidenceThreshold]);
  useEffect(() => {
    timeThresholdRef.current = timeThreshold;
  }, [timeThreshold]);
  useEffect(() => {
    const containers = [
      historyScrollRef.current,
      bengaliScrollRef.current,
    ].filter((container): container is HTMLDivElement => container !== null);
    const cleanups = containers.map((container) => {
      const handleWheel = (event: WheelEvent) => {
        const maxScroll = container.scrollWidth - container.clientWidth;
        if (maxScroll <= 0) return;

        const delta =
          Math.abs(event.deltaX) > Math.abs(event.deltaY)
            ? event.deltaX
            : event.deltaY;
        const nextScrollLeft = Math.max(
          0,
          Math.min(maxScroll, container.scrollLeft + delta),
        );
        if (nextScrollLeft !== container.scrollLeft) {
          event.preventDefault();
          container.scrollLeft = nextScrollLeft;
        }
      };

      container.addEventListener("wheel", handleWheel, { passive: false });
      return () => container.removeEventListener("wheel", handleWheel);
    });
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [hasBengaliOutput]);
  useEffect(() => {
    if (historyScrollRef.current) {
      historyScrollRef.current.scrollTo({
        left: historyScrollRef.current.scrollWidth,
        behavior: "smooth",
      });
    }
  }, [detectedHistory.length]);

  useEffect(() => {
    if (bengaliScrollRef.current && bengaliOutput) {
      bengaliScrollRef.current.scrollTo({
        left: bengaliScrollRef.current.scrollWidth,
        behavior: "smooth",
      });
    }
  }, [bengaliOutput]);

  useEffect(() => {
    const id = setInterval(() => {
      const u = liveUiRef.current;
      if (!u) return;
      liveUiRef.current = null;
      setBuffered(u.buffered);
      setHandsDetected(u.hands);
      if (u.fps) setProcessFps(u.fps);
    }, LIVE_UI_FLUSH_MS);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;

    axios
      .get(`${API_BASE}/api/system/health`)
      .then((res) => {
        if (cancelled) return;
        setBackendOnline(true);
        emotionAvailableRef.current = !!res.data.emotion_available;
        setEmotionAvailable(emotionAvailableRef.current);
        if (res.data.contract) {
          setContract(res.data.contract);
        }
        if (res.data.tts_mode === "online") {
          setStandardTtsLabel("Edge TTS");
        } else if (res.data.tts_mode === "local") {
          setStandardTtsLabel("BanglaTTS");
        } else if (res.data.tts_mode_error) {
          setStandardTtsLabel("TTS Config Error");
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBackendOnline(false);
          setCertNeeded(true);
        }
      });

    axios
      .get(`${API_BASE}/api/tts/voices`)
      .then((res) => {
        if (cancelled) return;
        if (res.data.tts_mode === "online") {
          setStandardTtsLabel("Edge TTS");
        } else if (res.data.tts_mode === "local") {
          setStandardTtsLabel("BanglaTTS");
        } else if (res.data.tts_mode_error) {
          setStandardTtsLabel("TTS Config Error");
        }
      })
      .catch(() => { });

    axios
      .get(`${API_BASE}/api/coverage`)
      .then((res) => {
        if (cancelled) return;
        const rawItems: Array<{
          label: string;
          bengali?: string;
          stock_translation?: string | null;
        }> = res.data.items ?? [];
        const stockMap: Record<string, string> = {};
        const items: CatalogSign[] = rawItems.map((item) => {
          const stock =
            typeof item.stock_translation === "string" && item.stock_translation.trim()
              ? item.stock_translation.trim()
              : null;
          if (stock) {
            stockMap[normalizeGlossKey(item.label)] = stock;
          }
          return {
            label: item.label,
            stock_translation: stock,
            bengali_meaning: stock ?? undefined,
          };
        });
        setStockTranslations(stockMap);
        setCatalog(items);
      })
      .catch(() => { });

    return () => {
      cancelled = true;
    };
  }, []);

  const stopBrowserWorker = () => {
    browserWorkerGenerationRef.current += 1;
    const worker = browserWorkerRef.current;
    browserWorkerRef.current = null;
    browserWorkerReadyRef.current = false;
    browserWorkerBusyRef.current = false;
    if (worker) {
      worker.postMessage({ type: "close" });
    }
  };

  const abortRealtimeRecognition = () => {
    const controller = realtimeRecognitionAbortControllerRef.current;
    realtimeRecognitionAbortControllerRef.current = null;
    controller?.abort();
  };

  const submitRealtimeSign = (
    frames: BrowserRawLandmarkFrame[],
    duration: number,
  ) => {
    if (
      frames.length <
      SIGN_DETECTION_CONFIG.RECORDING.MIN_VALID_LANDMARK_FRAMES
    ) {
      return;
    }
    const submittedSessionId = sessionIdRef.current;
    const submittedStartGeneration = cameraStartGenerationRef.current;
    const isCurrentSession = () =>
      isRecognitionSessionCurrent(
        cameraActiveRef.current,
        sessionIdRef.current,
        submittedSessionId,
        cameraStartGenerationRef.current,
        submittedStartGeneration,
      );
    realtimeSignCounterRef.current += 1;
    const signId = `${submittedSessionId}-${realtimeSignCounterRef.current}`;
    setStreamState("PROCESSING");

    realtimeRecognitionQueueRef.current = realtimeRecognitionQueueRef.current
      .then(async () => {
        if (
          SIGN_DETECTION_CONFIG.SESSION.PREVENT_POST_STOP_SUBMISSIONS &&
          !isCurrentSession()
        ) {
          return;
        }
        const controller = new AbortController();
        realtimeRecognitionAbortControllerRef.current = controller;
        try {
          const res = await axios.post<StreamResult>(
            `${API_BASE}/api/recognize/landmark-sequence`,
            {
              sign_id: signId,
              raw_frames: frames,
              duration,
              emotion: emotion?.dominant ?? null,
            },
            {
              timeout: SIGN_DETECTION_CONFIG.RECOGNITION.REQUEST_TIMEOUT_MS,
              signal: controller.signal,
            },
          );
          if (!isCurrentSession()) return;
          live.inferMs = res.data.infer_ms ?? live.inferMs;
          live.result = {
            label: res.data.label ?? "",
            confidence: res.data.confidence ?? 0,
            flag: res.data.flag,
            low: res.data.low,
            note: res.data.note,
            tta_stability: res.data.tta_stability,
            r_best: res.data.r_best,
            dtw_active: res.data.dtw_active,
            infer_ms: res.data.infer_ms,
            debug: res.data.debug ?? null,
          };
          live.resultAt = performance.now();
          emitResult();
          setRecognitionNotice(null);
          setStreamState(
            realtimeRecordingStartRef.current !== null ? "SIGN" : "IDLE",
          );
          commitFromStream(res.data);
        } catch (error) {
          if (controller.signal.aborted || !isCurrentSession()) return;
          const detail = axios.isAxiosError(error)
            ? error.response?.data?.detail || error.message
            : error instanceof Error
              ? error.message
              : "Recognition failed.";
          setRecognitionNotice(`Recognition failed: ${detail}`);
          setStreamState(
            realtimeRecordingStartRef.current !== null ? "SIGN" : "IDLE",
          );
        } finally {
          if (realtimeRecognitionAbortControllerRef.current === controller) {
            realtimeRecognitionAbortControllerRef.current = null;
          }
        }
      })
      .catch((error) => {
        if (!isCurrentSession()) return;
        console.error("Unexpected realtime recognition queue failure", error);
        const detail =
          error instanceof Error ? error.message : "Recognition failed.";
        setRecognitionNotice(`Recognition failed: ${detail}`);
        setStreamState(
          realtimeRecordingStartRef.current !== null ? "SIGN" : "IDLE",
        );
      });
  };

  const finalizeRealtimeSign = (endedAt: number, waitForLower = false) => {
    const rawFrames = realtimeRawFramesRef.current;
    const startedAt = realtimeRecordingStartRef.current;
    if (waitForLower) realtimeNeedLowerRef.current = true;
    realtimeRawFramesRef.current = [];
    realtimeRawFrameIndexRef.current = 0;
    realtimeRawFrameStrideRef.current = 1;
    realtimeRecordingStartRef.current = null;
    realtimeLastFeatureRef.current = null;
    realtimeLastMovementAtRef.current = 0;
    realtimeTrackingLostAtRef.current = null;
    realtimeLowerConfirmRef.current = 0;
    setLive({
      state: "IDLE",
      raised: false,
      awaitingRelease: realtimeNeedLowerRef.current,
      recS: 0,
      recN: 0,
      inactivityS: 0,
    });
    if (
      rawFrames.length <
        SIGN_DETECTION_CONFIG.RECORDING.MIN_VALID_LANDMARK_FRAMES ||
      startedAt === null
    ) {
      setStreamState("IDLE");
      return;
    }
    setBuffered(0);
    const durationMs = endedAt - startedAt;
    if (
      !isSignLongEnoughForRecognition(
        durationMs,
        SIGN_DETECTION_CONFIG,
      )
    ) {
      setRecognitionNotice(null);
      setStreamState("IDLE");
      return;
    }
    const duration = durationMs / 1000;
    submitRealtimeSign(rawFrames, duration);
  };

  const finalizeRealtimeSignIfDue = (now: number) => {
    const startedAt = realtimeRecordingStartRef.current;
    if (startedAt === null) return false;

    const inactivityAt = realtimeLastMovementAtRef.current || startedAt;
    const deadline = getSignEndDeadline(
      now,
      startedAt,
      inactivityAt,
      timeThresholdRef.current * 1000,
      realtimeTrackingLostAtRef.current,
      SIGN_DETECTION_CONFIG,
    );
    if (!deadline) return false;

    realtimeRaisedConfirmRef.current = 0;
    finalizeRealtimeSign(deadline.endedAt, true);
    return true;
  };

  const processRealtimeBrowserFrame = (
    message: Extract<BrowserWorkerResponse, { type: "frame" }>,
    rawFrame: BrowserRawLandmarkFrame,
  ) => {
    const now = message.captureTime * 1000;
    const values = new Float32Array(message.landmarks);
    const boundary = evaluateSignBoundary(
      values,
      message.poseCount,
      message.width,
      message.height,
      SIGN_DETECTION_CONFIG,
    );
    const raised = boundary.validStartPose && boundary.raised;
    const bothDown = boundary.bothDown;
    const validFeatureFrame =
      boundary.validFeaturePose &&
      message.faceCount === 21 &&
      (message.leftCount === 21 || message.rightCount === 21) &&
      message.features.length === 98 &&
      message.features.every(Number.isFinite) &&
      (message.features[95] === 1 || message.features[96] === 1);

    if (boundary.validLoweredPose) realtimeTrackingLostAtRef.current = null;
    else if (realtimeTrackingLostAtRef.current === null) {
      realtimeTrackingLostAtRef.current = now;
    }

    const isRecording = realtimeRecordingStartRef.current !== null;

    if (isRecording) {
      const startedAt = realtimeRecordingStartRef.current;
      if (startedAt !== null) {
        const hardDeadline =
          startedAt + SIGN_DETECTION_CONFIG.RECORDING.MAX_DURATION_MS;
        if (now >= hardDeadline) {
          realtimeRaisedConfirmRef.current = 0;
          finalizeRealtimeSign(hardDeadline, !bothDown);
          return;
        }
      }
      if (!bothDown && finalizeRealtimeSignIfDue(now)) return;
    }

    if (!isRecording && realtimeNeedLowerRef.current) {
      realtimeRaisedConfirmRef.current = 0;
      if (boundary.validLoweredPose && bothDown) {
        realtimeLowerConfirmRef.current += 1;
        if (
          realtimeLowerConfirmRef.current >=
          SIGN_DETECTION_CONFIG.END.RELEASE_LATCH_CONFIRMATION_FRAMES
        ) {
          realtimeNeedLowerRef.current = false;
          realtimeLowerConfirmRef.current = 0;
        }
      } else {
        realtimeLowerConfirmRef.current = 0;
      }
      return;
    }

    if (!isRecording) {
      if (raised) realtimeRaisedConfirmRef.current += 1;
      else realtimeRaisedConfirmRef.current = 0;
      if (
        realtimeRaisedConfirmRef.current >=
        SIGN_DETECTION_CONFIG.START.CONFIRMATION_FRAMES
      ) {
        realtimeRawFramesRef.current = [rawFrame];
        realtimeRawFrameIndexRef.current = 1;
        realtimeRawFrameStrideRef.current = 1;
        realtimeRecordingStartRef.current = now;
        realtimeRaisedConfirmRef.current = 0;
        realtimeLowerConfirmRef.current = 0;
        realtimeLastFeatureRef.current = null;
        realtimeLastMovementAtRef.current = now;
        realtimeTrackingLostAtRef.current = boundary.validLoweredPose
          ? null
          : now;
        setStreamState("SIGN");
      }
    } else {
      if (
        realtimeRawFrameIndexRef.current %
          realtimeRawFrameStrideRef.current ===
        0
      ) {
        realtimeRawFramesRef.current.push(rawFrame);
        if (
          realtimeRawFramesRef.current.length >=
          SIGN_DETECTION_CONFIG.RECORDING.MAX_RAW_LANDMARK_FRAMES
        ) {
          realtimeRawFramesRef.current =
            realtimeRawFramesRef.current.filter((_, index) => index % 2 === 0);
          realtimeRawFrameStrideRef.current *= 2;
        }
      }
      realtimeRawFrameIndexRef.current += 1;
      setBuffered(realtimeRawFramesRef.current.length);

      const previous = realtimeLastFeatureRef.current;
      if (validFeatureFrame) {
        if (!previous) {
          realtimeLastFeatureRef.current = message.features;
        } else if (
          hasMeaningfulSignMovement(
            previous,
            message.features,
            SIGN_DETECTION_CONFIG,
          )
        ) {
          realtimeLastMovementAtRef.current = now;
          realtimeLastFeatureRef.current = message.features;
        } else if (hasHandTrackingChanged(previous, message.features)) {
          realtimeLastFeatureRef.current = message.features;
        }
      }

      if (bothDown) realtimeLowerConfirmRef.current += 1;
      else realtimeLowerConfirmRef.current = 0;

      if (
        realtimeLowerConfirmRef.current >=
        SIGN_DETECTION_CONFIG.END.BOTH_HANDS_DOWN_CONFIRMATION_FRAMES
      ) {
        realtimeRaisedConfirmRef.current = 0;
        finalizeRealtimeSign(now);
        return;
      }

      finalizeRealtimeSignIfDue(now);
    }
  };

  const handleBrowserWorkerMessage = (
    message: BrowserWorkerResponse,
    receivedAt: number,
  ) => {
    if (message.type === "closed") {
      return;
    }
    if (message.type === "ready") {
      browserWorkerReadyRef.current = true;
      setRecognitionNotice(
        message.handRescueWarning
          ? `Browser hand recovery unavailable: ${message.handRescueWarning}. Holistic tracking remains active.`
          : null,
      );
      return;
    }
    if (message.type === "warning") {
      setRecognitionNotice(
        `${message.feature === "image-enhancement" ? "Browser image enhancement" : "Browser hand recovery"} was disabled: ${message.message}`,
      );
      return;
    }
    if (message.type === "error") {
      browserWorkerBusyRef.current = false;
      if (message.fatal) {
        browserWorkerReadyRef.current = false;
      }
      setRecognitionNotice(
        `Browser MediaPipe ${message.fatal ? "initialization" : "inference"} failed: ${message.message}`,
      );
      return;
    }

    browserWorkerBusyRef.current = false;
    if (!cameraActiveRef.current) return;
    processRealtimeBrowserFrame(message, unpackBrowserRawFrame(message));

    const values = new Float32Array(message.landmarks);
    const pointAt = (index: number) => {
      const offset = index * 5;
      return [
        values[offset],
        values[offset + 1],
        values[offset + 2],
        Number.isFinite(values[offset + 3]) ? values[offset + 3] : 0,
      ];
    };
    const pose: (number[] | null)[] = [];
    if (message.poseCount === 8) {
      for (let i = 0; i < 8; i++) {
        pose.push(pointAt(i));
      }
    }
    const hands: ((number[] | null)[] | null)[] = [null, null];
    for (let hand = 0; hand < 2; hand++) {
      const count = hand === 0 ? message.leftCount : message.rightCount;
      if (count === 21) {
        hands[hand] = [];
        const firstPoint = 8 + hand * 21;
        for (let i = 0; i < 21; i++) {
          hands[hand]!.push(pointAt(firstPoint + i));
        }
      }
    }
    const faceFull: (number[] | null)[] = [];
    if (message.faceCount === 21) {
      const firstFacePoint = 8 + 2 * 21;
      for (let i = 0; i < 21; i++) {
        faceFull.push(pointAt(firstFacePoint + i));
      }
    }
    const startedAt = realtimeRecordingStartRef.current;
    const captureAt = message.captureTime * 1000;
    setLive({
      skeleton: {
        pose,
        hands,
        face: faceFull,
        face_full: faceFull,
        hands_present: [
          message.leftCount === 21,
          message.rightCount === 21,
        ],
        W: message.width,
        H: message.height,
      },
      skeletonAt: receivedAt,
      faceOk: message.faceCount === 21,
      handsVisible: Number(message.leftCount === 21) + Number(message.rightCount === 21),
      state: startedAt !== null ? "SIGN" : "IDLE",
      raised: startedAt !== null,
      awaitingRelease: realtimeNeedLowerRef.current,
      recS: startedAt === null ? 0 : Math.max(0, (captureAt - startedAt) / 1000),
      inactivityS:
        startedAt === null
          ? 0
          : Math.max(0, (captureAt - realtimeLastMovementAtRef.current) / 1000),
      recN: realtimeRawFramesRef.current.length,
    });
  };

  const startBrowserWorker = () => {
    stopBrowserWorker();
    const worker = new Worker(
      new URL("../../workers/signToTextHolistic.worker.ts", import.meta.url),
      { type: "module" },
    );
    browserWorkerRef.current = worker;
    worker.onmessage = (event: MessageEvent<BrowserWorkerResponse>) => {
      if (event.data.type === "closed") {
        worker.terminate();
        return;
      }
      if (browserWorkerRef.current !== worker) return;
      handleBrowserWorkerMessage(event.data, performance.now());
    };
    worker.onerror = (event) => {
      if (browserWorkerRef.current !== worker) return;
      browserWorkerReadyRef.current = false;
      browserWorkerBusyRef.current = false;
      setRecognitionNotice(
        `Browser MediaPipe worker failed: ${event.message || "unknown worker error"}`,
      );
    };
    worker.postMessage({ type: "init" });
  };

  const closeStreamSocket = () => {
    if (wsReconnectTimerRef.current) {
      clearTimeout(wsReconnectTimerRef.current);
      wsReconnectTimerRef.current = null;
    }
    if (wsRef.current) {
      try {
        wsRef.current.onopen = null;
        wsRef.current.onmessage = null;
        wsRef.current.onerror = null;
        wsRef.current.onclose = null;
        wsRef.current.close();
      } catch {
        // ignore
      }
      wsRef.current = null;
    }
    pendingFramesRef.current = 0;
  };

  const connectStreamSocket = () => {
    if (!cameraActiveRef.current) return;
    closeStreamSocket();
    pendingFramesRef.current = 0;
    try {
      const wsUrl =
        extractionModeRef.current === "browser"
          ? `${WS_BASE}/api/stream/landmarks?session_id=${encodeURIComponent(
              sessionIdRef.current,
            )}`
          : `${WS_BASE}/api/stream/ws?session_id=${encodeURIComponent(
              sessionIdRef.current,
            )}&max_span_s=${encodeURIComponent(timeThresholdRef.current)}`;
      const ws = new WebSocket(wsUrl);
      ws.binaryType = "arraybuffer";
      ws.onopen = () => {
        wsReconnectAttemptRef.current = 0;
        pendingFramesRef.current = 0;
        lastWsMsgAtRef.current = performance.now();
      };
      ws.onmessage = (event) => {
        lastWsMsgAtRef.current = performance.now();
        try {
          const data: StreamResult = JSON.parse(String(event.data));
          let roundTripMs: number | undefined;

          // Authoritative backpressure: pending = frames sent after the last acked seq.
          // The server only replies to frames it actually processes (stale frames are
          // dropped with no reply), so counting replies would leak +1 per dropped frame.
          if (typeof data.seq === "number") {
            const sentAt = frameSentAtRef.current.get(data.seq);
            if (sentAt !== undefined) {
              roundTripMs = performance.now() - sentAt;
              frameSentAtRef.current.delete(data.seq);
            }
            const d = (frameSeqRef.current - data.seq) >>> 0;
            pendingFramesRef.current = d < 1_000_000 ? d : 0;
          }

          if (data.profile) {
            const profile = { ...data.profile };
            if (roundTripMs !== undefined) {
              profile.round_trip_ms = roundTripMs;
              profile.round_trip_overhead_ms = Math.max(
                0,
                roundTripMs -
                  (profile.server_process_ms ?? 0) -
                  (profile.decode_ms ?? 0) -
                  (profile.queue_wait_ms ?? 0)
              );
            }
            if (typeof data.process_fps === "number") {
              profile.process_fps = data.process_fps;
            }
            if (typeof data.dropped_frames === "number") {
              profile.dropped_frames = data.dropped_frames;
            }
            recordProfileSample(profile);
          }

          if (data.type === "result" || data.ready) {
            live.inferMs = data.infer_ms ?? live.inferMs;
            live.result = {
              label: data.label ?? "",
              confidence: data.confidence ?? 0,
              flag: data.flag,
              low: data.low,
              note: data.note,
              tta_stability: data.tta_stability,
              r_best: data.r_best,
              dtw_active: data.dtw_active,
              infer_ms: data.infer_ms,
              debug: data.debug ?? null,
            };
            live.resultAt = performance.now();
            emitResult();
          }

          setLive({
            skeleton: data.skeleton ?? live.skeleton,
            skeletonAt: data.skeleton ? performance.now() : live.skeletonAt,
            state: data.state ?? live.state,
            mode: "auto",
            raised: !!data.raised,
            awaitingRelease: !!data.awaiting_release,
            faceOk: !!data.face_ok,
            handsVisible: data.hands_visible ?? 0,
            handsRaised: data.hands_raised ?? 0,
            recS: data.rec_s ?? 0,
            recN: data.rec_n ?? 0,
            processFps:
              typeof data.process_fps === "number"
                ? data.process_fps
                : live.processFps,
            droppedFrames: data.dropped_frames ?? live.droppedFrames,
          });

          queueLiveUi(data);
          handleStateAndEmotion(data);
          if (data.ready || data.detail) commitFromStream(data);
        } catch {
          // Ignore malformed message
        }
      };
      ws.onerror = () => {
        // onclose handles reconnect
      };
      ws.onclose = (event) => {
        wsRef.current = null;
        frameSentAtRef.current.clear();
        pendingFramesRef.current = 0;
        if (
          extractionModeRef.current === "browser" &&
          (event.code === 1008 || event.code === 1009)
        ) {
          setRecognitionNotice(
            `Landmark stream rejected: ${event.reason || "invalid protocol packet"}`,
          );
        }
        if (cameraActiveRef.current) {
          const attempt = wsReconnectAttemptRef.current;
          wsReconnectAttemptRef.current = Math.min(attempt + 1, 5);
          const delay = Math.min(3000, 400 * Math.pow(1.6, attempt));
          wsReconnectTimerRef.current = setTimeout(() => {
            connectStreamSocket();
          }, delay);
        }
      };
      wsRef.current = ws;
    } catch {
    }
  };

  const closePhoneLink = () => {
    try { phonePcRef.current?.close(); } catch { }
    phonePcRef.current = null;
    const sig = phoneSigRef.current;
    if (sig) {
      try {
        sig.onopen = null; sig.onmessage = null;
        sig.onerror = null; sig.onclose = null;
        sig.close();
      } catch { }
    }
    phoneSigRef.current = null;
  };

  const cancelPendingPhoneStream = () => {
    const cancel = phoneStreamCancelRef.current;
    phoneStreamCancelRef.current = null;
    cancel?.();
  };

  const openPhoneQr = async (
    temp = false,
    isCurrent: () => boolean = () => true,
  ): Promise<PhoneLink | null> => {
    try {
      const res = await axios.get<PhoneLink>(
        `${API_BASE}/api/phone/link${temp ? "?temp=true" : ""}`
      );
      if (!isCurrent()) return null;
      setPhoneLink(res.data);
      setShowQr(true);
      setCertNeeded(false);
      return res.data;
    } catch {
      if (!isCurrent()) return null;
      setCertNeeded(true);
      toast.error("Backend HTTPS not reachable. Accept the certificate first.");
      return null;
    }
  };

  const acquirePhoneStream = (room: string) =>
    new Promise<MediaStream>((resolve, reject) => {
      cancelPendingPhoneStream();
      closePhoneLink();
      const sig = new WebSocket(`${WS_BASE}/ws/signal/${room}/viewer`);
      phoneSigRef.current = sig;
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        phoneStreamCancelRef.current = null;
        closePhoneLink();
        reject(new Error("Phone did not connect. Scan the QR and tap Start camera."));
      }, 120000);
      const cancel = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        closePhoneLink();
        reject(new Error("Phone camera connection cancelled."));
      };
      phoneStreamCancelRef.current = cancel;

      const send = (o: unknown) => {
        if (sig.readyState === WebSocket.OPEN) sig.send(JSON.stringify(o));
      };
      let chain: Promise<void> = Promise.resolve();

      sig.onopen = () => setPhoneStatus("waiting for phone");
      sig.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        phoneStreamCancelRef.current = null;
        closePhoneLink();
        reject(new Error("Signalling server unreachable. Accept the certificate first."));
      };
      sig.onmessage = (ev) => {
        let m: unknown;
        try { m = JSON.parse(String(ev.data)); } catch { return; }
        chain = chain.then(async () => {
          const msg = m as Record<string, unknown>;
          if (msg.type === "meta") {
            setVideoMirrored(!!msg.mirrored);
            return;
          }
          if (msg.type === "offer") {
            try { phonePcRef.current?.close(); } catch { }
            const pc = new RTCPeerConnection({ iceServers: [] });
            phonePcRef.current = pc;
            pc.onicecandidate = (e) => {
              if (e.candidate) send({ type: "candidate", candidate: e.candidate });
            };
            pc.ontrack = (e) => {
              const s = e.streams[0];
              if (videoRef.current) videoRef.current.srcObject = s;
              setPhoneStatus("phone connected");
              if (!settled) {
                settled = true;
                clearTimeout(timer);
                phoneStreamCancelRef.current = null;
                resolve(s);
              }
            };
            pc.onconnectionstatechange = () =>
              setPhoneStatus(`phone link: ${pc.connectionState}`);
            await pc.setRemoteDescription({ type: "offer", sdp: msg.sdp as string });
            const ans = await pc.createAnswer();
            await pc.setLocalDescription(ans);
            send({ type: "answer", sdp: ans.sdp });
          } else if (msg.type === "candidate" && phonePcRef.current) {
            try { await phonePcRef.current.addIceCandidate(msg.candidate as RTCIceCandidateInit); } catch { }
          }
        }).catch(() => { });
      };
    });

  const startCamera = async (
    source: CameraSource = cameraSourceRef.current,
    opts?: { device?: string; link?: PhoneLink }
  ) => {
    const startGeneration = ++cameraStartGenerationRef.current;
    abortRealtimeRecognition();
    setCameraError(null);
    cameraActiveRef.current = false;
    closeStreamSocket();
    stopBrowserWorker();
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    cancelPendingPhoneStream();
    closePhoneLink();
    setCameraActive(false);
    realtimeRawFramesRef.current = [];
    realtimeRawFrameIndexRef.current = 0;
    realtimeRawFrameStrideRef.current = 1;
    realtimeRecordingStartRef.current = null;
    realtimeLastFeatureRef.current = null;
    realtimeLastMovementAtRef.current = 0;
    realtimeTrackingLostAtRef.current = null;
    realtimeRaisedConfirmRef.current = 0;
    realtimeLowerConfirmRef.current = 0;
    realtimeNeedLowerRef.current = false;
    setBuffered(0);
    setStreamState("IDLE");

    let stream: MediaStream | null = null;
    try {
      sessionIdRef.current = newSessionId();
      realtimeSignCounterRef.current = 0;

      if (source === "phone") {
        const link =
          opts?.link ??
          phoneLink ??
          (await openPhoneQr(
            false,
            () => startGeneration === cameraStartGenerationRef.current,
          ));
        if (startGeneration !== cameraStartGenerationRef.current) return;
        if (!link) throw new Error("Could not create the phone link.");
        setShowQr(true);
        setPhoneStatus("waiting for phone");
        stream = await acquirePhoneStream(link.room);
        if (startGeneration !== cameraStartGenerationRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        setShowQr(false);
      } else {
        const id = opts?.device ?? deviceIdRef.current;
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            ...(id ? { deviceId: { exact: id } } : { facingMode: "user" }),
            width: { ideal: 1920 },
            height: { ideal: 1080 },
            aspectRatio: { ideal: 16 / 9 },
            frameRate: { ideal: 30, max: 30 },
          },
          audio: false,
        });
        if (startGeneration !== cameraStartGenerationRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        setVideoMirrored(true);
        try {
          const list = await navigator.mediaDevices.enumerateDevices();
          if (startGeneration !== cameraStartGenerationRef.current) {
            stream.getTracks().forEach((track) => track.stop());
            return;
          }
          setVideoDevices(list.filter((d) => d.kind === "videoinput"));
        } catch { }
      }

      if (startGeneration !== cameraStartGenerationRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      lastBrowserEmotionAtRef.current = 0;
      profileSamplesRef.current = [];
      if (extractionModeRef.current === "browser") {
        startBrowserWorker();
      }
      cameraSourceRef.current = source;
      setCameraSource(source);
      cameraActiveRef.current = true;
      lastVideoTimeRef.current = -1;
      lastCaptureAtRef.current = 0;
      lastHttpResultAtRef.current = 0;
      httpResultEmaSecondsRef.current = 0.05;
      frameSeqRef.current = 0;
      lastWsMsgAtRef.current = 0;
      setCameraActive(true);
      resetLive();
      if (extractionModeRef.current !== "browser") {
        connectStreamSocket();
      }
      if (!intervalRef.current) {
        intervalRef.current = setInterval(
          () => void doStreamTick(performance.now() / 1000),
          SIGN_DETECTION_CONFIG.CONTINUOUS_DETECTION.CAPTURE_INTERVAL_MS,
        );
      }
    } catch (err) {
      if (startGeneration !== cameraStartGenerationRef.current) {
        stream?.getTracks().forEach((track) => track.stop());
        return;
      }
      cameraActiveRef.current = false;
      closeStreamSocket();
      stopBrowserWorker();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      if (videoRef.current) videoRef.current.srcObject = null;
      setCameraActive(false);
      cancelPendingPhoneStream();
      closePhoneLink();
      const msg = err instanceof Error ? err.message : "Camera unavailable.";
      setCameraError(
        source === "phone"
          ? msg
          : "Camera unavailable. Check browser permissions and try again."
      );
      if (/certificate|unreachable/i.test(msg)) setCertNeeded(true);
    }
  };

  const stopCamera = () => {
    cameraStartGenerationRef.current += 1;
    abortRealtimeRecognition();
    cameraActiveRef.current = false;
    closeStreamSocket();
    stopBrowserWorker();
    cancelPendingPhoneStream();
    closePhoneLink();
    setShowQr(false);
    setPhoneStatus("idle");
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }

    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }

    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }

    setCameraActive(false);
    setCaptureFps(0);
    setProcessFps(0);
    resetLive();
    sessionIdRef.current = newSessionId();
    setBuffered(0);
    setStreamState("IDLE");
    realtimeRawFramesRef.current = [];
    realtimeRawFrameIndexRef.current = 0;
    realtimeRawFrameStrideRef.current = 1;
    realtimeRecordingStartRef.current = null;
    realtimeLastFeatureRef.current = null;
    realtimeLastMovementAtRef.current = 0;
    realtimeTrackingLostAtRef.current = null;
    realtimeRaisedConfirmRef.current = 0;
    realtimeLowerConfirmRef.current = 0;
    realtimeNeedLowerRef.current = false;
  };

  useEffect(() => {
    return () => {
      cameraStartGenerationRef.current += 1;
      abortRealtimeRecognition();
      cameraActiveRef.current = false;
      closeStreamSocket();
      cancelPendingPhoneStream();
      closePhoneLink();
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
      stopBrowserWorker();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
    };
  }, []);

  const buildGlossString = (history: DetectedSign[]) => {
    if (history.length === 0) return "";
    return history.map((sign) => `[${sign.gloss.toLowerCase()}]`).join(" + ");
  };

  const resetEmotionCollection = () => {
    emotionCountsRef.current = {};
    setEmotionCounts({});
  };

  const recordEmotionSample = (sample: EmotionResult | null | undefined) => {
    if (!sample?.dominant) return;
    const next = {
      ...emotionCountsRef.current,
      [sample.dominant]: (emotionCountsRef.current[sample.dominant] ?? 0) + 1,
    };
    emotionCountsRef.current = next;
    setEmotionCounts(next);
  };

  const commitExpectedInput = () => {
    if (!notesRecordingRef.current) return;
    const gloss = buildGlossString(detectedHistoryRef.current);
    if (!gloss || gloss === lastSentGlossRef.current) return;
    lastSentGlossRef.current = gloss;
    notesRecordNumberRef.current += 1;
    setNotesEntries((prev) => [
      ...prev,
      {
        id:
          typeof crypto !== "undefined" && "randomUUID" in crypto
            ? crypto.randomUUID()
            : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        aiInputGloss: gloss,
        aiInputEmotion: null,
        aiOutput: "",
        failed: false,
        kind: "expected",
        recordNumber: notesRecordNumberRef.current,
        timestamp: new Date().toISOString(),
      },
    ]);
  };

  const toggleNotesRecording = () => {
    if (notesRecordingRef.current) commitExpectedInput();
    setNotesRecording((v) => !v);
  };

  const handleStreamAndSpeak = async () => {
    if (detectedHistory.length === 0 || isGenerating) {
      return;
    }

    setIsGenerating(true);
    setBengaliOutput("");

    let full = "";
    const translationEmotion = summarizeEmotionCounts(emotionCountsRef.current);
    emotionCollectionActiveRef.current = false;
    resetEmotionCollection();

    // Conversation Record: capture the EXACT payload sent to the AI
    const recordGloss = buildGlossString(detectedHistory);
    const recordEmotion = translationEmotion?.dominant ?? null;
    const recordTimestamp = new Date().toISOString();
    const shouldRecord = notesRecordingRef.current;
    if (shouldRecord) lastSentGlossRef.current = recordGloss;
    let recordFailed = false;

    try {
      const gloss = buildGlossString(detectedHistory);

      const response = await fetch(`${API_BASE}/api/nlg/stream`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ gloss, emotion: translationEmotion }),
      });

      if (!response.ok || !response.body) {
        throw new Error("stream unavailable");
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          const data = line.slice(6).trim();
          if (data === "[DONE]") continue;
          try {
            const parsed = JSON.parse(data);
            if (parsed.type === "delta" && parsed.text) {
              full += parsed.text;
              setBengaliOutput(full);
            } else if (parsed.type === "done" && parsed.bengali_text) {
              full = parsed.bengali_text;
              setBengaliOutput(full);
            } else if (parsed.type === "error") {
              toast.error(parsed.error || "LLM error");
            }
          } catch {
            // Ignore malformed SSE chunk.
          }
        }
      }
    } catch {
      recordFailed = true;
      toast.error("Streaming failed — check LLM configuration in .env");
    } finally {
      setIsGenerating(false);
    }

    // Conversation Record: commit exactly what was sent to / returned by the AI
    if (shouldRecord) {
      notesRecordNumberRef.current += 1;
      const outputText = full.trim();
      setNotesEntries((prev) => [
        ...prev,
        {
          id:
            typeof crypto !== "undefined" && "randomUUID" in crypto
              ? crypto.randomUUID()
              : `${Date.now()}-${Math.random().toString(36).slice(2)}`,
          aiInputGloss: recordGloss,
          aiInputEmotion: recordEmotion,
          aiOutput: outputText,
          failed: recordFailed || outputText.length === 0,
          recordNumber: notesRecordNumberRef.current,
          timestamp: recordTimestamp,
        },
      ]);
    }

    const text = full.trim();
    if (!text) return;

    setIsPlayingAudio(true);

    try {
      const res = await axios.post<{
        audio_url: string | null;
        engine: string;
        status: string;
        error?: string;
      }>(`${API_BASE}/api/tts/generate`, {
        text,
        voice: voiceGenderRef.current,
        engine: ttsEngine,
      });

      if (res.data.status === "success" && res.data.audio_url) {
        if (mainAudioRef.current) {
          mainAudioRef.current.pause();
          mainAudioRef.current = null;
        }
        const audio = new Audio(`${API_BASE}${res.data.audio_url}?t=${Date.now()}`);
        mainAudioRef.current = audio;
        audio.onended = () => setIsPlayingAudio(false);
        audio.onerror = () => {
          setIsPlayingAudio(false);
          toast.error("Failed to play generated TTS audio.");
        };
        await audio.play();
        return;
      }

      const prefix = ttsEngine === "elevenlabs" ? "ElevenLabs TTS" : "TTS";
      toast.error(res.data.error || `${prefix} failed to generate audio.`);
      setIsPlayingAudio(false);
    } catch (err: unknown) {
      const prefix = ttsEngine === "elevenlabs" ? "ElevenLabs TTS Error" : "TTS Error";
      const errorMsg = axios.isAxiosError(err)
        ? err.response?.data?.detail || err.message
        : "TTS request failed";
      toast.error(`${prefix}: ${errorMsg}`);
      setIsPlayingAudio(false);
    }
  };

  const speakSimpleGloss = async (gloss: string) => {
    const cleanGloss = gloss.trim();
    if (!cleanGloss || !liveSpeakRef.current) return;

    const seq = ++liveSpeakSeqRef.current;

    try {
      const res = await axios.post<{
        audio_url: string | null;
        engine: string;
        status: string;
        error?: string;
        translated?: boolean;
        resolved_text?: string;
      }>(`${API_BASE}/api/tts/generate`, {
        text: cleanGloss,
        voice: voiceGenderRef.current,
        engine: "free",
        is_gloss: true,
      });

      const glossKey = normalizeGlossKey(cleanGloss);
      if (res.data.translated && res.data.resolved_text) {
        const bnText = res.data.resolved_text;
        setStockTranslations((prev) =>
          prev[glossKey] === bnText ? prev : { ...prev, [glossKey]: bnText }
        );
      } else if (res.data.translated === false) {
        setStockTranslations((prev) => {
          if (!(glossKey in prev)) return prev;
          const next = { ...prev };
          delete next[glossKey];
          return next;
        });
      }

      if (!liveSpeakRef.current || seq !== liveSpeakSeqRef.current) return;

      if (res.data.status === "success" && res.data.audio_url) {
        if (liveAudioRef.current) {
          liveAudioRef.current.pause();
          liveAudioRef.current = null;
        }
        const audio = new Audio(`${API_BASE}${res.data.audio_url}?t=${Date.now()}`);
        liveAudioRef.current = audio;
        audio.onended = () => {
          if (liveAudioRef.current === audio) liveAudioRef.current = null;
        };
        audio.onerror = () => {
          if (liveAudioRef.current === audio) liveAudioRef.current = null;
          toast.error("Failed to play gloss audio.");
        };
        await audio.play();
      } else {
        toast.error(res.data.error || "Gloss TTS failed to generate audio.");
      }
    } catch (err: unknown) {
      if (!liveSpeakRef.current || seq !== liveSpeakSeqRef.current) return;
      const errorMsg = axios.isAxiosError(err)
        ? err.response?.data?.detail || err.message
        : "Gloss TTS request failed";
      toast.error(`Gloss TTS Error: ${errorMsg}`);
    }
  };

  const appendGloss = (gloss: string) => {
    if (!emotionCollectionActiveRef.current) {
      resetEmotionCollection();
      emotionCollectionActiveRef.current = true;
    }
    if (liveSpeakRef.current) {
      void speakSimpleGloss(gloss);
    }
    setDetectedHistory((prev) => [...prev, { gloss }]);
  };

  const handleBackspace = () => {
    if (detectedHistory.length === 0) return;
    emotionCollectionActiveRef.current = false;
    resetEmotionCollection();
    setDetectedHistory((prev) => prev.slice(0, -1));
    setBengaliOutput("");
  };

  useEffect(() => {
    if (!wordSearchOpen) return;
    const focusId = requestAnimationFrame(() => wordInputRef.current?.focus());
    const handleOutside = (event: MouseEvent) => {
      if (
        wordPickerRef.current &&
        !wordPickerRef.current.contains(event.target as Node)
      ) {
        setWordSearchOpen(false);
      }
    };
    document.addEventListener("mousedown", handleOutside);
    return () => {
      cancelAnimationFrame(focusId);
      document.removeEventListener("mousedown", handleOutside);
    };
  }, [wordSearchOpen]);

  const filteredWordCatalog = React.useMemo(() => {
    const q = wordQuery.trim().toLowerCase();
    if (!q) return catalog;
    const matches = catalog.filter((item) => {
      const en = formatGlossLabel(item.label).toLowerCase();
      const raw = item.label.toLowerCase();
      const bn = (
        stockTranslations[normalizeGlossKey(item.label)] ??
        item.stock_translation ??
        ""
      ).toLowerCase();
      return en.includes(q) || raw.includes(q) || bn.includes(q);
    });
    return matches.sort((a, b) => {
      const aEn = formatGlossLabel(a.label).toLowerCase();
      const bEn = formatGlossLabel(b.label).toLowerCase();
      const aBn = (
        stockTranslations[normalizeGlossKey(a.label)] ??
        a.stock_translation ??
        ""
      ).toLowerCase();
      const bBn = (
        stockTranslations[normalizeGlossKey(b.label)] ??
        b.stock_translation ??
        ""
      ).toLowerCase();
      const aPrefix = aEn.startsWith(q) || aBn.startsWith(q) ? 0 : 1;
      const bPrefix = bEn.startsWith(q) || bBn.startsWith(q) ? 0 : 1;
      return aPrefix - bPrefix;
    });
  }, [catalog, wordQuery, stockTranslations]);

  const handleSelectWord = (label: string) => {
    appendGloss(label);
    setBengaliOutput("");
    setWordSearchOpen(false);
    setWordQuery("");
    setWordHighlightIdx(0);
  };

  const handleClear = () => {
    commitExpectedInput();
    setDetectedHistory([]);
    emotionCollectionActiveRef.current = false;
    resetEmotionCollection();
    resetLive();
    setPrediction(null);
    setBengaliOutput("");
    setLivePrediction(null);
    setRecognitionNotice(null);
    sessionIdRef.current = newSessionId();
    setBuffered(0);
    setStreamState("IDLE");
  };

  const queueLiveUi = (data: StreamResult) => {
    liveUiRef.current = {
      buffered: data.buffered ?? 0,
      hands: data.hands_detected ?? 0,
      fps: typeof data.process_fps === "number" ? data.process_fps : 0,
    };
  };

  const handleStateAndEmotion = (data: StreamResult) => {
    const st = data.state ?? "IDLE";
    if (st !== lastStateRef.current) {
      lastStateRef.current = st;
      setStreamState(st);
    }
    if (st === "SIGN" && !emotionCollectionActiveRef.current) {
      resetEmotionCollection();
      emotionCollectionActiveRef.current = true;
    }
    if (data.emotion_fresh) {
      setEmotion(data.emotion ?? null);
      if (emotionCollectionActiveRef.current) recordEmotionSample(data.emotion);
    }
  };

  const commitFromStream = (data: StreamResult) => {
    if (data.detail === "incomplete_span") {
      setRecognitionNotice("Hands not clear, try again.");
    } else if (data.detail === "span_too_short") {
      setRecognitionNotice(null);
    } else {
      setRecognitionNotice(null);
    }

    if (!data.ready || !data.label) {
      setLivePrediction(null);
      return;
    }

    const label = data.label;
    const confidence = data.confidence ?? 0;
    const margin = data.margin ?? 0;
    const top3 = data.top3 ?? [];
    const isSign = !["NOT_SURE", "NONE", "BACKGROUND"].includes(label);

    setPrediction({
      detected: isSign,
      label,
      confidence,
      top5: top3.map((t) => ({ label: t.label, confidence: t.confidence })),
      emotion: data.emotion ?? null,
      flag: data.flag,
      low: data.low,
      note: data.note,
      dtw_active: data.dtw_active,
      tta_stability: data.tta_stability,
    });

    setLivePrediction(isSign ? { label, confidence, margin } : null);
    if (
      isSign &&
      confidence >= confidenceThresholdRef.current &&
      autoDetectRef.current
    ) {
      appendGloss(label);
    }
  };

  const maybeSendBrowserEmotionFrame = (captureTime: number) => {
    const video = videoRef.current;
    if (
      !cameraActiveRef.current ||
      extractionModeRef.current !== "browser" ||
      !emotionAvailableRef.current ||
      browserEmotionInFlightRef.current ||
      !video ||
      !video.videoWidth ||
      video.readyState < 2 ||
      captureTime - lastBrowserEmotionAtRef.current <
        BROWSER_EMOTION_INTERVAL_SECONDS
    ) {
      return;
    }

    browserEmotionInFlightRef.current = true;
    lastBrowserEmotionAtRef.current = captureTime;
    const sessionId = sessionIdRef.current;
    const scale = Math.min(1, 480 / video.videoWidth);
    const width = Math.round(video.videoWidth * scale);
    const height = Math.round(video.videoHeight * scale);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext("2d");
    if (!context) {
      browserEmotionInFlightRef.current = false;
      return;
    }
    context.drawImage(video, 0, 0, width, height);

    void new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", BROWSER_EMOTION_JPEG_QUALITY),
    )
      .then(async (blob) => {
        if (!blob) throw new Error("Could not encode the emotion image.");
        if (
          !cameraActiveRef.current ||
          sessionId !== sessionIdRef.current ||
          extractionModeRef.current !== "browser"
        ) {
          return;
        }

        const requestStartedAt = performance.now();
        const response = await axios.post<{
          emotion?: EmotionResult | null;
          emotion_fresh?: boolean;
          emotion_status?: string;
          processing_ms?: number;
        }>(`${API_BASE}/api/stream/emotion-frame`, blob, {
          params: {
            session_id: sessionId,
            interval_s: BROWSER_EMOTION_INTERVAL_SECONDS,
          },
          headers: { "Content-Type": "image/jpeg" },
          timeout: 6000,
        });

        recordProfileSample({
          emotion_image_bytes: blob.size,
          emotion_image_round_trip_ms: performance.now() - requestStartedAt,
          emotion_image_processing_ms: response.data.processing_ms ?? 0,
        });
        if (
          sessionId !== sessionIdRef.current ||
          extractionModeRef.current !== "browser"
        ) {
          return;
        }
        if (response.data.emotion_fresh) {
          const sample = response.data.emotion ?? null;
          setEmotion(sample);
          if (emotionCollectionActiveRef.current) recordEmotionSample(sample);
        } else if (response.data.emotion_status === "unavailable") {
          emotionAvailableRef.current = false;
          setEmotionAvailable(false);
        }
      })
      .catch((error: unknown) => {
        if (
          sessionId !== sessionIdRef.current ||
          extractionModeRef.current !== "browser"
        ) {
          return;
        }
        const status = axios.isAxiosError(error)
          ? error.response?.status
          : undefined;
        if (status === 503) {
          emotionAvailableRef.current = false;
          setEmotionAvailable(false);
          return;
        }
        console.warn("[Sign-to-Text] Browser emotion snapshot failed.", error);
      })
      .finally(() => {
        browserEmotionInFlightRef.current = false;
      });
  };

  const doBrowserStreamTick = async (captureTime: number) => {
    if (finalizeRealtimeSignIfDue(performance.now())) return;

    const video = videoRef.current;
    if (!video || !video.videoWidth || video.readyState < 2) return;
    if (video.currentTime === lastVideoTimeRef.current) return;
    maybeSendBrowserEmotionFrame(captureTime);
    if (!browserWorkerReadyRef.current || !browserWorkerRef.current) return;
    if (browserWorkerBusyRef.current) return;

    const nowPerf = performance.now();
    if (lastCaptureAtRef.current > 0) {
      const dtSec = (nowPerf - lastCaptureAtRef.current) / 1000;
      if (dtSec > 0 && dtSec < 1) {
        captureEmaDtRef.current =
          0.85 * captureEmaDtRef.current + 0.15 * dtSec;
        setCaptureFps(
          Math.round(1 / Math.max(captureEmaDtRef.current, 1e-4)),
        );
      }
    }
    lastCaptureAtRef.current = nowPerf;
    lastVideoTimeRef.current = video.currentTime;

    const seq = (frameSeqRef.current + 1) >>> 0;
    const generation = browserWorkerGenerationRef.current;
    browserWorkerBusyRef.current = true;
    try {
      const bitmap = await createImageBitmap(video);
      const worker = browserWorkerRef.current;
      if (
        generation !== browserWorkerGenerationRef.current ||
        !cameraActiveRef.current ||
        !worker ||
        !browserWorkerReadyRef.current
      ) {
        bitmap.close();
        if (generation === browserWorkerGenerationRef.current) {
          browserWorkerBusyRef.current = false;
        }
        return;
      }
      worker.postMessage(
        {
          type: "frame",
          bitmap,
          seq,
          captureTime,
          maxSpanS: timeThresholdRef.current,
        },
        [bitmap],
      );
    } catch (error) {
      if (generation === browserWorkerGenerationRef.current) {
        browserWorkerBusyRef.current = false;
      }
      setRecognitionNotice(
        error instanceof Error
          ? `Could not capture browser frame: ${error.message}`
          : "Could not capture browser frame.",
      );
    }
  };

  const doStreamTick = async (captureTime: number) => {
    if (extractionModeRef.current === "browser") {
      await doBrowserStreamTick(captureTime);
      return;
    }
    const video = videoRef.current;
    const canvas = canvasRef.current;

    if (!video || !canvas || !video.videoWidth || video.readyState < 2) return;
    if (video.currentTime === lastVideoTimeRef.current) return;

    const ws = wsRef.current;
    const useWs = ws !== null && ws.readyState === WebSocket.OPEN;

    if (useWs) {
      // If the server has gone quiet while the ledger is full, reset the ledger
      // instead of stalling forever.
      if (
        pendingFramesRef.current >=
          SIGN_DETECTION_CONFIG.CONTINUOUS_DETECTION
            .MAX_PENDING_STREAM_FRAMES &&
        performance.now() - lastWsMsgAtRef.current >
          SIGN_DETECTION_CONFIG.CONTINUOUS_DETECTION.STREAM_ACK_TIMEOUT_MS
      ) {
        pendingFramesRef.current = 0;
      }
      if (
        pendingFramesRef.current >=
          SIGN_DETECTION_CONFIG.CONTINUOUS_DETECTION
            .MAX_PENDING_STREAM_FRAMES ||
        ws.bufferedAmount >
          SIGN_DETECTION_CONFIG.CONTINUOUS_DETECTION.MAX_PENDING_STREAM_BYTES
      ) {
        return; // Drop stale frame instead of building backlog
      }
    } else if (isProcessingRef.current) {
      return;
    }

    lastVideoTimeRef.current = video.currentTime;
    const nowPerf = performance.now();
    if (lastCaptureAtRef.current > 0) {
      const dtSec = (nowPerf - lastCaptureAtRef.current) / 1000;
      if (dtSec > 0 && dtSec < 1) {
        captureEmaDtRef.current = 0.85 * captureEmaDtRef.current + 0.15 * dtSec;
        setCaptureFps(Math.round(1 / Math.max(captureEmaDtRef.current, 1e-4)));
      }
    }
    lastCaptureAtRef.current = nowPerf;

    const scale = Math.min(1, 480 / video.videoWidth);
    const targetW = Math.round(video.videoWidth * scale);
    const targetH = Math.round(video.videoHeight * scale);
    if (canvas.width !== targetW || canvas.height !== targetH) {
      canvas.width = targetW;
      canvas.height = targetH;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const captureEncodeStartedAt = performance.now();
    ctx.drawImage(video, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
    );
    if (!blob) return;
    let captureEncodeMs = performance.now() - captureEncodeStartedAt;

    if (useWs && ws.readyState === WebSocket.OPEN) {
      const seq = (frameSeqRef.current = (frameSeqRef.current + 1) >>> 0);
      const jpegBuf = await blob.arrayBuffer();
      captureEncodeMs = performance.now() - captureEncodeStartedAt;
      const flags = 4;
      const packet = new ArrayBuffer(28 + jpegBuf.byteLength);
      const view = new DataView(packet);
      view.setUint32(0, seq, true);
      view.setUint8(4, flags);
      view.setFloat64(8, captureTime, true);
      view.setFloat64(16, timeThresholdRef.current, true);
      view.setFloat32(24, captureEncodeMs, true);
      new Uint8Array(packet, 28).set(new Uint8Array(jpegBuf));

      pendingFramesRef.current += 1;
      try {
        frameSentAtRef.current.set(seq, performance.now());
        while (
          frameSentAtRef.current.size >
          SIGN_DETECTION_CONFIG.CONTINUOUS_DETECTION.MAX_FRAME_TIMESTAMPS
        ) {
          const oldestSeq = frameSentAtRef.current.keys().next().value;
          if (oldestSeq === undefined) break;
          frameSentAtRef.current.delete(oldestSeq);
        }
        ws.send(packet);
        frameSeqRef.current = seq;
      } catch {
        frameSentAtRef.current.delete(seq);
        if (pendingFramesRef.current > 0) pendingFramesRef.current -= 1;
      }
      return;
    }

    // Fallback to HTTP POST if WebSocket is unavailable
    isProcessingRef.current = true;
    setIsProcessing(true);
    try {
      const fd = new FormData();
      fd.append("file", blob, "f.jpg");
      fd.append("mode", "auto");
      fd.append("recording", "false");
      fd.append("capture_time", String(captureTime));
      fd.append("max_span_s", String(timeThresholdRef.current));
      fd.append("capture_encode_ms", String(captureEncodeMs));

      const requestStartedAt = performance.now();
      const res = await axios.post<StreamResult>(
        `${API_BASE}/api/stream/frame?session_id=${sessionIdRef.current}`,
        fd,
        {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 5000,
        }
      );

      if (res.data.profile) {
        recordProfileSample({
          ...res.data.profile,
          round_trip_ms: performance.now() - requestStartedAt,
        });
      }
      const completedAt = performance.now();
      if (lastHttpResultAtRef.current > 0) {
        const intervalSeconds =
          (completedAt - lastHttpResultAtRef.current) / 1000;
        if (intervalSeconds > 0 && intervalSeconds < 2) {
          httpResultEmaSecondsRef.current =
            0.85 * httpResultEmaSecondsRef.current +
            0.15 * intervalSeconds;
          setProcessFps(
            Math.round(1 / Math.max(httpResultEmaSecondsRef.current, 1e-4)),
          );
        }
      }
      lastHttpResultAtRef.current = completedAt;
      setLive({
        skeleton: res.data.skeleton ?? live.skeleton,
        skeletonAt: res.data.skeleton ? completedAt : live.skeletonAt,
        state: res.data.state ?? live.state,
        raised: !!res.data.raised,
        awaitingRelease: !!res.data.awaiting_release,
      });
      queueLiveUi(res.data);
      handleStateAndEmotion(res.data);
      commitFromStream(res.data);
    } catch (err) {
      console.warn("Recognition stream request failed:", err);
      const detail = axios.isAxiosError(err)
        ? err.response?.data?.detail || err.message
        : err instanceof Error
          ? err.message
          : "Recognition request failed.";
      setRecognitionNotice(`Recognition unavailable: ${detail}`);
    } finally {
      isProcessingRef.current = false;
      setIsProcessing(false);
    }
  };

  /* Notes + Record: one bordered group, same feature */
  const notesRecordGroup = (
    <div className="flex items-center divide-x divide-white/[0.08] rounded-xl border border-white/[0.10] bg-[#0C0D10]/85 shadow-2xl backdrop-blur-xl">
      <button
        type="button"
        onClick={() => setShowNotes(true)}
        className="flex h-8 w-9 items-center justify-center rounded-l-xl text-text-secondary transition-colors hover:bg-white/[0.06] hover:text-text-primary"
        aria-label="Conversation notes"
        title="Conversation notes"
      >
        <NotebookPen size={14} />
      </button>
      <button
        type="button"
        onClick={toggleNotesRecording}
        className={`flex h-8 w-9 items-center justify-center rounded-r-xl transition-colors ${notesRecording
          ? "bg-status-error/10 text-status-error hover:bg-status-error/20"
          : "text-text-secondary hover:bg-white/[0.06] hover:text-text-primary"
          }`}
        aria-label={
          notesRecording
            ? "Stop conversation record"
            : "Start conversation record"
        }
        title={
          notesRecording
            ? "Stop conversation record"
            : "Start conversation record"
        }
      >
        {notesRecording ? <Square size={14} /> : <Circle size={14} />}
      </button>
    </div>
  );

  return (
    <div className="relative w-full flex-col p-2 sm:p-3 lg:flex lg:h-[100dvh]">
      <div className="fixed left-1/2 top-4 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
        <BackendStatus backendOnline={backendOnline} />

        {/* Certificate accept banner */}
        {certNeeded && (
          <a
            href={`${API_BASE}/api/system/health`}
            target="_blank"
            rel="noreferrer"
            className="flex items-center gap-2 rounded-md border border-amber-400/30 bg-surface/90 px-4 py-2 text-xs font-medium text-amber-300 shadow-lg backdrop-blur-xl"
          >
            <ShieldAlert size={13} />
            Accept backend certificate, then reload
          </a>
        )}
      </div>

      {/* IMMERSIVE WIDE-ANGLE CAMERA STAGE (FULL HEIGHT, EQUAL PADDING) */}
      <div
        className={`relative flex min-h-[75dvh] w-full flex-col overflow-hidden rounded-2xl lg:h-full lg:min-h-0 ${cameraSource === "phone" && cameraActive
          ? "bg-black/90"
          : "bg-white/[0.035]"
          }`}
      >
        {/* Hidden capture canvas for backend streaming */}
        <canvas ref={canvasRef} className="hidden" />

        {/* Live wide-angle video */}
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`absolute inset-0 h-full w-full ${cameraSource === "phone" ? "object-contain" : "object-cover"
            } ${videoMirrored ? "scale-x-[-1]" : ""} ${cameraActive ? "" : "hidden"
            }`}
        />

        {/* MediaPipe Holistic Skeleton Overlay */}
        <HolisticSkeletonOverlay
          videoRef={videoRef}
          cameraActive={cameraActive}
          visible={showSkeleton}
          showRestLine={true}
          mirrored={videoMirrored}
          fit={cameraSource === "phone" ? "contain" : "cover"}
        />

        <CameraFramingGuide
          cameraActive={cameraActive}
          inactivityFallbackS={timeThreshold}
          processing={streamState === "PROCESSING"}
          startDisabled={!backendOnline}
          onCameraToggle={() =>
            cameraActive ? stopCamera() : void startCamera()
          }
        />

        {/* Subtle edge vignette only when camera is active */}
        {cameraActive && (
          <div
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_50%,rgba(8,11,18,0.5)_100%)]"
            aria-hidden="true"
          />
        )}

        {/* CAMERA STANDBY / ERROR OVERLAY */}
        {!cameraActive && cameraError && (
          <div className="relative z-20 flex flex-1 items-center justify-center p-6">
            <div className="max-w-sm space-y-3 rounded-2xl bg-black/25 p-6 text-center backdrop-blur-xl">
              <CameraOff size={26} className="mx-auto text-status-error" />
              <p className="text-sm font-semibold text-text-primary">
                Camera unavailable
              </p>
              <p className="text-xs leading-relaxed text-text-secondary">
                {cameraError}
              </p>
            </div>
          </div>
        )}

        {/* TOP-LEFT FLOATING CONTROLS & FRAMING BAR */}
        <div className="pointer-events-none relative z-30 flex flex-col items-start gap-2.5 p-3">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl bg-[#0C0D10]/85 px-3 py-1.5 backdrop-blur-xl shadow-2xl">
            <button
              type="button"
              onClick={() => setShowSkeleton((v) => !v)}
              aria-label={`Skeleton ${showSkeleton ? "On" : "Off"}`}
              className={`${softPillBtn} h-8 w-9 justify-center border border-white/[0.10] px-0 py-0 ${
                showSkeleton
                  ? "bg-accent-primary/15 text-accent-primary"
                  : "bg-[#0C0D10]/85"
              }`}
              title={`Skeleton ${showSkeleton ? "On" : "Off"}`}
            >
              <img
                src="/assets/skeletal-hand.svg"
                alt=""
                className={`h-4 w-4 object-contain brightness-0 invert transition-opacity ${showSkeleton ? "opacity-95" : "opacity-45"
                  }`}
              />
            </button>

            {/* Camera source: PC / Phone */}
            <div className="flex items-center divide-x divide-white/[0.08] rounded-xl border border-white/[0.10] bg-[#0C0D10]/85 shadow-2xl backdrop-blur-xl" role="group" aria-label="Camera source">
              {(["pc", "phone"] as const).map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => startCamera(src)}
                  aria-label={src === "pc" ? "PC camera" : "Phone camera"}
                  aria-pressed={cameraSource === src}
                  title={src === "pc" ? "PC camera" : "Phone camera"}
                  className={`flex h-8 w-9 items-center justify-center transition-colors ${
                    src === "pc"
                      ? "rounded-l-xl"
                      : cameraSource === "phone"
                        ? ""
                        : "rounded-r-xl"
                  } ${
                    cameraSource === src
                      ? "bg-white/[0.08] text-text-primary"
                      : "text-text-muted hover:bg-white/[0.05] hover:text-text-secondary"
                  }`}
                >
                  {src === "pc" ? <Monitor size={14} /> : <Smartphone size={14} />}
                </button>
              ))}

              {cameraSource === "phone" && (
                <button
                  type="button"
                  onClick={async () => {
                    const l = await openPhoneQr();
                    if (l) void startCamera("phone", { link: l });
                  }}
                  className="flex h-8 w-9 items-center justify-center rounded-r-xl text-text-secondary transition-colors hover:bg-white/[0.05] hover:text-text-primary"
                  aria-label="Show QR code for the phone"
                  title="Show QR code for the phone"
                >
                  <QrCode size={13} />
                </button>
              )}
            </div>

            <div>{notesRecordGroup}</div>

            {emotionAvailable && (
              <div className="flex items-center gap-2 rounded-lg bg-black/35 px-2.5 py-1">
                <ScanFace size={13} className="text-text-muted" />
                {cameraActive && emotion ? (
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-medium capitalize text-text-primary">
                      {emotion.dominant}
                      <span className="ml-1 font-mono text-[11px] text-text-muted">
                        {Math.round(emotion.confidence * 100)}%
                      </span>
                    </span>
                    <div
                      className="flex h-3 items-end gap-[2px]"
                      aria-hidden="true"
                    >
                      {EMOTION_ORDER.map((name) => {
                        const score = emotionScore(emotion.scores, name);
                        const isTop = name === emotion.dominant.toLowerCase();
                        return (
                          <span
                            key={name}
                            title={`${name} ${Math.round(score * 100)}%`}
                            className={`w-[2.5px] rounded-sm ${isTop ? "bg-emerald-400" : "bg-white/25"
                              }`}
                            style={{
                              height: `${Math.max(15, Math.round(score * 100))}%`,
                            }}
                          />
                        );
                      })}
                    </div>
                  </div>
                ) : (
                  <span className="text-xs text-text-muted">—</span>
                )}
              </div>
            )}
          </div>


        </div>

        {/* BOTTOM-LEFT UNIFIED RECOGNITION PANEL (simple / detailed) */}
        <div
          className={`relative z-30 m-3 flex flex-col ${hudView === "detailed"
            ? "gap-3 p-3.5 lg:absolute lg:bottom-4 lg:left-4 lg:m-0 lg:mb-0 lg:w-[390px]"
            : "gap-1.5 p-2.5 lg:absolute lg:bottom-4 lg:left-4 lg:m-0 lg:mb-0 lg:w-[290px]"
            } ${floatPanelCls}`}
        >
          {/* Header: view segs · auto-append · threshold */}
          <div className="flex flex-wrap items-center justify-between gap-1.5">
            {/* View */}
            <div className={segCls} title="Switch HUD view">
              {(["simple", "detailed"] as const).map((view) => (
                <button
                  key={view}
                  type="button"
                  onClick={() => setHudView(view)}
                  className={`${segBtnCls} capitalize ${hudView === view ? segActiveCls : segIdleCls
                    }`}
                >
                  {view}
                </button>
              ))}
            </div>

            <div>
              {/* Options pill */}
              <button
                type="button"
                onClick={() => setShowOptions((v) => !v)}
                className={`flex h-8 w-9 shrink-0 items-center justify-center rounded-md border transition-colors ${showOptions
                  ? "border-white/10 bg-white/10 text-text-primary"
                  : "border-transparent text-text-muted hover:bg-white/[0.06] hover:text-text-secondary"
                  }`}
                title="Recognition options"
                aria-label="Recognition options"
                aria-expanded={showOptions}
              >
                <SlidersHorizontal size={14} />
              </button>
            </div>
          </div>

          {showOptions && (
            <div className={`space-y-2 px-3 py-2.5 ${insetCls}`}>
              <div className="flex items-center justify-between gap-3 border-b border-white/[0.08] pb-2">
                <div className="min-w-0">
                  <p className="text-[9px] font-medium text-text-primary">
                    Auto-append
                  </p>
                  <p className="text-[8px] text-text-muted">
                    Automatically add recognized signs
                  </p>
                </div>
                <button
                  type="button"
                  role="switch"
                  aria-checked={autoDetect}
                  aria-label="Auto-append"
                  title={`Auto-append ${autoDetect ? "on" : "off"}`}
                  onClick={() => setAutoDetect((v) => !v)}
                  className="flex shrink-0 items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.05] px-2 py-1 text-[8px] font-medium text-text-secondary transition hover:bg-white/[0.1]"
                >
                  <span
                    className={`relative block h-3.5 w-7 shrink-0 rounded-full transition-colors ${autoDetect ? "bg-accent-primary" : "bg-white/20"
                      }`}
                  >
                    <span
                      className={`absolute left-0.5 top-0.5 h-2.5 w-2.5 rounded-full bg-white transition-transform ${autoDetect ? "translate-x-4" : ""
                        }`}
                    />
                  </span>
                  <span>{autoDetect ? "On" : "Off"}</span>
                </button>
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[8px]">
                  <label
                    htmlFor="confidence-threshold"
                    className="text-text-secondary"
                  >
                    Auto-append confidence ({contract.frames}f window)
                  </label>
                  <span className="font-mono font-semibold text-emerald-300">
                    {Math.round(confidenceThreshold * 100)}%
                  </span>
                </div>
                <input
                  id="confidence-threshold"
                  type="range"
                  min={0}
                  max={0.8}
                  step={0.05}
                  value={confidenceThreshold}
                  onChange={(event) =>
                    setConfidenceThreshold(Number(event.target.value))
                  }
                  className="w-full accent-emerald-400"
                />
              </div>
              <div>
                <div className="mb-1 flex items-center justify-between text-[8px]">
                  <label
                    htmlFor="time-threshold"
                    title="Inactivity fallback if both-hands-down detection does not occur"
                    className="text-text-secondary"
                  >
                    Sign end timeout
                  </label>
                  <span className="font-mono font-semibold text-sky-300">
                    {timeThreshold.toFixed(1)}s
                  </span>
                </div>
                <input
                  id="time-threshold"
                  type="range"
                  min={
                    SIGN_DETECTION_CONFIG.END.INACTIVITY_TIMEOUT_MIN_MS / 1000
                  }
                  max={
                    SIGN_DETECTION_CONFIG.END.INACTIVITY_TIMEOUT_MAX_MS / 1000
                  }
                  step={
                    SIGN_DETECTION_CONFIG.END.INACTIVITY_TIMEOUT_STEP_MS / 1000
                  }
                  value={timeThreshold}
                  onChange={(event) =>
                    setTimeThreshold(Number(event.target.value))
                  }
                  className="w-full accent-sky-400"
                />
              </div>
            </div>
          )}

          {recognitionNotice && (
            <div className="flex items-center gap-2 rounded-xl border border-rose-400/20 bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
              <ShieldAlert size={13} className="shrink-0" />
              <span>{recognitionNotice}</span>
            </div>
          )}

          {/* Body: simple readout OR detailed debug HUD, never both */}
          {hudView === "simple" ? (
            <div className={`px-3 py-2 ${insetCls}`}>
              {prediction && prediction.detected ? (
                (() => {
                  // Normalize bars relative to max score so winner always has widest bar
                  const allConfs = [
                    prediction.confidence,
                    ...prediction.top5.map((t) => t.confidence),
                  ];
                  const maxConf = Math.max(...allConfs, 0.01);
                  const winPct = Math.round(
                    (prediction.confidence / maxConf) * 100
                  );
                  return (
                    <div className="space-y-1.5">
                      {/* Winner row */}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex min-w-0 items-center gap-1.5">
                          <span className="truncate text-base font-semibold leading-tight tracking-tight text-text-primary">
                            {prediction.label}
                          </span>
                          {prediction.flag && (
                            <span
                              className={`shrink-0 rounded-full px-1.5 py-0.5 text-[9px] font-medium ${prediction.low
                                ? "bg-amber-400/15 text-amber-300"
                                : "bg-emerald-500/15 text-emerald-300"
                                }`}
                            >
                              {prediction.flag}
                            </span>
                          )}
                        </div>
                        <span className="shrink-0 font-mono text-xs font-semibold text-emerald-300">
                          {Math.round(prediction.confidence * 100)}%
                        </span>
                      </div>
                      <div className="h-1 w-full overflow-hidden rounded-full bg-white/[0.08]">
                        <div
                          className="h-full rounded-full bg-emerald-400 transition-all duration-300"
                          style={{ width: `${winPct}%` }}
                        />
                      </div>

                      {/* Alternatives — inline, compact */}
                      {prediction.top5.length > 1 && (
                        <div className="space-y-1 pt-0.5">
                          {prediction.top5.slice(1, 3).map((item, idx) => {
                            const pct = Math.round(
                              (item.confidence / maxConf) * 100
                            );
                            return (
                              <div key={idx} className="flex items-center gap-2">
                                <span className="w-[90px] shrink-0 truncate text-[10px] text-text-muted">
                                  {item.label}
                                </span>
                                <div className="relative h-0.5 flex-1 overflow-hidden rounded-full bg-white/[0.08]">
                                  <div
                                    className="h-full rounded-full bg-white/25 transition-all duration-300"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                                <span className="w-7 shrink-0 text-right font-mono text-[10px] text-text-muted">
                                  {Math.round(item.confidence * 100)}%
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>
                  );
                })()
              ) : (
                <p className="py-1 text-center text-[11px] font-medium text-text-secondary">
                  {cameraActive
                    ? "Keep your face, shoulders, elbows and both hands in frame"
                    : "Camera is off"}
                </p>
              )}
            </div>
          ) : (
            <div className={`p-3 ${insetCls}`}>
              <V2DebugPanel embedded visible />
            </div>
          )}
        </div>

        {/* RIGHT-SIDE FLOATING TRANSLATION & SPEECH PANEL */}
        <aside className="relative z-30 m-3 flex flex-col justify-between gap-5 bg-transparent p-1 lg:absolute lg:bottom-3 lg:right-3 lg:top-3 lg:m-0 lg:mb-0 lg:h-[calc(100%-1.5rem)] lg:w-[295px] lg:overflow-y-auto">
          <div className={`relative z-40 flex flex-col gap-3 p-3.5 ${floatPanelCls}`}>
            {/* Speech bubble */}
            <div className="relative">
              <div
                ref={historyScrollRef}
                role="region"
                aria-label="Recognized signs"
                className="min-h-[54px] min-w-0 touch-pan-x overscroll-x-contain overflow-x-auto overflow-y-hidden rounded-2xl border border-white/[0.1] bg-black/25 px-2.5 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
              >
                {detectedHistory.length === 0 ? (
                  <div className="flex min-h-[36px] items-center px-1">
                    <span className="whitespace-nowrap text-[11px] text-text-muted">
                      Signs appear here as you sign.
                    </span>
                  </div>
                ) : (
                  <div className="flex w-max items-stretch gap-2">
                    {detectedHistory.map((s, idx) => {
                      const stockBn = stockTranslations[normalizeGlossKey(s.gloss)];
                      const isNewest = idx === detectedHistory.length - 1;
                      return (
                        <span
                          key={idx}
                          className={`inline-flex shrink-0 flex-col items-start justify-center whitespace-nowrap rounded-xl border px-3 py-1.5 leading-tight transition-colors ${
                            isNewest
                              ? "border-accent-secondary/75 bg-accent-secondary/15"
                              : "border-white/[0.07] bg-white/[0.06]"
                          }`}
                        >
                          {stockBn ? (
                            <>
                              <span className="font-bengali text-[13px] font-semibold text-text-primary">
                                {stockBn}
                              </span>
                              <span className="mt-0.5 text-[10px] font-normal text-text-secondary">
                                {formatGlossLabel(s.gloss)}
                              </span>
                            </>
                          ) : (
                            <span className="text-xs font-medium text-text-primary">
                              {formatGlossLabel(s.gloss)}
                            </span>
                          )}
                        </span>
                      );
                    })}
                  </div>
                )}
              </div>
              {/* Speech bubble pointer toward the mood face */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -bottom-[5px] left-4 h-2.5 w-2.5 rotate-45 border-b border-r border-white/[0.1] bg-[#090a0d]"
              />
            </div>

            {/* Controls below bubble: mood face, Add a word, undo, clear */}
            <div className="flex min-w-0 items-center gap-1.5 pt-0.5">
              <span
                title={`Detected emotion: ${panelEmotion}`}
                aria-label={`Detected emotion: ${panelEmotion}`}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border text-base shadow-sm ${
                  EMOTION_BADGE_CLASSES[panelEmotion.toLowerCase()] ??
                  EMOTION_BADGE_CLASSES.neutral
                }`}
              >
                <span aria-hidden="true">
                  {EMOTION_FACE_EMOJIS[panelEmotion.toLowerCase()] ?? "😐"}
                </span>
              </span>

              <div ref={wordPickerRef} className="relative min-w-0 flex-1">
                {wordSearchOpen ? (
                  <input
                    ref={wordInputRef}
                    type="text"
                    value={wordQuery}
                    onChange={(e) => {
                      setWordQuery(e.target.value);
                      setWordHighlightIdx(0);
                    }}
                    onKeyDown={(e) => {
                      if (e.key === "Escape") {
                        setWordSearchOpen(false);
                      } else if (e.key === "ArrowDown") {
                        e.preventDefault();
                        setWordHighlightIdx((i) =>
                          Math.min(i + 1, Math.max(0, filteredWordCatalog.length - 1))
                        );
                      } else if (e.key === "ArrowUp") {
                        e.preventDefault();
                        setWordHighlightIdx((i) => Math.max(0, i - 1));
                      } else if (e.key === "Enter") {
                        e.preventDefault();
                        const chosen =
                          filteredWordCatalog[wordHighlightIdx] ??
                          filteredWordCatalog[0];
                        if (chosen) handleSelectWord(chosen.label);
                      }
                    }}
                    placeholder="Search word..."
                    aria-label="Search sign word to add"
                    className="h-8 w-full rounded-full border border-accent-secondary/75 bg-black/45 px-3 text-[11px] text-text-primary placeholder:text-text-muted focus:outline-none"
                  />
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setWordQuery("");
                      setWordHighlightIdx(0);
                      setWordSearchOpen(true);
                    }}
                    disabled={catalog.length === 0}
                    className="inline-flex h-8 w-full items-center gap-1.5 rounded-full border border-white/[0.08] bg-white/[0.05] px-3 text-[11px] font-medium text-text-secondary transition-colors hover:bg-white/[0.09] hover:text-text-primary disabled:opacity-40"
                  >
                    <Plus size={12} className="shrink-0 text-text-muted" />
                    <span className="truncate">Add a word</span>
                  </button>
                )}

                {wordSearchOpen && (
                  <div
                    role="listbox"
                    aria-label="Matching signs"
                    className="absolute left-0 right-0 top-full z-50 mt-2 max-h-52 overflow-y-auto rounded-xl border border-white/[0.1] bg-[#12151f] p-1 shadow-2xl"
                  >
                    {filteredWordCatalog.length === 0 ? (
                      <div className="px-2.5 py-2 text-[11px] text-text-muted">
                        No matching words
                      </div>
                    ) : (
                      filteredWordCatalog.map((c, idx) => {
                        const bn =
                          stockTranslations[normalizeGlossKey(c.label)] ??
                          c.stock_translation;
                        const active = idx === wordHighlightIdx;
                        return (
                          <button
                            key={c.label}
                            type="button"
                            role="option"
                            aria-selected={active}
                            onMouseDown={(e) => e.preventDefault()}
                            onMouseEnter={() => setWordHighlightIdx(idx)}
                            onClick={() => handleSelectWord(c.label)}
                            className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                              active
                                ? "bg-accent-secondary/20 text-text-primary"
                                : "text-text-secondary hover:bg-white/[0.06] hover:text-text-primary"
                            }`}
                          >
                            <span className="truncate font-bengali text-[12px] font-medium text-text-primary">
                              {bn || formatGlossLabel(c.label)}
                            </span>
                            <span className="shrink-0 text-[11px] text-text-muted">
                              {formatGlossLabel(c.label)}
                            </span>
                          </button>
                        );
                      })
                    )}
                  </div>
                )}
              </div>

              <button
                type="button"
                onClick={handleBackspace}
                disabled={detectedHistory.length === 0}
                aria-label="Undo last sign"
                title="Undo last sign"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.05] text-text-secondary transition-colors hover:bg-white/10 hover:text-text-primary disabled:opacity-35"
              >
                <ArrowLeft size={13} />
              </button>
              <button
                type="button"
                onClick={handleClear}
                disabled={detectedHistory.length === 0 && !bengaliOutput}
                aria-label="Clear all signs"
                title="Clear all recognized signs and output"
                className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-white/[0.08] bg-white/[0.05] text-text-secondary transition-colors hover:bg-white/10 hover:text-text-primary disabled:opacity-35"
              >
                <Trash2 size={13} />
              </button>
            </div>
          </div>

          <div className={`relative z-30 flex flex-col gap-3 p-3.5 ${floatPanelCls}`}>
            {hasBengaliOutput && (
              <div className="min-w-0 border-b border-white/[0.08] pb-3">
                <div
                  ref={bengaliScrollRef}
                  className="min-h-9 w-full min-w-0 touch-pan-x overscroll-x-contain overflow-x-auto overflow-y-hidden rounded-lg bg-black/25 px-2.5 py-2 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
                >
                  <p className="w-max whitespace-nowrap font-bengali text-lg font-semibold leading-relaxed text-text-primary">
                    {bengaliOutput}
                  </p>
                </div>
              </div>
            )}

            <div className="flex flex-col gap-2.5">
              {ttsSettingsOpen && (
                <div className="flex flex-col gap-2.5">
                  <div className="flex items-stretch gap-2">
                    <fieldset className="min-w-0 flex-1 rounded-xl border border-white/[0.1] p-1.5 pt-1">
                      <legend className="mx-auto px-1.5 text-[10px] font-medium text-text-muted">
                        Global voice · applies to all TTS
                      </legend>
                      <div className={`${segCls} w-full`}>
                        <button
                          type="button"
                          onClick={() => setVoiceGender("female")}
                          aria-pressed={voiceGender === "female"}
                          className={`flex-1 ${segBtnCls} ${voiceGender === "female" ? segActiveCls : segIdleCls
                            }`}
                        >
                          Female
                        </button>
                        <button
                          type="button"
                          onClick={() => setVoiceGender("male")}
                          aria-pressed={voiceGender === "male"}
                          className={`flex-1 ${segBtnCls} ${voiceGender === "male" ? segActiveCls : segIdleCls
                            }`}
                        >
                          Male
                        </button>
                      </div>
                    </fieldset>

                    <button
                      type="button"
                      onClick={() => setLiveSpeak((v) => !v)}
                      aria-label={`Gloss reader ${liveSpeak ? "On" : "Off"}`}
                      aria-pressed={liveSpeak}
                      title={`Gloss reader ${liveSpeak ? "on" : "off"} — speak each detected sign`}
                      className={`mt-1.5 inline-flex w-10 shrink-0 items-center justify-center rounded-xl border transition-colors ${
                        liveSpeak
                          ? "border-white/[0.16] bg-white/[0.09] text-text-primary hover:bg-white/[0.14]"
                          : "border-white/[0.08] bg-white/[0.03] text-text-muted hover:bg-white/[0.08] hover:text-text-secondary"
                      }`}
                    >
                      <Volume2 size={15} />
                    </button>
                  </div>

                  <div className={`${segCls} w-full`}>
                    <button
                      type="button"
                      onClick={() => setTtsEngine("free")}
                      className={`flex-1 ${segBtnCls} ${ttsEngine === "free" ? segActiveCls : segIdleCls
                        }`}
                    >
                      {standardTtsLabel}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (ttsEngine !== "elevenlabs") {
                          setShowTtsPremiumModal(true);
                        }
                      }}
                      className={`flex-1 ${segBtnCls} ${ttsEngine === "elevenlabs"
                        ? "bg-amber-400/20 text-amber-300"
                        : segIdleCls
                        }`}
                    >
                      ElevenLabs
                    </button>
                  </div>

                  {ttsEngine === "elevenlabs" && (
                    <p className="text-center text-[10px] text-amber-300/80">
                      Emotion will be added in voice
                    </p>
                  )}
                </div>
              )}

              <div className="flex h-9 w-full items-stretch overflow-hidden rounded-xl bg-accent-secondary">
                <button
                  type="button"
                  onClick={handleStreamAndSpeak}
                  disabled={detectedHistory.length === 0 || isGenerating}
                  className="flex min-w-0 flex-1 items-center justify-center gap-2 px-3 text-xs font-semibold text-white transition hover:brightness-110 active:brightness-95 disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isGenerating ? (
                    <>
                      <Loader2 size={13} className="animate-spin" />
                      Generating...
                    </>
                  ) : isPlayingAudio ? (
                    <>
                      <Volume2 size={13} className="animate-pulse" />
                      Speaking...
                    </>
                  ) : (
                    <>
                      <Volume2 size={13} />
                      Speak in Bengali
                    </>
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setTtsSettingsOpen((open) => !open)}
                  aria-label={ttsSettingsOpen ? "Hide TTS settings" : "Show TTS settings"}
                  aria-expanded={ttsSettingsOpen}
                  title="Voice & TTS settings"
                  className="flex w-9 shrink-0 items-center justify-center border-l border-black/20 text-white transition hover:bg-black/15 active:bg-black/25"
                >
                  {ttsSettingsOpen ? (
                    <ChevronDown size={15} />
                  ) : (
                    <ChevronUp size={15} />
                  )}
                </button>
              </div>
            </div>
          </div>
        </aside>
      </div>

      <ConversationNotesModal
        open={showNotes}
        onClose={() => setShowNotes(false)}
        recording={notesRecording}
        entries={notesEntries}
        onToggleRecording={toggleNotesRecording}
        onNewConversation={() => {
          notesRecordNumberRef.current = 0;
          lastSentGlossRef.current = "";
          setNotesEntries([]);
          setNotesRecording(false);
        }}
      />

      {showQr && phoneLink && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
          <div className="flex w-full max-w-sm flex-col items-center gap-4 rounded-2xl border border-white/[0.08] bg-surface p-6 shadow-2xl">
            <div className="flex w-full items-center justify-between">
              <h3 className="flex items-center gap-2 text-sm font-semibold text-text-primary">
                <Smartphone size={16} /> Scan with your phone
              </h3>
              <button
                type="button"
                onClick={() => setShowQr(false)}
                className={softPillBtn}
              >
                <X size={13} />
              </button>
            </div>

            <div className="rounded-xl bg-white p-3">
              <QRCodeSVG value={phoneLink.url} size={200} level="M" />
            </div>

            <div className="w-full space-y-1 text-center">
              <p className="break-all font-mono text-[11px] text-text-secondary">
                {phoneLink.url}
              </p>
              <p className="text-[11px] text-text-muted">
                Room {phoneLink.room} ·{" "}
                {phoneLink.temporary ? "Temporary private link" : "Saved link"}{" "}
                · {phoneStatus}
              </p>
            </div>

            <ol className="w-full space-y-1 text-[11px] leading-relaxed text-text-secondary">
              <li>1. Phone and PC on the same hotspot / WiFi.</li>
              <li>2. Scan once with your camera app and keep the tab open.</li>
              <li>3. Chrome: Advanced → Proceed. iPhone: visit this website.</li>
              <li>4. Tap Start camera → Allow.</li>
            </ol>

            <div className="flex w-full gap-2">
              <button
                type="button"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(phoneLink.url)
                    .then(() => toast.success("Link copied"))
                    .catch(() => { });
                }}
                className={`${softPillBtn} flex-1 justify-center`}
              >
                Copy link
              </button>
              <button
                type="button"
                onClick={async () => {
                  const l = await openPhoneQr(true);
                  if (l) void startCamera("phone", { link: l });
                }}
                className={`${softPillBtn} flex-1 justify-center`}
                title="Generate a one-time temporary private link"
              >
                <RefreshCw size={13} /> Temp link
              </button>
              {phoneLink.temporary && (
                <button
                  type="button"
                  onClick={async () => {
                    const l = await openPhoneQr(false);
                    if (l) void startCamera("phone", { link: l });
                  }}
                  className={`${softPillBtn} flex-1 justify-center`}
                  title="Switch back to your saved persistent link"
                >
                  Saved link
                </button>
              )}
            </div>
          </div>
        </div>
      )}

      {showTtsPremiumModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
          <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl border border-white/[0.08] bg-surface p-6 shadow-2xl">
            <div className="flex items-center gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                <ShieldAlert size={20} />
              </div>
              <div>
                <h3 className="text-sm font-semibold text-text-primary">
                  Switch to ElevenLabs premium voice?
                </h3>
                <span className="text-xs text-text-muted">
                  Expressive multilingual speech with emotion tags
                </span>
              </div>
            </div>

            <div className="flex flex-col gap-2 rounded-xl bg-black/25 p-4 text-xs leading-relaxed text-text-secondary">
              <p>
                Speech uses the ElevenLabs eleven_v3 model through your backend
                ELEVENLABS_API_KEY.
              </p>
              <p>Cloud API credits are used for every character generated.</p>
              <p className="font-medium text-amber-300">
                There is no automatic fallback. If the key is invalid or the
                quota runs out, you get an error instead of switching back to
                free mode.
              </p>
            </div>

            <div className="flex items-center justify-end gap-2 pt-1">
              <button
                type="button"
                onClick={() => setShowTtsPremiumModal(false)}
                className={softPillBtn}
              >
                Stay on free
              </button>
              <button
                type="button"
                onClick={() => {
                  setTtsEngine("elevenlabs");
                  setShowTtsPremiumModal(false);
                  toast.success("Switched to ElevenLabs premium voice.");
                }}
                className="rounded-full border border-amber-400/35 bg-amber-400/20 px-4 py-1.5 text-xs font-semibold text-amber-200 transition-colors hover:bg-amber-400/30"
              >
                Use ElevenLabs
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}