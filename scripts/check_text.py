"""Fails when a text file contains an em dash or an en dash.

Usage: python3 scripts/check_text.py [file ...]
Without arguments, checks every file tracked by git.
"""

import subprocess
import sys
from pathlib import Path

# Written as escapes, so that this file passes its own check.
DASHES = {"\u2013": "en dash (U+2013)", "\u2014": "em dash (U+2014)"}
LOCK_FILES = {"Cargo.lock", "package-lock.json"}


def tracked_files() -> list[Path]:
    root = Path(__file__).resolve().parent.parent
    # -z separates names with a zero byte: git would quote accented names otherwise.
    output = subprocess.run(
        ["git", "ls-files", "-z"], cwd=root, check=True, capture_output=True
    ).stdout
    return [root / name for name in output.decode().split("\0") if name]


def problems(path: Path) -> list[str]:
    content = path.read_bytes()
    if b"\0" in content:  # The same rule as git: a zero byte means a binary file.
        return []
    lines = content.decode("utf-8", errors="replace").split("\n")
    return [
        f"{path}:{number}: {name}"
        for number, line in enumerate(lines, start=1)
        for dash, name in DASHES.items()
        if dash in line
    ]


def main() -> int:
    paths = [Path(name) for name in sys.argv[1:]] or [
        # A deleted file stays tracked until the next commit.
        path for path in tracked_files() if path.is_file()
    ]
    found = [
        problem
        for path in paths
        if path.name not in LOCK_FILES
        for problem in problems(path)
    ]
    print("\n".join(found) if found else f"No long dash in {len(paths)} files.")
    return 1 if found else 0


if __name__ == "__main__":
    sys.exit(main())
