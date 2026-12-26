"""Pack mailguard's Public Suffix List into crates/core/data/public_suffixes.txt.

    cd ../mailguard && uv run python ../contrejour/scripts/pack_psl.py

One line per parent, sorted, then the labels allowed in front of it, sorted too:

    ck !www *
    uk ac co gov ltd me net nhs org plc police sch

The first line has an empty parent: it holds the top level domains. `*` and `!` mean what they mean in
the original. Labels are already in the ASCII form of IDNA, so the core has nothing to decode. The
order lets the core search in the text itself, without building a table first.
"""

from __future__ import annotations

from collections import defaultdict
from pathlib import Path

from mailguard.features.psl import PublicSuffixList, default_list

OUT = Path(__file__).resolve().parent.parent / "crates/core/data/public_suffixes.txt"
MAX_LABELS = 8  # The same as in psl.rs, which never looks at a longer suffix.


def pack(suffixes: PublicSuffixList) -> str:
    children: defaultdict[str, set[str]] = defaultdict(set)
    names = [
        *suffixes.rules,
        *(f"*.{name}" for name in suffixes.wildcards),
        *(f"!{name}" for name in suffixes.exceptions),
    ]
    for name in names:
        assert name.isascii() and not set(name) & set(" \n"), name
        assert name.count(".") < MAX_LABELS, name
        label, _, parent = name.partition(".")
        children[parent].add(label)
    # Python sorts text by code point and Rust by byte: the same order for ASCII.
    lines = [" ".join([parent, *sorted(labels)]) for parent, labels in sorted(children.items())]
    return "\n".join(lines) + "\n"


def main() -> None:
    packed = pack(default_list())
    OUT.parent.mkdir(exist_ok=True)
    OUT.write_text(packed, encoding="ascii", newline="\n")
    print(f"{OUT.name}: {len(packed)} bytes, {packed.count(chr(10))} lines")


if __name__ == "__main__":
    main()
