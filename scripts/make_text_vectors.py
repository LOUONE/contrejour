"""Write what Python answers on made-up text, for the tests of the Rust core.

    cd ../mailguard && uv run python ../contrejour/scripts/make_text_vectors.py

It must run with the Python that trained the model. Everything comes from this file: hand-picked
traps, then strings built from the pieces that matter, with a fixed seed. No real email is read.

It also writes the table of HTML names, crates/core/src/html/entities.txt.
"""

from __future__ import annotations

import json
import random
import re
from collections.abc import Callable
from html.entities import html5
from itertools import groupby
from pathlib import Path
from typing import Any

from mailguard.features.text import lexicon_features, scrubbed_text
from mailguard.parsing.html import read_html
from mailguard.parsing.models import Email
from mailguard.parsing.urls import dedupe, urls_in_html, urls_in_text

CORE = Path(__file__).resolve().parent.parent / "crates/core"
OUT = CORE / "tests/vectors/text"
RANDOM_CASES = 600
EVERY_CHAR = [chr(c) for c in range(0x110000) if not 0xD800 <= c < 0xE000]

HTML_TRAPS = """
|plain text|a < b > c|<|</|</>|</ a>x|<>|< a href=x>y</a>|<a|<a href|<a href=|<a href='x|<a href="x>y</a>z
<a href=x>y|<a href=x>y<a href=z>t</a>|<a href=x/>y</a>|<a href=x />y</a>|<a href='x'/>y</a>|<a/href=x>y</a>
<a//href=x//>y</a>|<a / >y|<A HREF=X>y</A>|<a href = 'x' >y</a>|<a href= 'x>y</a>|<a href='x"y>z</a>
<a href="x"target=b>y</a>|<a href="x"href="y">z</a>|<a href=x href=y>z</a>|<a href>y</a>|<a href="">y</a>
<a href="  ">y</a>|<a href="\r x \t">y</a>|<a href=" ">y</a><a href="z">t</a>|<a =href=x>y</a>|<a href==x>y</a>
<a x='1' href="2" 'q' "r">y</a>|<a x"='b href=c>d</a>|<a x='b href=c>d</a>|<a x ='b href=c>d</a>|<a x= 'b href=c>d
<a"b href=c>d</a>|<a\x0bhref=c>d</a>|<a\x0chref=c>d</a>|<a\xa0href=c>d</a>|<a href=\xa0c\xa0>d</a>|<a href=\x1cc\x1f>d</a>
<area href=x>y|<form action=x>y</form>|<form href=x action=y>|<a action=x>|<img href=x src=y>|<link href=x>|<area href=x/>
<a href=x>www.<b>bank</b>.com</a>|<a href=x> a  <i> b</i>c </a>|a<b>b</b>c|<a href=x></a>|<a href=x>y</a></a>z</a>
<title>t</title>u|<title>a<b>c</title>d|<title>t|<title/>u|<title />u|</title>u|<head>a</head>b|<head>a|<head><head>a</head>b</head>c
<title>&amp;<a href=x></TITLE >b|<title>a</titles>b</title/>c|<title>a</title|<title>a</title x="|<title>a</title x="b">c
<script>a<b "</script>c|<script>&amp;</scrip></script >b|<script>a|<script/>b|<style>a</style>b|<style>a</script>b</style>c
<template>a</template>b|<template>a<template>b</template>c</template>d|<textarea>a&lt;<b>c</b></textarea>d|<textarea>a&lt
<xmp>a&lt;<b>c</xmp>d|<iframe>a<a href=x>b</iframe>c|<noembed>&amp;<i></noembed>|<noframes>&amp;<i></NoFrames>x|<noscript>a<b>c</noscript>
<plaintext>a</plaintext>&amp;<b>|<plaintext/>a<b>c|<SCRIPT>a</script\x0c>b|<script>a</script\x0b>b|<script>a</\u017fcript>b</script>c
<svg><title/>a</svg>|<listing>a<b>c</listing>|<a href=x><title>t</title>y</a>|<a href=x><script>t</script>y</a>
<!-- a -->b|<!-->b|<!--->b|<!---->b|<!----->b|<!--a--!>b|<!--a->b-->c|<!--a|<!--a--|<!--a--!|<!--a-- >b-->c|<!--!>b-->c|<!--a<b>--c>-->d
<!DOCTYPE html>a|<!doctype|<!doctype html "a>b">c|<!>a|<!a>b|<!-a>b|<!|<!-|<![endif]>a|<![if !mso]>a<![endif]>b|<!--[if mso]>a<![endif]-->b
<![CDATA[a>b]]>c|<![CDATA[a>b|<![cdata[a>b]]>c|<![CDATA[]]]>c|<?xml a?>b|<?>a|<?|<?a|<? a > b ?>c|</!a>b|</ >b|</1>b|</a b='>'>c|</a b='>c|</p x= 'y>z
&amp;|&amp|&ampx|&AMP;|&Amp;|&lt;b&gt;|&ltb|&notit;|&notin;|&notin|&noti;|&copy2|&copy=2|&hellip;|&hellip|&nbsp;a&nbsp|&shy;a|&zwnj;b|&NotEqualTilde;
&CounterClockwiseContourIntegral;|&CounterClockwiseContourIntegralx;|&#65;|&#65|&#65x|&#x41;|&#X41|&#x41g|&#x;|&#;|&#|&#x|&|&;|& amp;|&&amp;|&a&amp;|&g;t
&#0;|&#13;|&#x80;|&#146;|&#150;|&#x81;|&#x9f;|&#11;|&#1;|&#127;|&#xfdd0;|&#xffff;|&#x1fffe;|&#xd800;|&#x110000;|&#99999999999999999999;|&#x1F600;|&#0065;
&#\u0661;|&\u00e9;|&am\rp;|&am>p;|&frac12|&frac123|&frac14;|&yacute|&eacute\u00e9|a&Tab;b|a&NewLine;b|&#32;a|&fjlig;|&lt;a href=x&gt;|&#60;a&#62;|a&amp;lt;b
<a href="?a=1&amp;b=2">c</a>|<a href="?a=1&copy=2">c</a>|<a href="?a=1&copy">c</a>|<a href="?a&copyb">c</a>|<a href="?a&copy;=b">c</a>|<a href=?a&notit;b>
<a href=&#104;ttp&#58;//x>c</a>|<a href="&#x68=ttp">c</a>|<a href="&#x68ttp">c</a>|<a href="&nbsp;x&nbsp;">c</a>|<a href="&Tab;">c</a>|<a href='&quot;'>c</a>
<a href="&hellip">c</a>|<a href="&;&#;&#x;&">c</a>|<a &amp;href=x>c</a>|<a href=x&gt;y>c</a>|<a href="&amp&amp;amp;">c</a>|<a href=&lt>c</a>
"""

