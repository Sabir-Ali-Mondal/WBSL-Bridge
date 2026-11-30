"use client";

import React, { useState, useEffect, useRef } from "react";
import { CameraFramingGuide } from "@/components/camera/CameraFramingGuide";
import { FramingWarningArea } from "@/components/camera/FramingWarningArea";
import { HolisticSkeletonOverlay } from "@/components/camera/HolisticSkeletonOverlay";
import { V2DebugPanel } from "@/components/camera/V2DebugPanel";
import { live, setLive, emitResult, resetLive } from "@/lib/liveStore";
import {
  Camera,
  CameraOff,
  Volume2,
  Trash2,
  Loader2,
  Delete,
  Plus,
  ShieldAlert,
  SlidersHorizontal,
  NotebookPen,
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

const API_BASE = "https://localhost:8200";
const WS_BASE = "wss://localhost:8200";
const NOTES_STORAGE_KEY = "wbsl-conversation-notes";
const CAPTURE_INTERVAL_MS = 33; // 30 FPS target
const JPEG_QUALITY = 0.95;
const MAX_PENDING_FRAMES = 3;
const LIVE_UI_FLUSH_MS = 100;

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
  seq?: number;
  process_fps?: number;
  dropped_frames?: number;
  skeleton?: any;
  emotion_fresh?: boolean;
}

interface CatalogSign {
  label: string;
  bengali_meaning?: string;
}

const floatPanelCls =
  "rounded-2xl bg-[#0C0D10]/85 backdrop-blur-xl shadow-2xl";
const insetCls = "rounded-xl bg-black/35";
const softPillBtn =
  "inline-flex items-center gap-1.5 rounded-lg bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-text-secondary transition-colors hover:bg-white/10 hover:text-text-primary active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";
const softPrimaryBtn =
  "inline-flex items-center justify-center gap-2 rounded-lg bg-accent-primary/15 px-4 py-1.5 text-xs font-semibold text-accent-primary transition-colors hover:bg-accent-primary/25 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";
