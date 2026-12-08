from pathlib import Path


# ============================================================
# CONFIGURATION
# ============================================================

PROJECT_ROOT = Path(__file__).resolve().parent
OUTPUT_FILE = PROJECT_ROOT / "codebase.md"

MAX_FILE_SIZE_MB = 2
MAX_FILE_SIZE = MAX_FILE_SIZE_MB * 1024 * 1024

# Curated minimum set of core production app files for technical documentation:
#   1. Backend (FastAPI server, sign recognition, DTW, NLG, STT, TTS, emotion, config)
#   2. Frontend — Sign-to-Text app (camera, holistic worker, detection rules, overlays)
#   3. Frontend — Text-to-Sign app (text/speech input, 3D avatar simulation & rigs)
#   4. Frontend — Shared config & types
#   5. Model Training Zone — extract and train scripts only
PRODUCTION_FILES = [
    # --- Backend (Production API & Engines) ---
    "backend/config.py",
    "backend/run.py",
    "backend/lan_cert.py",
    "backend/main.py",
    "backend/extract.py",
    "backend/pose.py",
    "backend/streaming.py",
    "backend/dtw_engine.py",
    "backend/landmark_protocol.py",
    "backend/emotion_engine.py",
    "backend/llm_engine.py",
    "backend/stt_engine.py",
    "backend/tts_engine.py",
    # --- Frontend: Shared Core Config & Types ---
    "frontend/src/lib/server-config.ts",
    "frontend/src/lib/constants.ts",
    "frontend/src/lib/pose.ts",
    "frontend/src/lib/threeSetup.ts",
    "frontend/src/lib/types.ts",
    # --- Frontend: Sign-to-Text Production App ---
    "frontend/src/app/sign-to-text/page.tsx",
    "frontend/src/workers/signToTextHolistic.worker.ts",
    "frontend/src/workers/imageEnhancement.ts",
    "frontend/src/lib/signDetectionRules.ts",
    "frontend/src/lib/sign_detection_config.ts",
    "frontend/src/lib/liveStore.ts",
    "frontend/src/components/camera/CameraFramingGuide.tsx",
    "frontend/src/components/camera/HolisticSkeletonOverlay.tsx",
    # --- Frontend: Text-to-Sign & 3D Avatar Production App ---
    "frontend/src/app/text-to-sign/page.tsx",
    "frontend/src/components/simulation/ContinuousSignSimulation.tsx",
    "frontend/src/components/simulation/LandmarkSimulation.tsx",
    "frontend/src/components/simulation/HeadFaceRig.tsx",
    "frontend/src/components/simulation/HandRig.tsx",
    "frontend/src/components/simulation/TorsoRig.tsx",
    "frontend/src/components/simulation/RigUtils.ts",
    "frontend/src/components/simulation/simulationConstants.ts",
    # --- Model Training Zone (Extract & Train only) ---
    "model_training_zone/extract.py",
    "model_training_zone/train.py",
]

SKIP_DIR_PARTS = {
    ".git",
    ".venv",
    "venv",
    "node_modules",
    "__pycache__",
    ".next",
    "public",
    "tests",
    "models",
    "mediapipe",
    "wasm",
    "dataset",
    "dataset_train",
    "cache",
}

SKIP_FILES = {
    "codebase.md",
    "codebase.py",
    "IMPLEMENTATION_GUIDE.md",
    "HOW_TO_RUN.md",
    "README.md",
}

INCLUDE_EXTENSIONS = {
    ".py",
    ".ts",
    ".tsx",
    ".js",
    ".jsx",
}

LANGUAGE_MAP = {
    ".py": "python",
    ".ts": "typescript",
    ".tsx": "tsx",
    ".js": "javascript",
    ".jsx": "jsx",
}


# ============================================================
# HELPERS
# ============================================================


def rel(path: Path) -> Path:
    return path.relative_to(PROJECT_ROOT)


def is_included_file(path: Path) -> bool:
    if not path.is_file():
        return False

    try:
        rel_path = rel(path)
    except ValueError:
        return False

    rel_posix = rel_path.as_posix()
    if path.name in SKIP_FILES or rel_posix in SKIP_FILES:
        return False

    if any(part in SKIP_DIR_PARTS for part in rel_path.parts[:-1]):
        return False

    if path.suffix.lower() not in INCLUDE_EXTENSIONS:
        return False

    try:
        if path.stat().st_size > MAX_FILE_SIZE:
            return False
    except OSError:
        return False

    return True


