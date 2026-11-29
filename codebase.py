from pathlib import Path
import subprocess


# ============================================================
# CONFIGURATION
# ============================================================

PROJECT_ROOT = Path(__file__).resolve().parent
OUTPUT_FILE = PROJECT_ROOT / "codebase.md"

MAX_FILE_SIZE_MB = 2
MAX_FILE_SIZE = MAX_FILE_SIZE_MB * 1024 * 1024

# Fallback list if git working tree is clean
SIGN_TO_TEXT_FILES = [
    "backend/dtw_engine.py",
    "backend/extract.py",
    "backend/main.py",
    "backend/streaming.py",
    "frontend/src/app/sign-to-text/page.tsx",
    "frontend/src/components/camera/CameraFramingGuide.tsx",
    "frontend/src/components/camera/FramingWarningArea.tsx",
    "frontend/src/components/camera/HolisticSkeletonOverlay.tsx",
    "frontend/src/components/camera/V2DebugPanel.tsx",
    "frontend/src/lib/liveStore.ts",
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
    "model_training_zone",
    "models",
    "mediapipe",
    "wasm",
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


def is_included_sign_to_text_file(path: Path) -> bool:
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


def git_changed_files() -> list[Path]:
    """Collect modified and untracked files using `git status --porcelain -uall`."""
    try:
        out = subprocess.check_output(
            ["git", "status", "--porcelain", "-uall"],
            cwd=PROJECT_ROOT,
            text=True,
            encoding="utf-8",
            errors="replace",
        )
    except Exception:
        return []

    found: list[Path] = []
    for line in out.splitlines():
        if len(line) < 4:
            continue
        status = line[:2]
        if "D" in status:
            continue
        raw_path = line[3:].strip()
        if " -> " in raw_path:
            raw_path = raw_path.split(" -> ", 1)[1].strip()
        raw_path = raw_path.strip('"')
        candidate = PROJECT_ROOT / raw_path
        if is_included_sign_to_text_file(candidate):
            found.append(candidate)

    return sorted(set(found), key=lambda p: rel(p).as_posix().lower())


def scan_sign_to_text_files() -> tuple[list[Path], str]:
    changed = git_changed_files()
    if changed:
        return changed, "git status (--porcelain -uall)"

    fallback = [
        PROJECT_ROOT / p
        for p in SIGN_TO_TEXT_FILES
        if is_included_sign_to_text_file(PROJECT_ROOT / p)
    ]
    return sorted(fallback, key=lambda p: rel(p).as_posix().lower()), "fallback list"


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


def write_file(md, path: Path) -> None:
    text = read_text(path)
    md.write(f"# FILE: `{rel(path).as_posix()}`\n\n")
    md.write(f"```{language_for(path)}\n")
    md.write(text)
    if not text.endswith("\n"):
        md.write("\n")
    md.write("```\n\n---\n\n")


# ============================================================
# MAIN
# ============================================================


def main() -> None:
    print("Collecting Sign-to-Text files...")
    included_files, source = scan_sign_to_text_files()
    print(f"Source: {source} | Found {len(included_files)} files.")

    tree = build_tree(included_files)

    with OUTPUT_FILE.open("w", encoding="utf-8") as md:
        md.write(f"# {PROJECT_ROOT.name} — Sign-to-Text Codebase Context\n\n")
        md.write("> Sign-to-text system files collected from ")
        md.write(f"`{source}`.\n\n")
        md.write(f"**Included files:** `{len(included_files)}`  \n")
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
    print("SIGN-TO-TEXT CODEBASE CREATED")
    print("=" * 60)
    print(f"Output         : {OUTPUT_FILE}")
    print(f"Included files : {len(included_files)}")
    print("=" * 60)


if __name__ == "__main__":
    main()
