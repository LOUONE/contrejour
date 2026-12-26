"""Write crates/core/tests/vectors/parse/*.json: made-up raw emails, and what mailguard reads in them.

    cd ../mailguard && uv run python ../contrejour/scripts/make_parse_vectors.py

- `traps.json`: one email per trap, chosen by hand, with a name.
- `charsets.json`: one email per charset, with one header for each byte above 127.
- `asian.json`: Chinese, Japanese and Korean charsets.
- `differences.json`: where Rust does not follow Python, on purpose.
- `random.json`: emails built from pieces that matter, always the same ones.

Each case has the bytes of the file in base64 and the `Email` that Python 3.14 gives. Nothing here
comes from a real email.
"""

from __future__ import annotations

import base64
import json
import random
import sys
from pathlib import Path
from typing import Any

from mailguard.parsing.parser import parse_email

OUT = Path(__file__).resolve().parent.parent / "crates/core/tests/vectors/parse"
RANDOM_CASES = 400

HEAD = b"From: Alice <alice@example.org>\nTo: bob@example.org\nSubject: Hi\n"


def b64(data: bytes) -> bytes:
    return base64.b64encode(data)


def subject(value: bytes) -> bytes:
    return b"From: a@example.org\nSubject: " + value + b"\n\nbody\n"


def sender(value: bytes) -> bytes:
    return b"From: " + value + b"\nReply-To: " + value + b"\nTo: " + value + b"\n\nbody\n"


def body(headers: bytes, content: bytes) -> bytes:
    return HEAD + headers + b"\n" + content


def mixed(*parts: bytes, boundary: bytes = b"b", end: bytes = b"--b--\n") -> bytes:
    head = b'Content-Type: multipart/mixed; boundary="' + boundary + b'"\n'
    return body(head, b"".join(b"--b\n" + part for part in parts) + end)


def attached(name: bytes, content: bytes = b"%PDF-1.7") -> bytes:
    head = b"Content-Type: application/pdf\nContent-Disposition: attachment; " + name
    return mixed(b"\ntext\n", head + b"\nContent-Transfer-Encoding: base64\n\n" + b64(content) + b"\n")


def dated(value: bytes) -> bytes:
    return b"From: a@example.org\nDate: " + value + b"\n\nbody\n"