def collect_production_files() -> tuple[list[Path], list[str]]:
    """Collect the curated core production files in logical order."""
    included: list[Path] = []
    missing: list[str] = []
    seen: set[Path] = set()

    for rel_str in PRODUCTION_FILES:
        candidate = PROJECT_ROOT / rel_str
        if candidate in seen:
            continue
        if is_included_file(candidate):
            included.append(candidate)
            seen.add(candidate)
        else:
            missing.append(rel_str)

    return included, missing


def build_tree(paths: list[Path]) -> list[str]:
    """Build a compact tree containing only the included files."""
    tree_dict: dict = {}
    for p in paths:
        node = tree_dict
        for part in rel(p).parts:
            node = node.setdefault(part, {})

    lines = [PROJECT_ROOT.name]

    def walk(node: dict, prefix: str = "") -> None:
        items = sorted(node.items(), key=lambda kv: (len(kv[1]) == 0, kv[0].lower()))
        for idx, (name, child) in enumerate(items):
            last = idx == len(items) - 1
            connector = "└── " if last else "├── "
            lines.append(f"{prefix}{connector}{name}")
            if child:
                walk(child, prefix + ("    " if last else "│   "))

    walk(tree_dict)
    return lines


def read_text(path: Path) -> str:
    try:
        return path.read_text(encoding="utf-8", errors="replace")
    except Exception:
        return ""


def language_for(path: Path) -> str:
    return LANGUAGE_MAP.get(path.suffix.lower(), "text")


def write_file(md, path: Path) -> int:
    text = read_text(path)
    md.write(f"# FILE: `{rel(path).as_posix()}`\n\n")
    md.write(f"```{language_for(path)}\n")
    md.write(text)
    if not text.endswith("\n"):
        md.write("\n")
    md.write("```\n\n---\n\n")
    return len(text)


# ============================================================
# MAIN
# ============================================================


def main() -> None:
    print("Collecting core production app files...")
    included_files, missing_files = collect_production_files()
    print(f"Found {len(included_files)} core production files.")
    if missing_files:
        print(f"Warning: {len(missing_files)} configured file(s) skipped/missing:")
        for m in missing_files:
            print(f"  - {m}")

    tree = build_tree(included_files)
    total_chars = sum(len(read_text(p)) for p in included_files)

    with OUTPUT_FILE.open("w", encoding="utf-8") as md:
        md.write(f"# {PROJECT_ROOT.name} — Production Apps Codebase Context\n\n")
        md.write(
            "> Curated minimum set of core production files "
            "(backend, Sign-to-Text frontend, Text-to-Sign & 3D avatar frontend, "
            "and model training extract/train scripts) for technical documentation.\n\n"
        )
        md.write(f"**Included files:** `{len(included_files)}`  \n")
        md.write(
            f"**Total source size:** `{total_chars / 1024:.1f} KB` "
            f"(~`{total_chars // 4:,}` tokens)  \n"
        )
        md.write(f"**Maximum source file size:** `{MAX_FILE_SIZE_MB} MB`\n\n")
        md.write("---\n\n")

        md.write("# Project Structure\n\n```text\n")
        md.write("\n".join(tree))
        md.write("\n```\n\n---\n\n")

        md.write("# Included Files\n\n")
        for path in included_files:
            md.write(f"- `{rel(path).as_posix()}`\n")
        md.write("\n---\n\n")

        md.write("# Source Files\n\n")
        for index, path in enumerate(included_files, start=1):
            print(f"  [{index}/{len(included_files)}] {rel(path).as_posix()}")
            write_file(md, path)

    print()
    print("=" * 60)
    print("PRODUCTION CODEBASE CREATED")
    print("=" * 60)
    print(f"Output         : {OUTPUT_FILE}")
    print(f"Included files : {len(included_files)}")
    print(f"Total size     : {total_chars / 1024:.1f} KB (~{total_chars // 4:,} tokens)")
    print("=" * 60)


if __name__ == "__main__":
    main()
