"""How many lines of the core do its tests run? Prints a total and the files under 95%.

The unit tests live in the same files as the code, so their own lines are left out: they always run,
and would make the total look better. Needs `rustup component add llvm-tools`.
"""

import json
import os
import subprocess
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SOURCE = ROOT / "crates/core/src"
TARGET = ROOT / "target/coverage"


def tests_start(path: Path) -> int:
    """The line of the first test module, or a line after the end of the file."""
    lines = path.read_text().splitlines()
    starts = [n for n, line in enumerate(lines, 1) if line.strip() == "#[cfg(test)]"]
    return min(starts, default=len(lines) + 1)


def main() -> None:
    sysroot = subprocess.check_output(["rustc", "--print", "sysroot"], text=True).strip()
    tools = next(Path(sysroot).glob("lib/rustlib/*/bin/llvm-cov"), None)
    if tools is None:
        raise SystemExit("llvm-cov is missing: run `rustup component add llvm-tools`")

    with tempfile.TemporaryDirectory() as folder:
        env = os.environ | {
            "CARGO_TARGET_DIR": str(TARGET),
            "RUSTFLAGS": "-C instrument-coverage",
            # The optimiser confuses `llvm-cov`: some functions no longer match their counts.
            "CARGO_PROFILE_TEST_OPT_LEVEL": "0",
            "LLVM_PROFILE_FILE": f"{folder}/%p-%m.profraw",
        }
        command = ["cargo", "test", "--locked", "-p", "contrejour-core", "--message-format=json"]
        run = subprocess.run(command, cwd=ROOT, env=env, stdout=subprocess.PIPE, text=True, check=True)
        messages = [json.loads(line) for line in run.stdout.splitlines() if line.startswith("{")]
        programs = sorted({it["executable"] for it in messages if it.get("executable")})

        profile = f"{folder}/all.profdata"
        raw = [str(it) for it in Path(folder).glob("*.profraw")]
        merge = [str(tools.with_name("llvm-profdata")), "merge", "-sparse", *raw, "-o", profile]
        subprocess.run(merge, check=True)
        objects = [part for it in programs[1:] for part in ("--object", it)]
        export = [str(tools), "export", "--format=lcov", f"--instr-profile={profile}"]
        report = subprocess.check_output([*export, programs[0], *objects], text=True)

    rows = []
    path, hit, total, limit = None, 0, 0, 0
    for line in report.splitlines():
        if line.startswith("SF:"):
            path, hit, total = Path(line[3:]), 0, 0
            limit = tests_start(path) if path.is_relative_to(SOURCE) else 0
        elif line.startswith("DA:"):
            number, count = line[3:].split(",")[:2]
            if int(number) < limit:
                total += 1
                hit += int(count) > 0
        elif line == "end_of_record" and total:
            rows.append((hit / total, hit, total, path.relative_to(SOURCE)))

    hit, total = sum(row[1] for row in rows), sum(row[2] for row in rows)
    print(f"lines of the core that its tests run: {hit} of {total} ({hit / total:.2%})")
    for share, ran, lines, name in sorted(rows):
        if share < 0.95:
            print(f"  {share:7.2%}  {ran} of {lines}  {name}")


if __name__ == "__main__":
    main()