HTML_PIECES = [
    *("<", ">", "/", "</", "/>", "<!", "<?", "<!--", "-->", "--!>", "-", "--", "!", "]]>", "<![CDATA["),
    *(" ", " ", "\n", "\t", "\x0c", "\x0b", "\xa0", "=", "=", "'", "'", '"', '"', ";", "&", "&#", "&#x"),
    *("<a href=", "<a ", "<A HREF='", "</a>", "</a>", "</A >", " href=", "href", "action=", "<form action=\""),
    *("<area href=", "<b>", "</b>", "<br/>", "<p>", "<title>", "</title>", "<title/>", "<script>", "</script>"),
    *("<style>", "</style>", "<head>", "</head>", "<template>", "</template>", "<textarea>", "</textarea>"),
    *("<iframe>", "</iframe>", "<xmp>", "</xmp", "<!doctype html>", "&amp;", "&amp", "&lt;", "&gt", "&copy"),
    *("&nbsp;", "&#65;", "&#x41", "&#0;", "&notit;", "&eacute", "http://a.test/", "www.b.test", "x", "y1", "\u00e9"),
]

LINK_TRAPS = """
|http://a.test|see http://a.test.|(http://a.test/b)|http://a.test/b(c)|http://a.test/?!,;:|HTTPS://A.TEST|http\u017f://a.test
http://|https://|http:// a|https:/a|htp://a|www.|www. a|www..|www...a|WWW.a.test|\u1e98ww.a.test|xhttp://a|hhttp://a|httphttp://a|httpshttps://a
http://http://a|http://a www.b,www.c|www.www.www.|http://www.a|http://a<b>http://c|http://a"b|http://a'b|http://a`b|http://a\xa0b|http://a\x1cb|http://a\x0bb
"http://a.test"|<http://a.test>|[http://a.test]|{http://a.test}|http://.|http://...|https://)|http://\u00e9.test/\u4e2d|http://a\u200bb|ftp://a www|http://a.test/'
<a href=http://a.test>b</a>|<a href='http://a.test. '>b</a>|<a href='http://a b c.'>b</a>|<a href='http://a .'>b</a>|<a href=mailto:a@b>http://c</a>
<a href=" www.a.test">b</a>|<a href=x.test/http://a>b</a>|<a href='http://'>b</a>|<a href='http://"a'>b</a>|<form action=http://a.test/;>|http://<b>a.test</b>
<a href=http&#58;//a.test>http://a.test/&amp;b</a>|<a href="www.!">x</a>|<a href="http://a.test">http://a.test</a>|www.<b>a</b>.test|<title>http://a</title>
"""

