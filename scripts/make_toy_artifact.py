"""Export a small model trained on made-up emails only, for the tests of the Rust core.

    cd ../mailguard
    export PYTHONPATH=.
    uv run python ../contrejour/scripts/make_toy_artifact.py ../contrejour/crates/core/tests/toy

`PYTHONPATH=.` lets it import the made-up corpus of mailguard's own tests.

The real model holds hashes of n-grams of the corpora, so it stays out of git. This one has the same
format and the same golden emails, and nothing in it comes from a real email. Its verdicts mean
nothing: it only checks that Rust and Python compute the same numbers.
"""

from __future__ import annotations

import json
import shutil
import sys
from pathlib import Path

from mailguard.models.train import split_data
from mailguard.web import reader
from mailguard.web.artifact import build_artifact, library_versions, write_artifact
from mailguard.web.data import development_rows
from mailguard.web.golden import TOLERANCE, golden_cases, largest_differences, write_golden
from mailguard.web.golden_emails import golden_emails
from mailguard.web.training import train_web
from tests.web import TINY_WEB, corpus

TERMS = 300


def main(out: Path) -> None:
    frame = development_rows(corpus())
    web = train_web(TINY_WEB, TERMS, split_data(frame, "train"), split_data(frame, "val"))
    provenance = {"made_up": True, "candidate": True, "k": TERMS, "versions": library_versions()}
    model, vocabulary, _ = build_artifact(web, provenance)
    emails = golden_emails()
    cases = golden_cases(web, emails)

    shutil.rmtree(out, ignore_errors=True)
    write_artifact(out, model, vocabulary)
    gaps = largest_differences(reader.load(out), web, cases)
    if max(gaps.values()) >= TOLERANCE:
        sys.exit(f"the exported files do not reproduce the model: {gaps}")
    write_golden(out, emails, cases)
    print(json.dumps(gaps))


if __name__ == "__main__":
    main(Path(sys.argv[1]).resolve())