SUBJECTS = [
    b"", b"   ", b"plain", b"two\n lines", b"two\r\n\tlines \r\n  more", b"\n late start",
    b"=?utf-8?q?caf=C3=A9?=", b"=?UTF-8?Q?caf=c3=a9_noir?=", b"=?utf-8?b?w6l0w6k=?=", b"=?utf-8?B?w6l0w6k?=",
    b"=?utf-8?b?w6l0w6?=", b"=?utf-8?b?w?=", b"=?utf-8?b?w?= \n ", b"=?utf-8?b?!!!!?=", b"=?utf-8?b??=", b"=?utf-8?q??=",
    b"=?iso-8859-1?q?=E9t=E9?=", b"=?windows-1252?q?=80_=81?=", b"=?us-ascii?q?=E9?=",
    b"=?x-unknown?q?=C3=A9?=", b"=?x-unknown?q?=E9?=", b"=?utf-8?q?=E9?=", b"=??q?=C3=A9?=",
    b"=?utf-8?x?abc?=", b"=?utf-8?q?no end", b"=?utf-8?q?a b?= c", b"=?utf-8*en?q?a?=",
    b"=?utf-8?q?a?= =?utf-8?q?b?=", b"=?utf-8?q?a?=\n =?utf-8?q?b?=", b"=?utf-8?q?a?==?utf-8?q?b?=",
    b"=?utf-8?q?=C3?= =?utf-8?q?=A9?=", b"=?utf-8?q?=C3?= =?iso-8859-1?q?=A9?=",
    b"a =?utf-8?q?b?= c =?utf-8?q?d?= e", b"a=?utf-8?q?b?=c", b"one\n two =?utf-8?q?x?=\n three\n four",
    b"=?utf-8?q?a?= \x0c =?utf-8?q?b?=", b"=?utf-8?q?a\n b?=", b"=?utf-8\n ?q?a?=", b"a\x0b=?utf-8?q?b?=\x1cc",
    b"=?utf-8?q?a?= =?utf-8?q? ?= =?utf-8?q?b?=", b"=?utf-8?q?=?=", b"=?utf-8?q?=4?=", b"=?utf-8?q?=zz?=",
    b"=?utf-8?q?a?b?=", b"=?utf-8?q??=?=", b"=?=?utf-8?q?a?=", b"?= =?utf-8?q?a?= ?=", b"=?utf-8?q?=41=5f_?=",
    b"caf\xc3\xa9", b"caf\xe9", b"caf\xc3\xa9 =?utf-8?q?=C3=A9?=", b"\xff\xfe", b"zero \x00 here",
    b"=?a\x00b?q?x?=", b"=?utf-7?q?+AOk-?=", b"=?utf-7?q?+AOk?=", b"=?utf-7?q?a+?=", b"=?utf-7?q?+-?=",
    b"=?utf-7?q?+!?=", b"=?utf-7?q?+AOl-?=", b"=?utf-7?q?+2D3eAA-?=", b"=?utf-16?b?//5hAGIA?=",
    b"=?utf-16?b?/v8AYQBi?=", b"=?utf-16le?b?YQBiAA==?=", b"=?utf-16be?b?AGEAYg==?=", b"=?utf-16?b?YQ==?=",
    b"=?utf-8-sig?b?77u/YQ==?=", b"=?utf-8?b?77u/YQ==?=", b"=?UTF 8?q?=C3=A9?=", b"=?latin.1?q?=E9?=",
    b"=?-iso--8859--1-?q?=E9?=", b"=?iso-8859-8-i?q?=E0?=", b"=?cp819?q?=E9?=",
]
# Found later. Not in `SUBJECTS`, because that would change every case of `random.json`.
LATER_SUBJECTS = [b"=?latin.1?q?=C3=A9?=", b"=?iso-8859.1?q?=C3=A9?="]
SENDERS = [
    b"", b"alice@example.org", b"<alice@example.org>", b"Alice <alice@example.org>", b"ALICE@EXAMPLE.ORG",
    b'"Alice, A." <alice@example.org>', b"Alice, A. <alice@example.org>", b"Alice", b'"Alice"', b"alice@",
    b"@example.org", b"<>", b"< >", b"<alice>", b"a@example.org b@example.org", b"a@example.org, b@example.org",
    b"a@example.org,, b@example.org", b"a@example.org,", b", a@example.org", b"a@example.org; b@example.org",
    b"a@example.org <b@example.org>", b'"a@example.org" <b@example.org>', b"a@evil.example@bank.example",
    b"Alice (work) <alice@example.org>", b"alice@example.org (Alice)", b"(Alice) alice@example.org",
    b"a (x) b@example.org", b"a(x)@example.org", b"Alice (a (b) c) <a@example.org>", b"Alice (open <a@example.org>",
    b"Alice) <a@example.org>", b'"(" <a@example.org>', b'"\\"" <a@example.org>', b'"a\\\\" <a@example.org>',
    b'"open <a@example.org>', b'"a" "b" <a@example.org>', b'a"b"c <a@example.org>', b'"a b"@example.org',
    b'"a\\"b"@example.org', b"a . b @ example . org", b"a b@example.org", b"a.b.@example.org",
    b"<@x.example,@y.example:a@example.org>", b"<@x.example:a@example.org>", b"<a@example.org", b"a@example.org>",
    b"<<a@example.org>>", b"Alice <a@example.org> tail", b"Alice<a@example.org>", b"<a@example.org>Alice",
    b"a@[192.0.2.1]", b"a@[192.0.2.1", b"<a@[192.0.2.1]>", b"[a]@example.org", b"friends: a@example.org, b@example.org;",
    b"undisclosed-recipients:;", b"undisclosed-recipients: ;", b"a:b:c@example.org", b"a@example.org:80",
    b"a:", b":", b";", b"@", b"@@", b".", b"..", b"a..b@example.org", b".a@example.org", b"Dr. A. <a@example.org>",
    b"a\\@b@example.org", b"\\", b"a@example.org\\", b"=?utf-8?q?Al=2C_ice?= <a@example.org>",
    b"=?utf-8?q?=C3=89lo=C3=AFse?= <E@EXAMPLE.ORG>", b"=?utf-8?q?a=40b.example?=", b"\xc3\x89ric <e@example.org>",
    b"\xe9ric <e@example.org>", b"a@ex\xc3\xa9mple.org", b"Alice\n <alice@example.org>", b"Alice <alice@\n example.org>",
    b'"Ali\n ce" <alice@example.org>', b"Alice <mailto:a@example.org>", b"'a@example.org'", b"a@example.org.",
    b"Alice <a@example.org>, Bob", b"Alice <a@example.org> (x), Bob <b@example.org> (y)", b"\x00 <a@example.org>",
    b"Alice\t<a@example.org>", b"a@b\x0bc.example", b"a\xc2\xa0b <a@example.org>", b"=?utf-8?q?=C2=A0a=40b.example=C2=A0?=",
]
NAMES = [
    b"filename=a.pdf", b'filename="a.pdf"', b'filename="a;b.pdf"', b'filename="a\\"b.pdf"', b'filename="a\\\\b.pdf"',
    b'filename="a.pdf', b"filename='a.pdf'", b"filename=<a.pdf>", b'filename="<a.pdf>"', b'filename="\\"a.pdf\\""',
    b"filename=", b'filename=""', b"filename", b'filename="  "', b"filename = a.pdf ; x=y", b"FILENAME=a.pdf",
    b"filename=a b.pdf", b"filename=a.pdf; filename=b.pdf", b"filename*=utf-8''caf%C3%A9.pdf",
    b"filename*=UTF-8'fr'caf%C3%A9.pdf", b"filename*=iso-8859-1''caf%E9.pdf", b"filename*=''a%E9.pdf",
    b"filename*=x-unknown''a%E9.pdf", b"filename*=utf-8''a%E9.pdf", b"filename*=us-ascii''a%E9.pdf",
    b"filename*=caf%C3%A9.pdf", b"filename*=utf-8'a.pdf", b'filename*="utf-8\'\'a%20b.pdf"', b"filename*=utf-8''a%2.pdf%",
    b"filename*0=a; filename*1=b.pdf", b"filename*1=b.pdf; filename*0=a", b'filename*0="a "; filename*1="b.pdf"',
    b"filename*0*=utf-8''caf%C3; filename*1*=%A9.pdf", b"filename*0*=utf-8''a%20; filename*1=%20.pdf",
    b"filename*1=b; filename*3=d", b"filename*=utf-8''a.pdf; filename=b.pdf", b"filename=b.pdf; filename*=utf-8''a.pdf",
    b"filename*=a; filename*0=b", b"filename*=a; filename*1=b", b"filename*x=a.pdf", b"filename**=a.pdf",
    b"filename*0*0=a.pdf", b"filename*99999999999999999999999=a.pdf; filename*2=b", b"filename*0=a; filename*0=b",
    b"filename==?utf-8?q?caf=C3=A9.pdf?=", b'filename="=?utf-8?q?caf=C3=A9.pdf?="', b'filename="=?utf-8?b?!?="',
    b'filename="caf\xc3\xa9.pdf"', b'filename="caf\xe9 =?utf-8?q?x?=.pdf"', b"filename*=utf-8''%C3%A9=?utf-8?q?x?=.pdf",
    b'filename="a.pdf\n .exe"', b'filename="a\r\n\tb.pdf"', b"filename*=a%00b''x", b"filename*=windows-1252''%80%81",
    b"filename*=utf-7''+AOk-", b"filename*=utf-16''a", b'filename="a.pdf"; name="b.pdf"', b";;;filename=a.pdf",
    b'x="a;b"; filename=c.pdf', b'x="a\\";b; filename=c.pdf', b'x="; filename=c.pdf', b'filename=c.pdf"; x="',
]
TYPES = [
    b"", b"text/plain", b"TEXT/HTML", b"text/html ", b"text", b"text/", b"/plain", b"text/plain/x", b"text/html;",
    b"text/html; charset=iso-8859-1", b'text/html; charset="iso-8859-1"', b"text/html; charset='iso-8859-1'",
    b"text/html; charset=\"iso-8859-1", b"text/html; charset=<iso-8859-1>", b"text/html; charset=", b"text/html charset=x",
    b"text/plain; charset=x-unknown", b"text/plain; charset=us-ascii", b"text/plain; charset=utf-16",
    b"text/plain; charset=utf-7", b"text/plain; charset*=us-ascii''iso-8859-1", b"text/plain; charset*=''latin1",
    b"text/plain; charset*0=iso-; charset*1=8859-1", b"text/plain; charset=\xc3\xa9", b"text/plain; charset=a\x00b",
    b"text/plain; charset*=%C3%A9''x", b"text/plain; charset=utf-8; charset=latin1", b"charset=latin1",
    b"text/plain; name=a.txt", b"text/plain; name=\"\"", b"text/calendar", b"text/pl\xc3\xa9in", b"text/plain (comment)",
    b"multipart/mixed", b"multipart/mixed; boundary=", b"multipart/mixed; boundary=x", b"multipart/", b"multipart",
    b"multipart/mixed; name=a.txt", b"message/rfc822", b"message/partial", b"message/delivery-status", b"image/png",
    b"text/plain\n ; charset=latin1", b"text/plain;\n\tcharset=latin1", b"\n text/html",
]
ENCODINGS = [b"7bit", b"8bit", b"BASE64", b" base64 ", b"base64;", b"quoted-printable", b"Quoted-Printable", b"x-uuencode", b"uue", b"bogus", b"base64\xe9"]
CONTENTS = [
    b"", b"\n", b"caf\xc3\xa9 https://example.org/a\n", b"caf\xe9\r\n", b"a=3D=\r\nb=\n c=zz ==41 =4 =", b"=E9 =C3=A9 =\r x\ny",
    b"a=20 \nb=09\t\nc", b"PGI+aGk8L2I+", b"PGI+a Gk8\nL2I+\r\n", b"PGI+aGk8L2I", b"PGI+aGk8L2", b"PGI+aGk8L", b"PGI+=aGk8", b"YQ==YQ==",
    b"YQ==\ntrailer text", b"YWI=!", b"====", b"!!!!", b"TVqQAAMAAAAEAAAA", b"JVBERi0xLjcK", b"begin 644 a.txt\n#86)C\n \nend\n",
    b"begin 644 a.txt\n#86)C\n`\nend\nafter", b"begin 644 a.txt\n#86)C", b"begin 9 a\n#86)C\nend", b"x\nbegin 600 a b\n#86)Cxxxx\nend",
    b"begin 600 a\n\nend", b"begin 600 a\n#8\nend", b"<html><a href='http://a.example/x'>b</a></html>", b"+AOk- +2D3eAA- +2D0-", b"\x00\x01\x02",
]
DATES = [
    b"Thu, 29 Oct 2026 10:00:00 +0200", b"Thu, 29 Oct 2026 10:00:00 +0000", b"Thu, 29 Oct 2026 10:00:00 -0000", b"29 Oct 2026 10:00 GMT",
    b"Thu 29 Oct 2026 10:00:00", b"Thu,29 Oct 2026 10:00:00 EST", b"Oct 29, 2026 10:00:00 PDT", b"Thu, 29 October 2026 10:00:00 +0530",
    b"29-Oct-26 10:00:00 GMT", b"Thursday, 29-Oct-26 10:00:00 GMT", b"29 Oct 2026 10:00:00+0200", b"29 Oct 2026 10:00:00-0000",
    b"29 Oct 99 10:00:00 -0130", b"29 Oct 68 10.30 Z", b"29 Oct 2026 10.30.15 Z", b"29 Oct 10:00:00 2026", b"29 Oct 10:00:00 2026 GMT",
    b"Thu Oct 29 10:00:00 2026", b"Thu Oct 29 10:00:00 GMT 2026", b"32 Oct 2026 10:00:00 GMT", b"29 Feb 2026 10:00:00 GMT",
    b"29 Feb 2024 10:00:00 GMT", b"29 Oct 2026 24:00:00 GMT", b"29 Oct 2026 10:00:60 GMT", b"29 Oct 2026 10:00:00 +2400",
    b"29 Oct 2026 10:00:00 +2359", b"29 Oct 2026 10:00:00 (CET)", b"29 Oct 2026 10:00:00 +0200 (CEST)", b"29 Oct 2026", b"2026-10-29",
    b"2026-10-29T10:00:00Z", b"nonsense", b"29 Okt 2026 10:00:00 +0100", b", 29 Oct 2026 10:00:00", b"a b c d e", b"29 Oct , 10:00:00 GMT",
    b"29 Oct 2026 , GMT", b"29 Oct 2026 10:0_0:00 GMT", b"+29 Oct 2026 10:00:00 GMT", b"29 Oct 0 10:00 GMT", b"29 Oct 100 10:00 GMT",
    b"29 Oct 99999 10:00 GMT", b"=?utf-8?q?29_Oct_2026_10=3A00?=", b"29 Oct 2026 10:00:00 99999999999999999999", b"29 Oct x 10:00 2026", b"1 a - b",
]


