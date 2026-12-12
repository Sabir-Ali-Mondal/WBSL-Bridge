"""
backend/tts_engine.py
Centralised TTS router for Standard (BanglaTTS / Edge TTS) and ElevenLabs Premium TTS.

- Standard TTS (Normal Bengali TTS, Direct Gloss Reader, Simple Gloss Reader):
  Controlled by `TTS_MODE` environment variable:
    - `local` (default / unset): BanglaTTS only.
    - `online`: Edge TTS only.
  Never automatically falls back between engines.
- ElevenLabs Premium: Uses eleven_v3 model, preserving emotion/audio tags (e.g. [excited], [sad], [whispers]).
  Independent of `TTS_MODE` and never automatically falls back on failure.
"""

import asyncio
import json
import os
from pathlib import Path
import re
import subprocess
import sys
import threading
import unicodedata
import uuid

from dotenv import load_dotenv

ROOT_DIR = Path(__file__).resolve().parent.parent
load_dotenv(ROOT_DIR / ".env", override=False)

TTS_DIR = Path(__file__).resolve().parent / "tts_output"
TTS_DIR.mkdir(exist_ok=True)

GLOSS_STOCK_FILENAME = "en-to-bn-stock.json"
ACTIVE_MODEL_JSON_PATH = ROOT_DIR / "models" / "active_model.json"
VALID_TTS_MODES = ("local", "online")

_translation_lock = threading.Lock()
_translation_cache: dict[str, str] | None = None
_translation_cache_path: Path | None = None
_translation_cache_mtime_ns: int | None = None

_banglatts_lock = threading.Lock()
_banglatts_cls: type | None = None
_banglatts_instance = None

_tts_io_lock = threading.Lock()

# Free mode Bengali voices: voice_id -> (label, edge-tts voice)
VOICES_FREE = {
    "1": ("Female · Nabanita", "bn-BD-NabanitaNeural"),
    "2": ("Male · Pradeep", "bn-BD-PradeepNeural"),
}

