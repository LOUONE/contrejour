"""Parity B: Python and Rust read the same raw emails. Do they give the same verdict?

    make parity-raw

It takes the validation rows of mailguard, never the test split. Python parses and scores each one,
the Rust program `contrejour-cli` does the same, and we compare.

The emails are real and belong to other people. This script prints TOTALS ONLY: no text, no
address, no hash, no row number, not even in an error. To understand a difference, count something
more precise in `reasons`, then write a made-up email that shows the same thing, in
`make_parse_vectors.py`.
"""

from __future__ import annotations

import json
import multiprocessing
import os
import re
import struct
import subprocess
import sys
import time
from collections import Counter
from collections.abc import Callable, Iterable, Sequence
from email import policy
from email.message import Message
from email.parser import BytesParser
from pathlib import Path
from typing import Any

from mailguard.config import get_settings
from mailguard.features.headers import attachment_features, header_features
from mailguard.features.text import lexicon_features, scrubbed_text
from mailguard.features.urls import url_features
from mailguard.parsing import Email
from mailguard.parsing.html import read_html
from mailguard.parsing.parser import parse_email
from mailguard.web import reader
from mailguard.web.data import load_development

ROOT = Path(__file__).resolve().parent.parent
CLI = ROOT / "target/release/contrejour-cli"
ARTIFACT = Path(os.environ.get("CONTREJOUR_ARTIFACT", ROOT / "artifact"))

# These two are not written yet. Until then, Rust gets the value of Python.
FROM_PYTHON = ("urls__url_max_host_entropy", "headers__hdr_display_name_brand_mismatch")
TOLERANCE = 1e-6
# Far below any real difference: two ways to add the same numbers.
ROUNDING = 1e-9

MODEL: reader.WebReader
ADD_CONTRIBUTIONS: Callable[..., None]


def start_worker(artifact: Path) -> None:
    global MODEL
    MODEL = reader.load(artifact)
    # The second way to add the margin needs it.
    global ADD_CONTRIBUTIONS
    ADD_CONTRIBUTIONS = reader.add_contributions
    # `predict` also explains the score, which takes nearly all the time and is not compared here.
    reader.add_contributions = lambda tree, features, out: None


# --- the Python side -----------------------------------------------------------------------


def field_hash(texts: Iterable[str | None]) -> str:
    """The same hash as `crates/cli/src/fields.rs`."""
    data = b"".join(b"\xfe" if t is None else t.encode() + b"\xff" for t in texts)
    return f"{reader.fnv1a_64(data):016x}"


def field_hashes(email: Email, scrubbed: str) -> dict[str, str]:
    files = email.attachments
    fields: dict[str, Iterable[str | None]] = {
        "headers": (text for h in email.headers for text in (h.name, h.value)),
        "message_id": [email.message_id],
        "subject": [email.subject],
        "from_name": [email.from_name],
        "from_address": [email.from_address],
        "reply_to": [email.reply_to],
        "return_path": [email.return_path],
        "to": email.to,
        "date": [email.model_dump(mode="json", include={"date"})["date"]],
        "text_body": [email.text_body],
        "html_body": [email.html_body],
        "urls": email.urls,
        "attachment_names": (file.filename for file in files),
        "attachment_types": (file.content_type for file in files),
        "attachment_sizes": (str(file.size) for file in files),
        "attachment_families": (file.detected_type for file in files),
        "scrubbed_text": [scrubbed],
    }
    return {name: field_hash(texts) for name, texts in fields.items()}


def structured_features(email: Email) -> dict[str, float]:
    blocks = {
        "lexicon": lexicon_features(email),
        "urls": url_features(email.urls, read_html(email.html_body).anchors),
        "headers": header_features(email),
        "attachments": attachment_features(email),
    }
    named = {
        f"{block}__{k}": float(v) for block, values in blocks.items() for k, v in values.items()
    }
    # mailguard computes a few features that the web model does not use.
    return {name: named[name] for name in MODEL.structured}


def verdict_from_contributions(result: reader.Result) -> dict[str, bool]:
    """The verdict of Python when the margin is the bias plus the contributions.

    Rust adds them too, but `shap.rs` writes the formulas in another way, so its last digits differ
    from these ones as well.
    """
    contributions: dict[int, float] = {}
    for tree in MODEL.trees:
        ADD_CONTRIBUTIONS(tree, result.features, contributions)
    margin = result.bias + reader.sum_in_order([v for _, v in sorted(contributions.items())])
    score = reader.calibrate(MODEL.calibration, reader.sigmoid(margin))
    return {name: score > value for name, value in MODEL.thresholds.items()}


