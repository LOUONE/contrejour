"""How often does each level and each piece of evidence appear, under the three rules?

    make measure-core

It takes the validation rows of mailguard, never the test split, then two groups of made-up emails.
The Rust program `contrejour-cli` reads each email and answers with levels, kinds and counts.

The emails of the corpus are real. As in `parity_raw.py`, TOTALS ONLY leave this script, on the screen
and in `docs/reports/core.md`: they are the same text.
"""

from __future__ import annotations

import datetime
import json
import multiprocessing
import sys
from collections.abc import Callable, Sequence
from multiprocessing.pool import Pool
from typing import Any

import parity_raw as parity
from mailguard.config import get_settings
from mailguard.data.synthetic import TOPICS, personal_probe
from mailguard.web.data import load_development

REPORT = parity.ROOT / "docs/reports/core.md"

# In the order of the list on the screen. A star marks a strong kind. `link-to-ip` is weak when the text
# of the link shows the address: the last table of the report tells them apart.
KINDS = (
    "brand-mismatch*",
    "link-to-ip*",
    "link-with-decoy*",
    "disguised-file*",
    "link-elsewhere",
    "unverified-sender",
    "asks-secrets",
    "deadline",
    "reply-elsewhere",
    "known-wording",
    "remote-image",
)
RULES = ("model", "either", "both")
LEVELS = ("alert", "doubt", "nothing")

Row = dict[str, Any]

INTRODUCTION = """# What the core says, measured

Date: {date}. Command: `make measure-core`. Written by `scripts/measure_core.py`, not by hand.

## Read this first

- The two thresholds were chosen on these same validation rows. So the false alarms of the score are
  optimistic here.
- The legitimate mail is from 2002. Modern brands, `dmarc` headers and newsletters full of images
  hardly appear in it. A kind that never fires on it is not proved harmless.
- The probe and the golden emails are made up. A rate on them is a symptom, not an error rate. The
  probe is in English only, from {templates} short texts.

The rules `model`, `either` and `both` are in `docs/adr/0005-the-verdict-needs-evidence.md`."""


def measure(raws: Sequence[bytes], pool: Pool) -> tuple[list[Row], int]:
    """The answers of Rust, and how many emails mailguard could not score. These are left out."""
    python = pool.map(parity.safe_python_side, raws, chunksize=16)
    kept = [(raw, row) for raw, row in zip(raws, python, strict=True) if "error" not in row]
    rows = parity.rust_side([raw for raw, _ in kept], "levels")
    if len(rows) != len(kept):
        raise ValueError
    return rows, len(raws) - len(kept)


def count(rows: Sequence[Row], test: Callable[[Row], bool]) -> str:
    return parity.percent(sum(map(test, rows)), len(rows))


def table(header: Sequence[str], lines: Sequence[Sequence[str]]) -> list[str]:
    rule = ["---"] * len(header)
    return [f"| {' | '.join(cells)} |" for cells in (header, rule, *lines)]


def levels_of(rows: Sequence[Row]) -> list[str]:
    return table(
        ("Rule", *LEVELS),
        [
            (rule, *(count(rows, lambda r, u=rule, v=v: r["levels"][u] == v) for v in LEVELS))
            for rule in RULES
        ],
    )


def fires(kind: str) -> Callable[[Row], bool]:
    return lambda row: row["kinds"].get(kind.rstrip("*"), 0) > 0


def kinds_of(groups: dict[str, list[Row]]) -> list[str]:
    known = {kind.rstrip("*") for kind in KINDS}
    if any(set(row["kinds"]) - known for rows in groups.values() for row in rows):
        raise ValueError
    lines = [
        (
            kind.rstrip("*") + (" (strong)" if kind.endswith("*") else ""),
            *(count(rows, fires(kind)) for rows in groups.values()),
        )
        for kind in KINDS
    ]
    return table(("Kind", *groups), lines)