LINK_PIECES = [
    *("http", "https", "HTTP", "http\u017f", "s", "://", ":/", "www", "www.", "WwW.", ".", ",", ")", "]", "'"),
    *('"', "`", "<", ">", "!", "?", " ", "\n", "\xa0", "\x1f", "a", "b.test", "/x", "\u00e9", "http://", "https://a"),
    *("<a href=", "<a href='", "</a>", "<form action=", "&amp;", "<b>"),
]

LEXICON_TRAPS = """
|   |!|!!! a|\xa0\x1c|urgent|Urgently|insurgent|URGENT!|_urgent|2urgent|\u00e9urgent|\u0301urgent|\u093furgent|immediate|immediately|immediatel|immediates
suspend|suspended|suspends|suspension|expir|expire|expires|expired|expiration|expiring|expiry|within 24 hours|within 48hrs|within 72h|within 24  h|within 24 hour|within 36 h
within \u0662\u0664 h|within\t24 h|action required|action is required|action isrequired|actions required|final notice|final warnings|final  notice|locked|unlocked|blocked|lock out|locked out|lockout
unusual activity|unusual sign-in|unusual signin|unusual sign in|unusual login|unauthorised|unauthorized|unauthorixed|deactivate|reactivation|activate|inactivate|restrict|restricted|restriction|restricts
password|passcode|passwords|pass word|user name|username|userid|user id|user-id|log in|login|log-in|logins|log  in|blog in|sign in|signin|sign-in|design in|verify|verification|verified|verifies
confirm|confirmation|confirmed|account|accounts|ssn|social security|social  security|pin|pins|spin|p\u0131n|P\u0130N|pi\u0307n|credit card|debit card|card number|credit cards|cvv|CVV2|billing
update account|update your account|update your  account|update information|update details|update payment|update payments|update your|\u017fuspend|\u017f\u017fn|\u017fign in|bloc\u212aed|re\u017ftrict|unauthori\u017fed
pa\u00dfword|pass\u00adword|account\u200b|account\u0301|account_|account.|(account)|account's|account\u00b2|account\u2163|final notice final warning|deactivat reactivat|log in login log-in|verif verify
ABC|Abc d|\u00c9\u00e9|\u01c5|\u2160\u2170|\u24b6|\u00aa\u00ba|\u4e2d\u6587A|\u0130\u0131|123 A|\U0001d400|\u1e9e|\u13a0\uab70|a!\u3000!|!\u200b|\u00a1!
"""

LEXICON_PIECES = [
    *(" ", " ", " ", " ", "-", "_", "!", ".", "\n", "\xa0", "1", "\u00e9", "\u0301", "s", "S", "ed", "ly"),
    *("urgent", "Immediate", "suspen", "sion", "expir", "ation", "within ", "24", "48", " hours", "h", "action "),
    *("is ", "required", "final ", "notice", "lock", "locked", "blocked", " out", "unusual ", "activity", "sign"),
    *("in", "IN", "unauthori", "z", "de", "re", "activat", "restrict", "pass", "word", "code", "user", "name", "id"),
    *("log", "verif", "y", "confirm", "account", "\u017f", "\u017fn", "pin", "p\u0131n", "credit", "card", " number"),
    *("cvv", "billing", "update ", "your ", "details", "payment", "\u0130", "\u212a"),
]