def python_side(raw: bytes) -> dict[str, Any]:
    email = parse_email(raw)
    scrubbed = scrubbed_text(email)
    structured = structured_features(email)
    result = MODEL.predict(structured, scrubbed)
    row = {"score": result.score, "flagged": result.flagged}
    # Slow, so only where the last digits decide.
    second = verdict_from_contributions(result) if is_on_threshold(row) else result.flagged
    return row | {
        "margin": result.margin,
        "changes": second != result.flagged,
        "structured": structured,
        "fields": field_hashes(email, scrubbed),
        "failed": any(d.startswith("ParserFailure") for d in email.defects),
    }


def safe_python_side(raw: bytes) -> dict[str, Any]:
    """An error of Python can quote the email, so only its type leaves this function."""
    try:
        return python_side(raw)
    except Exception as error:
        return {"error": type(error).__name__}


# --- the Rust side -------------------------------------------------------------------------


def rust_side(
    cli: Path, artifact: Path, raws: Sequence[bytes], python: Sequence[dict[str, Any]], *mode: str
) -> list[dict[str, Any]]:
    requests = []
    for raw, expected in zip(raws, python, strict=True):
        known = expected.get("structured", {})
        values = [known.get(name, 0.0) for name in FROM_PYTHON]
        requests.append(struct.pack("<Idd", len(raw), *values) + raw)
    done = subprocess.run(
        [cli, artifact, *mode], input=b"".join(requests), capture_output=True, check=False
    )
    if done.returncode != 0:
        # The program writes the place of a panic and nothing else. Check it all the same.
        place = re.search(rb"panic at [\w/.-]+:\d+", done.stderr)
        sys.exit(
            f"the Rust program stopped: {place.group().decode() if place else 'unknown reason'}"
        )
    return [json.loads(line) for line in done.stdout.splitlines()]


# --- why two answers differ ----------------------------------------------------------------

MULTI_BYTE = re.compile(
    rb"gb.?2312|gbk|gb18030|big5|euc.?(jp|kr)|ks.?c|shift.?jis|iso.?2022|sjis|cp9\d\d", re.I
)


def reasons(raw: bytes) -> set[str]:
    """What is unusual in a message. Fixed sentences only: nothing from the email goes in them."""
    try:
        message = BytesParser(policy=policy.compat32).parsebytes(raw)
        parts = list(message.walk())
    except Exception:
        return {"Python fails to parse it"}
    found = set().union(*(part_reasons(part) for part in parts))
    if b"\x00" in raw:
        found.add("a zero byte")
    if len(raw) > 1_000_000:
        found.add("more than 1 MB")
    return found or {"nothing unusual"}


def part_reasons(part: Message) -> Iterable[str]:
    for name, value in part.raw_items():
        data = value.encode("ascii", "surrogateescape")
        if not data.isascii():
            yield "a header with a byte above 127"
        if MULTI_BYTE.search(data) and (b"=?" in data or name.lower() == "content-type"):
            yield "a charset with several bytes per letter"
    kind = part.get_content_type()
    if kind.startswith("message/"):
        yield "a message inside the message"
    if kind.startswith("multipart/") and not part.is_multipart():
        yield "a multipart that cannot be cut"
    if part.is_multipart():
        return
    encoding = str(part.get("content-transfer-encoding", "")).strip().lower()
    if encoding not in ("", "7bit", "8bit", "binary", "base64", "quoted-printable"):
        yield "a rare transfer encoding"
    charset = part.get_content_charset()
    if charset is None:
        yield "a part without a charset"
        return
    try:
        part.get_payload(decode=True).decode(charset)
    except LookupError:
        yield "a charset that Python does not know"
    except ValueError:
        yield "bytes that do not fit the charset"


def is_on_threshold(row: dict[str, Any]) -> bool:
    """Calibration gives one score to many emails, and a threshold is one of these scores."""
    return any(abs(row["score"] - value) < ROUNDING for value in MODEL.thresholds.values())


# --- the report ----------------------------------------------------------------------------


def percent(part: int, whole: int) -> str:
    return f"{part} of {whole} ({100 * part / max(whole, 1):.2f}%)"


def print_counts(title: str, counts: Counter[str]) -> None:
    print(f"\n{title}")
    for name, count in counts.most_common():
        print(f"  {count:6}  {name}")
    if not counts:
        print("       0")


