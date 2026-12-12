"""
backend/main.py
Complete FastAPI backend for WBSL Bridge.
Loads the active 98-dim temporal model and serves sign recognition, avatar
simulation, TTS, STT, and Bengali NLG.

Run:
    cd "d:\\Download\\Projects\\WBSL Bridge"
    & ".venv\\Scripts\\python.exe" -m backend.run --reload
"""

import os
import logging
import math
import time

# Suppress noisy C++/native logging from TensorFlow Lite, MediaPipe, and Abseil
os.environ["GLOG_minloglevel"] = "2"
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"
os.environ["ABSL_MIN_LOG_LEVEL"] = "2"
logging.getLogger("absl").setLevel(logging.ERROR)


class _EmotionFrameAccessLogFilter(logging.Filter):
    def filter(self, record: logging.LogRecord) -> bool:
        return "/api/stream/emotion-frame" not in record.getMessage()


_uvicorn_access_logger = logging.getLogger("uvicorn.access")
if not any(
    isinstance(access_filter, _EmotionFrameAccessLogFilter)
    for access_filter in _uvicorn_access_logger.filters
):
    _uvicorn_access_logger.addFilter(_EmotionFrameAccessLogFilter())

import asyncio
import difflib
import json
import re
import secrets
import struct
import threading
import unicodedata
from contextlib import asynccontextmanager
from pathlib import Path

from backend.config import (
    BACKEND_HOST,
    BACKEND_PORT,
    BACKEND_SCHEME,
    CORS_ORIGINS,
    PHONE_PUBLIC_BASE_URL,
)

import cv2
import numpy as np
import onnxruntime as ort
from fastapi import FastAPI, UploadFile, File, Form, HTTPException, Request, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, HTMLResponse, JSONResponse, Response, StreamingResponse
from pydantic import BaseModel

# Local imports
import backend.dtw_engine as dtw_engine
from backend.extract import (
    FACE_CACHE_IDX,
    MIN_SPAN_FRAMES,
    N_FEATURES,
    N_FRAMES,
    frame_in_use,
    make_hand_holder,
    process_holistic_frame,
    raise_state,
)
from backend.landmark_protocol import (
    MAX_PACKET_BYTES,
    is_newer_sequence,
    parse_landmark_packet,
)
from backend.emotion_engine import detect_emotion_from_frame, emotion_available
from backend.streaming import (
    get_session,
    update_span_state,
)
from backend.llm_engine import (
    generate_bengali,
    generate_bengali_with_uncertainty,
    is_llm_available,
    get_ai_config,
    stream_bengali,
    break_into_glosses,
)
from backend.lan_cert import CERT_DIR, CERT_FILE, local_ipv4s, primary_ip

# ─────────────────────────────────────────────
# PATHS
# ─────────────────────────────────────────────
# Bound ONNX Runtime's graph input memory for the active temporal model.
_ORT_OPTIONS = ort.SessionOptions()
_ORT_OPTIONS.add_session_config_entry(
    "session.max_graph_input_size", "4294967296")  # 4 GiB

ROOT = Path(__file__).resolve().parent.parent
MODELS_DIR = ROOT / "models"
RUNS_DIR = MODELS_DIR / "onnx_models"
TTS_DIR = ROOT / "backend" / "tts_output"
TTS_DIR.mkdir(exist_ok=True)

# ─────────────────────────────────────────────
# MODEL REGISTRY (auto-discovery + admin selection)
# ─────────────────────────────────────────────
SEQ_T = N_FRAMES
FEATURE_WIDTH = N_FEATURES
NON_SIGN_CLASSES = {"NONE", "BACKGROUND"}
ACTIVE_MODEL_PATH = MODELS_DIR / "active_model.json"
EMOTION_INTERVAL_SECONDS = float(
    os.environ.get("WBSL_EMOTION_INTERVAL_SECONDS", "5")
)
if not math.isfinite(EMOTION_INTERVAL_SECONDS) or EMOTION_INTERVAL_SECONDS <= 0:
    raise ValueError("WBSL_EMOTION_INTERVAL_SECONDS must be a positive number.")
EMOTION_ON_SPAN_END = os.environ.get("WBSL_EMOTION_ON_SPAN_END", "1") == "1"

# MediaPipe's module-level _holistic is shared by every session; serialize it.
_HOLISTIC_LOCK = threading.Lock()
_EMOTION_LOCK = threading.Lock()
MAX_BROWSER_EMOTION_BYTES = 1_000_000
BROWSER_EMOTION_MIN_INTERVAL_SECONDS = 5.0


def _detect_emotion_serialized(frame: np.ndarray) -> dict:
    with _EMOTION_LOCK:
        return detect_emotion_from_frame(frame)


def _decode_and_detect_browser_emotion(raw: bytes) -> dict:
    frame = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    if frame is None:
        raise ValueError("Could not decode emotion image.")
    if frame.shape[0] > 4096 or frame.shape[1] > 4096:
        raise ValueError("Emotion image dimensions exceed 4096 pixels.")
    return detect_emotion_from_frame(frame)


def _browser_emotion_status(sess) -> str:
    if not emotion_available():
        return "unavailable"
    return "active" if sess.last_emotion_at is not None else "waiting_for_frame"


def _find_classes_file(onnx_file, folder):
    """Locate the label list for a graph.

    Training names the two artefacts inconsistently — ``sign_mlp.onnx`` ships
    ``sign_classes.json`` while ``sign_video_lstm.onnx`` ships
    ``sign_video_classes.json`` (no ``lstm``), so a literal
    ``<stem>_classes.json`` lookup misses them. Try, in order:
    the exact stem, the folder's only ``*classes*.json``, then the stem with a
    trailing ``_lstm`` / ``_unified`` / ``_video`` stripped."""
    stem = onnx_file.stem
    candidates = [onnx_file.with_name(stem + "_classes.json")]

    globbed = sorted(folder.glob("*classes*.json"))
    if len(globbed) == 1:
        candidates.append(globbed[0])          # unambiguous: this run's labels
    for suffix in ("_lstm", "_unified", "_video"):
        if stem.endswith(suffix):
            candidates.append(onnx_file.with_name(stem[: -len(suffix)] + "_classes.json"))
    candidates.append(folder / "sign_classes.json")

    for cand in candidates:
        if cand.exists():
            return cand
    return None


def _discover_models():
    """Scan models/ and models/onnx_models/* for .onnx artefacts.

    Returns a list of descriptors (newest run first)."""
    found = []
    search = []
    if RUNS_DIR.is_dir():
        search.extend(sorted([d for d in RUNS_DIR.iterdir() if d.is_dir()]))
    search.append(MODELS_DIR)

    for idx, folder in enumerate(search):
        run = RUNS_DIR.name + "/" + folder.name if folder is not RUNS_DIR else "flat"
        try:
            duration = float((folder / "duration.json").read_text(encoding="utf-8")) \
                if (folder / "duration.json").exists() else 0.0
        except Exception:
            duration = 0.0
        for onnx_file in sorted(folder.glob("*.onnx")):
            # a .onnx.data sibling means weights live outside the graph
            external = onnx_file.with_suffix(".onnx.data")
            classes_file = _find_classes_file(onnx_file, folder)
            classes = []
            if classes_file:
                try:
                    classes = json.loads(classes_file.read_text(encoding="utf-8"))
                except Exception:
                    classes = []
            name = onnx_file.stem
            input_width = None
            input_rank = None
            frames = None
            try:
                probe = ort.InferenceSession(
                    str(onnx_file), providers=["CPUExecutionProvider"])
                shape = probe.get_inputs()[0].shape
                input_rank = len(shape)
                input_width = shape[-1] if isinstance(shape[-1], int) else None
                if input_rank >= 3 and isinstance(shape[-2], int):
                    frames = shape[-2]
            except Exception as exc:                   # noqa: BLE001
                print(f"[WBSL Backend] Skipping unloadable graph {onnx_file}: {exc}")
                continue
            if input_rank != 3 or frames != SEQ_T:
                print(
                    f"[WBSL Backend] Skipping {onnx_file}: expected rank-3 "
                    f"input with {SEQ_T} frames, got rank={input_rank}, frames={frames}"
                )
                continue
            if input_width != FEATURE_WIDTH:
                print(
                    f"[WBSL Backend] Skipping {onnx_file}: input width "
                    f"{input_width} != {FEATURE_WIDTH}"
                )
                continue
            avatar_dir = folder / "avatar"
            has_avatar = avatar_dir.is_dir()
            if not classes:
                print(f"[WBSL Backend] Skipping {onnx_file}: no class list found")
                continue
            try:
                mtime = onnx_file.stat().st_mtime
            except OSError:
                mtime = 0.0
            found.append({
                "run": run,
                "order": idx,
                "name": name,
                "label": f"{name}  ·  {run}",
                "path": str(onnx_file),
                "classes_path": str(classes_file) if classes_file else None,
                "classes": len(classes),
                "temporal": True,
                "input_width": input_width,
                "input_rank": input_rank,
                "frames": frames,
                "endpoint": "/api/stream/frame",
                "has_avatar": has_avatar,
                "report": {},
                "confusion": {},
                "has_external_data": external.exists(),
                "size_mb": round(onnx_file.stat().st_size / (1024 * 1024), 2)
                if onnx_file.exists() else 0.0,
                "mtime": mtime,
                "duration_s": duration,
            })

    # Newest artefact first. The mtime is what decides: the training script
    # writes <base>.onnx and then <base>.onnx.data, so if the external-weights
    # file is newer it must win the race, otherwise a 9:01 run folder looks
    # older than a 8:28 one and the stale model is selected.
    for d in found:
        data_file = Path(d["path"]).with_suffix(".onnx.data")
        if data_file.exists():
            try:
                d["mtime"] = max(d["mtime"], data_file.stat().st_mtime)
            except OSError:
                pass
    found.sort(key=lambda d: d["mtime"], reverse=True)
    return [d for d in found if d["classes"] > 0]


