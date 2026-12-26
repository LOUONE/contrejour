"""Write crates/core/tests/vectors/addresses/*.json: made-up inputs, and what mailguard answers.

    cd ../mailguard && uv run python ../contrejour/scripts/make_address_vectors.py

One file per function, one `[input, output]` per line. The traps chosen by hand come first, then
random texts built from pieces that matter, always the same ones. Nothing here comes from a real
email.
"""

from __future__ import annotations

import dataclasses
import json
import random
import sys
import unicodedata
from collections.abc import Callable, Iterable
from pathlib import Path
from typing import Any

from mailguard.features import headers, psl, urls
from mailguard.parsing import Attachment, Email
from mailguard.parsing.filetypes import sniff
from mailguard.parsing.html import Anchor

OUT = Path(__file__).resolve().parent.parent / "crates/core/tests/vectors/addresses"
NOT_IN_THE_MODEL = {"url_max_length", "hdr_defects"}

URLS = [
    "", " ", ":", "//", "http:", "http://", "http:///path", "https://example.org",
    "HTTP://User:Pass@WWW.Example.ORG:8080/Path?q#f", "www.example.org/x", "example.org", "localhost",
    "example.org:8080", "example.org:8080/login", "example.org:", "example.org:x", "example.org:\u0663",
    "mailto:a@b.example", "javascript:alert(1)", "tel:+41221234567", "data:text/html,x", "a:b", "a:",
    "a:/b", "a://b", "a://b:80", "1a://b.example", "+a://b.example", "a+b-c.d://b.example",
    "ftp://files.example.org", "\u017fecure://a.example", "\u212aa://a.example", "\u017f:x",
    "\u0131:80", "\u0130://x.example", "caf\u00e9://a.example", "caf\u00e9:x", "http//a.example",
    # Spaces and control characters.
    "  http://a.example  ", "\u00a0http://a.example\u2003", "\x01http://a.example",
    "\x00 http://a.example", "\x1chttp://a.example", "ht\ttp://a.example", "http://a.exa\nmple/",
    "http:/\t/a.example", "java\nscript:x", "http://a b.example", "http://a.example\x00",
    "http://\x01a.example", "http://\u200ba.example", "\ufeffhttp://a.example", "\t//a.example",
    # User info and separators.
    "https://paypal.com@evil.example", "http://a@b@c.example", "http://@a.example", "http://a.example@",
    "http://a:b@", "http://a.example\\@b.example", "http://a.example/@b", "http://a.example?@b",
    "http://a.example#@b.example", "http://a.example;x", "http://a%40b.example", "http://[a@b.example",
    "//a.example/x", "http:////a.example", "http://?x", "http://#x", "http://http://a.example",
    # Ports.
    "http://a.example:", "http://a.example:80", "http://a.example:443", "http://a.example:0080",
    "http://a.example:8443", "http://a.example:0", "http://a.example:65535", "http://a.example:65536",
    "http://a.example:-80", "http://a.example:+80", "http://a.example: 80", "http://a.example:80 ",
    "http://a.example:8_0", "http://a.example:\u0668\u0660", "http://a.example:80:80", "http://:80",
    "http://a.example:80a", "http://a.example:" + "0" * 4298 + "80",
    "http://a.example:" + "0" * 4299 + "80", "http://a.example:" + "9" * 5000,
    # Dots.
    "http://a.example.", "http://a.example...", "http://.", "http://...", "http://.a.example",
    "http://a..example", "http://a.example.:80", "http://com", "http://co.uk", "http://a.co.uk",
    # IPv4 and what looks like it.
    "http://192.0.2.1", "http://192.0.2.1.", "http://192.0.2.01", "http://192.0.2.256", "http://0.0.0.0",
    "http://00.0.0.0", "http://192.0.2", "http://192.0.2.1.5", "http://192.0.2.1:8080", "http://0192.0.2.1",
    "http://2130706433", "http://0x7f000001", "http://0X7F000001", "http://0xzz.example", "http://0x",
    "http://017700000001", "http://0x7f.1", "http://\u0661\u0662\u0663", "http://\u2460\u2461",
    "http://1\u00b2", "http://\u00bd", "http://\u0661.0.0.1", "http://\u1369", "http://\u2167",
    # IPv6.
    "http://[::1]", "http://[::1]:8080/x", "http://[::1]:", "http://[::1]x", "http://[::1]x:80",
    "http://x[::1]", "http://[::1", "http://::1]", "http://::1", "http://[]", "http://[1.2.3.4]",
    "http://[2001:DB8::1]", "http://[fe80::1%eth0]", "http://[FE80::1%ETH0]", "http://[fe80::1%]",
    "http://[fe80::1%a%b]", "http://[fe80::1%25eth0]", "http://[fe80::1%a.]", "http://[::ffff:192.0.2.1]",
    "http://[::ffff:192.0.2.01]", "http://[v1.a]", "http://[V1F.A:b]", "http://[v.a]", "http://[v1.]",
    "http://[vg.a]", "http://[v1a]", "http://u@[::1]", "http://[u]@[::1]", "http://[u]@a.example",
    "http://[]@v1.a.example", "http://[]@v1.a.example:81", "http://[]@::1", "http://a]b[c", "http://[[::1]]",
    "http://[::1]]", "http://[::1][::2]", "http://[::1]:80]", "http://]::1[",
    # IDNA and characters that turn into others.
    "http://b\u00fccher.example", "http://B\u00dcCHER.example", "http://stra\u00dfe.example",
    "http://xn--bcher-kva.example", "http://XN--BCHER-KVA.example", "http://a\u3002b.example",
    "http://a.example\u3002", "http://a.example\uff0e", "http://a\uff61example", "http://\u3002",
    "http://\u2100.example", "http://a\uff0fb.example", "http://a\uff1fb", "http://a\uff03b",
    "http://a\uff20b.example", "http://a\uff1a80", "http://a\u2024example", "http://a\u2025example",
    "http://\uff50\uff41\uff59pal.com", "http://\U0001d429aypal.com", "http://pay\u00adpal.com",
    "http://\u0440\u0430ypal.com", "http://\u03a3\u0391\u03a3.example", "http://a\u03a3.example",
    "http://\u0130.example", "http://\u212a.example", "http://\u4f8b\u3048.jp", "http://\u4f8b.\u4e2d\u56fd",
    "http://\u05d0\u05d1.example", "http://\u05d0b.example", "http://\u05d01.example",
    "http://1\u05d0.example", "http://\u0627\u0644\u0639.example", "http://xn--\u00fc.example",
    "http://\u00a0.example", "http://\ue000.example", "http://e\u0301.example", "http://\u0301.example",
    "http://" + "a" * 70 + ".example", "http://" + "\u00fc" * 58 + ".example",
    "http://" + "\u00fc" * 59 + ".example", "http://" + "\u00fc" * 90 + ".example",
    "http://\u00fc" + "a" * 57 + ".example", "http://\u00fc" + "a" * 56 + ".example",
    # Lists of the features.
    "https://bit.ly/abc", "https://www.bit.ly/abc", "https://bit.ly.example/", "https://BIT.LY/x",
    "http://shop.top", "http://a.b.c.xin/LOGIN", "http://a.example/Verify-Account?update",
    "http://a.example/\u017fecure", "http://a.example/\u017fign\u0130n", "http://\u212ay.example/logon",
    "http://a.b.c.d.example.org", "http://a.b.github.io", "http://github.io", "http://a.b.ck",
    "http://www.ck", "http://a.www.ck",
]  # fmt: skip