def structures() -> dict[str, bytes]:
    text = b"Content-Type: text/plain\n\n"
    html = b"Content-Type: text/html\n\n"
    inner = b'Content-Type: multipart/alternative; boundary="c"\n\n'
    status = b"Content-Type: message/delivery-status\n\n"
    deep = b"".join(b'Content-Type: multipart/mixed; boundary="b%d"\n\n--b%d\n' % (i, i) for i in range(30))
    head = b'Content-Type: multipart/mixed; boundary="b"\n'
    digest = b'Content-Type: multipart/digest; boundary="b"\n'
    return {
        "empty": b"", "one-newline": b"\n", "only-text": b"just text", "no-blank-line": b"Subject: a\njust text\nTo: b",
        "only-headers": b"Subject: a\nFrom: b@example.org", "crlf": HEAD.replace(b"\n", b"\r\n") + b"\r\nbody\r\n",
        "cr-only": HEAD.replace(b"\n", b"\r") + b"\rbody\r", "mixed-ends": b"Subject: a\r\nTo: b@example.org\r\r\nbody",
        "starts-blank": b"\nSubject: a\n\nbody", "starts-folded": b" folded\nSubject: a\n b\n\nbody",
        "mbox": b"From alice Thu Oct 29\nSubject: a\n\nbody", "mbox-late": b"Subject: a\nFrom alice\n folded\nTo: b@example.org\n\nbody",
        "mbox-last": b"Subject: a\nFrom alice\n\nbody", "mbox-last-no-blank": b"Subject: a\nFrom alice\nbody text",
        "mbox-only": b"From alice", "mbox-last-multipart": HEAD + head + b"From alice\n\n--b\n\nx\n--b--\n",
        "mbox-last-no-boundary": HEAD + head + b"From alice\n\nx\n", "no-name": b": value\n folded\nSubject: a\n\nbody",
        "space-in-name": b"Subject : a\n\nbody", "odd-name": b"X!#$%&'()*;<>?@[]^_`{|}~: a\n\nbody", "name-8bit": b"Suj\xe9t: a\n\nbody",
        "same-header-twice": b"Subject: a\nSubject: b\nFrom: a@example.org\nFrom: b@example.org\nTo: c@example.org\nTo: d@example.org\n\n",
        "two-from-one-broken": b"To: a@example.org, \"x\nTo: b@example.org\n\nbody",
        "value-empty": b"Subject:\nTo:\nFrom:\nDate:\nMessage-ID:\n\nbody", "message-id": b"Message-ID:  <a@example.org> \n\nbody",
        "return-path": b"Return-Path: <>\nReply-To: Bob <BOB@example.org>\n\nbody", "tab-separator": b"Subject:\ta\n\t\n b\n \t\n\nbody",
        "one-part": mixed(text + b"a\n"), "two-texts": mixed(text + b"a\n", text + b"b\n"), "text-html": mixed(text + b"a\n", html + b"<b>b</b>\n"),
        "part-without-headers": mixed(b"\na\n"), "part-without-blank": mixed(b"a\nb\n"), "part-empty": mixed(b"", b""), "part-one-newline": mixed(b"\n", b"\n"),
        "no-end": mixed(text + b"a\n", end=b""), "no-end-no-newline": mixed(text + b"a", end=b""), "end-first": body(head, b"pre\n--b--\npost\n--b\n\nx\n"),
        "text-around": body(head, b"before\n--b\n\nin\n--b--\nafter\n--b\n\nlate\n"), "boundary-spaces": body(head, b"--b \t\n\na\n--b--  \n"),
        "boundary-longer": body(head, b"--b\n\na\n--bc\n--b-\n--b--x\n--b--\n"), "boundary-missing": body(head, b"a\n--c\n\nb\n"),
        "boundary-crlf": body(head, b"--b\r\n\r\na\r\n\r\n--b--\r\n"), "boundary-cr": body(head, b"--b\r\ra\r--b--\r"), "boundary-indented": body(head, b" --b\n\na\n --b--\n"),
        "boundary-with-space": mixed(text + b"a\n", boundary=b"b "), "boundary-8bit": body(b'Content-Type: multipart/mixed; boundary="\xc3\xa9"\n', b"--\xc3\xa9\n\na\n--\xc3\xa9--\n"),
        "boundary-empty": body(b'Content-Type: multipart/mixed; boundary=""\n', b"--\n\na\n----\n"), "boundary-rfc2231": body(b"Content-Type: multipart/mixed; boundary*0=\"a\"; boundary*1=\"b\"\n", b"--ab\n\nx\n--ab--\n"),
        "boundary-encoded": body(b"Content-Type: multipart/mixed; boundary*=utf-8''a%62\n", b"--ab\n\nx\n--ab--\n"),
        "boundary-folded": body(b"Content-Type: multipart/mixed;\n boundary=\"a\n b\"\n", b"--a\n b\n\nx\n--a b--\n"),
        "nested": mixed(inner + b"--c\n" + text + b"a\n--c\n" + html + b"<i>b</i>\n--c--\n", text + b"end\n"),
        "nested-no-end": mixed(inner + b"--c\n" + text + b"a\n", text + b"end\n"), "nested-same-boundary": mixed(head + b"\n--b\n\na\n--b--\n", text + b"b\n"),
        "nested-no-boundary": mixed(b"Content-Type: multipart/mixed\n\nkept\n", text + b"b\n"), "nested-not-found": mixed(inner + b"kept\n\n", text + b"b\n"),
        "nested-outer-end": mixed(inner + b"--c\n" + text + b"a\n"), "deep": HEAD + deep + b"\nbottom\n",
        "rfc822": mixed(b"Content-Type: message/rfc822\n\nSubject: in\nFrom: x@example.org\n\ninside\n", text + b"b\n"),
        "rfc822-html": body(b"Content-Type: message/rfc822\n", b"Subject: in\nContent-Type: text/html\n\n<p>inside</p>\n"),
        "rfc822-base64": mixed(b"Content-Type: message/rfc822\nContent-Transfer-Encoding: base64\n\n" + b64(b"Subject: in\n\ninside") + b"\n"),
        "rfc822-multipart": mixed(b"Content-Type: message/rfc822\n\n" + inner + b"--c\n\na\n--c--\n", text + b"b\n"),
        "rfc822-no-boundary": mixed(b"Content-Type: message/rfc822\n\nContent-Type: multipart/mixed\n\nkept\n\n", text + b"b\n"),
        "rfc822-empty": body(b"Content-Type: message/rfc822\n", b""), "rfc822-mbox": body(b"Content-Type: message/rfc822\nFrom x\n", b"Subject: in\n\ninside"),
        "digest": body(digest, b"--b\n\nSubject: one\n\nfirst\n--b\nContent-Type: text/plain\n\nplain\n--b--\n"), "digest-empty": body(digest, b"--b\n--b\n\n--b--\n"),
        "status": body(status[:-1], b"Reporting-MTA: dns; a\n\nFinal-Recipient: rfc822; b\n\n"), "status-in-report": mixed(status + b"A: b\n\nC: d\n\nE: f\n", text + b"x\n"),
        "status-blank-lines": body(status[:-1], b"\n\n\nA: b\n\n\n"), "status-text": body(status[:-1], b"no header here\nmore\n\nA: b\nstop\n"),
        "status-empty": body(status[:-1], b""), "status-multipart": body(status[:-1], b"Content-Type: multipart/mixed; boundary=x\n\n--x\n\na\n\n--x--\n"),
        "inline-named-text": mixed(b"Content-Type: text/plain; name=notes.txt\n\na\n"), "attached-text": mixed(b"Content-Disposition: attachment\n\na\n"),
        "attached-html": mixed(b"Content-Type: text/html\nContent-Disposition: ATTACHMENT ; x=y\n\n<b>\n"), "inline-html": mixed(b"Content-Type: text/html\nContent-Disposition: inline\n\n<b>a</b>\n"),
        "attached-main": HEAD + b"Content-Disposition: attachment; filename=a.txt\n\nbody", "opaque-base64": body(b"Content-Type: multipart/mixed\nContent-Transfer-Encoding: base64\n", b64(b"hidden")),
        "two-charsets": mixed(b"Content-Type: text/plain; charset=latin1\n\n\xe9\n", b"Content-Type: text/plain; charset=utf-8\n\n\xc3\xa9\n"),
        "too-many-groups": sender(b"a:" * 1200), "too-many-comments": sender(b"(" * 700 + b")" * 700 + b" a@example.org"),
    }