class ModelRegistry:
    """Holds the discovered artefacts and the currently loaded model.

    ``reload(path=None)`` rescans the folder and swaps the active graph in
    place, so the admin panel can switch models without restarting uvicorn."""

    def __init__(self):
        self.models = []
        self.active = None
        self.session = None
        self.input_name = None
        self.classes = []
        self.temporal_session = None
        self.temporal_input = None
        self.temporal_classes = []
        self.report = {}
        self.confusion = {}
        self.error = None
        self.reload()

    # ── discovery ───────────────────────────────────────────
    def reload(self, path=None):
        self.models = _discover_models()
        self.error = None
        if not self.models:
            self.error = (
                f"No .onnx model with a matching *_classes.json was found under "
                f"{RUNS_DIR}. Train a model first."
            )
            print(f"[WBSL Backend] WARNING: {self.error}")
            return {"ok": False, "detail": self.error, "models": []}

        target = None
        if path:
            target = next((m for m in self.models if m["path"] == path), None)
            if target is None:
                return {"ok": False, "detail": f"Model not found: {path}"}
        else:
            wanted = None
            if ACTIVE_MODEL_PATH.exists():
                try:
                    wanted = json.loads(
                        ACTIVE_MODEL_PATH.read_text(encoding="utf-8")).get("path")
                except Exception:
                    wanted = None
            if wanted:
                target = next((m for m in self.models if m["path"] == wanted), None)
                if target is None:
                    print(f"[WBSL Backend] Configured model missing, using newest: {wanted}")
            if target is None:
                target = next((m for m in self.models if m["temporal"]), self.models[0])

        try:
            # Both graphs are (re)loaded in lock-step so the running rule index
            # and the temporal clip predictor always refer to the same run.
            self.session = ort.InferenceSession(
                target["path"], sess_options=_ORT_OPTIONS,
                providers=["CPUExecutionProvider"])
            self.input_name = self.session.get_inputs()[0].name
            self.classes = json.loads(
                Path(target["classes_path"]).read_text(encoding="utf-8"))
            report_file = Path(target["path"]).parent / "daily_report.json"
            confusion_file = Path(target["path"]).parent / "confusion_matrix.json"
            self.report = {}
            self.confusion = {}
            for path, key in ((report_file, "report"), (confusion_file, "confusion")):
                if path.exists():
                    try:
                        value = json.loads(path.read_text(encoding="utf-8"))
                    except (OSError, json.JSONDecodeError) as exc:
                        print(f"[WBSL Backend] Could not load {path.name}: {exc}")
                    else:
                        if key == "report":
                            self.report = value
                        else:
                            self.confusion = value
            self.temporal_session = None
            self.temporal_input = None
            self.temporal_classes = []
            if target["temporal"]:
                self.temporal_session = self.session
                self.temporal_input = self.input_name
                self.temporal_classes = self.classes
        except Exception as exc:                       # noqa: BLE001
            self.error = f"Failed to load {target['name']}: {exc}"
            print(f"[WBSL Backend] ERROR: {self.error}")
            return {"ok": False, "detail": self.error, "models": self.models}

        self.active = target
        try:
            ACTIVE_MODEL_PATH.write_text(
                json.dumps({"path": target["path"], "name": target["name"],
                            "run": target["run"]}, indent=2),
                encoding="utf-8")
        except OSError as exc:
            print(f"[WBSL Backend] Could not persist active model: {exc}")

        print(f"[WBSL Backend] Active model: {target['label']} "
              f"({'temporal' if target['temporal'] else 'static'}, "
              f"{len(self.classes)} classes)")
        dtw_ok = dtw_engine.init_engine(Path(target["path"]).parent, self.classes)
        print(f"[WBSL Backend] Hybrid DTW+DL v2 engine: {'READY' if dtw_ok else 'ONNX-only fallback'}")
        return {"ok": True, "active": target, "models": self.models}

    # ── accessors used by the prediction routes ─────────────
    @property
    def active_classes(self):
        return self.temporal_classes if self.temporal_session else self.classes

    def active_id(self):
        return self.active["path"] if self.active else None

    def public_models(self):
        aid = self.active_id()
        return [{**m, "active": m["path"] == aid} for m in self.models]


REGISTRY = ModelRegistry()

# Module-level names the prediction routes read. They mirror the registry at
# all times; _sync_model_globals() is called once here and again after every
# admin reload, so health/predict never disagree with the admin panel.
session = REGISTRY.session
INPUT_NAME = REGISTRY.input_name
CLASSES = REGISTRY.classes
unified_session = REGISTRY.temporal_session
UNIFIED_INPUT = REGISTRY.temporal_input
UNIFIED_CLASSES = REGISTRY.temporal_classes
ACTIVE_MODEL = REGISTRY.active
ACTIVE_CLASSES = REGISTRY.active_classes


def _active_run_dir():
    """Return the bundle directory for the currently selected ONNX model."""
    active = REGISTRY.active
    if not active:
        return None
    return Path(active["path"]).parent


def _available_model_classes():
    """Return sign labels in the active model vocabulary."""
    return [
        label for label in REGISTRY.active_classes
        if label not in NON_SIGN_CLASSES
    ]


# ─────────────────────────────────────────────
# FASTAPI APP
# ─────────────────────────────────────────────

def _active_translation_path() -> Path | None:
    """Return the en-to-bn-stock.json path inside the active model folder."""
    run_dir = _active_run_dir()
    if not run_dir:
        return None
    from backend.tts_engine import GLOSS_STOCK_FILENAME
    return run_dir / GLOSS_STOCK_FILENAME


def _active_stock_translations() -> dict[str, str]:
    """Load the cached stock gloss->Bengali dictionary for the active model."""
    path = _active_translation_path()
    if path is None:
        return {}
    try:
        from backend.tts_engine import load_gloss_translations
        return load_gloss_translations(path=path)
    except Exception:
        return {}


def _build_catalog():
    classes = _available_model_classes()
    run_dir = _active_run_dir()
    avatar_dir = run_dir / "avatar" if run_dir else None
    stock_dict = _active_stock_translations()
    from backend.tts_engine import normalize_gloss_key
    catalog = [
        {
            "id": str(i),
            "label": c,
            "stock_translation": stock_dict.get(normalize_gloss_key(c)),
            "bengali_meaning": stock_dict.get(normalize_gloss_key(c)) or c.replace("_", " ").title(),
            "category": "Alphabet" if len(c) == 1 and c.isalpha() else "Word",
            "type": "word",
            "has_landmarks": bool(avatar_dir and (avatar_dir / c).is_dir()),
            "has_avatar": bool(avatar_dir and (avatar_dir / c).is_dir()),
            "language": "ISL",
        }
        for i, c in enumerate(classes)
    ]
    return catalog


def _coverage_summary():
    """Report avatar-data coverage for the active model vocabulary."""
    recognized = [c for c in REGISTRY.active_classes if c not in NON_SIGN_CLASSES]
    run_dir = _active_run_dir()
    avatar_dir = run_dir / "avatar" if run_dir else None
    available = (
        {folder.name.upper() for folder in avatar_dir.iterdir() if folder.is_dir()}
        if avatar_dir and avatar_dir.is_dir()
        else set()
    )
    covered = [label for label in recognized if label in available]
    missing = [label for label in recognized if label not in available]
    return {
        "total_classes": len(recognized),
        "with_avatar_data": len(covered),
        "missing_avatar_data": missing,
        "with_landmark_sequences": len(covered),
        "missing_sequences": missing,
    }


def _sync_model_globals():
    """Rebind module-level inference handles from the registry.

    Called at startup and after every admin reload, so the frame/clip routes,
    /api/system/health and the sign catalog never disagree with the panel."""
    global session, INPUT_NAME, CLASSES, unified_session, UNIFIED_INPUT
    global UNIFIED_CLASSES, ACTIVE_MODEL, ACTIVE_CLASSES, sign_catalog
    session = REGISTRY.session
    INPUT_NAME = REGISTRY.input_name
    CLASSES = REGISTRY.classes
    unified_session = REGISTRY.temporal_session
    UNIFIED_INPUT = REGISTRY.temporal_input
    UNIFIED_CLASSES = REGISTRY.temporal_classes
    ACTIVE_MODEL = REGISTRY.active
    ACTIVE_CLASSES = REGISTRY.active_classes
    sign_catalog = _build_catalog()     # catalog mirrors the running model


sign_catalog = _build_catalog()
_sync_model_globals()


def _warm_recognition():
    """JIT-warm the DTW kernels and run one dummy recognition so the first
    real sign is not slow (numba cache=True keeps this cheap)."""
    try:
        dtw_engine.kernel_warmup()
        if REGISTRY.session is not None and REGISTRY.active_classes:
            dummy = np.zeros((1, N_FRAMES, N_FEATURES), np.float32)
            dtw_engine.hybrid_recognize(
                dummy,
                REGISTRY.session,
                REGISTRY.input_name,
                REGISTRY.active_classes,
            )
        print("[WBSL Backend] recognition warmup complete.")
    except Exception as exc:
        print(f"[WBSL Backend] recognition warmup skipped: {exc}")


@asynccontextmanager
async def lifespan(_app: FastAPI):
    _warm_recognition()
    yield