URL_PIECES = [
    "http://", "https://", "http:", "//", "/", ":", "@", "[", "]", ".", "..", "?", "#", "%", "\\", "-",
    "80", "443", "0080", "8080", "65536", "0x7f", "192.0.2.1", "::1", "::", "fe80::1", "1:2", "v1.a",
    "a", "www.", "paypal", "example", ".com", ".co.uk", ".ck", ".top", "bit.ly", "xn--", "login",
    " ", "\t", "\n", "\x00", "\u00a0", "\u00fc", "\u00df", "\u3002", "\uff0e", "\u2100", "\u0430",
    "\u05d0", "\u2460", "\u0663", "\u00ad", "\u017f", "\u212a", "\u03a3", "\U0001d429",
]  # fmt: skip

HOSTS = [
    "", ".", "..", "com", "com.", "example", "example.com", "a.example.com", "Example.COM..", ".com",
    "a..com", "co.uk", "a.co.uk", "b.a.co.uk", "uk", "ck", "a.ck", "b.a.ck", "www.ck", "a.www.ck",
    "!www.ck", "*.ck", "*", "!", " ", "a b.com", "a.com ", "com aaa", "a\n.com", "kobe.jp", "a.kobe.jp",
    "city.kobe.jp", "a.city.kobe.jp", "b.a.kobe.jp", "github.io", "a.github.io", "a.b.github.io",
    "s3.amazonaws.com", "a.s3.amazonaws.com", "amazonaws.com", "a.amazonaws.com", "compute.amazonaws.com",
    "s3-accesspoint.dualstack.cn-north-1.amazonaws.com.cn", "a.b.c.d.e.f.g.h.i.j.k.l.com", "192.0.2.1",
    "[::1]", "xn--p1ai", "a.xn--p1ai", "\u0440\u0444", "\u043f\u0440\u0438\u043c\u0435\u0440.\u0440\u0444",
    "\u516c\u53f8.cn", "a.\u516c\u53f8.cn", "a\u3002com", "a.com\u3002", "\u3002com", "a.\u3002.com",
    "FA\u00df.de", "\u00c5.no", "\u00e5s.no", "a\u030as.no", "\u1e9e.de", "\ufb01n.example",
    "\u0390.gr", "\u03b0.gr", "\u1fb3.gr", "\u33a5.example", "\u2126.example", "\u00bd.example",
    "a\u200db.example", "\u2065.example", "\u0660.example", "\u0627\u0660.example", "\ufb1d.example",
    "a" * 63 + ".com", "a" * 64 + ".com", "\u00fc" + "a" * 70 + ".com", ".".join("a" * 300) + ".com",
]  # fmt: skip