def traps() -> dict[str, bytes]:
    cases = structures()
    for i, value in enumerate(SUBJECTS):
        cases[f"subject-{i}"] = subject(value)
    for i, value in enumerate(LATER_SUBJECTS):
        cases[f"later-subject-{i}"] = subject(value)
    for i, value in enumerate(SENDERS):
        cases[f"sender-{i}"] = sender(value)
    for i, value in enumerate(DATES):
        cases[f"date-{i}"] = dated(value)
    for i, value in enumerate(NAMES):
        cases[f"name-{i}"] = attached(value)
    for i, value in enumerate(TYPES):
        cases[f"type-{i}"] = body(b"Content-Type: " + value + b"\n", b"caf\xe9 +AOk- <b>x</b>\n")
    for i, encoding in enumerate(ENCODINGS):
        cases[f"encoding-{i}"] = body(b"Content-Transfer-Encoding: " + encoding + b"\n", b"PGI+aGk8L2I+ =41\n")
    for i, content in enumerate(CONTENTS):
        for encoding in (b"base64", b"quoted-printable", b"x-uuencode"):
            head = b"Content-Type: application/octet-stream\nContent-Transfer-Encoding: " + encoding + b"\n"
            text = b"Content-Transfer-Encoding: " + encoding + b"\n\n" + content
            cases[f"content-{i}-{encoding.decode()}"] = mixed(text + b"\n", head + b"\n" + content + b"\n")
    return cases