# Free mode English voices (used for untranslated English glosses): voice_id -> (label, edge-tts voice)
VOICES_FREE_ENGLISH = {
    "1": ("Female · Neerja", "en-IN-NeerjaNeural"),
    "2": ("Male · Prabhat", "en-IN-PrabhatNeural"),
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


def get_tts_mode() -> str:
    """Resolve and validate TTS_MODE from environment ('local' default or 'online')."""
    raw = os.getenv("TTS_MODE")
    if raw is None or not raw.strip():
        return "local"
    mode = raw.strip().lower()
    if mode not in VALID_TTS_MODES:
        raise ValueError(
            f"Invalid TTS_MODE {raw!r}. Expected 'local' (BanglaTTS) or 'online' (Edge TTS)."
        )
    return mode


def normalize_gloss_key(gloss: str) -> str:
    """Normalize a sign gloss for exact whole-gloss dictionary matching."""
    return re.sub(r"[\s_-]+", "_", (gloss or "").strip()).upper()


def get_active_translation_path() -> Path | None:
    """Resolve `en-to-bn-stock.json` inside the active model folder."""
    if not ACTIVE_MODEL_JSON_PATH.is_file():
        return None
    try:
        meta = json.loads(ACTIVE_MODEL_JSON_PATH.read_text(encoding="utf-8"))
    except Exception:
        return None
    if not isinstance(meta, dict):
        return None

    model_path = meta.get("path")
    if isinstance(model_path, str) and model_path.strip():
        candidate = Path(model_path).parent / GLOSS_STOCK_FILENAME
        if candidate.parent.is_dir():
            return candidate

    run = meta.get("run")
    if isinstance(run, str) and run.strip():
        candidate = ROOT_DIR / "models" / run.strip().strip("/\\") / GLOSS_STOCK_FILENAME
        if candidate.parent.is_dir():
            return candidate

    return None


def load_gloss_translations(
    path: Path | None = None,
    *,
    force_reload: bool = False,
) -> dict[str, str]:
    """Load and cache the gloss-to-Bengali dictionary from the active model's en-to-bn-stock.json.

    Reuses the in-memory cache while the resolved file path and mtime are unchanged,
    so manual additions/removals in `en-to-bn-stock.json` or model switches take effect
    automatically without re-parsing on every lookup.
    """
    global _translation_cache, _translation_cache_path, _translation_cache_mtime_ns

    target = Path(path) if path is not None else get_active_translation_path()
    with _translation_lock:
        if target is None or not target.is_file():
            _translation_cache = {}
            _translation_cache_path = target
            _translation_cache_mtime_ns = None
            return _translation_cache

        try:
            mtime_ns = target.stat().st_mtime_ns
        except OSError:
            _translation_cache = {}
            _translation_cache_path = target
            _translation_cache_mtime_ns = None
            return _translation_cache

        if (
            not force_reload
            and _translation_cache is not None
            and _translation_cache_path == target
            and _translation_cache_mtime_ns == mtime_ns
        ):
            return _translation_cache

        loaded: dict[str, str] = {}
        try:
            raw_text = target.read_text(encoding="utf-8-sig").strip()
            if raw_text:
                raw_data = json.loads(raw_text)
                if isinstance(raw_data, dict):
                    for raw_key, raw_val in raw_data.items():
                        if not isinstance(raw_key, str) or not isinstance(raw_val, str):
                            continue
                        norm_key = normalize_gloss_key(raw_key)
                        clean_val = raw_val.strip()
                        if norm_key and clean_val:
                            loaded[norm_key] = clean_val
                else:
                    print(f"[TTS Stock] Expected JSON object in {target}; treating as empty.")
        except Exception as exc:
            print(f"[TTS Stock] Failed to parse {target}: {exc}; treating as empty.")

        _translation_cache = loaded
        _translation_cache_path = target
        _translation_cache_mtime_ns = mtime_ns
        return _translation_cache


def translate_gloss(gloss: str, *, path: Path | None = None) -> tuple[str, bool]:
    """Look up an exact normalized whole gloss in the cached translation dictionary.

    Returns (bengali_text, True) if found, or (original_gloss, False) unchanged if missing.
    """
    norm_key = normalize_gloss_key(gloss)
    if not norm_key:
        return gloss, False

    dictionary = load_gloss_translations(path=path)
    translated = dictionary.get(norm_key)
    if translated is not None:
        return translated, True
    return gloss, False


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


def _is_bengali_text(text: str) -> bool:
    """Return True if text contains Bengali script characters."""
    return any("\u0980" <= ch <= "\u09FF" for ch in (text or ""))


def _clean_english_text(text: str) -> str:
    """Normalize English gloss text (e.g. WHAT_IS_YOUR_NAME -> what is your name) for natural TTS."""
    cleaned = _strip_emotion_tags(text)
    cleaned = re.sub(r"[_-]+", " ", cleaned)
    cleaned = re.sub(r"\s+", " ", cleaned).strip()
    # Prevent TTS engines from spelling ALL-CAPS words like TEA or KEY letter-by-letter
    if cleaned and cleaned == cleaned.upper():
        cleaned = cleaned.lower()
    return cleaned


def get_elevenlabs_api_key() -> str | None:
    return os.getenv("ELEVENLABS_API_KEY") or os.getenv("ElevenLabs_API_KEY")


def is_elevenlabs_configured() -> bool:
    key = get_elevenlabs_api_key()
    return bool(key and key.strip())


def _get_banglatts_instance():
    """Return a cached BanglaTTS instance for the current BanglaTTS class."""
    global _banglatts_cls, _banglatts_instance
    from banglatts import BanglaTTS

    if _banglatts_instance is None or _banglatts_cls is not BanglaTTS:
        _banglatts_instance = BanglaTTS()
        _banglatts_cls = BanglaTTS
    return _banglatts_instance


def _speak_edgetts(
    spoken_text: str,
    out_name: str,
    clean_voice_id: str,
    label: str,
    edge_voice: str,
) -> dict:
    """Synthesize speech using Edge TTS only (no fallback)."""
    output_base = str(TTS_DIR / out_name)
    audio_path = output_base + ".mp3"
    try:
        import edge_tts

        async def _generate():
            communicate = edge_tts.Communicate(spoken_text, edge_voice)
            await communicate.save(audio_path)

        with _tts_io_lock:
            asyncio.run(_generate())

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
        print(f"[TTS Online/Edge] edge-tts failed: {e}")
        return {
            "audio_url": None,
            "engine": "edge-tts",
            "duration_ms": 0,
            "voice": label,
            "voice_id": clean_voice_id,
            "status": "tts_unavailable",
            "error": f"Edge TTS failed: {e}",
        }


def _speak_banglatts(
    spoken_text: str,
    out_name: str,
    clean_voice_id: str,
    label: str,
) -> dict:
    """Synthesize speech using offline BanglaTTS only (no fallback)."""
    output_base = str(TTS_DIR / out_name)
    wav_path = output_base + ".wav"
    try:
        clean = _clean_banglatts_text(spoken_text)
        if not clean:
            raise ValueError("No speakable text remains after normalization.")

        with _banglatts_lock, _tts_io_lock:
            tts = _get_banglatts_instance()
            path = tts(
                clean,
                voice=BANGLATTS_VOICE.get(clean_voice_id, "female"),
                filename=wav_path,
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
        print(f"[TTS Local/BanglaTTS] BanglaTTS failed: {e}")
        return {
            "audio_url": None,
            "engine": "banglatts",
            "duration_ms": 0,
            "voice": label,
            "voice_id": clean_voice_id,
            "status": "tts_unavailable",
            "error": f"BanglaTTS failed: {e}",
        }


def _speak_local_english(
    spoken_text: str,
    out_name: str,
    clean_voice_id: str,
    label: str,
) -> dict:
    """Synthesize English speech offline using native local speech synthesis (no online fallback)."""
    wav_path = str(TTS_DIR / f"{out_name}.wav")
    try:
        clean = _clean_english_text(spoken_text)
        if not clean:
            raise ValueError("No speakable English text remains after normalization.")

        if sys.platform != "win32":
            raise RuntimeError("Offline local English TTS requires Windows System.Speech.")

        gender = "Male" if clean_voice_id == "2" else "Female"
        ps_script = (
            "Add-Type -AssemblyName System.Speech; "
            "$s = New-Object System.Speech.Synthesis.SpeechSynthesizer; "
            f"$s.SelectVoiceByHints([System.Speech.Synthesis.VoiceGender]::{gender}); "
            "$s.SetOutputToWaveFile($env:WBSL_TTS_WAV); "
            "$s.Speak($env:WBSL_TTS_TEXT); "
            "$s.Dispose()"
        )
        env = os.environ.copy()
        env["WBSL_TTS_WAV"] = wav_path
        env["WBSL_TTS_TEXT"] = clean

        with _tts_io_lock:
            proc = subprocess.run(
                ["powershell", "-NoProfile", "-NonInteractive", "-Command", ps_script],
                env=env,
                capture_output=True,
                text=True,
                timeout=20,
            )
        if proc.returncode != 0 or not Path(wav_path).is_file():
            detail = (proc.stderr or proc.stdout or "Unknown System.Speech error").strip()
            raise RuntimeError(detail)

        duration_ms = 0
        try:
            from mutagen import File as AudioFile
            audio = AudioFile(wav_path)
            duration_ms = int(audio.info.length * 1000)
        except Exception:
            duration_ms = len(clean.split()) * 450

        return {
            "audio_url": f"/api/tts/audio/{out_name}.wav",
            "engine": "local-english",
            "duration_ms": duration_ms,
            "voice": f"{label} (English)",
            "voice_id": clean_voice_id,
            "status": "success",
        }
    except Exception as e:
        print(f"[TTS Local/English] Offline English TTS failed: {e}")
        return {
            "audio_url": None,
            "engine": "local-english",
            "duration_ms": 0,
            "voice": label,
            "voice_id": clean_voice_id,
            "status": "tts_unavailable",
            "error": f"Local English TTS failed: {e}",
        }


def _prune_old_standard_files(keep: int = 20) -> None:
    """Keep only the most recent generated standard TTS files to bound disk usage."""
    try:
        candidates = sorted(
            (
                p
                for p in TTS_DIR.iterdir()
                if p.is_file() and "_free_v" in p.stem and p.suffix in {".wav", ".mp3"}
            ),
            key=lambda p: p.stat().st_mtime,
            reverse=True,
        )
        for old_file in candidates[keep:]:
            old_file.unlink(missing_ok=True)
    except Exception:
        pass


def _resolve_voice_slot(voice_id: str) -> str:
    """Normalize centralized voice selection ('female'/'1' -> '1', 'male'/'2' -> '2')."""
    raw = str(voice_id or "1").strip().lower()
    if raw in ("2", "eleven_2", "male"):
        return "2"
    return "1"


def speak_free(text: str, output_name: str = "bengali_speech", voice_id: str = "1") -> dict:
    """
    Centralised router for Standard (free) TTS controlled by TTS_MODE:
      - 'local' (default): BanglaTTS only.
      - 'online': Edge TTS only.
    Never falls back between engines or calls ElevenLabs.
    """
    clean_voice_id = _resolve_voice_slot(voice_id)
    label, edge_voice = VOICES_FREE.get(clean_voice_id, VOICES_FREE["1"])

    try:
        mode = get_tts_mode()
    except ValueError as exc:
        return {
            "audio_url": None,
            "engine": "invalid",
            "duration_ms": 0,
            "voice": label,
            "voice_id": clean_voice_id,
            "status": "config_error",
            "error": str(exc),
        }

    out_name = f"{output_name}_free_v{clean_voice_id}_{uuid.uuid4().hex[:8]}"
    spoken_text = _strip_emotion_tags(text) or text
    is_bengali = _is_bengali_text(spoken_text)

    if mode == "local":
        if is_bengali:
            result = _speak_banglatts(spoken_text, out_name, clean_voice_id, label)
        else:
            result = _speak_local_english(spoken_text, out_name, clean_voice_id, label)
    else:
        if is_bengali:
            result = _speak_edgetts(spoken_text, out_name, clean_voice_id, label, edge_voice)
        else:
            en_label, en_voice = VOICES_FREE_ENGLISH.get(clean_voice_id, VOICES_FREE_ENGLISH["1"])
            en_text = _clean_english_text(spoken_text) or spoken_text
            result = _speak_edgetts(en_text, out_name, clean_voice_id, en_label, en_voice)

    _prune_old_standard_files()
    return result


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

    # Resolve voice (supports centralized 'female'/'male' as well as '1'/'2' and 'eleven_1'/'eleven_2')
    vid_str = str(voice_id or "1").strip()
    vid_lower = vid_str.lower()
    if vid_str in VOICES_ELEVENLABS:
        label, eleven_voice = VOICES_ELEVENLABS[vid_str]
    elif vid_lower in ("2", "male"):
        label, eleven_voice = VOICES_ELEVENLABS["eleven_2"]
        vid_str = "eleven_2"
    elif vid_lower in ("1", "female"):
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
    *,
    is_gloss: bool = False,
    translation_path: Path | None = None,
) -> dict:
    """
    Central TTS router for standard (BanglaTTS / Edge TTS) and ElevenLabs Premium TTS.
    - engine='elevenlabs': ElevenLabs Premium with emotion tag support (independent of TTS_MODE).
    - all standard engines: Routed via TTS_MODE ('local' -> BanglaTTS, 'online' -> Edge TTS).
      When is_gloss=True, performs exact whole-gloss lookup in cached en-to-bn-stock.json first.
    """
    clean_engine = (engine or "free").strip().lower()

    if clean_engine == "elevenlabs":
        return speak_elevenlabs(text, output_name=output_name, voice_id=voice_id)

    if is_gloss:
        spoken_text, translated = translate_gloss(text, path=translation_path)
    else:
        spoken_text, translated = text, False

    result = speak_free(spoken_text, output_name=output_name, voice_id=voice_id)
    if is_gloss:
        result["original_gloss"] = text
        result["resolved_text"] = spoken_text
        result["translated"] = translated
    return result


def speak_gloss(
    gloss: str,
    output_name: str = "gloss_speech",
    voice_id: str = "1",
    engine: str = "free",
    *,
    translation_path: Path | None = None,
) -> dict:
    """Speak a sign gloss via cached en-to-bn-stock.json lookup and the central TTS router."""
    return speak(
        gloss,
        output_name=output_name,
        voice_id=voice_id,
        engine=engine,
        is_gloss=True,
        translation_path=translation_path,
    )