HOST_PIECES = [
    "a", "b1", "example", "www", "-", ".", ".", ".", ".com", ".uk", "co", ".ck", ".jp", "kobe", "city",
    ".io", "github", "xn--", "_", "\u00fc", "\u00df", "\u00c9", "e\u0301", "\u0131", "\u0130", "\u017f",
    "\u03c2", "\u03a3", "\u0430", "\u0416", "\u05d0", "\u05d1", "\u0627", "\u0644", "\u4f8b", "\u3042",
    "\u30ab\u3099", "\uff21", "\uff76\uff9e", "\ufb01", "\u2460", "\u00ad", "\u200d", "\u3002", "\uff0e",
    "\u2024", "\u13a0", "\uab70", "\u1100\u1161", "\uac00", "\U0001f600", "\U0001d49c", "\u20ac",
]  # fmt: skip

NAMES = [
    "", " ", "Camille", "PayPal", "paypal.com", "PayPal.com Security", "service@paypal.com", "a@b",
    "a@b.c", "a@b.cd", "@b.example", "a@.example", "a@..example", "a@b.example@c.example", "a@@b.example",
    "a @b.example", "a@ b.example", "<a@b.example>", "\"a\"@b.example", "a'b@c.example", "a@b.x.y1.z",
    "a\u00a0b@c.example", "\u00e9@\u00e9.example", "a@b.\u212a\u0131", "a@b.\u212a", "a@b.com.",
    "www.paypal.co.uk and ebay.com", "a.b", "a.bc", "a.b.cd.e", "a..bc", ".bc", "a.bc.", "-.com", "a.com-b",
    "a.com.b1", "a.com.1b.x", "a.com/x.org", "a.c\u00f4m", "\u00e9a.com", "a_b.com", "a.\u017f\u0131",
    "\u0130.com", "\u212a.com", "a." + "b" * 62, "a." + "b" * 63, "a." + "b" * 70, "a." + "b" * 70 + ".cd",
    "co.uk", "x.co.uk", "Bank of America", "BANKOFAMERICA", "bank-of-america", "Bank of new America",
    "Pineapple", "Apple, PayPal & e-bay", "Office 365", "office3 65", "American Express Card", "a m azon",
    "Wells Fargo", "wells.fargo", "D H L", "D.H.L", "U S P S", "Pay\u00e9Pal", "PayPal\u00ae",
    "\uff30ayPal", "face\u017fook", "\u212ay", "U\u017fPS", "\ufb01rs", "u\u00dfps", "\u0130RS",
    "monkey.org", "jose@monkey.org PayPal", "x.monkey.org paypal.com", "monkey.orgpaypal.com",
    "MON\u212aEY.org a.com", "spamassassin.taint.org", "nottaint.org b.com", "a.com\u2003b.org\x1cc.net",
]  # fmt: skip

