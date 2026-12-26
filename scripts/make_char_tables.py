"""Write crates/core/src/chars/tables.rs: where Rust and Python disagree on what a letter is.

    cd ../mailguard && uv run python ../contrejour/scripts/make_char_tables.py

It must run with the Python that trained the model. It asks `rustc` for the opinion of Rust.
"""

from __future__ import annotations

import subprocess
import sys
import tempfile
import unicodedata
from collections.abc import Iterable
from pathlib import Path

OUT = Path(__file__).resolve().parent.parent / "crates/core/src/chars/tables.rs"

ASK_RUST = """
fn main() {
    for code in 0..=0x10FFFFu32 {
        let Some(c) = char::from_u32(code) else { continue };
        if c.is_alphanumeric() { println!("{code} {}", u8::from(c.is_alphabetic())); }
    }
}
"""


def rust_letters() -> dict[int, bool]:
    """Every character that Rust calls alphanumeric, and whether it also calls it alphabetic."""
    with tempfile.TemporaryDirectory() as folder:
        source, program = Path(folder, "ask.rs"), Path(folder, "ask")
        source.write_text(ASK_RUST)
        subprocess.run(["rustc", "-O", "-o", program, source], check=True)
        lines = subprocess.run([program], check=True, capture_output=True, text=True).stdout
    return {int(code): flag == "1" for code, flag in map(str.split, lines.splitlines())}


def ranges(codes: Iterable[int]) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for code in sorted(codes):
        if out and out[-1][1] == code - 1:
            out[-1] = (out[-1][0], code)
        else:
            out.append((code, code))
    return out


def table(name: str, comment: str, codes: Iterable[int]) -> str:
    rows = "".join(f"    ('\\u{{{a:x}}}', '\\u{{{b:x}}}'),\n" for a, b in ranges(codes))
    return f"/// {comment}\n#[rustfmt::skip]\npub const {name}: &[(char, char)] = &[\n{rows}];\n"


def main() -> None:
    letters = rust_letters()
    # Python 3.14 knows Unicode 16, and Rust may know more. A character that Python does not know
    # yet was never in the training mail, so it does not matter here.
    known = {code: alpha for code, alpha in letters.items() if unicodedata.category(chr(code)) != "Cn"}
    assert all(chr(c).isalnum() <= (c in letters) for c in range(sys.maxunicode + 1))
    parts = [
        "//! Written by `scripts/make_char_tables.py`. Do not edit it by hand.\n",
        table(
            "NOT_ALPHANUMERIC",
            "Marks and symbols that Rust calls alphanumeric and Python does not.",
            (c for c in known if not chr(c).isalnum()),
        ),
        table(
            "NOT_ALPHABETIC",
            "What Rust calls alphabetic and Python does not, beyond the table above: letter numbers.",
            (c for c, alpha in known.items() if alpha and chr(c).isalnum() and not chr(c).isalpha()),
        ),
        table(
            "DECIMAL",
            "Decimal digits of every script: what `\\d` finds in Python.",
            (c for c in range(sys.maxunicode + 1) if chr(c).isdecimal()),
        ),
    ]
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text("\n".join(parts), encoding="utf-8")


if __name__ == "__main__":
    main()