CHARSETS = (  # noqa: SIM905
    "us-ascii utf-8 iso-8859-1 iso-8859-2 iso-8859-3 iso-8859-4 iso-8859-5 iso-8859-6 iso-8859-7 iso-8859-8 iso-8859-9 "
    "iso-8859-10 iso-8859-13 iso-8859-14 iso-8859-15 iso-8859-16 windows-1250 windows-1251 windows-1252 windows-1253 "
    "windows-1254 windows-1255 windows-1256 windows-1257 windows-1258 windows-874 koi8-r koi8-u macintosh cp850 tis-620"
).split()


def asian() -> dict[str, bytes]:
    """Chinese, Japanese and Korean charsets. Rust borrows their tables from the caller."""
    text = "\u4f60\u597d \u3053\u3093 \uc548\ub155"
    letters_of = {"gb2312": text[:2], "big5": text[:2], "shift_jis": text[3:5], "euc-jp": text[3:5], "iso-2022-jp": text[3:5], "euc-kr": text[6:]}
    cases = {
        f"asian-{name}": body(b"Content-Type: text/plain; charset=" + name.encode() + b"\n", letters.encode(name))
        for name, letters in letters_of.items()
    }
    half = "\u4f60".encode("gbk")
    return cases | {
        "gbk-letter-not-in-gb2312": subject(b"=?gb2312?b?" + b64("\u9555".encode("gbk")) + b"?="),
        "gbk": subject(b"=?gbk?b?" + b64("\u9555".encode("gbk")) + b"?="),
        "cut-between-two-words": subject(b"=?gbk?q?=%02X?= =?gbk?q?=%02X?=" % (half[0], half[1])),
        "broken": subject(b"=?gbk?q?a=C4?="),
        "broken-name": attached(b"filename*=gbk''a%C4%E3%FF.pdf"),
        "name": attached(b"filename*=big5''%A7A.pdf"),
        "japanese-marks": body(b"Content-Type: text/plain; charset=iso-2022-jp\n", b"\x1b(B\x1b$B$3\x1b(B\x1b$B$s\x1b(B.\n"),
        "two-lines": subject(b"=?iso-2022-jp?b?" + b64("\u3053".encode("iso-2022-jp")) + b"?=\n =?iso-2022-jp?b?" + b64("\u3093".encode("iso-2022-jp")) + b"?="),
    }