const softDangerBtn =
  "inline-flex items-center gap-1.5 rounded-lg bg-status-error/10 px-3 py-1.5 text-xs font-semibold text-status-error transition-colors hover:bg-status-error/20 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40";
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
  const wsReconnectTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const wsReconnectAttemptRef = useRef(0);
  const cameraActiveRef = useRef(false);
  const pendingFramesRef = useRef(0);
  const frameSeqRef = useRef(0);
  const lastWsMsgAtRef = useRef(0);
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

  useEffect(() => {
    sessionIdRef.current = newSessionId();
  }, []);

  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [showSkeleton, setShowSkeleton] = useState(true);
  const [showThreshold, setShowThreshold] = useState(false);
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

  const [autoDetect, setAutoDetect] = useState(true);
  const autoDetectRef = useRef(autoDetect);
  const [streamState, setStreamState] = useState("IDLE");
  const [recognitionNotice, setRecognitionNotice] = useState<string | null>(
    null
  );
  const [catalog, setCatalog] = useState<CatalogSign[]>([]);
  const [pickSign, setPickSign] = useState("");
  const [emotion, setEmotion] = useState<EmotionResult | null>(null);
  const [emotionAvailable, setEmotionAvailable] = useState(true);
  const [emotionCounts, setEmotionCounts] = useState<Record<string, number>>(
    {}
  );
  const emotionCountsRef = useRef<Record<string, number>>({});
  const emotionCollectionActiveRef = useRef(false);
  const emotionSummary = summarizeEmotionCounts(emotionCounts);
  const [confidenceThreshold, setConfidenceThreshold] = useState(0.15);
  const confidenceThresholdRef = useRef(confidenceThreshold);

  const [buffered, setBuffered] = useState(0);
  const [captureFps, setCaptureFps] = useState(0);
  const [processFps, setProcessFps] = useState(0);
  const [wsConnected, setWsConnected] = useState(false);
  const [hudView, setHudView] = useState<"simple" | "detailed">("simple");

  const [bengaliOutput, setBengaliOutput] = useState("");
  const [isGenerating, setIsGenerating] = useState(false);
  const [isPlayingAudio, setIsPlayingAudio] = useState(false);
  const [voiceId, setVoiceId] = useState<string>("1");
  const [ttsEngine, setTtsEngine] = useState<"free" | "elevenlabs">("free");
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
    confidenceThresholdRef.current = confidenceThreshold;
  }, [confidenceThreshold]);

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
        setEmotionAvailable(!!res.data.emotion_available);
        if (res.data.contract) {
          setContract(res.data.contract);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setBackendOnline(false);
          setCertNeeded(true);
        }
      });

    axios
      .get(`${API_BASE}/api/coverage`)
      .then((res) => {
        if (cancelled) return;
        const items: CatalogSign[] = res.data.items ?? [];
        setCatalog(items);
        if (items.length) {
          setPickSign(items[0].label);
        }
      })
      .catch(() => { });

    return () => {
      cancelled = true;
    };
  }, []);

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
    setWsConnected(false);
  };

  const connectStreamSocket = () => {
    if (!cameraActiveRef.current) return;
    closeStreamSocket();
    pendingFramesRef.current = 0;
    try {
      const ws = new WebSocket(
        `${WS_BASE}/api/stream/ws?session_id=${encodeURIComponent(
          sessionIdRef.current
        )}`
      );
      ws.binaryType = "arraybuffer";
      ws.onopen = () => {
        wsReconnectAttemptRef.current = 0;
        pendingFramesRef.current = 0;
        lastWsMsgAtRef.current = performance.now();
        setWsConnected(true);
      };
      ws.onmessage = (event) => {
        lastWsMsgAtRef.current = performance.now();
        try {
          const data: StreamResult = JSON.parse(String(event.data));

          // Authoritative backpressure: pending = frames sent after the last acked seq.
          // The server only replies to frames it actually processes (stale frames are
          // dropped with no reply), so counting replies would leak +1 per dropped frame.
          if (typeof data.seq === "number") {
            const d = (frameSeqRef.current - data.seq) >>> 0;
            pendingFramesRef.current = d < 1_000_000 ? d : 0;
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
      ws.onclose = () => {
        wsRef.current = null;
        pendingFramesRef.current = 0;
        setWsConnected(false);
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
      setWsConnected(false);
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

  const openPhoneQr = async (temp = false): Promise<PhoneLink | null> => {
    try {
      const res = await axios.get<PhoneLink>(
        `${API_BASE}/api/phone/link${temp ? "?temp=true" : ""}`
      );
      setPhoneLink(res.data);
      setShowQr(true);
      setCertNeeded(false);
      return res.data;
    } catch {
      setCertNeeded(true);
      toast.error("Backend HTTPS not reachable. Accept the certificate first.");
      return null;
    }
  };

  const acquirePhoneStream = (room: string) =>
    new Promise<MediaStream>((resolve, reject) => {
      closePhoneLink();
      const sig = new WebSocket(`${WS_BASE}/ws/signal/${room}/viewer`);
      phoneSigRef.current = sig;
      let settled = false;
      const timer = setTimeout(() => {
        if (settled) return;
        settled = true;
        closePhoneLink();
        reject(new Error("Phone did not connect. Scan the QR and tap Start camera."));
      }, 120000);

      const send = (o: unknown) => {
        if (sig.readyState === WebSocket.OPEN) sig.send(JSON.stringify(o));
      };
      let chain: Promise<void> = Promise.resolve();

      sig.onopen = () => setPhoneStatus("waiting for phone");
      sig.onerror = () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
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
    setCameraError(null);
    cameraActiveRef.current = false;
    closeStreamSocket();
    if (intervalRef.current) {
      clearInterval(intervalRef.current);
      intervalRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    closePhoneLink();
    setCameraActive(false);

    try {
      sessionIdRef.current = newSessionId();
      let stream: MediaStream;

      if (source === "phone") {
        const link = opts?.link ?? phoneLink ?? (await openPhoneQr());
        if (!link) throw new Error("Could not create the phone link.");
        setShowQr(true);
        setPhoneStatus("waiting for phone");
        stream = await acquirePhoneStream(link.room);
        setShowQr(false);
      } else {
        const id = opts?.device ?? deviceIdRef.current;
        stream = await navigator.mediaDevices.getUserMedia({
          video: {
            ...(id ? { deviceId: { exact: id } } : { facingMode: "user" }),
            width: { ideal: 1280 },
            height: { ideal: 720 },
            aspectRatio: { ideal: 16 / 9 },
            frameRate: { ideal: 30, max: 30 },
          },
          audio: false,
        });
        setVideoMirrored(true);
        try {
          const list = await navigator.mediaDevices.enumerateDevices();
          setVideoDevices(list.filter((d) => d.kind === "videoinput"));
        } catch { }
      }

      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      cameraSourceRef.current = source;
      setCameraSource(source);
      cameraActiveRef.current = true;
      lastVideoTimeRef.current = -1;
      lastCaptureAtRef.current = 0;
      frameSeqRef.current = 0;
      lastWsMsgAtRef.current = performance.now();
      setCameraActive(true);
      resetLive();
      connectStreamSocket();
      if (!intervalRef.current) {
        intervalRef.current = setInterval(
          () => void doStreamTick(performance.now() / 1000),
          CAPTURE_INTERVAL_MS
        );
      }
    } catch (err) {
      cameraActiveRef.current = false;
      setCameraActive(false);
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
    cameraActiveRef.current = false;
    closeStreamSocket();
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
  };

  useEffect(() => {
    return () => {
      cameraActiveRef.current = false;
      closeStreamSocket();
      closePhoneLink();
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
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
        voice: voiceId,
        engine: ttsEngine,
      });

      if (res.data.status === "success" && res.data.audio_url) {
        const audio = new Audio(`${API_BASE}${res.data.audio_url}`);
        audio.onended = () => setIsPlayingAudio(false);
        audio.onerror = () => setIsPlayingAudio(false);
        await audio.play();
        return;
      } else if (ttsEngine === "elevenlabs") {
        toast.error(
          res.data.error || "ElevenLabs TTS failed to generate audio."
        );
        setIsPlayingAudio(false);
        return;
      }
    } catch (err: unknown) {
      if (ttsEngine === "elevenlabs") {
        const errorMsg = axios.isAxiosError(err)
          ? err.response?.data?.detail || err.message
          : "ElevenLabs TTS request failed";
        toast.error(`ElevenLabs TTS Error: ${errorMsg}`);
        setIsPlayingAudio(false);
        return;
      }
    }

    if (ttsEngine === "free" && "speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance(text);
      u.lang = "bn-IN";
      u.onend = () => setIsPlayingAudio(false);
      u.onerror = () => setIsPlayingAudio(false);
      window.speechSynthesis.speak(u);
    } else {
      setIsPlayingAudio(false);
    }
  };

  const appendGloss = (gloss: string) => {
    if (!emotionCollectionActiveRef.current) {
      resetEmotionCollection();
      emotionCollectionActiveRef.current = true;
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

  const handleAddPick = () => {
    if (!pickSign) return;
    appendGloss(pickSign);
    setBengaliOutput("");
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
      setRecognitionNotice("Sign too brief — hold slightly longer.");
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

  const doStreamTick = async (captureTime: number) => {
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
        pendingFramesRef.current >= MAX_PENDING_FRAMES &&
        performance.now() - lastWsMsgAtRef.current > 1500
      ) {
        pendingFramesRef.current = 0;
      }
      if (
        pendingFramesRef.current >= MAX_PENDING_FRAMES ||
        ws.bufferedAmount > 256 * 1024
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
    ctx.drawImage(video, 0, 0, targetW, targetH);

    const blob = await new Promise<Blob | null>((resolve) =>
      canvas.toBlob(resolve, "image/jpeg", JPEG_QUALITY)
    );
    if (!blob) return;

    if (useWs && ws.readyState === WebSocket.OPEN) {
      const seq = (frameSeqRef.current = (frameSeqRef.current + 1) >>> 0);
      const flags = 0;
      const jpegBuf = await blob.arrayBuffer();
      const packet = new ArrayBuffer(16 + jpegBuf.byteLength);
      const view = new DataView(packet);
      view.setUint32(0, seq, true);
      view.setUint8(4, flags);
      view.setFloat64(8, captureTime, true);
      new Uint8Array(packet, 16).set(new Uint8Array(jpegBuf));

      pendingFramesRef.current += 1;
      try {
        ws.send(packet);
      } catch {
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

      const res = await axios.post<StreamResult>(
        `${API_BASE}/api/stream/frame?session_id=${sessionIdRef.current}`,
        fd,
        {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 5000,
        }
      );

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
        className="flex items-center gap-1.5 rounded-l-xl px-3 py-2 text-[11px] font-medium text-text-secondary transition-colors hover:bg-white/[0.06] hover:text-text-primary"
        title="Conversation Notes"
      >
        <NotebookPen size={13} />
        Notes
      </button>
      <button
        type="button"
        onClick={toggleNotesRecording}
        className={`flex items-center gap-1.5 rounded-r-xl px-3 py-2 text-[11px] font-semibold transition-colors ${notesRecording
          ? "bg-status-error/10 text-status-error hover:bg-status-error/20"
          : "text-text-secondary hover:bg-white/[0.06] hover:text-text-primary"
          }`}
        title={
          notesRecording
            ? "Stop conversation record"
            : "Start conversation record"
        }
      >
        {notesRecording ? <Square size={12} /> : <Circle size={12} />}
        Record
      </button>
    </div>
  );

  return (
    <div className="relative h-[100dvh] w-full p-2 sm:p-3">
      <div className="fixed left-1/2 top-4 z-50 flex -translate-x-1/2 flex-col items-center gap-2">
        {!backendOnline && (
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard
                ?.writeText("python -m backend.run --reload")
                .then(() => toast.success("Start command copied"))
                .catch(() => { });
            }}
            title="Backend is not running. Click to copy: python -m backend.run --reload"
            className="flex items-center gap-2 rounded-md border border-status-error/30 bg-surface/90 px-4 py-2 text-xs font-medium text-status-error shadow-lg backdrop-blur-xl transition-colors hover:bg-status-error/20"
          >
            <span className="h-2 w-2 rounded-full bg-status-error" />
            Backend offline
          </button>
        )}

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
        className={`relative flex h-full w-full flex-col overflow-hidden rounded-2xl ${cameraSource === "phone" && cameraActive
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

        {/* Initial framing guide (fades out after 5s) */}
        <CameraFramingGuide cameraActive={cameraActive} />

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
              <button onClick={() => startCamera()} className={softPrimaryBtn}>
                <Camera size={14} />
                Allow camera access
              </button>
            </div>
          </div>
        )}

        {!cameraActive && !cameraError && (
          <div className="relative z-20 flex flex-1 flex-col items-center justify-center p-6 text-center">
            <button
              onClick={() => startCamera()}
              disabled={!backendOnline}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-accent-secondary px-5 py-2.5 text-xs font-semibold text-white transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
            >
              <Camera size={14} />
              Start camera
            </button>
          </div>
        )}

        {/* TOP-LEFT FLOATING CONTROLS & FRAMING BAR */}
        <div className="pointer-events-none relative z-30 flex flex-col items-start gap-2.5 p-3 lg:absolute lg:left-3 lg:top-3 lg:max-w-[calc(100%-21rem)] lg:p-0">
          <div className="pointer-events-auto flex flex-wrap items-center gap-2 rounded-2xl bg-[#0C0D10]/85 px-3 py-1.5 backdrop-blur-xl shadow-2xl">
            {cameraActive ? (
              <button onClick={stopCamera} className={softDangerBtn}>
                <CameraOff size={13} />
                Stop
              </button>
            ) : (
              <button
                onClick={() => startCamera()}
                disabled={!backendOnline}
                className={softPrimaryBtn}
              >
                <Camera size={13} />
                Start
              </button>
            )}

            {/* Camera source: PC / Phone */}
            <div className={segCls} title="Camera source">
              {(["pc", "phone"] as const).map((src) => (
                <button
                  key={src}
                  type="button"
                  onClick={() => startCamera(src)}
                  className={`${segBtnCls} ${cameraSource === src ? segActiveCls : segIdleCls
                    }`}
                >
                  {src === "pc" ? "PC cam" : "Phone"}
                </button>
              ))}
            </div>

            {/* Phone QR refresh button */}
            {cameraSource === "phone" && (
              <button
                type="button"
                onClick={async () => {
                  const l = await openPhoneQr();
                  if (l) void startCamera("phone", { link: l });
                }}
                className={softPillBtn}
                title="Show QR code for the phone"
              >
                <QrCode size={13} />
                QR
              </button>
            )}

            {/* Notes + Record group (small screens only) */}
            <div className="lg:hidden">{notesRecordGroup}</div>

            <button
              type="button"
              onClick={() => setShowSkeleton((v) => !v)}
              aria-label={`Skeleton ${showSkeleton ? "On" : "Off"}`}
              className={`${softPillBtn} px-2 ${showSkeleton
                ? "border-accent-primary/30 bg-accent-primary/15 text-accent-primary"
                : ""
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

          {cameraActive && (
            <div className="pointer-events-auto">
              <FramingWarningArea cameraActive={cameraActive} />
            </div>
          )}
        </div>

        {/* BOTTOM-LEFT UNIFIED RECOGNITION PANEL (simple / detailed) */}
        <div
          className={`relative z-30 mx-3 mb-3 flex flex-col lg:absolute lg:bottom-4 lg:left-4 lg:mx-0 lg:mb-0 ${hudView === "detailed"
            ? "gap-3 p-3.5 lg:w-[390px]"
            : "gap-1.5 p-2.5 lg:w-[290px]"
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

            <div className="flex items-center gap-1.5">
              {/* Auto-append pill */}
              <button
                type="button"
                role="switch"
                aria-checked={autoDetect}
                aria-label="Auto-append"
                title={`Auto-append ${autoDetect ? "on" : "off"}`}
                onClick={() => setAutoDetect((v) => !v)}
                className={`flex shrink-0 items-center gap-1 rounded-full border px-2 py-0.5 text-[10px] font-medium transition ${autoDetect
                  ? "border-accent-primary/35 bg-accent-primary/15 text-accent-primary"
                  : "border-white/[0.08] bg-white/[0.05] text-text-muted hover:bg-white/[0.1]"
                  }`}
              >
                <span
                  className={`h-1.5 w-1.5 rounded-full ${autoDetect ? "bg-accent-primary" : "bg-white/30"
                    }`}
                />
                Auto
              </button>

              {/* Threshold pill */}
              <button
                type="button"
                onClick={() => setShowThreshold((v) => !v)}
                className={`flex shrink-0 items-center gap-0.5 rounded-full border px-2 py-0.5 text-[10px] transition ${showThreshold
                  ? "border-white/20 bg-white/[0.14] text-text-primary"
                  : "border-white/[0.08] bg-white/[0.06] text-text-secondary hover:bg-white/[0.12]"
                  }`}
                title="Confidence threshold"
              >
                <SlidersHorizontal size={10} />
                {Math.round(confidenceThreshold * 100)}%
              </button>
            </div>
          </div>

          {showThreshold && (
            <div className={`px-3 py-2.5 ${insetCls}`}>
              <div className="mb-1.5 flex items-center justify-between text-[11px]">
                <label
                  htmlFor="confidence-threshold"
                  className="text-text-secondary"
                >
                  Auto-append threshold ({contract.frames}f window)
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
                    ? "Raise hands above rest line to sign"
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
        <aside className="relative z-30 mx-3 mb-3 flex flex-col justify-between gap-5 bg-transparent p-1 lg:absolute lg:bottom-3 lg:right-3 lg:top-3 lg:mx-0 lg:mb-0 lg:h-[calc(100%-1.5rem)] lg:w-[295px] lg:overflow-y-auto">
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-end gap-1.5">
              {emotionSummary && (
                <span
                  title={`Detected emotion: ${emotionSummary.dominant}`}
                  className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold capitalize tracking-wide shadow-sm ${EMOTION_BADGE_CLASSES[
                    emotionSummary.dominant.toLowerCase()
                  ] ?? EMOTION_BADGE_CLASSES.neutral
                    }`}
                >
                  <span aria-hidden="true">
                    {EMOTION_FACE_EMOJIS[
                      emotionSummary.dominant.toLowerCase()
                    ] ?? "😐"}
                  </span>
                  {emotionSummary.dominant}
                </span>
              )}
              <button
                onClick={handleBackspace}
                disabled={detectedHistory.length === 0}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0C0D10]/85 px-2.5 py-1.5 text-[11px] text-text-secondary backdrop-blur-xl transition-colors hover:bg-white/10 hover:text-text-primary disabled:opacity-35"
                title="Remove last detected sign"
              >
                <Delete size={11} />
                Back
              </button>
              <button
                onClick={handleClear}
                disabled={detectedHistory.length === 0 && !bengaliOutput}
                className="inline-flex items-center gap-1 rounded-lg bg-[#0C0D10]/85 px-2.5 py-1.5 text-[11px] text-text-secondary backdrop-blur-xl transition-colors hover:bg-white/10 hover:text-text-primary disabled:opacity-35"
                title="Clear all recognized signs and output"
              >
                <Trash2 size={11} />
                Clear
              </button>
            </div>

            {/* Recognized signs (anchored TOP) */}
            <div className={`flex flex-col gap-2.5 p-3.5 ${floatPanelCls}`}>
              <div className="flex min-w-0 items-center gap-2">
                <div
                  ref={historyScrollRef}
                  className="min-w-0 flex-1 overflow-x-auto overflow-y-hidden py-0.5 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.2)_transparent]"
                >
                  {detectedHistory.length === 0 ? (
                    <span className="whitespace-nowrap text-[11px] text-text-muted">
                      Signs appear here as you sign.
                    </span>
                  ) : (
                    <div className="flex w-max items-center gap-1.5">
                      {detectedHistory.map((s, idx) => (
                        <button
                          key={idx}
                          onClick={() => {
                            setDetectedHistory((prev) => prev.slice(0, idx));
                            emotionCollectionActiveRef.current = false;
                            resetEmotionCollection();
                            setBengaliOutput("");
                          }}
                          title="Click to remove signs from here"
                          className="shrink-0 whitespace-nowrap rounded-lg bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-text-primary transition-colors hover:bg-white/[0.15]"
                        >
                          {s.gloss}
                        </button>
                      ))}
                    </div>
                  )}
                </div>
              </div>

              <div className="flex gap-1.5">
                <select
                  value={pickSign}
                  onChange={(e) => setPickSign(e.target.value)}
                  className="min-w-0 flex-1 rounded-lg bg-black/35 px-3 py-1.5 text-[11px] text-text-primary [color-scheme:dark] focus:bg-black/50 focus:outline-none"
                >
                  {catalog.map((c) => (
                    <option
                      key={c.label}
                      value={c.label}
                      className="bg-[#0C0D10] text-slate-100"
                    >
                      {c.label}{" "}
                      {c.bengali_meaning ? `— ${c.bengali_meaning}` : ""}
                    </option>
                  ))}
                </select>

                <button
                  onClick={handleAddPick}
                  disabled={!pickSign}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/[0.08] px-2.5 py-1.5 text-[11px] font-medium text-text-primary transition-colors hover:bg-white/[0.14] disabled:opacity-40"
                >
                  <Plus size={11} />
                  Add
                </button>
              </div>
            </div>
          </div>

          {/* Bengali sentence (VERTICAL CENTER) */}
          <div className={`flex flex-col p-3.5 ${floatPanelCls}`}>
            <div
              ref={bengaliScrollRef}
              className="w-full min-w-0 overflow-x-auto overflow-y-hidden py-1 [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.2)_transparent]"
            >
              {bengaliOutput ? (
                <p className="w-max whitespace-nowrap font-bengali text-lg font-semibold leading-relaxed text-text-primary">
                  {bengaliOutput}
                </p>
              ) : (
                <span className="text-[11px] text-text-muted">
                  Translated Bengali sentence appears here.
                </span>
              )}
            </div>
          </div>

          {/* Voice & Speak */}
          <div className={`flex flex-col gap-2.5 p-3.5 ${floatPanelCls}`}>
            <div className="flex items-center justify-end">
              <div className={`${segCls} w-full`}>
                <button
                  type="button"
                  onClick={() => {
                    setTtsEngine("free");
                    setVoiceId("1");
                  }}
                  className={`flex-1 ${segBtnCls} ${ttsEngine === "free" ? segActiveCls : segIdleCls
                    }`}
                >
                  Edge TTS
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
            </div>

            <div className="grid grid-cols-2 gap-1.5">
              {(ttsEngine === "free"
                ? [
                  { id: "1", label: "Female · Nabanita" },
                  { id: "2", label: "Male · Pradeep" },
                ]
                : [
                  { id: "eleven_1", label: "Female · Sarah" },
                  { id: "eleven_2", label: "Male · George" },
                ]
              ).map((v) => (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => setVoiceId(v.id)}
                  className={`h-8 rounded-lg text-[11px] font-medium transition-colors ${voiceId === v.id
                    ? ttsEngine === "free"
                      ? "bg-accent-primary/15 text-accent-primary"
                      : "bg-amber-400/20 text-amber-300"
                    : "bg-white/[0.06] text-text-secondary hover:bg-white/10 hover:text-text-primary"
                    }`}
                >
                  {v.label}
                </button>
              ))}
            </div>

            {ttsEngine === "elevenlabs" && (
              <p className="text-[10px] text-amber-300/80">
                Emotion tags preserved: [excited], [sad], [whispers], [happy]
              </p>
            )}

            <button
              onClick={handleStreamAndSpeak}
              disabled={detectedHistory.length === 0 || isGenerating}
              className="flex h-9 w-full items-center justify-center gap-2 rounded-xl bg-accent-secondary text-xs font-semibold text-white transition hover:brightness-110 active:scale-[0.99] disabled:cursor-not-allowed disabled:opacity-40"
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
          </div>
        </aside>

        {/* BOTTOM-MID: Notes + Record group (desktop) */}
        <div className="pointer-events-auto absolute bottom-4 left-1/2 z-30 hidden -translate-x-1/2 lg:block">
          {notesRecordGroup}
        </div>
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
                  setVoiceId("eleven_1");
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