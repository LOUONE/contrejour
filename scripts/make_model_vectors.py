"""Write crates/core/tests/vectors/model: made-up inputs, and what mailguard computes from them.

    cd ../mailguard && uv run python ../contrejour/scripts/make_model_vectors.py

It must run with the Python that trained the model. The Rust tests read these files.
"""

from __future__ import annotations

import json
import random
import sys
import unicodedata
from pathlib import Path
from typing import Any

from mailguard.web import reader

OUT = Path(__file__).resolve().parent.parent / "crates/core/tests/vectors/model"

# Written with escapes when the characters are invisible or look like others.
TEXTS = [
    "",
    " ",
    "a",
    " a ",
    "ab",
    "a b c",
    "to be or not to be",
    "a bc d ef",  # The one-letter words go away, so "bc" and "ef" become neighbours.
    "me! (you), and_them __ _ x_y",
    "Élève déjà à l'école",
    "E\u0301le\u0300ve",  # The same accents, written as separate marks.
    "\u0301start with a mark",
    "a\u0323\u0302 and a\u0302\u0323",  # Two marks, in both orders.
    "Brand\u2122 \u2120 \u212b \u2126",  # NFKD brings capitals back.
    "\ufb01rst o\ufb03ce \u2460 \u2776 \u00bd \u00b2 \u2167",  # Ligatures and numbers.
    "\uff30\uff21\uff39 \uff11\uff12",  # Full-width letters.
    "\u0130stanbul I\u0307 \u0131",  # One capital gives two small characters.
    "\u039f\u03a3 \u03a3 \u039f\u03a3\u039f\u03a3. \u03a3\u0391\u03a3\u0301 a\u03a3b",  # Sigma.
    "Stra\u00dfe STRASSE \u1e9e",
    "\u0939\u093f\u0928\u094d\u0926\u0940 \u092e\u0947\u0902",  # Hindi: some marks stay.
    "\ud55c\uad6d\uc5b4 \uac00",  # Korean syllables are cut into letters.
    "\u0e19\u0e49\u0e33 \u0e33",  # Thai.
    "\u0645\u064e\u0631\u0652\u062d\u064e\u0628\u064b\u0627 \u0663\u0664",  # Arabic with vowels.
    "a\u1680b\u00a0c\u2003d\u3000e\u200bf\ufeffg",  # Spaces, then two that are not.
    "one\x1ctwo\x1dthree\x1efour\x1ffive\x0bsix\x0cseven\x85eight\u2028nine\u200bten",
    "\U0001f600 \U0001f468\u200d\U0001f469\u200d\U0001f467 \u2764\ufe0f \U0001d400\U0001d401",
    "\u00a8 \u00b4 \u00b8 x\u00a8y",  # NFKD gives a space and a mark: a word is cut in two.
    "\ufdfa",  # One character gives eighteen.
    "a\0b\0\0cd",
    "x" * 300,
    "ab " * 50,
]

HASHED = ["", "a", "foobar", "w:hello", "c: a ", "w:\u00e9", "\U0001f600", "w:" + "z" * 500]

SIGMOID = [
    {"method": "sigmoid", "clip": 1e-06, "slope": 1.0771007140173896, "intercept": 0.184375469764},
    {"method": "sigmoid", "clip": 0.01, "slope": 0.3, "intercept": -2.5},
]
ISOTONIC = [
    {"method": "isotonic", "x": [0.5], "y": [0.3]},
    {"method": "isotonic", "x": [0.1, 0.2, 0.7, 0.9], "y": [0.0, 0.25, 0.25, 1.0]},
    {"method": "isotonic", "x": [0.0, 0.3, 0.3, 1.0], "y": [0.1, 0.2, 0.6, 0.8]},
    {"method": "isotonic", "x": [0.2, 0.8, 0.8], "y": [0.1, 0.4, 0.9]},
]
# The ends, the clip, and the points of the lines above, where the comparisons can go wrong.
PROBABILITIES = [0.0, 1.0, 1e-300, 1e-7, 1e-6, 1 - 1e-7, 1 - 2**-53]
PROBABILITIES += [0.1, 0.2, 0.3, 0.5, 0.7, 0.8, 0.9]


def known(code: int) -> bool:
    """Is it a character for this Python? Halves of surrogate pairs are not text in Rust."""
    return unicodedata.category(chr(code)) not in ("Cn", "Cs")


def random_text(rng: random.Random, everything: list[str]) -> str:
    """Mostly short words, with the characters that cut, join or change them."""
    letters = "abcdeABCDE012_\u00e9\u00c9\u00df\u03a3\u03c3\u0130\ufb01\u2122\u093f"
    marks = "\u0301\u0323\u0302\u00ad\u200d'."
    spaces = " \t\n\x1c\x1f\u00a0\u2003"
    pools = [letters, letters, letters, marks, spaces, everything]
    return "".join(rng.choice(rng.choice(pools)) for _ in range(rng.randrange(60)))


def text_case(text: str) -> dict[str, Any]:
    normalised = reader.normalise(text)
    return {
        "text": text,
        "normalised": normalised,
        "word_terms": reader.word_terms(normalised),
        "char_terms": reader.char_terms(normalised),
    }


def every_character() -> list[dict[str, Any]]:
    """One hash for each run of neighbouring characters: a full list would be too long to keep."""
    rows: list[dict[str, Any]] = []
    first = None
    for code in range(sys.maxunicode + 2):
        inside = code <= sys.maxunicode and known(code)
        if inside and first is None:
            first = code
        elif not inside and first is not None:
            joined = "\n".join(reader.normalise(chr(c)) for c in range(first, code))
            rows.append({"first": first, "last": code - 1, "hash": hashed(joined)})
            first = None
    return rows


def hashed(text: str) -> str:
    """Written in hexadecimal: many JSON readers lose the last digits of a 64-bit number."""
    return f"{reader.fnv1a_64(text.encode()):016x}"


def calibration_cases(rng: random.Random) -> list[dict[str, Any]]:
    probabilities = PROBABILITIES + [rng.random() for _ in range(100)]
    return [
        {
            "calibration": calibration,
            "points": [[p, reader.calibrate(calibration, p)] for p in probabilities],
        }
        for calibration in SIGMOID + ISOTONIC
    ]


def write(name: str, value: Any) -> None:
    # Escaped, because these texts are full of characters that an editor would hide or change.
    rows = ",\n".join(json.dumps(row, ensure_ascii=True) for row in value)
    (OUT / name).write_text(f"[\n{rows}\n]\n", encoding="ascii")


def main() -> None:
    rng = random.Random(20261226)
    everything = "".join(chr(c) for c in range(sys.maxunicode + 1) if known(c) and c < 0xE000)
    texts = TEXTS + [random_text(rng, everything) for _ in range(150)]
    hashes = HASHED + [random_text(rng, everything) for _ in range(50)]
    OUT.mkdir(parents=True, exist_ok=True)
    write("text.json", [text_case(text) for text in texts])
    write("hashes.json", [[text, hashed(text)] for text in hashes])
    write("characters.json", every_character())
    write("calibration.json", calibration_cases(rng))


if __name__ == "__main__":
    main()