NAME_PIECES = [
    "pay", "pal", "PayPal", "bank", "of", "America", "apple", "d", "h", "l", "irs", "u", "\u017f", "ps",
    "a", "xn--p1ai", "monkey.org", "taint.org", ".com", ".co.uk", ".c", ".x9", ".", "..", "-", "_", "@",
    "@", " ", " ", "\u00a0", "\x1d", "<", "\"", "'", "\u00e9", "\u212a", "\u0131", "\u0130", "365", "office",
]  # fmt: skip

ADDRESSES = [
    None, "", "@", "a@", "a@b.example", "a@mail.b.example", "a@B.EXAMPLE", "a@b@c.example", "b.example",
    " a@b.example ", "a@b.example>", "a@[192.0.2.1]", "a@<b.example>", "a@ <b.example> ", "a@b.example.",
    "a@co.uk", "a@x.co.uk", "a@monkey.org", "a@x.monkey.org", "a@amonkey.org", "a@monkey.org.",
    "a@MONKEY.ORG", "a@taint.org.example", "a@b\u00fccher.example", "a@xn--bcher-kva.example", "a@.",
    "a@localhost", "a@.example.org", "monkey.org", "a@< b.example >", "a@[]", "a@\u00a0b.example\x1f",
]  # fmt: skip

FILES = [
    None, "", ".", "a", "a.pdf", "A.PDF", "a.pdf.exe", "a.pdf.zip", "a.pdf.docx", "a.txt.exe", "a.exe.pdf",
    "a.pdf .exe", "a.pdf. exe", "a.pdf..exe", "a.pdf.exe.", "a.pdf.exe . ", " a.pdf.exe\t", "a.pdf.exe\n.",
    ".pdf.exe", "pdf.exe", "/tmp/a.b/c.exe", "c:\\x.pdf\\y.exe", "a.pdf/b.exe", "a.pdf\\b.exe", "a/",
    "x\\y/a.jpg.js", "x/y\\a.jpg.js", "a.pdf\u00a0.exe", "a.pdf.\u2003exe", "a.jp\u0261.exe", "a.j\u017f",
    "a.pdf.j\u017f", "a.pdf.pi\ufb00", "a.xhtml", "a.html", "facture.docm", "a.tar.gz", "a.7z", "a.doc.rar",
    "a.pdf.ht\u1e97l", "r\u00e9sum\u00e9.pdf", "a.\u202efdp.exe", "a.pdf\x00.exe", "a.exe/", "a.exe\\",
]  # fmt: skip
FILE_PIECES = [
    "a", ".", ".", ".pdf", ".PDF", ".exe", ".zip", ".docx", ".htm", ".js", ".jpg", ".txt", " ", "/", "\\",
    "\t", "\u00a0", "\u017f", ".rar", ".xls",
]  # fmt: skip
CONTENT_TYPES = [
    "", "application/pdf", "Application/PDF", "application/zip", "application/x-zip-compressed",
    "application/msword", "application/vnd.ms-excel", "application/x-msdownload",
    "application/x-dosexec", "application/x-rar-compressed", "application/gzip", "text/html",
    "text/plain", "application/octet-stream", "application/pdf ", "application/x-do\u017fexec",
]  # fmt: skip
FAMILIES = [None, "pdf", "zip", "ole", "exe", "rar", "7z", "gzip", "image", "html"]
BYTES = [
    b"", b"%PDF-1.7", b"%PDF", b" %PDF-", b"PK\x03\x04x", b"PK\x05\x06", b"PK\x01\x02", b"MZ", b"M",
    b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", b"\xd0\xcf\x11\xe0", b"\x7fELF\x02", b"Rar!\x1a\x07\x00",
    b"7z\xbc\xaf\x27\x1c", b"\x1f\x8b\x08", b"\x89PNG\r\n\x1a\n", b"\x89PNG\n", b"\xff\xd8\xff\xe0",
    b"GIF87a", b"GIF89a", b"GIF88a", b"BM", b"<!DOCTYPE HTML>", b"<!doctype  html", b"<HTML>", b"<Head",
    b"<body", b"<script>", b"<p>", b"\xef\xbb\xbf<html", b"\xbf\xef \r\n\t<html", b"\x0b<html", b"\x00<html",
    b" " * 507 + b"<html>", b" " * 508 + b"<html>", b" " * 600 + b"<html>", b" " * 20, b"\xc3\x89<html",
]  # fmt: skip