def known_differences() -> dict[str, bytes]:
    """Rust does not follow Python here. `parse_parity.rs` gives the reason for each one."""
    nested = b"".join(b'Content-Type: multipart/mixed; boundary="b%d"\n\n--b%d\n' % (i, i) for i in range(150))
    return {
        "rare-cp437": body(b"Content-Type: text/plain; charset=cp437\n", b"caf\x82"),
        "rare-utf-32": body(b"Content-Type: text/plain; charset=utf-32\n", "caf\u00e9".encode("utf-32")),
        "asian-rare-letter": subject(b"=?shift_jis?b?" + b64(b"\x81\x91") + b"?="),
        "asian-korean-in-pieces": subject(b"=?euc-kr?b?" + b64("\uac02".encode("euc-kr")) + b"?="),
        "name-in-broken-utf-7": attached(b"filename*=utf-7''+!Ok-"),
        "deeper-than-100": HEAD + nested + b"\nbottom\n",
    }


def charsets() -> dict[str, bytes]:
    """One header for each byte, because one byte without a meaning changes a whole header."""
    return {
        name: b"".join(b"X-%02X: =?%s?q?=%02X?=\n" % (i, name.encode(), i) for i in range(128, 256))
        for name in CHARSETS
    }


def pick(rng: random.Random, pieces: list[bytes]) -> bytes:
    return rng.choice(pieces)


