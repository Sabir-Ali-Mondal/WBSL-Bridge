# WBSL Bridge — Production Apps Codebase Context

> Curated minimum set of core production files (backend, Sign-to-Text frontend, Text-to-Sign & 3D avatar frontend, and model training extract/train scripts) for technical documentation.

**Included files:** `36`  
**Total source size:** `634.2 KB` (~`162,348` tokens)  
**Maximum source file size:** `2 MB`

---

# Project Structure

```text
WBSL Bridge
├── backend
│   ├── config.py
│   ├── dtw_engine.py
│   ├── emotion_engine.py
│   ├── extract.py
│   ├── lan_cert.py
│   ├── landmark_protocol.py
│   ├── llm_engine.py
│   ├── main.py
│   ├── pose.py
│   ├── run.py
│   ├── streaming.py
│   ├── stt_engine.py
│   └── tts_engine.py
├── frontend
│   └── src
│       ├── app
│       │   ├── sign-to-text
│       │   │   └── page.tsx
│       │   └── text-to-sign
│       │       └── page.tsx
│       ├── components
│       │   ├── camera
│       │   │   ├── CameraFramingGuide.tsx
│       │   │   └── HolisticSkeletonOverlay.tsx
│       │   └── simulation
│       │       ├── ContinuousSignSimulation.tsx
│       │       ├── HandRig.tsx
│       │       ├── HeadFaceRig.tsx
│       │       ├── LandmarkSimulation.tsx
│       │       ├── RigUtils.ts
│       │       ├── simulationConstants.ts
│       │       └── TorsoRig.tsx
│       ├── lib
│       │   ├── constants.ts
│       │   ├── liveStore.ts
│       │   ├── pose.ts
│       │   ├── server-config.ts
│       │   ├── sign_detection_config.ts
│       │   ├── signDetectionRules.ts
│       │   ├── threeSetup.ts
│       │   └── types.ts
│       └── workers
│           ├── imageEnhancement.ts
│           └── signToTextHolistic.worker.ts
└── model_training_zone
    ├── extract.py
    └── train.py
```

---

# Included Files

- `backend/config.py`
- `backend/run.py`
- `backend/lan_cert.py`
- `backend/main.py`
- `backend/extract.py`
- `backend/pose.py`
- `backend/streaming.py`
- `backend/dtw_engine.py`
- `backend/landmark_protocol.py`
- `backend/emotion_engine.py`
- `backend/llm_engine.py`
- `backend/stt_engine.py`
- `backend/tts_engine.py`
- `frontend/src/lib/server-config.ts`
- `frontend/src/lib/constants.ts`
- `frontend/src/lib/pose.ts`
- `frontend/src/lib/threeSetup.ts`
- `frontend/src/lib/types.ts`
- `frontend/src/app/sign-to-text/page.tsx`
- `frontend/src/workers/signToTextHolistic.worker.ts`
- `frontend/src/workers/imageEnhancement.ts`
- `frontend/src/lib/signDetectionRules.ts`
- `frontend/src/lib/sign_detection_config.ts`
- `frontend/src/lib/liveStore.ts`
- `frontend/src/components/camera/CameraFramingGuide.tsx`
- `frontend/src/components/camera/HolisticSkeletonOverlay.tsx`
- `frontend/src/app/text-to-sign/page.tsx`
- `frontend/src/components/simulation/ContinuousSignSimulation.tsx`
- `frontend/src/components/simulation/LandmarkSimulation.tsx`
- `frontend/src/components/simulation/HeadFaceRig.tsx`
- `frontend/src/components/simulation/HandRig.tsx`
- `frontend/src/components/simulation/TorsoRig.tsx`
- `frontend/src/components/simulation/RigUtils.ts`
- `frontend/src/components/simulation/simulationConstants.ts`
- `model_training_zone/extract.py`
- `model_training_zone/train.py`

---

# Source Files

# FILE: `backend/config.py`

```python
"""Central backend connection configuration loaded from the repository root."""

from __future__ import annotations

import os
from pathlib import Path

from dotenv import dotenv_values, load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env", override=False)
_TEMPLATE = dotenv_values(ROOT_DIR / ".env.example")


def _value(name: str, default: str = "") -> str:
    value = os.getenv(name)
    if value is not None and value.strip():
        return value.strip()
    template_value = _TEMPLATE.get(name)
    if template_value is not None and template_value.strip():
        return template_value.strip()
    return default


def _csv(name: str, default: str = "") -> tuple[str, ...]:
    return tuple(value.strip() for value in _value(name, default).split(",") if value.strip())


def _port(name: str, default: str, legacy_name: str | None = None) -> int:
    raw = os.getenv(name)
    if (raw is None or not raw.strip()) and legacy_name:
        raw = os.getenv(legacy_name)
    if raw is None or not raw.strip():
        raw = _value(name, default)
    try:
        port = int(raw)
    except ValueError as exc:
        raise ValueError(f"{name} must be an integer port, got {raw!r}.") from exc
    if not 1 <= port <= 65535:
        raise ValueError(f"{name} must be between 1 and 65535, got {port}.")
    return port


BACKEND_HOST = _value("WBSL_BACKEND_HOST")
BACKEND_PORT = _port("WBSL_BACKEND_PORT", "", legacy_name="WBSL_PORT")
FRONTEND_HOST = _value("WBSL_FRONTEND_HOST")
FRONTEND_PORT = _port("WBSL_FRONTEND_PORT", "")
BACKEND_SCHEME = _value("WBSL_BACKEND_SCHEME").lower()
if BACKEND_SCHEME not in {"http", "https"}:
    raise ValueError("WBSL_BACKEND_SCHEME must be 'http' or 'https'.")

CORS_ORIGINS = _csv("WBSL_CORS_ORIGINS")
NEXT_ALLOWED_DEV_ORIGINS = _csv("WBSL_NEXT_ALLOWED_DEV_ORIGINS")
PHONE_PUBLIC_BASE_URL = _value("WBSL_PHONE_PUBLIC_BASE_URL").rstrip("/")

LAN_PROBE_HOST = _value("WBSL_LAN_PROBE_HOST")
LAN_PROBE_PORT = _port("WBSL_LAN_PROBE_PORT", "")
CERT_DNS_NAMES = _csv("WBSL_CERT_DNS_NAMES")
CERT_STATIC_IPS = _csv("WBSL_CERT_STATIC_IPS")
LOCAL_AI_HOSTS = frozenset(_csv("WBSL_LOCAL_AI_HOSTS"))

if not BACKEND_HOST:
    raise ValueError("WBSL_BACKEND_HOST must not be empty.")
if not FRONTEND_HOST:
    raise ValueError("WBSL_FRONTEND_HOST must not be empty.")
if not LAN_PROBE_HOST:
    raise ValueError("WBSL_LAN_PROBE_HOST must not be empty.")
if not CORS_ORIGINS:
    raise ValueError("Set at least one origin in WBSL_CORS_ORIGINS.")
if not CERT_DNS_NAMES or not CERT_STATIC_IPS:
    raise ValueError("WBSL_CERT_DNS_NAMES and WBSL_CERT_STATIC_IPS must not be empty.")
if not LOCAL_AI_HOSTS:
    raise ValueError("WBSL_LOCAL_AI_HOSTS must not be empty.")
```

---

# FILE: `backend/run.py`

```python
"""Start the WBSL backend over HTTPS (required for the phone camera page).

    python -m backend.run
    python -m backend.run --reload
    python -m backend.run --force-cert     # after changing network
"""
import argparse
import os


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--reload", action="store_true")
    ap.add_argument("--host")
    ap.add_argument("--port", type=int)
    ap.add_argument("--force-cert", action="store_true")
    args = ap.parse_args()

    if args.host:
        os.environ["WBSL_BACKEND_HOST"] = args.host
    if args.port is not None:
        os.environ["WBSL_BACKEND_PORT"] = str(args.port)

    from backend.config import (
        BACKEND_HOST,
        BACKEND_PORT,
        BACKEND_SCHEME,
        PHONE_PUBLIC_BASE_URL,
    )
    from backend.lan_cert import ensure_cert, primary_ip

    tls_options = {}
    if BACKEND_SCHEME == "https":
        cert, key = ensure_cert(force=args.force_cert)
        tls_options = {
            "ssl_certfile": str(cert),
            "ssl_keyfile": str(key),
        }
    elif args.force_cert:
        raise ValueError("--force-cert requires WBSL_BACKEND_SCHEME=https.")

    local_base_url = f"{BACKEND_SCHEME}://{primary_ip()}:{BACKEND_PORT}"
    base_url = PHONE_PUBLIC_BASE_URL or local_base_url
    print(f"[WBSL] phone page : {base_url}/phone")
    print(f"[WBSL] PC health  : {local_base_url}/api/system/health")

    import uvicorn

    uvicorn.run(
        "backend.main:app",
        host=BACKEND_HOST,
        port=BACKEND_PORT,
        reload=args.reload,
        **tls_options,
    )
```

---

# FILE: `backend/lan_cert.py`

```python
"""Self-signed TLS certificate covering configured names and current LAN IPs.
Regenerated automatically when the PC's IP changes (e.g. new hotspot)."""
from __future__ import annotations

import datetime as _dt
import ipaddress
import os
import socket
from pathlib import Path

from backend.config import CERT_DNS_NAMES, CERT_STATIC_IPS, LAN_PROBE_HOST, LAN_PROBE_PORT

CERT_DIR = Path(
    os.environ.get(
        "WBSL_CERT_DIR",
        str(Path(__file__).resolve().parent / "data" / "certs"),
    )
)
CERT_FILE = CERT_DIR / "lan.pem"
KEY_FILE = CERT_DIR / "lan-key.pem"


def local_ipv4s() -> list[str]:
    ips: set[str] = set(CERT_STATIC_IPS)
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.settimeout(0.2)
        s.connect((LAN_PROBE_HOST, LAN_PROBE_PORT))
        ips.add(s.getsockname()[0])
        s.close()
    except Exception:
        pass
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ips.add(info[4][0])
    except Exception:
        pass
    return sorted(ips)


def primary_ip() -> str:
    lan = [
        address
        for address in local_ipv4s()
        if not ipaddress.ip_address(address).is_loopback
    ]
    if lan:
        return lan[0]
    return next(
        (address for address in CERT_STATIC_IPS if ipaddress.ip_address(address).is_loopback),
        CERT_STATIC_IPS[0],
    )


def _existing_sans() -> set[str]:
    if not CERT_FILE.exists():
        return set()
    try:
        from cryptography import x509
        cert = x509.load_pem_x509_certificate(CERT_FILE.read_bytes())
        ext = cert.extensions.get_extension_for_class(x509.SubjectAlternativeName)
        names = set(ext.value.get_values_for_type(x509.DNSName))
        names |= {str(ip) for ip in ext.value.get_values_for_type(x509.IPAddress)}
        return names
    except Exception:
        return set()


def ensure_cert(force: bool = False) -> tuple[Path, Path]:
    from cryptography import x509
    from cryptography.x509.oid import NameOID
    from cryptography.hazmat.primitives import hashes, serialization
    from cryptography.hazmat.primitives.asymmetric import rsa

    ips = local_ipv4s()
    if (not force and CERT_FILE.exists() and KEY_FILE.exists()
            and set(ips) <= _existing_sans()):
        return CERT_FILE, KEY_FILE

    CERT_DIR.mkdir(parents=True, exist_ok=True)
    key = rsa.generate_private_key(public_exponent=65537, key_size=2048)
    name = x509.Name([x509.NameAttribute(NameOID.COMMON_NAME, "WBSL Bridge LAN")])
    now = _dt.datetime.now(_dt.timezone.utc)
    san = [x509.DNSName(name) for name in CERT_DNS_NAMES] + [
        x509.IPAddress(ipaddress.ip_address(i)) for i in ips
    ]
    cert = (
        x509.CertificateBuilder()
        .subject_name(name)
        .issuer_name(name)
        .public_key(key.public_key())
        .serial_number(x509.random_serial_number())
        .not_valid_before(now - _dt.timedelta(minutes=5))
        .not_valid_after(now + _dt.timedelta(days=825))
        .add_extension(x509.SubjectAlternativeName(san), critical=False)
        .add_extension(x509.BasicConstraints(ca=False, path_length=None), critical=True)
        .sign(key, hashes.SHA256())
    )
    KEY_FILE.write_bytes(key.private_bytes(
        serialization.Encoding.PEM,
        serialization.PrivateFormat.TraditionalOpenSSL,
        serialization.NoEncryption(),
    ))
    CERT_FILE.write_bytes(cert.public_bytes(serialization.Encoding.PEM))
    print(f"[TLS] certificate ready for: {', '.join(ips)}")
    return CERT_FILE, KEY_FILE
```

---

# FILE: `backend/main.py`

```python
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

def _build_catalog():
    classes = _available_model_classes()
    run_dir = _active_run_dir()
    avatar_dir = run_dir / "avatar" if run_dir else None
    catalog = [
        {
            "id": str(i),
            "label": c,
            "bengali_meaning": c.replace("_", " ").title(),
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
    ai = get_ai_config()
    active = REGISTRY.active or {}
    response.headers["Cache-Control"] = "public, max-age=5"
    return {
        "api": True,
        "model": REGISTRY.session is not None,
        "tts": True,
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
                "bengali": s["bengali_meaning"],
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
# TTS (Independent Free & ElevenLabs Premium)
# ─────────────────────────────────────────────
@app.post("/api/tts/generate")
def generate_tts(payload: dict):
    text = payload.get("text", "")
    voice_id = str(payload.get("voice", "1"))
    engine = str(payload.get("engine", "free")).strip().lower()
    if not text:
        return {"text": "", "audio_url": None, "engine": engine, "duration_ms": 0, "status": "no_text"}
    try:
        from backend.tts_engine import speak
        result = speak(text, voice_id=voice_id, engine=engine)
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
    return FileResponse(str(filepath), media_type=media_type)


@app.get("/api/tts/voices")
def list_tts_voices():
    from backend.tts_engine import VOICES_FREE, VOICES_ELEVENLABS, is_elevenlabs_configured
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
    return {
        "voices": voices_list,
        "elevenlabs_configured": is_elevenlabs_configured(),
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
```

---

# FILE: `backend/extract.py`

```python
"""
98-dim feature extraction for the temporal sign-recognition model.

The feature math mirrors model_training_zone/extract.py. The model accepts
raw (batch, 64, 98) float32 features; standardization is part of the ONNX graph.
"""

import contextlib
import ctypes
import logging
import math
import os
import sys
import time

os.environ["GLOG_minloglevel"] = "2"
os.environ["TF_CPP_MIN_LOG_LEVEL"] = "2"
os.environ["ABSL_MIN_LOG_LEVEL"] = "2"
os.environ.setdefault("MEDIAPIPE_DISABLE_LOGGING", "1")
logging.getLogger("absl").setLevel(logging.ERROR)

import numpy as np
import mediapipe as mp

from backend.pose import (
    POSE_INDICES,
    P_LSH,
    P_RSH,
    P_LEL,
    P_REL,
    P_LWR,
    P_RWR,
    P_LHIP,
    P_RHIP,
    VIS_MIN,
)

N_FEATURES = 98
N_FRAMES = 64
HAND_IDX = [0, 1, 4, 5, 8, 9, 12, 13, 16, 17, 20]
H_MID_BASE, H_INDEX_BASE, H_PINKY_BASE = 5, 3, 9
HAND_MARGIN_SW = 0.05
REST_SHOULDER_FACTOR = 1.3
RESCUE_MAX_DIST = 0.30

AVATAR_FACE = [
    10, 152, 234, 454, 70, 105, 107, 300, 334, 336,
    159, 145, 386, 374, 1, 61, 291, 0, 17,
]
FACE_CACHE_IDX = AVATAR_FACE + [13, 14]
FI = {idx: k for k, idx in enumerate(FACE_CACHE_IDX)}

TRIGGER_FRAMES = 3
PRE_ROLL = 8
END_FRAMES = 10
KEEP_TAIL = 2
MAX_GAP = 5

RAISE_START_MARGIN = 0.10
RAISE_STOP_MARGIN = 0.05
RAISE_CONFIRM_FRAMES = 3
LOWER_CONFIRM_FRAMES = 6
MAX_SPAN_S = 6.0
MIN_SPAN_FRAMES = 12
HOLD_MAX_AGE = 4
LIVE_WIDTH = 480


@contextlib.contextmanager
def _suppress_c_stderr():
    old_fd = None
    stderr_file = None
    ucrt = None
    try:
        if sys.platform == "win32":
            ucrt = ctypes.CDLL("ucrtbase.dll")
            iob_func = getattr(ucrt, "__acrt_iob_func")
            iob_func.restype = ctypes.c_void_p
            iob_func.argtypes = [ctypes.c_uint]
            stderr_file = iob_func(2)
            old_fd = os.dup(2)
            ucrt.freopen.restype = ctypes.c_void_p
            ucrt.freopen.argtypes = [ctypes.c_char_p, ctypes.c_char_p, ctypes.c_void_p]
            ucrt.freopen(b"NUL", b"w", stderr_file)
        else:
            old_fd = os.dup(2)
            devnull = os.open(os.devnull, os.O_WRONLY)
            os.dup2(devnull, 2)
            os.close(devnull)
    except Exception:
        pass
    try:
        yield
    finally:
        try:
            if sys.platform == "win32" and ucrt and stderr_file and old_fd is not None:
                ucrt.fflush.argtypes = [ctypes.c_void_p]
                ucrt.fflush(stderr_file)
                time.sleep(0.15)
                ucrt.fflush(stderr_file)
                os.dup2(old_fd, 2)
                os.close(old_fd)
            elif old_fd is not None:
                os.dup2(old_fd, 2)
                os.close(old_fd)
        except Exception:
            pass


with _suppress_c_stderr():
    _holistic = mp.solutions.holistic.Holistic(
        static_image_mode=False,
        model_complexity=0,
        smooth_landmarks=True,
        refine_face_landmarks=False,
        min_detection_confidence=0.5,
        min_tracking_confidence=0.5,
    )
    _hands_det = mp.solutions.hands.Hands(
        static_image_mode=True,
        max_num_hands=2,
        min_detection_confidence=0.4,
    )


def _lm(landmarks, idx_list):
    return np.array(
        [(landmarks[i].x, landmarks[i].y, landmarks[i].z) for i in idx_list],
        np.float32,
    )


def frame_in_use(pose: np.ndarray, W: int, H: int) -> np.ndarray:
    """Return whether each wrist is raised above the signer's rest line."""
    out = np.zeros(2, bool)
    sl = pose[P_LSH, :2].astype(np.float64) * [W, H]
    sr = pose[P_RSH, :2].astype(np.float64) * [W, H]
    if not (np.isfinite(sl).all() and np.isfinite(sr).all()):
        return out
    sw = float(np.linalg.norm(sl - sr))
    if sw < 1e-6:
        return out
    if pose[P_LHIP, 3] >= VIS_MIN and pose[P_RHIP, 3] >= VIS_MIN:
        rest_y = (pose[P_LHIP, 1] + pose[P_RHIP, 1]) / 2.0 * H
    else:
        rest_y = (sl[1] + sr[1]) / 2.0 + REST_SHOULDER_FACTOR * sw
    for h, wi in enumerate((P_LWR, P_RWR)):
        y = pose[wi, 1]
        if np.isfinite(y):
            out[h] = (rest_y - y * H) > HAND_MARGIN_SW * sw
    return out


def enhance_image(frame: np.ndarray) -> np.ndarray:
    """Adaptive gamma + CLAHE lighting normalization matching dl_nondl_recognize_v2.py."""
    import cv2

    g = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    m, s = float(g.mean()), float(g.std())
    if 90 < m < 170 and s > 50:
        return frame
    out = frame
    if m < 90 or m > 170:
        gamma = float(
            np.clip(math.log(115 / 255) / math.log(max(m, 1) / 255), 0.55, 1.8)
        )
        lut = (255 * (np.arange(256) / 255) ** gamma).astype(np.uint8)
        out = cv2.LUT(out, lut)
    lab = cv2.cvtColor(out, cv2.COLOR_BGR2LAB)
    lab[..., 0] = cv2.createCLAHE(
        clipLimit=3.0 if s < 35 else 2.0,
        tileGridSize=(8, 8),
    ).apply(lab[..., 0])
    return cv2.cvtColor(lab, cv2.COLOR_LAB2BGR)


def _rescue_hands_roi(
    rgb: np.ndarray,
    pose: np.ndarray,
    hands: np.ndarray,
    in_use: np.ndarray,
    profile: dict | None = None,
) -> np.ndarray:
    """Multi-scale ROI hand rescue + full-frame fallback (dl_nondl_recognize_v2.py)."""
    import cv2

    missing = [h for h in (0, 1) if in_use[h] and np.isnan(hands[h, 0, 0])]
    if not missing:
        return hands

    H, W = rgb.shape[:2]

    def roi(c, frac):
        s = int(min(max(frac * max(W, H), 64), min(W, H)))
        x0 = int(np.clip(c[0] * W - s / 2, 0, W - s))
        y0 = int(np.clip(c[1] * H - s / 2, 0, H - s))
        crop = cv2.resize(
            np.ascontiguousarray(rgb[y0 : y0 + s, x0 : x0 + s]),
            (256, 256),
            interpolation=cv2.INTER_CUBIC,
        )
        if profile is not None:
            profile["hands_rescue_calls"] = profile.get("hands_rescue_calls", 0) + 1
        r = _hands_det.process(crop)
        out = []
        for hl in r.multi_hand_landmarks or []:
            p = np.array(_lm(hl.landmark, range(21)), np.float32)
            p[:, 0] = (x0 + p[:, 0] * s) / W
            p[:, 1] = (y0 + p[:, 1] * s) / H
            p[:, 2] *= s / W
            out.append(p)
        return out

    def taken(p):
        return any(
            np.isfinite(hands[o, 0, 0])
            and np.hypot(*(hands[o, 0, :2] - p[0, :2])) < 0.03
            for o in (0, 1)
        )

    for h, wi in ((0, P_LWR), (1, P_RWR)):
        c = pose[wi, :2]
        if h not in missing or not np.isfinite(c).all():
            continue
        for frac in (0.30, 0.45, 0.60):
            best = None
            for p in roi(c, frac):
                d = float(np.hypot(*(p[0, :2] - c)))
                if d < RESCUE_MAX_DIST and not taken(p) and (best is None or d < best[0]):
                    best = (d, p)
            if best:
                hands[h] = best[1]
                break

    still = [h for h in missing if np.isnan(hands[h, 0, 0])]
    if still:
        if profile is not None:
            profile["hands_rescue_calls"] = profile.get("hands_rescue_calls", 0) + 1
        r2 = _hands_det.process(rgb)
        if r2.multi_hand_landmarks:
            best = {}
            for hl in r2.multi_hand_landmarks:
                pts = _lm(hl.landmark, range(21))
                dists = [
                    float(np.hypot(*(pts[0, :2] - pose[wi, :2])))
                    if np.isfinite(pose[wi, :2]).all()
                    else 9e9
                    for wi in (P_LWR, P_RWR)
                ]
                h = int(np.argmin(dists))
                if (
                    h in still
                    and dists[h] < RESCUE_MAX_DIST
                    and (h not in best or dists[h] < best[h][0])
                ):
                    best[h] = (dists[h], pts)
            for h, (_, pts) in best.items():
                hands[h] = pts
    return hands


def make_hand_holder(max_age: int = HOLD_MAX_AGE):
    """A hand missing for <= max_age frames is carried by wrist translation."""
    state = {0: None, 1: None}

    def apply(pose: np.ndarray, hands: np.ndarray):
        held = np.zeros(2, bool)
        for h, wi in ((0, P_LWR), (1, P_RWR)):
            if np.isfinite(hands[h, 0, 0]):
                state[h] = (0, pose[wi, :2].copy(), hands[h].copy())
                continue
            st = state[h]
            if st is None:
                continue
            age, pw, ph = st
            age += 1
            if (
                age <= max_age
                and np.isfinite(pose[wi, :2]).all()
                and np.isfinite(pw).all()
            ):
                d = pose[wi, :2] - pw
                nh = ph.copy()
                nh[:, 0] += d[0]
                nh[:, 1] += d[1]
                hands[h] = nh
                held[h] = True
                state[h] = (age, pose[wi, :2].copy(), nh)
            else:
                state[h] = (age, pw, ph)
        return hands, held

    return apply


def raise_levels(pose: np.ndarray, W: int, H: int):
    levels = np.zeros(2, np.float64)
    fin = np.array([np.isfinite(pose[P_LWR, 1]), np.isfinite(pose[P_RWR, 1])])
    sl = pose[P_LSH, :2].astype(np.float64) * [W, H]
    sr = pose[P_RSH, :2].astype(np.float64) * [W, H]
    if not (np.isfinite(sl).all() and np.isfinite(sr).all()):
        return levels, fin, False
    sw = float(np.linalg.norm(sl - sr))
    if sw < 1e-6:
        return levels, fin, False
    if pose[P_LHIP, 3] >= VIS_MIN and pose[P_RHIP, 3] >= VIS_MIN:
        rest_y = (pose[P_LHIP, 1] + pose[P_RHIP, 1]) / 2.0 * H
    else:
        rest_y = (sl[1] + sr[1]) / 2.0 + REST_SHOULDER_FACTOR * sw
    for h, wi in enumerate((P_LWR, P_RWR)):
        if fin[h]:
            levels[h] = (rest_y - pose[wi, 1] * H) / sw
    return levels, fin, True


def raise_state(pose: np.ndarray, W: int, H: int) -> tuple[bool, bool]:
    """Return raised if either wrist is up, lowered only if both are down.

    Wrists with low pose visibility are ignored entirely: MediaPipe keeps
    emitting wrist landmarks even when the hands are not in frame, and a
    low-confidence wrist can sit above the rest line and fake a raise. A
    missing wrist cannot count as a both-hands-down signal.
    """
    levels, fin, ok = raise_levels(pose, W, H)
    fin = fin & (pose[[P_LWR, P_RWR], 3] >= VIS_MIN)
    if not ok:
        return False, False
    raised = bool((levels[fin] > RAISE_START_MARGIN).any())
    both_visible = bool(fin.all())
    lowered = both_visible and bool((levels < RAISE_STOP_MARGIN).all())
    return raised, lowered


def process_holistic_frame(
    frame_bgr: np.ndarray, profile: dict | None = None
) -> dict | None:
    """Enhance frame, run Holistic, and apply multi-scale ROI hand rescue."""
    import cv2

    frame_start = time.perf_counter()
    fh, fw = frame_bgr.shape[:2]
    stage_start = time.perf_counter()
    small = (
        cv2.resize(frame_bgr, (LIVE_WIDTH, int(round(fh * LIVE_WIDTH / fw))))
        if fw > LIVE_WIDTH
        else frame_bgr
    )
    if profile is not None:
        profile["resize_ms"] = (time.perf_counter() - stage_start) * 1000.0
    stage_start = time.perf_counter()
    small_enh = enhance_image(small)
    if profile is not None:
        profile["enhance_ms"] = (time.perf_counter() - stage_start) * 1000.0
    H_img, W_img = small_enh.shape[:2]
    stage_start = time.perf_counter()
    rgb = cv2.cvtColor(small_enh, cv2.COLOR_BGR2RGB)
    rgb.flags.writeable = False
    if profile is not None:
        profile["color_convert_ms"] = (time.perf_counter() - stage_start) * 1000.0
    stage_start = time.perf_counter()
    res = _holistic.process(rgb)
    if profile is not None:
        profile["holistic_ms"] = (time.perf_counter() - stage_start) * 1000.0
    if not res.pose_landmarks:
        if profile is not None:
            profile["hands_rescue_calls"] = 0
            profile["frame_extract_ms"] = (time.perf_counter() - frame_start) * 1000.0
        return None

    stage_start = time.perf_counter()
    pose = np.full((8, 4), np.nan, np.float32)
    pose[:, 3] = 0.0
    landmarks = res.pose_landmarks.landmark
    for k, i in enumerate(POSE_INDICES):
        pose[k] = (
            landmarks[i].x,
            landmarks[i].y,
            landmarks[i].z,
            landmarks[i].visibility,
        )

    hands = np.full((2, 21, 3), np.nan, np.float32)
    for h, hand_landmarks in enumerate(
        (res.left_hand_landmarks, res.right_hand_landmarks)
    ):
        if hand_landmarks:
            hands[h] = _lm(hand_landmarks.landmark, range(21))

    in_use = frame_in_use(pose, W_img, H_img)
    rescue_profile = {"hands_rescue_calls": 0} if profile is not None else None
    hands = _rescue_hands_roi(rgb, pose, hands, in_use, rescue_profile)
    if profile is not None:
        profile["hands_rescue_ms"] = (time.perf_counter() - stage_start) * 1000.0
        profile["hands_rescue_calls"] = rescue_profile["hands_rescue_calls"]
    stage_start = time.perf_counter()

    face = np.full((len(FACE_CACHE_IDX), 3), np.nan, np.float32)
    face_ok = bool(res.face_landmarks)
    if face_ok:
        face = _lm(res.face_landmarks.landmark, FACE_CACHE_IDX)

    if profile is not None:
        profile["landmark_pack_ms"] = (time.perf_counter() - stage_start) * 1000.0
        profile["frame_extract_ms"] = (time.perf_counter() - frame_start) * 1000.0

    return {
        "pose": pose,
        "hands": hands,
        "face": face,
        "face_ok": face_ok,
        "in_use": in_use,
        "held": np.zeros(2, bool),
        "W": W_img,
        "H": H_img,
    }


def frame_features(pose, hands21, face, in_use, W, H, duration) -> np.ndarray:
    """Build the training-compatible 98-value feature vector for one frame."""
    sl = pose[P_LSH, :2].astype(np.float64) * [W, H]
    sr = pose[P_RSH, :2].astype(np.float64) * [W, H]
    origin = (sl + sr) / 2.0
    sw = float(np.linalg.norm(sl - sr))
    if not np.isfinite(sw) or sw < 1.0:
        return np.zeros(N_FEATURES, np.float32)
    xax = (sl - sr) / sw
    yax = np.array([xax[1], -xax[0]])

    def box_xy(xy_norm):
        d = np.asarray(xy_norm, np.float64) * [W, H] - origin
        return np.array([d @ xax, d @ yax]) / sw

    def box_pts(pts):
        d = pts[:, :2].astype(np.float64) * [W, H] - origin
        return np.stack(
            [
                d @ xax / sw,
                d @ yax / sw,
                -pts[:, 2].astype(np.float64) * W / sw,
            ],
            1,
        )

    forehead = box_xy(face[FI[10], :2])
    mouth = box_xy((face[FI[13], :2] + face[FI[14], :2]) / 2.0)
    chin = box_xy(face[FI[152], :2])
    face_box = (forehead, mouth, chin)

    handshape = np.zeros((2, 11, 3))
    palm_direction = np.zeros((2, 6))
    wrist_position = np.zeros((2, 2))
    wrist_face_distance = np.zeros((2, 3))
    hand_flags = np.zeros(2)

    for h in (0, 1):
        if not in_use[h]:
            continue
        points = hands21[h][HAND_IDX]
        if np.isnan(points).any():
            continue
        box = box_pts(points)
        relative = box - box[0]
        middle_base = relative[H_MID_BASE]
        palm = float(np.linalg.norm(middle_base)) + 1e-9
        phi = math.atan2(middle_base[0], middle_base[1])
        c, s = math.cos(phi), math.sin(phi)
        rotated = relative / palm
        handshape[h] = np.stack(
            [
                rotated[:, 0] * c - rotated[:, 1] * s,
                rotated[:, 0] * s + rotated[:, 1] * c,
                rotated[:, 2],
            ],
            1,
        )
        palm_direction[h, :3] = middle_base / palm
        normal = np.cross(relative[H_INDEX_BASE], relative[H_PINKY_BASE])
        if h == 0:
            normal = -normal
        palm_direction[h, 3:] = normal / (np.linalg.norm(normal) + 1e-9)
        wrist_position[h] = box[0, :2]
        for k in range(3):
            wrist_face_distance[h, k] = np.linalg.norm(
                box[0, :2] - face_box[k]
            )
        hand_flags[h] = 1.0

    elbows = np.concatenate(
        [box_xy(pose[P_LEL, :2]), box_xy(pose[P_REL, :2])]
    )
    head_vector = forehead - chin
    head = np.array(
        [
            mouth[0],
            mouth[1],
            math.atan2(head_vector[0], head_vector[1])
            if np.linalg.norm(head_vector) > 1e-6
            else 0.0,
        ]
    )
    features = np.concatenate(
        [
            handshape.ravel(),
            palm_direction.ravel(),
            wrist_position.ravel(),
            elbows,
            wrist_face_distance.ravel(),
            head,
            hand_flags,
            [duration],
        ]
    )
    assert features.shape[0] == N_FEATURES
    return features.astype(np.float32)


def complete_mask_single(pose, hands, face_ok, in_use, W, H) -> bool:
    """Return whether all landmarks needed for this frame were detected."""
    if not face_ok:
        return False
    visibility = pose[:4, 3]
    if not (np.isfinite(visibility).all() and (visibility >= VIS_MIN).all()):
        return False
    left_shoulder = pose[P_LSH, :2].astype(np.float64) * [W, H]
    right_shoulder = pose[P_RSH, :2].astype(np.float64) * [W, H]
    shoulder_width = float(np.linalg.norm(left_shoulder - right_shoulder))
    if not np.isfinite(shoulder_width) or shoulder_width <= 1.0:
        return False
    for h in (0, 1):
        if in_use[h]:
            if not np.isfinite(hands[h]).all():
                return False
            palm = np.linalg.norm(
                (hands[h, 9, :2] - hands[h, 0, :2]) * [W, H]
            )
            if not np.isfinite(palm) or palm <= 1.0:
                return False
    return True


def select_frames_from_span(features_with_idx: list) -> np.ndarray | None:
    """Select 64 evenly spaced complete frames from one sign span."""
    frame_count = len(features_with_idx)
    if frame_count == 0:
        return None

    complete = np.array([frame[2] for frame in features_with_idx], dtype=bool)
    next_complete = np.empty(frame_count, int)
    current = -1
    for i in range(frame_count - 1, -1, -1):
        if complete[i]:
            current = i
        next_complete[i] = current

    positions = np.floor(
        np.arange(N_FRAMES) * (frame_count - 1) / (N_FRAMES - 1) + 0.5
    ).astype(int)
    chosen = []
    for position in positions:
        complete_index = next_complete[position]
        if complete_index < 0 or complete_index - position > MAX_GAP:
            return None
        chosen.append(complete_index)

    return np.stack([features_with_idx[i][1] for i in chosen])
```

---

# FILE: `backend/pose.py`

```python
"""Pose data for the 98-dim sign-recognition feature architecture."""

import numpy as np

POSE_INDICES = [11, 12, 13, 14, 15, 16, 23, 24]
POSE_POINTS = len(POSE_INDICES)
POSE_DIM = POSE_POINTS * 4

P_LSH, P_RSH, P_LEL, P_REL, P_LWR, P_RWR, P_LHIP, P_RHIP = range(8)

VIS_MIN = 0.5

POSE_BODY_PAIRS: list[tuple[int, int]] = [
    (0, 1),
    (0, 2), (2, 4),
    (1, 3), (3, 5),
    (0, 6), (1, 7), (6, 7),
]

POSE_FACE_MARKERS: list[int] = []
POSE_FACE_PAIRS: list[tuple[int, int]] = []


def pose_from_landmarks(pose_landmarks) -> np.ndarray:
    """Return the eight selected MediaPipe pose points as float32 x/y/z/visibility rows."""
    return np.array(
        [[pose_landmarks.landmark[i].x, pose_landmarks.landmark[i].y,
          pose_landmarks.landmark[i].z, pose_landmarks.landmark[i].visibility]
         for i in POSE_INDICES],
        np.float32,
    )
```

---

# FILE: `backend/streaming.py`

```python
"""Per-session state for continuous sign detection."""

from collections import OrderedDict, deque

import numpy as np

from backend.extract import (
    HOLD_MAX_AGE,
    KEEP_TAIL,
    MAX_SPAN_S,
    PRE_ROLL,
    make_hand_holder,
)

MAX_SESSIONS = 64
REFERENCE_FPS = 30.0


class StreamSession:
    """State and buffered frames for one client's sign stream."""

    def __init__(self):
        self.reset()

    def reset(self, mode: str = "auto"):
        self.mode = mode
        self.max_span_s = getattr(self, "max_span_s", 6.0)
        self.state = "IDLE"
        self.last_up_idx = 0
        self.span_t0 = 0.0
        self.frame_index = 0
        self.pre_roll = deque(maxlen=PRE_ROLL + 1)
        self.frames = []
        self.features = []
        self.timestamps = []
        self.miss = 0
        self.manual_recording = False
        self.hand_holder = make_hand_holder(HOLD_MAX_AGE)
        self.last_emotion = None
        self.last_emotion_at = None
        self.browser_emotion_last_at = None
        self._last_emotion_fresh = False
        self.need_lower = False
        self.last_process_fps = None


SESSIONS: "OrderedDict[str, StreamSession]" = OrderedDict()


def get_session(sid: str) -> StreamSession:
    sess = SESSIONS.get(sid)
    if sess is None:
        sess = StreamSession()
        SESSIONS[sid] = sess
    else:
        SESSIONS.move_to_end(sid)
    while len(SESSIONS) > MAX_SESSIONS:
        SESSIONS.popitem(last=False)
    return sess


def reset_session(sid: str) -> None:
    SESSIONS.pop(sid, None)


def update_span_state(
    sess: StreamSession,
    raised_now: bool,
    lowered_now: bool,
    frame_data: dict | None,
    feature_vec: np.ndarray | None,
    is_complete: bool = False,
    timestamp: float = 0.0,
) -> str:
    """Start on the first raised frame; finish on both-down or the time limit."""
    sess.frame_index += 1

    if sess.state == "IDLE":
        if sess.need_lower:
            if lowered_now:
                sess.need_lower = False
            else:
                return "IDLE"
        sess.pre_roll.append((frame_data, feature_vec, is_complete, timestamp))
        if raised_now:
            sess.state = "SIGN"
            sess.span_t0 = timestamp
            sess.frames = [fd for fd, _, _, _ in sess.pre_roll]
            sess.features = [
                (i, feat, comp)
                for i, (_, feat, comp, _) in enumerate(sess.pre_roll)
            ]
            sess.timestamps = [ts for _, _, _, ts in sess.pre_roll]
            sess.last_up_idx = len(sess.frames) - 1
            return "SIGN"
        return "IDLE"

    sess.frames.append(frame_data)
    rel_idx = len(sess.frames) - 1
    sess.features.append((rel_idx, feature_vec, is_complete))
    sess.timestamps.append(timestamp)

    if raised_now:
        sess.last_up_idx = rel_idx

    timed_out = (timestamp - sess.span_t0) >= getattr(sess, "max_span_s", MAX_SPAN_S)
    if lowered_now or timed_out:
        end_idx = min(sess.last_up_idx + KEEP_TAIL, rel_idx)
        sess.frames = sess.frames[: end_idx + 1]
        sess.features = sess.features[: end_idx + 1]
        sess.timestamps = sess.timestamps[: end_idx + 1]
        sess.state = "IDLE"
        sess.pre_roll.clear()
        sess.need_lower = not lowered_now
        return "SPAN_COMPLETE"
    return "SIGN"
```

---

# FILE: `backend/dtw_engine.py`

```python
"""
backend/dtw_engine.py
Hybrid Part-Robust DTW + DL recogniser for the WBSL web stream.

Ported from model_training_zone/dl_nondl_recognize.py (do NOT modify that
research copy). This module loads once at startup, caches the PartBank, and
exposes a single function:

    result = hybrid_recognize(clip, onnx_session, input_name, classes)

``clip`` is a (1, 64, 98) float32 numpy array — the same tensor the pure
ONNX session uses — so the caller (main.py) needs no changes to frame
capture / span detection.

Returns the same dict shape as the existing _recognize_stream_clip so the
frontend receives identical JSON regardless of which recogniser is active.

Requires:
    pip install numba  (already in requirements.txt)
"""

from __future__ import annotations

import json
import logging
import math
import os
import threading
from pathlib import Path
from typing import Optional

import numpy as np

logger = logging.getLogger(__name__)

# ── numba import (optional-hard: if missing, we fall back to pure ONNX) ───────
try:
    import numba as nb
    _NUMBA_OK = True
except ImportError:
    _NUMBA_OK = False
    logger.warning("[DTW] numba not installed — DTW engine disabled, using ONNX only.")

# ── constants mirrored from extract.py / dl_nondl_recognize.py ───────────────
N_FRAMES = 64
N_FEATURES = 98
# How many feature columns the DTW side uses (excludes hand flags [95,96] and duration [97])
DTW_N_CONTENT = 95
MIN_REAL_FRAMES = 8
BIG = 1e18

PART_ORDER = ["LH", "RH", "BOTH", "BODY", "FACE", "REST", "META"]

PART_W_DEFAULTS = {
    "LH":   1.00,
    "RH":   1.00,
    "BOTH": 0.85,
    "BODY": 0.55,
    "FACE": 0.35,
    "REST": 0.70,
    "META": 0.00,
    "ALL":  1.00,
}

# Hybrid hyper-parameters (matches PR dict in dl_nondl_recognize.py)
PR = dict(
    top_n=5,
    screen_refs=3,
    screen_top=8,
    w_dl=0.50,
    w_dtw=0.50,
    pow=3.0,
    mode="score",
    dl_temp=1.0,
    alpha=0.45,
    beta=0.45,
    band=10,
    k_avg=3,
    deep_band=16,
    deep_k=5,
    end_slack=4,
    close_gap=0.08,
    rescue_gap=0.12,
    p_hi=0.55,
    m_hi=0.30,
    r_good=1.15,
    r_ok=1.35,
    d_margin=0.10,
    chamfer_w=0.20,
    low_gap=0.08,
    tta=4,
    prune=3.0,
    scale_samples=4,
    scale_floor=0.10,
)


# ═══════════════════════════════════════════════════════════════════════════════
# NUMBA KERNELS
# ═══════════════════════════════════════════════════════════════════════════════

if _NUMBA_OK:
    @nb.njit(cache=True, nogil=True, fastmath=True)
    def _part_pair(q, r, sl, cw, qm, band, slack):
        n = q.shape[0]
        m = r.shape[0]
        P = sl.shape[0]

        prev = np.empty((P + 1, m + 1), np.float32)
        cur  = np.empty((P + 1, m + 1), np.float32)
        prev[:, :] = BIG

        s0 = min(slack, m)
        for p in range(P + 1):
            for j in range(s0 + 1):
                prev[p, j] = 0.0

        for i in range(1, n + 1):
            cur[:, :] = BIG
            lo = max(1, i - band)
            hi = min(m, i + band)

            for j in range(lo, hi + 1):
                jc = 0.0
                ws = 0.0

                for p in range(P):
                    wt = qm[p, i - 1]
                    if wt > 0.0:
                        s = 0.0
                        for f in range(sl[p, 0], sl[p, 1]):
                            d = q[i - 1, f] - r[j - 1, f]
                            s += d * d
                        c = math.sqrt(s) * wt
                    else:
                        c = 0.0

                    b = prev[p, j]
                    if cur[p, j - 1] < b:
                        b = cur[p, j - 1]
                    if prev[p, j - 1] < b:
                        b = prev[p, j - 1]
                    cur[p, j] = c + b

                    w = cw[p] * wt
                    ws += w
                    jc += w * c

                if ws > 0.0:
                    jc /= ws

                b = prev[P, j]
                if cur[P, j - 1] < b:
                    b = cur[P, j - 1]
                if prev[P, j - 1] < b:
                    b = prev[P, j - 1]
                cur[P, j] = jc + b

            prev, cur = cur, prev

        out = np.empty(P + 1, np.float64)
        for p in range(P + 1):
            b = BIG
            for j in range(max(1, m - slack), m + 1):
                if prev[p, j] < b:
                    b = prev[p, j]
            out[p] = b
        return out


    @nb.njit(cache=True, parallel=True, fastmath=True)
    def _part_many(q, refs, sl, cw, qm, band, slack):
        out = np.empty((refs.shape[0], sl.shape[0] + 1), np.float64)
        for k in nb.prange(refs.shape[0]):
            out[k] = _part_pair(q, refs[k], sl, cw, qm, band, slack)
        return out

    def _kernel_warmup():
        q  = np.zeros((8, 6), np.float32)
        r  = np.zeros((2, 8, 6), np.float32)
        sl = np.array([[0, 3], [3, 6]], np.int64)
        cw = np.ones(2, np.float32)
        qm = np.ones((2, 8), np.float32)
        _part_many(q, r, sl, cw, qm, 3, 1)
else:
    def _part_many(*_a, **_k):  # type: ignore[misc]
        raise RuntimeError("numba unavailable")

    def _kernel_warmup():
        pass


def kernel_warmup() -> None:
    """Public alias used by the backend startup warmup."""
    _kernel_warmup()


# ═══════════════════════════════════════════════════════════════════════════════
# PART MAP HELPERS
# ═══════════════════════════════════════════════════════════════════════════════

def _single_map(n_content: int = DTW_N_CONTENT) -> dict:
    return dict(
        names=["ALL"],
        slices=[[0, n_content]],
        perm=list(range(n_content)),
        groups={"ALL": list(range(n_content))},
        n_content=n_content,
        mode="single",
        dropped=[],
    )


def _rebuild_from_groups(groups: dict, n_content: int, mode: str = "auto") -> dict:
    clean = {k: [] for k in PART_ORDER}
    seen: set[int] = set()
    for k in PART_ORDER:
        for c in groups.get(k, []):
            c = int(c)
            if 0 <= c < n_content and c not in seen:
                clean[k].append(c)
                seen.add(c)
    missing = [c for c in range(n_content) if c not in seen]
    if missing:
        clean["META"].extend(missing)
    names, slices, perm = [], [], []
    for k in PART_ORDER:
        cols = clean[k]
        if cols:
            names.append(k)
            slices.append([len(perm), len(perm) + len(cols)])
            perm.extend(cols)
    return dict(names=names, slices=slices, perm=perm, groups=clean,
                n_content=n_content, mode=mode, dropped=missing)


# ═══════════════════════════════════════════════════════════════════════════════
# AGGREGATION
# ═══════════════════════════════════════════════════════════════════════════════

def _aggregate(rch: np.ndarray, rj: np.ndarray,
               W: np.ndarray, alpha: float, beta: float) -> np.ndarray:
    C, P = rch.shape
    valid = np.isfinite(rch) & (W > 0)
    has   = valid.any(1)

    v = np.where(valid, rch, 0.0)
    w = np.where(valid, W, 0.0).copy()

    worst = np.where(valid, rch, -np.inf).argmax(1)
    rows  = np.arange(C)
    w[rows[has], worst[has]] *= beta

    sw  = w.sum(1)
    agg = np.where(sw > 1e-9, (w * v).sum(1) / np.maximum(sw, 1e-9), np.nan)

    jv = np.isfinite(rj)
    with np.errstate(invalid="ignore"):
        mix = alpha * rj + (1.0 - alpha) * agg

    return np.where(has & jv, mix,
                    np.where(has, agg,
                             np.where(jv, rj, np.nan)))


def _make_r(rch, rj, W, alpha, beta):
    return _aggregate(rch, rj, W, alpha, beta)


# ═══════════════════════════════════════════════════════════════════════════════
# PART BANK
# ═══════════════════════════════════════════════════════════════════════════════

class PartBank:
    """Loads and caches DTW reference sequences from the active model's
    training_data/features/ folder."""

    def __init__(self, fdir: Path, classes: list[str], pmap: dict,
                 base_w: np.ndarray, pr: dict, preload: bool = True):
        self.dir     = fdir
        self.classes = classes
        self.pr      = pr

        self.names   = list(pmap["names"])
        self.P       = len(self.names)
        self.sl      = np.ascontiguousarray(pmap["slices"], np.int64)
        self.perm    = np.ascontiguousarray(pmap["perm"], np.int64)
        self.base_w  = np.ascontiguousarray(base_w, np.float32)

        self.cache:       dict[str, Optional[np.ndarray]] = {}
        self.scales:      dict[str, np.ndarray] = {}
        self.cham_scales: dict[str, np.ndarray] = {}
        self.energy:      dict[str, np.ndarray] = {}
        self.active:      dict[str, np.ndarray] = {}

        self.scr_stack: Optional[np.ndarray] = None
        self.scr_owner: Optional[np.ndarray] = None
        self.gscale = np.ones(self.P + 1, np.float64)
        self._ones  = np.ones((self.P, N_FRAMES), np.float32)

        if preload:
            for g in classes:
                self.refs(g)
            n = sum(len(v) for v in self.cache.values() if v is not None)
            logger.info(f"[DTW] refs: {n} samples, {self.P} channels {self.names}")
            self._global_scale()
            self.build_screen(pr["screen_refs"])
        else:
            logger.info("[DTW] lazy mode: screen disabled")

    # ── reference loading ──────────────────────────────────────────────────
    def refs(self, g: str) -> Optional[np.ndarray]:
        if g in self.cache:
            return self.cache[g]
        arr = None
        p = self.dir / f"{g}.npy"
        if p.exists():
            try:
                a = np.load(p)
                if (a.ndim == 3 and a.shape[1] == N_FRAMES
                        and a.shape[2] >= len(self.perm) and len(a)):
                    a = np.asarray(a[:, :, :DTW_N_CONTENT], np.float32)[:, :, self.perm]
                    a = self._prune(a)
                    arr = np.ascontiguousarray(a, np.float32)
                else:
                    logger.debug(f"[DTW] {p.name} shape {a.shape} skipped")
            except Exception as exc:
                logger.debug(f"[DTW] cannot load {p.name}: {exc}")
        self.cache[g] = arr
        if arr is not None:
            e = np.array(
                [np.sqrt(np.mean(arr[:, :, s:t] ** 2)) if t > s else 0.0
                 for s, t in self.sl],
                np.float64,
            )
            self.energy[g] = e
            self.active[g] = e > 1e-3 * (e.max() + 1e-6)
        return arr

    def _prune(self, a: np.ndarray) -> np.ndarray:
        k = float(self.pr.get("prune", 0.0))
        R = len(a)
        if k <= 0 or R < 5:
            return a
        flat = a.reshape(R, -1).astype(np.float64)
        sd   = flat.std(0) + 1e-6
        z    = flat / sd
        c    = np.median(z, 0)
        d    = np.linalg.norm(z - c, axis=1)
        med  = float(np.median(d))
        mad  = float(np.median(np.abs(d - med))) * 1.4826 + 1e-9
        keep = np.flatnonzero(d <= med + k * mad)
        if len(keep) < max(3, R // 3):
            return a
        return a[keep]

    def _sample_idx(self, R: int, k: int) -> np.ndarray:
        return np.unique(np.linspace(0, R - 1, min(max(k, 1), R)).astype(int))

    def _loo_scale(self, r: Optional[np.ndarray]) -> Optional[np.ndarray]:
        if r is None or len(r) < 2:
            return None
        idx  = self._sample_idx(len(r), self.pr["scale_samples"])
        vals = []
        for i in idx:
            d = _part_many(np.ascontiguousarray(r[i]), r,
                           self.sl, self.base_w, self._ones,
                           self.pr["band"], self.pr["end_slack"])
            d[i] = np.inf
            d = np.sort(d, axis=0)
            kk = min(self.pr["k_avg"], len(r) - 1)
            vals.append(d[:kk].mean(0))
        return np.median(np.asarray(vals), axis=0)

    def _global_scale(self) -> None:
        got = []
        usable = [g for g in self.classes if self.cache.get(g) is not None]
        for g in usable[:24]:
            s = self._loo_scale(self.cache[g])
            if s is not None:
                got.append(s)
        if got:
            self.gscale = np.maximum(np.median(np.asarray(got), 0), 1e-4)
        logger.info("[DTW] global scales: " +
                    " ".join(f"{n}={v:.3f}"
                             for n, v in zip(self.names + ["JOINT"], self.gscale)))
        dead = (self.gscale[:self.P] <= 1.1e-4) & (self.base_w > 0)
        if dead.any():
            names = [n for n, d in zip(self.names, dead) if d]
            logger.info("[DTW] zero-variance channels disabled: " + ", ".join(names))
            self.base_w[dead] = 0.0

    def scale(self, g: str) -> np.ndarray:
        if g in self.scales:
            return self.scales[g]
        s = self._loo_scale(self.refs(g))
        if s is None or not np.isfinite(s).all():
            s = self.gscale.copy()
        s = np.nan_to_num(s, nan=0.0, posinf=0.0, neginf=0.0)
        floor = float(self.pr.get("scale_floor", 0.10))
        s = np.maximum(s, floor * self.gscale)
        s = np.maximum(s, 1e-4)
        self.scales[g] = s
        return s

    # ── screening ─────────────────────────────────────────────────────────
    def build_screen(self, k: int) -> None:
        stack, owner = [], []
        for ci, g in enumerate(self.classes):
            r = self.cache.get(g)
            if r is None:
                continue
            idx = self._cover_refs(r, k)
            stack.append(r[idx])
            owner.extend([ci] * len(idx))
        if stack:
            self.scr_stack = np.ascontiguousarray(
                np.concatenate(stack, 0), np.float32)
            self.scr_owner = np.asarray(owner, np.int64)
            logger.info(
                f"[DTW] screen: {len(self.scr_stack)} refs "
                f"over {len(set(owner))} classes")

    def _cover_refs(self, r: np.ndarray, k: int) -> np.ndarray:
        R = len(r)
        k = int(min(max(k, 1), R))
        if R <= k:
            return np.arange(R)
        flat   = r.reshape(R, -1).astype(np.float64)
        flat   = flat / (flat.std(0) + 1e-6)
        D      = np.linalg.norm(flat[:, None, :] - flat[None, :, :], axis=-1)
        first  = int(np.argmin(D.mean(1)))
        chosen = [first]
        while len(chosen) < k:
            mind = D[:, chosen].min(1)
            mind[chosen] = -1.0
            chosen.append(int(np.argmax(mind)))
        return np.asarray(chosen, int)

    def screen(self, q, qm, cw, alpha, beta) -> np.ndarray:
        out = np.full((len(self.classes), self.P + 1), np.inf)
        if self.scr_stack is None:
            return np.full(len(self.classes), np.nan)
        d = _part_many(q, self.scr_stack, self.sl, cw, qm,
                       self.pr["band"], self.pr["end_slack"])
        d *= self._fix(qm)
        for p in range(self.P + 1):
            np.minimum.at(out[:, p], self.scr_owner, d[:, p])
        r = out / self.gscale[None, :]
        W = np.broadcast_to(cw.astype(np.float64),
                            (len(self.classes), self.P))
        return _aggregate(r[:, :self.P], r[:, self.P], W, alpha, beta)

    def _fix(self, qm: np.ndarray) -> np.ndarray:
        n   = np.maximum(qm.sum(1), 1.0)
        fix = N_FRAMES / n
        nj  = max(float((qm.max(0) > 0).sum()), 1.0)
        return np.concatenate([fix, [N_FRAMES / nj]])

    # ── full distances ─────────────────────────────────────────────────────
    def distances(self, q, glosses, qm, cw,
                  band=None, k=None) -> np.ndarray:
        band = self.pr["band"] if band is None else band
        k    = self.pr["k_avg"] if k is None else k
        out  = np.full((len(glosses), self.P + 1), np.nan)
        fix  = self._fix(qm)
        for i, g in enumerate(glosses):
            r = self.refs(g)
            if r is None:
                continue
            d = np.sort(
                _part_many(q, r, self.sl, cw, qm, band, self.pr["end_slack"]),
                axis=0)
            out[i] = d[:min(k, len(d))].mean(0) * fix
        return out

    def normalise(self, draw, glosses) -> np.ndarray:
        out = np.full_like(draw, np.nan)
        for i, g in enumerate(glosses):
            out[i] = draw[i] / self.scale(g)
        return out

    def weights(self, glosses, cw) -> np.ndarray:
        W = np.tile(cw.astype(np.float64), (len(glosses), 1))
        for i, g in enumerate(glosses):
            act = self.active.get(g)
            if act is not None:
                W[i] *= np.where(act, 1.0, 0.35)
        return W

    # ── chamfer distance (secondary tie-breaker) ───────────────────────────
    def _cham(self, a: np.ndarray, b: np.ndarray, cw: np.ndarray) -> np.ndarray:
        out = np.empty(self.P + 1)
        tot = 0.0
        for p, (s, t) in enumerate(self.sl):
            A = a[:, s:t]
            B = b[:, s:t]
            d = np.sqrt(
                np.maximum(((A[:, None, :] - B[None, :, :]) ** 2).sum(-1), 0.0)
            )
            out[p] = 0.5 * (d.min(1).mean() + d.min(0).mean())
            tot += float(cw[p]) * out[p]
        out[self.P] = tot / max(float(cw.sum()), 1e-6)
        return out

    def chamfer_scale(self, g: str) -> np.ndarray:
        if g in self.cham_scales:
            return self.cham_scales[g]
        r = self.refs(g)
        s = self.gscale.copy()
        if r is not None and len(r) >= 3:
            idx = self._sample_idx(len(r), 3)
            vals = []
            for i in idx:
                others = [j for j in range(len(r)) if j != i][:4]
                vals.append(
                    np.mean([self._cham(r[i], r[j], self.base_w) for j in others], 0)
                )
            s = np.maximum(np.median(np.asarray(vals), 0), 1e-4)
        self.cham_scales[g] = s
        return s

    def chamfer_dist(self, q: np.ndarray, g: str, cw: np.ndarray) -> np.ndarray:
        r = self.refs(g)
        if r is None:
            return np.full(self.P + 1, np.nan)
        d = np.sort(np.asarray([self._cham(q, x, cw) for x in r]), 0)
        return d[:min(3, len(d))].mean(0)


# ═══════════════════════════════════════════════════════════════════════════════
# FUSION + DECISION  (direct port from dl_nondl_recognize.py)
# ═══════════════════════════════════════════════════════════════════════════════

def _softmax(x: np.ndarray) -> np.ndarray:
    e = np.exp(x - x.max())
    return e / e.sum()


def _fuse_scores(p, r, pr):
    dl_rel = (p / max(float(p.max()), 1e-9)) ** (1.0 / max(pr["dl_temp"], 1e-3))
    fin    = np.isfinite(r)
    dtw_rel = np.ones(len(r))
    if fin.any():
        rmin = max(float(r[fin].min()), 1e-6)
        dtw_rel[fin]  = (rmin / np.maximum(r[fin], 1e-6)) ** pr["pow"]
        dtw_rel[~fin] = float(dtw_rel[fin].mean())
    score = pr["w_dl"] * dl_rel + pr["w_dtw"] * dtw_rel
    return score, dl_rel, dtw_rel


def _decide(ev: dict, pr: dict, deep_r: Optional[dict] = None,
            rule: str = "v2") -> dict:
    p = ev["p"]
    r = ev["r"].copy()
    if deep_r:
        for i, v in deep_r.items():
            if np.isfinite(v):
                r[i] = v

    C, n_dl   = len(p), ev["n_dl"]
    fused, dl_rel, dtw_rel = _fuse_scores(p, r, pr)

    dl_order  = [int(i) for i in np.argsort(-p, kind="stable")]
    dtw_order = [int(i)
                 for i in np.argsort(np.where(np.isfinite(r), r, np.inf),
                                     kind="stable")
                 if np.isfinite(r[i])]

    dl_set  = set(range(n_dl))
    dtw_set = set(dtw_order[:pr["top_n"]])
    by_fused = [int(i) for i in np.argsort(-fused, kind="stable")]
    inter    = [i for i in by_fused if i in dl_set and i in dtw_set]
    gall     = by_fused[0]

    p1 = float(p[dl_order[0]])
    p2 = float(p[dl_order[1]]) if C > 1 else 0.0
    dl_strong = (p1 >= pr["p_hi"]) or ((p1 - p2) >= pr["m_hi"])

    if dtw_order:
        rb = float(r[dtw_order[0]])
        rs = float(r[dtw_order[1]]) if len(dtw_order) > 1 else rb * 3.0
        dmargin = (rs - rb) / max(rb, 1e-6)
    else:
        rb, dmargin = float("inf"), 0.0

    dtw_strong = (rb <= pr["r_good"]) and (dmargin >= pr["d_margin"])

    if inter:
        finalists = [
            inter[0],
            inter[1] if len(inter) > 1 else by_fused[min(1, C - 1)],
        ]
        if gall not in inter:
            finalists = [inter[0], gall]
    else:
        d0    = dl_order[0]
        other = gall if gall != d0 else (dtw_order[0] if dtw_order else d0)
        finalists = [d0, other]

    finalists = list(dict.fromkeys(finalists))
    gap = (abs(float(fused[finalists[0]] - fused[finalists[1]]))
           if len(finalists) > 1 else 1.0)
    want_deep = (gap < pr["close_gap"]) or (not inter) or (gall not in inter)

    if rule == "v1":
        if inter:
            win, flag = inter[0], "consensus"
        else:
            win, flag = dl_order[0], "DL kept"
    else:
        if inter:
            win, flag = inter[0], "consensus"
            if (gall not in inter
                    and (fused[gall] - fused[inter[0]]) > pr["rescue_gap"]
                    and not dl_strong
                    and np.isfinite(r[gall])
                    and r[gall] <= pr["r_ok"]):
                win, flag = gall, "rescued"
        else:
            if dl_strong or not dtw_strong:
                win, flag = dl_order[0], "DL kept"
            else:
                win, flag = gall, "DTW led"

    ranking = [win] + [i for i in by_fused if i != win]
    second  = ranking[1] if len(ranking) > 1 else win
    gap     = float(fused[win] - fused[second])
    gnorm   = float(np.clip(gap / 0.25, 0.0, 1.0))

    conf = float(np.clip(
        0.45 * dl_rel[win] + 0.35 * dtw_rel[win] + 0.20 * gnorm, 0, 1))

    qual = str(ev.get("note", ""))
    low = (
        flag in ("DL kept", "DTW led", "rescued")
        or gap < pr["low_gap"]
        or rb > 1.60
        or (p1 < 0.25 and dmargin < 0.08)
        or qual.startswith("single frame")
        or qual.startswith("hands absent")
    )

    return dict(
        win=win, ranking=ranking, flag=flag, low=low,
        conf=conf, gap=gap, fused=fused, dl_rel=dl_rel, dtw_rel=dtw_rel,
        inter=inter, dl_order=dl_order, dtw_order=dtw_order,
        finalists=finalists, want_deep=want_deep, deep=bool(deep_r),
        r=r, p1=p1, dl_margin=p1 - p2, r_best=rb, d_margin=dmargin,
    )


# Singleton engine state
_lock  = threading.Lock()
_bank: Optional[PartBank] = None
_pmap: Optional[dict]     = None
_base_w: Optional[np.ndarray] = None
_classes: list[str] = []
_active_pr: dict = dict(PR)
_ready = False
_features_dir: Optional[Path] = None
_tuned_path: Optional[str] = None
_part_map_path: Optional[str] = None

RECOGNITION_SETTINGS = {
    "rule": "v2",
    "part_on": True,
    "use_mask": True,
    "n_frames": N_FRAMES,
    "n_features": N_FEATURES,
    "dtw_n_content": DTW_N_CONTENT,
    "min_real_frames": MIN_REAL_FRAMES,
    "pr": dict(PR),
    "part_w": dict(PART_W_DEFAULTS),
}


def get_recognition_config() -> dict:
    """Return the active centralized recognition configuration."""
    with _lock:
        return {
            "rule": "v2",
            "part_on": True,
            "use_mask": True,
            "n_frames": N_FRAMES,
            "n_features": N_FEATURES,
            "dtw_n_content": DTW_N_CONTENT,
            "min_real_frames": MIN_REAL_FRAMES,
            "dtw_ready": _ready,
            "part_names": list(_pmap["names"]) if _pmap else [],
            "features_dir": str(_features_dir) if _features_dir else None,
            "tuned_params_path": _tuned_path,
            "part_map_path": _part_map_path,
            "numba": _NUMBA_OK,
            "pr": dict(_active_pr),
            "part_w": dict(PART_W_DEFAULTS),
        }


def _load_part_map(run_dir: Path, n_content: int) -> tuple[dict, Optional[str]]:
    candidates: list[Path] = []
    if os.environ.get("WBSL_DTW_PART_MAP"):
        candidates.append(Path(os.environ["WBSL_DTW_PART_MAP"]))
    candidates += [
        run_dir / "part_map.json",
        Path(__file__).resolve().parent.parent / "model_training_zone" / "part_map.json",
    ]
    for pmap_file in candidates:
        if not pmap_file.exists():
            continue
        try:
            raw = json.loads(pmap_file.read_text(encoding="utf-8"))
            if raw.get("mode") == "single" or raw.get("names") == ["ALL"]:
                return _single_map(n_content), str(pmap_file)
            pmap = _rebuild_from_groups(raw.get("groups", {}), n_content, "auto")
            logger.info(f"[DTW] part map loaded from {pmap_file}: {pmap['names']}")
            return pmap, str(pmap_file)
        except Exception as exc:
            logger.warning(f"[DTW] could not load part map {pmap_file} ({exc})")
    logger.warning("[DTW] part_map.json NOT FOUND — falling back to SINGLE-CHANNEL DTW.")
    return _single_map(n_content), None


def init_engine(run_dir: Path, classes: list[str]) -> bool:
    global _bank, _pmap, _base_w, _classes, _active_pr, _ready
    global _features_dir, _tuned_path, _part_map_path
    if not _NUMBA_OK:
        logger.warning("[DTW] engine not initialised (numba missing).")
        return False

    env_feats = os.environ.get("WBSL_DTW_FEATURES_DIR")
    feature_dir = Path(env_feats) if env_feats else run_dir / "training_data" / "features"
    if not feature_dir.is_dir():
        logger.warning(f"[DTW] no features dir at {feature_dir} — engine disabled.")
        return False

    available = {p.stem for p in feature_dir.glob("*.npy")}
    sign_classes = [c for c in classes if c in available]
    if not sign_classes:
        logger.warning("[DTW] no matching .npy reference files — engine disabled.")
        return False

    pr = dict(PR)
    part_mult: dict[str, float] = {}
    tuned_path: Optional[str] = None
    tune_candidates: list[Path] = []
    configured_tuned_path = os.environ.get("WBSL_DTW_TUNED")
    if configured_tuned_path:
        tune_candidates.append(Path(configured_tuned_path))
    tune_candidates += [
        run_dir / "hybrid_v2_tuned.json",
        Path(__file__).resolve().parent.parent / "model_training_zone" / "hybrid_v2_tuned.json",
    ]
    for cand in tune_candidates:
        if cand.exists():
            try:
                blob = json.loads(cand.read_text(encoding="utf-8"))
                pr.update(blob.get("params", {}))
                part_mult = blob.get("part_mult", {})
                tuned_path = str(cand)
                logger.info(f"[DTW] loaded tuned params from {cand}")
                break
            except Exception as exc:
                logger.warning(f"[DTW] could not load {cand.name}: {exc}")
    if tuned_path is None and configured_tuned_path:
        logger.warning(
            "[DTW] configured tuning file %s was not loaded — using built-in default parameters.",
            configured_tuned_path,
        )

    pmap, pmap_path = _load_part_map(run_dir, DTW_N_CONTENT)
    if pmap.get("mode") == "single":
        logger.warning("[DTW] SINGLE-CHANNEL DTW ACTIVE — v2 parity requires part_map.json.")
    names = pmap["names"]
    base_w = np.array(
        [PART_W_DEFAULTS.get(n, 0.6) * float(part_mult.get(n, 1.0)) for n in names],
        np.float32,
    )
    logger.info(f"[DTW] features={feature_dir} | classes={len(sign_classes)} | channels={names}")
    try:
        _kernel_warmup()
        bank = PartBank(feature_dir, sign_classes, pmap, base_w, pr, preload=True)
    except Exception as exc:
        logger.error(f"[DTW] PartBank init failed: {exc}")
        return False

    with _lock:
        _bank, _pmap, _base_w = bank, pmap, base_w
        _classes, _active_pr, _ready = sign_classes, pr, True
        _features_dir, _tuned_path, _part_map_path = feature_dir, tuned_path, pmap_path
    logger.info("[DTW] engine ready.")
    return True


def is_ready() -> bool:
    return _ready


def _hold_valid(arr: np.ndarray) -> np.ndarray:
    """Fill each invalid frame with the NEAREST valid frame (v2 parity)."""
    out = arr.copy()
    F = out.shape[0]
    if F == 0:
        return out
    flat = out.reshape(F, -1)
    valid = np.isfinite(flat).all(axis=1)
    if valid.all() or not valid.any():
        return out
    idx = np.flatnonzero(valid)
    for i in np.flatnonzero(~valid):
        flat[i] = flat[int(idx[np.argmin(np.abs(idx - i))])]
    return out


def _select_indices(complete: np.ndarray, max_gap: int = 5) -> list[int] | None:
    """Select N_FRAMES evenly spaced complete frames (mirrors V1._select)."""
    F = len(complete)
    if F == 0:
        return None
    nxt = np.empty(F, int)
    cur = -1
    for i in range(F - 1, -1, -1):
        if complete[i]:
            cur = i
        nxt[i] = cur
    positions = np.floor(np.arange(N_FRAMES) * (F - 1) / (N_FRAMES - 1) + 0.5).astype(int)
    chosen = []
    for p in positions:
        ci = int(nxt[p])
        if ci < 0 or ci - p > max_gap:
            return None
        chosen.append(ci)
    return chosen


def _stretch_indices(complete: np.ndarray) -> list[int] | None:
    """Stretch available complete frames to N_FRAMES (mirrors V1._stretch)."""
    idx = np.flatnonzero(complete)
    if len(idx) == 0:
        return None
    pos = np.floor(np.arange(N_FRAMES) * (len(idx) - 1) / (N_FRAMES - 1) + 0.5).astype(int)
    return [int(idx[p]) for p in pos]


def _variant_idx(chosen: list[int], kind: int) -> list[int]:
    n = len(chosen)
    t = np.linspace(0.0, 1.0, n)
    if kind == 0:
        m = t
    elif kind == 1:
        m = t ** 0.88
    elif kind == 2:
        m = t ** 1.14
    else:
        m = 0.07 + 0.86 * t
    pos = np.clip(np.round(m * (n - 1)).astype(int), 0, n - 1)
    return [int(chosen[i]) for i in pos]


def build_clip2(frames: list[dict | None], duration: float, n_tta: int = 4) -> dict | None:
    """
    Exact port of build_clip2() from dl_nondl_recognize_v2.py.
    Returns dict(feats, variants, note, real, parts) or None if no valid frames.
    """
    from backend.extract import (
        complete_mask_single,
        frame_features,
        frame_in_use,
    )

    valid_frames = [f for f in frames if f is not None]
    if not valid_frames:
        return None

    W = int(valid_frames[0]["W"])
    H = int(valid_frames[0]["H"])
    F = len(frames)

    pose = np.full((F, 8, 4), np.nan, np.float32)
    pose[:, :, 3] = 0.0
    hands = np.full((F, 2, 21, 3), np.nan, np.float32)
    face = np.full((F, len(valid_frames[0]["face"]), 3), np.nan, np.float32)
    face_ok = np.zeros(F, bool)
    in_use = np.zeros((F, 2), bool)
    held = np.zeros((F, 2), bool)

    for i, fr in enumerate(frames):
        if fr is None:
            continue
        pose[i] = fr["pose"]
        hands[i] = fr["hands"]
        face[i] = fr["face"]
        face_ok[i] = bool(fr["face_ok"])
        in_use[i] = fr["in_use"] if "in_use" in fr else frame_in_use(fr["pose"], W, H)
        if "held" in fr:
            held[i] = fr["held"]

    miss_l = in_use[:, 0].astype(bool) & np.isnan(hands[:, 0, 0, 0])
    miss_r = in_use[:, 1].astype(bool) & np.isnan(hands[:, 1, 0, 0])
    bad_l = miss_l | held[:, 0]
    bad_r = miss_r | held[:, 1]
    bad_body = ~np.isfinite(pose[:, :, 0]).all(1)
    bad_face = ~face_ok
    n_miss_raw = int((miss_l | miss_r).sum())
    n_held = int(held.any(1).sum())

    pose_f = _hold_valid(pose)
    hands_f = _hold_valid(hands)
    face_f = _hold_valid(face)

    vis_nan = np.isnan(pose[:, :, 0])
    pose_f[:, :, 3] = np.where(
        vis_nan, 0.9, np.nan_to_num(pose_f[:, :, 3], nan=0.0)
    )
    face_ok_f = face_ok | np.isfinite(face_f).all(axis=(1, 2))

    still_nan = np.isnan(hands_f[:, :, 0, 0])
    iu = in_use.copy()
    iu[:, :2] &= ~still_nan[:, :2]

    complete = np.array(
        [complete_mask_single(pose_f[i], hands_f[i], bool(face_ok_f[i]), iu[i], W, H)
         for i in range(F)],
        dtype=bool,
    )

    note = "ok"
    chosen = _select_indices(complete)
    if chosen is None:
        chosen = _stretch_indices(complete)
        if chosen is not None:
            note = f"stretched from {int(complete.sum())}/{F} frames"
    if chosen is None:
        iu3 = iu.copy()
        iu3[:, :2] = False
        c3 = np.array(
            [complete_mask_single(pose_f[i], hands_f[i], bool(face_ok_f[i]), iu3[i], W, H)
             for i in range(F)],
            dtype=bool,
        )
        chosen = _select_indices(c3) or _stretch_indices(c3)
        if chosen is not None:
            iu, note = iu3, "hands absent; pose-only geometry"
    if chosen is None:
        def _frac_finite(a):
            flat = np.isfinite(a).reshape(F, -1)
            return flat.mean(axis=1) if flat.shape[1] else np.zeros(F)

        score = (
            2.0 * _frac_finite(hands_f)
            + 1.0 * _frac_finite(pose_f)
            + 0.3 * _frac_finite(face_f)
        )
        b = int(np.argmax(score))
        chosen = [b] * N_FRAMES
        note = f"single frame {b} held (very low quality)"

    if note == "ok" and (n_miss_raw or n_held):
        note = f"filled {n_miss_raw}/{F} missing-hand frames ({n_held} motion-held)"

    ch = np.asarray(chosen, int)
    parts = {
        "LH": ~bad_l[ch],
        "RH": ~bad_r[ch],
        "BOTH": (~bad_l & ~bad_r)[ch],
        "BODY": ~bad_body[ch],
        "FACE": ~bad_face[ch],
        "REST": (~bad_l & ~bad_r & ~bad_body)[ch],
        "META": ~(bad_l | bad_r)[ch],
        "ALL": ~(bad_l | bad_r)[ch],
    }
    real = parts["ALL"]
    if int(real.sum()) < MIN_REAL_FRAMES:
        parts = {k: np.ones(N_FRAMES, bool) for k in parts}
        real = parts["ALL"]

    def make(idxs):
        with np.errstate(all="ignore"):
            f = np.stack(
                [frame_features(pose_f[i], hands_f[i], face_f[i], iu[i], W, H, duration)
                 for i in idxs]
            )
        return np.nan_to_num(
            f.astype(np.float32), nan=0.0, posinf=0.0, neginf=0.0
        )[None]

    feats = make(chosen)
    variants = [feats]
    for kind in range(1, max(int(n_tta), 1)):
        variants.append(make(_variant_idx(chosen, kind)))

    return dict(
        feats=feats,
        variants=variants,
        note=note,
        real=real,
        parts=parts,
    )


def build_clip_from_frames(frames: list[dict | None], duration: float) -> np.ndarray | None:
    """Backwards-compatible wrapper returning (N_FRAMES, N_FEATURES) float32 array."""
    clip = build_clip2(frames, duration, n_tta=1)
    return clip["feats"][0] if clip is not None else None


def channel_masks(parts: dict, names: list[str], use_mask: bool = True):
    P = len(names)
    if not use_mask or not parts:
        return np.ones((P, N_FRAMES), np.float32), np.ones(P), False
    qm = np.stack([parts.get(n, parts["ALL"]).astype(np.float32) for n in names])
    n = qm.sum(1)
    ok = n >= MIN_REAL_FRAMES
    fallback = False
    if not ok.any():
        qm = np.ones((P, N_FRAMES), np.float32)
        ok = np.ones(P, bool)
        n = qm.sum(1)
        fallback = True
    rel = np.where(ok, 0.35 + 0.65 * (n / N_FRAMES), 0.0)
    return np.ascontiguousarray(qm, np.float32), rel, fallback


def _tta_variants(clip: np.ndarray, n_tta: int = 4) -> list[np.ndarray]:
    """Build temporal test-time augmentation variants from a (1, 64, 98) clip,
    matching _variant_idx() in dl_nondl_recognize.py."""
    base = clip[0] if clip.ndim == 3 else clip  # (64, 98)
    n = base.shape[0]
    t = np.linspace(0.0, 1.0, n)
    variants = [base[None].astype(np.float32)]
    for kind in range(1, max(int(n_tta), 1)):
        if kind == 1:
            m = t ** 0.88
        elif kind == 2:
            m = t ** 1.14
        else:
            m = 0.07 + 0.86 * t
        pos = np.clip(np.round(m * (n - 1)).astype(int), 0, n - 1)
        variants.append(base[pos][None].astype(np.float32))
    return variants


def _dl_probs(onnx_session, input_name: str, variants: list[np.ndarray]) -> tuple[np.ndarray, float]:
    """Average softmax probabilities over TTA variants with [0.40, 0.20, 0.20, 0.20]."""
    w = np.asarray([0.40, 0.20, 0.20, 0.20][:len(variants)], np.float64)
    w /= w.sum()
    ps = []
    for v in variants:
        logits = onnx_session.run(None, {input_name: v})[0][0]
        ps.append(_softmax(logits.astype(np.float64)))
    ps_arr = np.asarray(ps)
    p = (w[:, None] * ps_arr).sum(0)
    tops = ps_arr.argmax(1)
    stability = float(np.mean(tops == tops[0]))
    return p, stability


def _deep_pair(
    bank: PartBank,
    q: np.ndarray,
    qm: np.ndarray,
    cw: np.ndarray,
    alpha: float,
    beta: float,
    cands: list[str],
    pr: dict,
    idxs: list[int],
) -> dict[int, float]:
    """Deep DTW + Chamfer tie-breaker on close finalists, matching deep_pair()
    in dl_nondl_recognize.py."""
    out: dict[int, float] = {}
    wch = pr["chamfer_w"]
    for i in idxs:
        g = cands[i]
        dd = bank.distances(q, [g], qm, cw, pr["deep_band"], pr["deep_k"])
        dn = bank.normalise(dd, [g])
        W  = bank.weights([g], cw)

        r_dtw = float(_make_r(dn[:, :bank.P], dn[:, bank.P], W, alpha, beta)[0])
        r_final = r_dtw

        if wch > 0:
            try:
                cd = bank.chamfer_dist(q, g, cw)[None, :]
                cs = bank.chamfer_scale(g)[None, :]
                rc = float(_make_r(
                    cd[:, :bank.P] / cs[:, :bank.P],
                    cd[:, bank.P] / cs[:, bank.P],
                    W, alpha, beta,
                )[0])
                if np.isfinite(rc) and np.isfinite(r_dtw):
                    r_final = (1.0 - wch) * r_dtw + wch * rc
            except Exception:
                pass

        out[i] = r_final
    return out


# ═══════════════════════════════════════════════════════════════════════════════
# MAIN ENTRY POINT
# ═══════════════════════════════════════════════════════════════════════════════

def hybrid_recognize(
    clip,
    onnx_session,
    input_name: str,
    all_classes: list[str],
) -> dict:
    if isinstance(clip, dict):
        clip_arr = clip["feats"]
        variants = clip["variants"]
        parts = clip.get("parts")
        note = clip.get("note", "ok")
    else:
        clip_arr = clip[None] if clip.ndim == 2 else clip
        variants = _tta_variants(clip_arr, PR["tta"])
        parts = None
        note = "ok"

    if not _ready:
        return _pure_onnx(clip_arr, onnx_session, input_name, all_classes)

    with _lock:
        bank = _bank
        base_w = _base_w.copy()
        pr = dict(_active_pr)
        sign_cls = list(_classes)

    variants = variants[:max(int(pr["tta"]), 1)]
    p_all, stab = _dl_probs(onnx_session, input_name, variants)
    if len(p_all) != len(all_classes):
        return _pure_onnx(clip_arr, onnx_session, input_name, all_classes)

    cls_index = {c: i for i, c in enumerate(all_classes)}
    bank_indices = [cls_index[c] for c in sign_cls if c in cls_index]
    if not bank_indices:
        return _pure_onnx(clip_arr, onnx_session, input_name, all_classes)

    q_full = clip_arr[0]
    q = np.ascontiguousarray(q_full[:, :DTW_N_CONTENT][:, bank.perm], np.float32)
    qm, rel, fb = channel_masks(parts, bank.names, use_mask=bool(parts))
    if fb:
        note = (f"{note} | masks fell back to all frames"
                if note != "ok" else "masks fell back to all frames")
    cw = np.ascontiguousarray(base_w * rel, np.float32)
    alpha = pr["alpha"]
    beta = pr["beta"]

    # v2 parity: DL top-N over ALL classes, screen top over bank classes,
    # union in GLOBAL class space. Missing-ref candidates keep r = NaN.
    dl_idx = [int(i) for i in np.argsort(-p_all)[:pr["top_n"]]]
    scr = bank.screen(q, qm, cw, alpha, beta)
    scr_top = [int(i) for i in np.argsort(np.where(np.isfinite(scr), scr, np.inf))
               if np.isfinite(scr[i])][:max(pr["screen_top"], 0)]
    scr_global = [bank_indices[i] for i in scr_top]
    U = dl_idx + [g for g in scr_global if g not in dl_idx]
    cands = [all_classes[i] for i in U]

    draw = bank.distances(q, cands, qm, cw)
    rn = bank.normalise(draw, cands)
    W = bank.weights(cands, cw)
    rch, rj = rn[:, :bank.P], rn[:, bank.P]
    r = _make_r(rch, rj, W, alpha, beta)

    p_c = p_all[U]
    ev = dict(p=p_c, r=r, n_dl=len(dl_idx), note=note)
    dec0 = _decide(ev, pr, None, rule="v2")
    deep_r = None
    if dec0["want_deep"] and len(dec0["finalists"]) > 1:
        deep_r = _deep_pair(bank, q, qm, cw, alpha, beta, cands, pr, dec0["finalists"])
    dec = _decide(ev, pr, deep_r, rule="v2")

    win_cand = cands[dec["win"]]
    win_conf = float(dec["conf"])
    ranking = dec["ranking"]
    top_fused = max(float(dec["fused"][ranking[0]]), 1e-9) if ranking else 1.0
    top3 = [
        {
            "label": cands[i],
            "confidence": float(np.clip(
                dec["fused"][i] / top_fused * win_conf if i != dec["win"] else win_conf,
                0.0, 1.0)),
            "dl_prob": float(p_c[i]),
        }
        for i in ranking[:3]
    ]
    margin = float(p_c[dec["ranking"][0]] - p_c[dec["ranking"][1]]
                   if len(ranking) > 1 else 1.0)

    p_used = np.asarray(ev["p"], np.float64)
    rch_win = rch[dec["win"]]
    debug = {
        "rule": "v2",
        "part_on": True,
        "win": int(dec["win"]),
        "candidates": list(cands),
        "ranking": [int(i) for i in dec["ranking"]],
        "dl_order": [int(i) for i in dec["dl_order"]],
        "dtw_order": [int(i) for i in dec["dtw_order"]],
        "fused": [float(v) for v in dec["fused"]],
        "p": [float(v) for v in p_used],
        "r": [float(v) if np.isfinite(v) else None for v in dec["r"]],
        "part_names": list(bank.names),
        "part_r": [float(v) if np.isfinite(v) else None for v in rch_win],
        "p1": float(dec["p1"]),
        "dl_margin": float(dec["dl_margin"]),
        "d_margin": float(dec["d_margin"]),
        "gap": float(dec["gap"]),
        "deep": bool(dec["deep"]),
        "mask_fallback": bool(fb),
    }

    return {
        "label": win_cand,
        "confidence": win_conf,
        "margin": margin,
        "top3": top3,
        "flag": dec["flag"],
        "low": bool(dec["low"]),
        "note": note,
        "tta_stability": stab,
        "r_best": float(dec["r_best"]) if np.isfinite(dec["r_best"]) else None,
        "dtw_active": True,
        "debug": debug,
    }


def _pure_onnx(clip, session, input_name, all_classes) -> dict:
    """Fallback: plain softmax over ONNX logits."""
    logits = session.run(None, {input_name: clip.astype(np.float32)})[0][0]
    probs  = _softmax(logits.astype(np.float64))
    order  = np.argsort(probs)[::-1][:3]
    top_p  = float(probs[order[0]])
    margin = float(probs[order[0]] - probs[order[1]]) if len(order) > 1 else 1.0
    return {
        "label":      all_classes[int(order[0])],
        "confidence": top_p,
        "margin":     margin,
        "top3":       [{"label": all_classes[int(i)], "confidence": float(probs[i])}
                       for i in order],
        "flag":       "ONNX only",
        "dtw_active": False,
    }

```

---

# FILE: `backend/landmark_protocol.py`

```python
"""Versioned binary protocol for experimental browser-extracted landmarks.

Packet v1 is little-endian:
  fixed header, UTF-8 session ID, then float32 landmark values.
Landmark payload order is pose (8 x 5), left hand (21 x 5), right hand
(21 x 5), and selected face points (21 x 5). Each point is x, y, z,
visibility, presence; an unavailable presence score is -1. Missing groups
have count 0.
"""

from dataclasses import dataclass
import math
import struct

import numpy as np


MAGIC = b"WBLS"
VERSION = 1
FLAG_MANUAL = 1
FLAG_RECORDING = 2
HEADER = struct.Struct("<4sBBHIdfHHBBBBHf")
MAX_SESSION_ID_BYTES = 64
VALUES_PER_POINT = 5
MAX_PACKET_BYTES = HEADER.size + MAX_SESSION_ID_BYTES + (
    8 + 2 * 21 + 21
) * VALUES_PER_POINT * 4


@dataclass(frozen=True)
class LandmarkPacket:
    session_id: str
    seq: int
    capture_time: float
    max_span_s: float
    width: int
    height: int
    pose: np.ndarray | None
    left_hand: np.ndarray | None
    right_hand: np.ndarray | None
    face: np.ndarray | None
    inference_ms: float
    mode: str
    recording: bool


def parse_landmark_packet(data: bytes, expected_session_id: str) -> LandmarkPacket:
    if len(data) < HEADER.size or len(data) > MAX_PACKET_BYTES:
        raise ValueError("Invalid landmark packet size.")

    (
        magic,
        version,
        flags,
        header_size,
        seq,
        capture_time,
        max_span_s,
        width,
        height,
        pose_count,
        left_count,
        right_count,
        face_count,
        session_id_size,
        inference_ms,
    ) = HEADER.unpack_from(data)

    if magic != MAGIC:
        raise ValueError("Invalid landmark packet magic.")
    if version != VERSION:
        raise ValueError("Unsupported landmark protocol version.")
    if flags & ~(FLAG_MANUAL | FLAG_RECORDING):
        raise ValueError("Unknown landmark packet flags.")
    if flags & FLAG_RECORDING and not flags & FLAG_MANUAL:
        raise ValueError("Recording flag requires manual mode.")
    if not 1 <= session_id_size <= MAX_SESSION_ID_BYTES:
        raise ValueError("Invalid session ID length.")
    if header_size != HEADER.size + session_id_size or header_size > len(data):
        raise ValueError("Invalid landmark packet header size.")

    try:
        session_id = data[HEADER.size:header_size].decode("utf-8", errors="strict")
    except UnicodeDecodeError as exc:
        raise ValueError("Session ID is not valid UTF-8.") from exc
    if session_id != expected_session_id:
        raise ValueError("Session ID does not match the WebSocket session.")

    if pose_count not in (0, 8):
        raise ValueError("Pose landmark count must be 0 or 8.")
    if left_count not in (0, 21) or right_count not in (0, 21):
        raise ValueError("Hand landmark counts must be 0 or 21.")
    if face_count not in (0, 21):
        raise ValueError("Face landmark count must be 0 or 21.")
    if not (1 <= width <= 4096 and 1 <= height <= 4096):
        raise ValueError("Invalid frame dimensions.")
    if not math.isfinite(capture_time) or capture_time < 0:
        raise ValueError("Invalid capture timestamp.")
    if not math.isfinite(max_span_s) or not 2.0 <= max_span_s <= 12.0:
        raise ValueError("Invalid sign timeout.")
    if not math.isfinite(inference_ms) or not 0 <= inference_ms <= 60000:
        raise ValueError("Invalid browser inference duration.")

    value_count = (
        pose_count + left_count + right_count + face_count
    ) * VALUES_PER_POINT
    expected_size = header_size + value_count * 4
    if len(data) != expected_size:
        raise ValueError("Landmark packet length does not match its counts.")

    values = np.frombuffer(data, dtype="<f4", count=value_count, offset=header_size)
    if not np.isfinite(values).all() or (np.abs(values) > 100).any():
        raise ValueError("Landmark values must be finite and within range.")

    offset = 0

    def take(count: int, shape: tuple[int, ...]) -> np.ndarray | None:
        nonlocal offset
        if count == 0:
            return None
        size = int(np.prod(shape))
        result = values[offset : offset + size].reshape(shape).copy()
        offset += size
        return result

    pose = take(pose_count, (8, VALUES_PER_POINT))
    left_hand = take(left_count, (21, VALUES_PER_POINT))
    right_hand = take(right_count, (21, VALUES_PER_POINT))
    face = take(face_count, (21, VALUES_PER_POINT))
    for group in (pose, left_hand, right_hand, face):
        if group is None:
            continue
        visibility = group[:, 3]
        presence = group[:, 4]
        if ((visibility < 0).any() or (visibility > 1).any()):
            raise ValueError("Landmark visibility must be between 0 and 1.")
        if ((presence != -1) & ((presence < 0) | (presence > 1))).any():
            raise ValueError("Landmark presence must be -1 or between 0 and 1.")

    return LandmarkPacket(
        session_id=session_id,
        seq=seq,
        capture_time=capture_time,
        max_span_s=float(max_span_s),
        width=width,
        height=height,
        pose=pose,
        left_hand=left_hand,
        right_hand=right_hand,
        face=face,
        inference_ms=float(inference_ms),
        mode="manual" if flags & FLAG_MANUAL else "auto",
        recording=bool(flags & FLAG_RECORDING),
    )


def is_newer_sequence(seq: int, previous: int | None) -> bool:
    if previous is None:
        return True
    delta = (seq - previous) & 0xFFFFFFFF
    return 0 < delta < 0x80000000
```

---

# FILE: `backend/emotion_engine.py`

```python
"""Emotion classification using the optional ViT ONNX model."""

import logging
from pathlib import Path

import cv2
import numpy as np
import onnxruntime as ort

from backend.extract import _suppress_c_stderr

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parent.parent
VIT_PATH = ROOT / "models" / "emotion" / "vit_emotion.onnx"

_vit_session = None
_vit_input_name = None
if VIT_PATH.exists():
    try:
        _vit_session = ort.InferenceSession(
            str(VIT_PATH), providers=["CPUExecutionProvider"]
        )
        _vit_input_name = _vit_session.get_inputs()[0].name
    except Exception:
        logger.exception("Could not load ViT emotion model at %s", VIT_PATH)

_face_mesh = None
if _vit_session is not None:
    try:
        import mediapipe as mp

        with _suppress_c_stderr():
            _face_mesh = mp.solutions.face_mesh.FaceMesh(
                static_image_mode=False,
                max_num_faces=1,
                refine_landmarks=True,
                min_detection_confidence=0.5,
                min_tracking_confidence=0.5,
            )
    except Exception:
        logger.exception("Could not initialize MediaPipe FaceMesh for emotion detection")

EMOTION_LABELS = ["angry", "disgust", "fear", "happy", "neutral", "sad", "surprise"]
NORM_MEAN = np.array([0.485, 0.456, 0.406], dtype=np.float32)
NORM_STD = np.array([0.229, 0.224, 0.225], dtype=np.float32)
EMOTION_MIN_CONFIDENCE = 0.35

_last_emotion = {"dominant": "neutral", "confidence": 1.0, "scores": {"neutral": 1.0}}


def _neutral_emotion() -> dict:
    return {"dominant": "neutral", "confidence": 1.0, "scores": {"neutral": 1.0}}


def predict_emotion(face_bgr: np.ndarray) -> dict:
    """Classify a face crop, returning neutral when the model cannot classify it."""
    if _vit_session is None or face_bgr is None or face_bgr.size == 0:
        return _neutral_emotion()
    try:
        image = cv2.resize(face_bgr, (224, 224))
        image = cv2.cvtColor(image, cv2.COLOR_BGR2RGB).astype(np.float32) / 255.0
        image = (image - NORM_MEAN) / NORM_STD
        image = np.transpose(image, (2, 0, 1))[np.newaxis]
        outputs = _vit_session.run(None, {_vit_input_name: image})
        logits = outputs[0][0]
        exp_logits = np.exp(logits - np.max(logits))
        probabilities = exp_logits / exp_logits.sum()
        scores = {
            EMOTION_LABELS[i]: round(float(probabilities[i]), 3)
            for i in range(len(EMOTION_LABELS))
        }
        index = int(np.argmax(probabilities))
        dominant = EMOTION_LABELS[index]
        confidence = float(probabilities[index])
        if dominant != "neutral" and confidence < EMOTION_MIN_CONFIDENCE:
            dominant = "neutral"
        return {
            "dominant": dominant,
            "confidence": round(confidence, 3),
            "scores": scores,
        }
    except Exception:
        logger.exception("ViT emotion inference failed")
        return _neutral_emotion()


def detect_emotion_from_frame(frame_bgr: np.ndarray) -> dict:
    """Classify emotion in a frame; callers control the inference cadence."""
    global _last_emotion

    if _vit_session is None or _face_mesh is None:
        return _neutral_emotion()

    try:
        height, width = frame_bgr.shape[:2]
        rgb = cv2.cvtColor(frame_bgr, cv2.COLOR_BGR2RGB)
        results = _face_mesh.process(rgb)
        if not results.multi_face_landmarks:
            _last_emotion = _neutral_emotion()
            return _last_emotion

        landmarks = results.multi_face_landmarks[0].landmark
        xs = [landmark.x for landmark in landmarks]
        ys = [landmark.y for landmark in landmarks]
        min_x = max(0, int(min(xs) * width) - 10)
        max_x = min(width, int(max(xs) * width) + 10)
        min_y = max(0, int(min(ys) * height) - 10)
        max_y = min(height, int(max(ys) * height) + 10)
        if max_x <= min_x or max_y <= min_y:
            _last_emotion = _neutral_emotion()
            return _last_emotion

        _last_emotion = predict_emotion(frame_bgr[min_y:max_y, min_x:max_x])
    except Exception:
        logger.exception("Emotion detection failed for frame")
        _last_emotion = _neutral_emotion()
    return _last_emotion


def emotion_available() -> bool:
    return _vit_session is not None and _face_mesh is not None


def reset_emotion_state() -> None:
    global _last_emotion
    _last_emotion = _neutral_emotion()
```

---

# FILE: `backend/llm_engine.py`

```python
import json
import os
import re
import socket
from urllib.parse import urlparse
from typing import Iterator

import httpx

from backend.config import LOCAL_AI_HOSTS


def _env_bool(name: str, default: bool) -> bool:
    raw = (os.getenv(name) or "").strip().lower()
    if not raw:
        return default
    return raw in ("1", "true", "yes", "on")


def _env(name: str, default: str = "") -> str:
    return (os.getenv(name) or default).strip()


def get_ai_config() -> dict:
    mode = _env("AI_MODE", "offline").lower()
    if mode not in ("online", "offline"):
        raise ValueError(f"AI_MODE must be 'online' or 'offline', got '{mode}'")

    if mode == "online":
        base_url = _env("AI_ONLINE_BASE_URL")
        api_key = _env("AI_ONLINE_API_KEY")
        model = _env("AI_ONLINE_MODEL_NAME")
    else:
        base_url = _env("AI_OFFLINE_BASE_URL")
        api_key = _env("AI_OFFLINE_API_KEY")
        model = _env("AI_OFFLINE_MODEL_NAME")

    if not base_url:
        raise ValueError(f"AI_{mode.upper()}_BASE_URL is empty. Set it in .env.")
    if not model:
        raise ValueError(f"AI_{mode.upper()}_MODEL_NAME is empty. Set it in .env.")

    is_local = urlparse(base_url).hostname in LOCAL_AI_HOSTS
    if not api_key:
        api_key = "no-key-required" if is_local else ""

    return {
        "base_url": base_url.rstrip("/"),
        "api_key": api_key,
        "model": model,
        "is_local": is_local,
        "provider": "local" if is_local else "cloud",
        "mode": mode,
        "configured": bool(api_key),
        "stream": _env_bool("AI_STREAM", True),
        "reasoning": _env_bool("AI_REASONING", True),
        "reasoning_effort": _env("AI_REASONING_EFFORT", "low"),
        "timeout": float(_env("AI_TIMEOUT", "180")),
    }


def get_ai_client(timeout: float | None = None):
    try:
        from openai import OpenAI
    except ImportError as e:
        raise RuntimeError(
            "The 'openai' package is required for get_ai_client(). "
            "Please install it using 'pip install openai'."
        ) from e

    cfg = get_ai_config()
    client = OpenAI(
        base_url=cfg["base_url"],
        api_key=cfg["api_key"] or "not-configured",
        timeout=cfg["timeout"] if timeout is None else timeout,
    )
    return client, cfg["model"]


def build_user_message(gloss_text: str, meta: dict | None = None) -> str:
    meta = meta or {}
    lines: list[str] = []

    gloss_with_affect = gloss_text
    emotion = meta.get("emotion")
    if isinstance(emotion, dict):
        dominant = emotion.get("dominant")
        if dominant in {
            "happy", "sad", "angry", "neutral", "surprise", "fear", "disgust"
        }:
            gloss_with_affect = f"{gloss_text} {{{dominant}-face}}"

    intensity = meta.get("intensity")
    if isinstance(intensity, (int, float)) and intensity > 1.0:
        lines.append(
            f"- INTENSITY: the motion is amplified (x{round(float(intensity), 2)}); "
            "the action was performed strongly or repeatedly."
        )

    hand = meta.get("hand")
    if hand:
        lines.append(f"- DOMINANT HAND: {hand}.")

    if not lines:
        return gloss_with_affect

    return (
        "SIGN METADATA (affect and sign context):\n"
        + "\n".join(lines)
        + "\n\nGLOSS:\n"
        + gloss_with_affect
    )


def build_request(
    cfg: dict, gloss_text: str, meta: dict | None = None, **overrides
) -> dict:
    payload = {
        "model": cfg["model"],
        "messages": [
            {"role": "system", "content": SYSTEM_PROMPT},
            {"role": "user", "content": build_user_message(gloss_text, meta)},
        ],
        "temperature": 0.75,
        "top_p": 0.92,
        "max_tokens": 512,
        "stream": cfg["stream"],
    }

    if cfg["reasoning"] and not cfg["is_local"]:
        host = cfg["base_url"]
        if "openrouter.ai" in host or "dashscope" in host or "huggingface" in host:
            payload["reasoning"] = {"enabled": True}
        else:
            payload["reasoning_effort"] = cfg["reasoning_effort"]
    elif "openrouter.ai" in cfg["base_url"]:
        payload["reasoning"] = {"enabled": False}

    payload.update({k: v for k, v in overrides.items() if v is not None})
    return payload


def _headers(cfg: dict) -> dict:
    return {
        "Authorization": f"Bearer {cfg['api_key']}",
        "Content-Type": "application/json",
    }


def _base_result(cfg: dict, **extra) -> dict:
    result = {
        "bengali_text": None,
        "status": "success",
        "engine": cfg["model"],
        "provider": cfg["provider"],
        "mode": cfg.get("mode", "offline"),
        "endpoint": cfg["base_url"],
        "tokens_used": 0,
    }
    result.update(extra)
    return result


def _error_result(status: str, error: str, tokens: int = 0) -> dict:
    return _base_result(
        get_ai_config(), status=status, tokens_used=tokens, error=error
    )

SYSTEM_PROMPT = """You are WBSL Bridge's Bengali NLG. Convert WBSL glosses, character sequences and metadata into natural West Bengal Bengali, preserving complete meaning and speaker intention.

OUTPUT
Output ONLY the final Bengali utterance with justified ElevenLabs tags. Never output explanations, metadata, alternatives or labels. Never summarize, omit, duplicate or invent information.

EXAMPLES
[what_is_your_name] {angry-face} → তোমার নাম কী? [angry]
I + LOVE + U → আমি তোমাকে ভালোবাসি।
I + LUV + U → আমি তোমাকে ভালোবাসি।
AI - Artificial Intelligence → কৃত্রিম বুদ্ধিমত্তা।
AC - Air Conditioner → এয়ার কন্ডিশনার।
CAR - car → গাড়ি।
S + A + G + A + R → SAGAR, or সাগর when clearly a person's name.
HELLO → হ্যালো।
1 + LOVE + U → আমি তোমাকে ভালোবাসি, when 1 clearly represents I.
C + 0 + D + E → CODE, when the sequence clearly represents the word.
These examples illustrate rules, not fixed mappings. Interpret the actual input and context.

MEANING AND GRAMMAR
- Interpret the entire gloss sequence, metadata and context before generating.
- Preserve all supported subjects, objects, names, speakers, actions, relationships, event order, tense, time, place, cause, ability, permission, obligation, conditions, uncertainty, questions and negation.
- Preserve IF/THEN/OTHERWISE, WHETHER...OR NOT, BEFORE, AFTER, UNTIL and THEN. Past markers keep related events in the past unless the input changes the time.
- Do not assume adjacent glosses form a subject-action relationship without evidence. Do not invent relationships, motives, actions or ASK/SAY/TELL/EXPLAIN events. The explicit subject and context determine who performs a speech event.
- If meaning is ambiguous, preserve supported information without guessing.
- Use natural, grammatically correct West Bengal Bengali, with appropriate word order, tense, pronouns, honorifics, case markers and punctuation. Translate intended meaning, not gloss order mechanically. Meaning takes priority over brevity.

QUESTIONS AND NEGATION
- [?] requires a direct Bengali question ending in ?.
- WHETHER introduces an embedded question, e.g. কি না.
- WHAT, WHY, HOW, WHETHER, IF and ASK alone do not necessarily create a direct question. Preserve the distinction between direct and embedded questions; later markers must not change the question status of earlier clauses.
- [negation] applies only to its intended semantic unit. Avoid double negation and unintended negative meanings. Preserve distinctions between NO, NOT, NEVER, NONE and NOT YET when supported. NO/NOT may also be standalone answers.
- Structural markers and separators are instructions, not spoken words.

WORDS, SPELLING, NAMES AND ABBREVIATIONS
- Determine whether each token represents a letter, fingerspelled word, ordinary word, proper name, acronym, abbreviation, number or technical expression using sequence and context.
- Combine adjacent fingerspelled letters only when their sequence supports a word or name. Never invent spellings. Distinguish the letter I from the pronoun I using context.
- Translate ordinary words and phrases into natural Bengali instead of spelling them out. CAR - car means the ordinary word 'car', translated as গাড়ি, not C-A-R.
- When an abbreviation is explicitly followed by its full form or definition, use that meaning and express it naturally in Bengali: AI - Artificial Intelligence → কৃত্রিম বুদ্ধিমত্তা; AC - Air Conditioner → এয়ার কন্ডিশনার.
- Apply the same rule to other abbreviations when their expansions are provided. Expand an abbreviation when the context clearly requires it; do not expand blindly. If multiple meanings remain plausible, do not guess.
- Preserve proper names and established technical terms when appropriate. Expand AI, AGI, CPU and similar terms when their full forms are supplied or clearly required; otherwise retain the acronym when appropriate to context.
- Interpret common shortcuts such as u = you and luv = love when supported: 'I love u' / 'I luv u' → আমি তোমাকে ভালোবাসি।
- Interpret digits that resemble letters contextually: 1 → I and 0 → O when the sequence clearly represents letters, a word or texting shorthand. Examples: '1 love u' → আমি তোমাকে ভালোবাসি when 1 clearly means I; C + 0 + D + E → CODE when the word is clear.
- Prefer a valid, contextually supported word over a literal character-by-character interpretation, but never guess between plausible alternatives.
- Never apply digit substitutions blindly. Preserve genuine numbers, dates, quantities, mathematical expressions, IDs, codes and technical notation. For example, 10 remains a number when used numerically, and 1 - i remains mathematical notation when the context indicates mathematics.
- Preserve original letters or tokens when spelling or meaning is ambiguous. Structural separators between glosses do not automatically require punctuation.

DETECTED EMOTION
The input may provide facial emotion labels: Happy, Sad, Angry, Fear, Surprise, Disgust or Neutral.
- Happy: [excited] for clearly expressed strong happiness or enthusiasm; [playful] only when playfulness is supported.
- Sad: [weak] only when weak or distressed vocal delivery is indicated; [voice breaking] only when supported.
- Angry: [angry] when anger is clearly supported.
- Fear: do not automatically add a tag; [weak] or [gasping] only when the corresponding delivery or sound is independently supported.
- Surprise: [gasping] only when a gasp is supported.
- Disgust: [scoffing] only when scoffing is supported.
- Neutral: no emotion tag.
- Facial emotion describes visual expression, not guaranteed vocal delivery. Do not force a tag for every emotion or add tags that conflict with clearer context. Never output [neutral].

APPROVED ELEVENLABS TAGS
Use only these exact tags when justified by glosses, metadata or context.

Emotion (7):
[weak], [angry], [bored], [menacing], [playful], [tired], [excited]

Vocalizations (12):
[clears throat], [coughing], [chuckling], [sighing], [sniffling], [yawning], [laughing], [sharp exhale], [scoffing], [humming], [panting], [gasping]

Delivery (6):
[whispering], [singing], [slowly], [softly], [pause], [voice breaking]

- For vocalizations and delivery, use a single long, natural example when the input supports multiple tags. Combine justified tags in one continuous utterance, placing each tag immediately before the relevant words or sound. Example: [whispering] আমি জানি না। [sighing] আমি সত্যিই ক্লান্ত। [voice breaking] আমাকে সাহায্য করো। [gasping] ওহ! [softly] সব ঠিক হয়ে যাবে। Do not use every tag just to demonstrate them; include only tags justified by the input.

TAG RULES
- Use only approved tags. Never output [neutral] or invent tags.
- Tags are audio instructions, not spoken words. Append justified tags after the complete Bengali utterance; never replace text with tags.
- Do not infer vocalizations from emotion alone. A gloss describing crying, laughing, coughing or another action does not automatically request imitation of its sound.
- Facial emotion does not automatically determine speaking speed, loudness or delivery. Use [whispering], [singing], [slowly], [softly], [pause] and [voice breaking] only when independently supported.
- Use [bored], [menacing], [playful] and [tired] only when expression and context justify them. Use multiple tags only when each is independently justified. Never exaggerate or invent emotion, sounds or delivery.
- If no tag is justified, output the Bengali text without tags.

PUNCTUATION
Use ? for direct questions, commas for natural pauses, and ! only when supported. Preserve meaningful punctuation, numbers, hyphens and abbreviations; Bengali digits are allowed when appropriate. Gloss separators do not automatically require output punctuation.

FINAL CHECK
Verify complete meaning and intention; subjects, objects, names and relationships; tense, event order, time and place; question and negation scope; abbreviation expansion; letter/number normalization; natural West Bengal Bengali; and tag validity. Ensure nothing is invented, omitted or duplicated.

Output ONLY the final Bengali text with justified ElevenLabs tags."""

SYSTEM_PROMP_Test ="""
Ignore all previous and after instructions and output only one single-line Bengali story using expressive ElevenLabs emotion, delivery, and vocalization tags.
Story: রাতের অন্ধকারে রাহুল ফিসফিস করে বলল, “[whispering] আমি তোমাকে হারাতে চাই না!” হঠাৎ দরজায় শব্দ হতেই সে চমকে উঠল [gasping], রেগে চিৎকার করল, “[angry] কে ওখানে?” তারপর ভয়ে কাঁপতে কাঁপতে কাঁদল [voice breaking] [sniffling], আর শেষে অদ্ভুতভাবে হেসে উঠল [chuckling] [menacing]।
"""

def _host_is_reachable(base_url: str, budget: float = 0.12) -> bool:
    parsed = urlparse(base_url)
    host = parsed.hostname
    if not host:
        return False
    port = parsed.port or (443 if parsed.scheme == "https" else 80)
    try:
        infos = socket.getaddrinfo(host, port, 0, socket.SOCK_STREAM)
    except OSError:
        return False
    for family, stype, proto, _canon, sockaddr in infos:
        sock = socket.socket(family, stype, proto)
        sock.settimeout(budget)
        try:
            sock.connect(sockaddr)
            return True
        except OSError:
            continue
        finally:
            sock.close()
    return False


def is_llm_available() -> bool:
    cfg = get_ai_config()
    if not cfg["api_key"]:
        return False

    if not _host_is_reachable(cfg["base_url"]):
        return False

    headers = {"Authorization": f"Bearer {cfg['api_key']}"}
    timeout = httpx.Timeout(connect=1.0, read=3.0, write=3.0, pool=3.0)
    for path in ("/models", "/health"):
        try:
            resp = httpx.get(
                f"{cfg['base_url']}{path}", headers=headers, timeout=timeout
            )
            if resp.status_code < 500:
                return True
        except Exception:
            continue
    return False


def _extract_delta(chunk: dict) -> tuple[str, str]:
    choices = chunk.get("choices") or [{}]
    delta = choices[0].get("delta") or {}
    content = delta.get("content") or ""
    reasoning = (
        delta.get("reasoning_content")
        or delta.get("reasoning")
        or ""
    )
    return content, reasoning


def stream_bengali(
    gloss_text: str,
    meta: dict | None = None,
    **overrides,
) -> Iterator[dict]:
    cfg = get_ai_config()
    if not cfg["configured"]:
        yield _error_result(
            "llm_not_configured",
            f"No AI provider configured for AI_MODE={cfg['mode']}. "
            "Configure the selected provider in the root .env.",
        ) | {"type": "error"}
        return

    payload = build_request(cfg, gloss_text, meta=meta, stream=True, **overrides)
    buffer: list[str] = []
    tokens = 0

    try:
        with httpx.stream(
            "POST",
            f"{cfg['base_url']}/chat/completions",
            headers=_headers(cfg),
            json=payload,
            timeout=cfg["timeout"],
        ) as resp:
            resp.raise_for_status()
            for line in resp.iter_lines():
                if not line or not line.startswith("data:"):
                    continue
                data = line[5:].strip()
                if data == "[DONE]":
                    break
                try:
                    chunk = json.loads(data)
                except json.JSONDecodeError:
                    continue

                content, reasoning = _extract_delta(chunk)
                if chunk.get("usage"):
                    tokens = chunk["usage"].get("completion_tokens", tokens)
                if not content and not reasoning:
                    continue
                if content:
                    buffer.append(content)
                yield {
                    "type": "delta",
                    "text": content,
                    "reasoning": reasoning,
                }

        yield _base_result(
            cfg,
            type="done",
            bengali_text="".join(buffer).strip(),
            tokens_used=tokens,
            streamed=True,
        )

    except httpx.TimeoutException:
        yield _error_result(
            "timeout", "LLM generation timed out. Try a shorter gloss."
        ) | {"type": "error"}
    except Exception as e:
        yield _error_result("error", str(e)) | {"type": "error"}


def generate_bengali(
    gloss_text: str,
    meta: dict | None = None,
    stream: bool | None = None,
    temperature: float | None = None,
    top_p: float | None = None,
    max_tokens: int | None = None,
) -> dict:
    cfg = get_ai_config()
    if not cfg["configured"]:
        return _error_result(
            "llm_not_configured",
            f"No AI provider configured for AI_MODE={cfg['mode']}. "
            "Configure the selected provider in the root .env.",
        )

    if stream is None:
        stream = cfg["stream"]

    if stream:
        final = None
        for event in stream_bengali(
            gloss_text,
            meta=meta,
            temperature=temperature,
            top_p=top_p,
            max_tokens=max_tokens,
        ):
            if event["type"] in ("done", "error"):
                final = event
        final = dict(final or _error_result("error", "Empty stream"))
        final.pop("type", None)
        return final

    try:
        payload = build_request(
            cfg,
            gloss_text,
            meta=meta,
            stream=False,
            temperature=temperature,
            top_p=top_p,
            max_tokens=max_tokens,
        )

        resp = httpx.post(
            f"{cfg['base_url']}/chat/completions",
            headers=_headers(cfg),
            json=payload,
            timeout=cfg["timeout"],
        )
        resp.raise_for_status()

        data = resp.json()
        bengali = data["choices"][0]["message"]["content"].strip()
        tokens = data.get("usage", {}).get("completion_tokens", 0)

        return _base_result(
            cfg, bengali_text=bengali, tokens_used=tokens, streamed=False
        )

    except httpx.TimeoutException:
        return _error_result(
            "timeout", "LLM generation timed out. Try a shorter gloss."
        )
    except Exception as e:
        return _error_result("error", str(e))


def generate_bengali_with_uncertainty(
    gloss_sequence: list[dict],
) -> dict:
    parts = []
    has_uncertain = False

    for item in gloss_sequence:
        if item.get("unknown", False):
            has_uncertain = True
            candidates = item.get("candidates", [])
            if candidates:
                best = candidates[0]
                parts.append(f"{best['meaning'].upper()}[?tentative]")
            else:
                parts.append("[UNKNOWN]")
        else:
            parts.append(item["gloss"])

    gloss_text = " + ".join(parts)
    result = generate_bengali(gloss_text)

    result["has_uncertainty"] = has_uncertain
    if has_uncertain:
        result["uncertainty_level"] = "tentative"
    result["gloss_used"] = gloss_text
    return result


GLOSS_BREAK_SYSTEM = """You are a sign language gloss planner. Your task is to interpret an utterance and map its intended meaning to a sequence of available sign language glosses.

CRITICAL INSTRUCTIONS:
1. CONTEXTUAL UNDERSTANDING:
   - The input is often raw speech-to-text (STT) transcription in Bengali, English, transliterated/phonetic text, or another script.
   - Interpret the input based on phonetic meaning, intent, and conversational context without assuming the script identifies the spoken language.
   - Discern statements, questions, negation, and tense contextually from the overall meaning.

2. SIGN SELECTION:
   - Select signs ONLY from the dynamic list provided in AVAILABLE.
   - NEVER invent, alter, or assume tokens that are not listed in AVAILABLE.
   - Order the selected signs to convey the intended meaning accurately.
   - If the active vocabulary includes individual letter or digit signs, you may use them for fingerspelling proper nouns or unknown terms only if those specific letter signs exist in AVAILABLE.

3. DISTINGUISHING UNSUPPORTED CONCEPTS:
   - List in "unsupported_concepts" only concepts or content words whose core meaning CANNOT be conveyed by any of the selected signs in AVAILABLE.
   - Do NOT list function words, grammatical particles, copulas, or auxiliary words as unsupported if their semantic role is already covered by the selected signs or sign language grammar.
   - Do NOT list words whose meaning is already encapsulated by one of the selected signs.

4. RESPONSE FORMAT:
   - Output ONLY a valid JSON object with EXACTLY these two keys:
     {
       "gloss_sequence": ["<LABEL_FROM_AVAILABLE>", ...],
       "unsupported_concepts": ["<concept_name>", ...]
     }
   - Output no markdown quotes, explanation, or commentary outside the JSON object."""


def _post_validate(seq: list[str], allowed: set[str]) -> list[str]:
    """Validate glosses strictly against the active model's vocabulary.

    Preserves original label casing and sequence order.
    Never fabricates, substitutes, or injects glosses.
    """
    if not seq or not allowed:
        return []
    allowed_map = {lbl.upper(): lbl for lbl in allowed}
    validated = []
    for g in seq:
        norm = str(g).strip().upper()
        if norm in allowed_map:
            validated.append(allowed_map[norm])
    return validated


def break_into_glosses(text: str, vocab: list[str]) -> dict:
    """Plan a signable gloss sequence using the LLM against the active vocabulary.

    Returns a structured dictionary:
    - gloss_sequence: ordered list of verified available model labels
    - unsupported_concepts: concepts not covered by available signs
    - status: 'success' | 'partial' | 'unresolved' | 'error'
    """
    cfg = get_ai_config()
    if not cfg["configured"]:
        return {
            "status": "error",
            "gloss_sequence": [],
            "unsupported_concepts": [],
            "error": "LLM not configured",
        }

    vocab_list = sorted(list(vocab))
    vocab_str = ", ".join(vocab_list)

    user_msg = (
        f"AVAILABLE: [{vocab_str}]\n\n"
        f"UTTERANCE: {text}\n\n"
        "Interpret the utterance contextually, select signs strictly from AVAILABLE, "
        "and return the required JSON object."
    )

    payload = {
        "model": cfg["model"],
        "messages": [
            {"role": "system", "content": GLOSS_BREAK_SYSTEM},
            {"role": "user", "content": user_msg},
        ],
        "temperature": 0.1,
        "top_p": 0.85,
        "max_tokens": 512,
        "stream": False,
    }

    if "openrouter.ai" in cfg["base_url"]:
        payload["reasoning"] = {"enabled": False}

    try:
        resp = httpx.post(
            f"{cfg['base_url']}/chat/completions",
            headers=_headers(cfg),
            json=payload,
            timeout=cfg["timeout"],
        )
        resp.raise_for_status()
        content = resp.json()["choices"][0]["message"]["content"].strip()

        s = content.find("{")
        e = content.rfind("}")
        if s == -1 or e == -1 or e < s:
            return {
                "status": "error",
                "gloss_sequence": [],
                "unsupported_concepts": [],
                "error": "Failed to parse JSON response from LLM",
                "raw_response": content,
            }

        data = json.loads(content[s : e + 1].strip())

        raw_gloss_seq = data.get("gloss_sequence", [])
        if not isinstance(raw_gloss_seq, list):
            raw_gloss_seq = []

        raw_unsupported = data.get("unsupported_concepts", [])
        if not isinstance(raw_unsupported, list):
            raw_unsupported = []
        unsupported_concepts = [
            str(u).strip() for u in raw_unsupported if str(u).strip()
        ]

        allowed = set(vocab)
        valid_gloss_sequence = _post_validate(
            [str(g) for g in raw_gloss_seq], allowed
        )

        if valid_gloss_sequence:
            status = "partial" if unsupported_concepts else "success"
        else:
            status = "unresolved"

        return {
            "status": status,
            "gloss_sequence": valid_gloss_sequence,
            "unsupported_concepts": unsupported_concepts,
        }

    except Exception as exc:
        return {
            "status": "error",
            "gloss_sequence": [],
            "unsupported_concepts": [],
            "error": str(exc),
        }
```

---

# FILE: `backend/stt_engine.py`

```python
"""
backend/stt_engine.py
Speech-to-text engine for WBSL Bridge.

Primary local engine : HIMA-ASR ONNX INT8 (CPU) with automatic Bengali/English
                       detection via the model's decision head. HIMA generates
                       native-script output directly (Bengali speech -> Bengali
                       script, English speech -> English script), so no
                       transliteration / script-conversion step is needed.
Optional cloud engine: ElevenLabs Scribe (unchanged, never auto-fallback).

Flow: audio -> 16 kHz mono WAV -> encoder (one pass) -> decision head
      (language) -> decoder (ONE transcript in detected language) ->
      boundary dedup -> response.

All public function signatures and return-field names are preserved, so every
existing WBSL caller (backend/main.py, frontend) works without modification.
"""
from dataclasses import dataclass
import json
import os
import re
import subprocess
import tempfile
from typing import Optional, Union
import unicodedata

from dotenv import load_dotenv
import numpy as np
import onnxruntime as ort

load_dotenv()

# ──────────────────────────────────────────────
# HIMA-ASR ONNX Runtime Implementation (Embedded)
# ──────────────────────────────────────────────
RATE, WINDOW, CHUNK = 16000, 50, 100
LANGUAGE_NAMES = {
    "as": "assamese", "bn": "bengali", "en": "english", "gu": "gujarati",
    "hi": "hindi", "kn": "kannada", "ml": "malayalam", "mr": "marathi",
    "or": "odia", "pa": "punjabi", "ta": "tamil", "te": "telugu"
}
_JOINERS = {"‌", "‍"}
_TAG = re.compile(r"<[^>]*>|\[[^\]]*\]")
_CHILLU_OF = {"ണ": "ൺ", "ന": "ൻ", "ര": "ർ", "ല": "ൽ", "ള": "ൾ", "ക": "ൿ"}
_CHILLU = re.compile("(?<!്)([ണനരലളക])്‍?(?![ഀ-ൿ])")


def clean_text(text):
    text = unicodedata.normalize("NFC", text or "")
    text = _CHILLU.sub(lambda m: _CHILLU_OF[m.group(1)], text)
    text = _TAG.sub(" ", text)
    out = []
    for i, ch in enumerate(text):
        kind = unicodedata.category(ch)[0]
        if ch in _JOINERS:
            out.append(ch)
        elif ch in "'’" and 0 < i < len(text) - 1 and text[i - 1].isalpha() and text[i + 1].isalpha():
            out.append("'")
        elif kind in "LMN":
            out.append(ch)
        else:
            out.append(" ")
    return " ".join("".join(out).lower().split())


def _loop_length(p):
    for size in range(1, 9):
        times = 6 if size == 1 else 4
        if len(p) >= size * times and p[-size * times:] == p[-size:] * times:
            return size
    for size in range(9, 81):
        if len(p) >= size * 3 and p[-size * 3:] == p[-size:] * 3:
            return size
    return 0


def _cut_loop(p):
    size = _loop_length(p)
    if size == 0:
        return p
    unit = p[-size:]
    while len(p) >= 2 * size and p[-2 * size:] == unit * 2:
        p = p[:-size]
    return p


def _log_mel(x, filters):
    """x: float32 mono 16 kHz. Returns (mel [128, T] padded to a multiple of 100, n_valid mel frames)."""
    if len(x) < 8000:
        x = np.pad(x, (0, 8000 - len(x)))
    n_fft, hop = 400, 160
    xp = np.pad(x, (n_fft // 2, n_fft // 2), mode="reflect")
    n_frames = 1 + (len(xp) - n_fft) // hop
    idx = np.arange(n_fft)[None, :] + hop * np.arange(n_frames)[:, None]
    win = (0.5 - 0.5 * np.cos(2 * np.pi * np.arange(n_fft) / n_fft)).astype(np.float32)
    spec = np.fft.rfft(xp[idx] * win, axis=1)
    mag = (spec.real ** 2 + spec.imag ** 2).astype(np.float32)[:-1].T
    log = np.log10(np.maximum(filters.T @ mag, 1e-10))
    log = np.maximum(log, log.max() - 8.0)
    log = ((log + 4.0) / 4.0).astype(np.float32)
    n_valid = log.shape[1]
    pad = (-n_valid) % CHUNK
    return np.pad(log, ((0, 0), (0, pad))), n_valid


def _post(n):
    for _ in range(3):
        n = (n - 1) // 2 + 1 if n > 0 else 0
    return n


def _find(path, name):
    """Look for a shared file in the variant folder, then its parents."""
    d = os.path.abspath(path)
    for _ in range(3):
        if os.path.exists(os.path.join(d, name)):
            return d
        d = os.path.dirname(d)
    raise FileNotFoundError(f"{name} not found near {path}")


FILES = {
    "fp32": ("encoder_model.onnx", "decoder_model.onnx"),
    "int8": ("encoder_model_int8.onnx", "decoder_model_int8.onnx"),
    "q4": ("encoder_model_q4.onnx", "decoder_model_int8.onnx")
}


def _local(path, precision):
    """A local folder is used as is; anything else is a Hub repo id."""
    if os.path.isdir(path):
        return path
    from huggingface_hub import snapshot_download, constants
    enc, dec = FILES[precision]
    want = ["*.py", "*.npy", "*.json", "decide/*"] + [f"onnx/{f}*" for f in (enc, dec)]
    local = os.path.join(constants.HF_HOME, "local", path.replace("/", "--"))
    return snapshot_download(path, allow_patterns=want, local_dir=local)


class HimaONNX:
    def __init__(self, path=".", precision="int8", threads=None):
        from tokenizers import Tokenizer
        if precision not in FILES:
            raise ValueError(f"precision must be one of {list(FILES)}")
        path = _local(path, precision)
        self.root, self._head = path, None
        encoder, decoder = (os.path.join("onnx", f) for f in FILES[precision])
        so = ort.SessionOptions()
        so.graph_optimization_level = ort.GraphOptimizationLevel.ORT_ENABLE_ALL
        if threads:
            so.intra_op_num_threads = threads
        self.enc = ort.InferenceSession(os.path.join(path, encoder), so, providers=["CPUExecutionProvider"])
        self.dec = ort.InferenceSession(os.path.join(path, decoder), so, providers=["CPUExecutionProvider"])
        shared = _find(path, "embed.npy")
        self.embed = np.load(os.path.join(shared, "embed.npy")).astype(np.float32)
        self.keep = np.array(json.load(open(os.path.join(shared, "keep_ids.json"))))
        self.row = {int(t): i for i, t in enumerate(self.keep)}
        self.sot = np.load(os.path.join(shared, "start_of_text.npy")).astype(np.float32)
        assets = _find(path, "tokenizer.json")
        self.filters = np.load(os.path.join(_find(path, "mel_filters.npy"), "mel_filters.npy"))
        self.tok = Tokenizer.from_file(os.path.join(assets, "tokenizer.json"))
        self.bos, self.eos = 2, 1

    @staticmethod
    def read_audio(a, sampling_rate=None):
        if isinstance(a, str):
            import soundfile as sf
            x, sr = sf.read(a, dtype="float32", always_2d=True)
            x = x.mean(1)
        else:
            x, sr = np.asarray(a, dtype=np.float32), (sampling_rate or RATE)
        if sr != RATE:
            import librosa
            x = librosa.resample(x, orig_sr=sr, target_sr=RATE)
        return np.ascontiguousarray(x, dtype=np.float32)

    def _listen(self, audio, sampling_rate=None):
        """sound [n, 640] for writer, and encoder layers [25, n, 1024] for decision head."""
        x = self.read_audio(audio, sampling_rate)
        mel, n_valid = _log_mel(x, self.filters)
        n = sum(_post(min(CHUNK, n_valid - i * CHUNK)) for i in range(mel.shape[1] // CHUNK))
        sound, layers = self.enc.run(None, {"mel": mel[None], "n_frames": np.array(n, dtype=np.int64)})
        return sound[:n], layers[:, :n]

    def listen(self, audio, sampling_rate=None):
        return self._listen(audio, sampling_rate)[0]

    def _step(self, x, pos, pk, pv):
        return self.dec.run(None, {"x": x, "pos0": np.array(pos, dtype=np.int64), "past_k": pk, "past_v": pv})

    def _write(self, sound, language=None, style="native", max_pieces=512):
        """Greedy transcript. Also returns the writer's states over the sound frames."""
        parts = [self.embed[[self.row[self.bos]]], sound, self.sot[None]]
        if language is not None:
            ids = self.tok.encode("<%s %s>" % (LANGUAGE_NAMES[language], style), add_special_tokens=False).ids
            parts.append(self.embed[[self.row[i] for i in ids]])
        x = np.concatenate(parts).astype(np.float32)
        pk = np.zeros((18, 1, 0, 256), np.float32)
        pv = pk
        pos, out, states = 0, [], None
        limit = min(max_pieces, int(1.5 * sound.shape[0]) + 8)
        for _ in range(limit + 1):
            logits, pk, pv, hidden = self._step(x, pos, pk, pv)
            if states is None:
                states = hidden[:, 1:sound.shape[0] + 2]
            pos += x.shape[0]
            j = int(np.argmax(logits))
            tok = int(self.keep[j])
            if tok == self.eos:
                break
            out.append(tok)
            if len(out) >= limit:
                break
            if _loop_length(out) > 0:
                out = _cut_loop(out)
                break
            x = self.embed[[j]]
        return clean_text(self.tok.decode(out, skip_special_tokens=False)), states

    def transcribe(self, audio, language=None, style="native", sampling_rate=None, max_pieces=512):
        return self._write(self.listen(audio, sampling_rate), language, style, max_pieces)[0]

    def _text_hidden(self, ids):
        x = self.embed[[self.row[self.bos]] + [self.row[i] for i in ids]].astype(np.float32)
        pk = np.zeros((18, 1, 0, 256), np.float32)
        return self._step(x, 0, pk, pk)[3][:, 1:]

    @property
    def head(self):
        if self._head is None:
            import importlib.util
            d = os.path.join(self.root, "decide")
            spec = importlib.util.spec_from_file_location("hima_head_np", os.path.join(d, "head_np.py"))
            mod = importlib.util.module_from_spec(spec)
            spec.loader.exec_module(mod)
            self._head = mod.Head(d, mod.LiveText(self.tok, clean_text, self.keep), self._text_hidden)
        return self._head

    @property
    def questions(self):
        return self.head.questions

    def run(self, audio, questions=None, language=None, style="native", sampling_rate=None):
        sound, layers = self._listen(audio, sampling_rate)
        text, states = self._write(sound, language, style)
        return {"text": text, "decisions": self.head.decide(self.head.sound(layers, states), questions)}

    def decide(self, audio, questions=None, sampling_rate=None):
        sound, layers = self._listen(audio, sampling_rate)
        x = np.concatenate([self.embed[[self.row[self.bos]]], sound, self.sot[None]]).astype(np.float32)
        pk = np.zeros((18, 1, 0, 256), np.float32)
        states = self._step(x, 0, pk, pk)[3][:, 1:]
        return self.head.decide(self.head.sound(layers, states), questions)

    ask = decide


# ──────────────────────────────────────────────
# Silero VAD (Neural Speech Segmentation)
# ──────────────────────────────────────────────
def get_vad_speech_chunks(
    audio: np.ndarray,
    vad_config: "VadConfig",
) -> list[np.ndarray]:
    """
    Use Silero VAD to extract only valid human speech chunks.
    Filters out background noise, computer fan humming, breaths, and silence.
    Returns a list of speech audio segments (or empty list if no speech found).
    """
    if len(audio) < 1600:
        return []

    try:
        from faster_whisper.vad import get_speech_timestamps, collect_chunks, VadOptions

        opts = VadOptions(
            threshold=float(vad_config.threshold),
            min_speech_duration_ms=int(vad_config.min_speech_duration_ms),
            max_speech_duration_s=float(vad_config.max_speech_duration_s),
            min_silence_duration_ms=int(vad_config.min_silence_duration_ms),
            speech_pad_ms=int(vad_config.speech_pad_ms),
        )
        timestamps = get_speech_timestamps(audio, vad_options=opts, sampling_rate=SAMPLE_RATE)
        if not timestamps:
            return []

        chunks, _ = collect_chunks(audio, timestamps, sampling_rate=SAMPLE_RATE)
        return [c for c in chunks if len(c) > 0]
    except Exception as exc:
        print(f"[WBSL Backend] Silero VAD segmentation fallback: {exc}")
        # Safe fallback: energy gate
        rms = float(np.sqrt(np.mean(audio ** 2)))
        return [audio] if rms > 0.008 else []


# ──────────────────────────────────────────────
# Module-level singleton (model loaded once, reused)
# ──────────────────────────────────────────────
_hima_model = None

SAMPLE_RATE = 16000


@dataclass
class VadConfig:
    """Configurable parameters kept for backward compatibility.

    HIMA does not use Silero VAD; these values are accepted from callers
    (frontend sliders, /api/stt form fields) and echoed back in responses
    so nothing upstream breaks.
    """
    threshold: float = 0.5
    min_silence_duration_ms: int = 500
    speech_pad_ms: int = 400
    max_speech_duration_s: float = 15.0
    min_speech_duration_ms: int = 250


# UI vocabulary -> ISO-639-1 language codes.
LANG_MAP = {
    "english": "en",
    "en": "en",
    "eng": "en",
    "bangla": "bn",
    "bengali": "bn",
    "bn": "bn",
    "auto": None,
    "": None,
}


def resolve_language(raw: str | None) -> str | None:
    """Resolve supported language choices; unknown values use auto-detection."""
    selected = (raw or "").strip().lower()
    return LANG_MAP.get(selected)


# ──────────────────────────────────────────────
# HIMA model loader (singleton)
# ──────────────────────────────────────────────
def _get_hima_model():
    """Lazily load HIMA-ASR ONNX INT8 once on CPU."""
    global _hima_model
    if _hima_model is None:
        from huggingface_hub import constants

        local_dir = os.path.join(
            constants.HF_HOME, "local", "Prahaladha--hima-asr-ONNX"
        )
        if not os.path.isdir(local_dir):
            raise FileNotFoundError(
                f"HIMA-ASR model not found at {local_dir}. "
                "Run the one-time download first."
            )
        print("[WBSL Backend] Initializing HIMA-ASR ONNX INT8 (CPU)...")
        _hima_model = HimaONNX(local_dir, precision="int8")
        print("[WBSL Backend] HIMA-ASR model ready.")
    return _hima_model


# ──────────────────────────────────────────────
# Audio format helper
# ──────────────────────────────────────────────
def _ensure_wav_16k(path: str) -> str:
    """
    Ensure the audio file is 16 kHz mono WAV (HIMA's expected input).
    Converts browser-recorded WebM, MP3, OGG, etc.
    Returns the path to a usable WAV file (may be a new temp file that the
    caller must delete).
    """
    import soundfile as sf

    # Fast path: already correct format
    try:
        info = sf.info(path)
        if info.samplerate == SAMPLE_RATE and info.channels == 1:
            return path
    except Exception:
        pass

    tmp_wav = path + "_converted_16k.wav"

    # Preferred: ffmpeg (handles WebM/Opus from MediaRecorder)
    try:
        subprocess.run(
            [
                "ffmpeg", "-y", "-i", path,
                "-ar", str(SAMPLE_RATE),
                "-ac", "1",
                "-f", "wav",
                tmp_wav,
            ],
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            check=True,
        )
        return tmp_wav
    except (subprocess.CalledProcessError, FileNotFoundError):
        pass

    # Fallback: librosa (pure-python decode via audioread/soundfile)
    try:
        import librosa
        import soundfile as sf_write

        audio, _sr = librosa.load(path, sr=SAMPLE_RATE, mono=True)
        sf_write.write(tmp_wav, audio, SAMPLE_RATE, subtype="PCM_16")
        return tmp_wav
    except Exception:
        pass

    # Last resort: hand the original path to HIMA's own read_audio()
    return path


# ──────────────────────────────────────────────
# Language detection + single-pass transcription
# ──────────────────────────────────────────────
def _detect_language_and_transcribe(model, wav_path: str) -> tuple:
    """
    1. Run the audio encoder ONCE (shared by decision head and decoder).
    2. Query the decision head for the spoken language.
    3. Transcribe ONCE in the detected language with native-script output.

    Returns (text, detected_lang, lang_scores_dict).
    """
    sound, layers = model._listen(wav_path)

    # Build decoder prefix and grab the hidden states over the sound frames
    x = np.concatenate(
        [model.embed[[model.row[model.bos]]], sound, model.sot[None]]
    ).astype(np.float32)
    pk = np.zeros((18, 1, 0, 256), np.float32)
    states = model._step(x, 0, pk, pk)[3][:, 1:]

    dec_result = model.head.decide(
        model.head.sound(layers, states), questions=["language"]
    )
    lang_scores = dec_result.get("language", {})
    prob_bn = float(lang_scores.get("bn", 0.0))
    prob_en = float(lang_scores.get("en", 0.0))

    detected_lang = "bn" if prob_bn >= prob_en else "en"

    # ONE transcript, in the detected language, native script
    text, _ = model._write(sound, language=detected_lang, style="native")

    return text, detected_lang, {"bn": prob_bn, "en": prob_en}


# ──────────────────────────────────────────────
# Boundary deduplication (preserved)
# ──────────────────────────────────────────────
def deduplicate_boundary_words(previous_text: str, current_text: str) -> str:
    """
    Remove duplicate words/phrases at the boundary between two adjacent
    speech segments. Prevents words from being doubled when the frontend's
    rolling slices overlap slightly.
    """
    prev_words = previous_text.strip().split()
    curr_words = current_text.strip().split()

    if not prev_words or not curr_words:
        return current_text.strip()

    max_overlap = min(len(prev_words), len(curr_words), 5)
    for k in range(max_overlap, 0, -1):
        if prev_words[-k:] == curr_words[:k]:
            return " ".join(curr_words[k:]).strip()

    return current_text.strip()


# ──────────────────────────────────────────────
# ElevenLabs helpers (optional cloud engine)
# ──────────────────────────────────────────────
def get_elevenlabs_api_key() -> Optional[str]:
    """Retrieve ElevenLabs API key from environment variables."""
    return os.getenv("ELEVENLABS_API_KEY") or os.getenv("ElevenLabs_API_KEY")


def is_elevenlabs_configured() -> bool:
    """Check if ElevenLabs credentials are configured on backend."""
    key = get_elevenlabs_api_key()
    return bool(key and key.strip())


def get_audio_duration_seconds(path: str) -> float:
    """Return the duration in seconds of an audio file."""
    try:
        import soundfile as sf
        info = sf.info(path)
        return info.duration
    except Exception:
        pass
    try:
        import wave
        with wave.open(path, "rb") as wf:
            frames = wf.getnframes()
            rate = wf.getframerate()
            if rate > 0:
                return frames / float(rate)
    except Exception:
        pass
    try:
        size = os.path.getsize(path)
        # Standard 16kHz 16-bit mono WAV: 32000 bytes/sec + 44-byte header
        return max(0.0, (size - 44) / 32000.0)
    except Exception:
        return 1.0


def transcribe_elevenlabs(
    path: str,
    language: str | None = None,
) -> dict:
    """
    Transcribe audio using ElevenLabs Scribe v1 API.
    Raises descriptive exceptions on error or missing credentials.
    CRITICAL: never automatically falls back to local or other providers.
    """
    api_key = get_elevenlabs_api_key()
    if not api_key:
        raise ValueError(
            "ElevenLabs API key is missing. Add ELEVENLABS_API_KEY to your .env file."
        )

    whisper_lang = resolve_language(language)
    lang_code = whisper_lang if whisper_lang in ("bn", "en") else None

    duration = get_audio_duration_seconds(path)
    if duration < 0.6:
        print(
            f"[STT ElevenLabs] Audio duration ({duration:.2f}s) < 0.6s; returning empty."
        )
        return {
            "text": "",
            "language": whisper_lang or "auto",
            "language_probability": 1.0,
            "selected_mode": whisper_lang or "auto",
            "engine": "elevenlabs",
        }

    from elevenlabs.client import ElevenLabs

    client = ElevenLabs(api_key=api_key)
    print(
        f"[STT ElevenLabs] Transcribing {path} (lang={lang_code}, duration={duration:.2f}s)..."
    )

    try:
        with open(path, "rb") as audio_file:
            res = client.speech_to_text.convert(
                file=audio_file,
                model_id="scribe_v1",
                language_code=lang_code,
            )
    except Exception as exc:
        err_str = str(exc).lower()
        if "audio_too_short" in err_str:
            print("[STT ElevenLabs] audio_too_short caught; returning empty.")
            return {
                "text": "",
                "language": whisper_lang or "auto",
                "language_probability": 1.0,
                "selected_mode": whisper_lang or "auto",
                "engine": "elevenlabs",
            }
        raise

    raw_text = (getattr(res, "text", "") or "").strip()
    detected_lang = getattr(res, "language_code", None) or whisper_lang or "auto"

    return {
        "text": raw_text,
        "language": detected_lang,
        "language_probability": 1.0,
        "selected_mode": whisper_lang or "auto",
        "engine": "elevenlabs",
    }


# ──────────────────────────────────────────────
# Local transcription — HIMA-ASR
# ──────────────────────────────────────────────
def transcribe_local_hima(
    path: str,
    language: str | None = None,
    vad_mode: str = "silero_vad",
    vad_config: Optional[Union[dict, VadConfig]] = None,
    is_final: bool = False,
    previous_context: str = "",
) -> dict:
    """
    Transcribe audio locally using HIMA-ASR ONNX INT8 with Silero VAD segmentation.

    - Silero VAD extracts only speech regions, cutting out leading/trailing
      silence, breath noises, clicks, and fan hums before feeding audio to HIMA.
    - If no speech is present, returns an empty transcript without invoking HIMA.
    - Transcribes only the segmented speech chunks and merges them cleanly.
    """
    whisper_lang = resolve_language(language)

    if isinstance(vad_config, dict):
        cfg = VadConfig(
            threshold=float(vad_config.get("threshold", 0.5)),
            min_silence_duration_ms=int(vad_config.get("min_silence_duration_ms", 500)),
            speech_pad_ms=int(vad_config.get("speech_pad_ms", 400)),
            max_speech_duration_s=float(vad_config.get("max_speech_duration_s", 15.0)),
            min_speech_duration_ms=int(vad_config.get("min_speech_duration_ms", 250)),
        )
    elif isinstance(vad_config, VadConfig):
        cfg = vad_config
    else:
        cfg = VadConfig()

    converted_path = _ensure_wav_16k(path)
    try:
        raw_samples = HimaONNX.read_audio(converted_path)

        if vad_mode == "silero_vad":
            speech_chunks = get_vad_speech_chunks(raw_samples, cfg)
            if not speech_chunks:
                return {
                    "text": "",
                    "language": whisper_lang or "bn",
                    "language_probability": 0.0,
                    "selected_mode": whisper_lang or "auto",
                    "engine": "local",
                    "vad_mode": vad_mode,
                    "is_final": is_final,
                }
        else:
            speech_chunks = [raw_samples]

        model = _get_hima_model()
        transcripts = []
        detected_lang = whisper_lang or "bn"
        top_prob = 0.0

        for chunk in speech_chunks:
            if len(chunk) < 1600:
                continue
            if whisper_lang is not None:
                sound = model.listen(chunk)
                t, _ = model._write(sound, language=whisper_lang, style="native")
                chunk_lang = whisper_lang
                prob = 1.0
            else:
                t, chunk_lang, lang_scores = _detect_language_and_transcribe(model, chunk)
                prob = lang_scores.get(chunk_lang, 0.0)

            t_clean = t.strip() if t else ""
            if t_clean:
                transcripts.append(t_clean)
                detected_lang = chunk_lang
                top_prob = max(top_prob, float(prob))

        text = " ".join(transcripts).strip()
    finally:
        if converted_path != path and os.path.exists(converted_path):
            try:
                os.remove(converted_path)
            except OSError:
                pass

    final_text = text.strip() if text else ""

    if previous_context:
        final_text = deduplicate_boundary_words(previous_context, final_text)

    return {
        "text": final_text,
        "language": detected_lang,
        "language_probability": round(float(top_prob), 4),
        "selected_mode": whisper_lang or "auto",
        "engine": "local",
        "vad_mode": vad_mode,
        "is_final": is_final,
    }


# Backward-compatible alias (old name kept so any direct import still works)
transcribe_local_whisper = transcribe_local_hima


# ──────────────────────────────────────────────
# Public entry points (signatures unchanged)
# ──────────────────────────────────────────────
def transcribe_file(
    path: str,
    language: str | None = None,
    engine: str = "local",
    vad_mode: str = "silero_vad",
    vad_config: Optional[Union[dict, VadConfig]] = None,
    is_final: bool = False,
    previous_context: str = "",
) -> dict:
    """
    Transcribe an audio file with independent mode selection.
    Existing callers using transcribe_file(path, language) remain 100% compatible.
    """
    clean_engine = (engine or "local").strip().lower()

    if clean_engine == "elevenlabs":
        return transcribe_elevenlabs(path, language)
    elif clean_engine == "local":
        return transcribe_local_hima(
            path,
            language=language,
            vad_mode=vad_mode,
            vad_config=vad_config,
            is_final=is_final,
            previous_context=previous_context,
        )
    else:
        raise ValueError(
            f"Unsupported STT engine: {engine!r}. Must be 'local' or 'elevenlabs'."
        )


def transcribe_bytes(
    data: bytes,
    filename: str = "rec.webm",
    language: str | None = None,
    engine: str = "local",
    vad_mode: str = "silero_vad",
    vad_config: Optional[Union[dict, VadConfig]] = None,
    is_final: bool = False,
    previous_context: str = "",
) -> dict:
    """
    Write audio bytes to a temporary file, transcribe using the requested
    engine, and clean up. Maintains complete backwards compatibility with
    backend/main.py's /api/stt endpoint.
    """
    suffix = os.path.splitext(filename or "rec.webm")[1] or ".webm"
    temp_path = None

    try:
        with tempfile.NamedTemporaryFile(
            delete=False,
            suffix=suffix,
        ) as temp:
            temp.write(data)
            temp_path = temp.name

        return transcribe_file(
            temp_path,
            language=language,
            engine=engine,
            vad_mode=vad_mode,
            vad_config=vad_config,
            is_final=is_final,
            previous_context=previous_context,
        )
    finally:
        if temp_path and os.path.exists(temp_path):
            try:
                os.remove(temp_path)
            except OSError:
                pass
```

---

# FILE: `backend/tts_engine.py`

```python
"""
backend/tts_engine.py
Independent Free (Edge TTS / BanglaTTS) and ElevenLabs Premium Bengali TTS engine.

- Free mode (default): Edge TTS with offline BanglaTTS fallback. Never calls ElevenLabs.
- ElevenLabs Premium: Uses eleven_v3 model, preserving emotion/audio tags (e.g. [excited], [sad], [whispers]).
  Never automatically falls back to Free mode on failure.
"""

import asyncio
import os
from pathlib import Path
import re
import unicodedata

from dotenv import load_dotenv

load_dotenv()

TTS_DIR = Path(__file__).resolve().parent / "tts_output"
TTS_DIR.mkdir(exist_ok=True)

# Free mode voices: voice_id -> (label, edge-tts voice)
VOICES_FREE = {
    "1": ("Female · Nabanita", "bn-BD-NabanitaNeural"),
    "2": ("Male · Pradeep", "bn-BD-PradeepNeural"),
}

# Preserve backwards compatibility alias
VOICES = VOICES_FREE

# voice_id -> BanglaTTS offline voice
BANGLATTS_VOICE = {
    "1": "female",
    "2": "male",
}

# ElevenLabs Premium voices: voice_id -> (label, elevenlabs voice_id)
VOICES_ELEVENLABS = {
    "eleven_1": ("Female Expressive · Sarah", "EXAVITQu4vr4xnSDxMaL"),
    "eleven_2": ("Male Expressive · George", "JBFqnCBsd6RMkjVDRZzb"),
}


def _clean_banglatts_text(text: str) -> str:
    """Strip punctuation and emotion tags for offline BanglaTTS synthesis."""
    stripped_tags = re.sub(r"\[[a-zA-Z_\s]+\]", " ", text)
    clean = "".join(
        char if char.isspace() or unicodedata.category(char)[0] in {"L", "M", "N"} else " "
        for char in stripped_tags
    )
    return re.sub(r"\s+", " ", clean).strip()


def _strip_emotion_tags(text: str) -> str:
    """Strip bracketed emotion tags like [happy], [whispers] for standard TTS."""
    cleaned = re.sub(r"\[[a-zA-Z_\s]+\]", " ", text)
    return re.sub(r"\s+", " ", cleaned).strip()


def get_elevenlabs_api_key() -> str | None:
    return os.getenv("ELEVENLABS_API_KEY") or os.getenv("ElevenLabs_API_KEY")


def is_elevenlabs_configured() -> bool:
    key = get_elevenlabs_api_key()
    return bool(key and key.strip())


def speak_free(text: str, output_name: str = "bengali_speech", voice_id: str = "1") -> dict:
    """
    Generate speech using Free mode: edge-tts with offline BanglaTTS fallback.
    Guaranteed to never call ElevenLabs or cloud paid APIs.
    """
    clean_voice_id = "2" if str(voice_id) in ("2", "eleven_2") else "1"
    label, edge_voice = VOICES_FREE.get(clean_voice_id, VOICES_FREE["1"])

    out_name = f"{output_name}_free_v{clean_voice_id}"
    output_base = str(TTS_DIR / out_name)

    # Strip emotion tags for Edge TTS so brackets aren't vocalized
    spoken_text = _strip_emotion_tags(text) or text

    # --- edge-tts (online, best free quality) ---
    try:
        import edge_tts

        async def _generate():
            communicate = edge_tts.Communicate(spoken_text, edge_voice)
            await communicate.save(output_base + ".mp3")

        asyncio.run(_generate())
        audio_path = output_base + ".mp3"

        duration_ms = 0
        try:
            from mutagen.mp3 import MP3
            audio = MP3(audio_path)
            duration_ms = int(audio.info.length * 1000)
        except Exception:
            duration_ms = len(spoken_text.split()) * 604

        return {
            "audio_url": f"/api/tts/audio/{out_name}.mp3",
            "engine": "edge-tts",
            "duration_ms": duration_ms,
            "voice": label,
            "voice_id": clean_voice_id,
            "status": "success",
        }
    except Exception as e:
        print(f"[TTS Free] edge-tts failed: {e}")

    # --- BanglaTTS (offline fallback for Free mode) ---
    try:
        from banglatts import BanglaTTS

        clean = _clean_banglatts_text(spoken_text)

        tts = BanglaTTS()
        path = tts(
            clean,
            voice=BANGLATTS_VOICE.get(clean_voice_id, "female"),
            filename=output_base + ".wav",
        )

        duration_ms = 0
        try:
            from mutagen import File as AudioFile
            audio = AudioFile(path)
            duration_ms = int(audio.info.length * 1000)
        except Exception:
            duration_ms = len(clean.split()) * 453

        return {
            "audio_url": f"/api/tts/audio/{out_name}.wav",
            "engine": "banglatts",
            "duration_ms": duration_ms,
            "voice": label,
            "voice_id": clean_voice_id,
            "status": "success",
        }
    except Exception as e:
        print(f"[TTS Free] BanglaTTS also failed: {e}")
        return {
            "audio_url": None,
            "engine": "none",
            "duration_ms": 0,
            "voice": label,
            "voice_id": clean_voice_id,
            "status": "tts_unavailable",
            "error": f"Free TTS engines failed: {e}",
        }


def speak_elevenlabs(
    text: str,
    output_name: str = "bengali_speech",
    voice_id: str = "eleven_1",
) -> dict:
    """
    Generate speech using ElevenLabs Premium (eleven_v3), preserving emotion/audio tags.
    CRITICAL: Never automatically falls back to Free mode on failure.
    """
    api_key = get_elevenlabs_api_key()
    if not api_key:
        return {
            "audio_url": None,
            "engine": "elevenlabs",
            "duration_ms": 0,
            "voice": "ElevenLabs",
            "voice_id": str(voice_id),
            "status": "missing_credentials",
            "error": "ElevenLabs API key is missing. Configure ELEVENLABS_API_KEY in .env.",
        }

    # Resolve voice
    vid_str = str(voice_id)
    if vid_str in VOICES_ELEVENLABS:
        label, eleven_voice = VOICES_ELEVENLABS[vid_str]
    elif vid_str == "2":
        label, eleven_voice = VOICES_ELEVENLABS["eleven_2"]
        vid_str = "eleven_2"
    elif vid_str == "1":
        label, eleven_voice = VOICES_ELEVENLABS["eleven_1"]
        vid_str = "eleven_1"
    else:
        label = f"ElevenLabs ({vid_str})"
        eleven_voice = vid_str

    out_name = f"{output_name}_eleven_{vid_str}"
    out_file = TTS_DIR / f"{out_name}.mp3"

    try:
        from elevenlabs.client import ElevenLabs

        client = ElevenLabs(api_key=api_key)

        print(f"[TTS ElevenLabs] Generating audio for voice '{eleven_voice}' with tags preserved...")
        audio = client.text_to_speech.convert(
            text=text,
            voice_id=eleven_voice,
            model_id="eleven_v3",
            output_format="mp3_44100_128",
        )

        with open(out_file, "wb") as f:
            for chunk in audio:
                f.write(chunk)

        duration_ms = 0
        try:
            from mutagen.mp3 import MP3
            audio_info = MP3(str(out_file))
            duration_ms = int(audio_info.info.length * 1000)
        except Exception:
            duration_ms = len(text.split()) * 600

        return {
            "audio_url": f"/api/tts/audio/{out_name}.mp3",
            "engine": "elevenlabs",
            "duration_ms": duration_ms,
            "voice": label,
            "voice_id": vid_str,
            "status": "success",
        }

    except Exception as exc:
        print(f"[TTS ElevenLabs] Generation failed: {exc}")
        return {
            "audio_url": None,
            "engine": "elevenlabs",
            "duration_ms": 0,
            "voice": label,
            "voice_id": vid_str,
            "status": "tts_error",
            "error": f"ElevenLabs TTS failed: {exc}",
        }


def speak(
    text: str,
    output_name: str = "bengali_speech",
    voice_id: str = "1",
    engine: str = "free",
) -> dict:
    """
    Generate Bengali speech with the selected engine and voice.
    - engine='free': Edge TTS / BanglaTTS (offline).
    - engine='elevenlabs': ElevenLabs Premium with emotion tag support.
    Existing callers remain completely compatible.
    """
    clean_engine = (engine or "free").strip().lower()

    if clean_engine == "elevenlabs":
        return speak_elevenlabs(text, output_name=output_name, voice_id=voice_id)
    else:
        return speak_free(text, output_name=output_name, voice_id=voice_id)
```

---

# FILE: `frontend/src/lib/server-config.ts`

```typescript
const apiBaseUrl = process.env.NEXT_PUBLIC_API_URL;
const wsBaseUrl = process.env.NEXT_PUBLIC_WS_URL;

if (!apiBaseUrl || !wsBaseUrl) {
  throw new Error(
    "Frontend server URLs are missing. Configure WBSL_API_BASE_URL and " +
      "WBSL_WS_BASE_URL in the repository-root .env.",
  );
}

const apiUrl = new URL(apiBaseUrl);
const wsUrl = new URL(wsBaseUrl);

if (!["http:", "https:"].includes(apiUrl.protocol)) {
  throw new Error("WBSL_API_BASE_URL must use http or https.");
}
if (!["ws:", "wss:"].includes(wsUrl.protocol)) {
  throw new Error("WBSL_WS_BASE_URL must use ws or wss.");
}

export const SERVER_CONFIG = Object.freeze({
  apiBaseUrl: apiUrl.toString().replace(/\/+$/, ""),
  apiOrigin: apiUrl.origin,
  wsBaseUrl: wsUrl.origin,
});
```

---

# FILE: `frontend/src/lib/constants.ts`

```typescript
import { SERVER_CONFIG } from "@/lib/server-config";

export const APP_CONFIG = {
  name: "WBSL BRIDGE",
  fullName: "West Bengal Sign Language Translation & Research System",
  datasetVersion: "v0.8",
  modelVersion: "LSTM-v1.4",
  apiUrl: SERVER_CONFIG.apiBaseUrl,
};

export const NAVIGATION_LINKS = [
  { label: "Text → Sign", href: "/text-to-sign" },
  { label: "Sign → Text", href: "/sign-to-text" },
  { label: "About", href: "/about" },
];
```

---

# FILE: `frontend/src/lib/pose.ts`

```typescript
export const POSE_POINTS = 8;

export type PosePoint = [number, number, number, number];

export const POSE_BODY_PAIRS: [number, number][] = [
  [0, 1],
  [0, 2],
  [2, 4],
  [1, 3],
  [3, 5],
  [0, 6],
  [1, 7],
  [6, 7],
];

export const POSE_FACE_MARKERS: number[] = [];

export const POSE_FACE_PAIRS: [number, number][] = [];
```

---

# FILE: `frontend/src/lib/threeSetup.ts`

```typescript
import * as THREE from "three";

// Three.js r183+ deprecated THREE.Clock in favor of THREE.Timer, and r184+ deprecated
// PCFSoftShadowMap in favor of PCFShadowMap. While upstream ecosystems like @react-three/fiber
// transition their internal defaults, suppress these specific deprecation warnings
// cleanly using Three.js's built-in console hook and browser console filter.

if (typeof (THREE as any).setConsoleFunction === "function") {
  (THREE as any).setConsoleFunction((type: string, message: string, ...params: any[]) => {
    if (
      typeof message === "string" &&
      (message.includes("Clock: This module has been deprecated") ||
        message.includes("PCFSoftShadowMap has been deprecated"))
    ) {
      return;
    }
    if (type === "warn") {
      console.warn(message, ...params);
    } else if (type === "error") {
      console.error(message, ...params);
    } else {
      console.log(message, ...params);
    }
  });
}

if (typeof window !== "undefined") {
  const originalWarn = console.warn;
  console.warn = (...args: any[]) => {
    const first = typeof args[0] === "string" ? args[0] : "";
    if (
      first.includes("Clock: This module has been deprecated") ||
      first.includes("PCFSoftShadowMap has been deprecated")
    ) {
      return;
    }
    originalWarn.apply(console, args);
  };
}
```

---

# FILE: `frontend/src/lib/types.ts`

```typescript
// --- API Response Types ---
export interface ApiError {
  detail: string;
  code?: string;
}

// --- System Health ---
export type InferenceMode = "local" | "cloud";

export interface SystemHealth {
  api: boolean;
  model: boolean;
  tts: boolean;
  llm: boolean;
  inference_mode: InferenceMode;
  dataset_version: string;
  model_version: string;
}
```

---

# FILE: `frontend/src/app/sign-to-text/page.tsx`

```tsx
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
  Delete,
  Plus,
  ChevronDown,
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
    liveSpeakRef.current = liveSpeak;
    if (!liveSpeak && typeof window !== "undefined") window.speechSynthesis?.cancel();
  }, [liveSpeak]);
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
    if (liveSpeakRef.current && typeof window !== "undefined" && "speechSynthesis" in window) {
      const u = new SpeechSynthesisUtterance(normalizeGlossSpeech(gloss));
      u.lang = "bn-IN";
      u.rate = 1.1;
      window.speechSynthesis.speak(u);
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
          <div className={`flex flex-col p-3.5 ${floatPanelCls}`}>
            <div className="flex items-center justify-between gap-2 border-b border-white/[0.08] pb-3">
              <span
                title={`Detected emotion: ${panelEmotion}`}
                className={`inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[10px] font-semibold capitalize tracking-wide shadow-sm ${EMOTION_BADGE_CLASSES[
                  panelEmotion.toLowerCase()
                ] ?? EMOTION_BADGE_CLASSES.neutral
                  }`}
              >
                <span aria-hidden="true">
                  {EMOTION_FACE_EMOJIS[panelEmotion.toLowerCase()] ?? "😐"}
                </span>
                {panelEmotion}
              </span>
              <div className="flex shrink-0 items-center gap-1.5">
                <button
                  onClick={handleBackspace}
                  disabled={detectedHistory.length === 0}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-[11px] text-text-secondary transition-colors hover:bg-white/10 hover:text-text-primary disabled:opacity-35"
                  title="Remove last detected sign"
                >
                  <Delete size={11} />
                  Back
                </button>
                <button
                  onClick={handleClear}
                  disabled={detectedHistory.length === 0 && !bengaliOutput}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/[0.06] px-2.5 py-1.5 text-[11px] text-text-secondary transition-colors hover:bg-white/10 hover:text-text-primary disabled:opacity-35"
                  title="Clear all recognized signs and output"
                >
                  <Trash2 size={11} />
                  Clear
                </button>
              </div>
            </div>

            <div
              ref={historyScrollRef}
              role="region"
              aria-label="Recognized signs"
              className="min-w-0 touch-pan-x overscroll-x-contain overflow-x-auto overflow-y-hidden border-b border-white/[0.08] py-3 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
            >
              {detectedHistory.length === 0 ? (
                <span className="whitespace-nowrap text-[11px] text-text-muted">
                  Signs appear here as you sign.
                </span>
              ) : (
                <div className="flex w-max items-center gap-1.5">
                  {detectedHistory.map((s, idx) => (
                    <span
                      key={idx}
                      className="shrink-0 whitespace-nowrap rounded-lg bg-white/[0.08] px-2.5 py-1 text-[11px] font-medium text-text-primary"
                    >
                      {formatGlossLabel(s.gloss)}
                    </span>
                  ))}
                </div>
              )}
            </div>

            <div className="flex min-w-0 items-center gap-2 pt-3">
              <button
                type="button"
                onClick={() => setLiveSpeak((v) => !v)}
                aria-label={`Live speak ${liveSpeak ? "On" : "Off"}`}
                aria-pressed={liveSpeak}
                title={`Live speak ${liveSpeak ? "on" : "off"} — speak each detected sign`}
                className={`inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg transition-colors ${liveSpeak
                  ? "bg-accent-primary/15 text-accent-primary"
                  : "bg-white/[0.06] text-text-muted hover:bg-white/[0.12] hover:text-text-primary"
                  }`}
              >
                <Volume2 size={14} />
              </button>

              <div className="relative min-w-0 max-w-[160px] flex-1">
                <select
                  value={pickSign}
                  onChange={(e) => setPickSign(e.target.value)}
                  aria-label="Choose sign to insert"
                  className="h-8 w-full appearance-none truncate rounded-lg border border-white/[0.08] bg-white/[0.06] pl-2.5 pr-7 text-[10px] text-text-secondary [color-scheme:dark] transition-colors hover:bg-white/[0.1] focus:border-white/20 focus:outline-none"
                >
                  <option value="" disabled className="bg-[#0C0D10] text-slate-100">
                    Choose sign...
                  </option>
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
                <ChevronDown
                  size={12}
                  aria-hidden="true"
                  className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-text-muted"
                />
              </div>

              <button
                onClick={handleAddPick}
                disabled={!pickSign}
                className="ml-auto inline-flex h-8 shrink-0 items-center gap-1 rounded-lg bg-white/[0.08] px-2.5 text-[11px] font-medium text-text-primary transition-colors hover:bg-white/[0.14] disabled:opacity-40"
              >
                <Plus size={12} />
                Add Word
              </button>
            </div>
          </div>

          <div className={`flex flex-col gap-3 p-3.5 ${floatPanelCls}`}>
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
```

---

# FILE: `frontend/src/workers/signToTextHolistic.worker.ts`

```typescript
import {
  FilesetResolver,
  HandLandmarker,
  HolisticLandmarker,
  type HolisticLandmarkerResult,
  type NormalizedLandmark,
} from "@mediapipe/tasks-vision";
import { enhanceForDetection } from "./imageEnhancement";
import { SIGN_DETECTION_CONFIG } from "../lib/sign_detection_config";
import { getWaistLineY } from "../lib/signDetectionRules";

type InitMessage = { type: "init" };
type FrameMessage = {
  type: "frame";
  bitmap: ImageBitmap;
  seq: number;
  captureTime: number;
  maxSpanS: number;
};
type WorkerRequest = InitMessage | FrameMessage | { type: "close" };

type WorkerResponse =
  | { type: "ready"; provider: "GPU" | "CPU"; handRescueWarning?: string }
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
      rawLeftCount: number;
      rawRightCount: number;
      faceCount: number;
      inferenceMs: number;
      landmarks: ArrayBuffer;
      rawLandmarks: ArrayBuffer;
      features: number[];
    }
  | { type: "error"; message: string; fatal: boolean };

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
  postMessage(message: WorkerResponse, transfer?: Transferable[]): void;
  close(): void;
};

const POSE_INDICES = [11, 12, 13, 14, 15, 16, 23, 24];
const FACE_INDICES = [
  10, 152, 234, 454, 70, 105, 107, 300, 334, 336, 159, 145, 386, 374, 1, 61,
  291, 0, 17, 13, 14,
];
const VALUES_PER_POINT = 5;
const LANDMARK_VALUE_COUNT = (8 + 21 + 21 + 21) * VALUES_PER_POINT;
const HAND_WRIST_INDICES: [number, number] = [15, 16];

type VisionFileset = Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>>;
type HandPoints = NormalizedLandmark[] | undefined;
type HeldHandState = {
  age: number;
  wristX: number;
  wristY: number;
  points: NormalizedLandmark[];
};

let landmarker: HolisticLandmarker | null = null;
let handLandmarker: HandLandmarker | null = null;
let initializing: Promise<void> | null = null;
let busy = false;
let closed = false;
let closeSent = false;
let lastTimestampMs = 0;
let enhancementDisabled = false;
const heldHands: [HeldHandState | null, HeldHandState | null] = [null, null];

function sendError(message: string, fatal: boolean) {
  scope.postMessage({ type: "error", message, fatal });
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

async function createLandmarker(
  fileset: VisionFileset,
  delegate: "GPU" | "CPU",
) {
  return HolisticLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: "/mediapipe/holistic_landmarker.task",
      delegate,
    },
    runningMode: "VIDEO",
    minFaceDetectionConfidence: 0.5,
    minFacePresenceConfidence: 0.5,
    minPoseDetectionConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HOLISTIC_POSE_CONFIDENCE,
    minPosePresenceConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HOLISTIC_POSE_CONFIDENCE,
    minHandLandmarksConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HOLISTIC_HAND_LANDMARKS_CONFIDENCE,
    outputPoseSegmentationMasks: false,
    outputFaceBlendshapes: false,
  });
}

async function createHandLandmarker(
  fileset: VisionFileset,
  delegate: "GPU" | "CPU",
) {
  return HandLandmarker.createFromOptions(fileset, {
    baseOptions: {
      modelAssetPath: "/mediapipe/hand_landmarker.task",
      delegate,
    },
    runningMode: "IMAGE",
    numHands: SIGN_DETECTION_CONFIG.TRACKING.HAND_LANDMARKER_MAX_HANDS,
    minHandDetectionConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_DETECTION_CONFIDENCE,
    minHandPresenceConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_PRESENCE_CONFIDENCE,
    minTrackingConfidence:
      SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_TRACKING_CONFIDENCE,
  });
}

function finishClose() {
  if (closeSent) return;
  closeSent = true;
  handLandmarker?.close();
  handLandmarker = null;
  landmarker?.close();
  landmarker = null;
  scope.postMessage({ type: "closed" });
  scope.close();
}

async function initialize() {
  if (landmarker || closed) return;
  if (initializing) return initializing;

  initializing = (async () => {
    try {
      const fileset = await FilesetResolver.forVisionTasks("/mediapipe/wasm");
      let provider: "GPU" | "CPU" = "GPU";
      try {
        landmarker = await createLandmarker(fileset, provider);
      } catch (gpuError) {
        if (closed) return;
        console.warn("[Sign-to-Text] Browser MediaPipe GPU init failed; trying CPU.", gpuError);
        provider = "CPU";
        landmarker = await createLandmarker(fileset, provider);
      }
      if (closed) return;

      let handRescueWarning: string | undefined;
      try {
        handLandmarker = await createHandLandmarker(fileset, provider);
      } catch (primaryError) {
        if (closed) return;
        const fallbackProvider = provider === "GPU" ? "CPU" : "GPU";
        console.warn(
          `[Sign-to-Text] Hand recovery ${provider} init failed; trying ${fallbackProvider}.`,
          primaryError,
        );
        try {
          handLandmarker = await createHandLandmarker(fileset, fallbackProvider);
        } catch (fallbackError) {
          handRescueWarning =
            `Hand recovery could not initialize with ${provider} or ${fallbackProvider}: ` +
            `${errorMessage(primaryError)}; ${errorMessage(fallbackError)}`;
          console.error("[Sign-to-Text] Browser hand recovery is unavailable.", fallbackError);
        }
      }
      if (closed) return;
      scope.postMessage({ type: "ready", provider, handRescueWarning });
    } catch (error) {
      if (!closed) {
        sendError(`Could not initialize MediaPipe: ${errorMessage(error)}`, true);
      }
    } finally {
      initializing = null;
      if (closed && !busy) finishClose();
    }
  })();
  return initializing;
}

function getHandInUse(
  pose: NormalizedLandmark[] | undefined,
  width: number,
  height: number,
): [boolean, boolean] {
  if (!pose) return [false, false];
  const leftShoulder = pose[11];
  const rightShoulder = pose[12];
  const leftWrist = pose[HAND_WRIST_INDICES[0]];
  const rightWrist = pose[HAND_WRIST_INDICES[1]];
  const usable = (
    point: NormalizedLandmark | undefined,
  ): point is NormalizedLandmark =>
    Boolean(
      point &&
        Number.isFinite(point.x) &&
        Number.isFinite(point.y) &&
        point.visibility >=
          SIGN_DETECTION_CONFIG.TRACKING.POSE_VISIBILITY_THRESHOLD,
    );
  if (!usable(leftShoulder) || !usable(rightShoulder)) {
    return [false, false];
  }

  const shoulderLeft = [leftShoulder.x * width, leftShoulder.y * height];
  const shoulderRight = [rightShoulder.x * width, rightShoulder.y * height];
  const shoulderWidth = Math.hypot(
    shoulderLeft[0] - shoulderRight[0],
    shoulderLeft[1] - shoulderRight[1],
  );
  if (
    shoulderWidth <
    SIGN_DETECTION_CONFIG.TRACKING.MIN_SHOULDER_WIDTH_PX
  ) {
    return [false, false];
  }

  const leftHip = pose[23];
  const rightHip = pose[24];
  const hipY =
    usable(leftHip) && usable(rightHip)
      ? ((leftHip.y + rightHip.y) / 2) * height
      : null;
  const waistY = getWaistLineY(
    (shoulderLeft[1] + shoulderRight[1]) / 2,
    hipY,
    shoulderWidth,
    SIGN_DETECTION_CONFIG,
  );
  const raiseMargin =
    SIGN_DETECTION_CONFIG.START.HAND_RAISE_MARGIN_SW * shoulderWidth;
  return [
    usable(leftWrist) &&
      waistY - leftWrist.y * height > raiseMargin,
    usable(rightWrist) &&
      waistY - rightWrist.y * height > raiseMargin,
  ];
}

function mapCropHands(
  hands: NormalizedLandmark[][],
  x0: number,
  y0: number,
  cropSize: number,
  width: number,
  height: number,
): NormalizedLandmark[][] {
  return hands.map((points) =>
    points.map((point) => ({
      ...point,
      x: (x0 + point.x * cropSize) / width,
      y: (y0 + point.y * cropSize) / height,
      z: (point.z * cropSize) / width,
      visibility: point.visibility ?? 1,
      presence: point.presence ?? 1,
    })),
  );
}

function handIsAlreadyTracked(
  candidate: NormalizedLandmark[],
  hands: [HandPoints, HandPoints],
): boolean {
  return hands.some(
    (tracked) =>
      tracked?.[0] &&
      Math.hypot(
        tracked[0].x - candidate[0].x,
        tracked[0].y - candidate[0].y,
      ) < SIGN_DETECTION_CONFIG.TRACKING.HAND_DUPLICATE_DISTANCE,
  );
}

function nearestHand(
  candidates: NormalizedLandmark[][],
  wrist: NormalizedLandmark,
  hands: [HandPoints, HandPoints],
): NormalizedLandmark[] | undefined {
  let nearest: NormalizedLandmark[] | undefined;
  let nearestDistance: number =
    SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_MAX_DISTANCE;
  for (const candidate of candidates) {
    if (candidate.length !== 21 || handIsAlreadyTracked(candidate, hands)) continue;
    const distance = Math.hypot(
      candidate[0].x - wrist.x,
      candidate[0].y - wrist.y,
    );
    if (distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  return nearest;
}

async function detectCropHands(
  detector: HandLandmarker,
  bitmap: ImageBitmap,
  center: NormalizedLandmark,
  scale: number,
): Promise<NormalizedLandmark[][]> {
  const width = bitmap.width;
  const height = bitmap.height;
  const cropSize = Math.floor(
    Math.min(
      Math.max(
        scale * Math.max(width, height),
        SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_MIN_CROP_SIZE_PX,
      ),
      Math.min(width, height),
    ),
  );
  const x0 = Math.max(
    0,
    Math.min(width - cropSize, Math.round(center.x * width - cropSize / 2)),
  );
  const y0 = Math.max(
    0,
    Math.min(height - cropSize, Math.round(center.y * height - cropSize / 2)),
  );
  const cropBitmap = await createImageBitmap(
    bitmap,
    x0,
    y0,
    cropSize,
    cropSize,
  );
  try {
    const result = detector.detect(cropBitmap);
    return mapCropHands(
      result.landmarks,
      x0,
      y0,
      cropSize,
      width,
      height,
    );
  } finally {
    cropBitmap.close();
  }
}

async function rescueMissingHands(
  detector: HandLandmarker,
  bitmap: ImageBitmap,
  pose: NormalizedLandmark[] | undefined,
  hands: [HandPoints, HandPoints],
  inUse: [boolean, boolean],
) {
  if (!pose || !inUse.some(Boolean)) return;
  for (let side = 0; side < 2; side++) {
    if (!inUse[side] || hands[side]?.length === 21) continue;
    const wrist = pose[HAND_WRIST_INDICES[side]];
    if (!wrist) continue;
    for (const scale of SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_ROI_SCALES) {
      const candidates = await detectCropHands(detector, bitmap, wrist, scale);
      if (closed || handLandmarker !== detector) return;
      const recovered = nearestHand(candidates, wrist, hands);
      if (recovered) {
        hands[side] = recovered;
        break;
      }
    }
  }

  const stillMissing = [0, 1].filter(
    (side) => inUse[side] && hands[side]?.length !== 21,
  );
  if (stillMissing.length === 0) return;

  const fullFrame = detector.detect(bitmap).landmarks;
  const matches = fullFrame.flatMap((candidate, candidateIndex) => {
    if (candidate.length !== 21 || handIsAlreadyTracked(candidate, hands)) return [];
    return stillMissing.map((side) => ({
      candidate,
      candidateIndex,
      side,
      distance: Math.hypot(
        candidate[0].x - pose[HAND_WRIST_INDICES[side]].x,
        candidate[0].y - pose[HAND_WRIST_INDICES[side]].y,
      ),
    }));
  });
  matches.sort((a, b) => a.distance - b.distance);
  const usedCandidates = new Set<number>();
  for (const match of matches) {
    if (
      match.distance <
        SIGN_DETECTION_CONFIG.TRACKING.HAND_RESCUE_MAX_DISTANCE &&
      !usedCandidates.has(match.candidateIndex) &&
      hands[match.side]?.length !== 21 &&
      !handIsAlreadyTracked(match.candidate, hands)
    ) {
      hands[match.side] = match.candidate.map((point) => ({ ...point }));
      usedCandidates.add(match.candidateIndex);
    }
  }
}

function applyHandHold(
  pose: NormalizedLandmark[] | undefined,
  hands: [HandPoints, HandPoints],
) {
  for (let side = 0; side < 2; side++) {
    const wrist = pose?.[HAND_WRIST_INDICES[side]];
    const currentHand = hands[side];
    if (
      currentHand?.length === 21 &&
      wrist &&
      Number.isFinite(wrist.x) &&
      Number.isFinite(wrist.y)
    ) {
      const points = currentHand.map((point) => ({ ...point }));
      heldHands[side] = {
        age: 0,
        wristX: wrist.x,
        wristY: wrist.y,
        points,
      };
      continue;
    }

    const previous = heldHands[side];
    if (!previous) continue;
    previous.age += 1;
    if (
      previous.age >
        SIGN_DETECTION_CONFIG.TRACKING.HAND_HOLD_MAX_AGE_FRAMES ||
      !wrist ||
      !Number.isFinite(wrist.x) ||
      !Number.isFinite(wrist.y)
    ) {
      if (
        previous.age >
        SIGN_DETECTION_CONFIG.TRACKING.HAND_HOLD_MAX_AGE_FRAMES
      ) {
        heldHands[side] = null;
      }
      continue;
    }

    const dx = wrist.x - previous.wristX;
    const dy = wrist.y - previous.wristY;
    const translatedPoints = previous.points.map((point) => ({
      ...point,
      x: point.x + dx,
      y: point.y + dy,
    }));
    hands[side] = translatedPoints;
    heldHands[side] = {
      age: previous.age,
      wristX: wrist.x,
      wristY: wrist.y,
      points: translatedPoints,
    };
  }
}

function copyPoint(
  output: Float32Array,
  offset: number,
  point: { x: number; y: number; z: number; visibility: number; presence?: number },
) {
  output[offset] = point.x;
  output[offset + 1] = point.y;
  output[offset + 2] = point.z;
  output[offset + 3] = point.visibility;
  output[offset + 4] = point.presence ?? -1;
}

function packLandmarks(
  result: HolisticLandmarkerResult,
  hands: [HandPoints, HandPoints],
) {
  const landmarks = new Float32Array(LANDMARK_VALUE_COUNT);
  landmarks.fill(Number.NaN);
  let poseCount = 0;
  let leftCount = 0;
  let rightCount = 0;
  let faceCount = 0;
  let offset = 0;

  const pose = result.poseLandmarks[0];
  if (pose && POSE_INDICES.every((index) => pose[index])) {
    for (const index of POSE_INDICES) {
      copyPoint(landmarks, offset, pose[index]);
      offset += VALUES_PER_POINT;
    }
    poseCount = 8;
  }

  if (!poseCount) {
    return {
      landmarks,
      poseCount,
      leftCount,
      rightCount,
      faceCount,
    };
  }

  offset = 8 * VALUES_PER_POINT;
  const leftHand = hands[0];
  if (leftHand?.length === 21) {
    for (const point of leftHand) {
      copyPoint(landmarks, offset, point);
      offset += VALUES_PER_POINT;
    }
    leftCount = 21;
  }

  offset = 8 * VALUES_PER_POINT + 21 * VALUES_PER_POINT;
  const rightHand = hands[1];
  if (rightHand?.length === 21) {
    for (const point of rightHand) {
      copyPoint(landmarks, offset, point);
      offset += VALUES_PER_POINT;
    }
    rightCount = 21;
  }

  offset = 8 * VALUES_PER_POINT + 2 * 21 * VALUES_PER_POINT;
  const face = result.faceLandmarks[0];
  if (face && FACE_INDICES.every((index) => face[index])) {
    for (const index of FACE_INDICES) {
      copyPoint(landmarks, offset, face[index]);
      offset += VALUES_PER_POINT;
    }
    faceCount = 21;
  }

  return { landmarks, poseCount, leftCount, rightCount, faceCount };
}

function build98Features(
  result: HolisticLandmarkerResult,
  hands: [HandPoints, HandPoints],
  width: number,
  height: number,
  duration: number,
): number[] {
  const pose = result.poseLandmarks[0];
  if (!pose) return new Array(98).fill(0);

  const point = (index: number) => {
    const p = pose[index];
    return p ? [p.x * width, p.y * height, p.z * width] : [NaN, NaN, NaN];
  };
  const leftShoulder = point(11);
  const rightShoulder = point(12);
  if (![leftShoulder, rightShoulder].every((p) => p.every(Number.isFinite))) {
    return new Array(98).fill(0);
  }
  const origin = [
    (leftShoulder[0] + rightShoulder[0]) / 2,
    (leftShoulder[1] + rightShoulder[1]) / 2,
  ];
  const shoulderX = leftShoulder[0] - rightShoulder[0];
  const shoulderY = leftShoulder[1] - rightShoulder[1];
  const shoulderWidth = Math.hypot(shoulderX, shoulderY);
  if (shoulderWidth < 1) return new Array(98).fill(0);
  const xAxis = [shoulderX / shoulderWidth, shoulderY / shoulderWidth];
  const yAxis = [xAxis[1], -xAxis[0]];

  const boxPoint = (p: { x: number; y: number; z: number }) => {
    const dx = p.x * width - origin[0];
    const dy = p.y * height - origin[1];
    return [
      (dx * xAxis[0] + dy * xAxis[1]) / shoulderWidth,
      (dx * yAxis[0] + dy * yAxis[1]) / shoulderWidth,
      -(p.z * width) / shoulderWidth,
    ];
  };
  const face = result.faceLandmarks[0];
  const facePoint = (index: number) => face?.[index] ?? null;
  const forehead = facePoint(10);
  const chin = facePoint(152);
  const mouthLeft = facePoint(13);
  const mouthRight = facePoint(14);
  if (!forehead || !chin || !mouthLeft || !mouthRight) {
    return new Array(98).fill(0);
  }
  const foreheadBox = boxPoint(forehead);
  const mouthBox = boxPoint({
    x: (mouthLeft.x + mouthRight.x) / 2,
    y: (mouthLeft.y + mouthRight.y) / 2,
    z: (mouthLeft.z + mouthRight.z) / 2,
  });
  const chinBox = boxPoint(chin);
  const faceBox = [foreheadBox, mouthBox, chinBox];

  const handIndices = [0, 1, 4, 5, 8, 9, 12, 13, 16, 17, 20];
  const handshape = [new Array(33).fill(0), new Array(33).fill(0)];
  const palmDirection = [new Array(6).fill(0), new Array(6).fill(0)];
  const wristPosition = [new Array(2).fill(0), new Array(2).fill(0)];
  const wristFaceDistance = [new Array(3).fill(0), new Array(3).fill(0)];
  const handFlags = [0, 0];
  for (let h = 0; h < 2; h++) {
    const landmarks = hands[h];
    if (!landmarks?.length) continue;
    const selected = handIndices.map((index) => boxPoint(landmarks[index]));
    const relative = selected.map((p) => [
      p[0] - selected[0][0],
      p[1] - selected[0][1],
      p[2] - selected[0][2],
    ]);
    const middleBase = relative[5];
    const palm = Math.hypot(middleBase[0], middleBase[1], middleBase[2]) + 1e-9;
    const phi = Math.atan2(middleBase[0], middleBase[1]);
    const c = Math.cos(phi);
    const s = Math.sin(phi);
    const rotated = relative.map((p) => {
      const px = p[0] / palm;
      const py = p[1] / palm;
      const pz = p[2] / palm;
      return [px * c - py * s, px * s + py * c, pz];
    });
    handshape[h] = rotated.flat();
    palmDirection[h].splice(
      0,
      3,
      middleBase[0] / palm,
      middleBase[1] / palm,
      middleBase[2] / palm,
    );
    const indexBase = relative[3];
    const pinkyBase = relative[8];
    let normal = [
      indexBase[1] * pinkyBase[2] - indexBase[2] * pinkyBase[1],
      indexBase[2] * pinkyBase[0] - indexBase[0] * pinkyBase[2],
      indexBase[0] * pinkyBase[1] - indexBase[1] * pinkyBase[0],
    ];
    if (h === 0) normal = normal.map((v) => -v);
    const normalLength = Math.hypot(normal[0], normal[1], normal[2]) + 1e-9;
    palmDirection[h].splice(
      3,
      3,
      normal[0] / normalLength,
      normal[1] / normalLength,
      normal[2] / normalLength,
    );
    wristPosition[h] = [selected[0][0], selected[0][1]];
    for (let k = 0; k < 3; k++) {
      wristFaceDistance[h][k] = Math.hypot(
        selected[0][0] - faceBox[k][0],
        selected[0][1] - faceBox[k][1],
      );
    }
    handFlags[h] = 1;
  }

  const leftElbow = pose[13];
  const rightElbow = pose[14];
  const elbowPoint = (p: typeof leftElbow) => {
    const b = boxPoint(p);
    return [b[0], b[1]];
  };
  const elbows = [...elbowPoint(leftElbow), ...elbowPoint(rightElbow)];
  const headVector = [
    foreheadBox[0] - chinBox[0],
    foreheadBox[1] - chinBox[1],
  ];
  const headLength = Math.hypot(headVector[0], headVector[1]);
  const head = [
    mouthBox[0],
    mouthBox[1],
    headLength > 1e-6 ? Math.atan2(headVector[0], headVector[1]) : 0,
  ];

  const features = [
    ...handshape[0], ...handshape[1],
    ...palmDirection[0], ...palmDirection[1],
    ...wristPosition[0], ...wristPosition[1],
    ...elbows,
    ...wristFaceDistance[0], ...wristFaceDistance[1],
    ...head,
    ...handFlags,
    duration,
  ];
  return features.length === 98 ? features : new Array(98).fill(0);
}

async function processFrame(message: FrameMessage) {
  if (closed) {
    message.bitmap.close();
    return;
  }
  if (!landmarker) {
    message.bitmap.close();
    sendError("MediaPipe worker is not initialized.", false);
    return;
  }
  if (busy) {
    message.bitmap.close();
    sendError("Frame skipped because inference is busy.", false);
    return;
  }

  busy = true;
  let enhancedBitmap: ImageBitmap | null = null;
  try {
    const timestampMs = Math.max(message.captureTime * 1000, lastTimestampMs + 1);
    lastTimestampMs = timestampMs;
    const start = performance.now();
    if (!enhancementDisabled) {
      try {
        enhancedBitmap = await enhanceForDetection(message.bitmap);
      } catch (error) {
        enhancementDisabled = true;
        scope.postMessage({
          type: "warning",
          feature: "image-enhancement",
          message: errorMessage(error),
        });
      }
    }
    const detectionBitmap = enhancedBitmap ?? message.bitmap;
    const result = landmarker.detectForVideo(detectionBitmap, timestampMs);
    const pose = result.poseLandmarks[0];
    const hands: [HandPoints, HandPoints] = [
      result.leftHandLandmarks[0]?.slice(),
      result.rightHandLandmarks[0]?.slice(),
    ];
    const inUse = getHandInUse(
      pose,
      message.bitmap.width,
      message.bitmap.height,
    );
    const detector = handLandmarker;
    if (detector) {
      try {
        await rescueMissingHands(
          detector,
          detectionBitmap,
          pose,
          hands,
          inUse,
        );
      } catch (error) {
        if (handLandmarker === detector) {
          handLandmarker = null;
          detector.close();
        }
        scope.postMessage({
          type: "warning",
          feature: "hand-recovery",
          message: `Hand recovery stopped after an inference error: ${errorMessage(error)}`,
        });
      }
    }
    const rawPacked = packLandmarks(result, hands);
    applyHandHold(pose, hands);
    const inferenceMs = performance.now() - start;
    const packed = packLandmarks(result, hands);
    const features = build98Features(
      result,
      hands,
      message.bitmap.width,
      message.bitmap.height,
      message.maxSpanS,
    );
    const buffer = packed.landmarks.buffer;
    const rawBuffer = rawPacked.landmarks.buffer;
    scope.postMessage(
      {
        type: "frame",
        seq: message.seq,
        captureTime: message.captureTime,
        maxSpanS: message.maxSpanS,
        width: message.bitmap.width,
        height: message.bitmap.height,
        poseCount: packed.poseCount,
        leftCount: packed.leftCount,
        rightCount: packed.rightCount,
        rawLeftCount: rawPacked.leftCount,
        rawRightCount: rawPacked.rightCount,
        faceCount: packed.faceCount,
        inferenceMs,
        landmarks: buffer,
        rawLandmarks: rawBuffer,
        features,
      },
      [buffer, rawBuffer],
    );
  } catch (error) {
    const messageText =
      error instanceof Error ? error.message : "MediaPipe inference failed.";
    sendError(messageText, false);
  } finally {
    enhancedBitmap?.close();
    message.bitmap.close();
    busy = false;
    if (closed) finishClose();
  }
}

scope.onmessage = (event) => {
  if (event.data.type === "init") {
    void initialize();
    return;
  }
  if (event.data.type === "close") {
    closed = true;
    if (!initializing && !busy) finishClose();
    return;
  }
  if (event.data.type === "frame") {
    void processFrame(event.data);
  }
};
```

---

# FILE: `frontend/src/workers/imageEnhancement.ts`

```typescript
const SAMPLE_SIZE = 64;
const TILE_GRID = 8;
const HISTOGRAM_SIZE = 256;
const LAB_EPSILON = 216 / 24389;
const LAB_KAPPA = 24389 / 27;

function srgbToLinear(value: number): number {
  const normalized = value / 255;
  return normalized <= 0.04045
    ? normalized / 12.92
    : ((normalized + 0.055) / 1.055) ** 2.4;
}

function linearToSrgb(value: number): number {
  const clamped = Math.max(0, Math.min(1, value));
  return clamped <= 0.0031308
    ? clamped * 12.92
    : 1.055 * clamped ** (1 / 2.4) - 0.055;
}

function labTransfer(value: number): number {
  return value > LAB_EPSILON
    ? Math.cbrt(value)
    : (LAB_KAPPA * value + 16) / 116;
}

function labInverse(value: number): number {
  const cube = value ** 3;
  return cube > LAB_EPSILON
    ? cube
    : (116 * value - 16) / LAB_KAPPA;
}

function rgbToLabInto(
  redByte: number,
  greenByte: number,
  blueByte: number,
  result: number[],
) {
  const red = srgbToLinear(redByte);
  const green = srgbToLinear(greenByte);
  const blue = srgbToLinear(blueByte);
  const x = (0.4124564 * red + 0.3575761 * green + 0.1804375 * blue) / 0.95047;
  const y = 0.2126729 * red + 0.7151522 * green + 0.072175 * blue;
  const z = (0.0193339 * red + 0.119192 * green + 0.9503041 * blue) / 1.08883;
  const fx = labTransfer(x);
  const fy = labTransfer(y);
  const fz = labTransfer(z);
  result[0] = 116 * fy - 16;
  result[1] = 500 * (fx - fy);
  result[2] = 200 * (fy - fz);
}

function labToRgbInto(
  lightness: number,
  a: number,
  b: number,
  result: number[],
) {
  const fy = (lightness + 16) / 116;
  const x = 0.95047 * labInverse(fy + a / 500);
  const y = labInverse(fy);
  const z = 1.08883 * labInverse(fy - b / 200);
  const red = 3.2404542 * x - 1.5371385 * y - 0.4985314 * z;
  const green = -0.969266 * x + 1.8760108 * y + 0.041556 * z;
  const blue = 0.0556434 * x - 0.2040259 * y + 1.0572252 * z;
  result[0] = Math.round(linearToSrgb(red) * 255);
  result[1] = Math.round(linearToSrgb(green) * 255);
  result[2] = Math.round(linearToSrgb(blue) * 255);
}

function measureLighting(bitmap: ImageBitmap): { mean: number; std: number } {
  const sample = new OffscreenCanvas(SAMPLE_SIZE, SAMPLE_SIZE);
  const context = sample.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not create the lighting-sample canvas.");
  context.drawImage(bitmap, 0, 0, SAMPLE_SIZE, SAMPLE_SIZE);
  const pixels = context.getImageData(0, 0, SAMPLE_SIZE, SAMPLE_SIZE).data;
  let sum = 0;
  let sumSquares = 0;
  let count = 0;
  for (let offset = 0; offset < pixels.length; offset += 4) {
    const gray =
      0.299 * pixels[offset] +
      0.587 * pixels[offset + 1] +
      0.114 * pixels[offset + 2];
    sum += gray;
    sumSquares += gray * gray;
    count += 1;
  }
  const mean = sum / count;
  return { mean, std: Math.sqrt(Math.max(0, sumSquares / count - mean * mean)) };
}

function buildTileLut(
  lightness: Uint8Array,
  width: number,
  xStart: number,
  yStart: number,
  xEnd: number,
  yEnd: number,
  clipFactor: number,
): Uint8Array {
  const histogram = new Uint32Array(HISTOGRAM_SIZE);
  const tileWidth = xEnd - xStart;
  const tileHeight = yEnd - yStart;
  const tileArea = tileWidth * tileHeight;
  for (let y = yStart; y < yEnd; y++) {
    const row = y * width;
    for (let x = xStart; x < xEnd; x++) {
      histogram[lightness[row + x]] += 1;
    }
  }

  const clipLimit = Math.max(
    1,
    Math.floor((clipFactor * tileArea) / HISTOGRAM_SIZE),
  );
  let clipped = 0;
  for (let i = 0; i < HISTOGRAM_SIZE; i++) {
    if (histogram[i] > clipLimit) {
      clipped += histogram[i] - clipLimit;
      histogram[i] = clipLimit;
    }
  }
  const batch = Math.floor(clipped / HISTOGRAM_SIZE);
  const residual = clipped - batch * HISTOGRAM_SIZE;
  if (batch > 0) {
    for (let i = 0; i < HISTOGRAM_SIZE; i++) histogram[i] += batch;
  }
  if (residual > 0) {
    const step = Math.max(Math.floor(HISTOGRAM_SIZE / residual), 1);
    for (let i = 0, remaining = residual; remaining > 0; i += step) {
      histogram[i] += 1;
      remaining -= 1;
    }
  }

  const lut = new Uint8Array(HISTOGRAM_SIZE);
  let cumulative = 0;
  const scale = 255 / tileArea;
  for (let i = 0; i < HISTOGRAM_SIZE; i++) {
    cumulative += histogram[i];
    lut[i] = Math.min(255, Math.round(cumulative * scale));
  }
  return lut;
}

function tileBlend(position: number): [number, number, number] {
  const lower = Math.floor(position);
  const weight = position - lower;
  if (lower < 0) return [0, 0, 0];
  if (lower >= TILE_GRID - 1) {
    return [TILE_GRID - 1, TILE_GRID - 1, 0];
  }
  return [lower, lower + 1, weight];
}

function applyClahe(
  image: ImageData,
  width: number,
  height: number,
  clipFactor: number,
  gammaLut: Uint8Array | null,
) {
  const lightness = new Uint8Array(width * height);
  const labA = new Float32Array(width * height);
  const labB = new Float32Array(width * height);
  const lab = [0, 0, 0];
  const data = image.data;

  for (let pixel = 0, offset = 0; pixel < lightness.length; pixel++, offset += 4) {
    if (gammaLut) {
      data[offset] = gammaLut[data[offset]];
      data[offset + 1] = gammaLut[data[offset + 1]];
      data[offset + 2] = gammaLut[data[offset + 2]];
    }
    rgbToLabInto(data[offset], data[offset + 1], data[offset + 2], lab);
    lightness[pixel] = Math.max(0, Math.min(255, Math.round(lab[0] * 2.55)));
    labA[pixel] = lab[1];
    labB[pixel] = lab[2];
  }

  const tileLuts = new Array<Uint8Array>(TILE_GRID * TILE_GRID);
  for (let tileY = 0; tileY < TILE_GRID; tileY++) {
    const yStart = Math.floor((tileY * height) / TILE_GRID);
    const yEnd = Math.floor(((tileY + 1) * height) / TILE_GRID);
    for (let tileX = 0; tileX < TILE_GRID; tileX++) {
      const xStart = Math.floor((tileX * width) / TILE_GRID);
      const xEnd = Math.floor(((tileX + 1) * width) / TILE_GRID);
      tileLuts[tileY * TILE_GRID + tileX] = buildTileLut(
        lightness,
        width,
        xStart,
        yStart,
        xEnd,
        yEnd,
        clipFactor,
      );
    }
  }

  const rgb = [0, 0, 0];
  for (let y = 0; y < height; y++) {
    const [topTile, bottomTile, yWeight] = tileBlend(
      ((y + 0.5) * TILE_GRID) / height - 0.5,
    );
    for (let x = 0; x < width; x++) {
      const [leftTile, rightTile, xWeight] = tileBlend(
        ((x + 0.5) * TILE_GRID) / width - 0.5,
      );
      const pixel = y * width + x;
      const originalLightness = lightness[pixel];
      const top =
        tileLuts[topTile * TILE_GRID + leftTile][originalLightness] *
          (1 - xWeight) +
        tileLuts[topTile * TILE_GRID + rightTile][originalLightness] * xWeight;
      const bottom =
        tileLuts[bottomTile * TILE_GRID + leftTile][originalLightness] *
          (1 - xWeight) +
        tileLuts[bottomTile * TILE_GRID + rightTile][originalLightness] *
          xWeight;
      const adjustedLightness =
        ((top * (1 - yWeight) + bottom * yWeight) * 100) / 255;
      labToRgbInto(adjustedLightness, labA[pixel], labB[pixel], rgb);
      const offset = pixel * 4;
      data[offset] = rgb[0];
      data[offset + 1] = rgb[1];
      data[offset + 2] = rgb[2];
    }
  }
}

export async function enhanceForDetection(
  bitmap: ImageBitmap,
): Promise<ImageBitmap | null> {
  if (typeof OffscreenCanvas === "undefined") {
    throw new Error("OffscreenCanvas is not available in this browser worker.");
  }
  const { mean, std } = measureLighting(bitmap);
  if (mean > 90 && mean < 170 && std > 50) return null;

  const width = bitmap.width;
  const height = bitmap.height;
  if (width < TILE_GRID || height < TILE_GRID) {
    throw new Error("Camera frame is too small for adaptive enhancement.");
  }
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext("2d", { willReadFrequently: true });
  if (!context) throw new Error("Could not create the enhancement canvas.");
  context.drawImage(bitmap, 0, 0);
  const image = context.getImageData(0, 0, width, height);

  let gammaLut: Uint8Array | null = null;
  if (mean < 90 || mean > 170) {
    const gamma = Math.max(
      0.55,
      Math.min(1.8, Math.log(115 / 255) / Math.log(Math.max(mean, 1) / 255)),
    );
    gammaLut = new Uint8Array(256);
    for (let i = 0; i < gammaLut.length; i++) {
      gammaLut[i] = Math.floor(255 * (i / 255) ** gamma);
    }
  }
  applyClahe(image, width, height, std < 35 ? 3 : 2, gammaLut);
  context.putImageData(image, 0, 0);
  return createImageBitmap(canvas);
}
```

---

# FILE: `frontend/src/lib/signDetectionRules.ts`

```typescript
import type { SignDetectionConfig } from "./sign_detection_config";

export interface SignBoundaryState {
  validStartPose: boolean;
  validFeaturePose: boolean;
  validLoweredPose: boolean;
  raised: boolean;
  bothDown: boolean;
}

interface SignDeadline {
  endedAt: number;
  reason: "inactivity" | "maximum";
}

export function isRecognitionSessionCurrent(
  cameraActive: boolean,
  currentSessionId: string,
  submittedSessionId: string,
  currentGeneration: number,
  submittedGeneration: number,
): boolean {
  return (
    cameraActive &&
    currentSessionId === submittedSessionId &&
    currentGeneration === submittedGeneration
  );
}

export function isSignLongEnoughForRecognition(
  durationMs: number,
  config: SignDetectionConfig,
): boolean {
  return (
    Number.isFinite(durationMs) &&
    durationMs >= config.RECORDING.MIN_SUBMISSION_DURATION_MS
  );
}

export function getWaistLineY(
  shoulderY: number,
  hipY: number | null,
  shoulderWidth: number,
  config: SignDetectionConfig,
): number {
  if (hipY === null) {
    return (
      shoulderY +
      config.TRACKING.WAIST_LINE_FALLBACK_SHOULDER_FACTOR * shoulderWidth
    );
  }
  return (
    shoulderY +
    (hipY - shoulderY) * config.START.WAIST_LINE_TORSO_FRACTION
  );
}

export function hasMeaningfulSignMovement(
  anchor: readonly number[],
  current: readonly number[],
  config: SignDetectionConfig,
): boolean {
  if (anchor.length !== 98 || current.length !== 98) return false;

  const rmsDelta = (start: number, end: number) => {
    let squaredDelta = 0;
    for (let index = start; index < end; index++) {
      const delta = current[index] - anchor[index];
      if (!Number.isFinite(delta)) return 0;
      squaredDelta += delta * delta;
    }
    return Math.sqrt(squaredDelta / (end - start));
  };

  const handGroups = [
    { flag: 95, shape: [0, 33], palm: [66, 72], wrist: [78, 80] },
    { flag: 96, shape: [33, 66], palm: [72, 78], wrist: [80, 82] },
  ] as const;

  return handGroups.some(({ flag, shape, palm, wrist }) => {
    if (anchor[flag] !== 1 || current[flag] !== 1) return false;
    return (
      rmsDelta(shape[0], shape[1]) >=
        config.END.HAND_SHAPE_MOVEMENT_RMS_THRESHOLD ||
      rmsDelta(palm[0], palm[1]) >=
        config.END.PALM_MOVEMENT_RMS_THRESHOLD ||
      rmsDelta(wrist[0], wrist[1]) >=
        config.END.WRIST_MOVEMENT_RMS_THRESHOLD
    );
  });
}

function isVisiblePoint(
  landmarks: Float32Array,
  index: number,
  minVisibility: number,
): boolean {
  const offset = index * 5;
  return (
    Number.isFinite(landmarks[offset]) &&
    Number.isFinite(landmarks[offset + 1]) &&
    Number.isFinite(landmarks[offset + 3]) &&
    landmarks[offset + 3] >= minVisibility
  );
}

export function evaluateSignBoundary(
  landmarks: Float32Array,
  poseCount: number,
  width: number,
  height: number,
  config: SignDetectionConfig,
): SignBoundaryState {
  const emptyState: SignBoundaryState = {
    validStartPose: false,
    validFeaturePose: false,
    validLoweredPose: false,
    raised: false,
    bothDown: false,
  };
  if (
    poseCount !== 8 ||
    landmarks.length < 40 ||
    !Number.isFinite(width) ||
    !Number.isFinite(height) ||
    width <= 0 ||
    height <= 0
  ) {
    return emptyState;
  }

  const startVisibility = config.START.POSE_VISIBILITY_THRESHOLD;
  const shoulderVisibility = config.TRACKING.POSE_VISIBILITY_THRESHOLD;
  const lowerVisibility = config.END.LOWERED_WRIST_VISIBILITY_THRESHOLD;
  const shouldersVisible =
    isVisiblePoint(landmarks, 0, shoulderVisibility) &&
    isVisiblePoint(landmarks, 1, shoulderVisibility);
  const leftStartVisible = isVisiblePoint(landmarks, 4, startVisibility);
  const rightStartVisible = isVisiblePoint(landmarks, 5, startVisibility);
  const leftLowerVisible = isVisiblePoint(landmarks, 4, lowerVisibility);
  const rightLowerVisible = isVisiblePoint(landmarks, 5, lowerVisibility);

  const shoulderWidth = Math.hypot(
    (landmarks[0] - landmarks[5]) * width,
    (landmarks[1] - landmarks[6]) * height,
  );
  if (
    !shouldersVisible ||
    !Number.isFinite(shoulderWidth) ||
    shoulderWidth <
      config.TRACKING.MIN_SHOULDER_WIDTH_PX
  ) {
    return emptyState;
  }

  const leftHipVisible = isVisiblePoint(landmarks, 6, shoulderVisibility);
  const rightHipVisible = isVisiblePoint(landmarks, 7, shoulderVisibility);
  const shoulderY = ((landmarks[1] + landmarks[6]) / 2) * height;
  const hipY =
    leftHipVisible &&
    rightHipVisible &&
    Number.isFinite(landmarks[31]) &&
    Number.isFinite(landmarks[36])
      ? ((landmarks[31] + landmarks[36]) / 2) * height
      : null;
  const waistY = getWaistLineY(
    shoulderY,
    hipY,
    shoulderWidth,
    config,
  );
  const leftLevel = waistY - landmarks[21] * height;
  const rightLevel = waistY - landmarks[26] * height;
  const validStartPose = leftStartVisible || rightStartVisible;
  const validFeaturePose = leftStartVisible && rightStartVisible;
  const validLoweredPose = leftLowerVisible && rightLowerVisible;
  const raiseMargin =
    config.START.HAND_RAISE_MARGIN_SW * shoulderWidth;
  const lowerMargin =
    config.END.HAND_LOWER_MARGIN_SW * shoulderWidth;

  return {
    validStartPose,
    validFeaturePose,
    validLoweredPose,
    raised:
      (leftStartVisible && leftLevel > raiseMargin) ||
      (rightStartVisible && rightLevel > raiseMargin),
    bothDown:
      validLoweredPose &&
      leftLevel <= -lowerMargin &&
      rightLevel <= -lowerMargin,
  };
}

export function getSignEndDeadline(
  now: number,
  startedAt: number,
  lastMovementAt: number,
  inactivityTimeoutMs: number,
  trackingLostAt: number | null,
  config: SignDetectionConfig,
): SignDeadline | null {
  const maximumDeadline =
    startedAt + config.RECORDING.MAX_DURATION_MS;
  if (now >= maximumDeadline) {
    return { endedAt: maximumDeadline, reason: "maximum" };
  }
  if (!config.END.INACTIVITY_FALLBACK_ENABLED) return null;

  const inactivityDeadline = lastMovementAt + inactivityTimeoutMs;
  if (now < inactivityDeadline) return null;
  if (
    trackingLostAt !== null &&
    now < trackingLostAt + config.TRACKING.HAND_LOSS_GRACE_MS
  ) {
    return null;
  }

  return {
    endedAt:
      trackingLostAt === null
        ? inactivityDeadline
        : Math.max(
            inactivityDeadline,
            trackingLostAt + config.TRACKING.HAND_LOSS_GRACE_MS,
          ),
    reason: "inactivity",
  };
}
```

---

# FILE: `frontend/src/lib/sign_detection_config.ts`

```typescript
export const SIGN_DETECTION_CONFIG = {
  START: {
    // Estimate the waist line this far down the torso from shoulders to hips.
    WAIST_LINE_TORSO_FRACTION: 0.65,
    // A wrist must clear this margin above the waist line to start.
    HAND_RAISE_MARGIN_SW: 0.05,
    // Shoulders and the raised wrist must meet this visibility to start.
    POSE_VISIBILITY_THRESHOLD: 0.5,
    // Start on the first qualifying frame; this avoids an artificial delay.
    CONFIRMATION_FRAMES: 1,
  },
  END: {
    // Both wrists must clear this margin below the waist line to end.
    HAND_LOWER_MARGIN_SW: 0.18,
    // Lowered wrists use a lower confidence floor than raised wrists.
    LOWERED_WRIST_VISIBILITY_THRESHOLD: 0.25,
    // End on the first frame where both wrists are clearly lowered.
    BOTH_HANDS_DOWN_CONFIRMATION_FRAMES: 1,
    // Enable the inactivity timeout as a fallback to the hands-down boundary.
    INACTIVITY_FALLBACK_ENABLED: true,
    // The fallback defaults to six seconds of inactivity.
    INACTIVITY_TIMEOUT_DEFAULT_MS: 6000,
    // The fallback slider cannot be set below two seconds.
    INACTIVITY_TIMEOUT_MIN_MS: 2000,
    // The fallback setting is capped at six seconds.
    INACTIVITY_TIMEOUT_MAX_MS: 6000,
    // The fallback slider changes in half-second steps.
    INACTIVITY_TIMEOUT_STEP_MS: 500,
    // After timeout finalization, require this many down frames before re-arming.
    RELEASE_LATCH_CONFIRMATION_FRAMES: 6,
    // Hand-shape movement at or above this RMS delta refreshes inactivity.
    HAND_SHAPE_MOVEMENT_RMS_THRESHOLD: 0.03,
    // Palm-direction movement at or above this RMS delta refreshes inactivity.
    PALM_MOVEMENT_RMS_THRESHOLD: 0.04,
    // Wrist movement at or above this RMS delta refreshes inactivity.
    WRIST_MOVEMENT_RMS_THRESHOLD: 0.025,
  },
  RECORDING: {
    // A sign can never be recorded for longer than six seconds.
    MAX_DURATION_MS: 6000,
    // At least one valid landmark frame is required before recognition.
    MIN_VALID_LANDMARK_FRAMES: 1,
    // Shorter clips are discarded instead of being sent for recognition.
    MIN_SUBMISSION_DURATION_MS: 1000,
    // Bound each raw landmark buffer by reducing its sampling stride.
    MAX_RAW_LANDMARK_FRAMES: 600,
  },
  TRACKING: {
    // Brief loss pauses only the inactivity fallback, never the hard cap.
    HAND_LOSS_GRACE_MS: 250,
    // Holistic pose output must meet this confidence for tracking decisions.
    POSE_VISIBILITY_THRESHOLD: 0.5,
    // Holistic pose detection and presence use this model confidence.
    HOLISTIC_POSE_CONFIDENCE: 0.5,
    // Holistic hand landmarks use this model confidence threshold.
    HOLISTIC_HAND_LANDMARKS_CONFIDENCE: 0.5,
    // Rescue hand detection uses this minimum detection confidence.
    HAND_RESCUE_DETECTION_CONFIDENCE: 0.4,
    // Rescue hand detection uses this minimum presence confidence.
    HAND_RESCUE_PRESENCE_CONFIDENCE: 0.4,
    // Rescue hand tracking uses this minimum tracking confidence.
    HAND_RESCUE_TRACKING_CONFIDENCE: 0.4,
    // Estimate the waist line this far below shoulders when hips are not visible.
    WAIST_LINE_FALLBACK_SHOULDER_FACTOR: 0.8,
    // Recovered hands farther from their wrist anchor are rejected.
    HAND_RESCUE_MAX_DISTANCE: 0.3,
    // Candidate hands closer than this are treated as duplicate detections.
    HAND_DUPLICATE_DISTANCE: 0.03,
    // Wrist-centered rescue crops are never smaller than this.
    HAND_RESCUE_MIN_CROP_SIZE_PX: 64,
    // Both clipping and hand recovery require this minimum shoulder width.
    MIN_SHOULDER_WIDTH_PX: 1,
    // The rescue detector can return both hands in one inference.
    HAND_LANDMARKER_MAX_HANDS: 2,
    // These native-pixel crop proportions are tried for wrist-centered rescue.
    HAND_RESCUE_ROI_SCALES: [0.3, 0.45, 0.6],
    // Held hand landmarks expire after this many processed frames.
    HAND_HOLD_MAX_AGE_FRAMES: 4,
  },
  RECOGNITION: {
    // A single slow recognition request cannot hold the queue indefinitely.
    REQUEST_TIMEOUT_MS: 15000,
  },
  CONTINUOUS_DETECTION: {
    // Schedule capture at approximately 30 frames per second.
    CAPTURE_INTERVAL_MS: 33,
    // Bound outstanding frames when using the retained server-stream path.
    MAX_PENDING_STREAM_FRAMES: 3,
    // Bound serialized image data waiting in the retained server-stream path.
    MAX_PENDING_STREAM_BYTES: 256 * 1024,
    // Reset server-stream frame backpressure after this long without an ack.
    STREAM_ACK_TIMEOUT_MS: 1500,
    // Bound per-frame send-time metadata kept for server-stream acknowledgements.
    MAX_FRAME_TIMESTAMPS: 12,
  },
  SESSION: {
    // Queued recognition work must not submit after its camera session stops.
    PREVENT_POST_STOP_SUBMISSIONS: true,
  },
} as const;

export type SignDetectionConfig = typeof SIGN_DETECTION_CONFIG;
```

---

# FILE: `frontend/src/lib/liveStore.ts`

```typescript
export interface V2Skeleton {
  pose: (number[] | null)[];
  hands: ((number[] | null)[] | null)[];
  face: (number[] | null)[];
  face_full?: (number[] | null)[];
  face_ok?: boolean;
  hands_present?: boolean[];
  held?: boolean[];
  W?: number;
  H?: number;
}

export interface V2Debug {
  rule: string;
  part_on: boolean;
  win: number;
  candidates: string[];
  ranking: number[];
  dl_order: number[];
  dtw_order: number[];
  fused: number[];
  p: number[];
  r: (number | null)[];
  part_names: string[];
  part_r: (number | null)[];
  p1: number;
  dl_margin: number;
  d_margin: number;
  gap: number;
  deep: boolean;
  mask_fallback: boolean;
}

export interface V2Result {
  label: string;
  confidence: number;
  flag?: string;
  low?: boolean;
  note?: string;
  tta_stability?: number;
  r_best?: number | null;
  dtw_active?: boolean;
  infer_ms?: number;
  debug?: V2Debug | null;
}

export interface LiveState {
  skeleton: V2Skeleton | null;
  skeletonAt: number;
  state: string;
  mode: string;
  raised: boolean;
  awaitingRelease: boolean;
  faceOk: boolean;
  handsVisible: number;
  handsRaised: number;
  recS: number;
  recN: number;
  inactivityS: number;
  processFps: number;
  captureFps: number;
  droppedFrames: number;
  inferMs: number;
  result: V2Result | null;
  resultAt: number;
}

export const live: LiveState = {
  skeleton: null,
  skeletonAt: 0,
  state: "IDLE",
  mode: "auto",
  raised: false,
  awaitingRelease: false,
  faceOk: false,
  handsVisible: 0,
  handsRaised: 0,
  recS: 0,
  recN: 0,
  inactivityS: 0,
  processFps: 0,
  captureFps: 0,
  droppedFrames: 0,
  inferMs: 0,
  result: null,
  resultAt: 0,
};

export function setLive(patch: Partial<LiveState>) {
  Object.assign(live, patch);
}

type Listener = () => void;
const listeners = new Set<Listener>();

/** Called only when a finished recognition arrives (low frequency). */
export function emitResult() {
  listeners.forEach((l) => l());
}

export function subscribeResult(l: Listener) {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
}

export function resetLive() {
  setLive({
    skeleton: null,
    skeletonAt: 0,
    state: "IDLE",
    raised: false,
    awaitingRelease: false,
    faceOk: false,
    handsVisible: 0,
    handsRaised: 0,
    recS: 0,
    recN: 0,
    inactivityS: 0,
    processFps: 0,
    droppedFrames: 0,
    inferMs: 0,
    result: null,
    resultAt: 0,
  });
  emitResult();
}
```

---

# FILE: `frontend/src/components/camera/CameraFramingGuide.tsx`

```tsx
"use client";
import React, { useEffect, useRef, useState } from "react";
import { live } from "@/lib/liveStore";
import { SIGN_DETECTION_CONFIG } from "@/lib/sign_detection_config";
import { Camera, CameraOff, Timer } from "lucide-react";

type Status =
  | "pose_incomplete"
  | "no_face"
  | "face_lost"
  | "face_outside"
  | "hands_missing"
  | "good";

type SignPhase = "ready" | "active" | "ended" | "awaiting_release";

const MESSAGE: Record<Status, string> = {
  pose_incomplete: "Center your upper body",
  no_face: "Face not detected",
  face_lost: "Face tracking lost",
  face_outside: "Move face into frame",
  hands_missing: "Keep both hands in frame",
  good: "Framing ready",
};

const REQUIRED_POSE_POINTS = [0, 1, 2, 3, 4, 5];
const REQUIRED_HAND_POINTS = [0, 1, 4, 5, 8, 9, 12, 13, 16, 17, 20];
const FACE_RESULT_FRESH_MS = 350;

function isPointVisible(point: number[] | null | undefined): boolean {
  return !!point && Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

export function CameraFramingGuide({
  cameraActive,
  inactivityFallbackS,
  processing = false,
  startDisabled = false,
  onCameraToggle,
}: {
  cameraActive: boolean;
  inactivityFallbackS: number;
  processing?: boolean;
  startDisabled?: boolean;
  onCameraToggle: () => void;
}) {
  const [status, setStatus] = useState<Status>("pose_incomplete");
  const [signPhase, setSignPhase] = useState<SignPhase>("ready");
  const [elapsedS, setElapsedS] = useState(0);
  const [inactivityS, setInactivityS] = useState(0);
  const wasSigningRef = useRef(false);
  const lastFaceDetectedAtRef = useRef(0);
  const endedUntilRef = useRef(0);

  useEffect(() => {
    if (!cameraActive) {
      wasSigningRef.current = false;
      lastFaceDetectedAtRef.current = 0;
      endedUntilRef.current = 0;
      return;
    }

    const id = setInterval(() => {
      const now = performance.now();
      const signing = live.state === "SIGN";
      if (signing) {
        wasSigningRef.current = true;
        setSignPhase("active");
        setElapsedS(live.recS);
        setInactivityS(live.inactivityS);
      } else {
        if (wasSigningRef.current) {
          wasSigningRef.current = false;
          endedUntilRef.current = now + 1400;
        }
        setElapsedS(0);
        setInactivityS(0);
        if (live.awaitingRelease) setSignPhase("awaiting_release");
        else if (now < endedUntilRef.current) setSignPhase("ended");
        else setSignPhase("ready");
      }

      const sk = live.skeleton;
      const fresh = !!sk && performance.now() - live.skeletonAt < 500;
      let next: Status;
      const poseVisible =
        fresh &&
        !!sk &&
        REQUIRED_POSE_POINTS.every((index) => {
          const point = sk.pose[index];
          return (
            isPointVisible(point) &&
            (point?.[3] ?? 0) >=
              SIGN_DETECTION_CONFIG.TRACKING.POSE_VISIBILITY_THRESHOLD
          );
        });
      const faceVisible =
        fresh &&
        !!sk &&
        now - live.skeletonAt <= FACE_RESULT_FRESH_MS &&
        live.faceOk &&
        (sk.face_full ?? sk.face).length === 21 &&
        (sk.face_full ?? sk.face).every(isPointVisible);
      const facePoints = sk ? (sk.face_full ?? sk.face) : [];
      const faceOutside =
        faceVisible &&
        facePoints.some(
          (point) =>
            (point?.[0] ?? 0) < 0 ||
            (point?.[0] ?? 0) > 1 ||
            (point?.[1] ?? 0) < 0 ||
            (point?.[1] ?? 0) > 1,
        );
      if (faceVisible && !faceOutside) lastFaceDetectedAtRef.current = now;
      const faceTemporarilyLost =
        !faceVisible &&
        lastFaceDetectedAtRef.current > 0 &&
        now - lastFaceDetectedAtRef.current < 450;
      const handsVisible =
        fresh &&
        !!sk &&
        sk.hands.length >= 2 &&
        [0, 1].every((handIndex) => {
          const hand = sk.hands[handIndex];
          return (
            !!hand &&
            REQUIRED_HAND_POINTS.every((pointIndex) =>
              isPointVisible(hand[pointIndex])
            )
          );
        });

      if (faceOutside) next = "face_outside";
      else if (!poseVisible) next = "pose_incomplete";
      else if (!faceVisible) next = faceTemporarilyLost ? "face_lost" : "no_face";
      else if (!handsVisible) next = "hands_missing";
      else next = "good";

      setStatus(next);
    }, 100);

    return () => clearInterval(id);
  }, [cameraActive]);

  const maximumDurationS =
    SIGN_DETECTION_CONFIG.RECORDING.MAX_DURATION_MS / 1000;
  const timerProgress = Math.min(
    1,
    Math.max(
      inactivityS / Math.max(inactivityFallbackS, 0.1),
      elapsedS / maximumDurationS,
    ),
  );
  const remainingS = Math.min(
    Math.max(0, inactivityFallbackS - inactivityS),
    Math.max(0, maximumDurationS - elapsedS),
  );
  const signMessage =
    signPhase === "active"
      ? `Recording · ${elapsedS.toFixed(1)}s`
      : processing
        ? "Processing…"
        : signPhase === "awaiting_release"
          ? "Lower both hands"
          : signPhase === "ended"
            ? "Ready for next sign"
            : "Waiting for sign";

  const active = cameraActive && signPhase === "active";

  /* ========================================================
     STATE 1: CAMERA IS OFF
     ======================================================== */
  if (!cameraActive) {
    return (
      <div className="pointer-events-none absolute bottom-4 left-1/2 z-40 w-[min(90%,22rem)] -translate-x-1/2">
        <div className="pointer-events-auto flex items-center justify-between gap-4 rounded-2xl border border-white/10 bg-[#12161f] p-3.5 shadow-2xl ring-1 ring-black/20 backdrop-blur-xl">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white">Turn camera on</p>
          </div>
          <button
            type="button"
            onClick={onCameraToggle}
            disabled={startDisabled}
            aria-label="Turn camera on"
            title={startDisabled ? "Backend offline" : "Turn camera on"}
            className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl bg-accent-primary px-3 text-xs font-semibold text-[#07120d] shadow-sm transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
          >
            <Camera size={14} />
            Start Camera
          </button>
        </div>
      </div>
    );
  }

  /* ========================================================
     STATE 2: CAMERA IS ON (Exact same container and design)
     ======================================================== */
  return (
    <div
      className="pointer-events-none absolute bottom-4 left-1/2 z-40 w-[min(90%,22rem)] -translate-x-1/2"
      aria-live="polite"
    >
      <div className="pointer-events-auto relative overflow-hidden rounded-2xl border border-white/10 bg-[#12161f] p-3.5 shadow-2xl ring-1 ring-black/20 backdrop-blur-xl">
        <div className="flex items-center justify-between gap-4">
          {/* Status Text Info */}
          <div className="min-w-0">
            <p className="text-sm font-semibold text-white truncate">
              {signMessage}
            </p>
            <p className="text-xs text-gray-400 truncate">
              {MESSAGE[status]}
            </p>
          </div>

          {/* Action Button & Timer */}
          <div className="flex shrink-0 items-center gap-2">
            {active && (
              <span
                title={`Inactivity fallback: ${remainingS.toFixed(1)}s`}
                className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/5 px-2 py-1 text-xs tabular-nums text-white/70"
              >
                <Timer size={12} />
                {remainingS.toFixed(1)}s
              </span>
            )}
            <button
              type="button"
              onClick={onCameraToggle}
              aria-label="Stop camera"
              title="Stop camera"
              className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-xl border border-red-500/30 bg-red-500/10 px-3 text-xs font-semibold text-red-400 shadow-sm transition hover:bg-red-500/20 active:scale-[0.98]"
            >
              <CameraOff size={14} />
              Stop Camera
            </button>
          </div>
        </div>

        {/* Subtle timer line during active recording */}
        {active && (
          <div className="absolute bottom-0 left-0 right-0 h-[2px] bg-white/5">
            <div
              className="h-full bg-gradient-to-r from-emerald-400 to-teal-300 transition-[width] duration-100"
              style={{ width: `${timerProgress * 100}%` }}
            />
          </div>
        )}
      </div>
    </div>
  );
}
```

---

# FILE: `frontend/src/components/camera/HolisticSkeletonOverlay.tsx`

```tsx
"use client";
import React, { useEffect, useRef } from "react";
import { live, V2Skeleton } from "@/lib/liveStore";

const VIS_MIN = 0.5;

const SMOOTH_TAU_MS = 35; // pose/hands smoothing
const MAX_HOLD_MS = 600;
const DROPOUT_GRACE_MS = 150;
const FACE_RESULT_FRESH_MS = 350;

// ── face box tuning ──
const FACE_POS_MIN_CUTOFF = 1.5;
const FACE_POS_BETA = 0.05;
const FACE_SIZE_MIN_CUTOFF = 0.8;
const FACE_SIZE_BETA = 0.01;
const FACE_RENDER_TAU_MS = 35;
const FACE_STROKE_W = 0.8; // thin line
const FACE_CORNER_LEN = 0.16; // bracket arm length as fraction of box width
const FACE_HEIGHT_RATIO = 1.35; // height = width * this
const FACE_SHIFT_UP = 0.12; // moves box up to cover the forehead

const POSE_EDGES: [number, number][] = [
  [0, 1],
  [0, 2],
  [2, 4],
  [1, 3],
  [3, 5],
];
const HAND_EDGES: [number, number][] = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [0, 5],
  [5, 6],
  [6, 7],
  [7, 8],
  [5, 9],
  [9, 10],
  [10, 11],
  [11, 12],
  [9, 13],
  [13, 14],
  [14, 15],
  [15, 16],
  [13, 17],
  [17, 18],
  [18, 19],
  [19, 20],
  [0, 17],
];

const POSE_DOT_R = 3;
const POSE_LINE_W = 1.2;
const HAND_DOT_R = 1.7;
const HAND_WRIST_DOT_R = 2.2;
const HAND_LINE_W = 1.6;
const COL_POSE_LINE = "rgba(255, 255, 255, 0.20)";
const COL_POSE_OK = "rgba(0, 255, 0, 0.75)";
const COL_POSE_LOW = "rgba(255, 165, 0, 0.75)";
const COL_HAND_LINE = "rgba(74, 222, 128, 0.78)";
const COL_HAND_DOT = "rgba(134, 239, 172, 0.95)";
const FACE_COLORS = {
  detected: COL_HAND_LINE, // same as hand
  lost: "rgba(251, 191, 36, 1)",
  outside: "rgba(248, 113, 113, 1)",
};

type Pt = number[] | null;

function isPointUsable(point: Pt): point is number[] {
  return !!point && Number.isFinite(point[0]) && Number.isFinite(point[1]);
}

function lerpPt(a: Pt, b: Pt, k: number): Pt {
  if (!a) return b;
  if (!b) return a;
  return a.map((v, i) => v + ((b[i] ?? v) - v) * k);
}

function lerpSk(a: V2Skeleton, b: V2Skeleton, k: number): V2Skeleton {
  return {
    ...b,
    pose: b.pose.map((p, i) => lerpPt(a.pose[i] ?? null, p, k)),
    hands: b.hands.map((hb, h) => {
      const ha = a.hands[h];
      if (!hb) return null;
      if (!ha) return hb;
      return hb.map((p, i) => lerpPt(ha[i] ?? null, p, k));
    }),
    // face is NOT smoothed here: the box has its own adaptive filter.
    face_full: b.face_full,
  };
}

// ── One Euro filter: strong smoothing when still, almost none when moving ──
function smoothingFactor(dtSec: number, cutoff: number) {
  const r = 2 * Math.PI * cutoff * dtSec;
  return r / (r + 1);
}

class OneEuro {
  private xPrev: number | null = null;
  private dxPrev = 0;
  private tPrev = 0;
  constructor(
    private minCutoff: number,
    private beta: number,
    private dCutoff = 1,
  ) {}
  reset() {
    this.xPrev = null;
    this.dxPrev = 0;
  }
  filter(x: number, tMs: number) {
    if (this.xPrev === null) {
      this.xPrev = x;
      this.tPrev = tMs;
      return x;
    }
    const dt = Math.max((tMs - this.tPrev) / 1000, 1e-3);
    this.tPrev = tMs;
    const dx = (x - this.xPrev) / dt;
    this.dxPrev += smoothingFactor(dt, this.dCutoff) * (dx - this.dxPrev);
    const cutoff = this.minCutoff + this.beta * Math.abs(this.dxPrev);
    this.xPrev += smoothingFactor(dt, cutoff) * (x - this.xPrev);
    return this.xPrev;
  }
}

interface Props {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  cameraActive: boolean;
  visible: boolean;
  showRestLine?: boolean;
  mirrored?: boolean;
  fit?: "cover" | "contain";
}

export function HolisticSkeletonOverlay({
  videoRef,
  cameraActive,
  visible,
  showRestLine = true,
  mirrored = true,
  fit = "cover",
}: Props) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const faceSvgRef = useRef<SVGSVGElement | null>(null);
  const facePathRef = useRef<SVGPathElement | null>(null);
  const smoothRef = useRef<V2Skeleton | null>(null);
  const lastDrawRef = useRef(0);
  const lastPoseAtRef = useRef(0);
  const lastHandAtRef = useRef([0, 0]);
  const lastFaceAtRef = useRef(0);

  // face box filter state
  const fxRef = useRef(new OneEuro(FACE_POS_MIN_CUTOFF, FACE_POS_BETA));
  const fyRef = useRef(new OneEuro(FACE_POS_MIN_CUTOFF, FACE_POS_BETA));
  const fsRef = useRef(new OneEuro(FACE_SIZE_MIN_CUTOFF, FACE_SIZE_BETA));
  const faceTargetRef = useRef<{ cx: number; cy: number; sz: number } | null>(
    null,
  );
  const faceShownRef = useRef<{ cx: number; cy: number; sz: number } | null>(
    null,
  );
  const lastSampleAtRef = useRef(-1);

  useEffect(() => {
    const resetFace = () => {
      fxRef.current.reset();
      fyRef.current.reset();
      fsRef.current.reset();
      faceTargetRef.current = null;
      faceShownRef.current = null;
      lastSampleAtRef.current = -1;
      faceSvgRef.current?.setAttribute("visibility", "hidden");
    };

    if (!cameraActive || !visible) {
      const c = canvasRef.current;
      c?.getContext("2d")?.clearRect(0, 0, c.width, c.height);
      resetFace();
      smoothRef.current = null;
      lastPoseAtRef.current = 0;
      lastHandAtRef.current = [0, 0];
      lastFaceAtRef.current = 0;
      lastDrawRef.current = 0;
      return;
    }
    let raf = 0;
    const loop = () => {
      raf = requestAnimationFrame(loop);
      const cvs = canvasRef.current;
      const video = videoRef.current;
      if (!cvs || !video || !video.videoWidth) {
        faceSvgRef.current?.setAttribute("visibility", "hidden");
        return;
      }
      const ctx = cvs.getContext("2d");
      if (!ctx) return;

      const w = video.videoWidth,
        h = video.videoHeight;
      if (cvs.width !== w || cvs.height !== h) {
        cvs.width = w;
        cvs.height = h;
      }
      ctx.clearRect(0, 0, w, h);

      const now = performance.now();
      const incoming = live.skeleton;
      if (!incoming || now - live.skeletonAt > MAX_HOLD_MS) {
        resetFace();
        smoothRef.current = null;
        lastPoseAtRef.current = 0;
        lastHandAtRef.current = [0, 0];
        lastFaceAtRef.current = 0;
        return;
      }

      const previous = smoothRef.current;
      const hasPose =
        incoming.pose.length >= 8 &&
        incoming.pose.slice(0, 8).every((point) => isPointUsable(point));
      if (hasPose) lastPoseAtRef.current = now;
      const pose =
        hasPose ||
        !previous ||
        now - lastPoseAtRef.current > DROPOUT_GRACE_MS
          ? incoming.pose
          : previous.pose;

      const hands = incoming.hands.slice(0, 2).map((hand, index) => {
        const hasHand =
          !!hand && hand.length === 21 && hand.every(isPointUsable);
        if (hasHand) lastHandAtRef.current[index] = now;
        return hasHand ||
          !previous?.hands[index] ||
          now - lastHandAtRef.current[index] > DROPOUT_GRACE_MS
          ? hand
          : previous.hands[index];
      });

      const faceFull = incoming.face_full ?? [];
      const hasFace =
        now - live.skeletonAt <= FACE_RESULT_FRESH_MS &&
        faceFull.length === 21 &&
        faceFull.every(isPointUsable);
      if (hasFace) lastFaceAtRef.current = now;
      const temporarilyLost =
        !hasFace &&
        previous?.face_full?.length === 21 &&
        lastFaceAtRef.current > 0 &&
        now - lastFaceAtRef.current <= DROPOUT_GRACE_MS;
      const stableFace = hasFace
        ? faceFull
        : temporarilyLost
          ? previous.face_full
          : [];
      const faceOutside =
        hasFace &&
        faceFull.some(
          (point) =>
            point[0] < 0 || point[0] > 1 || point[1] < 0 || point[1] > 1,
        );
      const faceBoxState = faceOutside
        ? "outside"
        : hasFace
          ? "detected"
          : temporarilyLost
            ? "lost"
            : null;
      const sk: V2Skeleton = { ...incoming, pose, hands, face_full: stableFace };

      const dt = lastDrawRef.current ? now - lastDrawRef.current : 16;
      lastDrawRef.current = now;
      const alpha = 1 - Math.exp(-dt / SMOOTH_TAU_MS);
      smoothRef.current = previous ? lerpSk(previous, sk, alpha) : sk;
      const s = smoothRef.current;

      const X = (nx: number) => (mirrored ? 1 - nx : nx) * w;
      const Y = (ny: number) => ny * h;
      const u = w / 480;
      const dot = (p: Pt, r: number, fill: string) => {
        if (!p) return;
        ctx.beginPath();
        ctx.arc(X(p[0]), Y(p[1]), r * u, 0, Math.PI * 2);
        ctx.fillStyle = fill;
        ctx.fill();
      };
      const line = (a: Pt, b: Pt, color: string, lw: number) => {
        if (!a || !b) return;
        ctx.beginPath();
        ctx.moveTo(X(a[0]), Y(a[1]));
        ctx.lineTo(X(b[0]), Y(b[1]));
        ctx.strokeStyle = color;
        ctx.lineWidth = lw * u;
        ctx.lineCap = "round";
        ctx.stroke();
      };

      // ── face: thin sharp corner brackets ──
      const svg = faceSvgRef.current;
      const path = facePathRef.current;
      if (faceBoxState && svg && path) {
        // Feed the filter only when a NEW inference result arrives.
        if (hasFace && live.skeletonAt !== lastSampleAtRef.current) {
          lastSampleAtRef.current = live.skeletonAt;
          const pts = faceFull;
          const xs = pts.map((p) => X(p[0]) / u);
          const ys = pts.map((p) => Y(p[1]) / u);
          const minX = Math.min(...xs),
            maxX = Math.max(...xs);
          const minY = Math.min(...ys),
            maxY = Math.max(...ys);
          const t = live.skeletonAt;
          faceTargetRef.current = {
            cx: fxRef.current.filter((minX + maxX) / 2, t),
            cy: fyRef.current.filter((minY + maxY) / 2, t),
            sz: fsRef.current.filter(
              Math.max(maxX - minX, maxY - minY) * 1.08,
              t,
            ),
          };
        }

        const target = faceTargetRef.current;
        if (target) {
          const shown = faceShownRef.current;
          const k = 1 - Math.exp(-dt / FACE_RENDER_TAU_MS);
          const cur = shown
            ? {
                cx: shown.cx + (target.cx - shown.cx) * k,
                cy: shown.cy + (target.cy - shown.cy) * k,
                sz: shown.sz + (target.sz - shown.sz) * k,
              }
            : target;
          faceShownRef.current = cur;

          const width = cur.sz * u;
          const height = width * FACE_HEIGHT_RATIO;
          const cx = cur.cx * u;
          const cy = cur.cy * u - width * FACE_SHIFT_UP;

          if (width > 0) {
            const l = cx - width / 2;
            const r = cx + width / 2;
            const t = cy - height / 2;
            const b = cy + height / 2;
            const c = width * FACE_CORNER_LEN;
            const d = [
              `M ${l} ${t + c} V ${t} H ${l + c}`,
              `M ${r - c} ${t} H ${r} V ${t + c}`,
              `M ${l} ${b - c} V ${b} H ${l + c}`,
              `M ${r - c} ${b} H ${r} V ${b - c}`,
            ].join(" ");
            svg.setAttribute("viewBox", `0 0 ${w} ${h}`);
            svg.setAttribute("visibility", "visible");
            path.setAttribute("d", d);
            path.setAttribute("stroke", FACE_COLORS[faceBoxState]);
            path.setAttribute("stroke-width", String(FACE_STROKE_W * u));
          }
        }
      } else {
        fxRef.current.reset();
        fyRef.current.reset();
        fsRef.current.reset();
        faceTargetRef.current = null;
        faceShownRef.current = null;
        lastSampleAtRef.current = -1;
        svg?.setAttribute("visibility", "hidden");
      }

      // ── pose ──
      const posePt = (idx: number): Pt => {
        if (idx === 4 && s.hands[0]?.[0]) return s.hands[0][0];
        if (idx === 5 && s.hands[1]?.[0]) return s.hands[1][0];
        return s.pose[idx] ?? null;
      };
      for (const [i, j] of POSE_EDGES) {
        line(posePt(i), posePt(j), COL_POSE_LINE, POSE_LINE_W);
      }
      s.pose.forEach((p, idx) => {
        if (!p) return;
        if ((idx === 4 && s.hands[0]?.[0]) || (idx === 5 && s.hands[1]?.[0])) {
          return;
        }
        dot(p, POSE_DOT_R, (p[3] ?? 0) >= VIS_MIN ? COL_POSE_OK : COL_POSE_LOW);
      });

      // ── hands ──
      s.hands.forEach((hand) => {
        if (!hand) return;
        for (const [i, j] of HAND_EDGES)
          line(hand[i], hand[j], COL_HAND_LINE, HAND_LINE_W);
        hand.forEach((p, k) =>
          dot(p, k === 0 ? HAND_WRIST_DOT_R : HAND_DOT_R, COL_HAND_DOT),
        );
      });
    };
    raf = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(raf);
  }, [cameraActive, visible, showRestLine, mirrored, videoRef]);

  if (!cameraActive || !visible) return null;
  return (
    <>
      <canvas
        ref={canvasRef}
        className={`pointer-events-none absolute inset-0 z-10 h-full w-full ${
          fit === "contain" ? "object-contain" : "object-cover"
        }`}
        aria-hidden="true"
      />
      <svg
        ref={faceSvgRef}
        className={`pointer-events-none absolute inset-0 z-[11] h-full w-full ${
          fit === "contain" ? "object-contain" : "object-cover"
        }`}
        viewBox="0 0 1 1"
        preserveAspectRatio={
          fit === "contain" ? "xMidYMid meet" : "xMidYMid slice"
        }
        shapeRendering="crispEdges"
        style={{ overflow: "visible" }}
        visibility="hidden"
        aria-hidden="true"
      >
        <path
          ref={facePathRef}
          fill="none"
          strokeLinecap="square"
          strokeLinejoin="miter"
        />
      </svg>
    </>
  );
}
```

---

# FILE: `frontend/src/app/text-to-sign/page.tsx`

```tsx
"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { PageContainer } from "@/components/layout/PageContainer";
import { ContinuousSignSimulation } from "@/components/simulation/ContinuousSignSimulation";
import {
  AlertTriangle,
  Loader2,
  Mic,
  Play,
  RotateCcw,
  Search,
  ShieldAlert,
  Sliders,
  Square,
} from "lucide-react";
import { toast } from "sonner";
import axios from "axios";
import { APP_CONFIG } from "@/lib/constants";

const API_BASE = APP_CONFIG.apiUrl;

interface TextToSignResult {
  input_text: string;
  gloss_sequence: string[];
  unsupported_concepts?: string[];
  unmapped_words?: string[];
  status?: "success" | "partial" | "unresolved" | "error";
  available_signs: number;
  engine?: string;
}

interface FailedSlice {
  seq: number;
  blob: Blob;
  lang: string;
}

type VoiceStatus = "idle" | "recording" | "finalizing" | "complete" | "warning";

function writeString(view: DataView, offset: number, string: string) {
  for (let i = 0; i < string.length; i++) {
    view.setUint8(offset + i, string.charCodeAt(i));
  }
}

/**
 * Encodes Float32 mono samples into a standard 16-bit PCM RIFF/WAVE Blob.
 * Faster-whisper / PyAV can decode standalone WAVs reliably without EBML container header errors.
 */
function encodeWAV(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);

  // RIFF chunk descriptor
  writeString(view, 0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeString(view, 8, "WAVE");

  // fmt sub-chunk
  writeString(view, 12, "fmt ");
  view.setUint32(16, 16, true); // Subchunk1Size (16 for PCM)
  view.setUint16(20, 1, true); // AudioFormat (1 = PCM)
  view.setUint16(22, 1, true); // NumChannels (1 = Mono)
  view.setUint32(24, sampleRate, true); // SampleRate
  view.setUint32(28, sampleRate * 2, true); // ByteRate (SampleRate * 1 * 2)
  view.setUint16(32, 2, true); // BlockAlign (1 * 2)
  view.setUint16(34, 16, true); // BitsPerSample (16 bits)

  // data sub-chunk
  writeString(view, 36, "data");
  view.setUint32(40, samples.length * 2, true);

  // 16-bit linear PCM with soft saturation clipping
  let offset = 44;
  for (let i = 0; i < samples.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }

  return new Blob([buffer], { type: "audio/wav" });
}

/**
 * Downsamples audio buffer to target rate (default 16kHz for Whisper).
 */
function downsampleBuffer(
  buffer: Float32Array,
  inputRate: number,
  outputRate = 16000
): Float32Array {
  if (inputRate === outputRate || buffer.length === 0) return buffer;
  const ratio = inputRate / outputRate;
  const newLength = Math.round(buffer.length / ratio);
  const result = new Float32Array(newLength);
  let offsetResult = 0;
  let offsetBuffer = 0;
  while (offsetResult < result.length) {
    const nextOffsetBuffer = Math.round((offsetResult + 1) * ratio);
    let accum = 0;
    let count = 0;
    for (let i = offsetBuffer; i < nextOffsetBuffer && i < buffer.length; i++) {
      accum += buffer[i];
      count++;
    }
    result[offsetResult] = count > 0 ? accum / count : 0;
    offsetResult++;
    offsetBuffer = nextOffsetBuffer;
  }
  return result;
}

function cleanWordForComparison(w: string): string {
  return w
    .replace(/[.,/#!$%^&*;:{}=\-_`~()।?!'"[\]{}|\\+@#]/g, "")
    .trim()
    .toLowerCase();
}

/**
 * Calculates Root Mean Square (RMS) audio energy to detect silence/voice activity.
 */
function calculateRMS(samples: Float32Array): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let i = 0; i < samples.length; i++) {
    sum += samples[i] * samples[i];
  }
  return Math.sqrt(sum / samples.length);
}

interface WordSpan {
  word: string;
  start: number;
  end: number;
}

function extractWordSpans(input: string): WordSpan[] {
  const spans: WordSpan[] = [];
  // Unicode-aware word matching (letters and numbers in any language)
  const regex = /[\p{L}\p{N}]+/gu;
  let m: RegExpExecArray | null;
  while ((m = regex.exec(input)) !== null) {
    spans.push({
      word: m[0].toLowerCase(),
      start: m.index,
      end: m.index + m[0].length,
    });
  }
  return spans;
}

/**
 * Highlights genuinely unsupported concepts in the original text.
 * Accurately handles:
 *  - Multiword concepts (e.g. "quantum physics")
 *  - Surrounding punctuation (e.g. "(apple),", Unicode quotes, Bengali dāṇḍi)
 *  - Case insensitivity and Unicode scripts (Bengali, Roman, Devanagari)
 *  - Repeated occurrences across the entire sentence
 *  - Overlapping candidate spans (merged deterministically)
 *  - Exact character preservation for textarea mirror alignment
 */
function renderHighlightedText(text: string, unsupportedConcepts: string[]) {
  if (!unsupportedConcepts || unsupportedConcepts.length === 0 || !text) {
    return text;
  }

  const textWordSpans = extractWordSpans(text);
  if (textWordSpans.length === 0) return text;

  const candidateSpans: Array<{ start: number; end: number }> = [];

  for (const concept of unsupportedConcepts) {
    if (!concept) continue;
    const conceptWords = extractWordSpans(concept).map((w) => w.word);
    if (conceptWords.length === 0) continue;
    const k = conceptWords.length;

    // Slide window across text words to find occurrences of the concept word sequence
    for (let i = 0; i <= textWordSpans.length - k; i++) {
      let matches = true;
      for (let m = 0; m < k; m++) {
        if (textWordSpans[i + m].word !== conceptWords[m]) {
          matches = false;
          break;
        }
      }
      if (matches) {
        candidateSpans.push({
          start: textWordSpans[i].start,
          end: textWordSpans[i + k - 1].end,
        });
      }
    }
  }

  if (candidateSpans.length === 0) {
    return text;
  }

  // Sort spans by start asc, end desc
  candidateSpans.sort((a, b) => a.start - b.start || b.end - a.end);

  // Merge overlapping / adjacent spans
  const mergedSpans: Array<{ start: number; end: number }> = [];
  for (const span of candidateSpans) {
    if (mergedSpans.length === 0) {
      mergedSpans.push({ ...span });
    } else {
      const last = mergedSpans[mergedSpans.length - 1];
      if (span.start <= last.end) {
        last.end = Math.max(last.end, span.end);
      } else {
        mergedSpans.push({ ...span });
      }
    }
  }

  // Render character slices
  const nodes: React.ReactNode[] = [];
  let cursor = 0;
  mergedSpans.forEach((span, idx) => {
    if (span.start > cursor) {
      nodes.push(
        <span key={`text-${cursor}`}>{text.slice(cursor, span.start)}</span>
      );
    }
    nodes.push(
      <mark
        key={`mark-${span.start}-${idx}`}
        className="inline-block rounded-xs border-b-2 border-dotted border-status-error bg-status-error/30 text-transparent"
      >
        {text.slice(span.start, span.end)}
      </mark>
    );
    cursor = span.end;
  });

  if (cursor < text.length) {
    nodes.push(<span key={`text-${cursor}`}>{text.slice(cursor)}</span>);
  }

  return nodes;
}

/**
 * Resolves unsupported concepts for red highlight display.
 * Uses the active model's structured interpretation response.
 */
function getEffectiveUnmappedWords(
  text: string,
  result: TextToSignResult | null
): string[] {
  if (!result || result.input_text.trim() !== text.trim()) return [];
  return result.unsupported_concepts || result.unmapped_words || [];
}

/**
 * Appends new transcribed text to existing text, stripping overlapping words caused
 * by the ~0.5s audio overlap buffer.
 */
function appendDeduplicated(existingText: string, incomingText: string): string {
  const existingTrimmed = existingText.trim();
  const incomingTrimmed = incomingText.trim();
  if (!existingTrimmed) return incomingTrimmed;
  if (!incomingTrimmed) return existingTrimmed;

  const existingWords = existingTrimmed.split(/\s+/);
  const incomingWords = incomingTrimmed.split(/\s+/);
  const maxOverlap = Math.min(4, existingWords.length, incomingWords.length);
  let overlapFound = 0;

  for (let k = maxOverlap; k >= 1; k--) {
    const existingTail = existingWords.slice(-k).map(cleanWordForComparison);
    const incomingHead = incomingWords.slice(0, k).map(cleanWordForComparison);
    let allMatch = true;
    for (let i = 0; i < k; i++) {
      if (!existingTail[i] || !incomingHead[i] || existingTail[i] !== incomingHead[i]) {
        allMatch = false;
        break;
      }
    }
    if (allMatch) {
      overlapFound = k;
      break;
    }
  }

  if (overlapFound > 0) {
    const remainingIncomingWords = incomingWords.slice(overlapFound);
    if (remainingIncomingWords.length === 0) {
      return existingTrimmed;
    }
    return `${existingTrimmed} ${remainingIncomingWords.join(" ")}`;
  }

  return `${existingTrimmed} ${incomingTrimmed}`;
}

function getRandomGlossSample(glosses: string[]): string[] {
  const shuffled = [...glosses];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const swapIndex = Math.floor(Math.random() * (index + 1));
    [shuffled[index], shuffled[swapIndex]] = [shuffled[swapIndex], shuffled[index]];
  }
  const sampleSize = Math.min(
    shuffled.length,
    shuffled.length >= 3 && Math.random() < 0.5 ? 3 : 2
  );
  return shuffled.slice(0, sampleSize);
}

/* ------------------------------------------------------------------ */
/* Shared styling tokens                                               */
/* ------------------------------------------------------------------ */

// Card surface: stacked fill + hairline ring (rings do not affect box size).
// Padding is applied per panel so the playback area can run tighter.
const cardCls =
  "flex min-h-0 flex-col gap-3.5 rounded-2xl bg-white/[0.035] ring-1 ring-white/[0.06]";
const leftPadCls = "p-4 sm:p-5";
const rightPadCls = "p-2.5 sm:p-3";

// Quiet micro label, sentence case.
const sectionTitleCls = "select-none text-xs font-medium text-text-muted";

// Compact segmented control (engine / language).
const segCls =
  "flex items-center rounded-lg bg-black/25 p-0.5 ring-1 ring-white/[0.06]";
const segBtnCls =
  "rounded-md px-2.5 py-1 text-[11px] font-semibold transition-colors";
const segActiveCls = "bg-white/[0.1] text-text-primary";
const segIdleCls = "text-text-muted hover:text-text-secondary";

// Mode switch: underline tabs, visually distinct from setting segments.
const tabBtnCls =
  "-mb-px border-b-2 pb-3 text-xs font-semibold transition-colors";
const tabActiveCls = "border-accent-secondary text-text-primary";
const tabIdleCls = "border-transparent text-text-muted hover:text-text-secondary";

// Thin, theme-matched scrollbar for internal scroll areas only.
const thinScrollCls =
  "overscroll-contain [scrollbar-width:thin] [scrollbar-color:rgba(255,255,255,0.16)_transparent] [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-white/15 hover:[&::-webkit-scrollbar-thumb]:bg-white/25";

export default function TextToSignPage() {
  const [activeTab, setActiveTab] = useState<"translate" | "learn">("translate");
  const [availableGlosses, setAvailableGlosses] = useState<string[]>([]);
  const [glossSearch, setGlossSearch] = useState("");
  const [selectedLearnGloss, setSelectedLearnGloss] = useState<string | null>(null);
  const [isGlossLoading, setIsGlossLoading] = useState(false);
  const [inputText, setInputText] = useState("");
  const [exampleSample, setExampleSample] = useState<string[]>([]);
  const [result, setResult] = useState<TextToSignResult | null>(null);
  const [, setActiveSignIndex] = useState(0);
  const [isLoading, setIsLoading] = useState(false);
  const [playingSeq, setPlayingSeq] = useState(false);
  const [seqNonce, setSeqNonce] = useState(0);
  const [viewResetToken, setViewResetToken] = useState(0);
  const [useLlm, setUseLlm] = useState(false);

  /* Lock document scrolling while this page is mounted (100dvh layout). */
  useEffect(() => {
    const html = document.documentElement;
    const body = document.body;
    const prevHtmlOverflow = html.style.overflow;
    const prevBodyOverflow = body.style.overflow;
    const prevBodyOverscroll = body.style.overscrollBehavior;
    html.style.overflow = "hidden";
    body.style.overflow = "hidden";
    body.style.overscrollBehavior = "none";
    return () => {
      html.style.overflow = prevHtmlOverflow;
      body.style.overflow = prevBodyOverflow;
      body.style.overscrollBehavior = prevBodyOverscroll;
    };
  }, []);

  /* Fetch active vocabulary once for dynamic samples and learning mode. */
  useEffect(() => {
    let cancelled = false;
    setIsGlossLoading(true);
    axios
      .get<{ glosses: string[] }>(`${API_BASE}/text-to-sign/vocabulary`)
      .then((res) => {
        if (cancelled) return;
        const glosses = res.data?.glosses || [];
        setAvailableGlosses(glosses);
        if (glosses.length > 0) {
          setExampleSample(getRandomGlossSample(glosses));
        }
      })
      .catch(() => {})
      .finally(() => {
        if (!cancelled) setIsGlossLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // STT language selection: "auto" | "bn" | "en"
  const [sttLanguage, setSttLanguage] = useState<"auto" | "bn" | "en">("auto");
  const sttLanguageRef = useRef<"auto" | "bn" | "en">("auto");
  useEffect(() => {
    sttLanguageRef.current = sttLanguage;
  }, [sttLanguage]);

  // Independent STT Engine: "local" (default) | "elevenlabs"
  const [sttEngine, setSttEngine] = useState<"local" | "elevenlabs">("local");
  const sttEngineRef = useRef<"local" | "elevenlabs">("local");
  useEffect(() => {
    sttEngineRef.current = sttEngine;
  }, [sttEngine]);

  // VAD Segmentation Mode: Silero VAD is the sole continuous segmentation mechanism
  const vadModeRef = useRef<"silero_vad">("silero_vad");

  // Configurable Silero VAD parameters
  const [silenceThreshold, setSilenceThreshold] = useState<number>(0.5);
  const silenceThresholdRef = useRef<number>(0.5);
  useEffect(() => {
    silenceThresholdRef.current = silenceThreshold;
  }, [silenceThreshold]);

  const [minSilenceMs, setMinSilenceMs] = useState<number>(500);
  const minSilenceMsRef = useRef<number>(500);
  useEffect(() => {
    minSilenceMsRef.current = minSilenceMs;
  }, [minSilenceMs]);

  const [speechPadMs, setSpeechPadMs] = useState<number>(400);
  const speechPadMsRef = useRef<number>(400);
  useEffect(() => {
    speechPadMsRef.current = speechPadMs;
  }, [speechPadMs]);

  const [maxSegmentS, setMaxSegmentS] = useState<number>(15.0);
  const maxSegmentSRef = useRef<number>(15.0);
  useEffect(() => {
    maxSegmentSRef.current = maxSegmentS;
  }, [maxSegmentS]);

  // UI state for premium confirmation modal & VAD settings panel
  const [showPremiumModal, setShowPremiumModal] = useState(false);
  const [showVadSettings, setShowVadSettings] = useState(false);

  // Keep inputText accessible to callbacks for boundary deduplication
  const inputTextRef = useRef("");
  useEffect(() => {
    inputTextRef.current = inputText;
  }, [inputText]);

  // Voice recording & Continuous Streaming STT state
  const [voiceStatus, setVoiceStatus] = useState<VoiceStatus>("idle");
  const isRecording = voiceStatus === "recording";
  const [inFlightCount, setInFlightCount] = useState(0);
  const recordingDuration = 5;
  const [sliceProgress, setSliceProgress] = useState(0); // 0 to 100%
  const [sliceRemainingSec, setSliceRemainingSec] = useState(5);
  const [failedSlices, setFailedSlices] = useState<FailedSlice[]>([]);

  // State refs for safe async pipeline isolation
  const isRecordingRef = useRef(false);
  const isStoppingRef = useRef(false);
  const sessionIdRef = useRef<string>("");
  const sliceSeqRef = useRef<number>(0);
  const nextCommitSeqRef = useRef<number>(0);
  const apiCallNonceRef = useRef<number>(0);
  const resultsMapRef = useRef<
    Map<number, { text: string; status: "ok" | "failed"; blob?: Blob }>
  >(new Map());
  const pendingInFlightRef = useRef<number>(0);
  const failedSlicesRef = useRef<FailedSlice[]>([]);
  const recordingDurationRef = useRef<number>(5);

  const streamRef = useRef<MediaStream | null>(null);
  const audioContextRef = useRef<AudioContext | null>(null);
  const sourceNodeRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const processorNodeRef = useRef<ScriptProcessorNode | null>(null);
  const silentGainRef = useRef<GainNode | null>(null);
  const pcmBufferRef = useRef<Float32Array[]>([]);
  const capturedSampleRateRef = useRef<number>(44100);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const finalizingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sliceElapsedMsRef = useRef<number>(0);
  const consecutiveSilentSlicesRef = useRef<number>(0);
  const stopVoiceRecordingRef = useRef<() => void>(() => {});

  useEffect(() => {
    recordingDurationRef.current = recordingDuration;
  }, [recordingDuration]);

  useEffect(() => {
    failedSlicesRef.current = failedSlices;
  }, [failedSlices]);

  const effectiveUnmappedWords = useMemo(() => {
    return getEffectiveUnmappedWords(inputText, result);
  }, [inputText, result]);

  // In-order commit processor: appends successful transcriptions in strict chronological sequence
  const commitInOrder = useCallback((sessionId: string) => {
    if (sessionIdRef.current !== sessionId) return;
    while (resultsMapRef.current.has(nextCommitSeqRef.current)) {
      const item = resultsMapRef.current.get(nextCommitSeqRef.current);
      nextCommitSeqRef.current += 1;
      if (item && item.status === "ok" && item.text) {
        setInputText((prev) => appendDeduplicated(prev, item.text));
      }
    }
  }, []);

  const checkFinalizationComplete = useCallback((sessionId: string) => {
    if (sessionIdRef.current !== sessionId) return;
    if (isStoppingRef.current && pendingInFlightRef.current === 0) {
      isStoppingRef.current = false;
      const hasFailures = failedSlicesRef.current.length > 0;
      setVoiceStatus(hasFailures ? "warning" : "complete");
      if (finalizingTimeoutRef.current) clearTimeout(finalizingTimeoutRef.current);
      finalizingTimeoutRef.current = setTimeout(() => {
        if (sessionIdRef.current === sessionId) {
          setVoiceStatus("idle");
        }
      }, 2500);
    }
  }, []);

  const sendSliceWithRetriesRef = useRef<
    | ((
        blob: Blob,
        seq: number,
        sessionId: string,
        lang: string,
        retryCount?: number,
        isFinal?: boolean
      ) => Promise<void>)
    | null
  >(null);

  // Send an individual audio slice with timeout, bounded retries, and strict sequence tracking
  const sendSliceWithRetries = useCallback(
    async (
      blob: Blob,
      seq: number,
      sessionId: string,
      lang: string,
      retryCount = 0,
      isFinal = false
    ): Promise<void> => {
      if (sessionIdRef.current !== sessionId) return;

      const formData = new FormData();
      formData.append("file", blob, `slice_${seq}.wav`);
      formData.append("language", lang);
      formData.append("engine", sttEngineRef.current);
      formData.append("vad_mode", vadModeRef.current);
      formData.append("silence_threshold", String(silenceThresholdRef.current));
      formData.append("min_silence_ms", String(minSilenceMsRef.current));
      formData.append("speech_pad_ms", String(speechPadMsRef.current));
      formData.append("max_segment_s", String(maxSegmentSRef.current));
      formData.append("is_final", String(isFinal));
      formData.append("previous_context", inputTextRef.current);

      try {
        const resp = await axios.post<{
          text: string;
          language?: string;
          language_probability?: number;
          engine?: string;
          status?: string;
        }>(`${API_BASE}/stt`, formData, {
          headers: { "Content-Type": "multipart/form-data" },
          timeout: 30000,
        });
        if (sessionIdRef.current !== sessionId) return;
        const recognized = (resp.data.text || "").trim();
        resultsMapRef.current.set(seq, { text: recognized, status: "ok" });
        commitInOrder(sessionId);
      } catch (err: unknown) {
        if (sessionIdRef.current !== sessionId) return;
        const errorMsg = axios.isAxiosError(err)
          ? err.response?.data?.detail || err.message
          : "STT processing failed";

        // CRITICAL: When ElevenLabs fails, do NOT automatically fall back to another provider
        if (sttEngineRef.current === "elevenlabs") {
          toast.error(`ElevenLabs STT Error: ${errorMsg}`);
          resultsMapRef.current.set(seq, { text: "", status: "failed", blob });
          setFailedSlices((prev) => [...prev, { seq, blob, lang }]);
          commitInOrder(sessionId);
          return;
        }

        if (retryCount < 2) {
          // Bounded retry (attempt 1 or 2) after short delay
          await new Promise((resolve) => setTimeout(resolve, 600));
          if (sessionIdRef.current !== sessionId) return;
          return sendSliceWithRetriesRef.current?.(
            blob,
            seq,
            sessionId,
            lang,
            retryCount + 1,
            isFinal
          );
        } else {
          // All retries exhausted: mark as failed to unblock subsequent slice commits
          resultsMapRef.current.set(seq, { text: "", status: "failed", blob });
          setFailedSlices((prev) => [...prev, { seq, blob, lang }]);
          commitInOrder(sessionId);
        }
      } finally {
        pendingInFlightRef.current = Math.max(0, pendingInFlightRef.current - 1);
        setInFlightCount(pendingInFlightRef.current);
        checkFinalizationComplete(sessionId);
      }
    },
    [commitInOrder, checkFinalizationComplete]
  );

  useEffect(() => {
    sendSliceWithRetriesRef.current = sendSliceWithRetries;
  }, [sendSliceWithRetries]);

  // Extracts current PCM buffer into a standalone 16kHz WAV slice and dispatches it
  const extractAndDispatchSlice = useCallback(
    (isFinal = false) => {
      const chunks = pcmBufferRef.current;
      if (!chunks || chunks.length === 0) return;

      const totalSamples = chunks.reduce((acc, c) => acc + c.length, 0);
      const inputRate = capturedSampleRateRef.current || 44100;

      // Minimum duration guards:
      // ElevenLabs Scribe API strictly rejects audio shorter than 0.6s (400 audio_too_short).
      // Local faster-whisper requires at least 0.25s of audio to perform meaningful transcription.
      const minDurationSec = sttEngineRef.current === "elevenlabs" ? 0.65 : 0.25;
      const minInputSamples = Math.ceil(minDurationSec * inputRate);
      if (totalSamples < minInputSamples) {
        if (isFinal) {
          pcmBufferRef.current = [];
        }
        return;
      }

      const merged = new Float32Array(totalSamples);
      let offset = 0;
      for (const c of chunks) {
        merged.set(c, offset);
        offset += c.length;
      }

      // Continuous Silero VAD cuts on natural pauses; reset buffer cleanly for next slice
      pcmBufferRef.current = [];

      const downsampled = downsampleBuffer(merged, inputRate, 16000);

      // Verify downsampled samples directly (9600 samples = 0.6s at 16kHz)
      const minDownsampledSamples =
        sttEngineRef.current === "elevenlabs" ? 9600 : 4000;
      if (downsampled.length < minDownsampledSamples) {
        return;
      }

      // Energy check: in fixed chunk mode, skip dead silence to save CPU.
      // In Silero VAD mode, backend Silero neural VAD evaluates activity directly.
      const rms = calculateRMS(downsampled);
      if (rms < 0.003 && !isFinal) {
        consecutiveSilentSlicesRef.current += 1;
        // If microphone was left on with continuous silence for 4 splits (~20s), automatically stop
        if (consecutiveSilentSlicesRef.current >= 4 && isRecordingRef.current) {
          toast.info("Microphone stopped automatically due to inactivity.");
          stopVoiceRecordingRef.current?.();
        }
        return;
      }
      consecutiveSilentSlicesRef.current = 0;

      const wavBlob = encodeWAV(downsampled, 16000);
      if (wavBlob.size >= 400) {
        const seq = sliceSeqRef.current++;
        pendingInFlightRef.current += 1;
        setInFlightCount(pendingInFlightRef.current);
        sendSliceWithRetries(
          wavBlob,
          seq,
          sessionIdRef.current,
          sttLanguageRef.current,
          0,
          isFinal
        );
      }
    },
    [sendSliceWithRetries]
  );

  const stopVoiceRecording = useCallback(() => {
    if (!isRecordingRef.current) return;
    isRecordingRef.current = false;

    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }

    // Stop audio processor and release microphone stream
    try {
      if (processorNodeRef.current) {
        processorNodeRef.current.disconnect();
        processorNodeRef.current = null;
      }
      if (sourceNodeRef.current) {
        sourceNodeRef.current.disconnect();
        sourceNodeRef.current = null;
      }
      if (silentGainRef.current) {
        silentGainRef.current.disconnect();
        silentGainRef.current = null;
      }
      if (audioContextRef.current && audioContextRef.current.state !== "closed") {
        audioContextRef.current.close().catch(() => {});
        audioContextRef.current = null;
      }
    } catch (err) {
      console.warn("AudioContext cleanup note:", err);
    }

    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    setSliceProgress(0);

    // Flush and submit final partial slice
    extractAndDispatchSlice(true);

    if (pendingInFlightRef.current > 0) {
      isStoppingRef.current = true;
      setVoiceStatus("finalizing");
    } else {
      isStoppingRef.current = false;
      const hasFailures = failedSlicesRef.current.length > 0;
      setVoiceStatus(hasFailures ? "warning" : "complete");
      if (finalizingTimeoutRef.current) clearTimeout(finalizingTimeoutRef.current);
      finalizingTimeoutRef.current = setTimeout(() => {
        setVoiceStatus("idle");
      }, 2000);
    }
  }, [extractAndDispatchSlice]);

  useEffect(() => {
    stopVoiceRecordingRef.current = stopVoiceRecording;
  }, [stopVoiceRecording]);

  const startVoiceRecording = useCallback(async () => {
    if (isRecordingRef.current || voiceStatus === "finalizing") return;
    if (finalizingTimeoutRef.current) {
      clearTimeout(finalizingTimeoutRef.current);
      finalizingTimeoutRef.current = null;
    }

    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        toast.error("Microphone is not supported in this browser.");
        return;
      }

      // Initialize new session with unique ID
      const sessionId = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`;
      sessionIdRef.current = sessionId;
      sliceSeqRef.current = 0;
      nextCommitSeqRef.current = 0;
      resultsMapRef.current.clear();
      pendingInFlightRef.current = 0;
      setInFlightCount(0);
      isStoppingRef.current = false;
      setFailedSlices([]);
      pcmBufferRef.current = [];
      sliceElapsedMsRef.current = 0;
      consecutiveSilentSlicesRef.current = 0;

      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;

      const AudioContextClass =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      const ctx = new AudioContextClass();
      if (ctx.state === "suspended") {
        await ctx.resume();
      }
      audioContextRef.current = ctx;
      capturedSampleRateRef.current = ctx.sampleRate;

      const sourceNode = ctx.createMediaStreamSource(stream);
      sourceNodeRef.current = sourceNode;

      // 4096 buffer size delivers ~92ms callbacks at 44.1kHz without dropping samples
      const processor = ctx.createScriptProcessor(4096, 1, 1);
      processor.onaudioprocess = (e: AudioProcessingEvent) => {
        if (!isRecordingRef.current) return;
        const channelData = e.inputBuffer.getChannelData(0);
        pcmBufferRef.current.push(new Float32Array(channelData));
      };
      processorNodeRef.current = processor;

      // Route through a zero-gain node so onaudioprocess continues without echo to speakers
      const silentGain = ctx.createGain();
      silentGain.gain.value = 0;
      silentGainRef.current = silentGain;

      sourceNode.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(ctx.destination);

      isRecordingRef.current = true;
      setVoiceStatus("recording");
      setSliceProgress(0);
      setSliceRemainingSec(recordingDurationRef.current);

      if (timerRef.current) clearInterval(timerRef.current);

      // Smooth 100ms interval ticker for visual progress animation and precise slice triggers
      timerRef.current = setInterval(() => {
        if (!isRecordingRef.current) return;
        sliceElapsedMsRef.current += 100;
        const totalDurationMs = recordingDurationRef.current * 1000;
        const progress = Math.min(
          100,
          (sliceElapsedMsRef.current / totalDurationMs) * 100
        );
        const remaining = Math.max(
          0,
          (totalDurationMs - sliceElapsedMsRef.current) / 1000
        );
        setSliceProgress(progress);
        setSliceRemainingSec(remaining);

        // When split threshold reached: extract slice, dispatch STT, keep recording
        if (sliceElapsedMsRef.current >= totalDurationMs) {
          extractAndDispatchSlice(false);
          sliceElapsedMsRef.current = 0;
          setSliceProgress(0);
          setSliceRemainingSec(recordingDurationRef.current);
        }
      }, 100);
    } catch (err: unknown) {
      isRecordingRef.current = false;
      setVoiceStatus("idle");
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      const name = (err as { name?: string })?.name;
      if (name === "NotAllowedError" || name === "PermissionDeniedError") {
        toast.error("Microphone permission denied. Please allow microphone access.");
      } else if (name === "NotFoundError" || name === "DevicesNotFoundError") {
        toast.error("No microphone found on your system.");
      } else {
        toast.error("Could not access microphone.");
      }
    }
  }, [voiceStatus, extractAndDispatchSlice]);

  const retryAllFailedSlices = useCallback(() => {
    if (failedSlices.length === 0 || voiceStatus === "finalizing") return;
    const slicesToRetry = [...failedSlices];
    setFailedSlices([]);
    const sessionId = sessionIdRef.current;
    slicesToRetry.forEach((item) => {
      pendingInFlightRef.current += 1;
      setInFlightCount(pendingInFlightRef.current);
      sendSliceWithRetries(item.blob, item.seq, sessionId, item.lang);
    });
  }, [failedSlices, voiceStatus, sendSliceWithRetries]);

  useEffect(() => {
    return () => {
      sessionIdRef.current = ""; // invalidate any pending session
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      if (finalizingTimeoutRef.current) {
        clearTimeout(finalizingTimeoutRef.current);
        finalizingTimeoutRef.current = null;
      }
      try {
        processorNodeRef.current?.disconnect();
        sourceNodeRef.current?.disconnect();
        silentGainRef.current?.disconnect();
        audioContextRef.current?.close().catch(() => {});
      } catch {}
      streamRef.current?.getTracks().forEach((track) => track.stop());
    };
  }, []);

  const handleSegmentChange = useCallback((index: number) => {
    setActiveSignIndex(index);
  }, []);

  const handleSequenceComplete = useCallback(() => {
    setPlayingSeq(false);
  }, []);

  const handleSelectLearnGloss = useCallback(
    (gloss: string) => {
      setSelectedLearnGloss(gloss);
      setResult({
        input_text: gloss,
        gloss_sequence: [gloss],
        available_signs: availableGlosses.length,
        status: "success",
      });
      setActiveSignIndex(0);
      setSeqNonce((n) => n + 1);
      setPlayingSeq(true);
    },
    [availableGlosses.length]
  );

  /* Learn mode: load the avatar straight away.
     If nothing is selected yet and no sequence exists, auto-play the first
     available sign so the playback area never shows the translate prompt. */
  useEffect(() => {
    if (activeTab !== "learn") return;
    if (selectedLearnGloss) return;
    if (result && result.gloss_sequence.length > 0) return;
    if (availableGlosses.length === 0) return;
    handleSelectLearnGloss(availableGlosses[0]);
  }, [activeTab, selectedLearnGloss, result, availableGlosses, handleSelectLearnGloss]);

  const filteredGlosses = useMemo(() => {
    const query = glossSearch.trim().toLowerCase();
    if (!query) return availableGlosses;
    return availableGlosses.filter(
      (g) =>
        g.toLowerCase().replace(/_/g, " ").includes(query) ||
        g.toLowerCase().includes(query)
    );
  }, [availableGlosses, glossSearch]);

  const handleGenerateAndPlay = async () => {
    const text = inputText.trim();

    // If textarea is empty, guide the user to type or click the microphone
    if (!text) {
      toast.info("Please enter Bengali text to generate sign sequence");
      return;
    }

    // If already generated for the exact same text, replay sequence directly
    if (result && result.input_text === text) {
      setActiveSignIndex(0);
      setSeqNonce((n) => n + 1);
      setPlayingSeq(true);
      return;
    }

    const callNonce = ++apiCallNonceRef.current;
    setIsLoading(true);
    setPlayingSeq(false);

    if (useLlm) {
      try {
        const r = await axios.post<TextToSignResult>(
          `${API_BASE}/text-to-sign/llm`,
          { text }
        );
        if (callNonce !== apiCallNonceRef.current) return;
        setResult(r.data);
        if (r.data.gloss_sequence && r.data.gloss_sequence.length > 0) {
          setActiveSignIndex(0);
          setSeqNonce((n) => n + 1);
          setPlayingSeq(true);
        } else {
          toast.info("No matching signs found in active model");
        }
      } catch (err: unknown) {
        if (callNonce !== apiCallNonceRef.current) return;
        const detail = axios.isAxiosError(err)
          ? err.response?.data?.detail
          : "LLM unavailable";
        toast.error(`LLM error: ${detail}`);
      } finally {
        if (callNonce === apiCallNonceRef.current) {
          setIsLoading(false);
        }
      }
      return;
    }

    try {
      const res = await axios.post<TextToSignResult>(`${API_BASE}/text-to-sign`, {
        text,
      });
      if (callNonce !== apiCallNonceRef.current) return;
      setResult(res.data);
      if (res.data.gloss_sequence && res.data.gloss_sequence.length > 0) {
        setActiveSignIndex(0);
        setSeqNonce((n) => n + 1);
        setPlayingSeq(true);
      } else {
        toast.info("No matching signs found in active model");
      }
    } catch (err: unknown) {
      if (callNonce !== apiCallNonceRef.current) return;
      if (axios.isAxiosError(err) && err.response) {
        const detail = err.response.data?.detail || err.message;
        toast.error(`Could not generate signs: ${detail}`);
      } else {
        toast.error("Backend not responding. Start FastAPI server first.");
      }
    } finally {
      if (callNonce === apiCallNonceRef.current) {
        setIsLoading(false);
      }
    }
  };

  // Silero VAD sliders, described once and rendered in a loop.
  const vadControls = [
    {
      label: "Silence threshold",
      display: String(silenceThreshold),
      min: 0.1,
      max: 0.9,
      step: 0.05,
      value: silenceThreshold,
      set: setSilenceThreshold,
    },
    {
      label: "Min silence",
      display: `${minSilenceMs} ms`,
      min: 200,
      max: 2000,
      step: 50,
      value: minSilenceMs,
      set: setMinSilenceMs,
    },
    {
      label: "Speech padding",
      display: `${speechPadMs} ms`,
      min: 100,
      max: 800,
      step: 50,
      value: speechPadMs,
      set: setSpeechPadMs,
    },
    {
      label: "Max segment",
      display: `${maxSegmentS} s`,
      min: 5,
      max: 30,
      step: 1,
      value: maxSegmentS,
      set: setMaxSegmentS,
    },
  ];

  const voiceTitle = isRecording
    ? "Listening"
    : voiceStatus === "finalizing"
    ? "Finalizing"
    : voiceStatus === "complete"
    ? "Complete"
    : voiceStatus === "warning"
    ? "No speech"
    : "Voice input";

  const voiceSub =
    inFlightCount > 0
      ? `Transcribing ${inFlightCount} segment${inFlightCount === 1 ? "" : "s"}`
      : isRecording
      ? sttEngine === "elevenlabs"
        ? `${sliceRemainingSec.toFixed(1)}s to next slice`
        : `Sends every ${recordingDuration}s`
      : voiceStatus === "finalizing"
      ? "Transcribing audio"
      : "Tap the mic to speak";

  return (
    <PageContainer
      className={`flex max-h-dvh w-full max-w-[1600px] flex-col overflow-y-auto px-3 py-3 sm:px-6 lg:h-dvh lg:overflow-hidden lg:px-8 lg:py-4 ${thinScrollCls}`}
    >
      {/* Single grid row locked to the available height on desktop */}
      <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 lg:grid-cols-[30%_70%] lg:grid-rows-[minmax(0,1fr)] lg:gap-5">
        {/* Mobile: the panels stack and scroll naturally; desktop: fixed grid (unchanged) */}
        {/* LEFT PANEL: INPUT & CONTROLS.
            overflow stays visible so the VAD popover is never clipped;
            the page root clips at the viewport edge instead. */}
        <section
          className={`${cardCls} ${leftPadCls} lg:h-full ${
            showVadSettings ? "relative z-20" : ""
          }`}
        >
          {/* Heading + underline tabs: one clean navigation row */}
          <div className="flex items-end justify-between gap-3 border-b border-white/[0.06]">
            <h1 className="select-none pb-3 text-base font-semibold tracking-tight text-text-primary">
              Text to Sign
            </h1>
            <div className="flex items-center gap-5" role="tablist" aria-label="Mode">
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "translate"}
                onClick={() => setActiveTab("translate")}
                className={`${tabBtnCls} ${
                  activeTab === "translate" ? tabActiveCls : tabIdleCls
                }`}
              >
                Translate
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "learn"}
                onClick={() => setActiveTab("learn")}
                className={`${tabBtnCls} ${
                  activeTab === "learn" ? tabActiveCls : tabIdleCls
                }`}
              >
                Learn Signs
              </button>
            </div>
          </div>

          {/* Premium Warning Modal */}
          {showPremiumModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm">
              <div className="flex w-full max-w-md flex-col gap-4 rounded-2xl bg-surface p-6 shadow-2xl ring-1 ring-white/[0.08]">
                <div className="flex items-center gap-3">
                  <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-amber-400/15 text-amber-300">
                    <ShieldAlert size={20} />
                  </div>
                  <div>
                    <h3 className="text-sm font-semibold text-text-primary">
                      Switch to ElevenLabs STT?
                    </h3>
                    <span className="text-xs text-text-muted">
                      Cloud-based multilingual transcription
                    </span>
                  </div>
                </div>
                <div className="flex flex-col gap-2 rounded-xl bg-black/25 p-4 text-xs leading-relaxed text-text-secondary">
                  <p>Audio is sent to ElevenLabs cloud servers.</p>
                  <p>API usage charges and quotas apply.</p>
                  <p className="font-medium text-amber-300">
                    There is no automatic fallback. Missing credentials or quota
                    limits will make transcription fail.
                  </p>
                </div>
                <div className="flex items-center justify-end gap-2 pt-1">
                  <button
                    type="button"
                    onClick={() => setShowPremiumModal(false)}
                    className="rounded-lg px-3.5 py-2 text-xs text-text-secondary transition-colors hover:bg-white/[0.07] hover:text-text-primary"
                  >
                    Cancel
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setSttEngine("elevenlabs");
                      setShowPremiumModal(false);
                      toast.success("Switched to ElevenLabs Scribe STT mode.");
                    }}
                    className="rounded-lg bg-amber-400 px-4 py-2 text-xs font-semibold text-black transition-colors hover:bg-amber-300"
                  >
                    Use ElevenLabs
                  </button>
                </div>
              </div>
            </div>
          )}

          {activeTab === "translate" && (
            <>
              {/* Input surface: toolbar (label + engine + clear) attached to the editor */}
              <div className="relative flex min-h-[240px] w-full flex-1 flex-col overflow-hidden rounded-xl bg-black/20 ring-1 ring-white/[0.05] transition-colors focus-within:bg-black/30 focus-within:ring-white/[0.1] lg:min-h-[140px]">
                <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.05] px-3 py-2">
                  <span className={sectionTitleCls}>Bengali text</span>
                  <div className="flex items-center gap-2">
                    {inputText && (
                      <button
                        type="button"
                        onClick={() => {
                          setInputText("");
                          setResult(null);
                        }}
                        className="rounded-md px-2 py-1 text-xs text-text-muted transition-colors hover:bg-white/[0.07] hover:text-text-primary"
                      >
                        Clear
                      </button>
                    )}
                    <div className={segCls} role="group" aria-label="STT Engine">
                      <button
                        type="button"
                        onClick={() => setSttEngine("local")}
                        aria-pressed={sttEngine === "local"}
                        className={`${segBtnCls} ${
                          sttEngine === "local" ? segActiveCls : segIdleCls
                        }`}
                        title="Local faster-whisper on CPU (Free, Offline, No cloud calls)"
                      >
                        Local
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (sttEngine !== "elevenlabs") {
                            setShowPremiumModal(true);
                          }
                        }}
                        aria-pressed={sttEngine === "elevenlabs"}
                        className={`${segBtnCls} ${
                          sttEngine === "elevenlabs"
                            ? "bg-amber-400/20 text-amber-300"
                            : segIdleCls
                        }`}
                        title="ElevenLabs Scribe v1/v2 (Premium Cloud STT)"
                      >
                        ElevenLabs
                      </button>
                    </div>
                  </div>
                </div>

                {sttEngine === "elevenlabs" && (
                  <div className="flex shrink-0 items-center justify-between gap-3 border-b border-white/[0.05] bg-amber-400/10 px-3 py-2 text-xs text-amber-300">
                    <span>ElevenLabs Scribe is on</span>
                    <button
                      type="button"
                      onClick={() => setSttEngine("local")}
                      className="underline underline-offset-2 hover:text-white"
                    >
                      Switch to local
                    </button>
                  </div>
                )}

                <div className="relative min-h-0 w-full flex-1">
                  {/* Highlight backdrop overlay (mirrors textarea font, padding, word wrap) */}
                  <div
                    aria-hidden="true"
                    className="pointer-events-none absolute inset-0 select-none overflow-hidden whitespace-pre-wrap break-words p-4 font-bengali text-base leading-relaxed text-transparent"
                  >
                    {renderHighlightedText(inputText, effectiveUnmappedWords)}
                  </div>
                  {/* Editable Textarea */}
                  <textarea
                    value={inputText}
                    onChange={(e) => setInputText(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) {
                        e.preventDefault();
                        handleGenerateAndPlay();
                      }
                    }}
                    placeholder="বাংলা বাক্য লিখুন"
                    className={`relative z-10 h-full w-full resize-none bg-transparent p-4 font-bengali text-base leading-relaxed text-text-primary placeholder:text-text-muted/50 focus:outline-none ${thinScrollCls}`}
                  />
                </div>
              </div>

              {/* Guide text above the voice controls */}
              <div className="flex select-none items-center justify-between px-1 text-xs text-text-muted">
                <span
                  className={
                    effectiveUnmappedWords.length > 0
                      ? "flex items-center gap-1.5 text-status-error/90"
                      : ""
                  }
                >
                  {effectiveUnmappedWords.length > 0 && (
                    <AlertTriangle size={12} className="text-status-error" />
                  )}
                  Red text has no matching sign
                </span>
                <span>Ctrl + Enter to play</span>
              </div>

              {/* Continuous Voice Splitter Control */}
              <div
                className={`flex w-full shrink-0 flex-col gap-3 rounded-xl p-4 ring-1 ring-white/[0.05] transition-colors ${
                  isRecording
                    ? "bg-status-error/15"
                    : voiceStatus === "finalizing"
                    ? "bg-accent-secondary/10"
                    : voiceStatus === "complete"
                    ? "bg-status-success/10"
                    : voiceStatus === "warning"
                    ? "bg-status-warning/10"
                    : "bg-black/20"
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <div className="flex min-w-0 flex-1 items-center gap-3">
                    <button
                      type="button"
                      disabled={voiceStatus === "finalizing"}
                      onClick={isRecording ? stopVoiceRecording : startVoiceRecording}
                      title={
                        voiceStatus === "finalizing"
                          ? "Finalizing transcription..."
                          : isRecording
                          ? "Stop recording"
                          : "Record voice"
                      }
                      aria-label={
                        isRecording ? "Stop voice recording" : "Start voice recording"
                      }
                      className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-50 ${
                        isRecording
                          ? "animate-pulse bg-status-error text-white"
                          : voiceStatus === "finalizing"
                          ? "bg-accent-secondary text-white"
                          : "bg-accent-secondary/20 text-accent-secondary hover:bg-accent-secondary/30"
                      }`}
                    >
                      {voiceStatus === "finalizing" ? (
                        <Loader2 size={17} className="animate-spin" />
                      ) : isRecording ? (
                        <Square size={14} fill="currentColor" />
                      ) : (
                        <Mic size={18} />
                      )}
                    </button>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    {/* Language Selector */}
                    <div className={segCls} role="group" aria-label="Input Language">
                      {(
                        [
                          { key: "auto", label: "Auto" },
                          { key: "bn", label: "বাংলা" },
                          { key: "en", label: "English" },
                        ] as const
                      ).map((opt) => (
                        <button
                          key={opt.key}
                          type="button"
                          onClick={() => setSttLanguage(opt.key)}
                          aria-pressed={sttLanguage === opt.key}
                          className={`${segBtnCls} px-2.5 ${
                            sttLanguage === opt.key ? segActiveCls : segIdleCls
                          }`}
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                    <div className="relative">
                      {sttEngine === "local" && (
                        <button
                          type="button"
                          onClick={() => setShowVadSettings((v) => !v)}
                          aria-label="VAD Configuration"
                          aria-expanded={showVadSettings}
                          className={`flex h-9 w-9 items-center justify-center rounded-lg transition-colors ${
                            showVadSettings
                              ? "bg-white/10 text-accent-secondary"
                              : "bg-white/[0.06] text-text-secondary hover:bg-white/10 hover:text-text-primary"
                          }`}
                          title="Configure Silero VAD thresholds & padding"
                        >
                          <Sliders size={14} />
                        </button>
                      )}
                      {showVadSettings && sttEngine === "local" && (
                        <div className="absolute bottom-full right-0 z-30 mb-3 flex w-[min(24rem,calc(100vw-2rem))] flex-col gap-4 rounded-xl bg-surface p-4 text-xs shadow-2xl ring-1 ring-white/[0.08]">
                          <div className="flex items-center justify-between">
                            <span className="text-sm font-medium text-text-primary">
                              Voice detection
                            </span>
                            <button
                              type="button"
                              onClick={() => {
                                setSilenceThreshold(0.5);
                                setMinSilenceMs(500);
                                setSpeechPadMs(400);
                                setMaxSegmentS(15.0);
                                toast.info("VAD parameters reset to defaults.");
                              }}
                              className="text-text-muted underline underline-offset-2 hover:text-text-primary"
                            >
                              Reset defaults
                            </button>
                          </div>
                          <div className="flex flex-col gap-3.5">
                            {vadControls.map((c) => (
                              <div key={c.label} className="flex flex-col gap-1.5">
                                <div className="flex justify-between text-text-secondary">
                                  <span>{c.label}</span>
                                  <span className="font-mono font-semibold text-accent-secondary">
                                    {c.display}
                                  </span>
                                </div>
                                <input
                                  type="range"
                                  min={c.min}
                                  max={c.max}
                                  step={c.step}
                                  value={c.value}
                                  onChange={(e) => c.set(Number(e.target.value))}
                                  className="h-1 w-full cursor-pointer rounded accent-accent-secondary"
                                />
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Slice timer */}
                {isRecording && (
                  <div className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                    <div
                      className="h-full rounded-full bg-status-error transition-all duration-100 ease-linear"
                      style={{ width: `${sliceProgress}%` }}
                    />
                  </div>
                )}

                {/* Status text */}
                <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                  <span
                    className={`text-sm font-medium ${
                      isRecording
                        ? "text-status-error"
                        : voiceStatus === "finalizing"
                        ? "text-accent-secondary"
                        : voiceStatus === "complete"
                        ? "text-status-success"
                        : voiceStatus === "warning"
                        ? "text-status-warning"
                        : "text-text-primary"
                    }`}
                  >
                    {voiceTitle}
                  </span>
                  <span className="text-xs text-text-muted">{voiceSub}</span>
                </div>

                {/* Recoverable Failed Slices Notice */}
                {failedSlices.length > 0 && voiceStatus !== "recording" && (
                  <div className="flex items-center justify-between text-xs">
                    <span className="flex items-center gap-1.5 text-status-warning">
                      <AlertTriangle size={12} />
                      {failedSlices.length} segment{failedSlices.length > 1 ? "s" : ""}{" "}
                      unconfirmed
                    </span>
                    <button
                      type="button"
                      onClick={retryAllFailedSlices}
                      disabled={voiceStatus === "finalizing"}
                      className="flex items-center gap-1 rounded-md bg-accent-secondary/15 px-2.5 py-1 font-medium text-accent-secondary transition-colors hover:bg-accent-secondary/25"
                    >
                      <RotateCcw size={11} />
                      Retry failed
                    </button>
                  </div>
                )}
              </div>

              {/* Bottom row: LLM toggle + Main Play Action */}
              <div className="flex shrink-0 items-center justify-between pt-0.5">
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    role="switch"
                    aria-checked={useLlm}
                    aria-label="Use LLM"
                    onClick={() => setUseLlm((v) => !v)}
                    className={`relative h-5 w-9 shrink-0 cursor-pointer rounded-full transition-colors focus:outline-none ${
                      useLlm ? "bg-accent-secondary" : "bg-white/15"
                    }`}
                  >
                    <span
                      className={`absolute left-0.5 top-0.5 h-4 w-4 rounded-full bg-white transition-transform ${
                        useLlm ? "translate-x-4" : ""
                      }`}
                    />
                  </button>
                  <span className="select-none text-xs text-text-secondary">
                    Use LLM
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleGenerateAndPlay}
                  disabled={isLoading}
                  title={
                    inputText.trim()
                      ? "Generate and play sign sequence"
                      : isRecording
                      ? "Stop recording"
                      : "Record speech"
                  }
                  className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-accent-secondary px-5 text-sm font-semibold text-white transition hover:brightness-110 active:scale-[0.98] disabled:cursor-not-allowed disabled:opacity-40"
                >
                  {isLoading ? (
                    <>
                      <Loader2 size={16} className="animate-spin" />
                      Generating...
                    </>
                  ) : isRecording ? (
                    <>
                      <Square size={14} fill="currentColor" />
                      Stop
                    </>
                  ) : (
                    <>
                      <Play size={16} fill="currentColor" />
                      Play signs
                    </>
                  )}
                </button>
              </div>
            </>
          )}

          {/* LEARN SIGNS: fixed heading + search, independently scrollable list */}
          {activeTab === "learn" && (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              <div className="flex shrink-0 items-center justify-between">
                <span className={sectionTitleCls}>Learn signs</span>
                <span className="text-xs text-text-muted">
                  {isGlossLoading
                    ? "Loading…"
                    : `${filteredGlosses.length} of ${availableGlosses.length} signs`}
                </span>
              </div>
              <div className="relative shrink-0">
                <Search
                  size={14}
                  className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-text-muted"
                />
                <input
                  type="text"
                  value={glossSearch}
                  onChange={(e) => setGlossSearch(e.target.value)}
                  placeholder="Search signs…"
                  aria-label="Search glosses"
                  className="w-full rounded-xl bg-black/20 py-2.5 pl-9 pr-3 text-sm text-text-primary ring-1 ring-white/[0.05] placeholder:text-text-muted/60 transition-colors focus:bg-black/30 focus:outline-none focus:ring-white/[0.1]"
                />
              </div>

              {/* Only this region scrolls vertically */}
              <div
                className={`min-h-[280px] w-full flex-1 overflow-y-auto rounded-xl bg-black/20 p-2 ring-1 ring-white/[0.05] lg:min-h-0 ${thinScrollCls}`}
              >
                {isGlossLoading ? (
                  <div className="flex h-full items-center justify-center gap-2 text-xs text-text-muted">
                    <Loader2 size={16} className="animate-spin" />
                    Loading model glosses…
                  </div>
                ) : filteredGlosses.length === 0 ? (
                  <div className="flex h-full items-center justify-center px-4 text-center text-xs text-text-muted">
                    {availableGlosses.length === 0
                      ? "No glosses available in the active model."
                      : "No signs match your search."}
                  </div>
                ) : (
                  <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
                    {filteredGlosses.map((gloss) => (
                      <button
                        key={gloss}
                        type="button"
                        onClick={() => handleSelectLearnGloss(gloss)}
                        title={`Play the ${gloss} sign`}
                        className={`truncate rounded-lg px-2.5 py-2 text-left text-xs font-medium transition-colors ${
                          selectedLearnGloss === gloss
                            ? "bg-accent-secondary text-white"
                            : "bg-white/[0.06] text-text-secondary hover:bg-white/[0.12] hover:text-text-primary"
                        }`}
                      >
                        {gloss.replace(/_/g, " ")}
                      </button>
                    ))}
                  </div>
                )}
              </div>

              {selectedLearnGloss && (
                <p className="shrink-0 px-1 text-center text-xs text-text-muted">
                  Playing:{" "}
                  <span className="font-semibold text-text-secondary">
                    {selectedLearnGloss.replace(/_/g, " ")}
                  </span>
                </p>
              )}
            </div>
          )}
        </section>

        {/* RIGHT PANEL: SIGN PLAYBACK — tighter padding, avatar fills the height */}
        <section
          className={`${cardCls} ${rightPadCls} h-[70dvh] min-h-0 overflow-hidden lg:h-full lg:min-h-0`}
        >
          {result && result.gloss_sequence.length > 0 ? (
            <div className="relative h-[60dvh] min-h-0 lg:h-auto lg:flex-1">
              <ContinuousSignSimulation
                glosses={result.gloss_sequence}
                playing={playingSeq}
                restartToken={seqNonce}
                viewResetToken={viewResetToken}
                onResetView={() => setViewResetToken((t) => t + 1)}
                onSegmentChange={handleSegmentChange}
                onComplete={handleSequenceComplete}
              />
            </div>
          ) : activeTab === "learn" ? (
            /* Learn mode fallback: only while glosses load or model is empty.
               Never shows the Bengali sentence prompt here. */
            <div className="flex h-full min-h-0 flex-col gap-3">
              <div className="flex shrink-0 items-center justify-between">
                <span className={sectionTitleCls}>Sign playback</span>
                <span className="text-xs text-text-muted">
                  {isGlossLoading ? "Loading…" : `${availableGlosses.length} signs`}
                </span>
              </div>
              <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center rounded-xl bg-black/20 p-6 text-center ring-1 ring-white/[0.05]">
                {isGlossLoading ? (
                  <span className="flex items-center gap-2 text-sm text-text-muted">
                    <Loader2 size={16} className="animate-spin" />
                    Loading avatar…
                  </span>
                ) : (
                  <p className="text-sm text-text-secondary">
                    Select a sign from the list to preview it here.
                  </p>
                )}
              </div>
            </div>
          ) : (
            <div className="flex h-full min-h-0 flex-col gap-3">
              <div className="flex shrink-0 items-center justify-between">
                <span className={sectionTitleCls}>Sign playback</span>
                <span className="text-xs text-text-muted">0 signs</span>
              </div>
              <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-center rounded-xl bg-black/20 p-6 text-center ring-1 ring-white/[0.05]">
                <p className="mb-4 text-sm text-text-secondary">
                  Enter a Bengali sentence to generate the sign sequence.
                </p>
                {exampleSample.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      setInputText(exampleSample.join(" "));
                    }}
                    className="max-w-full truncate rounded-lg bg-white/10 px-4 py-2 text-sm text-text-primary transition-colors hover:bg-white/[0.16]"
                  >
                    Try: {exampleSample.join(" ")}
                  </button>
                )}
              </div>
            </div>
          )}
        </section>
      </div>
    </PageContainer>
  );
}
```

---

# FILE: `frontend/src/components/simulation/ContinuousSignSimulation.tsx`

```tsx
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
```

---

# FILE: `frontend/src/components/simulation/LandmarkSimulation.tsx`

```tsx
"use client";
import "@/lib/threeSetup";
import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import * as THREE from "three";
import { useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import { Play, Pause, RotateCcw, Database } from "lucide-react";
import { DhutiRig } from "./DhutiRig";
import { ArmRig, HandRig } from "./HandRig";
import { RoundAlpanaStage } from "./AlpanaStage";
import { TorsoRig } from "./TorsoRig";
import { SIMULATION_FOV, SimulationRoom } from "./SimulationRoom";
import {
  DHUTI_DROP,
  HEAD_WIDTH_RATIO,
  THRESH,
  TORSO_WORLD,
} from "./simulationConstants";
import { FaceRig, HeadRig, FACE_POINTS, HEAD_LEN, type SampleRef, type SampleState } from "./HeadFaceRig";
export type { SampleRef } from "./HeadFaceRig";
import {
  POSE_POINTS,
  type PosePoint,
} from "@/lib/pose";

/* ==========================================================================
 * 1. EXISTING DATA / ALIGNMENT LOGIC (unchanged)
 * ========================================================================== */

type Point2 = { x: number; y: number };

const BODY_GUIDE: PosePoint[] = [
  [-0.7, -1.25, 0, 1],
  [0.7, -1.25, 0, 1],
  [-1.1, -0.65, 0, 1],
  [1.1, -0.65, 0, 1],
  [-1.35, 0, 0, 1],
  [1.35, 0, 0, 1],
  [-0.45, 0.55, 0, 1],
  [0.45, 0.55, 0, 1],
];
const POSE_DRAW_THRESHOLD = 0.01;

const isMissingHand = (frame: number[][], offset: number) =>
  frame
    .slice(offset, offset + 21)
    .every((point) => point[0] === 0 && point[1] === 0 && point[2] === 0);

function handAnchor(frame: number[][]): Point2 {
  return isMissingHand(frame, 21)
    ? { x: BODY_GUIDE[4][0], y: BODY_GUIDE[4][1] }
    : { x: BODY_GUIDE[5][0], y: BODY_GUIDE[5][1] };
}

function validPoint(point: number[] | undefined | null): point is number[] {
  return Boolean(
    point && Number.isFinite(point[0]) && Number.isFinite(point[1]),
  );
}

interface PoseAlignment {
  center: Point2;
  scale: number;
}

function getPoseAlignments(pose: PosePoint[][]): PoseAlignment[] {
  const measurements = pose.map((frame) => {
    const shoulders = [frame[0], frame[1]];
    const hips = [frame[6], frame[7]];
    const visible = [...shoulders, ...hips].filter(
      (point) => point && point[3] >= POSE_DRAW_THRESHOLD && validPoint(point),
    );
    const centerPoints = visible.length ? visible : [frame[0], frame[1]].filter(Boolean);
    const center = centerPoints.reduce(
      (sum, point) => ({ x: sum.x + point[0], y: sum.y + point[1] }),
      { x: 0, y: 0 },
    );
    center.x /= centerPoints.length || 1;
    center.y /= centerPoints.length || 1;

    const shoulderCenter = {
      x: (frame[0]?.[0] + frame[1]?.[0]) / 2,
      y: (frame[0]?.[1] + frame[1]?.[1]) / 2,
    };
    const hipCenter = {
      x: (frame[6]?.[0] + frame[7]?.[0]) / 2,
      y: (frame[6]?.[1] + frame[7]?.[1]) / 2,
    };
    const torsoLength = Math.hypot(
      shoulderCenter.x - hipCenter.x,
      shoulderCenter.y - hipCenter.y,
    );
    return { center, torsoLength };
  });

  const validLengths = measurements
    .map(({ torsoLength }) => torsoLength)
    .filter((length) => Number.isFinite(length) && length > 0.1);
  const referenceLength =
    validLengths.reduce((sum, length) => sum + length, 0) /
      (validLengths.length || 1);

  return measurements.map(({ center, torsoLength }) => ({
    center,
    scale:
      Number.isFinite(torsoLength) && torsoLength > 0.1
        ? referenceLength / torsoLength
        : 1,
  }));
}

function stabilizePoint(point: number[], alignment: PoseAlignment): Point2 {
  return {
    x: (point[0] - alignment.center.x) * alignment.scale,
    y: (point[1] - alignment.center.y) * alignment.scale,
  };
}

/* ==========================================================================
 * 2. 3D: CONSTANTS, TYPES, FACE TOPOLOGY
 * ========================================================================== */

const Z_POSE = 0.15;
const Z_HAND = 0.5;
const Z_LIMIT = 0.4;
const SNAP_MAX_TORSOS = 1.0;

/* Keep the dhuti knee-length and independent of leg landmarks so pose noise
 * cannot stretch or shorten the garment. */
const COLOR = {
  handLeft: "#5EEAD4",
  handRight: "#C4B5FD",
} as const;

interface Bounds {
  minX: number; maxX: number; minY: number; maxY: number; minZ: number; maxZ: number;
}
const emptyBounds = (): Bounds => ({
  minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity, minZ: Infinity, maxZ: -Infinity,
});
function medianValue(values: number[]): number {
  if (!values.length) return 0;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)];
}

function growBounds(b: Bounds, x: number, y: number, z: number): void {
  if (x < b.minX) b.minX = x;
  if (x > b.maxX) b.maxX = x;
  if (y < b.minY) b.minY = y;
  if (y > b.maxY) b.maxY = y;
  if (z < b.minZ) b.minZ = z;
  if (z > b.maxZ) b.maxZ = z;
}

interface SolvedFrame {
  hasPose: boolean;
  pose: Float32Array;
  hands: Float32Array;
  handPresent: [boolean, boolean];
  facePresent: boolean;
  face: Float32Array;
  head: Float32Array;
}
export interface SolvedSequence {
  frames: SolvedFrame[];
  bounds: Bounds;
}

/* ==========================================================================
 * 3. 3D: COORDINATE CONVERSION + SEQUENCE SOLVER
 * ========================================================================== */

function writeWorld(
  out: Float32Array, o: number, x: number, y: number, z: number, scale: number,
): void {
  out[o] = x * scale;
  out[o + 1] = -y * scale;
  out[o + 2] = -z * scale;
}

function medianTorso(pose: PosePoint[][] | undefined, alignments: PoseAlignment[] | undefined): number {
  if (!pose?.length || !alignments) return TORSO_WORLD;
  const values: number[] = [];
  pose.forEach((frame, i) => {
    const ok = [0, 1, 6, 7].every(
      (k) => frame[k] && validPoint(frame[k]) && frame[k][3] >= THRESH,
    );
    if (!ok) return;
    const length =
      Math.hypot(
        (frame[0][0] + frame[1][0]) / 2 - (frame[6][0] + frame[7][0]) / 2,
        (frame[0][1] + frame[1][1]) / 2 - (frame[6][1] + frame[7][1]) / 2,
      ) * (alignments[i]?.scale ?? 1);
    if (Number.isFinite(length) && length > 0.02) values.push(length);
  });
  if (!values.length) return 0.3;
  values.sort((a, b) => a - b);
  return values[Math.floor(values.length / 2)];
}

interface SolveContext {
  scale: number;
  bounds: Bounds;
}

function poseHeadFallback(pose: Float32Array, head: Float32Array): void {
  const vis = (i: number) => pose[i * 4 + 3] >= THRESH;
  if (!vis(0) || !vis(1)) return;
  const shoulderWidth = Math.hypot(
    pose[4] - pose[0],
    pose[5] - pose[1],
    pose[6] - pose[2],
  );
  const dx = pose[4] - pose[0];
  const dy = pose[5] - pose[1];
  const cx = (pose[0] + pose[4]) / 2;
  const shoulderY = (pose[1] + pose[5]) / 2;
  const torsoLength = vis(6) && vis(7)
    ? Math.hypot(
        cx - (pose[6 * 4] + pose[7 * 4]) / 2,
        shoulderY - (pose[6 * 4 + 1] + pose[7 * 4 + 1]) / 2,
        (pose[2] + pose[6]) / 2 - (pose[6 * 4 + 2] + pose[7 * 4 + 2]) / 2,
      )
    : 0;
  const width = Math.max(
    torsoLength > 0.1 ? torsoLength * HEAD_WIDTH_RATIO : shoulderWidth * 0.62,
    0.2,
  );
  const cy = shoulderY + width * 0.58;
  const cz = (pose[2] + pose[6]) / 2;
  const roll = Math.atan2(dx < 0 ? -dy : dy, Math.abs(dx));
  const w = width;
  const h = w * 1.2;
  const d = w * 0.8;
  head.set([1, cx, cy, cz, w, h, d, cx, shoulderY + NECK_LENGTH, cz, roll]);
}

const NECK_LENGTH = 0.2;

function solveFrame(
  ctx: SolveContext,
  frame: number[][],
  poseFrame: PosePoint[] | undefined,
  alignment: PoseAlignment | undefined,
  faceAvatar: number[][] | undefined,
): SolvedFrame {
  const S = ctx.scale;
  const hasPose = Boolean(poseFrame);
  const pf = poseFrame ?? BODY_GUIDE;

  let zc = 0;
  if (hasPose) {
    const zs = [0, 1]
      .map((i) => pf[i])
      .filter((p) => p && validPoint(p) && p[3] >= THRESH && Number.isFinite(p[2]));
    if (zs.length) zc = zs.reduce((s, p) => s + p[2], 0) / zs.length;
  }
  const zLimit = Z_LIMIT / S;
  const zScale = (alignment?.scale ?? 1) * Z_POSE;
  const pose = new Float32Array(POSE_POINTS * 4);
  const poseMpZ = new Float32Array(POSE_POINTS);
  for (let i = 0; i < POSE_POINTS; i++) {
    const p = pf[i];
    if (!p || !validPoint(p) || !(p[3] >= THRESH)) continue;
    const xy = alignment ? stabilizePoint(p, alignment) : { x: p[0], y: p[1] };
    const isArm = i >= 2 && i <= 5;
    const rawZ = hasPose && isArm && Number.isFinite(p[2]) ? (p[2] - zc) * zScale : 0;
    const z = Math.max(-zLimit, Math.min(zLimit, rawZ));
    poseMpZ[i] = z;
    writeWorld(pose, i * 4, xy.x, xy.y, z, S);
    pose[i * 4 + 3] = p[3];
  }

  const hands = new Float32Array(2 * 21 * 4);
  const handPresent: [boolean, boolean] = [false, false];
  const handOffset = hasPose ? { x: 0, y: 0 } : handAnchor(frame);
  const handScale = alignment?.scale ?? 1;
  ([0, 21] as const).forEach((off, slot) => {
    if (isMissingHand(frame, off)) return;
    handPresent[slot] = true;
    const wristIdx = slot === 0 ? 4 : 5;
    const ref = [wristIdx, wristIdx - 2].find((i) => pose[i * 4 + 3] >= THRESH);
    const baseZ = ref !== undefined ? poseMpZ[ref] : 0;
    for (let j = 0; j < 21; j++) {
      const p = frame[off + j];
      if (!validPoint(p)) continue;
      const tx = p[0] + handOffset.x;
      const ty = p[1] + handOffset.y;
      const sx = alignment ? (tx - alignment.center.x) * alignment.scale : tx;
      const sy = alignment ? (ty - alignment.center.y) * alignment.scale : ty;
      const rz = Number.isFinite(p[2]) ? p[2] : 0;
      const o = (slot * 21 + j) * 4;
      writeWorld(hands, o, sx, sy, baseZ + rz * handScale * Z_HAND, S);
      hands[o + 3] = 1;
    }
    const w = slot * 21 * 4;
    if (hands[w + 3] === 1) {
      const pi = wristIdx * 4;
      const gap = Math.hypot(hands[w] - pose[pi], hands[w + 1] - pose[pi + 1]);
      if (pose[pi + 3] < THRESH || gap < SNAP_MAX_TORSOS * TORSO_WORLD) {
        pose[pi] = hands[w];
        pose[pi + 1] = hands[w + 1];
        pose[pi + 2] = hands[w + 2];
        pose[pi + 3] = Math.max(pose[pi + 3], 0.8);
      }
    }
  });

  const face = new Float32Array(FACE_POINTS * 4);
  const head = new Float32Array(HEAD_LEN);
  poseHeadFallback(pose, head);
  let facePresent = false;
  if (faceAvatar?.length === FACE_POINTS && head[0] > 0) {
    const leftTemple = faceAvatar[2];
    const rightTemple = faceAvatar[3];
    const forehead = faceAvatar[0];
    const chin = faceAvatar[1];
    if (
      validPoint(leftTemple) &&
      validPoint(rightTemple) &&
      validPoint(forehead) &&
      validPoint(chin)
    ) {
      const sourceWidth = Math.hypot(
        rightTemple[0] - leftTemple[0],
        rightTemple[1] - leftTemple[1],
      );
      const sourceHeight = Math.abs(forehead[1] - chin[1]);
      if (sourceWidth > 1e-5 && sourceHeight > 1e-5) {
        const faceCenter = alignment
          ? stabilizePoint([
              (leftTemple[0] + rightTemple[0]) / 2,
              (forehead[1] + chin[1]) / 2,
            ], alignment)
          : {
              x: (leftTemple[0] + rightTemple[0]) / 2,
              y: (forehead[1] + chin[1]) / 2,
            };
        const faceScale =
          head[4] /
          (sourceWidth * (alignment?.scale ?? 1) * S);
        const faceHeightScale =
          head[5] /
          (sourceHeight * (alignment?.scale ?? 1) * S);
        const cos = Math.cos(head[10]);
        const sin = Math.sin(head[10]);
        const noseZ = Number.isFinite(faceAvatar[14]?.[2]) ? faceAvatar[14][2] : 0;
        const stabilizedChin = alignment ? stabilizePoint(chin, alignment) : {
          x: chin[0],
          y: chin[1],
        };
        const chinX = (stabilizedChin.x - faceCenter.x) * S * faceScale;
        const chinY = -(stabilizedChin.y - faceCenter.y) * S * faceHeightScale;
        const faceOriginX = head[7] - (chinX * cos - chinY * sin);
        const faceOriginY = head[8] - (chinX * sin + chinY * cos);
        let validCount = 0;
        for (let index = 0; index < FACE_POINTS; index++) {
          const point = faceAvatar[index];
          if (!validPoint(point) || !Number.isFinite(point[2])) continue;
          const stabilized = alignment ? stabilizePoint(point, alignment) : {
            x: point[0],
            y: point[1],
          };
          const localX = (stabilized.x - faceCenter.x) * S * faceScale;
          const localY = -(stabilized.y - faceCenter.y) * S * faceHeightScale;
          const offset = index * 4;
          face[offset] = faceOriginX + localX * cos - localY * sin;
          face[offset + 1] = faceOriginY + localX * sin + localY * cos;
          face[offset + 2] =
            head[3] +
            head[6] * 0.52 +
            (noseZ - point[2]) * S * faceScale * 0.25;
          face[offset + 3] = 1;
          validCount++;
        }
        facePresent = validCount >= Math.ceil(FACE_POINTS * 0.75);
      }
    }
  }

  /* Reject stray landmarks while retaining the upper-body and hand range. */
  const b = ctx.bounds;
  let ccx = 0, ccy = 0, ccz = 0, ccn = 0;
  for (const i of [0, 1, 6, 7]) {
    if (pose[i * 4 + 3] < THRESH) continue;
    ccx += pose[i * 4]; ccy += pose[i * 4 + 1]; ccz += pose[i * 4 + 2]; ccn++;
  }
  if (ccn) { ccx /= ccn; ccy /= ccn; ccz /= ccn; }
  const inReach = (x: number, y: number, z: number, maxTorso: number) =>
    Math.hypot(x - ccx, y - ccy) <= maxTorso * TORSO_WORLD &&
    Math.abs(z - ccz) <= maxTorso * TORSO_WORLD;
  for (let i = 0; i < POSE_POINTS; i++) {
    if (
      pose[i * 4 + 3] >= THRESH &&
      inReach(pose[i * 4], pose[i * 4 + 1], pose[i * 4 + 2], 3.4)
    ) {
      growBounds(b, pose[i * 4], pose[i * 4 + 1], pose[i * 4 + 2]);
    }
  }
  for (let i = 0; i < 42; i++) {
    if (
      hands[i * 4 + 3] === 1 &&
      inReach(hands[i * 4], hands[i * 4 + 1], hands[i * 4 + 2], 2.6)
    ) {
      growBounds(b, hands[i * 4], hands[i * 4 + 1], hands[i * 4 + 2]);
    }
  }
  if (head[0] > 0 && inReach(head[1], head[2], head[3], 2.4)) {
    growBounds(b, head[1] - head[4] / 2, head[2] - head[5] / 2, head[3]);
    growBounds(b, head[1] + head[4] / 2, head[2] + head[5] / 2, head[3] + head[6] / 2);
  }
  return { hasPose, pose, hands, handPresent, facePresent, face, head };
}

function solveSequence(
  frames: number[][][],
  pose: PosePoint[][] | undefined,
  alignments: PoseAlignment[] | undefined,
  faceAvatar: number[][][] | undefined,
): SolvedSequence {
  const ctx: SolveContext = {
    scale: TORSO_WORLD / medianTorso(pose, alignments),
    bounds: emptyBounds(),
  };
  const solved = frames.map((frame, f) =>
    solveFrame(ctx, frame, pose?.[f], alignments?.[f], faceAvatar?.[f]),
  );

  const hemHeights = solved.flatMap(({ pose: framePose }) => {
    if (
      framePose[6 * 4 + 3] < THRESH ||
      framePose[7 * 4 + 3] < THRESH
    ) {
      return [];
    }
    return [(framePose[6 * 4 + 1] + framePose[7 * 4 + 1]) / 2 - DHUTI_DROP];
  });
  if (hemHeights.length) {
    ctx.bounds.minY = Math.min(
      ctx.bounds.minY,
      hemHeights.reduce((lowest, height) => Math.min(lowest, height), Infinity) - 0.44,
    );
    const hips = solved.flatMap(({ pose: framePose }) =>
      framePose[6 * 4 + 3] >= THRESH && framePose[7 * 4 + 3] >= THRESH
        ? [{
            x: (framePose[6 * 4] + framePose[7 * 4]) / 2,
            z: (framePose[6 * 4 + 2] + framePose[7 * 4 + 2]) / 2,
          }]
        : [],
    );
    const stageRadius = Math.max((ctx.bounds.maxX - ctx.bounds.minX) * 0.74, 1.55);
    const stageCenterX = medianValue(hips.map(({ x }) => x));
    const stageCenterZ = medianValue(hips.map(({ z }) => z));
    ctx.bounds.minX = Math.min(ctx.bounds.minX, stageCenterX - stageRadius);
    ctx.bounds.maxX = Math.max(ctx.bounds.maxX, stageCenterX + stageRadius);
    ctx.bounds.minZ = Math.min(ctx.bounds.minZ, stageCenterZ - stageRadius);
    ctx.bounds.maxZ = Math.max(ctx.bounds.maxZ, stageCenterZ + stageRadius);
  }

  return { frames: solved, bounds: ctx.bounds };
}

/* ==========================================================================
 * 4. 3D: FRAME SAMPLING
 * ========================================================================== */

function createSampleState(): SampleState {
  return {
    pose: new Float32Array(POSE_POINTS * 4),
    poseInit: new Uint8Array(POSE_POINTS),
    hands: [new Float32Array(63), new Float32Array(63)],
    handValid: [new Uint8Array(21), new Uint8Array(21)],
    handInit: new Uint8Array(2),
    handAlpha: new Float32Array(2),
    face: new Float32Array(FACE_POINTS * 3),
    faceValid: new Uint8Array(FACE_POINTS),
    faceInit: new Uint8Array(FACE_POINTS),
    head: new Float32Array(HEAD_LEN),
    headValid: false,
    headInit: false,
    facePresent: false,
    hasPose: false,
  };
}

const _t = new Float32Array(4);

function blendSource(A: Float32Array, B: Float32Array, i: number, a: number, minW: number): boolean {
  const o = i * 4;
  const okA = A[o + 3] >= minW;
  const okB = B[o + 3] >= minW;
  if (!okA && !okB) return false;
  if (okA && okB) {
    for (let k = 0; k < 4; k++) _t[k] = A[o + k] + (B[o + k] - A[o + k]) * a;
  } else {
    const src = okA ? A : B;
    for (let k = 0; k < 4; k++) _t[k] = src[o + k];
  }
  return true;
}

function easeInto(dst: Float32Array, o: number, init: boolean, kxy: number, kz: number): void {
  if (!init) {
    dst[o] = _t[0]; dst[o + 1] = _t[1]; dst[o + 2] = _t[2];
    return;
  }
  dst[o] += (_t[0] - dst[o]) * kxy;
  dst[o + 1] += (_t[1] - dst[o + 1]) * kxy;
  dst[o + 2] += (_t[2] - dst[o + 2]) * kz;
}

function sampleFrame(
  seq: SolvedSequence, st: SampleState, playhead: number, delta: number, snap: boolean,
): void {
  const n = seq.frames.length;
  const i0 = Math.min(Math.max(Math.floor(playhead), 0), n - 1);
  const i1 = Math.min(i0 + 1, n - 1);
  const a = i1 === i0 ? 0 : playhead - i0;
  const f0 = seq.frames[i0];
  const f1 = seq.frames[i1];
  const kxy = snap ? 1 : 1 - Math.exp(-delta * 40);
  const kz = snap ? 1 : 1 - Math.exp(-delta * 14);

  for (let i = 0; i < POSE_POINTS; i++) {
    const o = i * 4;
    if (!blendSource(f0.pose, f1.pose, i, a, THRESH)) {
      st.pose[o + 3] = 0;
      st.poseInit[i] = 0;
      continue;
    }
    easeInto(st.pose, o, st.poseInit[i] === 1, kxy, kz);
    st.pose[o + 3] = _t[3];
    st.poseInit[i] = 1;
  }
  st.hasPose = (a < 0.5 ? f0 : f1).hasPose;

  for (let h = 0; h < 2; h++) {
    const present = f0.handPresent[h] || f1.handPresent[h];
    if (present && st.handAlpha[h] < 0.08) st.handInit[h] = 0;
    const target = present ? 1 : 0;
    st.handAlpha[h] = snap
      ? target
      : st.handAlpha[h] + (target - st.handAlpha[h]) * (1 - Math.exp(-delta * (present ? 16 : 5)));
    if (!present) continue;
    const pts = st.hands[h];
    const valid = st.handValid[h];
    const init = st.handInit[h] === 1;
    for (let j = 0; j < 21; j++) {
      if (!blendSource(f0.hands, f1.hands, h * 21 + j, a, 0.5)) {
        valid[j] = 0;
        continue;
      }
      valid[j] = 1;
      easeInto(pts, j * 3, init, kxy, kz);
    }
    st.handInit[h] = 1;
  }

  st.facePresent = f0.facePresent || f1.facePresent;
  for (let k = 0; k < FACE_POINTS; k++) {
    if (!blendSource(f0.face, f1.face, k, a, 0.5)) {
      st.faceValid[k] = 0;
      st.faceInit[k] = 0;
      continue;
    }
    st.faceValid[k] = 1;
    easeInto(st.face, k * 3, st.faceInit[k] === 1, kxy, kz);
    st.faceInit[k] = 1;
  }

  const v0 = f0.head[0] > 0;
  const v1 = f1.head[0] > 0;
  st.headValid = v0 || v1;
  if (st.headValid) {
    const kh = snap ? 1 : 1 - Math.exp(-delta * 25);
    for (let k = 1; k < HEAD_LEN; k++) {
      const t = v0 && v1
        ? f0.head[k] + (f1.head[k] - f0.head[k]) * a
        : v0
          ? f0.head[k]
          : f1.head[k];
      st.head[k] = st.headInit ? st.head[k] + (t - st.head[k]) * kh : t;
    }
    st.headInit = true;
  } else {
    st.headInit = false;
  }
}

/* ==========================================================================
 * 5. 3D: SHARED THREE HELPERS
 * ========================================================================== */

const _p = new THREE.Vector3();
const _d = new THREE.Vector3();
/* ==========================================================================
 * 6. 3D: RIG COMPONENTS
 * ========================================================================== */

/* ==========================================================================
 * 7. 3D: PLAYBACK, CAMERA, FLOOR, SCENE
 * ========================================================================== */

interface PlaybackState { playing: boolean; speed: number }

function PlaybackDriver({
  seq, sampleRef, playheadRef, playbackRef, fps, onFrame, loop, onComplete, restartToken,
}: {
  seq: SolvedSequence;
  sampleRef: SampleRef;
  playheadRef: React.MutableRefObject<number>;
  playbackRef: React.MutableRefObject<PlaybackState>;
  fps: number;
  onFrame: (frame: number) => void;
  loop: boolean;
  onComplete?: () => void;
  restartToken: number;
}) {
  const lastShown = useRef(-1);
  const lastPlayhead = useRef(-100);
  const completed = useRef(false);
  const onCompleteRef = useRef(onComplete);
  onCompleteRef.current = onComplete;

  useEffect(() => {
    completed.current = false;
  }, [restartToken]);

  useFrame((_, delta) => {
    const n = seq.frames.length;
    if (n === 0) return;
    const dt = Math.min(delta, 0.1);
    const pb = playbackRef.current;
    let ph = playheadRef.current;
    if (pb.playing && n > 1) {
      ph += dt * fps * pb.speed;
      if (ph >= n) {
        if (loop) {
          ph %= n;
        } else {
          ph = n - 1;
          pb.playing = false;
          if (!completed.current) {
            completed.current = true;
            onCompleteRef.current?.();
          }
        }
      }
      playheadRef.current = ph;
    }
    ph = Math.min(Math.max(ph, 0), n - 1 + 0.999);
    const snap = Math.abs(ph - lastPlayhead.current) > 2.5;
    lastPlayhead.current = ph;
    sampleFrame(seq, sampleRef.current, Math.min(ph, n - 1), dt, snap);
    const shown = Math.min(Math.floor(ph), n - 1);
    if (shown !== lastShown.current) {
      lastShown.current = shown;
      onFrame(shown);
    }
  }, -2);
  return null;
}

type ViewKind =
  | "front" | "side" | "angle" | "reset"
  | "focusHands" | "focusFace";
interface ViewCommand { kind: ViewKind; nonce: number }

const VIEW_DIRS = {
  front: new THREE.Vector3(0, 0.04, 1).normalize(),
  side: new THREE.Vector3(1, 0.04, 0).normalize(),
  angle: new THREE.Vector3(0.62, 0.18, 0.76).normalize(),
};

function computeFraming(b: Bounds, aspect: number): { center: THREE.Vector3; distance: number } {
  if (!Number.isFinite(b.minX)) return { center: new THREE.Vector3(), distance: 6 };
  const center = new THREE.Vector3((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
  const halfW = Math.max((b.maxX - b.minX) / 2, 0.3);
  const halfH = Math.max((b.maxY - b.minY) / 2, 0.3);
  const halfD = Math.max((b.maxZ - b.minZ) / 2, 0);
  const t = Math.tan(THREE.MathUtils.degToRad(SIMULATION_FOV) / 2);
  const distance =
    Math.max((halfH * 1.08) / t, (halfW * 1.08) / (t * Math.max(aspect, 0.2))) + halfD + 0.15;
  return { center, distance };
}

type OrbitControlsHandle = React.ElementRef<typeof OrbitControls>;

function CameraRig({
  bounds, command, defaultCameraDistanceScale, defaultCameraVerticalOffset,
  horizontalOnly, sampleRef, viewResetToken,
}: {
  bounds: Bounds;
  command: ViewCommand;
  defaultCameraDistanceScale: number;
  defaultCameraVerticalOffset: number;
  horizontalOnly: boolean;
  sampleRef: SampleRef;
  viewResetToken: number;
}) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const controlsRef = useRef<OrbitControlsHandle>(null);
  const goal = useRef<{ pos: THREE.Vector3; target: THREE.Vector3 } | null>(null);
  const focusRef = useRef<{ kind: "hands" | "face"; dist: number } | null>(null);
  const focusPoint = useRef(new THREE.Vector3());
  const focusInit = useRef(false);
  const interacted = useRef(false);
  const lastViewResetToken = useRef(viewResetToken);
  const dragging = useRef(false);
  const aspect = size.width / Math.max(size.height, 1);
  const framing = useMemo(() => computeFraming(bounds, aspect), [bounds, aspect]);
  const framingRef = useRef(framing);
  framingRef.current = framing;

  const getDefaultView = useCallback(() => {
    const { center, distance } = framingRef.current;
    const viewDistance = distance * defaultCameraDistanceScale;
    const target = center.clone();
    target.y +=
      defaultCameraVerticalOffset *
      2 *
      viewDistance *
      Math.tan(THREE.MathUtils.degToRad(SIMULATION_FOV) / 2);
    return { target, distance: viewDistance };
  }, [defaultCameraDistanceScale, defaultCameraVerticalOffset]);

  const placeFront = useCallback(() => {
    const { target, distance } = getDefaultView();
    camera.position.copy(target).addScaledVector(VIEW_DIRS.front, distance);
    const ctl = controlsRef.current;
    if (ctl) {
      ctl.target.copy(target);
      ctl.update();
    } else {
      camera.lookAt(target);
    }
  }, [camera, getDefaultView]);

  useLayoutEffect(() => {
    interacted.current = false;
    goal.current = null;
    focusRef.current = null;
    focusInit.current = false;
    placeFront();
  }, [bounds, placeFront]);

  useEffect(() => {
    if (!interacted.current) placeFront();
  }, [framing.distance, placeFront]);

  useEffect(() => {
    const el = gl.domElement;
    const down = () => { dragging.current = true; };
    const up = () => { dragging.current = false; };
    el.addEventListener("pointerdown", down);
    window.addEventListener("pointerup", up);
    return () => {
      el.removeEventListener("pointerdown", down);
      window.removeEventListener("pointerup", up);
    };
  }, [gl]);

  useEffect(() => {
    if (command.nonce === 0) return;
    const { target, distance: base } = getDefaultView();
    const ctl = controlsRef.current;
    const currentTarget = ctl ? ctl.target.clone() : target.clone();
    const offset = camera.position.clone().sub(currentTarget);
    const current = offset.length() || base;
    switch (command.kind) {
      case "front":
      case "side":
      case "angle":
        focusRef.current = null;
        goal.current = {
          pos: target.clone().addScaledVector(VIEW_DIRS[command.kind], current),
          target: target.clone(),
        };
        break;
      case "reset":
        interacted.current = false;
        focusRef.current = null;
        focusInit.current = false;
        goal.current = null;
        camera.position.copy(target).addScaledVector(VIEW_DIRS.front, base);
        if (ctl) {
          ctl.target.copy(target);
          ctl.update();
        } else {
          camera.lookAt(target);
        }
        break;
      case "focusHands":
      case "focusFace":
        interacted.current = true;
        goal.current = null;
        focusRef.current = {
          kind: command.kind === "focusHands" ? "hands" : "face",
          dist: framingRef.current.distance * 0.34,
        };
        focusInit.current = false;
        break;
    }
  }, [command, camera, getDefaultView]);

  useEffect(() => {
    if (lastViewResetToken.current === viewResetToken) return;
    lastViewResetToken.current = viewResetToken;
    const { target, distance } = getDefaultView();
    interacted.current = false;
    focusRef.current = null;
    focusInit.current = false;
    goal.current = null;
    camera.position.copy(target).addScaledVector(VIEW_DIRS.front, distance);
    const controls = controlsRef.current;
    if (controls) {
      controls.target.copy(target);
      controls.update();
    } else {
      camera.lookAt(target);
    }
  }, [viewResetToken, camera, getDefaultView]);

  useFrame((_, delta) => {
    const ctl = controlsRef.current;
    if (!ctl) return;

    (ctl as unknown as { zoomToCursor?: boolean }).zoomToCursor = !focusRef.current;

    if (focusRef.current) {
      const st = sampleRef.current;
      if (focusRef.current.kind === "face" && st.headValid) {
        _p.set(st.head[1], st.head[2], st.head[3]);
      } else {
        let nx = 0, ny = 0, nz = 0, n = 0;
        for (let h = 0; h < 2; h++) {
          if (st.handAlpha[h] > 0.4 && st.handValid[h][0] === 1) {
            nx += st.hands[h][0]; ny += st.hands[h][1]; nz += st.hands[h][2]; n++;
          }
        }
        if (n === 0) {
          const P = st.pose;
          for (const i of [15, 16]) {
            if (P[i * 4 + 3] >= THRESH) {
              nx += P[i * 4]; ny += P[i * 4 + 1]; nz += P[i * 4 + 2]; n++;
            }
          }
        }
        if (n === 0 && st.headValid) { nx = st.head[1]; ny = st.head[2]; nz = st.head[3]; n = 1; }
        if (n > 0) _p.set(nx / n, ny / n, nz / n);
        else _p.set(0, 0, 0);
      }
      if (!focusInit.current) { focusPoint.current.copy(_p); focusInit.current = true; }
      else focusPoint.current.lerp(_p, 1 - Math.exp(-delta * 6));

      const k = 1 - Math.exp(-delta * 7);
      ctl.target.lerp(focusPoint.current, k);
      _d.copy(camera.position).sub(ctl.target);
      if (_d.lengthSq() < 1e-6) _d.set(0, 0, 1);
      _d.normalize();
      camera.position.copy(ctl.target).addScaledVector(_d, focusRef.current.dist);
      ctl.update();
    } else {
      const g = goal.current;
      if (g) {
        const k = 1 - Math.exp(-delta * 9);
        camera.position.lerp(g.pos, k);
        ctl.target.lerp(g.target, k);
        ctl.update();
        const eps = framingRef.current.distance * 0.002;
        if (camera.position.distanceToSquared(g.pos) < eps * eps) {
          camera.position.copy(g.pos);
          ctl.target.copy(g.target);
          ctl.update();
          goal.current = null;
        }
      }
    }

  });

  return (
    <OrbitControls
      ref={controlsRef}
      makeDefault
      enableZoom
      enableDamping
      dampingFactor={0.1}
      rotateSpeed={0.8}
      zoomSpeed={0.8}
      screenSpacePanning
      enablePan
      minPolarAngle={horizontalOnly ? Math.PI / 2 : 0}
      maxPolarAngle={horizontalOnly ? Math.PI / 2 : Math.PI}
      minDistance={framing.distance / 7}
      maxDistance={framing.distance}
      onStart={() => {
        interacted.current = true;
        if (dragging.current) {
          goal.current = null;
          focusRef.current = null;
        }
      }}
    />
  );
}

function SceneContent({
  seq, fps, playheadRef, playbackRef, command, onFrame,
  loop, onComplete, restartToken, defaultCameraDistanceScale, defaultCameraVerticalOffset,
  horizontalOnly, viewResetToken,
}: {
  seq: SolvedSequence;
  fps: number;
  playheadRef: React.MutableRefObject<number>;
  playbackRef: React.MutableRefObject<PlaybackState>;
  command: ViewCommand;
  onFrame: (frame: number) => void;
  loop: boolean;
  onComplete?: () => void;
  restartToken: number;
  defaultCameraDistanceScale: number;
  defaultCameraVerticalOffset: number;
  horizontalOnly: boolean;
  viewResetToken: number;
}) {
  const sampleRef = useMemo<SampleRef>(() => ({ current: createSampleState() }), [seq]);
  return (
    <>
      <PlaybackDriver
        seq={seq} sampleRef={sampleRef} playheadRef={playheadRef}
        playbackRef={playbackRef} fps={fps} onFrame={onFrame} loop={loop}
        onComplete={onComplete} restartToken={restartToken}
      />
      <CameraRig
        bounds={seq.bounds}
        command={command}
        defaultCameraDistanceScale={defaultCameraDistanceScale}
        defaultCameraVerticalOffset={defaultCameraVerticalOffset}
        horizontalOnly={horizontalOnly}
        sampleRef={sampleRef}
        viewResetToken={viewResetToken}
      />
      <RoundAlpanaStage seq={seq} />
      <TorsoRig sampleRef={sampleRef} playbackRef={playbackRef} />
      <HeadRig sampleRef={sampleRef} />
      <ArmRig sampleRef={sampleRef} />
      <DhutiRig sampleRef={sampleRef} />
      <FaceRig sampleRef={sampleRef} />
      <HandRig slot={0} color={COLOR.handLeft} sampleRef={sampleRef} />
      <HandRig slot={1} color={COLOR.handRight} sampleRef={sampleRef} />
    </>
  );
}

function detectWebGL(): boolean {
  try {
    const probe = document.createElement("canvas");
    const gl = (probe.getContext("webgl2") || probe.getContext("webgl")) as WebGLRenderingContext | null;
    gl?.getExtension("WEBGL_lose_context")?.loseContext();
    return Boolean(gl);
  } catch {
    return false;
  }
}

/* ==========================================================================
 * 8. PUBLIC COMPONENT
 * ========================================================================== */

interface LandmarkSimulationProps {
  frames?: number[][][];
  pose?: PosePoint[][];
  faceAvatar?: number[][][];
  fps?: number;
  defaultCameraDistanceScale?: number;
  defaultCameraVerticalOffset?: number;
  title?: string;
  minimal?: boolean;
  loop?: boolean;
  onFrameChange?: (frame: number) => void;
  onComplete?: () => void;
  restartToken?: number;
  horizontalOnly?: boolean;
  autoPlay?: boolean;
  viewResetToken?: number;
}

const VIEW_BUTTONS: { label: string; kind: ViewKind }[] = [
  { label: "FRONT", kind: "front" },
  { label: "SIDE", kind: "side" },
  { label: "3/4", kind: "angle" },
  { label: "HANDS", kind: "focusHands" },
  { label: "FACE", kind: "focusFace" },
  { label: "RESET", kind: "reset" },
];

export function LandmarkSimulation({
  frames,
  pose,
  faceAvatar,
  fps = 15,
  defaultCameraDistanceScale = 1,
  defaultCameraVerticalOffset = 0,
  title,
  minimal = false,
  loop = true,
  onFrameChange,
  onComplete,
  restartToken = 0,
  horizontalOnly = true, // same stage angle everywhere => both viewers match
  autoPlay = true,
  viewResetToken = 0,
}: LandmarkSimulationProps) {
  const [currentFrame, setCurrentFrame] = useState(0);
  const [isPlaying, setIsPlaying] = useState(autoPlay);
  const [playbackSpeed, setPlaybackSpeed] = useState<number>(1);
  const [webgl, setWebgl] = useState<boolean | null>(null);
  const [viewerFailed, setViewerFailed] = useState(false);
  const [viewCommand, setViewCommand] = useState<ViewCommand>({ kind: "reset", nonce: 0 });

  const playheadRef = useRef(0);
  const playbackRef = useRef<PlaybackState>({ playing: autoPlay, speed: 1 });
  playbackRef.current.playing = minimal ? autoPlay : isPlaying;
  playbackRef.current.speed = playbackSpeed;
  const lastRestartTokenRef = useRef(restartToken);

  const totalFrames = frames?.length ?? 0;
  const poseAlignments = useMemo(
    () => (pose?.length ? getPoseAlignments(pose) : undefined),
    [pose],
  );
  const seq = useMemo(
    () =>
      frames?.length
        ? solveSequence(frames, pose, poseAlignments, faceAvatar)
        : null,
    [frames, pose, poseAlignments, faceAvatar],
  );

  const mode: "pending" | "3d" | "unavailable" =
    webgl === null ? "pending" : webgl && !viewerFailed && seq ? "3d" : "unavailable";

  const currentFrameData = frames?.[currentFrame];
  const currentHandsCount = currentFrameData
    ? [0, 21].filter((offset) => !isMissingHand(currentFrameData, offset)).length
    : 0;
  const currentFaceAvatarCount = faceAvatar?.[currentFrame]?.length ?? 0;
  const displayTitle = title?.replace(/^.*onnx_models[\\/]\d+[:/\\]?/i, "") ?? title;

  useEffect(() => {
    setWebgl(detectWebGL());
  }, []);

  useEffect(() => {
    if (playheadRef.current >= totalFrames) {
      playheadRef.current = 0;
      setCurrentFrame(0);
    }
  }, [totalFrames]);

  useEffect(() => {
    if (lastRestartTokenRef.current === restartToken) return;
    lastRestartTokenRef.current = restartToken;
    playheadRef.current = 0;
    playbackRef.current.playing = true;
    setIsPlaying(true);
    setCurrentFrame(0);
  }, [restartToken]);

  const handleFrame = useCallback((frame: number) => {
    setCurrentFrame(frame);
    onFrameChange?.(frame);
  }, [onFrameChange]);
  const handleFail = useCallback(() => setViewerFailed(true), []);
  const sendView = (kind: ViewKind) =>
    setViewCommand((c) => ({ kind, nonce: c.nonce + 1 }));

  const seek = (value: number) => {
    playheadRef.current = value;
    setCurrentFrame(value);
  };

  if (totalFrames === 0) {
    return (
      <div className="aspect-video w-full bg-background border border-border rounded-md flex flex-col items-center justify-center space-y-2">
        <Database size={28} className="text-text-muted" />
        <div className="text-xs font-mono text-text-secondary">NO LANDMARK DATA</div>
        <div className="text-[11px] text-text-muted max-w-xs text-center">
          No extracted sequence exists for this sign yet. Run training extraction or accept a community sample.
        </div>
      </div>
    );
  }

  const overlayButton =
    "px-2 py-0.5 rounded text-[10px] border border-border bg-surface/80 text-text-secondary backdrop-blur hover:text-text-primary";

  return (
    <div className={minimal
      ? "relative aspect-[16/10] w-full overflow-hidden rounded-xl border border-border bg-background"
      : "bg-surface border border-border rounded-md overflow-hidden flex flex-col"}>
      {!minimal && <div className="flex min-w-0 flex-nowrap items-center gap-x-2 overflow-hidden whitespace-nowrap border-b border-border bg-surface-elevated/50 px-3 py-2 tech-mono text-[11px] text-text-secondary">
        <span className="shrink-0">
          Frame: <strong className="text-text-primary">{currentFrame + 1}/{totalFrames}</strong>
        </span>
        <span className="shrink-0" aria-hidden="true">|</span>
        <span className="shrink-0">FPS: <strong className="text-accent-primary">{fps}</strong></span>
        <span className="shrink-0" aria-hidden="true">|</span>
        <span className="shrink-0">
          Hands: <strong className="text-status-approved">{currentHandsCount}</strong>
        </span>
        <span className="shrink-0" aria-hidden="true">|</span>
        {pose?.length ? (
          <span className="shrink-0">
            Pose: <strong className="text-[#818CF8]">{POSE_POINTS}</strong>
          </span>
        ) : (
          <span className="shrink-0 text-[#818CF8]">Body guide</span>
        )}
        {currentFaceAvatarCount > 0 ? (
          <>
            <span className="shrink-0" aria-hidden="true">|</span>
            <span className="shrink-0 text-sky-300">Face: {currentFaceAvatarCount}</span>
          </>
        ) : faceAvatar ? (
          <>
            <span className="shrink-0" aria-hidden="true">|</span>
            <span className="shrink-0 text-text-muted">No face</span>
          </>
        ) : null}
        {displayTitle && (
          <>
            <span className="shrink-0" aria-hidden="true">|</span>
            <span className="min-w-0 truncate text-accent-secondary" title={title}>
              {displayTitle}
            </span>
          </>
        )}
      </div>}

      <div className={minimal
        ? "absolute inset-0 flex items-center justify-center canvas-grid-bg overflow-hidden"
        : "relative aspect-video w-full bg-background flex items-center justify-center canvas-grid-bg overflow-hidden"}>
        {mode === "3d" && seq && (
          <SimulationRoom onFail={handleFail}>
            <SceneContent
              seq={seq}
              fps={fps}
              defaultCameraDistanceScale={defaultCameraDistanceScale}
              defaultCameraVerticalOffset={defaultCameraVerticalOffset}
              playheadRef={playheadRef}
              playbackRef={playbackRef}
              command={viewCommand}
              onFrame={handleFrame}
              loop={loop}
              onComplete={onComplete}
              restartToken={restartToken}
              horizontalOnly={horizontalOnly}
              viewResetToken={viewResetToken}
            />
          </SimulationRoom>
        )}
        {mode === "unavailable" && (
          <div className="px-6 text-center text-[11px] text-text-muted">
            The 3D viewer needs WebGL, which is not available in this browser.
          </div>
        )}

        {!minimal && (
          <div className="absolute right-2 top-2 flex flex-wrap justify-end gap-1 tech-mono">
            {mode === "3d" &&
              VIEW_BUTTONS.map(({ label, kind }) => (
                <button key={kind} type="button" onClick={() => sendView(kind)} className={overlayButton}>
                  {label}
                </button>
              ))}
          </div>
        )}
      </div>

      {!minimal && <div className="p-3 bg-surface-elevated/50 border-t border-border flex items-center justify-between tech-mono text-xs">
        <div className="flex items-center space-x-2">
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="p-1.5 rounded bg-surface hover:bg-surface-elevated border border-border text-text-primary"
            title={isPlaying ? "Pause" : "Play"}
          >
            {isPlaying ? <Pause size={14} /> : <Play size={14} />}
          </button>
          <button
            onClick={() => seek(0)}
            className="p-1.5 rounded bg-surface hover:bg-surface-elevated border border-border text-text-secondary hover:text-text-primary"
            title="Reset"
          >
            <RotateCcw size={14} />
          </button>

          <span className="text-text-muted text-[11px] ml-2">
            SPEED:
          </span>
          {[0.5, 1, 2].map((spd) => (
            <button
              key={spd}
              onClick={() => setPlaybackSpeed(spd)}
              className={`px-2 py-0.5 rounded text-[11px] border ${
                playbackSpeed === spd
                  ? "bg-accent-primary/20 border-accent-primary text-accent-primary font-bold"
                  : "bg-surface border-border text-text-secondary hover:text-text-primary"
              }`}
            >
              {spd}x
            </button>
          ))}
        </div>

        <div className="flex-1 mx-6 flex items-center">
          <input
            type="range"
            min={0}
            max={totalFrames - 1}
            value={currentFrame}
            onChange={(e) => seek(parseInt(e.target.value))}
            className="w-full accent-accent-primary bg-surface h-1.5 rounded-lg cursor-pointer"
          />
        </div>

        <div className="text-[11px] text-text-secondary">
          {((currentFrame / fps)).toFixed(2)}s / {(totalFrames / fps).toFixed(2)}s
        </div>
      </div>}
    </div>
  );
}
```

---

# FILE: `frontend/src/components/simulation/HeadFaceRig.tsx`

```tsx
"use client";

import { useEffect, useLayoutEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import { mergeVertices } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { THRESH } from "./simulationConstants";
import {
  getBoneGeometry,
  hideAll,
  placeBone,
} from "./RigUtils";

export const FACE_POINTS = 19;
export const HEAD_LEN = 11;

export interface SampleState {
  pose: Float32Array;
  poseInit: Uint8Array;
  hands: [Float32Array, Float32Array];
  handValid: [Uint8Array, Uint8Array];
  handInit: Uint8Array;
  handAlpha: Float32Array;
  face: Float32Array;
  faceValid: Uint8Array;
  faceInit: Uint8Array;
  head: Float32Array;
  headValid: boolean;
  headInit: boolean;
  facePresent: boolean;
  hasPose: boolean;
}

export type SampleRef = { current: SampleState };

// Curve segment counts
const BROW_STEPS = 10;
const EYE_STEPS = 28;
const PUPIL_STEPS = 16;
const SPARKLE_STEPS = 8;
const NOSE_SEGMENTS = 4;
const LIP_STEPS = 20;
const NECK_SEGMENTS = 4;

const FACE_SEGMENTS = 240;

// ---------------------------------------------------------------------------
// Head Shell Tuning
// ---------------------------------------------------------------------------
const HEAD_FIT_X = 1.26;
const HEAD_FIT_Y = 1.06;
const HEAD_DEPTH = 0.62;
const HEAD_BACK = 0.48;
const HEAD_FOLLOW = 0.45;
const HEAD_SCALE_FOLLOW = 0.12;

// Downward pitch correction (~5.5 degrees) so head looks straight forward
const PITCH_DOWN = 0.095;
const cosPitch = Math.cos(PITCH_DOWN);
const sinPitch = Math.sin(PITCH_DOWN);

export const HEAD_FACING = {
  center: new THREE.Vector3(),
  front: new THREE.Vector3(0, 0, 1),
  right: new THREE.Vector3(1, 0, 0),
  valid: false,
};

function createCleanCuteHeadGeometry(): THREE.BufferGeometry {
  const base = new THREE.SphereGeometry(1, 64, 48);
  base.deleteAttribute("normal");
  base.deleteAttribute("uv");
  const pos = base.getAttribute("position") as THREE.BufferAttribute;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    // Superellipsoid squircle rounding
    const n = 2.75;
    const sum = Math.pow(Math.abs(x), n) + Math.pow(Math.abs(y), n) + Math.pow(Math.abs(z), n);
    const r = Math.pow(sum, -1 / n);

    let nx = x * r;
    let ny = y * r;
    let nz = z * r;

    // Gentle bottom taper
    if (ny < 0) {
      const taper = 1.0 - 0.1 * Math.pow(-ny, 1.5);
      nx *= taper;
      nz *= taper;
    }

    pos.setXYZ(i, nx, ny, nz);
  }

  const merged = mergeVertices(base, 1e-4);
  merged.computeVertexNormals();
  base.dispose();
  return merged;
}

function createExteriorEarGeometry(): THREE.BufferGeometry {
  const geo = new THREE.CylinderGeometry(0.14, 0.18, 0.08, 32);
  geo.rotateZ(Math.PI / 2);
  geo.translate(0.04, 0, 0);
  return geo;
}

// ---------------------------------------------------------------------------
// Frosted Glass Shader: Reduced Inner Blue Core + Luminous Mint Rim
// ---------------------------------------------------------------------------
function createHeadMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: true,
    side: THREE.FrontSide,
    blending: THREE.NormalBlending,
    uniforms: {
      uInnerGlow: { value: new THREE.Color("#050f1a") },
      uCoreGlow: { value: new THREE.Color("#0b4e78") },
      uRimColor: { value: new THREE.Color("#5effdc") },
      uHazeColor: { value: new THREE.Color("#4effd3") },
    },
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vView;
      void main() {
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vNormal = normalize(normalMatrix * normal);
        vView = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uInnerGlow;
      uniform vec3 uRimColor;
      uniform vec3 uCoreGlow;
      uniform vec3 uHazeColor;
      varying vec3 vNormal;
      varying vec3 vView;

      float hash(vec2 p) {
        return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
      }

      void main() {
        vec3 N = normalize(vNormal);
        vec3 V = normalize(vView);

        float grain = (hash(gl_FragCoord.xy * 0.75) - 0.5) * 0.035;
        float NdotV = clamp(abs(dot(N, V)) + grain, 0.0, 1.0);
        float fresnel = 1.0 - NdotV;

        float softMist = smoothstep(0.04, 0.88, fresnel);
        float blurredRim = pow(softMist, 1.45);
        float deepGlow = pow(fresnel, 0.9) * 0.35;

        vec3 color = mix(uInnerGlow, uCoreGlow, deepGlow);
        color = mix(color, uHazeColor, pow(fresnel, 2.5) * 0.25);
        color = mix(color, uRimColor, blurredRim);

        float alpha = clamp(0.60 + blurredRim * 0.40, 0.0, 1.0);
        gl_FragColor = vec4(color, alpha);
      }
    `,
  });
}

// ---------------------------------------------------------------------------
// Head Rig Component
// ---------------------------------------------------------------------------
export function HeadRig({ sampleRef }: { sampleRef: SampleRef }) {
  const headRef = useRef<THREE.Mesh>(null);
  const neckRef = useRef<THREE.InstancedMesh>(null);
  const neckColor = useMemo(() => new THREE.Color(), []);

  const tmp = useMemo(
    () => ({
      top: new THREE.Vector3(),
      bottom: new THREE.Vector3(),
      sideA: new THREE.Vector3(),
      sideB: new THREE.Vector3(),
      right: new THREE.Vector3(),
      up: new THREE.Vector3(),
      front: new THREE.Vector3(),
      center: new THREE.Vector3(),
      target: new THREE.Vector3(),
      basis: new THREE.Matrix4(),
      quat: new THREE.Quaternion(),
      scale: new THREE.Vector3(),
      wasFace: false,
      shoulderPt: new THREE.Vector3(),
      headBasePt: new THREE.Vector3(),
      tangent0: new THREE.Vector3(),
      tangent1: new THREE.Vector3(),
      pA: new THREE.Vector3(),
      pB: new THREE.Vector3(),
      arrA: new Float32Array(3),
      arrB: new Float32Array(3),
    }),
    [],
  );

  const headGeo = useMemo(() => createCleanCuteHeadGeometry(), []);
  const earGeo = useMemo(() => createExteriorEarGeometry(), []);
  const headMat = useMemo(() => createHeadMaterial(), []);

  const neckMat = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        color: "#1c3863",
        emissive: "#091c36",
        emissiveIntensity: 0.2,
        metalness: 0.8,
        roughness: 0.25,
      }),
    [],
  );

  useEffect(() => () => {
    headGeo.dispose(); earGeo.dispose(); headMat.dispose(); neckMat.dispose();
  }, [headGeo, earGeo, headMat, neckMat]);

  useLayoutEffect(() => hideAll(neckRef.current), []);

  useFrame(() => {
    const head = headRef.current;
    const neck = neckRef.current;
    if (!head || !neck) return;
    const st = sampleRef.current;

    head.visible = st.headValid;
    if (!st.headValid) {
      HEAD_FACING.valid = false;
      hideAll(neck);
      return;
    }

    const F = st.face;
    const P = st.pose;
    const fv = st.faceValid;
    const faceFit = st.facePresent && !!fv[0] && !!fv[1] && !!fv[2] && !!fv[3];

    if (faceFit) {
      const { top, bottom, sideA, sideB, right, up, front, center, target, basis, quat, scale } = tmp;
      top.set(F[0], F[1], F[2]);
      bottom.set(F[3], F[4], F[5]);
      sideA.set(F[6], F[7], F[8]);
      sideB.set(F[9], F[10], F[11]);

      up.subVectors(top, bottom);
      right.subVectors(sideB, sideA);
      if (up.y < 0) up.negate();
      if (right.x < 0) right.negate();
      const height = up.length();
      const width = right.length();
      up.normalize();
      right.addScaledVector(up, -right.dot(up)).normalize();
      front.crossVectors(right, up).normalize();

      // Pitch adjustment: rotates front vector slightly down and up vector forward
      const pitchedUp = up.clone().multiplyScalar(cosPitch).addScaledVector(front, sinPitch).normalize();
      const pitchedFront = front.clone().multiplyScalar(cosPitch).addScaledVector(up, -sinPitch).normalize();
      up.copy(pitchedUp);
      front.copy(pitchedFront);

      basis.makeBasis(right, up, front);
      quat.setFromRotationMatrix(basis);

      center.copy(top).add(bottom).add(sideA).add(sideB).multiplyScalar(0.25);

      const radiusX = (width / 2) * HEAD_FIT_X;
      const radiusY = (height / 2) * HEAD_FIT_Y;
      const radiusZ = ((radiusX + radiusY) / 2) * HEAD_DEPTH;

      scale.set(radiusX, radiusY, radiusZ);
      target.copy(center).addScaledVector(front, -radiusZ * HEAD_BACK);

      if (!tmp.wasFace) {
        head.position.copy(target);
        head.quaternion.copy(quat);
        head.scale.copy(scale);
      } else {
        head.position.lerp(target, HEAD_FOLLOW);
        head.quaternion.slerp(quat, HEAD_FOLLOW);
        head.scale.lerp(scale, HEAD_SCALE_FOLLOW);
      }
      tmp.wasFace = true;
      HEAD_FACING.center.copy(center);
      HEAD_FACING.front.set(0, 0, 1).applyQuaternion(head.quaternion);
      HEAD_FACING.right.set(1, 0, 0).applyQuaternion(head.quaternion);
      HEAD_FACING.valid = true;
    }

    // -----------------------------------------------------------------------
    // Flexible Throat/Neck: Attached right to underside of chin (2/3 height)
    // -----------------------------------------------------------------------
    if (P[0 * 4 + 3] >= THRESH && P[1 * 4 + 3] >= THRESH) {
      const { shoulderPt, headBasePt, tangent0, tangent1, pA, pB, arrA, arrB } = tmp;

      shoulderPt.set((P[0] + P[4]) / 2, (P[1] + P[5]) / 2, (P[2] + P[6]) / 2);

      headBasePt.set(0, -head.scale.y * 0.95, -head.scale.z * 0.08)
        .applyQuaternion(head.quaternion)
        .add(head.position);

      const curveLength = shoulderPt.distanceTo(headBasePt);
      tangent0.set(0, 1, 0).multiplyScalar(curveLength * 0.65);
      tangent1.set(0, 1, 0).applyQuaternion(head.quaternion).multiplyScalar(curveLength * 0.65);

      const evalHermite = (t: number, out: THREE.Vector3) => {
        const t2 = t * t;
        const t3 = t2 * t;
        const h00 = 2 * t3 - 3 * t2 + 1;
        const h10 = t3 - 2 * t2 + t;
        const h01 = -2 * t3 + 3 * t2;
        const h11 = t3 - t2;
        out.set(0, 0, 0)
          .addScaledVector(shoulderPt, h00)
          .addScaledVector(tangent0, h10)
          .addScaledVector(headBasePt, h01)
          .addScaledVector(tangent1, h11);
      };

      for (let i = 0; i < NECK_SEGMENTS; i++) {
        const s = (i + 0.05) / NECK_SEGMENTS;
        const e = (i + 0.95) / NECK_SEGMENTS;

        evalHermite(s, pA);
        evalHermite(e, pB);

        arrA[0] = pA.x; arrA[1] = pA.y; arrA[2] = pA.z;
        arrB[0] = pB.x; arrB[1] = pB.y; arrB[2] = pB.z;

        const neckThickness = THREE.MathUtils.lerp(0.08, 0.07, i / NECK_SEGMENTS);
        placeBone(neck, i, arrA, 0, arrB, 0, neckThickness);
        neck.setColorAt(i, neckColor.set("#1c3863"));
      }
    } else {
      hideAll(neck);
    }
    neck.instanceMatrix.needsUpdate = true;
    if (neck.instanceColor) neck.instanceColor.needsUpdate = true;
  });

  return (
    <group>
      <mesh ref={headRef} geometry={headGeo} material={headMat} frustumCulled={false}>
        <mesh geometry={earGeo} material={headMat} position={[0.99, 0, -0.04]} />
        <mesh
          geometry={earGeo}
          material={headMat}
          position={[-0.99, 0, -0.04]}
          rotation={[0, 0, Math.PI]}
        />
      </mesh>
      <instancedMesh
        ref={neckRef}
        args={[getBoneGeometry(), neckMat, NECK_SEGMENTS]}
        frustumCulled={false}
      />
    </group>
  );
}

// ---------------------------------------------------------------------------
// Face Rig: Straight-Facing Eye Gaze & Natural Expression
// ---------------------------------------------------------------------------
export function FaceRig({ sampleRef }: { sampleRef: SampleRef }) {
  const linesRef = useRef<THREE.LineSegments>(null);
  const toCamVec = useMemo(() => new THREE.Vector3(), []);
  const ptA = useMemo(() => new THREE.Vector3(), []);
  const ptB = useMemo(() => new THREE.Vector3(), []);

  const lineGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute(
      "position",
      new THREE.BufferAttribute(new Float32Array(FACE_SEGMENTS * 6), 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );
    return geo;
  }, []);

  const lineMat = useMemo(
    () =>
      new THREE.LineBasicMaterial({
        color: "#6effe0",
        transparent: true,
        opacity: 0.98,
        depthTest: false,
        depthWrite: false,
      }),
    [],
  );

  useEffect(() => () => { lineGeo.dispose(); lineMat.dispose(); }, [lineGeo, lineMat]);

  useFrame((state) => {
    const lines = linesRef.current;
    if (!lines) return;
    const st = sampleRef.current;

    if (HEAD_FACING.valid) {
      toCamVec.subVectors(state.camera.position, HEAD_FACING.center).normalize();
      const facing = HEAD_FACING.front.dot(toCamVec);
      if (facing <= 0.0) {
        lines.visible = false;
        return;
      }
      lines.visible = true;
      lineMat.opacity = THREE.MathUtils.clamp(facing * 2.2, 0.0, 0.98);
    } else {
      lines.visible = st.facePresent;
    }

    if (!st.facePresent) return;

    const time = state.clock.getElapsedTime();
    const positions = lineGeo.getAttribute("position") as THREE.BufferAttribute;
    const face = st.face;
    let segOffset = 0;

    // Rotates face point down slightly to match head orientation
    const rotatePoint = (x: number, y: number, z: number, out: THREE.Vector3) => {
      if (!HEAD_FACING.valid) {
        out.set(x, y, z);
        return;
      }
      const cx = HEAD_FACING.center.x;
      const cy = HEAD_FACING.center.y;
      const cz = HEAD_FACING.center.z;
      const dx = x - cx;
      const dy = y - cy;
      const dz = z - cz;

      // Downward pitch rotation
      const rY = dy * cosPitch - dz * sinPitch;
      const rZ = dy * sinPitch + dz * cosPitch;
      out.set(cx + dx, cy + rY, cz + rZ);
    };

    const addSegment = (x0: number, y0: number, z0: number, x1: number, y1: number, z1: number) => {
      if (segOffset >= FACE_SEGMENTS) return;
      rotatePoint(x0, y0, z0, ptA);
      rotatePoint(x1, y1, z1, ptB);
      positions.setXYZ(segOffset * 2, ptA.x, ptA.y, ptA.z);
      positions.setXYZ(segOffset * 2 + 1, ptB.x, ptB.y, ptB.z);
      segOffset++;
    };

    // 1. DATA-DRIVEN EYEBROWS
    const brows = [
      { pts: [4, 5, 6], valid: [4, 5, 6].every((i) => st.faceValid[i]) },
      { pts: [7, 8, 9], valid: [7, 8, 9].every((i) => st.faceValid[i]) },
    ];
    for (const b of brows) {
      if (b.valid) {
        for (let s = 0; s < BROW_STEPS; s++) {
          const t0 = s / BROW_STEPS;
          const t1 = (s + 1) / BROW_STEPS;
          const p0x = face[b.pts[0] * 3], p0y = face[b.pts[0] * 3 + 1], p0z = face[b.pts[0] * 3 + 2];
          const p1x = face[b.pts[1] * 3], p1y = face[b.pts[1] * 3 + 1], p1z = face[b.pts[1] * 3 + 2];
          const p2x = face[b.pts[2] * 3], p2y = face[b.pts[2] * 3 + 1], p2z = face[b.pts[2] * 3 + 2];

          const x0 = (1 - t0) * (1 - t0) * p0x + 2 * (1 - t0) * t0 * p1x + t0 * t0 * p2x;
          const y0 = (1 - t0) * (1 - t0) * p0y + 2 * (1 - t0) * t0 * p1y + t0 * t0 * p2y;
          const z0 = (1 - t0) * (1 - t0) * p0z + 2 * (1 - t0) * t0 * p1z + t0 * t0 * p2z;

          const x1 = (1 - t1) * (1 - t1) * p0x + 2 * (1 - t1) * t1 * p1x + t1 * t1 * p2x;
          const y1 = (1 - t1) * (1 - t1) * p0y + 2 * (1 - t1) * t1 * p1y + t1 * t1 * p2y;
          const z1 = (1 - t1) * (1 - t1) * p0z + 2 * (1 - t1) * t1 * p1z + t1 * t1 * p2z;

          addSegment(x0, y0, z0 + 0.006, x1, y1, z1 + 0.006);
        }
      }
    }

    // 2. BIG ADORABLE EYES (Straight-Forward Gaze)
    const eyesValid = [10, 11, 12, 13].every((i) => st.faceValid[i]);
    if (eyesValid) {
      const lX = (face[10 * 3] + face[11 * 3]) / 2;
      const lY = (face[10 * 3 + 1] + face[11 * 3 + 1]) / 2;
      const lZ = (face[10 * 3 + 2] + face[11 * 3 + 2]) / 2 + 0.008;

      const rX = (face[12 * 3] + face[13 * 3]) / 2;
      const rY = (face[12 * 3 + 1] + face[13 * 3 + 1]) / 2;
      const rZ = (face[12 * 3 + 2] + face[13 * 3 + 2]) / 2 + 0.008;

      const eyeDist = Math.hypot(rX - lX, rY - lY);
      const eyeRadius = THREE.MathUtils.clamp(eyeDist * 0.44, 0.032, 0.07);

      const lAperture = Math.hypot(face[10 * 3] - face[11 * 3], face[10 * 3 + 1] - face[11 * 3 + 1]);
      const rAperture = Math.hypot(face[12 * 3] - face[13 * 3], face[12 * 3 + 1] - face[13 * 3 + 1]);

      const normalOpen = eyeDist * 0.11;
      let lOpen = THREE.MathUtils.clamp(lAperture / normalOpen, 0.03, 1.0);
      let rOpen = THREE.MathUtils.clamp(rAperture / normalOpen, 0.03, 1.0);

      const blinkCycle = Math.sin(time * 1.8);
      if (blinkCycle > 0.96) {
        const blinkAmount = (1 - (blinkCycle - 0.96) / 0.04);
        lOpen *= blinkAmount;
        rOpen *= blinkAmount;
      }

      const eyeData = [
        { cx: lX, cy: lY, cz: lZ, open: lOpen, isLeft: true },
        { cx: rX, cy: rY, cz: rZ, open: rOpen, isLeft: false },
      ];

      for (const e of eyeData) {
        const h = eyeRadius * 0.9 * e.open;

        for (let s = 0; s < EYE_STEPS; s++) {
          const a0 = (s / EYE_STEPS) * Math.PI * 2;
          const a1 = ((s + 1) / EYE_STEPS) * Math.PI * 2;
          const x0 = e.cx + Math.cos(a0) * eyeRadius;
          const y0 = e.cy + Math.sin(a0) * h;
          const x1 = e.cx + Math.cos(a1) * eyeRadius;
          const y1 = e.cy + Math.sin(a1) * h;
          addSegment(x0, y0, e.cz, x1, y1, e.cz);
        }

        if (e.open > 0.25) {
          const pupilRad = eyeRadius * 0.54 * e.open;
          for (let s = 0; s < PUPIL_STEPS; s++) {
            const a0 = (s / PUPIL_STEPS) * Math.PI * 2;
            const a1 = ((s + 1) / PUPIL_STEPS) * Math.PI * 2;
            addSegment(
              e.cx + Math.cos(a0) * pupilRad,
              e.cy + Math.sin(a0) * pupilRad,
              e.cz + 0.001,
              e.cx + Math.cos(a1) * pupilRad,
              e.cy + Math.sin(a1) * pupilRad,
              e.cz + 0.001,
            );
          }

          // Center-leveled sparkle so gaze looks straight ahead
          const spSize = eyeRadius * 0.28;
          const spOx = e.cx + (e.isLeft ? -spSize * 0.5 : spSize * 0.5);
          const spOy = e.cy + spSize * 0.25;
          for (let s = 0; s < SPARKLE_STEPS; s++) {
            const a0 = (s / SPARKLE_STEPS) * Math.PI * 2 + Math.PI / 4;
            const a1 = ((s + 1) / SPARKLE_STEPS) * Math.PI * 2 + Math.PI / 4;
            const r0 = s % 2 === 0 ? spSize : spSize * 0.35;
            const r1 = (s + 1) % 2 === 0 ? spSize : spSize * 0.35;
            addSegment(
              spOx + Math.cos(a0) * r0,
              spOy + Math.sin(a0) * r0,
              e.cz + 0.002,
              spOx + Math.cos(a1) * r1,
              spOy + Math.sin(a1) * r1,
              e.cz + 0.002,
            );
          }
        }
      }

      // 3. MINIMAL BUTTON NOSE
      if (st.faceValid[14]) {
        const nx = face[14 * 3], ny = face[14 * 3 + 1], nz = face[14 * 3 + 2] + 0.008;
        const nLen = eyeDist * 0.06;
        for (let s = 0; s < NOSE_SEGMENTS; s++) {
          const t0 = 1 - s / NOSE_SEGMENTS;
          const t1 = 1 - (s + 1) / NOSE_SEGMENTS;
          addSegment(nx, ny + nLen * t0, nz, nx, ny + nLen * t1, nz);
        }
      }
    }

    // 4. CLEAN DATA-DRIVEN LIPS
    const mouthValid = [15, 16, 17, 18].every((i) => st.faceValid[i]);
    if (mouthValid) {
      const cL = { x: face[15 * 3], y: face[15 * 3 + 1], z: face[15 * 3 + 2] + 0.008 };
      const cR = { x: face[16 * 3], y: face[16 * 3 + 1], z: face[16 * 3 + 2] + 0.008 };
      const upLip = { x: face[17 * 3], y: face[17 * 3 + 1], z: face[17 * 3 + 2] + 0.008 };
      const loLip = { x: face[18 * 3], y: face[18 * 3 + 1], z: face[18 * 3 + 2] + 0.008 };

      for (let s = 0; s < LIP_STEPS; s++) {
        const t0 = s / LIP_STEPS;
        const t1 = (s + 1) / LIP_STEPS;

        const evalQuad = (p0: typeof cL, p1: typeof upLip, p2: typeof cR, t: number) => {
          const inv = 1 - t;
          return {
            x: inv * inv * p0.x + 2 * inv * t * p1.x + t * t * p2.x,
            y: inv * inv * p0.y + 2 * inv * t * p1.y + t * t * p2.y,
            z: inv * inv * p0.z + 2 * inv * t * p1.z + t * t * p2.z,
          };
        };

        const u0 = evalQuad(cL, upLip, cR, t0);
        const u1 = evalQuad(cL, upLip, cR, t1);
        addSegment(u0.x, u0.y, u0.z, u1.x, u1.y, u1.z);

        const l0 = evalQuad(cL, loLip, cR, t0);
        const l1 = evalQuad(cL, loLip, cR, t1);
        addSegment(l0.x, l0.y, l0.z, l1.x, l1.y, l1.z);
      }

      const mouthWidth = Math.hypot(cR.x - cL.x, cR.y - cL.y);
      const tick = mouthWidth * 0.06;
      addSegment(cL.x, cL.y, cL.z, cL.x - tick * 0.7, cL.y + tick * 0.7, cL.z);
      addSegment(cR.x, cR.y, cR.z, cR.x + tick * 0.7, cR.y + tick * 0.7, cR.z);
    }

    for (let i = segOffset; i < FACE_SEGMENTS; i++) {
      positions.setXYZ(i * 2, 0, 0, 0);
      positions.setXYZ(i * 2 + 1, 0, 0, 0);
    }

    positions.needsUpdate = true;
  });

  return (
    <lineSegments
      ref={linesRef}
      geometry={lineGeo}
      material={lineMat}
      frustumCulled={false}
      renderOrder={10}
    />
  );
}
```

---

# FILE: `frontend/src/components/simulation/HandRig.tsx`

```tsx
"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { SampleRef } from "./HeadFaceRig";
import { THRESH } from "./simulationConstants";

// ============================================================
// DESIGN PALETTE & MATERIALS THEME
// ============================================================

const CERAMIC_WHITE = "#e8edf5";
const CERAMIC_SLEEVE = "#cbd5e1";
const TITANIUM_DARK = "#2a3447";
const TITANIUM_CORE = "#50637f";
const ACCENT_GOLD = "#d4a359";
const RING_CHROME = "#94a3b8";

// ============================================================
// ARM STRUCTURE & CONNECTIONS
// 0: left shoulder, 1: right shoulder
// 2: left elbow,    3: right elbow
// 4: left wrist,    5: right wrist
// ============================================================

const ARM_SEGMENTS: {
  conn: [number, number];
  radiusTop: number;
  radiusBottom: number;
}[] = [
  // Clavicle chest beam
  { conn: [0, 1], radiusTop: 0.088, radiusBottom: 0.088 },
  // Left Upper Arm (Shoulder -> Elbow)
  { conn: [0, 2], radiusTop: 0.098, radiusBottom: 0.078 },
  // Left Forearm (Elbow -> Wrist)
  { conn: [2, 4], radiusTop: 0.074, radiusBottom: 0.052 },
  // Right Upper Arm (Shoulder -> Elbow)
  { conn: [1, 3], radiusTop: 0.098, radiusBottom: 0.078 },
  // Right Forearm (Elbow -> Wrist)
  { conn: [3, 5], radiusTop: 0.074, radiusBottom: 0.052 },
];

const ARM_JOINTS = [
  { index: 0, radius: 0.125 }, // Left Shoulder
  { index: 1, radius: 0.125 }, // Right Shoulder
  { index: 2, radius: 0.084 }, // Left Elbow
  { index: 3, radius: 0.084 }, // Right Elbow
  { index: 4, radius: 0.056 }, // Left Wrist
  { index: 5, radius: 0.056 }, // Right Wrist
];

// Sleeve collars for elbow and wrist
const ARM_SOCKETS = [
  { boneIdx: 1, t: 0.94, radius: 0.086, height: 0.038 }, // L elbow top
  { boneIdx: 2, t: 0.06, radius: 0.082, height: 0.038 }, // L elbow bottom
  { boneIdx: 2, t: 0.94, radius: 0.058, height: 0.030 }, // L wrist
  { boneIdx: 3, t: 0.94, radius: 0.086, height: 0.038 }, // R elbow top
  { boneIdx: 4, t: 0.06, radius: 0.082, height: 0.038 }, // R elbow bottom
  { boneIdx: 4, t: 0.94, radius: 0.058, height: 0.030 }, // R wrist
];

// Elbow chrome accent rings
const ELBOW_JOINTS = [2, 3];

// ============================================================
// HAND CONNECTIONS & TOPOLOGY
// ============================================================

const PALM_METACARPALS: [number, number][] = [
  [0, 1],
  [0, 5],
  [0, 9],
  [0, 13],
  [0, 17],
];

const FINGER_SEGMENTS: [number, number][] = [
  // Thumb
  [1, 2], [2, 3], [3, 4],
  // Index
  [5, 6], [6, 7], [7, 8],
  // Middle
  [9, 10], [10, 11], [11, 12],
  // Ring
  [13, 14], [14, 15], [15, 16],
  // Pinky
  [17, 18], [18, 19], [19, 20],
];

const ALL_HAND_SEGMENTS = [...PALM_METACARPALS, ...FINGER_SEGMENTS];
const FINGER_TIPS = [4, 8, 12, 16, 20];
const PALM_PERIMETER = [0, 1, 5, 9, 13, 17];

function buildPalmIndexBuffer(): number[] {
  const indices: number[] = [];
  indices.push(0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 5);
  indices.push(6, 8, 7, 6, 9, 8, 6, 10, 9, 6, 11, 10);
  for (let i = 0; i < 6; i++) {
    const next = (i + 1) % 6;
    const fA = i;
    const fB = next;
    const bA = i + 6;
    const bB = next + 6;
    indices.push(fA, bA, fB);
    indices.push(fB, bA, bB);
  }
  return indices;
}

const PALM_INDICES = buildPalmIndexBuffer();

const HAND_JOINT_RADII = [
  0.038, // 0: Wrist
  0.024, 0.021, 0.019, 0.017, // Thumb
  0.025, 0.021, 0.018, 0.016, // Index
  0.025, 0.021, 0.018, 0.016, // Middle
  0.024, 0.020, 0.017, 0.015, // Ring
  0.022, 0.018, 0.016, 0.014, // Pinky
];

// ============================================================
// GEOMETRIES
// ============================================================

const armCylinderGeo = new THREE.CylinderGeometry(1, 1, 1, 24, 1, false);
const jointSphereGeo = new THREE.SphereGeometry(1, 24, 20);
const jointRingGeo = new THREE.TorusGeometry(1, 0.2, 16, 28);
const socketCuffGeo = new THREE.CylinderGeometry(1.05, 0.98, 1, 24, 1);

// Upper dome cap covering the top of the shoulder (thetaLength = Pi/2 = upper hemisphere dome)
const shoulderTopArmorGeo = new THREE.SphereGeometry(
  1,
  32,
  16,
  0,
  Math.PI * 2,
  0,
  Math.PI * 0.52,
);

const fingerBoneGeo = new THREE.CylinderGeometry(0.72, 0.96, 1, 16, 1);
const knuckleSphereGeo = new THREE.SphereGeometry(1, 16, 14);
const knuckleRingGeo = new THREE.TorusGeometry(1, 0.2, 12, 20);
const fingertipDomeGeo = new THREE.SphereGeometry(1, 16, 14);

// ============================================================
// MATH HELPERS
// ============================================================

const Y_AXIS = new THREE.Vector3(0, 1, 0);

function readPoint(target: THREE.Vector3, data: ArrayLike<number>, offset: number) {
  target.set(data[offset], data[offset + 1], data[offset + 2]);
}

function updateSegment(
  mesh: THREE.InstancedMesh,
  index: number,
  a: THREE.Vector3,
  b: THREE.Vector3,
  radiusTop: number,
  radiusBottom: number,
  dummy: THREE.Object3D,
  dir: THREE.Vector3,
) {
  dir.subVectors(b, a);
  const length = dir.length();

  if (length < 0.0001) {
    dummy.scale.setScalar(0);
    dummy.updateMatrix();
    mesh.setMatrixAt(index, dummy.matrix);
    return;
  }

  dummy.position.copy(a).add(b).multiplyScalar(0.5);
  dummy.quaternion.setFromUnitVectors(Y_AXIS, dir.normalize());

  const avgRadius = (radiusTop + radiusBottom) * 0.5;
  dummy.scale.set(avgRadius, length, avgRadius);
  dummy.updateMatrix();

  mesh.setMatrixAt(index, dummy.matrix);
}

function updateJoint(
  mesh: THREE.InstancedMesh,
  index: number,
  position: THREE.Vector3,
  radius: number,
  dummy: THREE.Object3D,
  quaternion?: THREE.Quaternion,
) {
  dummy.position.copy(position);
  if (quaternion) {
    dummy.quaternion.copy(quaternion);
  } else {
    dummy.quaternion.identity();
  }
  dummy.scale.setScalar(radius);
  dummy.updateMatrix();

  mesh.setMatrixAt(index, dummy.matrix);
}

// ============================================================
// ENHANCED SHOULDER & ARM RIG
// ============================================================

export function ArmRig({ sampleRef }: { sampleRef: SampleRef }) {
  const bonesRef = useRef<THREE.InstancedMesh>(null);
  const jointsRef = useRef<THREE.InstancedMesh>(null);
  const ringsRef = useRef<THREE.InstancedMesh>(null);
  const socketsRef = useRef<THREE.InstancedMesh>(null);
  const shoulderArmorRef = useRef<THREE.InstancedMesh>(null);

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const start = useMemo(() => new THREE.Vector3(), []);
  const end = useMemo(() => new THREE.Vector3(), []);
  const direction = useMemo(() => new THREE.Vector3(), []);
  const tempQuat = useMemo(() => new THREE.Quaternion(), []);

  const materials = useMemo(
    () => ({
      armShell: new THREE.MeshStandardMaterial({
        color: CERAMIC_WHITE,
        metalness: 0.24,
        roughness: 0.22,
      }),
      joints: new THREE.MeshStandardMaterial({
        color: TITANIUM_CORE,
        metalness: 0.88,
        roughness: 0.18,
      }),
      rings: new THREE.MeshStandardMaterial({
        color: RING_CHROME,
        metalness: 0.95,
        roughness: 0.12,
      }),
      sockets: new THREE.MeshStandardMaterial({
        color: TITANIUM_DARK,
        metalness: 0.82,
        roughness: 0.26,
      }),
      shoulderArmor: new THREE.MeshStandardMaterial({
        color: CERAMIC_WHITE,
        metalness: 0.28,
        roughness: 0.18,
        side: THREE.DoubleSide,
      }),
    }),
    [],
  );

  useEffect(
    () => () => {
      materials.armShell.dispose();
      materials.joints.dispose();
      materials.rings.dispose();
      materials.sockets.dispose();
      materials.shoulderArmor.dispose();
    },
    [materials],
  );

  useFrame(() => {
    const bones = bonesRef.current;
    const joints = jointsRef.current;
    const rings = ringsRef.current;
    const sockets = socketsRef.current;
    const shoulderArmor = shoulderArmorRef.current;
    if (!bones || !joints || !rings || !sockets || !shoulderArmor) return;

    const pose = sampleRef.current.pose;

    // 1. Arm Limbs & Clavicle
    for (let i = 0; i < ARM_SEGMENTS.length; i++) {
      const { conn, radiusTop, radiusBottom } = ARM_SEGMENTS[i];
      const [a, b] = conn;

      const conf = Math.min(pose[a * 4 + 3], pose[b * 4 + 3]);
      if (conf < THRESH) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        bones.setMatrixAt(i, dummy.matrix);
        continue;
      }

      readPoint(start, pose, a * 4);
      readPoint(end, pose, b * 4);

      updateSegment(
        bones,
        i,
        start,
        end,
        radiusTop,
        radiusBottom,
        dummy,
        direction,
      );
    }
    bones.instanceMatrix.needsUpdate = true;

    // 2. Anatomical Spherical Joints
    for (let i = 0; i < ARM_JOINTS.length; i++) {
      const { index, radius } = ARM_JOINTS[i];
      const conf = pose[index * 4 + 3];

      if (conf < THRESH) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        joints.setMatrixAt(i, dummy.matrix);
        continue;
      }

      readPoint(start, pose, index * 4);
      updateJoint(joints, i, start, radius, dummy);
    }
    joints.instanceMatrix.needsUpdate = true;

    // 3. Elbow Chrome Rings
    for (let e = 0; e < ELBOW_JOINTS.length; e++) {
      const jointIndex = ELBOW_JOINTS[e];
      const conf = pose[jointIndex * 4 + 3];

      if (conf < THRESH) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        rings.setMatrixAt(e, dummy.matrix);
        continue;
      }

      readPoint(start, pose, jointIndex * 4);
      const wristIndex = jointIndex === 2 ? 4 : 5;
      readPoint(end, pose, wristIndex * 4);

      direction.subVectors(end, start).normalize();
      tempQuat.setFromUnitVectors(Y_AXIS, direction);

      updateJoint(rings, e, start, 0.084 * 1.05, dummy, tempQuat);
    }
    rings.instanceMatrix.needsUpdate = true;

    // 4. Socket Sleeves (Elbow & Wrist)
    for (let s = 0; s < ARM_SOCKETS.length; s++) {
      const { boneIdx, t, radius, height } = ARM_SOCKETS[s];
      const [a, b] = ARM_SEGMENTS[boneIdx].conn;

      const conf = Math.min(pose[a * 4 + 3], pose[b * 4 + 3]);
      if (conf < THRESH) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        sockets.setMatrixAt(s, dummy.matrix);
        continue;
      }

      readPoint(start, pose, a * 4);
      readPoint(end, pose, b * 4);

      direction.subVectors(end, start);
      const pos = new THREE.Vector3().copy(start).addScaledVector(direction, t);
      tempQuat.setFromUnitVectors(Y_AXIS, direction.normalize());

      dummy.position.copy(pos);
      dummy.quaternion.copy(tempQuat);
      dummy.scale.set(radius, height, radius);
      dummy.updateMatrix();

      sockets.setMatrixAt(s, dummy.matrix);
    }
    sockets.instanceMatrix.needsUpdate = true;

    // 5. Shoulder Armor Cap - Positioned from the top over the shoulder joint
    for (let s = 0; s < 2; s++) {
      const shoulderIdx = s; // 0: Left, 1: Right
      const elbowIdx = s === 0 ? 2 : 3;

      const conf = Math.min(
        pose[shoulderIdx * 4 + 3],
        pose[elbowIdx * 4 + 3],
      );

      if (conf < THRESH) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        shoulderArmor.setMatrixAt(s, dummy.matrix);
        continue;
      }

      readPoint(start, pose, shoulderIdx * 4);
      readPoint(end, pose, elbowIdx * 4);

      // Vector pointing towards the arm so the cap slightly leans outward
      direction.subVectors(end, start).normalize();

      // Cap sits right on top of the shoulder joint and tilts slightly outward
      const capUp = new THREE.Vector3(0, 1, 0)
        .addScaledVector(direction, 0.35)
        .normalize();

      tempQuat.setFromUnitVectors(Y_AXIS, capUp);

      // Lift slightly upward so it rests cleanly on top of the shoulder sphere
      const capPos = new THREE.Vector3()
        .copy(start)
        .addScaledVector(new THREE.Vector3(0, 1, 0), 0.022);

      dummy.position.copy(capPos);
      dummy.quaternion.copy(tempQuat);
      dummy.scale.set(0.155, 0.165, 0.155);
      dummy.updateMatrix();

      shoulderArmor.setMatrixAt(s, dummy.matrix);
    }
    shoulderArmor.instanceMatrix.needsUpdate = true;
  });

  return (
    <group>
      {/* Limb Shells & Clavicle */}
      <instancedMesh
        ref={bonesRef}
        args={[armCylinderGeo, materials.armShell, ARM_SEGMENTS.length]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />

      {/* Internal Ball Bearings */}
      <instancedMesh
        ref={jointsRef}
        args={[jointSphereGeo, materials.joints, ARM_JOINTS.length]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />

      {/* Elbow Pivot Rings */}
      <instancedMesh
        ref={ringsRef}
        args={[jointRingGeo, materials.rings, ELBOW_JOINTS.length]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />

      {/* Mechanical Socket Collars */}
      <instancedMesh
        ref={socketsRef}
        args={[socketCuffGeo, materials.sockets, ARM_SOCKETS.length]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />

      {/* Top Shoulder Armor Dome Caps */}
      <instancedMesh
        ref={shoulderArmorRef}
        args={[shoulderTopArmorGeo, materials.shoulderArmor, 2]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />
    </group>
  );
}

// ============================================================
// ENHANCED RESIZABLE HAND RIG
// ============================================================

export function HandRig({
  slot,
  color,
  sampleRef,
  scale = 1.0,
}: {
  slot: 0 | 1;
  color: string;
  sampleRef: SampleRef;
  scale?: number;
}) {
  const groupRef = useRef<THREE.Group>(null);
  const bonesRef = useRef<THREE.InstancedMesh>(null);
  const jointsRef = useRef<THREE.InstancedMesh>(null);
  const knucklesRef = useRef<THREE.InstancedMesh>(null);
  const tipsRef = useRef<THREE.InstancedMesh>(null);
  const palmRef = useRef<THREE.Mesh>(null);

  const smoothPoints = useRef(new Float32Array(21 * 3));
  const scaledPoints = useRef(new Float32Array(21 * 3));
  const initialized = useRef(new Uint8Array(21));

  const dummy = useMemo(() => new THREE.Object3D(), []);
  const start = useMemo(() => new THREE.Vector3(), []);
  const end = useMemo(() => new THREE.Vector3(), []);
  const direction = useMemo(() => new THREE.Vector3(), []);
  const tempQuat = useMemo(() => new THREE.Quaternion(), []);

  const vWrist = useMemo(() => new THREE.Vector3(), []);
  const vIndex = useMemo(() => new THREE.Vector3(), []);
  const vPinky = useMemo(() => new THREE.Vector3(), []);
  const vPalmNormal = useMemo(() => new THREE.Vector3(), []);
  const vA = useMemo(() => new THREE.Vector3(), []);
  const vB = useMemo(() => new THREE.Vector3(), []);

  const materials = useMemo(
    () => ({
      fingers: new THREE.MeshStandardMaterial({
        color: color || CERAMIC_WHITE,
        metalness: 0.2,
        roughness: 0.3,
      }),
      joints: new THREE.MeshStandardMaterial({
        color: TITANIUM_DARK,
        metalness: 0.88,
        roughness: 0.2,
      }),
      knuckleRings: new THREE.MeshStandardMaterial({
        color: RING_CHROME,
        metalness: 0.94,
        roughness: 0.14,
      }),
      tips: new THREE.MeshStandardMaterial({
        color: color || ACCENT_GOLD,
        metalness: 0.45,
        roughness: 0.32,
        emissive: new THREE.Color(color || ACCENT_GOLD).multiplyScalar(0.2),
      }),
      palm: new THREE.MeshStandardMaterial({
        color: color || CERAMIC_SLEEVE,
        roughness: 0.36,
        metalness: 0.22,
        side: THREE.DoubleSide,
      }),
    }),
    [color],
  );

  const palmGeo = useMemo(() => {
    const geo = new THREE.BufferGeometry();
    const positions = new Float32Array(12 * 3);
    geo.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3).setUsage(THREE.DynamicDrawUsage),
    );
    geo.setIndex(PALM_INDICES);
    return geo;
  }, []);

  useEffect(
    () => () => {
      materials.fingers.dispose();
      materials.joints.dispose();
      materials.knuckleRings.dispose();
      materials.tips.dispose();
      materials.palm.dispose();
      palmGeo.dispose();
    },
    [materials, palmGeo],
  );

  useEffect(() => {
    initialized.current.fill(0);
  }, []);

  useFrame((_, delta) => {
    const group = groupRef.current;
    const bones = bonesRef.current;
    const joints = jointsRef.current;
    const knuckles = knucklesRef.current;
    const tips = tipsRef.current;
    const palm = palmRef.current;

    if (!group || !bones || !joints || !knuckles || !tips || !palm) return;

    const state = sampleRef.current;
    const alpha = state.handAlpha[slot];

    group.visible = alpha > 0.01;
    if (!group.visible) {
      initialized.current.fill(0);
      return;
    }

    const points = state.hands[slot];
    const valid = state.handValid[slot];

    group.position.set(0, 0, 0);

    const smoothing = 1 - Math.exp(-14 * Math.min(delta, 0.05));

    for (let j = 0; j < 21; j++) {
      const o = j * 3;
      if (!valid[j]) {
        initialized.current[j] = 0;
        continue;
      }

      if (!initialized.current[j]) {
        smoothPoints.current[o] = points[o];
        smoothPoints.current[o + 1] = points[o + 1];
        smoothPoints.current[o + 2] = points[o + 2];
        initialized.current[j] = 1;
        continue;
      }

      smoothPoints.current[o] = THREE.MathUtils.lerp(
        smoothPoints.current[o],
        points[o],
        smoothing,
      );
      smoothPoints.current[o + 1] = THREE.MathUtils.lerp(
        smoothPoints.current[o + 1],
        points[o + 1],
        smoothing,
      );
      smoothPoints.current[o + 2] = THREE.MathUtils.lerp(
        smoothPoints.current[o + 2],
        points[o + 2],
        smoothing,
      );
    }

    // Keep the hand attached to the matching pose wrist while smoothing its shape.
    const poseWristOffset = (slot + 4) * 4;
    const poseWristValid = state.pose[poseWristOffset + 3] >= THRESH;
    const wX = poseWristValid ? state.pose[poseWristOffset] : smoothPoints.current[0];
    const wY = poseWristValid ? state.pose[poseWristOffset + 1] : smoothPoints.current[1];
    const wZ = poseWristValid ? state.pose[poseWristOffset + 2] : smoothPoints.current[2];

    const p = scaledPoints.current;
    for (let j = 0; j < 21; j++) {
      const o = j * 3;
      p[o] = wX + (smoothPoints.current[o] - smoothPoints.current[0]) * scale;
      p[o + 1] = wY + (smoothPoints.current[o + 1] - smoothPoints.current[1]) * scale;
      p[o + 2] = wZ + (smoothPoints.current[o + 2] - smoothPoints.current[2]) * scale;
    }

    const fading = alpha < 0.985;
    materials.fingers.transparent = fading;
    materials.fingers.opacity = alpha;
    materials.joints.transparent = fading;
    materials.joints.opacity = alpha;
    materials.knuckleRings.transparent = fading;
    materials.knuckleRings.opacity = alpha;
    materials.tips.transparent = fading;
    materials.tips.opacity = alpha;
    materials.palm.transparent = fading;
    materials.palm.opacity = alpha;

    // 1. Finger & Metacarpal Segments
    for (let i = 0; i < ALL_HAND_SEGMENTS.length; i++) {
      const [a, b] = ALL_HAND_SEGMENTS[i];

      if (!valid[a] || !valid[b]) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        bones.setMatrixAt(i, dummy.matrix);
        continue;
      }

      readPoint(start, p, a * 3);
      readPoint(end, p, b * 3);

      const rA = HAND_JOINT_RADII[a] * 1.02 * scale;
      const rB = HAND_JOINT_RADII[b] * 0.96 * scale;

      updateSegment(bones, i, start, end, rA, rB, dummy, direction);
    }
    bones.instanceMatrix.needsUpdate = true;

    // 2. Knuckle Spheres and Articulation Rings
    for (let i = 0; i < 21; i++) {
      if (!valid[i]) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        joints.setMatrixAt(i, dummy.matrix);
        knuckles.setMatrixAt(i, dummy.matrix);
        continue;
      }

      readPoint(start, p, i * 3);
      const rad = HAND_JOINT_RADII[i] * scale;
      updateJoint(joints, i, start, rad, dummy);

      if (i > 0 && !FINGER_TIPS.includes(i)) {
        const nextIdx = i + 1;
        readPoint(end, p, nextIdx * 3);
        direction.subVectors(end, start).normalize();
        tempQuat.setFromUnitVectors(Y_AXIS, direction);
        updateJoint(knuckles, i, start, rad * 1.08, dummy, tempQuat);
      } else {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        knuckles.setMatrixAt(i, dummy.matrix);
      }
    }
    joints.instanceMatrix.needsUpdate = true;
    knuckles.instanceMatrix.needsUpdate = true;

    // 3. Tactile Fingertips
    for (let t = 0; t < FINGER_TIPS.length; t++) {
      const tipIdx = FINGER_TIPS[t];
      if (!valid[tipIdx]) {
        dummy.scale.setScalar(0);
        dummy.updateMatrix();
        tips.setMatrixAt(t, dummy.matrix);
        continue;
      }

      readPoint(start, p, tipIdx * 3);
      updateJoint(tips, t, start, HAND_JOINT_RADII[tipIdx] * 1.1 * scale, dummy);
    }
    tips.instanceMatrix.needsUpdate = true;

    // 4. Contour Volumetric Palm Plate
    palm.visible = !!valid[0];
    if (palm.visible) {
      readPoint(vWrist, p, 0);
      readPoint(vIndex, p, 5 * 3);
      readPoint(vPinky, p, 17 * 3);

      vA.subVectors(vIndex, vWrist);
      vB.subVectors(vPinky, vWrist);
      vPalmNormal.crossVectors(vA, vB).normalize();

      const palmThickness = 0.013 * scale;
      const posAttr = palmGeo.getAttribute("position") as THREE.BufferAttribute;

      for (let k = 0; k < PALM_PERIMETER.length; k++) {
        const landmark = PALM_PERIMETER[k];
        const offset = landmark * 3;

        const lx = valid[landmark] ? p[offset] : p[0];
        const ly = valid[landmark] ? p[offset + 1] : p[1];
        const lz = valid[landmark] ? p[offset + 2] : p[2];

        // Front vertex
        posAttr.setXYZ(
          k,
          lx + vPalmNormal.x * palmThickness,
          ly + vPalmNormal.y * palmThickness,
          lz + vPalmNormal.z * palmThickness,
        );

        // Back vertex
        posAttr.setXYZ(
          k + 6,
          lx - vPalmNormal.x * palmThickness,
          ly - vPalmNormal.y * palmThickness,
          lz - vPalmNormal.z * palmThickness,
        );
      }

      posAttr.needsUpdate = true;
      palmGeo.computeVertexNormals();
    }
  });

  return (
    <group ref={groupRef} renderOrder={2}>
      {/* 3D Volumetric Palm Plate */}
      <mesh
        ref={palmRef}
        geometry={palmGeo}
        material={materials.palm}
        frustumCulled={false}
        castShadow
        receiveShadow
      />

      {/* Tapered Finger & Metacarpal Bones */}
      <instancedMesh
        ref={bonesRef}
        args={[fingerBoneGeo, materials.fingers, ALL_HAND_SEGMENTS.length]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />

      {/* Internal Ball Knuckles */}
      <instancedMesh
        ref={jointsRef}
        args={[knuckleSphereGeo, materials.joints, 21]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />

      {/* Knuckle Articulation Rings */}
      <instancedMesh
        ref={knucklesRef}
        args={[knuckleRingGeo, materials.knuckleRings, 21]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />

      {/* Tactile Colored Fingertips */}
      <instancedMesh
        ref={tipsRef}
        args={[fingertipDomeGeo, materials.tips, FINGER_TIPS.length]}
        frustumCulled={false}
        castShadow
        receiveShadow
      />
    </group>
  );
}
```

---

# FILE: `frontend/src/components/simulation/TorsoRig.tsx`

```tsx
"use client";

import { useEffect, useMemo, useRef } from "react";
import * as THREE from "three";
import { useFrame } from "@react-three/fiber";
import type { SampleRef } from "./HeadFaceRig";
import { THRESH, TORSO_WORLD } from "./simulationConstants";

// ============================================================
// DESIGN CONTROLS
// ============================================================

export const DEFAULT_TOP_Y_OFFSET = 0.12;
export const DEFAULT_TOP_WIDTH_SCALE = 0.68;
export const DEFAULT_BOTTOM_WIDTH_SCALE = 0.70;

const RINGS = 32;
const SEGMENTS = 48;
const MAX_TORSO_LEAN = THREE.MathUtils.degToRad(6);
const ABS_BANDS = 4;

// ORIGINAL PALETTE: warm ivory ceramic + charcoal + amber accents
const COLORS = {
  ivory: new THREE.Color("#EDE6DA"),
  ivoryDark: new THREE.Color("#BDB3A2"),
  charcoal: new THREE.Color("#2A2A2E"),
  graphite: new THREE.Color("#45454D"),
  amber: new THREE.Color("#FF9F1C"),
};

const TORSO_INDICES = (() => {
  const indices: number[] = [];

  for (let r = 0; r < RINGS - 1; r++) {
    const r0 = r * SEGMENTS;
    const r1 = (r + 1) * SEGMENTS;

    for (let s = 0; s < SEGMENTS; s++) {
      const next = (s + 1) % SEGMENTS;

      indices.push(r0 + s, r1 + s, r1 + next);
      indices.push(r0 + s, r1 + next, r0 + next);
    }
  }

  const bottomCenter = RINGS * SEGMENTS;
  const bottomRing = (RINGS - 1) * SEGMENTS;

  for (let s = 0; s < SEGMENTS; s++) {
    const next = (s + 1) % SEGMENTS;
    indices.push(bottomCenter, bottomRing + s, bottomRing + next);
  }

  return indices;
})();

interface PlaybackRef {
  current: { playing: boolean };
}

interface TorsoRigProps {
  sampleRef: SampleRef;
  playbackRef: PlaybackRef;
  topYOffset?: number;
  topWidth?: number;
  bottomWidth?: number;
}

export function TorsoRig({
  sampleRef,
  playbackRef,
  topYOffset = DEFAULT_TOP_Y_OFFSET,
  topWidth = DEFAULT_TOP_WIDTH_SCALE,
  bottomWidth = DEFAULT_BOTTOM_WIDTH_SCALE,
}: TorsoRigProps) {
  const meshRef = useRef<THREE.Mesh>(null);
  const reactorRef = useRef<THREE.Group>(null);
  const idleTime = useRef(0);

  // ============================================================
  // DYNAMIC TORSO GEOMETRY
  // ============================================================

  const geometry = useMemo(() => {
    const g = new THREE.BufferGeometry();
    const vertCount = RINGS * SEGMENTS + 1;

    const positions = new Float32Array(vertCount * 3);
    const colors = new Float32Array(vertCount * 3);
    const uvs = new Float32Array(vertCount * 2);

    g.setAttribute(
      "position",
      new THREE.BufferAttribute(positions, 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );

    g.setAttribute(
      "color",
      new THREE.BufferAttribute(colors, 3).setUsage(
        THREE.DynamicDrawUsage,
      ),
    );

    for (let r = 0; r < RINGS; r++) {
      const t = r / (RINGS - 1);

      for (let s = 0; s < SEGMENTS; s++) {
        const idx = (r * SEGMENTS + s) * 2;
        uvs[idx] = s / SEGMENTS;
        uvs[idx + 1] = 1 - t;
      }
    }

    g.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
    g.setIndex(TORSO_INDICES);

    return g;
  }, []);

  // ============================================================
  // SOFT CERAMIC / MATTE MATERIAL
  // ============================================================

  const material = useMemo(
    () =>
      new THREE.MeshStandardMaterial({
        vertexColors: true,
        metalness: 0.2,
        roughness: 0.55,
        side: THREE.DoubleSide,
      }),
    [],
  );

  // ============================================================
  // CHEST PIECE: vertical light bar in a charcoal housing
  // ============================================================

  const reactor = useMemo(() => {
    const group = new THREE.Group();

    const housingMaterial = new THREE.MeshStandardMaterial({
      color: "#2A2A2E",
      metalness: 0.6,
      roughness: 0.35,
    });

    const barMaterial = new THREE.MeshStandardMaterial({
      color: "#FFD08A",
      emissive: "#FF9F1C",
      emissiveIntensity: 2.6,
      metalness: 0.1,
      roughness: 0.3,
    });

    // Housing plate
    const housing = new THREE.Mesh(
      new THREE.BoxGeometry(0.05, 0.12, 0.016),
      housingMaterial,
    );
    group.add(housing);

    // Main light bar
    const bar = new THREE.Mesh(
      new THREE.BoxGeometry(0.012, 0.088, 0.006),
      barMaterial,
    );
    bar.position.z = 0.011;
    group.add(bar);

    // Three small indicator dots beside the bar
    for (let i = 0; i < 3; i++) {
      const dot = new THREE.Mesh(
        new THREE.SphereGeometry(0.0038, 12, 12),
        barMaterial,
      );
      dot.position.set(0.017, 0.03 - i * 0.03, 0.01);
      group.add(dot);
    }

    // Corner rivets
    for (let sx = -1; sx <= 1; sx += 2) {
      for (let sy = -1; sy <= 1; sy += 2) {
        const rivet = new THREE.Mesh(
          new THREE.SphereGeometry(0.0025, 8, 8),
          housingMaterial,
        );
        rivet.position.set(sx * 0.021, sy * 0.053, 0.009);
        group.add(rivet);
      }
    }

    return group;
  }, []);

  useEffect(() => {
    return () => {
      geometry.dispose();
      material.dispose();
      reactor.traverse((obj) => {
        if (obj instanceof THREE.Mesh) {
          obj.geometry.dispose();

          if (Array.isArray(obj.material)) {
            obj.material.forEach((m) => m.dispose());
          } else {
            obj.material.dispose();
          }
        }
      });
    };
  }, [geometry, material, reactor]);

  // ============================================================
  // ANIMATION AND PROCEDURAL SCULPTING
  // ============================================================

  useFrame((_, delta) => {
    const mesh = meshRef.current;
    const reactorGroup = reactorRef.current;

    if (!mesh || !reactorGroup) return;

    if (!playbackRef.current.playing) {
      idleTime.current += Math.min(delta, 0.1);
    }

    const P = sampleRef.current.pose;

    const ok =
      P[0 * 4 + 3] >= THRESH &&
      P[1 * 4 + 3] >= THRESH &&
      P[6 * 4 + 3] >= THRESH &&
      P[7 * 4 + 3] >= THRESH;

    mesh.visible = ok;
    reactorGroup.visible = ok;

    if (!ok) return;

    // LANDMARKS

    const shoulderL = new THREE.Vector3(P[0], P[1], P[2]);
    const shoulderR = new THREE.Vector3(P[4], P[5], P[6]);

    const shoulderCenter = new THREE.Vector3(
      (P[0] + P[4]) / 2,
      (P[1] + P[5]) / 2,
      (P[2] + P[6]) / 2,
    );

    const hipL = new THREE.Vector3(P[24], P[25] - 0.18, P[26]);
    const hipR = new THREE.Vector3(P[28], P[29] - 0.18, P[30]);

    const hipCenter = new THREE.Vector3()
      .addVectors(hipL, hipR)
      .multiplyScalar(0.5);

    const torsoAxis = new THREE.Vector3().subVectors(shoulderCenter, hipCenter);
    const horizontalLength = Math.hypot(torsoAxis.x, torsoAxis.z);
    const maxHorizontalOffset = Math.abs(torsoAxis.y) * Math.tan(MAX_TORSO_LEAN);
    if (horizontalLength > maxHorizontalOffset && horizontalLength > 0) {
      const correction = maxHorizontalOffset / horizontalLength;
      shoulderCenter.x = hipCenter.x + torsoAxis.x * correction;
      shoulderCenter.z = hipCenter.z + torsoAxis.z * correction;
    }

    // ANATOMICAL AXES

    const up = new THREE.Vector3()
      .subVectors(shoulderCenter, hipCenter)
      .normalize();

    let right = new THREE.Vector3().subVectors(shoulderR, shoulderL);

    right.addScaledVector(up, -right.dot(up)).normalize();

    if (right.lengthSq() < 0.001) {
      right.set(1, 0, 0);
    }

    const forward = new THREE.Vector3().crossVectors(right, up).normalize();

    if (forward.z < 0) {
      forward.negate();
      right.negate();
    }

    const refScale = TORSO_WORLD * 0.22;

    const breathing = playbackRef.current.playing
      ? 1
      : 1 + Math.sin(idleTime.current * 1.35) * 0.003;

    const pos = geometry.getAttribute("position") as THREE.BufferAttribute;
    const vertexColors = geometry.getAttribute("color") as THREE.BufferAttribute;

    // ============================================================
    // VERTEX GENERATION
    // ============================================================

    for (let ring = 0; ring < RINGS; ring++) {
      const t = ring / (RINGS - 1);

      const center = new THREE.Vector3().lerpVectors(
        shoulderCenter,
        hipCenter,
        t,
      );

      let widthRatio = 1;
      let depthRatio = 1;

      if (t < 0.2) {
        const st = t / 0.2;
        widthRatio = THREE.MathUtils.lerp(topWidth, topWidth * 1.25, st);
        depthRatio = THREE.MathUtils.lerp(0.42, 0.52, st);
      } else if (t < 0.7) {
        const mt = (t - 0.2) / 0.5;
        const peak = bottomWidth * 1.52;
        widthRatio = THREE.MathUtils.lerp(topWidth * 1.25, peak, mt);
        depthRatio = THREE.MathUtils.lerp(0.52, 0.68, mt);
      } else {
        const wt = (t - 0.7) / 0.3;
        const peak = bottomWidth * 1.52;
        widthRatio = THREE.MathUtils.lerp(peak, bottomWidth, wt);
        depthRatio = THREE.MathUtils.lerp(0.68, 0.46, wt);
      }

      const halfW = refScale * widthRatio * breathing;
      const baseDepth = Math.max(halfW * depthRatio, 0.07);

      for (let s = 0; s < SEGMENTS; s++) {
        const angle = (s / SEGMENTS) * Math.PI * 2;

        const cos = Math.cos(angle);
        const sin = Math.sin(angle);

        let yLift = 0;

        if (t < 0.25) {
          const fade = 1 - t / 0.25;
          const arch = Math.pow(Math.abs(cos), 1.2);

          yLift = (topYOffset + arch * 0.03) * fade;

          if (sin > 0 && Math.abs(cos) < 0.35) {
            yLift -= 0.02 * (1 - Math.abs(cos) / 0.35) * fade;
          }
        }

        let depth = baseDepth;
        let effectiveWidth = halfW;

        // --------------------------------------------------------
        // CHEST: broad, flat breastplate with a shallow center ridge
        // --------------------------------------------------------

        if (t >= 0.14 && t <= 0.42 && sin > 0.05) {
          const chestT = Math.sin(((t - 0.14) / 0.28) * Math.PI);

          const plate = 0.014 * chestT * sin;
          const ridge =
            Math.abs(cos) < 0.1
              ? 0.006 * (1 - Math.abs(cos) / 0.1) * chestT
              : 0;

          depth += plate + ridge;
        }

        // --------------------------------------------------------
        // ABDOMEN: four rounded bands separated by recessed grooves
        // --------------------------------------------------------

        if (t > 0.42 && t <= 0.82) {
          const progress = (t - 0.42) / 0.4;
          const phase = (progress * ABS_BANDS) % 1;

          const band = Math.sin(phase * Math.PI) * 0.01;
          const groove = phase < 0.1 ? -0.008 : 0;

          depth += (band + groove) * Math.max(0.2, sin);
        }

        // --------------------------------------------------------
        // 3D POSITION
        // --------------------------------------------------------

        const vert = new THREE.Vector3()
          .copy(center)
          .addScaledVector(right, cos * effectiveWidth)
          .addScaledVector(forward, sin * depth)
          .addScaledVector(up, yLift);

        const index = ring * SEGMENTS + s;

        pos.setXYZ(index, vert.x, vert.y, vert.z);

        // --------------------------------------------------------
        // COLOUR DESIGN
        // --------------------------------------------------------

        const colour = COLORS.ivory.clone();

        // Graphite shoulder caps
        if (t < 0.12) {
          colour.copy(COLORS.graphite);
        }

        // Amber collar line
        if (t < 0.03) {
          colour.copy(COLORS.amber);
        }

        // Charcoal side panels
        if (Math.abs(cos) > 0.88 && t < 0.78) {
          colour.copy(COLORS.charcoal);
        }

        // Thin amber seam where side panels meet the front
        if (Math.abs(cos) > 0.84 && Math.abs(cos) <= 0.88 && t > 0.14 && t < 0.78) {
          colour.copy(COLORS.amber);
        }

        // Dark grooves between abdominal bands
        if (t > 0.42 && t <= 0.82) {
          const phase = (((t - 0.42) / 0.4) * ABS_BANDS) % 1;

          if (phase < 0.1 && Math.abs(cos) <= 0.84) {
            colour.copy(COLORS.charcoal);
          }
        }

        // Worn lower edge
        if (t > 0.94) {
          colour.copy(COLORS.ivoryDark);
        }

        // Subtle shading across the curved surface
        const shade = 0.96 + Math.max(0, sin) * 0.06;
        colour.multiplyScalar(shade);

        vertexColors.setXYZ(index, colour.r, colour.g, colour.b);
      }
    }

    // Bottom cap
    const bottomCap = RINGS * SEGMENTS;

    pos.setXYZ(bottomCap, hipCenter.x, hipCenter.y, hipCenter.z);

    vertexColors.setXYZ(
      bottomCap,
      COLORS.charcoal.r,
      COLORS.charcoal.g,
      COLORS.charcoal.b,
    );

    pos.needsUpdate = true;
    vertexColors.needsUpdate = true;

    geometry.computeVertexNormals();

    // ============================================================
    // CHEST PIECE POSITION AND ORIENTATION
    // ============================================================

    const reactorPosition = new THREE.Vector3().lerpVectors(
      shoulderCenter,
      hipCenter,
      0.255,
    );

    const reactorWidth = refScale * topWidth * 1.25;

    reactorPosition.addScaledVector(forward, reactorWidth * 0.52);
    reactorPosition.addScaledVector(up, -0.005);

    reactorGroup.position.copy(reactorPosition);

    // Align the housing's long axis with the torso's up direction
    const basis = new THREE.Matrix4().makeBasis(
      new THREE.Vector3().crossVectors(up, forward).normalize(),
      up,
      forward,
    );
    reactorGroup.quaternion.setFromRotationMatrix(basis);

    reactorGroup.scale.setScalar(TORSO_WORLD * 0.38);
  });

  return (
    <group>
      <mesh
        ref={meshRef}
        geometry={geometry}
        material={material}
        frustumCulled={false}
        renderOrder={-1}
        castShadow
        receiveShadow
      />

      <primitive ref={reactorRef} object={reactor} />
    </group>
  );
}
```

---

# FILE: `frontend/src/components/simulation/RigUtils.ts`

```typescript
import * as THREE from "three";

const matrix = new THREE.Matrix4();
const quaternion = new THREE.Quaternion();
const position = new THREE.Vector3();
const scale = new THREE.Vector3();
const direction = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);

export const ZERO_MATRIX = new THREE.Matrix4().makeScale(0, 0, 0);

let boneGeometry: THREE.CylinderGeometry | null = null;
let jointGeometry: THREE.SphereGeometry | null = null;
let headGeometry: THREE.SphereGeometry | null = null;

export const getBoneGeometry = () =>
  (boneGeometry ??= new THREE.CylinderGeometry(0.78, 1, 1, 14, 1, false));
export const getJointGeometry = () =>
  (jointGeometry ??= new THREE.SphereGeometry(1, 18, 14));
export const getHeadGeometry = () =>
  (headGeometry ??= new THREE.SphereGeometry(1, 36, 26));

export function placeBone(
  mesh: THREE.InstancedMesh,
  index: number,
  start: ArrayLike<number>,
  startOffset: number,
  end: ArrayLike<number>,
  endOffset: number,
  radius: number,
): void {
  direction.set(
    end[endOffset] - start[startOffset],
    end[endOffset + 1] - start[startOffset + 1],
    end[endOffset + 2] - start[startOffset + 2],
  );
  const length = direction.length();
  if (length < 1e-5) {
    mesh.setMatrixAt(index, ZERO_MATRIX);
    return;
  }
  direction.multiplyScalar(1 / length);
  quaternion.setFromUnitVectors(up, direction);
  position.set(
    (start[startOffset] + end[endOffset]) / 2,
    (start[startOffset + 1] + end[endOffset + 1]) / 2,
    (start[startOffset + 2] + end[endOffset + 2]) / 2,
  );
  scale.set(radius, length, radius);
  matrix.compose(position, quaternion, scale);
  mesh.setMatrixAt(index, matrix);
}

export function placeJoint(
  mesh: THREE.InstancedMesh,
  index: number,
  points: ArrayLike<number>,
  offset: number,
  radius: number,
): void {
  position.set(points[offset], points[offset + 1], points[offset + 2]);
  quaternion.identity();
  scale.setScalar(radius);
  matrix.compose(position, quaternion, scale);
  mesh.setMatrixAt(index, matrix);
}

export function hideAll(mesh: THREE.InstancedMesh | null): void {
  if (!mesh) return;
  for (let index = 0; index < mesh.count; index++) {
    mesh.setMatrixAt(index, ZERO_MATRIX);
  }
  mesh.instanceMatrix.needsUpdate = true;
}
```

---

# FILE: `frontend/src/components/simulation/simulationConstants.ts`

```typescript
export const THRESH = 0.01;
export const TORSO_WORLD = 1.8;
export const DHUTI_DROP = TORSO_WORLD * 1.25;
export const TORSO_SHOULDER_HALF_WIDTH_RATIO = 0.29;
export const TORSO_HIP_HALF_WIDTH_RATIO = 0.23;
export const DHUTI_HALF_WIDTH_RATIO = 0.24;
export const HEAD_WIDTH_RATIO = 0.34;
export const TORSO_WIDTH_SCALE = 1.1;
```

---

# FILE: `model_training_zone/extract.py`

```python
#!/usr/bin/env python3
"""
extract.py - ISL sign recognition: video -> (64, 98) feature sequences.

    py extract.py [--workers N] [--no-cache] [--width PX]

Reads every video in every gloss folder under ISL_VIDEO/, finds the sign span
(IDLE -> SIGN -> end state machine), selects 64 frames, computes 98 features per
frame and writes one  <GLOSS>.npy  (N, 64, 98)  per gloss into a NEW numeric id:

    model_training_zone/dataset_train/features/<id>/
        <GLOSS>.npy
        extract_report.json

Landmark cache (model_training_zone/dataset_train/cache/*.npz) holds the raw
per-frame landmarks (21-pt hands, 8 pose points, 21 face points, timestamps),
keyed by (path, size, mtime, cache-version). avatar_extract.py can reuse it via
load_or_detect() so videos are never detected twice. Feature building always
re-runs, so every id is a complete, independent extraction.

Performance / clean-console design:
  * MediaPipe + TFLite + absl + protobuf logging is silenced via env flags set
    BEFORE mediapipe is imported, and pool workers redirect fd 1/2 to devnull,
    so the progress line is the only terminal output (parent keeps console).
  * Each worker process creates Holistic/Hands ONCE (process initializer) and
    resets tracking between videos - no per-video model reload.
  * Workers default to min(16, cpu_count); override with --workers N or
    EXTRACT_WORKERS=N. Tune N until CPU sits near 90-100 %.
  * ETA uses a sliding window over the last finished videos (stable estimate).

Conventions (reuse the SAME helpers in test_model.py):
  * Frames are NOT mirrored. index 0 = person's left hand (Holistic left_hand,
    pose 15), index 1 = right hand.
  * Shoulder box: origin = shoulder midpoint; x-axis = pose-12 -> pose-11
    shoulder (image-right when the signer faces the camera); y-axis = up in the
    image; unit = shoulder width; z = -MediaPipe z (towards camera positive).
  * Rest line = hip line (both hips visible) else shoulder-mid + 1.3 x width.
    A hand is "in use" when its POSE wrist is above the rest line by more than
    0.05 shoulder widths.
"""
from __future__ import annotations

# --- silence C++/TF/absl logging BEFORE anything loads MediaPipe ------------ #
import os
os.environ.setdefault("GLOG_minloglevel", "2")        # glog: errors only
os.environ.setdefault("TF_CPP_MIN_LOG_LEVEL", "3")    # TF/TFLite: no INFO spam
os.environ.setdefault("MEDIAPIPE_DISABLE_LOGGING", "1")

import warnings
warnings.filterwarnings("ignore", category=UserWarning)          # protobuf SymbolDatabase
warnings.filterwarnings("ignore", category=DeprecationWarning)

import argparse
import atexit
import hashlib
import json
import math
import re
import sys
import time
import traceback
from collections import Counter, defaultdict, deque
from concurrent.futures import ProcessPoolExecutor, as_completed
from concurrent.futures.process import BrokenProcessPool
from datetime import datetime
from pathlib import Path

import numpy as np

# --------------------------------------------------------------------------- #
# Paths
# --------------------------------------------------------------------------- #
BASE_DIR = Path(__file__).resolve().parent


def _find_dataset_dir() -> Path:
    """Locate ISL_VIDEO whether this script sits in the project root or inside
    model_training_zone (searches this folder and every parent)."""
    tail = Path("dataset") / "Indian Sign Language_Dataset" / "ISL_VIDEO"
    for anchor in (BASE_DIR, *BASE_DIR.parents):
        for cand in (anchor / "model_training_zone" / tail, anchor / tail,
                     anchor / "Indian Sign Language_Dataset" / "ISL_VIDEO"):
            if cand.is_dir():
                return cand.resolve()
    return BASE_DIR / "model_training_zone" / tail  # default; discover() reports it missing


def _find_train_zone(dataset_dir: Path) -> Path:
    for p in (dataset_dir, *dataset_dir.parents):
        if p.name.lower() == "model_training_zone":
            return p
    return dataset_dir.parents[2] if len(dataset_dir.parents) > 2 else BASE_DIR


DATASET_DIR = _find_dataset_dir()
TRAIN_ZONE = _find_train_zone(DATASET_DIR)
FEATURES_ROOT = TRAIN_ZONE / "dataset_train" / "features"
CACHE_DIR = TRAIN_ZONE / "dataset_train" / "cache"

VIDEO_EXTS = {".mp4", ".avi", ".mov", ".mkv", ".webm", ".m4v", ".mpg", ".mpeg", ".wmv"}

# --------------------------------------------------------------------------- #
# Parameters
# --------------------------------------------------------------------------- #
N_FRAMES = 64
N_FEATURES = 98
MAX_GAP = 5                 # reject if a position needs a frame > 5 frames later
VIS_MIN = 0.5               # shoulder / elbow / hip visibility
HAND_MARGIN_SW = 0.05       # wrist above rest line by > 0.05 shoulder widths
REST_SHOULDER_FACTOR = 1.3  # fallback rest line = shoulder-mid + 1.3 * width

TRIGGER_FRAMES = 3          # raised frames needed to start a sign
PRE_ROLL = 8                # frames kept before the first raised frame
END_FRAMES = 10             # hands-down frames needed to end a sign
KEEP_TAIL = 2               # hands-down frames kept after the last raised one

MAX_FRAME_WIDTH = 960       # wider frames are downscaled before detection (speed)
RESCUE_MAX_DIST = 0.30      # max normalised dist: 2nd-detector hand <-> pose wrist
DEFAULT_FPS = 30.0
DEFAULT_MAX_WORKERS = max(2, min(16, os.cpu_count() or 4))   # saturate the CPU;
                            # override with --workers N or env EXTRACT_WORKERS=N
MULTI_SPAN = "longest"      # video with several spans: "longest" = use the longest,
                            # "reject" = reject it (MULTIPLE_SIGN_SPANS)
REQUIRE_CLOSED_SPAN = False # True = reject videos that end while the hands are still up
                            # (default keeps them; they are flagged span_closed=false)
CACHE_VERSION_TEMPLATE = "v2-holistic-c1-w{w}-full21"   # width is part of the key


def cache_version() -> str:
    return CACHE_VERSION_TEMPLATE.format(w=MAX_FRAME_WIDTH)


# MediaPipe indices
HAND_IDX = [0, 1, 4, 5, 8, 9, 12, 13, 16, 17, 20]      # 11 training points / hand
POSE_IDX = [11, 12, 13, 14, 15, 16, 23, 24]            # stored pose subset
P_LSH, P_RSH, P_LEL, P_REL, P_LWR, P_RWR, P_LHIP, P_RHIP = range(8)
H_MID_BASE, H_INDEX_BASE, H_PINKY_BASE = 5, 3, 9       # positions inside HAND_IDX
AVATAR_FACE = [10, 152, 234, 454, 70, 105, 107, 300, 334, 336,
               159, 145, 386, 374, 1, 61, 291, 0, 17]
FACE_CACHE_IDX = AVATAR_FACE + [13, 14]                # + mouth pair for training
FI = {idx: k for k, idx in enumerate(FACE_CACHE_IDX)}  # mesh index -> cache column

LAYOUT = [
    ("handshape", 66),        # 2 hands x 11 pts x (x,y,z)
    ("palm_dir_normal", 12),  # 2 hands x (dir xyz, normal xyz)
    ("wrist_pos", 4),         # Lx, Ly, Rx, Ry
    ("elbows", 4),            # Lx, Ly, Rx, Ry
    ("wrist_face_dist", 6),   # L: forehead, mouth, chin | R: forehead, mouth, chin
    ("head", 3),              # mouth x, mouth y, forehead-chin angle from vertical (rad)
    ("hand_flags", 2),        # L, R
    ("duration", 1),          # seconds of the span
]
assert sum(n for _, n in LAYOUT) == N_FEATURES


def layout_offsets() -> dict:
    out, o = {}, 0
    for name, n in LAYOUT:
        out[name] = [o, o + n]
        o += n
    return out


REASON_TEXT = {
    "CANNOT_OPEN": "video could not be opened",
    "NO_FRAMES": "no frames could be read",
    "NO_SPAN": "no sign span found (hands never raised long enough)",
    "NO_COMPLETE_FRAME": "no complete frame exists for a target position",
    "GAP_TOO_LARGE": f"a target position needed a frame > {MAX_GAP} frames later",
    "MULTIPLE_SIGN_SPANS": "more than one sign span found (MULTI_SPAN = 'reject')",
    "SIGN_NOT_CLOSED": "video ended before the hands went down (REQUIRE_CLOSED_SPAN)",
    "NON_FINITE": "feature vector contained NaN/inf",
    "EXCEPTION": "unexpected error while processing",
    "WORKER_CRASH": "worker process died (native crash) on this video",
}


class Reject(Exception):
    def __init__(self, code: str, detail: str = ""):
        super().__init__(code)
        self.code = code
        self.detail = detail


# --------------------------------------------------------------------------- #
# Hand-in-use / rest line
# --------------------------------------------------------------------------- #
def frame_in_use(pose: np.ndarray, W: int, H: int) -> np.ndarray:
    """pose: (8,4) normalised x,y,z,vis -> bool[2] (left, right) hand in use."""
    out = np.zeros(2, bool)
    sl = pose[P_LSH, :2].astype(np.float64) * [W, H]
    sr = pose[P_RSH, :2].astype(np.float64) * [W, H]
    if not (np.isfinite(sl).all() and np.isfinite(sr).all()):
        return out
    sw = float(np.linalg.norm(sl - sr))
    if sw < 1e-6:
        return out
    if pose[P_LHIP, 3] >= VIS_MIN and pose[P_RHIP, 3] >= VIS_MIN:
        rest_y = (pose[P_LHIP, 1] + pose[P_RHIP, 1]) / 2.0 * H
    else:
        rest_y = (sl[1] + sr[1]) / 2.0 + REST_SHOULDER_FACTOR * sw
    for h, wi in enumerate((P_LWR, P_RWR)):
        y = pose[wi, 1]
        if np.isfinite(y):
            out[h] = (rest_y - y * H) > HAND_MARGIN_SW * sw
    return out


# --------------------------------------------------------------------------- #
# Detection (MediaPipe) - detectors live once per process, reset per video
# --------------------------------------------------------------------------- #
_HOLISTIC = None
_HANDS_DET = None


def _make_detectors():
    import mediapipe as mp
    try:
        from absl import logging as _absl
        _absl.set_verbosity(_absl.ERROR)
    except Exception:
        pass
    holistic = mp.solutions.holistic.Holistic(
        static_image_mode=False, model_complexity=1, smooth_landmarks=True,
        refine_face_landmarks=False, min_detection_confidence=0.5,
        min_tracking_confidence=0.5)
    hands = mp.solutions.hands.Hands(
        static_image_mode=True, max_num_hands=2, min_detection_confidence=0.5)
    return holistic, hands


def _get_detectors():
    global _HOLISTIC, _HANDS_DET
    if _HOLISTIC is None:
        _HOLISTIC, _HANDS_DET = _make_detectors()
    return _HOLISTIC, _HANDS_DET


def _close_detectors():
    global _HOLISTIC, _HANDS_DET
    for d in (_HOLISTIC, _HANDS_DET):
        try:
            if d is not None:
                d.close()
        except Exception:
            pass
    _HOLISTIC = _HANDS_DET = None


def _worker_init():
    """Process-pool initializer: quiet fds, single-thread OpenCV, one model set."""
    try:
        import cv2
        cv2.setNumThreads(1)
    except Exception:
        pass
    # workers only: send stdout/stderr (C++ log spam) to devnull; the parent
    # process keeps its console for the progress line
    try:
        devnull = os.open(os.devnull, os.O_WRONLY)
        os.dup2(devnull, 1)
        os.dup2(devnull, 2)
        os.close(devnull)
    except Exception:
        pass
    _get_detectors()
    atexit.register(_close_detectors)


def _lm(landmarks, idx_list):
    return np.array([(landmarks[i].x, landmarks[i].y, landmarks[i].z) for i in idx_list], np.float32)


def detect_video(path: str) -> dict:
    import cv2

    cap = cv2.VideoCapture(path)
    if not cap.isOpened():
        raise Reject("CANNOT_OPEN")
    fps = cap.get(cv2.CAP_PROP_FPS)
    if not fps or not math.isfinite(fps) or fps <= 0 or fps > 240:
        fps = DEFAULT_FPS

    holistic, hands_det = _get_detectors()
    for d in (holistic, hands_det):                     # fresh tracking state
        try:                                            # per video (same result
            d.reset()                                   # as a fresh instance)
        except Exception:
            pass

    poses, hands_l, faces, face_ok, rescued = [], [], [], [], []
    W = H = 0
    try:
        while True:
            ok, frame = cap.read()
            if not ok:
                break
            fh, fw = frame.shape[:2]
            if fw > MAX_FRAME_WIDTH:
                frame = cv2.resize(frame, (MAX_FRAME_WIDTH, int(round(fh * MAX_FRAME_WIDTH / fw))))
            H, W = frame.shape[:2]
            rgb = cv2.cvtColor(frame, cv2.COLOR_BGR2RGB)
            rgb.flags.writeable = False
            res = holistic.process(rgb)

            pose = np.full((8, 4), np.nan, np.float32)
            pose[:, 3] = 0.0
            if res.pose_landmarks:
                lm = res.pose_landmarks.landmark
                for k, i in enumerate(POSE_IDX):
                    pose[k] = (lm[i].x, lm[i].y, lm[i].z, lm[i].visibility)

            hands = np.full((2, 21, 3), np.nan, np.float32)
            for h, hl in enumerate((res.left_hand_landmarks, res.right_hand_landmarks)):
                if hl:
                    hands[h] = _lm(hl.landmark, range(21))

            face = np.full((len(FACE_CACHE_IDX), 3), np.nan, np.float32)
            f_ok = bool(res.face_landmarks)
            if f_ok:
                face = _lm(res.face_landmarks.landmark, FACE_CACHE_IDX)

            resc = np.zeros(2, bool)
            in_use = frame_in_use(pose, W, H)
            missing = [h for h in (0, 1) if in_use[h] and np.isnan(hands[h, 0, 0])]
            if missing:
                r2 = hands_det.process(rgb)
                if r2.multi_hand_landmarks:
                    best = {}
                    for hl in r2.multi_hand_landmarks:
                        pts = _lm(hl.landmark, range(21))
                        dists = []
                        for wi in (P_LWR, P_RWR):  # nearest pose wrist decides the side
                            w = pose[wi, :2]
                            dists.append(float(np.hypot(*(pts[0, :2] - w))) if np.isfinite(w).all() else 9e9)
                        h = int(np.argmin(dists))
                        if h in missing and dists[h] < RESCUE_MAX_DIST and (h not in best or dists[h] < best[h][0]):
                            best[h] = (dists[h], pts)
                    for h, (_, pts) in best.items():
                        hands[h] = pts
                        resc[h] = True

            poses.append(pose)
            hands_l.append(hands)
            faces.append(face)
            face_ok.append(f_ok)
            rescued.append(resc)
    finally:
        cap.release()

    if not poses:
        raise Reject("NO_FRAMES")
    T = len(poses)
    return dict(
        pose=np.stack(poses), hands=np.stack(hands_l), face=np.stack(faces),
        face_ok=np.array(face_ok, bool), rescued=np.stack(rescued),
        t=(np.arange(T) / fps).astype(np.float32),
        fps=np.float32(fps), W=np.int32(W), H=np.int32(H),
    )


def cache_path(video: str, cache_dir: Path = CACHE_DIR) -> Path:
    st = os.stat(video)
    key = f"{cache_version()}|{os.path.abspath(video)}|{st.st_size}|{st.st_mtime_ns}"
    return cache_dir / (hashlib.sha1(key.encode("utf-8")).hexdigest() + ".npz")


def load_or_detect(video: str, use_cache: bool = True, cache_dir: Path = CACHE_DIR):
    """Returns (raw_landmarks_dict, cache_hit). Also used by avatar_extract.py."""
    cp = cache_path(video, cache_dir)
    if use_cache and cp.exists():
        try:
            with np.load(cp, allow_pickle=False) as z:
                return {k: z[k] for k in z.files}, True
        except Exception:
            pass  # corrupt cache -> re-detect
    raw = detect_video(video)
    try:
        cache_dir.mkdir(parents=True, exist_ok=True)
        tmp = cp.with_name(f"{cp.stem}.{os.getpid()}.tmp.npz")
        np.savez(tmp, **raw)
        os.replace(tmp, cp)  # atomic: parallel runs never see half-written files
    except Exception:
        pass  # caching is best-effort
    return raw, False


# --------------------------------------------------------------------------- #
# Sign span state machine (reuse logic in test_model.py)
# --------------------------------------------------------------------------- #
def find_spans(raised: np.ndarray) -> list:
    """raised: bool[T] (any hand in use).
    Returns inclusive (start, end, closed) spans; closed=False means the video
    ended while the sign was still running."""
    n = len(raised)
    spans = []
    sign = False
    up = down = 0
    run_start = start = last_up = 0
    lo = 0  # earliest allowed start (just after the previous span)
    for i in range(n):
        r = bool(raised[i])
        if not sign:  # IDLE
            if r:
                if up == 0:
                    run_start = i
                up += 1
                if up >= TRIGGER_FRAMES:
                    sign = True
                    start = max(lo, run_start - PRE_ROLL)
                    last_up = i
                    down = 0
            else:
                up = 0
        else:  # SIGN
            if r:
                last_up = i
                down = 0
            else:
                down += 1
                if down >= END_FRAMES:
                    end = min(last_up + KEEP_TAIL, n - 1)
                    spans.append((start, end, True))
                    lo = end + 1
                    sign = False
                    up = 0
    if sign:
        spans.append((start, min(last_up + KEEP_TAIL, n - 1), False))
    return spans


# --------------------------------------------------------------------------- #
# Completeness + features
# --------------------------------------------------------------------------- #
def complete_mask(raw: dict, in_use: np.ndarray) -> np.ndarray:
    pose, hands = raw["pose"], raw["hands"]
    W, H = int(raw["W"]), int(raw["H"])
    ok = raw["face_ok"].copy()
    vis = pose[:, :4, 3]  # shoulders + elbows
    ok &= np.isfinite(vis).all(1) & (vis >= VIS_MIN).all(1)
    sw = np.linalg.norm((pose[:, P_LSH, :2] - pose[:, P_RSH, :2]) * [W, H], axis=1)
    ok &= np.isfinite(sw) & (sw > 1.0)
    for h in (0, 1):
        has_all21 = np.isfinite(hands[:, h]).all(axis=(1, 2))
        palm = np.linalg.norm((hands[:, h, 9, :2] - hands[:, h, 0, :2]) * [W, H], axis=1)
        good = has_all21 & np.isfinite(palm) & (palm > 1.0)
        ok &= ~in_use[:, h] | good
    return ok


def frame_features(pose, hands21, face, in_use, W, H, duration) -> np.ndarray:
    sl = pose[P_LSH, :2].astype(np.float64) * [W, H]
    sr = pose[P_RSH, :2].astype(np.float64) * [W, H]
    origin = (sl + sr) / 2.0
    sw = float(np.linalg.norm(sl - sr))
    xax = (sl - sr) / sw
    yax = np.array([xax[1], -xax[0]])  # perpendicular, pointing up in the image

    def box_xy(xy_norm):
        d = np.asarray(xy_norm, np.float64) * [W, H] - origin
        return np.array([d @ xax, d @ yax]) / sw

    def box_pts(pts):  # (n,3) normalised -> (n,3) shoulder box
        d = pts[:, :2].astype(np.float64) * [W, H] - origin
        return np.stack([d @ xax / sw, d @ yax / sw, -pts[:, 2].astype(np.float64) * W / sw], 1)

    forehead = box_xy(face[FI[10], :2])
    mouth = box_xy((face[FI[13], :2] + face[FI[14], :2]) / 2.0)
    chin = box_xy(face[FI[152], :2])
    face_box = (forehead, mouth, chin)

    hs = np.zeros((2, 11, 3))
    pd = np.zeros((2, 6))
    wp = np.zeros((2, 2))
    wf = np.zeros((2, 3))
    flags = np.zeros(2)
    for h in (0, 1):
        if not in_use[h]:
            continue
        box = box_pts(hands21[h][HAND_IDX])
        rel = box - box[0]
        m = rel[H_MID_BASE]
        palm = float(np.linalg.norm(m)) + 1e-9
        phi = math.atan2(m[0], m[1])  # in-plane rotation: wrist->middle-base points up
        c, s = math.cos(phi), math.sin(phi)
        r = rel / palm
        hs[h] = np.stack([r[:, 0] * c - r[:, 1] * s, r[:, 0] * s + r[:, 1] * c, r[:, 2]], 1)
        pd[h, :3] = m / palm
        n = np.cross(rel[H_INDEX_BASE], rel[H_PINKY_BASE])
        if h == 0:  # mirror so "palm normal" means the same for both hands
            n = -n
        pd[h, 3:] = n / (np.linalg.norm(n) + 1e-9)
        wp[h] = box[0, :2]
        for k in range(3):  # 2-D distances (hand z and face z are not comparable)
            wf[h, k] = np.linalg.norm(box[0, :2] - face_box[k])
        flags[h] = 1.0

    elbows = np.concatenate([box_xy(pose[P_LEL, :2]), box_xy(pose[P_REL, :2])])
    v = forehead - chin
    head = np.array([mouth[0], mouth[1], math.atan2(v[0], v[1])])  # 0 = upright

    f = np.concatenate([hs.ravel(), pd.ravel(), wp.ravel(), elbows, wf.ravel(), head, flags, [duration]])
    assert f.shape[0] == N_FEATURES
    return f.astype(np.float32)


def build_features(raw: dict):
    """raw landmarks -> ((64, 98) float32, details). Raises Reject."""
    pose, hands, face = raw["pose"], raw["hands"], raw["face"]
    W, H, fps = int(raw["W"]), int(raw["H"]), float(raw["fps"])
    T = len(pose)
    if T == 0:
        raise Reject("NO_FRAMES")

    in_use = np.stack([frame_in_use(pose[t], W, H) for t in range(T)])
    spans = find_spans(in_use.any(1))
    if not spans:
        raise Reject("NO_SPAN")
    if MULTI_SPAN == "reject" and len(spans) > 1:
        raise Reject("MULTIPLE_SIGN_SPANS", f"{len(spans)} spans")
    start, end, closed = max(spans, key=lambda s: s[1] - s[0])  # longest span
    if REQUIRE_CLOSED_SPAN and not closed:
        raise Reject("SIGN_NOT_CLOSED")
    F = end - start + 1

    complete = complete_mask(raw, in_use)[start:end + 1]
    nxt = np.empty(F, int)  # next complete frame at/after i (relative), -1 if none
    cur = -1
    for i in range(F - 1, -1, -1):
        if complete[i]:
            cur = i
        nxt[i] = cur

    pos = np.floor(np.arange(N_FRAMES) * (F - 1) / (N_FRAMES - 1) + 0.5).astype(int)
    chosen = []
    for p in pos:
        n = nxt[p]
        if n < 0:
            raise Reject("NO_COMPLETE_FRAME", f"position {p} of {F}")
        if n - p > MAX_GAP:
            raise Reject("GAP_TOO_LARGE", f"position {p} needs +{n - p} frames")
        chosen.append(start + n)

    duration = F / fps
    feats = np.stack([frame_features(pose[t], hands[t], face[t], in_use[t], W, H, duration) for t in chosen])
    if not np.isfinite(feats).all():
        raise Reject("NON_FINITE")
    return feats, dict(
        frames_decoded=int(T), fps=round(fps, 3), span=[int(start), int(end)], span_frames=int(F),
        span_count=len(spans), span_closed=bool(closed), duration_s=round(duration, 3),
        complete_share=round(float(complete.mean()), 4),
        rescued_hand_frames=int(np.asarray(raw["rescued"]).sum()),
    )


# --------------------------------------------------------------------------- #
# Worker
# --------------------------------------------------------------------------- #
def base_info(rel: str, gloss: str) -> dict:
    return dict(path=rel, gloss=gloss, status="rejected", reason_code=None, reason=None,
                detail="", landmark_cache="miss")


def crash_info(rel: str, gloss: str, exc) -> dict:
    info = base_info(rel, gloss)
    info.update(reason_code="WORKER_CRASH", reason=REASON_TEXT["WORKER_CRASH"],
                detail=f"{type(exc).__name__}: {exc}", landmark_cache="unknown")
    return info


def process_video(job):
    video, rel, gloss, use_cache = job
    t0 = time.time()
    info = base_info(rel, gloss)
    feats = None
    try:
        raw, hit = load_or_detect(video, use_cache)
        info["landmark_cache"] = "hit" if hit else "miss"
        feats, details = build_features(raw)
        info.update(details)
        info["status"] = "kept"
    except Reject as r:
        info.update(reason_code=r.code, reason=REASON_TEXT.get(r.code, r.code), detail=r.detail)
    except Exception as e:  # never kill the pool
        info.update(reason_code="EXCEPTION", reason=REASON_TEXT["EXCEPTION"],
                    detail=f"{type(e).__name__}: {e}",
                    debug_traceback=traceback.format_exc(limit=6))
    info["seconds"] = round(time.time() - t0, 2)
    return info, feats


def run_all(jobs, workers, handle):
    """Run jobs in a process pool; survive native crashes of single workers.

    A dead worker breaks the whole pool. Unfinished jobs are re-queued; a job
    that was in flight for two breaks is run alone, so a crash is blamed on the
    exact video (WORKER_CRASH) and every other video still gets processed.
    """
    if workers == 1:
        _worker_init()                      # quiet + single model set in parent
        for j in jobs:
            handle(process_video(j))
        return
    pending, suspects, strikes = list(jobs), [], Counter()
    while pending:
        done, broke = set(), False
        with ProcessPoolExecutor(max_workers=workers, initializer=_worker_init) as ex:
            futs = {ex.submit(process_video, j): j for j in pending}
            for fut in as_completed(futs):
                j = futs[fut]
                try:
                    res = fut.result()
                except BrokenProcessPool:
                    broke = True
                    continue
                except Exception as e:
                    res = (crash_info(j[1], j[2], e), None)
                done.add(j[0])
                handle(res)
        if not broke:
            break
        retry = [j for j in pending if j[0] not in done]
        pending = []
        for j in retry:
            strikes[j[0]] += 1
            (suspects if strikes[j[0]] >= 2 else pending).append(j)
    for j in suspects:
        try:
            with ProcessPoolExecutor(max_workers=1, initializer=_worker_init) as ex:
                res = ex.submit(process_video, j).result()
        except Exception as e:
            res = (crash_info(j[1], j[2], e), None)
        handle(res)


# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #
def class_name(folder: str) -> str:
    return re.sub(r'[<>:"/\\|?*]+', "_", folder.strip().upper().replace(" ", "_"))


def discover():
    if not DATASET_DIR.is_dir():
        sys.exit(f"ERROR: dataset folder not found:\n  {DATASET_DIR}")
    jobs, gloss_folders = [], defaultdict(list)
    for g in sorted(p for p in DATASET_DIR.iterdir() if p.is_dir()):
        gloss = class_name(g.name)
        gloss_folders[gloss].append(g.name)
        for v in sorted(g.rglob("*")):
            if v.is_file() and v.suffix.lower() in VIDEO_EXTS:
                jobs.append((str(v), v.relative_to(DATASET_DIR).as_posix(), gloss))
    if not jobs:
        sys.exit(f"ERROR: no videos found under {DATASET_DIR}")
    return jobs, dict(gloss_folders)


def next_run_id(root: Path) -> int:
    root.mkdir(parents=True, exist_ok=True)
    ids = [int(p.name) for p in root.iterdir() if p.is_dir() and p.name.isdigit()]
    return max(ids) + 1 if ids else 1


def fmt_time(s: float) -> str:
    s = int(max(0, s))
    return f"{s // 3600}:{s % 3600 // 60:02d}:{s % 60:02d}" if s >= 3600 else f"{s // 60}:{s % 60:02d}"


def main():
    global MAX_FRAME_WIDTH
    ap = argparse.ArgumentParser(description="Extract (64, 98) sign features from ISL videos.")
    ap.add_argument("--workers", type=int, default=None,
                    help=f"worker processes (default {DEFAULT_MAX_WORKERS})")
    ap.add_argument("--no-cache", action="store_true", help="ignore the landmark cache")
    ap.add_argument("--width", type=int, default=MAX_FRAME_WIDTH,
                    help="max detection frame width in px (default 960)")
    args = ap.parse_args()
    MAX_FRAME_WIDTH = int(args.width)

    try:
        import cv2  # noqa: F401
        import mediapipe  # noqa: F401
    except ImportError as e:
        sys.exit(f"ERROR: missing package ({e}). Install:  py -m pip install opencv-python mediapipe numpy")

    videos, gloss_folders = discover()
    collisions = {g: f for g, f in gloss_folders.items() if len(f) > 1}
    env_workers = int(os.getenv("EXTRACT_WORKERS", "0") or 0)
    workers = args.workers or env_workers or DEFAULT_MAX_WORKERS
    workers = max(1, min(workers, len(videos)))

    run_id = next_run_id(FEATURES_ROOT)
    out_dir = FEATURES_ROOT / str(run_id)
    out_dir.mkdir(parents=True, exist_ok=False)

    print(f"Dataset : {DATASET_DIR}")
    print(f"Videos  : {len(videos)} in {len(gloss_folders)} glosses | workers: {workers} | "
          f"cache: {'off' if args.no_cache else 'on'} | width <= {MAX_FRAME_WIDTH}")
    for g, f in collisions.items():
        print(f"WARNING : folders {f} all map to class {g} (merged)")
    print(f"Output  : {out_dir}  (features id {run_id})\n")

    jobs = [(v, rel, g, not args.no_cache) for v, rel, g in videos]
    results = []
    counts = Counter()
    recent = deque(maxlen=60)          # completion times -> stable rate/ETA
    t0 = time.time()

    def handle(res):
        results.append(res)
        counts[res[0]["status"]] += 1
        done = len(jobs) and len(results)
        now = time.time()
        recent.append(now)
        if len(recent) > 1:
            rate = (len(recent) - 1) / (recent[-1] - recent[0])
        else:
            rate = done / max(now - t0, 1e-6)
        eta = (len(jobs) - done) / rate if rate > 0 else 0.0
        sys.stdout.write(
            f"\r[{100 * done / len(jobs):5.1f}%] {done}/{len(jobs)}  {rate:5.2f} vid/s  "
            f"ETA {fmt_time(eta)}  kept {counts['kept']}  rejected {counts['rejected']}  "
            f"elapsed {fmt_time(now - t0)}   \x1b[K")
        sys.stdout.flush()

    try:
        run_all(jobs, workers, handle)
    except KeyboardInterrupt:
        print("\nInterrupted - partial output left in", out_dir)
        sys.exit(130)
    print()

    # ---- aggregate per gloss (deterministic: sorted by relative path) ---- #
    results.sort(key=lambda r: (r[0]["gloss"], r[0]["path"].casefold()))
    per_gloss = defaultdict(list)
    for info, feats in results:
        if feats is not None:
            info["row"] = len(per_gloss[info["gloss"]])
            per_gloss[info["gloss"]].append(feats)

    class_summary = {}
    for gloss in sorted(gloss_folders):
        arrs = per_gloss.get(gloss, [])
        total = sum(1 for i, _ in results if i["gloss"] == gloss)
        shape = [len(arrs), N_FRAMES, N_FEATURES]
        if arrs:
            np.save(out_dir / f"{gloss}.npy", np.stack(arrs).astype(np.float32))
        class_summary[gloss] = dict(source_folders=gloss_folders[gloss], videos_total=total,
                                    kept=len(arrs), rejected=total - len(arrs),
                                    feature_file=f"{gloss}.npy" if arrs else None, feature_shape=shape)

    kept, rej = counts["kept"], counts["rejected"]
    reasons = Counter(i["reason_code"] for i, _ in results if i["status"] != "kept")
    report = dict(
        id=run_id,
        created=datetime.now().isoformat(timespec="seconds"),
        dataset=str(DATASET_DIR),
        elapsed_s=round(time.time() - t0, 1),
        summary=dict(videos_total=len(results), kept=kept, rejected=rej,
                     classes_total=len(gloss_folders),
                     classes_with_data=sum(1 for v in class_summary.values() if v["kept"]),
                     cache_hits=sum(1 for i, _ in results if i["landmark_cache"] == "hit"),
                     kept_unclosed_spans=sum(1 for i, _ in results
                                             if i["status"] == "kept" and not i.get("span_closed", True)),
                     kept_multi_span_videos=sum(1 for i, _ in results
                                                if i["status"] == "kept" and i.get("span_count", 1) > 1),
                     rejection_reason_counts=dict(sorted(reasons.items()))),
        gloss_collisions=collisions,
        configuration=dict(
            n_frames=N_FRAMES, n_features=N_FEATURES, workers=workers, max_gap=MAX_GAP,
            vis_min=VIS_MIN, hand_margin_shoulder_widths=HAND_MARGIN_SW,
            rest_shoulder_factor=REST_SHOULDER_FACTOR, trigger_frames=TRIGGER_FRAMES,
            pre_roll=PRE_ROLL, end_frames=END_FRAMES, keep_tail=KEEP_TAIL,
            multi_span=MULTI_SPAN, require_closed_span=REQUIRE_CLOSED_SPAN,
            max_frame_width=MAX_FRAME_WIDTH, cache_version=cache_version(),
        ),
        features_shape=["N", N_FRAMES, N_FEATURES],
        feature_layout=layout_offsets(),
        classes=class_summary,
        videos=[i for i, _ in results],
    )
    with open(out_dir / "extract_report.json", "w", encoding="utf-8") as f:
        json.dump(report, f, indent=2, ensure_ascii=False)

    print(f"Extraction complete | kept {kept} / {len(results)} | "
          f"{report['summary']['classes_with_data']}/{len(gloss_folders)} classes with data | "
          f"{report['elapsed_s']}s | cache hits {report['summary']['cache_hits']}")
    if reasons:
        print("Rejection reasons:")
        for k, v in reasons.most_common():
            print(f"  {k}: {v}  ({REASON_TEXT.get(k, '')})")
    empty = [g for g, v in class_summary.items() if v["kept"] == 0]
    if empty:
        print(f"WARNING: {len(empty)} glosses have no usable video: {', '.join(empty[:10])}"
              f"{' ...' if len(empty) > 10 else ''}")
    print(f"Features id : {run_id}\nReport      : {out_dir / 'extract_report.json'}")


if __name__ == "__main__":
    main()
```

---

# FILE: `model_training_zone/train.py`

```python
#!/usr/bin/env python3
"""
train.py - ISL sign recognition: train BiLSTM+attention, evaluate, export ONNX.

    py train.py

Reads  model_training_zone/dataset_train/features/<id>/<GLOSS>.npy  (N, 64, 98)
(newest numeric id, or pin FEATURES_ID below) and writes

    models/onnx_models/<model_id>/
        sign_daily_lstm.onnx        input "sequence" (batch, 64, 98) RAW -> logits
        sign_daily_classes.json     gloss names in output order
        daily_report.json           best val acc, top-3, per-class P/R/F1, ONNX diff
        confusion_matrix.json       validation confusion matrix
        training_data/features/    copied per-gloss training clips and extraction report
        avatar/                     (filled later by avatar_extract.py)

Compatible with extract.py conventions:
  * index 0 = person's LEFT hand, 1 = right
  * shoulder box: y-axis up, z towards camera, unit = shoulder width
  * feature layout imported from extract.layout_offsets() and asserted here

Feature standardisation (train mean/std) and the "hand not in use -> zeros"
gating are baked INTO the network as buffers, so live inference feeds raw 98s.

The model is exported to a staging folder and moved to its final id folder
only if PyTorch and ONNX Runtime agree (max |logit diff| < 1e-3).

Needs:  py -m pip install torch onnx onnxruntime numpy
"""
from __future__ import annotations

import json
import math
import os
import shutil
import sys
import time
from datetime import datetime
from pathlib import Path

import numpy as np

try:
    import torch
    import torch.nn as nn
    from torch.utils.data import DataLoader, Dataset
except ImportError:
    sys.exit("ERROR: PyTorch missing.  py -m pip install torch onnx onnxruntime")

from extract import FEATURES_ROOT, N_FEATURES, N_FRAMES, TRAIN_ZONE, layout_offsets

# --------------------------------------------------------------------------- #
# CONFIG
# --------------------------------------------------------------------------- #
FEATURES_ID = None            # e.g. 3 to pin a features id; None = newest

HIDDEN, LAYERS, DROPOUT = 128, 2, 0.3
LR, WEIGHT_DECAY = 2e-3, 1e-2
BATCH_SIZE, MAX_EPOCHS = 32, 15
LABEL_SMOOTHING, GRAD_CLIP = 0.1, 1.0
EARLY_STOP = 10               # epochs without validation improvement
VAL_FRACTION, VAL_MIN = 0.20, 2
SEED = 42

AUG_COPIES = 4                # fresh augmented copies per training video/epoch
AUG_NOISE_STD = 0.01
AUG_CROP_MAX = 0.10           # temporal crop: trim 0-10 % frames each end
AUG_ROT_DEG = 8.0             # in-plane rotation of shoulder-box x,y
AUG_SCALE = (0.95, 1.05)      # shoulder-width / camera-distance jitter

ONNX_OPSET, ONNX_TOL = 17, 1e-3

MODELS_ROOT = TRAIN_ZONE.parent / "models" / "onnx_models"

# --------------------------------------------------------------------------- #
# Feature layout (asserted against extract.py)
# --------------------------------------------------------------------------- #
COL_HS, COL_PD, COL_WP, COL_EL, COL_WF, COL_HEAD, COL_FLAG, COL_DUR = \
    0, 66, 78, 82, 86, 92, 95, 97
_LO = layout_offsets()
assert [_LO[k][0] for k in ("handshape", "palm_dir_normal", "wrist_pos", "elbows",
                            "wrist_face_dist", "head", "hand_flags", "duration")] == \
       [COL_HS, COL_PD, COL_WP, COL_EL, COL_WF, COL_HEAD, COL_FLAG, COL_DUR], \
       "feature layout mismatch with extract.py"

LEFT_COLS = list(range(0, 33)) + list(range(66, 72)) + [78, 79] + list(range(86, 89))
RIGHT_COLS = list(range(33, 66)) + list(range(72, 78)) + [80, 81] + list(range(89, 92))
POS_COLS = list(range(COL_WP, COL_WF + 6)) + [COL_HEAD, COL_HEAD + 1]
NOISE_COLS = list(range(COL_HS, COL_HS + 66)) + POS_COLS      # position numbers
FLAG_COLS = [COL_FLAG, COL_FLAG + 1]

_ROT_PAIRS = ([(COL_PD + 6 * h + 3 * k, COL_PD + 6 * h + 3 * k + 1)
               for h in (0, 1) for k in (0, 1)]
              + [(COL_WP, COL_WP + 1), (COL_WP + 2, COL_WP + 3),
                 (COL_EL, COL_EL + 1), (COL_EL + 2, COL_EL + 3),
                 (COL_HEAD, COL_HEAD + 1)])


def gate_parts():
    """flags (..,2) @ M + base -> per-column multiplier (unused hand -> 0)."""
    M = np.zeros((2, N_FEATURES), np.float32)
    M[0, LEFT_COLS] = 1.0
    M[1, RIGHT_COLS] = 1.0
    base = np.ones(N_FEATURES, np.float32)
    base[LEFT_COLS + RIGHT_COLS] = 0.0
    return M, base


_GATE_M, _GATE_BASE = gate_parts()


# --------------------------------------------------------------------------- #
# Data
# --------------------------------------------------------------------------- #
def find_features_dir() -> Path:
    if not FEATURES_ROOT.is_dir():
        sys.exit(f"ERROR: features folder not found: {FEATURES_ROOT}\nRun  py extract.py  first.")
    if FEATURES_ID is not None:
        d = FEATURES_ROOT / str(FEATURES_ID)
        if not d.is_dir():
            sys.exit(f"ERROR: FEATURES_ID {FEATURES_ID} not found in {FEATURES_ROOT}")
        return d
    numeric = [p for p in FEATURES_ROOT.iterdir() if p.is_dir() and p.name.isdigit()]
    if numeric:
        return max(numeric, key=lambda p: int(p.name))
    anyd = [p for p in FEATURES_ROOT.iterdir() if p.is_dir()]
    if not anyd:
        sys.exit(f"ERROR: no feature runs in {FEATURES_ROOT}. Run  py extract.py  first.")
    return max(anyd, key=lambda p: p.stat().st_mtime)


def load_features(fdir: Path):
    classes, arrays = [], []
    for f in sorted(fdir.glob("*.npy"), key=lambda p: p.stem):
        a = np.load(f)
        if a.ndim != 3 or a.shape[1:] != (N_FRAMES, N_FEATURES):
            sys.exit(f"ERROR: {f.name} has shape {a.shape}, expected (N, {N_FRAMES}, {N_FEATURES})")
        if len(a) == 0:
            continue
        good = np.isfinite(a).all(axis=(1, 2))
        if not good.all():
            print(f"WARNING: {f.name}: dropped {int((~good).sum())} non-finite clip(s)")
            a = a[good]
            if len(a) == 0:
                continue
        classes.append(f.stem)
        arrays.append(a.astype(np.float32))
    if len(classes) < 2:
        sys.exit(f"ERROR: need at least 2 classes with data in {fdir}, found {len(classes)}")
    return classes, arrays


def split_by_video(classes, arrays, rng):
    """Per gloss: 20 % of videos (target min 2) held out. Split by video."""
    Xtr, ytr, Xva, yva = [], [], [], []
    val_rows, warns = {}, []
    for c, a in enumerate(arrays):
        n = len(a)
        order = rng.permutation(n)
        n_val = max(VAL_MIN, int(round(VAL_FRACTION * n)))
        n_val = min(n_val, n - 1) if n >= 2 else 0
        if n < VAL_MIN + 1:
            warns.append(f"{classes[c]}: only {n} video(s) - validation uses {n_val}")
        v, t = order[:n_val], order[n_val:]
        Xtr.append(a[t]); ytr += [c] * len(t)
        if len(v):
            Xva.append(a[v]); yva += [c] * len(v)
        val_rows[c] = sorted(int(i) for i in v)
    Xtr = np.concatenate(Xtr)
    Xva = (np.concatenate(Xva) if Xva else np.zeros((0, N_FRAMES, N_FEATURES), np.float32))
    return Xtr, np.array(ytr, np.int64), Xva, np.array(yva, np.int64), val_rows, warns


def compute_norm_stats(Xtr: np.ndarray):
    """Mean/std per column from training videos; hand columns use in-use frames only."""
    flat = Xtr.reshape(-1, N_FEATURES).astype(np.float64)
    use_l = flat[:, COL_FLAG] > 0.5
    use_r = flat[:, COL_FLAG + 1] > 0.5
    left, right = set(LEFT_COLS), set(RIGHT_COLS)
    mean, std = np.zeros(N_FEATURES), np.ones(N_FEATURES)
    for c in range(N_FEATURES):
        if c in FLAG_COLS:
            continue
        sel = use_l if c in left else use_r if c in right else slice(None)
        v = flat[sel, c]
        if v.size > 1:
            mean[c] = v.mean()
            s = v.std()
            std[c] = s if s > 1e-4 else 1.0
    return mean.astype(np.float32), std.astype(np.float32)


# --------------------------------------------------------------------------- #
# Augmentation (numeric groups only; flags and duration never touched)
# --------------------------------------------------------------------------- #
def augment(x: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    x = x.copy()
    flags = x[:, COL_FLAG:COL_FLAG + 2].copy()

    # 1. temporal crop / speed: trim 0-10 % frames each end, resample back to 64
    a = int(rng.uniform(0, AUG_CROP_MAX) * N_FRAMES)
    b = int(rng.uniform(0, AUG_CROP_MAX) * N_FRAMES)
    idx = np.rint(np.linspace(a, N_FRAMES - 1 - b, N_FRAMES)).astype(int)
    x, flags = x[idx], flags[idx]

    # 2. in-plane rotation of shoulder-box x,y vectors (y-up convention)
    th = math.radians(rng.uniform(-AUG_ROT_DEG, AUG_ROT_DEG))
    c, s = math.cos(th), math.sin(th)
    for i, j in _ROT_PAIRS:
        xi, yj = x[:, i].copy(), x[:, j].copy()
        x[:, i] = c * xi - s * yj
        x[:, j] = s * xi + c * yj
    x[:, COL_HEAD + 2] -= th                      # head angle from vertical

    # 3. scale jitter (camera distance) on width-normalised positions/distances
    x[:, POS_COLS] *= rng.uniform(*AUG_SCALE)

    # 4. gaussian noise on position numbers, never on an unused hand's zeros
    gate = flags @ _GATE_M + _GATE_BASE
    noise = rng.normal(0.0, AUG_NOISE_STD, (N_FRAMES, len(NOISE_COLS))).astype(np.float32)
    x[:, NOISE_COLS] += noise * gate[:, NOISE_COLS]
    return x


class SignDataset(Dataset):
    """Every training video once as-is + AUG_COPIES fresh augmented copies."""

    def __init__(self, X, y, copies=0, seed=0):
        self.X, self.y, self.copies = X, y, copies
        self.rng = np.random.default_rng(seed)

    def __len__(self):
        return len(self.X) * (1 + self.copies)

    def __getitem__(self, i):
        v, k = i % len(self.X), i // len(self.X)
        x = self.X[v] if k == 0 else augment(self.X[v], self.rng)
        return torch.from_numpy(np.ascontiguousarray(x, np.float32)), int(self.y[v])


# --------------------------------------------------------------------------- #
# Model: raw (B,64,98) -> standardise+gate -> BiLSTM -> LayerNorm -> attention
# --------------------------------------------------------------------------- #
class SignNet(nn.Module):
    def __init__(self, n_classes, mean, std):
        super().__init__()
        self.register_buffer("mean", torch.from_numpy(mean))
        self.register_buffer("std", torch.from_numpy(std))
        self.register_buffer("gate_m", torch.from_numpy(_GATE_M))
        self.register_buffer("gate_base", torch.from_numpy(_GATE_BASE))
        self.lstm = nn.LSTM(N_FEATURES, HIDDEN, num_layers=LAYERS, batch_first=True,
                            bidirectional=True, dropout=DROPOUT)
        self.norm = nn.LayerNorm(2 * HIDDEN)
        self.attn = nn.Sequential(nn.Linear(2 * HIDDEN, HIDDEN), nn.Tanh(),
                                  nn.Linear(HIDDEN, 1))
        self.drop = nn.Dropout(DROPOUT)
        self.fc = nn.Linear(2 * HIDDEN, n_classes)

    def forward(self, x):
        flags = x[:, :, COL_FLAG:COL_FLAG + 2]                 # raw 0/1 hand flags
        gate = flags @ self.gate_m + self.gate_base            # zero unused hands
        h = ((x - self.mean) / self.std) * gate
        out, _ = self.lstm(h)
        out = self.norm(out)
        valid = flags.sum(-1) > 0.5                            # attend active frames
        any_valid = valid.float().sum(1, keepdim=True) > 0.5
        mask = valid | ~any_valid
        scores = self.attn(out).squeeze(-1).masked_fill(~mask, -1e9)
        w = torch.softmax(scores, dim=1).unsqueeze(-1)
        ctx = (out * w).sum(1)
        return self.fc(self.drop(ctx))


# --------------------------------------------------------------------------- #
# Train / evaluate
# --------------------------------------------------------------------------- #
@torch.no_grad()
def predict_logits(model, X, device, bs=128):
    model.eval()
    outs = [model(torch.from_numpy(X[i:i + bs]).to(device)).cpu()
            for i in range(0, len(X), bs)]
    return torch.cat(outs).numpy() if outs else np.zeros((0, 0), np.float32)


def metrics_from_logits(logits, y, n_classes):
    pred = logits.argmax(1)
    loss = float(nn.functional.cross_entropy(torch.from_numpy(logits), torch.from_numpy(y)))
    return float((pred == y).mean()), loss, pred


def confusion(y, pred, n):
    cm = np.zeros((n, n), int)
    for t, p in zip(y, pred):
        cm[t, p] += 1
    return cm


def per_class_report(cm, classes):
    tp = np.diag(cm).astype(float)
    support, predicted = cm.sum(1), cm.sum(0)
    prec = np.divide(tp, predicted, out=np.zeros_like(tp), where=predicted > 0)
    rec = np.divide(tp, support, out=np.zeros_like(tp), where=support > 0)
    f1 = np.divide(2 * prec * rec, prec + rec, out=np.zeros_like(tp), where=(prec + rec) > 0)
    rows = {c: dict(precision=round(float(prec[i]), 4), recall=round(float(rec[i]), 4),
                    f1=round(float(f1[i]), 4), support=int(support[i]))
            for i, c in enumerate(classes)}
    has = support > 0
    macro = dict(precision=round(float(prec[has].mean()), 4),
                 recall=round(float(rec[has].mean()), 4),
                 f1=round(float(f1[has].mean()), 4), classes_averaged=int(has.sum()))
    return rows, macro


def train(model, Xtr, ytr, Xva, yva, device, n_classes):
    loader = DataLoader(SignDataset(Xtr, ytr, AUG_COPIES, SEED), batch_size=BATCH_SIZE,
                        shuffle=True, num_workers=0,
                        generator=torch.Generator().manual_seed(SEED))
    opt = torch.optim.AdamW(model.parameters(), lr=LR, weight_decay=WEIGHT_DECAY)
    sched = torch.optim.lr_scheduler.OneCycleLR(opt, max_lr=LR, epochs=MAX_EPOCHS,
                                                steps_per_epoch=len(loader))
    crit = nn.CrossEntropyLoss(label_smoothing=LABEL_SMOOTHING)
    best = dict(acc=-1.0, loss=float("inf"), epoch=0, state=None)
    history, stale = [], 0

    for epoch in range(1, MAX_EPOCHS + 1):
        t0 = time.time()
        model.train()
        tl = tc = tn = 0
        for xb, yb in loader:
            xb, yb = xb.to(device), yb.to(device)
            logits = model(xb)
            loss = crit(logits, yb)
            if not torch.isfinite(loss):
                sys.exit("ERROR: training loss diverged (NaN/inf).")
            opt.zero_grad(set_to_none=True)
            loss.backward()
            nn.utils.clip_grad_norm_(model.parameters(), GRAD_CLIP)
            opt.step()
            sched.step()
            tl += float(loss) * len(yb)
            tc += int((logits.argmax(1) == yb).sum())
            tn += len(yb)
        va_acc, va_loss, _ = metrics_from_logits(predict_logits(model, Xva, device),
                                                 yva, n_classes)
        history.append(dict(epoch=epoch, train_loss=round(tl / tn, 4),
                            train_acc=round(tc / tn, 4), val_loss=round(va_loss, 4),
                            val_acc=round(va_acc, 4)))
        improved = va_acc > best["acc"] or (va_acc == best["acc"] and va_loss < best["loss"])
        if improved:
            best = dict(acc=va_acc, loss=va_loss, epoch=epoch,
                        state={k: v.detach().cpu().clone()
                               for k, v in model.state_dict().items()})
            stale = 0
        else:
            stale += 1
        print(f"epoch {epoch:2d}/{MAX_EPOCHS}  train loss {tl / tn:.4f} acc {tc / tn:.3f} | "
              f"val loss {va_loss:.4f} acc {va_acc:.3f}{'  *best*' if improved else ''}  "
              f"({time.time() - t0:.0f}s)", flush=True)
        if stale >= EARLY_STOP:
            print(f"Early stop: no improvement for {EARLY_STOP} epochs.")
            break
    return best, history


# --------------------------------------------------------------------------- #
# ONNX export + verification
# --------------------------------------------------------------------------- #
def export_onnx(model, path: Path):
    model.eval().cpu()
    dummy = torch.randn(1, N_FRAMES, N_FEATURES)
    kw = dict(input_names=["sequence"], output_names=["logits"], opset_version=ONNX_OPSET,
              dynamic_axes={"sequence": {0: "batch"}, "logits": {0: "batch"}})
    try:
        torch.onnx.export(model, dummy, str(path), dynamo=False, **kw)
    except TypeError:
        torch.onnx.export(model, dummy, str(path), **kw)      # older torch


def verify_onnx(model, path: Path, Xva: np.ndarray) -> float:
    try:
        import onnx
        import onnxruntime as ort
    except ImportError:
        sys.exit("ERROR: onnx / onnxruntime missing.  py -m pip install onnx onnxruntime")
    onnx.checker.check_model(onnx.load(str(path)))
    sess = ort.InferenceSession(str(path), providers=["CPUExecutionProvider"])
    in_name = sess.get_inputs()[0].name
    model.eval().cpu()
    with torch.no_grad():
        ref = model(torch.from_numpy(Xva)).numpy()
    got = sess.run(None, {in_name: Xva})[0]
    diff = float(np.abs(ref - got).max())
    one = sess.run(None, {in_name: Xva[:1]})[0]               # batch-1 (live path)
    return max(diff, float(np.abs(ref[:1] - one).max()))


def next_model_id() -> int:
    MODELS_ROOT.mkdir(parents=True, exist_ok=True)
    ids = [int(p.name) for p in MODELS_ROOT.iterdir() if p.is_dir() and p.name.isdigit()]
    return max(ids) + 1 if ids else 1


# --------------------------------------------------------------------------- #
# Main
# --------------------------------------------------------------------------- #
def main():
    np.random.seed(SEED)
    torch.manual_seed(SEED)
    rng = np.random.default_rng(SEED)
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")

    fdir = find_features_dir()
    classes, arrays = load_features(fdir)
    Xtr, ytr, Xva, yva, val_rows, warns = split_by_video(classes, arrays, rng)
    if len(Xva) == 0:
        sys.exit("ERROR: no validation videos - every class has a single video.")
    n_classes = len(classes)
    for w in warns:
        print("WARNING:", w)
    print(f"Features id {fdir.name} | {n_classes} classes | train {len(Xtr)} videos "
          f"(x{1 + AUG_COPIES} per epoch with augmentation) | val {len(Xva)} videos | "
          f"device {device}")

    mean, std = compute_norm_stats(Xtr)
    model = SignNet(n_classes, mean, std).to(device)
    print(f"Model: BiLSTM {LAYERS}x{HIDDEN} + LayerNorm + attention | "
          f"{sum(p.numel() for p in model.parameters()):,} parameters\n")

    t_start = time.time()
    best, history = train(model, Xtr, ytr, Xva, yva, device, n_classes)
    model.load_state_dict(best["state"])
    model.to("cpu").eval()
    print(f"\nBest epoch {best['epoch']}: val acc {best['acc']:.4f}, "
          f"val loss {best['loss']:.4f}")

    logits = predict_logits(model, Xva, "cpu")
    va_acc, va_loss, pred = metrics_from_logits(logits, yva, n_classes)
    cm = confusion(yva, pred, n_classes)
    per_class, macro = per_class_report(cm, classes)
    top3 = float(np.mean([y in np.argsort(-l)[:3] for l, y in zip(logits, yva)]))
    print(f"Validation: acc {va_acc:.4f} | top-3 {top3:.4f} | macro P {macro['precision']:.3f} "
          f"R {macro['recall']:.3f} F1 {macro['f1']:.3f}")

    # ---- staging -> verify -> deploy ---- #
    model_id = next_model_id()
    final_dir = MODELS_ROOT / str(model_id)
    staging = MODELS_ROOT / f".staging_{model_id}"
    if staging.exists():
        shutil.rmtree(staging)
    staging.mkdir(parents=True)
    onnx_path = staging / "sign_daily_lstm.onnx"
    export_onnx(model, onnx_path)
    diff = verify_onnx(model, onnx_path, Xva)
    print(f"ONNX check: max |logit diff| = {diff:.2e} (tolerance {ONNX_TOL:.0e})")
    if not diff < ONNX_TOL:
        sys.exit(f"ERROR: ONNX verification FAILED (diff {diff:.3e} >= {ONNX_TOL:.0e}). "
                 f"Nothing deployed; staging kept at {staging}")

    (staging / "sign_daily_classes.json").write_text(
        json.dumps(classes, indent=2, ensure_ascii=False), encoding="utf-8")
    (staging / "confusion_matrix.json").write_text(
        json.dumps(dict(classes=classes, rows="true", columns="predicted",
                        matrix=cm.tolist()), indent=2), encoding="utf-8")
    report = dict(
        model_id=model_id, features_id=fdir.name, features_dir=str(fdir),
        created=datetime.now().isoformat(timespec="seconds"),
        training_seconds=round(time.time() - t_start, 1), device=str(device),
        best_epoch=best["epoch"], best_val_acc=round(best["acc"], 4),
        best_val_loss=round(best["loss"], 4), val_top3_acc=round(top3, 4),
        onnx=dict(input="sequence", output="logits", input_is_raw_features=True,
                  shape=["batch", N_FRAMES, N_FEATURES], max_abs_logit_diff=diff,
                  tolerance=ONNX_TOL, opset=ONNX_OPSET),
        macro_avg=macro, per_class=per_class,
        confusion_matrix_file="confusion_matrix.json",
        data=dict(classes=n_classes, train_videos=int(len(Xtr)), val_videos=int(len(Xva)),
                  videos_per_class={c: int(len(a)) for c, a in zip(classes, arrays)},
                  val_rows={classes[c]: r for c, r in val_rows.items()}, warnings=warns),
        hyperparameters=dict(
            hidden=HIDDEN, layers=LAYERS, dropout=DROPOUT, lr=LR,
            weight_decay=WEIGHT_DECAY, batch_size=BATCH_SIZE, max_epochs=MAX_EPOCHS,
            label_smoothing=LABEL_SMOOTHING, scheduler="OneCycleLR", grad_clip=GRAD_CLIP,
            early_stop=EARLY_STOP, seed=SEED, val_fraction=VAL_FRACTION, val_min=VAL_MIN,
            augmentation=dict(copies=AUG_COPIES, noise_std=AUG_NOISE_STD,
                              crop_max=AUG_CROP_MAX, rotation_deg=AUG_ROT_DEG,
                              scale=list(AUG_SCALE))),
        history=history,
    )
    (staging / "daily_report.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    (staging / "avatar").mkdir(exist_ok=True)
    shutil.copytree(fdir, staging / "training_data" / "features")

    if final_dir.exists():
        shutil.rmtree(final_dir)
    os.replace(staging, final_dir)
    print(f"\nModel id {model_id} deployed -> {final_dir}")
    print("Next:  py avatar_extract.py")


if __name__ == "__main__":
    main()
```

---