def report(
    raws: Sequence[bytes], python: Sequence[dict[str, Any]], rust: Sequence[dict[str, Any]]
) -> None:
    errors = Counter(p["error"] for p in python if "error" in p)
    both = [(raw, p, r) for raw, p, r in zip(raws, python, rust, strict=True) if "error" not in p]
    fields: Counter[str] = Counter()
    features: Counter[str] = Counter()
    why_fields: Counter[str] = Counter()
    why_verdict: Counter[str] = Counter()
    equal = Counter[str]()
    different_rows = 0
    for raw, p, r in both:
        wrong_fields = [name for name, value in p["fields"].items() if r["fields"][name] != value]
        wrong_features = [
            n for n, v in p["structured"].items() if abs(r["structured"][n] - v) > TOLERANCE
        ]
        fields.update(wrong_fields)
        features.update(wrong_features)
        equal.update(name for name, value in p["flagged"].items() if r["flagged"][name] == value)
        if wrong_fields:
            different_rows += 1
            why_fields.update(reasons(raw))
        if r["flagged"] != p["flagged"]:
            why_verdict.update(reasons(raw))
            if not wrong_fields:
                why_verdict["the same fields, so not the parser"] += 1
            if is_on_threshold(p) and abs(p["score"] - r["score"]) < ROUNDING:
                why_verdict["a score equal to the threshold, up to the last digits"] += 1
            if reader.calibrate(MODEL.calibration, reader.sigmoid(r["margin"])) == r["score"]:
                why_verdict["Python also gives this score from the margin of Rust"] += 1
    rows = len(both)
    elsewhere = Counter[str]()
    for _, p, r in both:
        elsewhere["all"] += not is_on_threshold(p)
        elsewhere["equal"] += not is_on_threshold(p) and p["flagged"] == r["flagged"]
    print(f"validation rows: {len(raws)}")
    print(f"rows that mailguard could not score: {sum(errors.values())} {dict(errors) or ''}")
    failed = sum(p["failed"] for _, p, _ in both)
    print(f"rows where mailguard's parser failed and kept the file as text: {failed}")
    print(f"equal verdicts at the 1% threshold:   {percent(equal['1pct'], rows)}")
    print(f"equal verdicts at the 0.1% threshold: {percent(equal['01pct'], rows)}")
    clear = percent(elsewhere["equal"], elsewhere["all"])
    print(f"both verdicts equal, without the scores equal to a threshold: {clear}")
    changes = percent(sum(p["changes"] for _, p, _ in both), rows - elsewhere["all"])
    print(f"on a threshold, Python disagrees with itself when it adds the contributions: {changes}")
    print(f"rows with every field equal: {percent(rows - different_rows, rows)}")
    gaps = [(abs(p["score"] - r["score"]), abs(p["margin"] - r["margin"])) for _, p, r in both]
    same_score = sum(gap[0] <= TOLERANCE for gap in gaps)
    print(f"rows with the same score within {TOLERANCE}: {percent(same_score, rows)}")
    print(f"largest gap: score {max(g[0] for g in gaps):.6f}, margin {max(g[1] for g in gaps):.6f}")
    print_counts("rows that differ, by field", fields)
    print_counts("rows that differ, by structured feature", features)
    print_counts("what the rows with a different field have (a row can count twice)", why_fields)
    print_counts("what the rows with a different verdict have", why_verdict)
    print("\nProvisional: Rust received Python's value for " + " and ".join(FROM_PYTHON) + ".")


def main() -> None:
    if not CLI.exists() or not (ARTIFACT / "model.json").exists():
        sys.exit("run `make parity-raw`, with CONTREJOUR_ARTIFACT when artifact/ is elsewhere")
    start = time.monotonic()
    frame = load_development(get_settings().data_dir / "processed")
    raws = [bytes(raw) for raw in frame.loc[frame["split"] == "val", "raw"]]
    with multiprocessing.Pool(initializer=start_worker, initargs=(ARTIFACT,)) as pool:
        python = pool.map(safe_python_side, raws, chunksize=16)
    start_worker(ARTIFACT)  # The report needs the thresholds in this process too.
    report(raws, python, rust_side(CLI, ARTIFACT, raws, python))
    print(f"\n{time.monotonic() - start:.0f} seconds")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        # A traceback can hold a piece of an email.
        sys.exit(f"stopped by {type(error).__name__}")