SCRUB_TRAPS = """
|a@b.c|a@b|a@b.|a@b.c.|a@b..c|@b.c|a@@b.c|a@b@c.d|a@b.c@d.e|a@b.@c.d|a@.b.c|a.b+c-d_e@f-g.h-i|a b@c.d e|<a@b.c>|a@b.c,d@e.f|a@b.c.@d.e|+@-.-|.@_._|\u00e9@\u00e8.\u4e2d|a@b.\u0301
a@b\u0301.c|a@b.c/d|mailto:a@b.c|a@www.b.c|www.a@b.c|http://a@b.c/d|http://a.b/c@d.e|http://a|http://|HTTPS://A b|http\u017f://a b|www. a|www.a|www.www.|http://a\xa0b|http://a\u200bb|xhttp://a|http://<a>|http://http://
1|12|1a2|2024-12-26|1.5|\u0661\u0662|\u00bd|\u00b2|12\u0663|\u2160|1 2|1,234|0|a1@b2.c3
jose|JOSE|Jose|joses|jos\u00e9|jose\u0301|_jose|jose_|jose1|1jose|jose.|jose.x|jose.xy|jose.xy.zt|jose.xy.z|jose.xy1|jose.xy.zt_|jose.XY|jose.\u017f\u212a|jose.\u0131\u0130|jose.\u00e9\u00e9|jose.a\u0301b|jose.xy\u0301
jose..xy|jose.jose|jose.jose1|jose jose|jose-jose|monkey.org|MON\u212aEY.ORG|mon\u212aey|\u017fpamassassin|SpamAssassin|spamassa\u017fsin|spamassassins|naz\u0131r\u0131o|nazar\u0130o|nazario@monkey.org|ta\u0131nt|TA\u0130NT|taint|taints|tai\u0307nt
www.monkey.org|jose.nazario@a|x@jose|x.jose.com|jose.com.|jose.com-a|jose.2024|jose.co2|jane|Jane|JANE!|janet|jane_|jane1|jane.doe|Jane Doe|j.doe|emailaddress a@b.c|urladdress www.a|doe a@b.c jane
"""

SCRUB_PIECES = [
    *(" ", " ", ".", ".", "@", "@", "-", "_", "+", ",", "\n", "\xa0", "a", "b", "1", "22", "\u0663", "\u00e9", "\u0301"),
    *("http://", "https://", "www.", "HTTP", "://", "jose", "Jose", "monkey", "org", ".org", ".co", "nazario"),
    *("taint", "TA\u0130NT", "spamassassin", "\u017f", "\u212a", "jane", "JANE", "doe", "strauss", "Strau\u00df"),
    *("\u03c3\u03bf\u03c6\u03cc\u03c2", "\u03a3\u039f\u03a6\u038c\u03a3", "a@b.c", "x.y@z-1.net", "emailaddress"),
]

RECIPIENTS = [
    [],
    ["jane.doe@a.test"],
    ["jane@a.test", "j.o+doe_x-abc@b.test"],
    ["strau\u00df@a.test", "\u03c3\u03bf\u03c6\u03cc\u03c2@a.test"],
    ["emailaddress@a.test", "urladdress.org@a.test"],
    ["jane1.doe2@a.test", "al.bo@a.test", "\u4e2d\u6587\u5b57@a.test"],
    ["d\u0131lara@a.test", "mi\u212ae.ro\u017fe@a.test"],
    ["\uff4a\uff41\uff4e\uff45.\ufb01nn.\u0149eve@a.test", "\uab70\uab71\uab72.jo\u0308rg@a.test"],
    ['"jane@home".abc@a.test', "...@a.test", "aaa@a.test"],
]

NAME_TRAPS = [
    *("Dear Jane Doe, jane.doe JANEDOE jane_doe jane-doe doe's DOE1 doe\u0301", "ABC abc x X j.o jo"),
    *("Strau\u00df STRAUSS strauss Strau\u017f\u017f STRAU\u1e9e", "\u03a3\u039f\u03a6\u038c\u03a3 \u03c3\u03bf\u03c6\u03cc\u03c3 \u03c3\u03bf\u03c6\u03cc\u03c2 \u03c3\u03bf\u03d5\u03cc\u03c2"),
    *("a@b.c www.a.b emailaddress URLADDRESS org", "\u4e2d\u6587\u5b57 \u4e2d\u6587\u5b57x \u4e2d\u6587 Al Bo"),
    *("Dilara D\u0130LARA d\u0131lara DILARA Mike MI\u212aE Rose RO\u017fE", "\uff2a\uff21\uff2e\uff25 finn \ufb01nn FINN \u02bcneve \u0149eve"),
    *("\u13a0\u13a1\u13a2 \uab70\uab71\uab72 j\u00f6rg jo\u0308rg", "home aaa aaaa aaa.aaa jane@home"),
]


def traps(text: str) -> list[str]:
    """One case between two `|` or two line ends. The first one is the empty text."""
    return [""] + [case for line in text.strip("\n").split("\n") for case in line.split("|") if case]


def shuffled(pieces: list[str], seed: int, longest: int) -> list[str]:
    rng = random.Random(seed)
    return ["".join(rng.choices(pieces, k=rng.randint(1, longest))) for _ in range(RANDOM_CASES)]


def html_cases() -> list[dict[str, Any]]:
    cases = traps(HTML_TRAPS) + shuffled(HTML_PIECES, 1, 24)
    cases += [f"&{name}x &{name[:-1]}{sep}1" for name, sep in zip(sorted(html5), "=; xA" * 500)]
    out = []
    for html in cases:
        read = read_html(html)
        anchors = [[a.href, a.text] for a in read.anchors]
        out.append({"html": html, "links": read.links, "text": read.text, "anchors": anchors})
    return out