app = FastAPI(title="WBSL Bridge Backend", version="0.2.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=list(CORS_ORIGINS),
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

def _check_model_available(path):
    """Ensure the selected graph matches the active 64x98 feature contract."""
    desc = next((m for m in REGISTRY.models if m["path"] == path), None)
    if desc is None:
        return f"Model not in registry: {path}"
    if (
        desc.get("input_rank") == 3
        and desc.get("frames") == SEQ_T
        and desc.get("input_width") == FEATURE_WIDTH
    ):
        return None
    return (
        f"'{desc['name']}' does not match the required "
        f"(batch, {SEQ_T}, {FEATURE_WIDTH}) model input."
    )


@app.get("/api/system/health")
def health(response: Response):
    from backend.tts_engine import get_tts_mode
    ai = get_ai_config()
    active = REGISTRY.active or {}
    tts_mode: str | None = None
    tts_mode_error: str | None = None
    try:
        tts_mode = get_tts_mode()
    except ValueError as exc:
        tts_mode_error = str(exc)
    response.headers["Cache-Control"] = "public, max-age=5"
    return {
        "api": True,
        "model": REGISTRY.session is not None,
        "tts": tts_mode_error is None,
        "tts_mode": tts_mode,
        **({"tts_mode_error": tts_mode_error} if tts_mode_error else {}),
        "llm": is_llm_available(),
        "inference_mode": ai["provider"],
        "ai_mode": ai["mode"],
        "llm_model": ai["model"],
        "dataset_version": "v0.1",
        "model_version": active.get("name", "unavailable"),
        "unified": REGISTRY.temporal_session is not None,
        "active_classes": len(REGISTRY.active_classes),
        "vocabulary_classes": len(_available_model_classes()),
        "active_model": REGISTRY.active["name"] if REGISTRY.active else None,
        "model_run": REGISTRY.active["run"] if REGISTRY.active else None,
        "model_path": REGISTRY.active_id(),
        "model_error": REGISTRY.error,
        # Publish the temporal model contract so clients can match their stream
        # buffers to the exact input expected by the active model.
        "contract": {
            "kind": "temporal",
            "input_rank": active.get("input_rank"),
            "frames": active.get("frames", SEQ_T),
            "feature_width": active.get("input_width"),
            "feature_kind": "shoulder_box_98",
            "endpoint": active.get("endpoint", "/api/stream/frame"),
            "ws_endpoint": "/api/stream/ws",
        },
        "recognition_config": dtw_engine.get_recognition_config(),
        "sequence_coverage": _coverage_summary(),
        "emotion_available": emotion_available(),
    }


# ─────────────────────────────────────────────
# MODEL REGISTRY (admin panel)
# ─────────────────────────────────────────────
class ModelSelectRequest(BaseModel):
    path: str


@app.get("/api/admin/models")
def admin_list_models():
    """Every discovered model plus which one is currently serving predictions."""
    return {
        "models": REGISTRY.public_models(),
        "active": REGISTRY.active,
        "active_path": REGISTRY.active_id(),
        "scan_dir": str(RUNS_DIR),
        "error": REGISTRY.error,
    }


@app.post("/api/admin/models/rescan")
def admin_rescan_models():
    """Re-scan models/onnx_models and hot-load the newest / configured model."""
    result = REGISTRY.reload()
    if not result["ok"]:
        raise HTTPException(status_code=404, detail=result["detail"])
    _sync_model_globals()
    return {"models": REGISTRY.public_models(), "active": REGISTRY.active}


@app.post("/api/admin/models/activate")
def admin_activate_model(payload: ModelSelectRequest):
    """Switch the serving model at runtime (no restart required)."""
    was_active = REGISTRY.active_id()
    availability = _check_model_available(payload.path)
    if availability:
        raise HTTPException(status_code=409, detail=availability)
    result = REGISTRY.reload(payload.path)
    if not result["ok"]:
        REGISTRY.reload(was_active)     # roll back to the model that was serving
        return {"ok": False, "detail": result["detail"],
                "models": REGISTRY.public_models()}
    _sync_model_globals()
    return {"ok": True, "active": REGISTRY.active,
            "models": REGISTRY.public_models()}


@app.get("/api/admin/model/report")
def admin_model_report():
    return REGISTRY.report or {}


@app.get("/api/admin/model/confusion")
def admin_model_confusion():
    return REGISTRY.confusion or {}


@app.get("/api/admin/model/avatar-list")
def admin_avatar_list():
    run_dir = _active_run_dir()
    avatar_dir = run_dir / "avatar" if run_dir else None
    if not avatar_dir or not avatar_dir.is_dir():
        return {"glosses": []}
    return {
        "glosses": sorted(folder.name for folder in avatar_dir.iterdir() if folder.is_dir())
    }


@app.get("/api/admin/model/training-data")
def admin_training_data(
    page: int = 1,
    limit: int = 12,
    search: str = "",
    category: str = "",
    dialect: str = "",
):
    """Paginate the training clips archived with the active model."""
    if category and category.lower() not in {"alphabet", "word"}:
        raise HTTPException(422, "category must be 'Alphabet' or 'Word'.")
    run_dir = _active_run_dir()
    feature_dir = run_dir / "training_data" / "features" if run_dir else None
    metadata_file = feature_dir / "extract_report.json" if feature_dir else None
    metadata = {}
    if metadata_file and metadata_file.is_file():
        try:
            metadata = json.loads(metadata_file.read_text(encoding="utf-8"))
        except (OSError, json.JSONDecodeError) as exc:
            logging.exception("Could not read archived extraction report %s", metadata_file)
            raise HTTPException(500, "Could not read the active model's training-data metadata.") from exc

    dataset_name = re.split(r"[\\/]", str(metadata.get("dataset", "")))[-1]
    dataset_dialect = (
        dataset_name[:-6]
        if dataset_name.upper().endswith("_VIDEO")
        else dataset_name or "Unspecified"
    )
    clips_by_gloss = {}
    for source in metadata.get("videos", []):
        if source.get("status") != "kept":
            continue
        gloss = source.get("gloss")
        if not gloss:
            continue
        clips_by_gloss.setdefault(gloss, []).append({
            "row": source.get("row"),
            "source_video": source.get("path"),
            "dialect": source.get("dialect") or dataset_dialect,
        })

    available = []
    if feature_dir and feature_dir.is_dir():
        for gloss in _available_model_classes():
            path = feature_dir / f"{gloss}.npy"
            if not path.is_file():
                continue
            try:
                clips = np.load(path, mmap_mode="r", allow_pickle=False)
            except (OSError, ValueError) as exc:
                logging.exception("Could not read archived training data %s", path)
                raise HTTPException(500, f"Could not read archived training data for {gloss}.") from exc
            if clips.ndim != 3 or clips.shape[1:] != (N_FRAMES, N_FEATURES):
                raise HTTPException(500, f"Archived training data for {gloss} has an invalid shape.")
            sign_category = "Alphabet" if len(gloss) == 1 and gloss.isalpha() else "Word"
            gloss_dialects = sorted({
                source["dialect"] for source in clips_by_gloss.get(gloss, [])
            }) or [dataset_dialect]
            if (
                search.lower() in gloss.lower()
                and (not category or sign_category.lower() == category.lower())
                and (not dialect or dialect in gloss_dialects)
            ):
                available.append({
                    "gloss": gloss,
                    "category": sign_category,
                    "dialects": gloss_dialects,
                    "clip_count": int(clips.shape[0]),
                })

    available_dialects = sorted({
        source["dialect"]
        for sources in clips_by_gloss.values()
        for source in sources
    }) or [dataset_dialect]
    if dialect and dialect not in available_dialects:
        raise HTTPException(422, "dialect must match a dialect available in the active model's training data.")
    total = len(available)
    page = max(1, page)
    limit = max(1, min(limit, 1000))
    start = (page - 1) * limit
    return {
        "items": available[start : start + limit],
        "total": total,
        "page": page,
        "limit": limit,
        "total_pages": max(1, (total + limit - 1) // limit),
        "model_id": run_dir.name if run_dir else None,
        "dialects": available_dialects,
    }


@app.get("/api/admin/model/training-data/{gloss}/clips/{clip_index}")
def admin_training_clip(gloss: str, clip_index: int):
    """Load one feature sequence from the active model's archived dataset."""
    if gloss not in _available_model_classes():
        raise HTTPException(404, "Training gloss not found for the active model.")
    run_dir = _active_run_dir()
    path = run_dir / "training_data" / "features" / f"{gloss}.npy" if run_dir else None
    if not path or not path.is_file():
        raise HTTPException(404, "This model does not have archived training data.")
    try:
        clips = np.load(path, mmap_mode="r", allow_pickle=False)
    except (OSError, ValueError) as exc:
        logging.exception("Could not read archived training data %s", path)
        raise HTTPException(500, f"Could not read archived training data for {gloss}.") from exc
    if clips.ndim != 3 or clips.shape[1:] != (N_FRAMES, N_FEATURES):
        raise HTTPException(500, f"Archived training data for {gloss} has an invalid shape.")
    if clip_index < 0 or clip_index >= clips.shape[0]:
        raise HTTPException(404, "Training clip not found.")
    frames = np.asarray(clips[clip_index], dtype=np.float32)
    if not np.isfinite(frames).all():
        raise HTTPException(500, "Archived training clip contains invalid feature values.")
    if REGISTRY.temporal_session is None or not REGISTRY.temporal_classes:
        raise HTTPException(409, "The active model cannot classify training clips.")
    try:
        logits = REGISTRY.temporal_session.run(
            None,
            {REGISTRY.temporal_input: frames[np.newaxis].astype(np.float32)},
        )[0][0]
    except Exception as exc:
        logging.exception("Could not classify archived training clip %s[%d]", gloss, clip_index)
        raise HTTPException(500, "Could not classify this training clip with the active model.") from exc
    if (
        logits.ndim != 1
        or len(logits) != len(REGISTRY.temporal_classes)
        or not np.isfinite(logits).all()
    ):
        raise HTTPException(500, "The active model returned an invalid training-clip prediction.")
    probabilities = np.exp(logits - logits.max())
    probabilities /= probabilities.sum()
    order = np.argsort(probabilities)[::-1][:3]
    predicted = REGISTRY.temporal_classes[int(order[0])]
    sources = []
    source_report = run_dir / "training_data" / "features" / "extract_report.json"
    if source_report.is_file():
        try:
            sources = json.loads(source_report.read_text(encoding="utf-8")).get("videos", [])
        except (OSError, json.JSONDecodeError) as exc:
            logging.exception("Could not read archived extraction report %s", source_report)
            raise HTTPException(500, "Could not read the active model's training-data metadata.") from exc
    source_video = next(
        (
            source.get("path")
            for source in sources
            if source.get("gloss") == gloss
            and source.get("status") == "kept"
            and source.get("row") == clip_index
        ),
        None,
    )
    return {
        "gloss": gloss,
        "clip_index": clip_index,
        "clip_count": int(clips.shape[0]),
        "frame_count": int(frames.shape[0]),
        "feature_width": int(frames.shape[1]),
        "frames": frames.tolist(),
        "source_video": source_video,
        "prediction": predicted,
        "correct": predicted == gloss,
        "confidence": float(probabilities[order[0]]),
        "top3": [
            {
                "label": REGISTRY.temporal_classes[int(index)],
                "confidence": float(probabilities[index]),
            }
            for index in order
        ],
    }


# ─────────────────────────────────────────────
# PREDICTION: frame stream → span state machine → temporal model
# ─────────────────────────────────────────────


def _span_duration(timestamps):
    if len(timestamps) < 2:
        return 1.0 / 30.0
    intervals = np.diff(np.asarray(timestamps, dtype=np.float64))
    intervals = intervals[np.isfinite(intervals) & (intervals > 0)]
    if not len(intervals):
        return len(timestamps) / 30.0
    return float(len(timestamps) * np.median(intervals))


def _recognize_stream_clip(clip, emotion, hands_detected, fps=None):
    t0 = time.perf_counter()
    res = dtw_engine.hybrid_recognize(
        clip,
        REGISTRY.session,
        REGISTRY.input_name,
        REGISTRY.active_classes,
    )
    infer_ms = (time.perf_counter() - t0) * 1000.0

    dbg = res.get("debug") or {}
    cands = dbg.get("candidates", [])
    dl_top = " ".join(cands[i] for i in dbg.get("dl_order", [])[:5])
    dtw_top = " ".join(cands[i] for i in dbg.get("dtw_order", [])[:5])
    rb = res.get("r_best")
    rb_txt = f"{rb:.2f}" if isinstance(rb, (int, float)) else "--"
    fps_txt = (
        f" | fps {fps:.1f}" if isinstance(fps, (int, float)) and fps else ""
    )

    # Mirrors dl_nondl_recognize_v2.py console output.
    print(
        f"[{time.strftime('%H:%M:%S')}] {res['label']} "
        f"conf {res['confidence']*100:3.0f} | {res.get('flag')} | "
        f"DL: {dl_top} | DTW: {dtw_top} | "
        f"{infer_ms:.0f} ms | p1 {dbg.get('p1', 0)*100:3.0f}% "
        f"rbest {rb_txt} | {res.get('note')}{fps_txt}"
    )

    return {
        "ready": True,
        "label": res["label"],
        "confidence": res["confidence"],
        "margin": res["margin"],
        "frames_used": N_FRAMES,
        "state": "IDLE",
        "emotion": emotion,
        "hands_detected": hands_detected,
        "top3": res["top3"],
        "flag": res.get("flag"),
        "low": res.get("low", False),
        "note": res.get("note", "ok"),
        "tta_stability": res.get("tta_stability"),
        "r_best": res.get("r_best"),
        "dtw_active": res.get("dtw_active", False),
        "infer_ms": round(infer_ms, 1),
        "debug": res.get("debug"),
    }


def _pack_skeleton(frame_data: dict | None) -> dict | None:
    """v2-parity skeleton: 8 pose points, 2x21 hand points, full face cache."""
    if frame_data is None:
        return None
    pose = frame_data["pose"]
    hands = frame_data["hands"]
    face = frame_data["face"]
    face_ok = bool(frame_data["face_ok"])

    def _pt(arr):
        if not np.isfinite(arr[0]) or not np.isfinite(arr[1]):
            return None
        return [round(float(arr[0]), 4), round(float(arr[1]), 4)]

    # 0=LSH 1=RSH 2=LEL 3=REL 4=LWR 5=RWR 6=LHIP 7=RHIP  (v2 draws all 8)
    pose_pts = [
        [round(float(pose[i, 0]), 4), round(float(pose[i, 1]), 4), round(float(pose[i, 3]), 2)]
        if np.isfinite(pose[i, 0]) and np.isfinite(pose[i, 1])
        else None
        for i in range(8)
    ]
    hand_pts = [
        [_pt(hands[h, k]) for k in range(21)]
        if np.isfinite(hands[h, 0, 0])
        else None
        for h in (0, 1)
    ]
    face_full = [_pt(p) for p in face] if face_ok else []
    face_key = []
    if face_ok and len(face) >= 21:
        f_mouth = (
            [round(float((face[19, 0] + face[20, 0]) / 2), 4), round(float((face[19, 1] + face[20, 1]) / 2), 4)]
            if np.isfinite(face[19, 0]) and np.isfinite(face[20, 0])
            else None
        )
        face_key = [_pt(face[0]), f_mouth, _pt(face[1])]

    held = frame_data.get("held", np.zeros(2, bool))
    return {
        "pose": pose_pts,
        "hands": hand_pts,
        "face": face_key,
        "face_full": face_full,
        "face_ok": face_ok,
        "hands_present": [bool(np.isfinite(hands[h, 0, 0])) for h in (0, 1)],
        "held": [bool(held[0]), bool(held[1])],
        "W": int(frame_data["W"]),
        "H": int(frame_data["H"]),
    }


def _process_decoded_frame_inner(
    sess,
    fr: np.ndarray | None,
    mode: str,
    recording: bool,
    timestamp: float,
    profile: dict,
    extracted_frame: dict | None = None,
    browser_extracted: bool = False,
) -> dict:
    """Run v2 landmark extraction, span state machine, and hybrid recognition."""
    if sess.mode != mode:
        sess.reset(mode)

    if browser_extracted:
        emotion = sess.last_emotion
        sess._last_emotion_fresh = False
    else:
        now = time.monotonic()
        emotion_fresh = (
            sess.last_emotion_at is None
            or now - sess.last_emotion_at >= EMOTION_INTERVAL_SECONDS
        )
        if emotion_fresh:
            emotion_start = time.perf_counter()
            sess.last_emotion = _detect_emotion_serialized(fr)
            profile["emotion_ms"] = (time.perf_counter() - emotion_start) * 1000.0
            sess.last_emotion_at = now
        sess._last_emotion_fresh = emotion_fresh
        emotion = sess.last_emotion
    if browser_extracted:
        frame_data = extracted_frame
    else:
        with _HOLISTIC_LOCK:
            frame_data = process_holistic_frame(fr, profile)
    skeleton = _pack_skeleton(frame_data)
    if frame_data is None:
        pose = hands = face = None
        in_use = np.zeros(2, dtype=bool)
        features = None
        complete = False
        hands_detected = 0
        raised_now = False
        lowered_now = False
        sess._last_raised = False
    else:
        pose = frame_data["pose"]
        hands, held_flags = sess.hand_holder(pose, frame_data["hands"])
        frame_data["hands"] = hands
        frame_data["held"] = held_flags
        skeleton = _pack_skeleton(frame_data)
        face = frame_data["face"]
        w_proc, h_proc = frame_data["W"], frame_data["H"]
        in_use = frame_data["in_use"]
        features = None  # recomputed by build_clip2 at span end
        complete = False
        hands_detected = int(in_use.sum())
        raised_now, lowered_now = raise_state(pose, w_proc, h_proc)
        sess._last_raised = bool(raised_now)

    if mode == "manual":
        if recording:
            if not sess.manual_recording:
                sess.reset("manual")
                sess.manual_recording = True
            sess.frames.append(frame_data)
            sess.features.append((len(sess.features), features, complete))
            sess.timestamps.append(timestamp)
            return {
                "ready": False,
                "buffered": len(sess.frames),
                "state": "SIGN",
                "emotion": emotion,
                "hands_detected": hands_detected,
                "skeleton": skeleton,
            }
        if not sess.manual_recording:
            return {
                "ready": False,
                "buffered": 0,
                "state": "IDLE",
                "emotion": emotion,
                "hands_detected": hands_detected,
                "skeleton": skeleton,
            }
        sess.manual_recording = False
        frames_buf = list(sess.frames)
        duration = _span_duration(sess.timestamps)
        sess.frames = []
        sess.features = []
        sess.timestamps = []
        if len(frames_buf) < MIN_SPAN_FRAMES:
            return {
                "ready": False,
                "buffered": 0,
                "state": "IDLE",
                "detail": "span_too_short",
                "emotion": emotion,
                "hands_detected": hands_detected,
                "skeleton": skeleton,
            }
        clip_start = time.perf_counter()
        clip = dtw_engine.build_clip2(frames_buf, duration, n_tta=4)
        profile["clip_build_ms"] = (time.perf_counter() - clip_start) * 1000.0
        if clip is None:
            return {
                "ready": False,
                "buffered": 0,
                "state": "IDLE",
                "detail": "incomplete_span",
                "emotion": emotion,
                "hands_detected": hands_detected,
                "skeleton": skeleton,
            }
        if EMOTION_ON_SPAN_END and not browser_extracted:
            emotion = _detect_emotion_serialized(fr) or emotion
            sess.last_emotion = emotion
            sess.last_emotion_at = time.monotonic()
            sess._last_emotion_fresh = True
        res = _recognize_stream_clip(
            clip, emotion, hands_detected,
            fps=getattr(sess, "last_process_fps", None),
        )
        profile["recognition_ms"] = res.get("infer_ms", 0.0)
        res["skeleton"] = skeleton
        return res

    prev_state = sess.state
    state = update_span_state(
        sess, raised_now, lowered_now, frame_data, features, complete, timestamp
    )
    if state != prev_state or state == "SPAN_COMPLETE":
        print(
            f"[STREAM] {time.strftime('%H:%M:%S')} state={state} "
            f"buf={len(sess.frames)} raised={raised_now} mode={mode}"
        )

    if state == "SPAN_COMPLETE":
        frames_buf = list(sess.frames)
        duration = _span_duration(sess.timestamps)
        sess.frames = []
        sess.features = []
        sess.timestamps = []
        sess.pre_roll.clear()
        clip_start = time.perf_counter()
        clip = dtw_engine.build_clip2(frames_buf, duration, n_tta=4)
        profile["clip_build_ms"] = (time.perf_counter() - clip_start) * 1000.0
        if clip is None:
            return {
                "ready": False,
                "buffered": 0,
                "state": "IDLE",
                "detail": "incomplete_span",
                "emotion": emotion,
                "hands_detected": hands_detected,
                "skeleton": skeleton,
            }
        if EMOTION_ON_SPAN_END and not browser_extracted:
            emotion = _detect_emotion_serialized(fr) or emotion
            sess.last_emotion = emotion
            sess.last_emotion_at = time.monotonic()
            sess._last_emotion_fresh = True
        res = _recognize_stream_clip(
            clip, emotion, hands_detected,
            fps=getattr(sess, "last_process_fps", None),
        )
        profile["recognition_ms"] = res.get("infer_ms", 0.0)
        res["skeleton"] = skeleton
        return res

    return {
        "ready": False,
        "buffered": len(sess.frames),
        "state": state,
        "detail": "no_pose" if frame_data is None else None,
        "emotion": emotion,
        "hands_detected": hands_detected,
        "skeleton": skeleton,
    }


def _process_decoded_frame(
    sess,
    fr,
    mode,
    recording,
    timestamp,
    profile: dict | None = None,
    extracted_frame: dict | None = None,
    browser_extracted: bool = False,
) -> dict:
    profile = profile if profile is not None else {}
    process_start = time.perf_counter()
    out = _process_decoded_frame_inner(
        sess,
        fr,
        mode,
        recording,
        timestamp,
        profile,
        extracted_frame=extracted_frame,
        browser_extracted=browser_extracted,
    )
    profile["server_process_ms"] = (time.perf_counter() - process_start) * 1000.0
    out["profile"] = profile
    sk = out.get("skeleton") or {}
    present = sk.get("hands_present") or [False, False]
    out["raised"] = bool(getattr(sess, "_last_raised", False))
    out["awaiting_release"] = bool(sess.need_lower)
    out["face_ok"] = bool(sk.get("face_ok", False))
    out["hands_visible"] = int(sum(1 for p in present if p))
    out["hands_raised"] = int(out.get("hands_detected", 0))
    out["rec_n"] = len(sess.frames)
    out["rec_s"] = (
        round(float(timestamp - sess.timestamps[0]), 2) if sess.timestamps else 0.0
    )
    out["emotion_fresh"] = (
        False if browser_extracted else bool(getattr(sess, "_last_emotion_fresh", False))
    )
    if browser_extracted:
        out["emotion_status"] = _browser_emotion_status(sess)
    return out


def _process_browser_landmark_packet(sess, packet, packet_bytes: int) -> dict:
    if packet.pose is None:
        frame_data = None
    else:
        pose = packet.pose[:, :4].astype(np.float32, copy=False)
        hands = np.full((2, 21, 3), np.nan, np.float32)
        if packet.left_hand is not None:
            hands[0] = packet.left_hand[:, :3]
        if packet.right_hand is not None:
            hands[1] = packet.right_hand[:, :3]
        face = np.full((len(FACE_CACHE_IDX), 3), np.nan, np.float32)
        if packet.face is not None:
            face[:] = packet.face[:, :3]
        frame_data = {
            "pose": pose,
            "hands": hands,
            "face": face,
            "face_ok": packet.face is not None,
            "in_use": frame_in_use(pose, packet.width, packet.height),
            "held": np.zeros(2, bool),
            "W": packet.width,
            "H": packet.height,
        }

    sess.max_span_s = packet.max_span_s
    profile = {
        "browser_inference_ms": packet.inference_ms,
        "landmark_packet_bytes": packet_bytes,
    }
    return _process_decoded_frame(
        sess,
        None,
        packet.mode,
        packet.recording,
        packet.capture_time,
        profile,
        extracted_frame=frame_data,
        browser_extracted=True,
    )


def _browser_landmark_group(
    frame: dict,
    field: str,
    point_count: int,
    dimensions: int,
) -> np.ndarray | None:
    if field not in frame:
        raise HTTPException(400, f"Landmark frame is missing '{field}'.")
    points = frame[field]
    if points is None:
        return None
    if not isinstance(points, list) or len(points) != point_count:
        raise HTTPException(
            400,
            f"'{field}' must be null or contain exactly {point_count} points.",
        )
    for point in points:
        if (
            not isinstance(point, list)
            or len(point) != dimensions
            or any(
                isinstance(value, bool)
                or not isinstance(value, (int, float))
                or not math.isfinite(float(value))
                for value in point
            )
        ):
            raise HTTPException(400, f"'{field}' contains an invalid point.")
    result = np.asarray(points, dtype=np.float32)
    if not np.isfinite(result).all():
        raise HTTPException(400, f"'{field}' contains out-of-range values.")
    return result


def _build_browser_landmark_clip(
    raw_frames: list,
    duration: float,
) -> tuple[dict, int]:
    if not raw_frames:
        raise HTTPException(400, "A non-empty landmark sequence is required.")
    if len(raw_frames) > 600:
        raise HTTPException(413, "Landmark sequence is too large.")

    frame_data: list[dict | None] = []
    expected_dimensions: tuple[int, int] | None = None
    for frame in raw_frames:
        if not isinstance(frame, dict):
            raise HTTPException(400, "Every raw landmark frame must be an object.")
        width = frame.get("width")
        height = frame.get("height")
        if (
            type(width) is not int
            or type(height) is not int
            or not 8 <= width <= 8192
            or not 8 <= height <= 8192
        ):
            raise HTTPException(400, "Landmark frame dimensions are invalid.")
        dimensions = (width, height)
        if expected_dimensions is None:
            expected_dimensions = dimensions
        elif dimensions != expected_dimensions:
            raise HTTPException(
                400,
                "Landmark frame dimensions must remain consistent within a sign.",
            )

        pose = _browser_landmark_group(frame, "pose", 8, 4)
        left_hand = _browser_landmark_group(frame, "left_hand", 21, 3)
        right_hand = _browser_landmark_group(frame, "right_hand", 21, 3)
        face = _browser_landmark_group(frame, "face", len(FACE_CACHE_IDX), 3)
        if pose is None:
            frame_data.append(None)
            continue

        hands = np.full((2, 21, 3), np.nan, np.float32)
        if left_hand is not None:
            hands[0] = left_hand
        if right_hand is not None:
            hands[1] = right_hand
        face_points = np.full((len(FACE_CACHE_IDX), 3), np.nan, np.float32)
        if face is not None:
            face_points[:] = face
        frame_data.append(
            {
                "pose": pose,
                "hands": hands,
                "face": face_points,
                "face_ok": face is not None,
                "in_use": frame_in_use(pose, width, height),
                "held": np.zeros(2, dtype=bool),
                "W": width,
                "H": height,
            }
        )

    holder = make_hand_holder()
    hands_detected = 0
    for frame in frame_data:
        if frame is None:
            continue
        frame["hands"], frame["held"] = holder(frame["pose"], frame["hands"])
        hands_detected = max(
            hands_detected,
            sum(bool(np.isfinite(hand[0, 0])) for hand in frame["hands"]),
        )

    clip = dtw_engine.build_clip2(frame_data, duration, n_tta=4)
    if clip is None:
        raise HTTPException(422, "No usable landmark frames were received.")
    return clip, hands_detected


@app.post("/api/recognize/landmark-sequence")
async def recognize_landmark_sequence(payload: dict):
    """Recognize a browser landmark sequence after backend repair and extraction."""
    if REGISTRY.session is None:
        raise HTTPException(503, "No recognition model is loaded.")

    raw_frames = payload.get("raw_frames")
    if raw_frames is not None:
        if not isinstance(raw_frames, list):
            raise HTTPException(400, "'raw_frames' must be a list.")
        duration = payload.get("duration")
        if (
            isinstance(duration, bool)
            or not isinstance(duration, (int, float))
            or not math.isfinite(float(duration))
            or duration < 0
        ):
            raise HTTPException(400, "Duration must be a finite non-negative number.")
        clip, hands_detected = _build_browser_landmark_clip(
            raw_frames,
            float(duration),
        )
        return _recognize_stream_clip(
            clip,
            payload.get("emotion"),
            hands_detected,
            fps=None,
        )

    frames = payload.get("frames")
    if not isinstance(frames, list) or not frames:
        raise HTTPException(400, "A non-empty landmark sequence is required.")
    if len(frames) > 600:
        raise HTTPException(413, "Landmark sequence is too large.")

    valid = []
    for frame in frames:
        if not isinstance(frame, list) or len(frame) != N_FEATURES:
            raise HTTPException(400, "Every frame must contain exactly 98 features.")
        arr = np.asarray(frame, dtype=np.float32)
        if not np.isfinite(arr).all():
            raise HTTPException(400, "Features must contain only finite values.")
        valid.append(arr)

    duration = payload.get("duration", 0.0)
    if not isinstance(duration, (int, float)):
        duration = 0.0
    duration = float(duration)
    if not math.isfinite(duration) or duration < 0:
        duration = 0.0
    for arr in valid:
        arr[97] = duration

    source = np.stack(valid).astype(np.float32, copy=False)
    if len(source) == N_FRAMES:
        resampled = source
    else:
        indices = np.linspace(0, len(source) - 1, N_FRAMES)
        lower = np.floor(indices).astype(int)
        upper = np.ceil(indices).astype(int)
        weights = (indices - lower)[:, None]
        resampled = (
            source[lower] * (1.0 - weights)
            + source[upper] * weights
        ).astype(np.float32)

    clip = resampled[None]
    result = _recognize_stream_clip(
        {
            "feats": clip,
            "variants": [clip],
            "parts": None,
            "real": np.ones(N_FRAMES, dtype=bool),
            "note": "browser landmark sequence",
        },
        None,
        len(valid),
        fps=None,
    )
    return result


@app.post("/api/stream/frame")
async def stream_frame(
    session_id: str = "default",
    file: UploadFile = File(...),
    mode: str = Form(default="auto"),
    recording: bool = Form(default=False),
    capture_time: float | None = Form(default=None),
    max_span_s: float = Form(default=6.0),
    capture_encode_ms: float | None = Form(default=None),
):
    if REGISTRY.session is None:
        raise HTTPException(409, "No model loaded.")
    if mode not in {"auto", "manual"}:
        raise HTTPException(422, "mode must be 'auto' or 'manual'")
    if capture_time is not None and not math.isfinite(capture_time):
        raise HTTPException(400, "capture_time must be finite")
    if not math.isfinite(max_span_s) or not 2.0 <= max_span_s <= 12.0:
        raise HTTPException(400, "max_span_s must be between 2 and 12 seconds")
    if capture_encode_ms is not None and (
        not math.isfinite(capture_encode_ms) or capture_encode_ms < 0
    ):
        raise HTTPException(400, "capture_encode_ms must be finite and non-negative")

    raw = await file.read()
    decode_start = time.perf_counter()
    fr = cv2.imdecode(np.frombuffer(raw, np.uint8), cv2.IMREAD_COLOR)
    decode_ms = (time.perf_counter() - decode_start) * 1000.0
    if fr is None:
        raise HTTPException(400, detail="Could not decode image")
    sess = get_session(session_id)
    sess.max_span_s = float(max_span_s)
    timestamp = capture_time if capture_time is not None else time.monotonic()
    profile = {"jpeg_bytes": len(raw), "decode_ms": decode_ms}
    if capture_encode_ms is not None:
        profile["capture_encode_ms"] = float(capture_encode_ms)
    return _process_decoded_frame(sess, fr, mode, recording, timestamp, profile)


@app.post("/api/stream/emotion-frame")
async def stream_browser_emotion_frame(
    request: Request,
    session_id: str = "default",
    interval_s: float = BROWSER_EMOTION_MIN_INTERVAL_SECONDS,
):
    """Process an occasional browser JPEG without entering the sign-frame queue."""
    if not math.isfinite(interval_s) or interval_s <= 0:
        raise HTTPException(422, "interval_s must be a positive number.")
    if not emotion_available():
        raise HTTPException(503, "Emotion recognition is unavailable.")
    minimum_interval_s = max(interval_s, BROWSER_EMOTION_MIN_INTERVAL_SECONDS)

    content_length = request.headers.get("content-length")
    if content_length is not None:
        try:
            if int(content_length) > MAX_BROWSER_EMOTION_BYTES:
                raise HTTPException(413, "Emotion image is too large.")
        except ValueError as exc:
            raise HTTPException(400, "Invalid Content-Length.") from exc

    sess = get_session(session_id)
    requested_at = time.monotonic()
    if (
        sess.browser_emotion_last_at is not None
        and requested_at - sess.browser_emotion_last_at < minimum_interval_s
    ):
        return JSONResponse(
            status_code=202,
            content={"emotion_fresh": False, "emotion_status": "rate_limited"},
        )
    if not _EMOTION_LOCK.acquire(blocking=False):
        return JSONResponse(
            status_code=202,
            content={"emotion_fresh": False, "emotion_status": "busy"},
        )

    sess.browser_emotion_last_at = requested_at
    inference_task = None
    try:
        raw_parts = []
        raw_size = 0
        async for part in request.stream():
            raw_size += len(part)
            if raw_size > MAX_BROWSER_EMOTION_BYTES:
                raise HTTPException(413, "Emotion image is too large.")
            raw_parts.append(part)
        if not raw_size:
            raise HTTPException(400, "Emotion image body is empty.")

        started_at = time.perf_counter()
        inference_task = asyncio.create_task(
            asyncio.to_thread(_decode_and_detect_browser_emotion, b"".join(raw_parts))
        )
        try:
            emotion = await asyncio.shield(inference_task)
        except asyncio.CancelledError:
            try:
                await asyncio.shield(inference_task)
            except Exception:
                pass
            raise
        except ValueError as exc:
            raise HTTPException(400, str(exc)) from exc

        sess.last_emotion = emotion
        sess.last_emotion_at = time.monotonic()
        sess._last_emotion_fresh = False
        return {
            "emotion": emotion,
            "emotion_fresh": True,
            "emotion_status": "active",
            "processing_ms": round((time.perf_counter() - started_at) * 1000.0, 2),
            "image_bytes": raw_size,
        }
    finally:
        _EMOTION_LOCK.release()


_WS_HEADER_FMT = "<IB3xdd"
_WS_HEADER_SIZE = struct.calcsize(_WS_HEADER_FMT)  # 24 bytes
_WS_PROFILE_FMT = "<IB3xddf"
_WS_PROFILE_HEADER_SIZE = struct.calcsize(_WS_PROFILE_FMT)  # 28 bytes
_WS_PROFILE_FLAG = 4


@app.websocket("/api/stream/ws")
async def stream_ws(
    websocket: WebSocket,
    session_id: str = "default",
    max_span_s: float = 6.0,
):
    """Persistent WebSocket stream with bounded latest-frame queue (drops stale frames)."""
    await websocket.accept()
    if REGISTRY.session is None:
        await websocket.close(code=1013, reason="No model loaded.")
        return

    sess = get_session(session_id)
    if not math.isfinite(max_span_s) or not 2.0 <= max_span_s <= 12.0:
        await websocket.close(code=1008, reason="max_span_s must be between 2 and 12 seconds")
        return
    sess.max_span_s = float(max_span_s)
    latest_lock = asyncio.Lock()
    has_frame = asyncio.Event()
    latest_item: dict | None = None
    dropped_frames = 0
    closed = False

    async def receiver():
        nonlocal latest_item, dropped_frames, closed
        try:
            while True:
                msg = await websocket.receive()
                received_at = time.perf_counter()
                if msg.get("type") == "websocket.disconnect":
                    break
                data = msg.get("bytes")
                if not data or len(data) <= _WS_HEADER_SIZE:
                    continue
                seq, flags, capture_time, max_span_s = struct.unpack_from(
                    _WS_HEADER_FMT, data, 0
                )
                capture_encode_ms = None
                header_size = _WS_HEADER_SIZE
                if flags & _WS_PROFILE_FLAG:
                    if len(data) <= _WS_PROFILE_HEADER_SIZE:
                        continue
                    capture_encode_ms = struct.unpack_from("<f", data, 24)[0]
                    if not math.isfinite(capture_encode_ms) or capture_encode_ms < 0:
                        capture_encode_ms = None
                    header_size = _WS_PROFILE_HEADER_SIZE
                mode = "manual" if (flags & 1) else "auto"
                recording = bool(flags & 2)
                if not math.isfinite(capture_time):
                    capture_time = time.monotonic()
                if not math.isfinite(max_span_s) or not 2.0 <= max_span_s <= 12.0:
                    max_span_s = 6.0
                jpeg_bytes = data[header_size:]
                async with latest_lock:
                    if latest_item is not None:
                        dropped_frames += 1
                    latest_item = {
                        "seq": seq,
                        "mode": mode,
                        "recording": recording,
                        "capture_time": capture_time,
                        "max_span_s": float(max_span_s),
                        "capture_encode_ms": capture_encode_ms,
                        "received_at": received_at,
                        "jpeg": jpeg_bytes,
                    }
                    has_frame.set()
        except WebSocketDisconnect:
            pass
        except Exception:
            pass
        finally:
            closed = True
            has_frame.set()

    async def processor():
        nonlocal latest_item
        ema_proc_dt = 0.05
        last_done = time.perf_counter()
        while True:
            await has_frame.wait()
            async with latest_lock:
                item = latest_item
                latest_item = None
                has_frame.clear()
                dropped = dropped_frames
            if item is None:
                if closed:
                    break
                continue
            queue_wait_ms = max(
                0.0, (time.perf_counter() - item["received_at"]) * 1000.0
            )

            def _run_one():
                sess.max_span_s = float(item["max_span_s"])
                decode_start = time.perf_counter()
                fr = cv2.imdecode(
                    np.frombuffer(item["jpeg"], np.uint8), cv2.IMREAD_COLOR
                )
                decode_ms = (time.perf_counter() - decode_start) * 1000.0
                if fr is None:
                    return None
                try:
                    profile = {
                        "jpeg_bytes": len(item["jpeg"]),
                        "decode_ms": decode_ms,
                        "queue_wait_ms": queue_wait_ms,
                    }
                    if item["capture_encode_ms"] is not None:
                        profile["capture_encode_ms"] = item["capture_encode_ms"]
                    return _process_decoded_frame(
                        sess,
                        fr,
                        item["mode"],
                        item["recording"],
                        item["capture_time"],
                        profile,
                    )
                except Exception as exc:
                    import traceback
                    traceback.print_exc()
                    print(f"[STREAM] frame error: {exc}")
                    return None

            result = await asyncio.to_thread(_run_one)
            if result is None:
                # Still reply, so the client's seq ledger advances instead of
                # pinning pendingFramesRef at the ceiling forever.
                result = {"ready": False, "state": sess.state, "detail": "frame_error"}

            now = time.perf_counter()
            dt = now - last_done
            last_done = now
            if 0.0 < dt < 2.0:
                ema_proc_dt = 0.85 * ema_proc_dt + 0.15 * dt

            result["seq"] = item["seq"]
            result["process_fps"] = round(1.0 / max(ema_proc_dt, 1e-4), 1)
            result["dropped_frames"] = dropped
            sess.last_process_fps = result["process_fps"]

            try:
                await websocket.send_json(result)
            except WebSocketDisconnect:
                break
            except Exception as send_exc:
                # A serialization hiccup must not kill the stream; only a real
                # disconnect stops it. The receiver's `closed` flag terminates
                # the loop on genuine teardown.
                print(f"[STREAM] send failed: {send_exc}")

    recv_task = asyncio.create_task(receiver())
    proc_task = asyncio.create_task(processor())
    try:
        await asyncio.gather(recv_task, proc_task)
    finally:
        for t in (recv_task, proc_task):
            if not t.done():
                t.cancel()


@app.websocket("/api/stream/landmarks")
async def stream_landmarks(websocket: WebSocket, session_id: str = "default"):
    """Experimental landmark-only stream with a one-packet latest-frame queue."""
    await websocket.accept()
    if REGISTRY.session is None:
        await websocket.close(code=1013, reason="No model loaded.")
        return

    sess = get_session(session_id)
    latest_lock = asyncio.Lock()
    has_packet = asyncio.Event()
    latest_item = None
    dropped_packets = 0
    closed = False
    last_seq = None

    async def receiver():
        nonlocal latest_item, dropped_packets, closed, last_seq
        try:
            while True:
                data = await websocket.receive_bytes()
                if len(data) > MAX_PACKET_BYTES:
                    await websocket.close(code=1009, reason="Landmark packet too large.")
                    break
                try:
                    packet = parse_landmark_packet(data, session_id)
                except ValueError as exc:
                    logging.warning("Rejected landmark packet: %s", exc)
                    await websocket.close(code=1008, reason=str(exc)[:123])
                    break

                if not is_newer_sequence(packet.seq, last_seq):
                    await websocket.close(
                        code=1008, reason="Stale or duplicate landmark sequence."
                    )
                    break
                last_seq = packet.seq

                async with latest_lock:
                    if latest_item is not None:
                        dropped_packets += 1
                    latest_item = {
                        "packet": packet,
                        "packet_bytes": len(data),
                        "received_at": time.perf_counter(),
                    }
                    has_packet.set()
        except WebSocketDisconnect:
            pass
        except RuntimeError as exc:
            logging.info("Landmark WebSocket receiver stopped: %s", exc)
            try:
                await websocket.close(code=1003, reason="Binary landmark packets required.")
            except RuntimeError as close_exc:
                logging.debug("Landmark WebSocket already closed: %s", close_exc)
        finally:
            closed = True
            has_packet.set()

    async def processor():
        nonlocal latest_item
        ema_proc_dt = 0.05
        last_done = time.perf_counter()
        while True:
            await has_packet.wait()
            async with latest_lock:
                item = latest_item
                latest_item = None
                has_packet.clear()
                dropped = dropped_packets
            if item is None:
                if closed:
                    break
                continue

            packet = item["packet"]
            queue_wait_ms = max(
                0.0, (time.perf_counter() - item["received_at"]) * 1000.0
            )

            try:
                result = await asyncio.to_thread(
                    _process_browser_landmark_packet,
                    sess,
                    packet,
                    item["packet_bytes"],
                )
                result["profile"]["queue_wait_ms"] = queue_wait_ms
            except Exception:
                logging.exception("Browser landmark frame processing failed.")
                result = {
                    "ready": False,
                    "state": sess.state,
                    "detail": "frame_error",
                    "emotion": sess.last_emotion,
                    "emotion_fresh": False,
                    "emotion_status": _browser_emotion_status(sess),
                    "profile": {
                        "browser_inference_ms": packet.inference_ms,
                        "landmark_packet_bytes": item["packet_bytes"],
                        "queue_wait_ms": queue_wait_ms,
                    },
                }

            now = time.perf_counter()
            dt = now - last_done
            last_done = now
            if 0.0 < dt < 2.0:
                ema_proc_dt = 0.85 * ema_proc_dt + 0.15 * dt
            result["seq"] = packet.seq
            result["process_fps"] = round(1.0 / max(ema_proc_dt, 1e-4), 1)
            result["dropped_frames"] = dropped
            sess.last_process_fps = result["process_fps"]
            try:
                await websocket.send_json(result)
            except WebSocketDisconnect:
                break
            except RuntimeError as exc:
                logging.info("Landmark WebSocket sender stopped: %s", exc)
                break

    recv_task = asyncio.create_task(receiver())
    proc_task = asyncio.create_task(processor())
    try:
        await asyncio.gather(recv_task, proc_task)
    finally:
        for task in (recv_task, proc_task):
            if not task.done():
                task.cancel()


@app.get("/api/coverage")
def coverage():
    """Vocabulary and avatar-data coverage for the active model."""
    summary = _coverage_summary()
    stock_dict = _active_stock_translations()
    from backend.tts_engine import normalize_gloss_key
    return {
        **summary,
        "by_category": {
            cat: {
                "total": sum(1 for s in sign_catalog if s["category"] == cat),
                "with_avatar_data": sum(
                    1 for s in sign_catalog
                    if s["category"] == cat and s["has_avatar"]
                ),
            }
            for cat in sorted({s["category"] for s in sign_catalog})
        },
        "items": [
            {
                "label": s["label"],
                "bengali": stock_dict.get(normalize_gloss_key(s["label"])) or s["bengali_meaning"],
                "stock_translation": stock_dict.get(normalize_gloss_key(s["label"])),
                "category": s["category"],
                "has_landmarks": s["has_avatar"],
                "has_avatar": s["has_avatar"],
            }
            for s in sign_catalog
        ],
        "active_model": REGISTRY.active["name"] if REGISTRY.active else None,
        "endpoint": (REGISTRY.active or {}).get("endpoint", "/api/stream/frame"),
    }


@app.get("/api/simulation/frames")
def simulation_frames(label: str = ""):
    """Serve the active model's per-sign avatar arrays."""
    run_dir = _active_run_dir()
    if not run_dir:
        raise HTTPException(status_code=404, detail="No active model")

    normalized = label.upper().replace(" ", "_")
    if normalized not in _available_model_classes():
        raise HTTPException(status_code=404, detail=f"No avatar data for '{label}'")
    avatar_dir = run_dir / "avatar" / normalized
    if not avatar_dir.is_dir():
        raise HTTPException(status_code=404, detail=f"No avatar data for '{label}'")

    try:
        hands = np.load(avatar_dir / "hands.npy", allow_pickle=False)
        pose = np.load(avatar_dir / "pose.npy", allow_pickle=False)
        timestamps = np.load(avatar_dir / "t.npy", allow_pickle=False)
        face_path = avatar_dir / "face.npy"
        face = np.load(face_path, allow_pickle=False) if face_path.is_file() else None
    except (OSError, ValueError) as exc:
        raise HTTPException(
            status_code=500, detail=f"Could not load avatar data for '{normalized}': {exc}"
        ) from exc

    frame_count = hands.shape[0] if hands.ndim else 0
    if (
        hands.ndim != 3
        or hands.shape[1:] != (42, 3)
        or frame_count == 0
        or pose.shape != (frame_count, 8, 4)
        or timestamps.shape != (frame_count,)
        or (face is not None and face.shape != (frame_count, 19, 3))
    ):
        raise HTTPException(
            status_code=422, detail=f"Avatar data for '{normalized}' has invalid shapes"
        )

    result = {
        "frames": hands.tolist(),
        "pose": pose.tolist(),
        "times": timestamps.tolist(),
        "points": 42,
        "count": frame_count,
        "source": f"avatar:{normalized}",
        "width": FEATURE_WIDTH,
    }
    if face is not None:
        result["face_avatar"] = face.tolist()
    return result


# ─────────────────────────────────────────────
# NLG: Gloss → Bengali via Gemma 4 E4B
# ─────────────────────────────────────────────
class NLGRequest(BaseModel):
    gloss: str
    emotion: dict | None = None

    def meta(self) -> dict:
        return {"emotion": self.emotion}


class NLGSequenceRequest(BaseModel):
    sequence: list[dict]


@app.get("/api/nlg/status")
def nlg_status():
    ai = get_ai_config()
    return {
        "llm_available": is_llm_available(),
        "engine": ai["model"],
        "endpoint": ai["base_url"],
        "inference_mode": ai["provider"],
        "stream": ai["stream"],
        "reasoning": ai["reasoning"],
    }


@app.post("/api/nlg/generate")
def nlg_generate(payload: NLGRequest):
    result = generate_bengali(payload.gloss, meta=payload.meta())
    return result


@app.post("/api/nlg/stream")
def nlg_stream(payload: NLGRequest):
    """Server-Sent Events stream of the Bengali translation as it is written."""
    ai = get_ai_config()

    def event_source():
        for event in stream_bengali(payload.gloss, meta=payload.meta()):
            yield f"data: {json.dumps(event, ensure_ascii=False)}\n\n"
        yield "data: [DONE]\n\n"

    return StreamingResponse(
        event_source(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "X-Engine": ai["model"],
        },
    )


@app.post("/api/nlg/generate-sequence")
def nlg_generate_sequence(payload: NLGSequenceRequest):
    result = generate_bengali_with_uncertainty(payload.sequence)
    return result


# ─────────────────────────────────────────────
# TEXT TO SIGN (simple mapping for demo)
# ─────────────────────────────────────────────
class TextToSignRequest(BaseModel):
    text: str


@app.get("/api/text-to-sign/vocabulary")
def text_to_sign_vocabulary():
    glosses = _available_model_classes()
    return {"glosses": glosses, "available_signs": len(glosses)}


def _clean_token_boundary(t: str) -> str:
    """Strip leading and trailing punctuation (ASCII & Unicode) while keeping word content and marks."""
    s = t.strip()
    while s and unicodedata.category(s[0])[0] in ("P", "S"):
        s = s[1:].strip()
    while s and unicodedata.category(s[-1])[0] in ("P", "S"):
        s = s[:-1].strip()
    return s


def _normalize_label(s: str) -> str:
    """Normalize whitespace, underscores, and hyphens to single spaces."""
    return re.sub(r"[\s_-]+", " ", s).lower().strip()


def _match_offline_vocabulary(text: str, available_classes: list[str]) -> dict:
    """Matches input text against the active model's vocabulary without hardcoded maps.

    Applies exact matching, generic normalization, and ambiguity-checked fuzzy matching.
    Preserves token boundaries and handles surrounding punctuation.
    """
    if not available_classes:
        return {
            "gloss_sequence": [],
            "unsupported_concepts": [text.strip()] if text.strip() else [],
            "status": "unresolved",
        }

    # Build normalized lookups from active model labels
    norm_to_label = {}
    label_word_counts = {}
    for lbl in available_classes:
        norm = _normalize_label(lbl)
        if not norm:
            continue
        norm_to_label[norm] = lbl
        label_word_counts[norm] = len(norm.split())
        condensed = norm.replace(" ", "")
        if condensed not in norm_to_label:
            norm_to_label[condensed] = lbl

    raw_tokens = text.split()
    if not raw_tokens:
        return {
            "gloss_sequence": [],
            "unsupported_concepts": [],
            "status": "unresolved",
        }

    # Extract cleaned and normalized representation for each token
    tokens_info = []
    for raw_t in raw_tokens:
        clean_t = _clean_token_boundary(raw_t)
        norm_t = _normalize_label(clean_t) if clean_t else _normalize_label(raw_t)
        tokens_info.append({"raw": raw_t, "clean": clean_t, "norm": norm_t})

    meaningful_tokens = [t for t in tokens_info if t["norm"]]
    if not meaningful_tokens:
        return {
            "gloss_sequence": [],
            "unsupported_concepts": [],
            "status": "unresolved",
        }

    max_n = max(label_word_counts.values(), default=1)
    gloss_sequence = []
    unsupported_concepts = []
    i = 0

    while i < len(meaningful_tokens):
        matched_label = None
        consumed = 1

        # 1. Try exact multi-word phrase match first (longest phrase first)
        for n in range(min(max_n, len(meaningful_tokens) - i), 1, -1):
            phrase = " ".join(t["norm"] for t in meaningful_tokens[i : i + n])
            if phrase in norm_to_label:
                matched_label = norm_to_label[phrase]
                consumed = n
                break

        # 2. Try fuzzy multi-word phrase match with ambiguity checking
        if matched_label is None and (len(meaningful_tokens) - i) >= 2:
            multi_word_targets = [
                norm for norm, count in label_word_counts.items() if count > 1
            ]
            if multi_word_targets:
                for n in range(min(max_n, len(meaningful_tokens) - i), 1, -1):
                    phrase = " ".join(t["norm"] for t in meaningful_tokens[i : i + n])
                    scored = []
                    for target in multi_word_targets:
                        ratio = difflib.SequenceMatcher(None, phrase, target).ratio()
                        if ratio >= 0.88:
                            scored.append((ratio, target))
                    if scored:
                        scored.sort(key=lambda x: x[0], reverse=True)
                        best_ratio, best_target = scored[0]
                        # Ambiguity check: top score must be distinct from runner-up
                        if len(scored) == 1 or (best_ratio - scored[1][0] >= 0.08):
                            matched_label = norm_to_label[best_target]
                            consumed = n
                            break

        # 3. Try single-word exact match
        if matched_label is None:
            w_norm = meaningful_tokens[i]["norm"]
            if w_norm in norm_to_label:
                matched_label = norm_to_label[w_norm]
            # 4. Try single-word fuzzy match (for words with length >= 4)
            elif len(w_norm) >= 4:
                single_targets = [
                    norm for norm, count in label_word_counts.items() if count == 1
                ]
                scored = []
                for target in single_targets:
                    if len(target) >= 4:
                        ratio = difflib.SequenceMatcher(None, w_norm, target).ratio()
                        if ratio >= 0.85:
                            scored.append((ratio, target))
                if scored:
                    scored.sort(key=lambda x: x[0], reverse=True)
                    best_ratio, best_target = scored[0]
                    if len(scored) == 1 or (best_ratio - scored[1][0] >= 0.10):
                        matched_label = norm_to_label[best_target]

        if matched_label:
            gloss_sequence.append(matched_label)
        else:
            concept_name = meaningful_tokens[i]["clean"] or meaningful_tokens[i]["raw"]
            if concept_name:
                unsupported_concepts.append(concept_name)

        i += consumed

    status = (
        "success"
        if (gloss_sequence and not unsupported_concepts)
        else ("partial" if gloss_sequence else "unresolved")
    )

    return {
        "gloss_sequence": gloss_sequence,
        "unsupported_concepts": unsupported_concepts,
        "status": status,
    }


@app.post("/api/text-to-sign")
def text_to_sign(payload: TextToSignRequest):
    vocabulary = _available_model_classes()
    if not vocabulary:
        raise HTTPException(
            status_code=503,
            detail="The active model has no bundled landmark sequences.",
        )
    result = _match_offline_vocabulary(payload.text, vocabulary)
    return {
        "input_text": payload.text,
        "gloss_sequence": result["gloss_sequence"],
        "unsupported_concepts": result["unsupported_concepts"],
        "unmapped_words": result["unsupported_concepts"],
        "status": result["status"],
        "available_signs": len(vocabulary),
        "engine": "nlp",
    }


@app.post("/api/text-to-sign/llm")
def text_to_sign_llm(payload: TextToSignRequest):
    """Plan a signable gloss sequence with the LLM using the active model's vocabulary."""
    vocab = _available_model_classes()
    if not vocab:
        raise HTTPException(
            status_code=503,
            detail="The active model has no bundled landmark sequences.",
        )
    res = break_into_glosses(payload.text, vocab)

    if res.get("status") == "error":
        error_detail = res.get("error", "llm_error")
        raise HTTPException(status_code=503, detail=f"LLM error: {error_detail}")

    return {
        "input_text": payload.text,
        "gloss_sequence": res.get("gloss_sequence", []),
        "unsupported_concepts": res.get("unsupported_concepts", []),
        "unmapped_words": res.get("unsupported_concepts", []),
        "status": res.get("status", "unresolved"),
        "available_signs": len(vocab),
        "engine": "llm",
    }


# ─────────────────────────────────────────────
# TTS (Centralised Standard Router & ElevenLabs Premium)
# ─────────────────────────────────────────────
@app.post("/api/tts/generate")
def generate_tts(payload: dict):
    text = payload.get("text", "")
    voice_id = str(payload.get("voice", "1"))
    engine = str(payload.get("engine", "free")).strip().lower()
    is_gloss = bool(
        payload.get("is_gloss")
        or str(payload.get("mode", "")).strip().lower() == "gloss"
    )
    output_name = "gloss_speech" if is_gloss else "bengali_speech"
    if not text:
        return {"text": "", "audio_url": None, "engine": engine, "duration_ms": 0, "status": "no_text"}
    try:
        from backend.tts_engine import speak
        result = speak(
            text,
            output_name=output_name,
            voice_id=voice_id,
            engine=engine,
            is_gloss=is_gloss,
            translation_path=_active_translation_path() if is_gloss else None,
        )
        result["text"] = text
        return result
    except Exception as e:
        return {
            "text": text,
            "audio_url": None,
            "engine": engine,
            "duration_ms": 0,
            "status": f"tts_error: {str(e)}",
            "error": str(e),
        }


@app.get("/api/tts/audio/{filename}")
def serve_tts_audio(filename: str):
    filepath = TTS_DIR / filename
    if not filepath.exists():
        raise HTTPException(status_code=404, detail="Audio file not found")
    media_type = "audio/mpeg" if filename.endswith(".mp3") else "audio/wav"
    return FileResponse(
        str(filepath),
        media_type=media_type,
        headers={"Cache-Control": "no-store, max-age=0"},
    )


@app.get("/api/tts/voices")
def list_tts_voices():
    from backend.tts_engine import (
        VOICES_FREE,
        VOICES_ELEVENLABS,
        get_tts_mode,
        is_elevenlabs_configured,
    )
    voices_list = []
    for k, v in VOICES_FREE.items():
        voices_list.append({
            "id": k,
            "label": v[0],
            "engine": "free",
            "tier": "free",
            "engine_voice": v[1],
        })
    for k, v in VOICES_ELEVENLABS.items():
        voices_list.append({
            "id": k,
            "label": v[0],
            "engine": "elevenlabs",
            "tier": "premium",
            "engine_voice": v[1],
        })
    tts_mode: str | None = None
    tts_mode_error: str | None = None
    try:
        tts_mode = get_tts_mode()
    except ValueError as exc:
        tts_mode_error = str(exc)
    return {
        "voices": voices_list,
        "elevenlabs_configured": is_elevenlabs_configured(),
        "tts_mode": tts_mode,
        **({"tts_mode_error": tts_mode_error} if tts_mode_error else {}),
    }


# ─────────────────────────────────────────────
# SPEECH TO TEXT (Local faster-whisper + ElevenLabs Scribe)
# ─────────────────────────────────────────────
from backend.stt_engine import transcribe_bytes, is_elevenlabs_configured  # noqa: E402


@app.get("/api/stt/status")
def get_stt_status():
    return {
        "default_engine": "local",
        "engines": ["local", "elevenlabs"],
        "elevenlabs_configured": is_elevenlabs_configured(),
        "vad_modes": ["silero_vad"],
        "default_vad_mode": "silero_vad",
    }


@app.post("/api/stt")
async def speech_to_text(
    file: UploadFile = File(...),
    language: str = Form(default=""),
    engine: str = Form(default="local"),
    vad_mode: str = Form(default="silero_vad"),
    silence_threshold: float = Form(default=0.5),
    min_silence_ms: int = Form(default=500),
    speech_pad_ms: int = Form(default=400),
    max_segment_s: float = Form(default=15.0),
    is_final: bool = Form(default=False),
    previous_context: str = Form(default=""),
):
    try:
        data = await file.read()
        if not data:
            raise HTTPException(status_code=400, detail="Empty audio recording")

        vad_config = {
            "threshold": silence_threshold,
            "min_silence_duration_ms": min_silence_ms,
            "speech_pad_ms": speech_pad_ms,
            "max_speech_duration_s": max_segment_s,
        }

        return transcribe_bytes(
            data=data,
            filename=file.filename or "rec.webm",
            language=language,
            engine=engine,
            vad_mode=vad_mode,
            vad_config=vad_config,
            is_final=is_final,
            previous_context=previous_context,
        )
    except HTTPException:
        raise
    except ValueError as val_err:
        print(f"[STT Error] {val_err}")
        raise HTTPException(status_code=400, detail=str(val_err)) from val_err
    except Exception as exc:
        print(f"[STT Error] {exc}")
        raise HTTPException(
            status_code=500,
            detail=f"Speech-to-text transcription failed: {exc}",
        ) from exc



@app.get("/api/admin/stats")
def admin_stats():
    ai = get_ai_config()
    coverage = _coverage_summary()
    return {
        "total_signs": len(_available_model_classes()),
        "avatar_classes": coverage["with_avatar_data"],
        "model_active": REGISTRY.active["name"] if REGISTRY.active else None,
        "model_classes": len(REGISTRY.active_classes),
        "contract": {
            "kind": "temporal",
            "feature_width": FEATURE_WIDTH,
            "frames": SEQ_T,
        },
        "llm_available": is_llm_available(),
        "llm_model": ai["model"],
        "inference_mode": ai["provider"],
        "ai_mode": ai["mode"],
        "dataset_version": "v0.1",
    }


# ─────────────────────────────────────────────
# PHONE CAMERA (QR pairing + WebRTC signalling)
# ─────────────────────────────────────────────
PHONE_ROOM_FILE = CERT_DIR / "phone_room.txt"
_signal_peers: dict[tuple[str, str], WebSocket] = {}


def _get_default_phone_room() -> str:
    if PHONE_ROOM_FILE.exists():
        saved = PHONE_ROOM_FILE.read_text(encoding="utf-8").strip()
        if saved:
            return saved
    room = secrets.token_hex(3).upper()
    PHONE_ROOM_FILE.parent.mkdir(parents=True, exist_ok=True)
    PHONE_ROOM_FILE.write_text(room, encoding="utf-8")
    return room


@app.get("/api/phone/link")
def phone_link(temp: bool = False):
    """Return the persistent default room, or a one-off temporary room when temp=true."""
    ip = primary_ip()
    room = secrets.token_hex(3).upper() if temp else _get_default_phone_room()
    base_url = PHONE_PUBLIC_BASE_URL or f"{BACKEND_SCHEME}://{ip}:{BACKEND_PORT}"
    return {
        "url": f"{base_url}/phone?room={room}",
        "room": room,
        "temporary": temp,
        "ip": ip,
        "port": BACKEND_PORT,
        "all_ips": local_ipv4s(),
        "cert_exists": CERT_FILE.exists(),
    }


@app.websocket("/ws/signal/{room}/{role}")
async def signal_ws(ws: WebSocket, room: str, role: str):
    """1:1 JSON relay (offer / answer / ICE / meta) between PC and phone."""
    if role not in ("phone", "viewer"):
        await ws.close(code=1008)
        return
    await ws.accept()
    other = "viewer" if role == "phone" else "phone"
    me = (room, role)

    prev = _signal_peers.get(me)
    _signal_peers[me] = ws
    if prev is not None and prev is not ws:
        try:
            await prev.close(code=4000)
        except Exception:
            pass

    peer = _signal_peers.get((room, other))
    if peer is not None:
        try:
            await peer.send_text(json.dumps({"type": "peer-joined", "role": role}))
            await ws.send_text(json.dumps({"type": "peer-joined", "role": other}))
        except Exception:
            pass

    try:
        while True:
            msg = await ws.receive_text()
            target = _signal_peers.get((room, other))
            if target is not None:
                try:
                    await target.send_text(msg)
                except Exception:
                    pass
    except (WebSocketDisconnect, RuntimeError):
        pass
    finally:
        if _signal_peers.get(me) is ws:
            _signal_peers.pop(me, None)
            p = _signal_peers.get((room, other))
            if p is not None:
                try:
                    await p.send_text(json.dumps({"type": "peer-left", "role": role}))
                except Exception:
                    pass


PHONE_HTML = r"""<!doctype html>
<html lang="en"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>WBSL phone camera</title>
<style>
  :root{color-scheme:dark}
  *{box-sizing:border-box}
  body{margin:0;background:#0C0D10;color:#e8eaed;font:15px/1.45 system-ui,sans-serif}
  #v{width:100%;height:100dvh;object-fit:cover;background:#000;display:block}
  .bar{position:fixed;left:0;right:0;display:flex;gap:8px;align-items:center;
       justify-content:center;padding:12px;flex-wrap:wrap}
  #top{top:0}
  #bottom{bottom:0}
  .pill{background:#000000aa;backdrop-filter:blur(8px);border-radius:999px;
        padding:7px 14px;font-size:13px}
  button{border:0;border-radius:12px;padding:13px 22px;font-size:15px;
         font-weight:600;background:#22c55e;color:#04210f}
  button.ghost{background:#ffffff22;color:#e8eaed}
  button.on{background:#f59e0b;color:#1f1300}
  button:disabled{opacity:.5}
  #err{color:#fca5a5;font-size:12px;max-width:92vw;text-align:center}
</style></head>
<body>
<video id="v" autoplay playsinline muted></video>
<div class="bar" id="top"><span class="pill" id="s">Tap Start camera</span></div>
<div class="bar" id="bottom">
  <button id="start">Start camera</button>
  <button id="flip" class="ghost" hidden>Flip camera</button>
  <button id="torch" class="ghost" hidden>Flash Off</button>
  <span class="pill" id="err" hidden></span>
</div>
<script>
const room = new URLSearchParams(location.search).get("room") || "DEFAULT";
const wsUrl = (location.protocol === "https:" ? "wss://" : "ws://")
            + location.host + "/ws/signal/" + room + "/phone";
const S = document.getElementById("s"), E = document.getElementById("err");
const V = document.getElementById("v");
const B = document.getElementById("start"), F = document.getElementById("flip"), T = document.getElementById("torch");
let stream = null, pc = null, ws = null, facing = "environment", retry = 0, torchOn = false;

const say  = t => S.textContent = t;
const fail = t => { E.hidden = false; E.textContent = t; };
const send = o => { if (ws && ws.readyState === 1) ws.send(JSON.stringify(o)); };

function syncTorchUi(){
  T.textContent = torchOn ? "Flash On" : "Flash Off";
  T.classList.toggle("on", torchOn);
  T.classList.toggle("ghost", !torchOn);
}

async function applyHdParams(sender){
  if (!sender) return;
  try {
    const p = sender.getParameters();
    p.degradationPreference = "maintain-resolution";
    p.encodings = p.encodings && p.encodings.length ? p.encodings : [{}];
    p.encodings[0].maxBitrate = 6000000;
    p.encodings[0].scaleResolutionDownBy = 1.0;
    await sender.setParameters(p);
  } catch(e){}
}

async function keepAwake(){ try { await navigator.wakeLock.request("screen"); } catch(e){} }
document.addEventListener("visibilitychange", () => {
  if (document.visibilityState === "visible") keepAwake();
});

async function getStream(){
  if (stream) stream.getTracks().forEach(t => t.stop());
  torchOn = false;
  syncTorchUi();
  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facing }, width:{ideal:1920, min:1280}, height:{ideal:1080, min:720},
               frameRate:{ideal:30, max:30} },
      audio: false
    });
  } catch(e) {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: facing }, width:{ideal:1280}, height:{ideal:720},
               frameRate:{ideal:30, max:30} },
      audio: false
    });
  }
  const track = stream.getVideoTracks()[0];
  if (track && "contentHint" in track) track.contentHint = "detail";
  const caps = track && track.getCapabilities ? track.getCapabilities() : {};
  T.hidden = !caps.torch;
  V.srcObject = stream;
  V.style.transform = facing === "user" ? "scaleX(-1)" : "none";
  const sender = pc && pc.getSenders().find(s => s.track && s.track.kind === "video");
  if (sender && track) {
    await sender.replaceTrack(track);
    await applyHdParams(sender);
  }
  send({ type:"meta", mirrored: facing === "user", facing });
}

async function offer(){
  if (!stream) return;
  if (pc) pc.close();
  pc = new RTCPeerConnection({ iceServers: [] });
  stream.getTracks().forEach(t => pc.addTrack(t, stream));
  pc.onicecandidate = e => { if (e.candidate) send({ type:"candidate", candidate:e.candidate }); };
  pc.onconnectionstatechange = () => say("PC link: " + pc.connectionState);
  const o = await pc.createOffer();
  await pc.setLocalDescription(o);
  send({ type:"offer", sdp:o.sdp });
  const s = pc.getSenders().find(x => x.track && x.track.kind === "video");
  await applyHdParams(s);
  send({ type:"meta", mirrored: facing === "user", facing });
}

function connect(){
  ws = new WebSocket(wsUrl);
  ws.onopen = () => { retry = 0; say("Linked - waiting for PC"); };
  ws.onmessage = async ev => {
    let m; try { m = JSON.parse(ev.data); } catch(e){ return; }
    if (m.type === "peer-joined" && m.role === "viewer") await offer();
    else if (m.type === "answer" && pc) await pc.setRemoteDescription({ type:"answer", sdp:m.sdp });
    else if (m.type === "candidate" && pc) { try { await pc.addIceCandidate(m.candidate); } catch(e){} }
    else if (m.type === "peer-left") say("PC disconnected - waiting");
  };
  ws.onclose = () => {
    say("Reconnecting...");
    retry = Math.min(retry + 1, 6);
    setTimeout(connect, 300 * Math.pow(1.6, retry));
  };
  ws.onerror = () => {};
}

B.onclick = async () => {
  B.disabled = true;
  try {
    await getStream();
    await keepAwake();
    connect();
    B.hidden = true; F.hidden = false;
  } catch (e) {
    B.disabled = false;
    fail("Camera error: " + e.message + " - allow camera permission, use HTTPS.");
  }
};
F.onclick = async () => {
  facing = facing === "user" ? "environment" : "user";
  try { await getStream(); if (!pc) await offer(); }
  catch(e){ fail("Flip failed: " + e.message); }
};
T.onclick = async () => {
  const track = stream && stream.getVideoTracks()[0];
  if (!track) return;
  const next = !torchOn;
  try {
    await track.applyConstraints({ advanced: [{ torch: next }] });
    torchOn = next;
    syncTorchUi();
  } catch(e){ fail("Flash failed: " + e.message); }
};
</script></body></html>"""


@app.get("/phone", response_class=HTMLResponse)
def phone_page():
    return PHONE_HTML


# ─────────────────────────────────────────────
# RUN
# ─────────────────────────────────────────────
if __name__ == "__main__":
    import uvicorn
    from backend.lan_cert import ensure_cert

    tls_options = {}
    if BACKEND_SCHEME == "https":
        _cert, _key = ensure_cert()
        tls_options = {
            "ssl_certfile": str(_cert),
            "ssl_keyfile": str(_key),
        }
    uvicorn.run(app, host=BACKEND_HOST, port=BACKEND_PORT, **tls_options)