def random_value(rng: random.Random) -> bytes:
    """Halves of values glued together: the traps meet each other."""
    halves = []
    for _ in range(rng.randint(1, 3)):
        value = pick(rng, SUBJECTS + SENDERS + NAMES + DATES + TYPES)
        cut = rng.randint(0, len(value))
        halves.append(rng.choice([value, value[:cut], value[cut:]]))
    return rng.choice([b" ", b"", b"; ", b", ", b"\n "]).join(halves)


def random_part(rng: random.Random, depth: int) -> bytes:
    lines = []
    if rng.random() < 0.8:
        lines.append(b"Content-Type: " + (pick(rng, TYPES) if rng.random() < 0.7 else random_value(rng)))
    if rng.random() < 0.5:
        lines.append(b"Content-Disposition: attachment; " + pick(rng, NAMES))
    if rng.random() < 0.5:
        lines.append(b"Content-Transfer-Encoding: " + pick(rng, ENCODINGS))
    if depth < 3 and rng.random() < 0.3:
        mark = rng.choice([b"b", b"c", b"bb"])
        kind = rng.choice([b"mixed", b"digest", b"alternative"])
        lines = [b"Content-Type: multipart/" + kind + b"; boundary=" + mark]
        parts = [b"--" + mark + b"\n" + random_part(rng, depth + 1) for _ in range(rng.randint(0, 3))]
        content = b"\n".join([*parts, rng.choice([b"--" + mark + b"--", b"--" + mark, b"", b"--b--\nx"])])
    elif depth < 3 and rng.random() < 0.1:
        lines = [b"Content-Type: message/" + rng.choice([b"rfc822", b"delivery-status"])]
        content = random_part(rng, depth + 1)
    else:
        content = b"\n".join(pick(rng, CONTENTS) for _ in range(rng.randint(0, 3)))
    rng.shuffle(lines)
    return b"".join(line + b"\n" for line in lines) + rng.choice([b"\n", b"\n", b"\n", b"", b"From x\n\n"]) + content