def link_cases() -> list[dict[str, Any]]:
    out = []
    for text in traps(LINK_TRAPS) + shuffled(LINK_PIECES, 2, 14) + shuffled(HTML_PIECES, 3, 20):
        in_text, in_html = urls_in_text(text), urls_in_html(text)
        both = dedupe(in_text + in_html)
        out.append({"text": text, "in_text": in_text, "in_html": in_html, "deduped": both})
    return out


def email_json(email: Email) -> dict[str, Any]:
    kept = {"subject", "to", "text_body", "html_body"}
    return email.model_dump(mode="json", include=kept, exclude_defaults=True)


def lexicon_cases() -> list[dict[str, Any]]:
    texts = traps(LEXICON_TRAPS) + shuffled(LEXICON_PIECES, 4, 16)
    # The next text is the subject, so each one is read as a body and as a subject.
    emails = [Email(text_body=a, subject=b) for a, b in zip(texts, [*texts[1:], ""])]
    emails += [Email(text_body=" \n", html_body=f"<p>{t}</p><b>!</b>") for t in texts[::7]]
    # The cut comes after 20,000 characters, not bytes: before, in, then after the cue.
    emails += [Email(text_body="\u00e9" * n + " urgent! A") for n in (19_990, 19_993, 19_994, 20_000)]
    out = []
    for email in emails:
        features = {f"lexicon__{name}": value for name, value in lexicon_features(email).items()}
        out.append({"email": email_json(email), "features": features})
    return out


def scrub_cases() -> list[dict[str, Any]]:
    rng = random.Random(5)
    emails = [Email(text_body=text, to=RECIPIENTS[1]) for text in traps(SCRUB_TRAPS)]
    emails += [Email(text_body=text, to=to) for text in NAME_TRAPS for to in RECIPIENTS]
    for text in shuffled(SCRUB_PIECES, 6, 20):
        emails.append(Email(text_body=text, to=rng.choice(RECIPIENTS)))
    emails += [Email(html_body=f"<p>{text}<i>jane") for text in shuffled(SCRUB_PIECES, 7, 9)[:50]]
    emails += [Email(text_body="\u00e9 " * 9_990 + end) for end in ("x" * 12 + "a@b.cd", "x" * 16 + "a@b.cd")]
    return [{"email": email_json(e), "scrubbed": scrubbed_text(e)} for e in emails]


def ranges(belongs: Callable[[str], bool]) -> list[list[str]]:
    """The first and the last character of each run of characters that belong."""
    runs = groupby(EVERY_CHAR, belongs)
    return [[(run := list(chars))[0], run[-1]] for belong, chars in runs if belong]


def letters() -> dict[str, Any]:
    """What `re.IGNORECASE` and `str.isupper` say about every character of Unicode."""
    everything = "".join(EVERY_CHAR)
    twins = {
        letter: [c for c in re.findall(re.escape(letter), everything, re.IGNORECASE) if not c.isascii()]
        for letter in "abcdefghijklmnopqrstuvwxyz0123456789:/. -"
    }
    return {
        "ascii_twins": {k: v for k, v in twins.items() if v},
        "letters": ranges(str.isalpha),
        "capitals": ranges(lambda c: c.isalpha() and c.isupper()),
    }


def write(name: str, cases: list[dict[str, Any]]) -> None:
    lines = ",\n".join(json.dumps(case) for case in cases)
    (OUT / f"{name}.json").write_text(f"[\n{lines}\n]\n")
    print(f"{name}: {len(cases)} cases")


def write_entities() -> None:
    names = sorted(name[:-1] for name in html5 if name.endswith(";"))
    # The two forms of a name always give the same characters, so one line holds both.
    assert all(html5[name] == html5[f"{name};"] for name in html5 if not name.endswith(";"))
    lines = (
        name + ("," if name in html5 else ";") + " ".join(f"{ord(c):x}" for c in html5[f"{name};"])
        for name in names
    )
    (CORE / "src/html/entities.txt").write_text("\n".join(lines) + "\n")


def main() -> None:
    OUT.mkdir(parents=True, exist_ok=True)
    write_entities()
    write("html", html_cases())
    write("links", link_cases())
    write("lexicon", lexicon_cases())
    write("scrub", scrub_cases())
    (OUT / "letters.json").write_text(json.dumps(letters()) + "\n")


if __name__ == "__main__":
    main()