def score_and_evidence(groups: dict[str, list[Row]]) -> list[str]:
    """Where the score and the evidence do not agree."""

    def over(row: Row) -> bool:
        return row["flagged"]["1pct"]

    # Over 1%, `both` says nothing only when no evidence counts.
    questions: dict[str, Callable[[Row], bool]] = {
        "score over 1%": over,
        "score over 0.1%": lambda r: r["flagged"]["01pct"],
        "over 1%, and no evidence that counts": lambda r: (
            over(r) and r["levels"]["both"] == "nothing"
        ),
        "over 1%, and no evidence at all": lambda r: over(r) and not r["kinds"],
        "under 1%, and a strong piece": lambda r: not over(r) and r["strong"] > 0,
        "at least one strong piece": lambda r: r["strong"] > 0,
    }
    lines = [
        (question, *(count(rows, test) for rows in groups.values()))
        for question, test in questions.items()
    ]
    return table(("Emails", *groups), lines)


def links_to_ip(groups: dict[str, list[Row]]) -> list[str]:
    """An honest email may have one. An email can have links of both strengths."""
    questions: dict[str, Callable[[Row], bool]] = {
        "a link to an IP address": fires("link-to-ip"),
        "strong: its text does not show the address": lambda r: r["ip_hidden"],
        "weak: its text already shows it": lambda r: r["ip_shown"],
        "the address is private, like 192.168.x.x": lambda r: r["ip_private"],
    }
    lines = [
        (question, *(str(sum(map(test, rows))) for rows in groups.values()))
        for question, test in questions.items()
    ]
    return table(("Emails with", *groups), lines)


def write_report(groups: dict[str, list[Row]], failed: int) -> str:
    lines = [
        INTRODUCTION.format(
            date=datetime.date.today().isoformat(),
            templates=len(TOPICS),
        ),
        "\n## The groups\n",
        *table(("Group", "Emails"), [(name, str(len(rows))) for name, rows in groups.items()]),
        f"\nLeft out, because mailguard could not score them: {failed}.",
        "\n## The three levels under each rule",
    ]
    for name, rows in groups.items():
        lines += [f"\n### {name}\n", *levels_of(rows)]
    lines += ["\n## The score and the evidence\n", *score_and_evidence(groups)]
    lines += ["\n## Emails where each kind fires at least once\n", *kinds_of(groups)]
    lines += ["\n## The links to an IP address\n", *links_to_ip(groups)]
    return "\n".join(lines) + "\n"


def write_numbers(groups: dict[str, list[Row]]) -> str:
    """The numbers that the page about the method shows, so that nobody copies them by hand."""
    names = {
        "phishing": "phishing, validation",
        "honest": "ham, validation",
        "personal": "personal probe, made up",
    }
    levels = {
        key: {
            level: sum(row["levels"]["both"] == level for row in groups[name])
            for level in ("alert", "doubt", "nothing")
        }
        for key, name in names.items()
    }
    date = datetime.date.today().isoformat()
    return json.dumps({"date": date, "levels": levels}, indent=2) + "\n"


def main() -> None:
    if not parity.CLI.exists():
        sys.exit("run `make measure-core`, which builds the Rust program first")
    frame = load_development(get_settings().data_dir / "processed")
    frame = frame.loc[frame["split"] == "val", ["label", "raw"]]
    emails = {
        f"{label}, validation": [bytes(raw) for raw in rows["raw"]]
        for label, rows in frame.groupby("label")
    }
    emails["personal probe, made up"] = personal_probe()
    golden = sorted((parity.ARTIFACT / "golden/raw").glob("*.eml"))
    emails["golden, made up"] = [path.read_bytes() for path in golden]

    parity.start_worker(parity.ARTIFACT)
    groups: dict[str, list[Row]] = {}
    failed = 0
    with multiprocessing.Pool(initializer=parity.start_worker, initargs=(parity.ARTIFACT,)) as pool:
        for name, raws in emails.items():
            groups[name], left_out = measure(raws, pool)
            failed += left_out
    text = write_report(groups, failed)
    REPORT.write_text(text, encoding="utf-8")
    REPORT.with_suffix(".json").write_text(write_numbers(groups), encoding="utf-8")
    print(text, end="")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # A traceback can hold a piece of an email.
        sys.exit(f"stopped by {type(error).__name__}")