def json_value(value: Any) -> Any:
    if dataclasses.is_dataclass(value) and not isinstance(value, type):
        return dataclasses.asdict(value)
    return sorted(value) if isinstance(value, (set, frozenset)) else value


def write(name: str, function: Callable[..., Any], inputs: Iterable[Any]) -> None:
    """A tuple is several arguments. JSON escapes keep every odd character visible."""
    cases = {}
    for given in inputs:
        arguments = given if isinstance(given, tuple) else (given,)
        shown = given.hex() if isinstance(given, bytes) else given
        cases[json.dumps(shown)] = json.dumps(json_value(function(*arguments)))
    rows = ",\n".join(f"[{given}, {answer}]" for given, answer in cases.items())
    (OUT / f"{name}.json").write_text(f"[\n{rows}\n]\n", encoding="ascii")
    print(f"{name}: {len(cases)}")


class Maker:
    """Random texts, the same at each run."""

    def __init__(self, seed: int) -> None:
        self.random = random.Random(seed)

    def texts(self, pieces: list[str], count: int, longest: int) -> list[str]:
        lengths = [self.random.randint(1, longest) for _ in range(count)]
        return ["".join(self.random.choices(pieces, k=length)) for length in lengths]

    def pick(self, values: list[Any]) -> Any:
        return self.random.choice(values)


def folding_hosts() -> list[str]:
    """Every character whose `casefold` is not its `lower`, so that Rust finds the same."""
    odd = [c for c in map(chr, range(sys.maxunicode + 1)) if c.casefold() != c.lower()]
    old = [c for c in odd if unicodedata.ucd_3_2_0.category(c) != "Cn"]
    return [f"x{c}y.example.com" for c in old]


def suffix_hosts(maker: Maker) -> list[str]:
    suffixes = psl.default_list()
    chosen = [
        *maker.random.sample(sorted(suffixes.rules), 400),
        *sorted(suffixes.wildcards),
        *sorted(suffixes.exceptions),
    ]
    return [prefix + name for name in chosen for prefix in ("", "a.", "b.a.")]


def shared(features: dict[str, float]) -> dict[str, float]:
    """What Rust must find. A zero is left out, as in the golden files."""
    return {
        name: value for name, value in features.items() if value and name not in NOT_IN_THE_MODEL
    }


def url_features(links: list[str], anchors: list[list[str]]) -> dict[str, float]:
    found = urls.url_features(links, [Anchor(href=href, text=text) for href, text in anchors])
    return shared(found)


def as_stored(fields: dict[str, Any]) -> dict[str, Any]:
    """`Email` cleans its fields when it is built. Rust receives them after that step."""
    return Email(**fields).model_dump(mode="json", exclude_defaults=True)


def header_features(fields: dict[str, Any]) -> dict[str, float]:
    return shared(headers.header_features(Email(**fields)))


def attachment(fields: dict[str, Any]) -> Attachment:
    return Attachment(**{"size": 0, "sha256": "0" * 64, **fields})


def attachment_features(files: list[dict[str, Any]]) -> dict[str, float]:
    email = Email(attachments=tuple(map(attachment, files)))
    return shared(headers.attachment_features(email))


def address_vectors(maker: Maker) -> None:
    all_urls = URLS + maker.texts(URL_PIECES, 1500, 9)
    all_urls += ["http://" + text for text in maker.texts(URL_PIECES, 1500, 7)]
    write("parse_url", urls.parse_url, all_urls)

    ips = [url.removeprefix("http://").strip("[]") for url in URLS if url.startswith("http://")]
    pieces = [":", ":", "::", "0", "1", "ffff", "12345", "1.2.3.4", ".", "255", "%a", "g", "/"]
    write("is_ip_host", urls.is_ip_host, ips + maker.texts(pieces, 1500, 16))

    hosts = HOSTS + folding_hosts() + suffix_hosts(maker) + maker.texts(HOST_PIECES, 2000, 9)
    write("registrable_domain", psl.registrable_domain, hosts)

    targets = [
        "https://paypal.com/x",
        "http://evil.example",
        "http://192.0.2.1",
        "mailto:a@b.example",
    ]
    texts = [
        *NAMES,
        "www.paypal.com",
        "192.0.2.1",
        "Go to https://PAYPAL.com/login",
        "evil.example",
    ]
    pairs = [(target, text) for target in targets for text in texts]
    pairs += [(maker.pick(URLS), maker.pick(texts)) for _ in range(400)]
    write(
        "anchor_mismatch",
        lambda href, text: urls.anchor_mismatch(Anchor(href=href, text=text)),
        pairs,
    )
    lists = [([], [])] + [
        (
            [maker.pick(URLS) for _ in range(maker.random.randint(0, 8))],
            [[maker.pick(targets), maker.pick(texts)] for _ in range(maker.random.randint(0, 4))],
        )
        for _ in range(400)
    ]
    write("url_features", url_features, lists)