def random_mail(rng: random.Random) -> bytes:
    head = b""
    for name in (b"From", b"To", b"Subject", b"Date", b"Reply-To", b"Message-ID", b"To", b"Return-Path"):
        if rng.random() < 0.4:
            head += name + b": " + random_value(rng) + b"\n"
    mail = head + random_part(rng, 0)
    if rng.random() < 0.2:
        mail = mail.replace(b"\n", b"\r\n")
    if rng.random() < 0.2:  # One byte is wrong somewhere.
        at = rng.randint(0, len(mail))
        mail = mail[:at] + bytes([rng.choice(b"\x00\t\n\r \"'();:=?\\\xe9<>@")]) + mail[at + rng.randint(0, 1) :]
    return mail


def case(name: str, raw: bytes) -> dict[str, Any]:
    expected = parse_email(raw).model_dump(mode="json", exclude={"defects"})
    for attachment in expected["attachments"]:
        del attachment["sha256"]  # Rust does not compute it.
    return {"name": name, "raw": base64.b64encode(raw).decode(), "email": expected}


def write(name: str, cases: dict[str, bytes]) -> None:
    rows = [json.dumps(case(*item)) for item in cases.items()]
    text = "[\n" + ",\n".join(rows) + "\n]\n"
    (OUT / name).write_text(text, encoding="utf-8", newline="\n")
    print(f"{name}: {len(rows)} cases")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    rng = random.Random(20261226)
    write("traps.json", traps())
    write("charsets.json", charsets())
    write("asian.json", asian())
    write("differences.json", known_differences())
    write("random.json", {f"random-{i}": random_mail(rng) for i in range(RANDOM_CASES)})


if __name__ == "__main__":
    sys.exit(main())