def header_vectors(maker: Maker) -> None:
    known = [address for address in ADDRESSES if address is not None]
    write(
        "domain_of", headers.domain_of, known + maker.texts([*HOST_PIECES, "@", ">", " "], 500, 7)
    )
    domains = [None, "", "a.example", "b.example"]
    write("differs", headers.differs, [(one, other) for one in domains for other in domains])
    names = NAMES + maker.texts(NAME_PIECES, 1500, 10)
    write("display_name_domains", headers.display_name_domains, names)
    write("brands_in", headers.brands_in, names)

    ids = [
        None,
        "",
        "<a@b.example>",
        "a@c.example",
        "<>",
        "<a>",
        "< a@mail.b.example >",
        "<b.example>",
    ]
    fields = {
        "from_name": [None, *names],
        "from_address": ADDRESSES,
        "reply_to": ADDRESSES,
        "return_path": ADDRESSES,
        "message_id": ids,
        "date": [None, "2026-10-29T10:00:00Z"],
    }
    emails = [{"from_name": name, "from_address": "a@b.example"} for name in names]
    emails += [{name: maker.pick(choices) for name, choices in fields.items()} for _ in range(1000)]
    write("header_features", header_features, map(as_stored, emails))


def file_vectors(maker: Maker) -> None:
    names = FILES + maker.texts(FILE_PIECES, 600, 7)
    known = [name for name in names if name is not None]
    write("double_extension", headers.double_extension, known)
    files = [
        {"filename": name, "content_type": kind, "detected_type": family}
        for name in (None, "a.pdf", "a.PDF.zip", "a.unknown")
        for kind in CONTENT_TYPES
        for family in FAMILIES
    ]
    files += [
        {
            "filename": maker.pick(names),
            "content_type": maker.pick(CONTENT_TYPES),
            "detected_type": maker.pick(FAMILIES),
        }
        for _ in range(400)
    ]
    write("type_mismatch", lambda fields: headers.type_mismatch(attachment(fields)), files)
    groups = [[maker.pick(files) for _ in range(maker.random.randint(0, 6))] for _ in range(300)]
    write("attachment_features", attachment_features, groups)

    pieces = [
        b" ",
        b"\n",
        b"\xef",
        b"\xbb",
        b"\xbf",
        b"<",
        b"<html",
        b"<BODY",
        b"MZ",
        b"PK",
        b"\x03\x04",
    ]
    mixed = [
        b"".join(maker.random.choices(pieces, k=maker.random.randint(1, 6))) for _ in range(300)
    ]
    write("sniff", sniff, BYTES + mixed)


def entropy_and_brand_vectors(maker: Maker) -> None:
    """Many hosts: one more bit of rounding in the sum shows on a few of them only."""
    letters = "abcdefghijklmnopqrstuvwxyz0123456789-."
    hosts = [
        "".join(maker.random.choices(letters, k=maker.random.randint(1, 60))) + ".example"
        for _ in range(2000)
    ]
    others = maker.texts(HOST_PIECES, 500, 9)
    write("shannon_entropy", urls.shannon_entropy, ["", "aaaa", "\u00e9t\u00e9", *hosts, *others])

    names = [None, *NAMES, *maker.texts(NAME_PIECES, 500, 6)]
    domains = [None, "", "paypal.com", "secure-paypal.example", "wells-fargo.com", "evil.example"]
    pairs = [(name, domain) for name in names for domain in domains]
    write("brand_mismatch", headers.brand_mismatch, pairs)


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    maker = Maker(20261226)
    address_vectors(maker)
    header_vectors(maker)
    file_vectors(maker)
    entropy_and_brand_vectors(maker)  # Last, so that the other files keep their random texts.


if __name__ == "__main__":
    main()
