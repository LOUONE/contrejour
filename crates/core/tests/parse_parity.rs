//! From the bytes of a file to an `Email`: the same answer as Python, field by field.
//!
//! The expected values come from mailguard: the goldens of the artifact, then the made-up emails of
//! `scripts/make_parse_vectors.py`. Never change one by hand.

use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use contrejour_core::email::Email;
use contrejour_core::parse::parse_email;
use proptest::collection::vec;
use proptest::prelude::*;
use serde::Deserialize;
use serde_json::Value;

/// Cases where we do not follow Python, each one with its reason.
const DIFFERENT: &[(&str, &str)] = &[
    ("asian-gb2312", ASIAN),
    ("asian-big5", ASIAN),
    ("asian-shift_jis", ASIAN),
    ("asian-euc-jp", ASIAN),
    ("asian-iso-2022-jp", ASIAN),
    ("asian-euc-kr", ASIAN),
    ("rare-cp437", RARE),
    ("rare-utf-32", RARE),
    (
        "name-in-broken-utf-7",
        "one more or one less U+FFFD in the name of a file",
    ),
    (
        "deeper-than-100",
        "parts are not opened below 100 levels, and Python stops at about 1,000",
    ),
];
const ASIAN: &str = "the tables are heavy, so they need the feature `asian-charsets`";
const RARE: &str = "a charset that no mail program writes, read as an unknown one";

fn here() -> &'static Path {
    Path::new(env!("CARGO_MANIFEST_DIR"))
}

/// The fields that differ, with both values. All the emails of this file are made up.
fn differences(name: &str, found: &Email, expected: &Email) -> Vec<String> {
    let fields = |email| match serde_json::to_value(email) {
        Ok(Value::Object(fields)) => fields,
        _ => panic!("an email is an object"),
    };
    let expected = fields(expected);
    fields(found)
        .iter()
        .filter(|(field, value)| expected.get(*field) != Some(*value))
        .map(|(field, value)| {
            let wanted = &expected[field];
            format!("{name}, {field}\n  rust   {value}\n  python {wanted}")
        })
        .collect()
}

fn assert_no_difference(count: usize, mut wrong: Vec<String>) {
    let total = wrong.len();
    wrong.truncate(20);
    assert!(
        total == 0,
        "{total} differences in {count} emails\n{}",
        wrong.join("\n")
    );
}

#[test]
fn golden_files() {
    #[derive(Deserialize)]
    struct Golden {
        email: Email,
    }
    let artifact = std::env::var_os("CONTREJOUR_ARTIFACT")
        .map_or_else(|| here().join("tests/toy"), PathBuf::from);
    let folder = artifact.join("golden");
    let mut wrong = Vec::new();
    let mut count = 0;
    for entry in fs::read_dir(folder.join("raw")).unwrap() {
        let path = entry.unwrap().path();
        if path.extension().is_none_or(|it| it != "eml") {
            continue;
        }
        let name = path.file_stem().unwrap().to_str().unwrap();
        // The JSON next to the raw file has the score only. The parsed email is with the features.
        let json = fs::read(folder.join(format!("features/{name}.json"))).unwrap();
        let golden: Golden = serde_json::from_slice(&json).unwrap();
        let found = parse_email(&fs::read(&path).unwrap());
        wrong.extend(differences(name, &found, &golden.email));
        count += 1;
    }
    assert!(count >= 41, "only {count} goldens");
    assert_no_difference(count, wrong);
}

#[derive(Deserialize)]
struct Case {
    name: String,
    /// In base64.
    raw: String,
    email: Email,
}

fn cases(file: &str) -> Vec<Case> {
    let json = fs::read(here().join("tests/vectors/parse").join(file)).unwrap();
    serde_json::from_slice(&json).unwrap()
}

fn check_vectors(file: &str, at_least: usize) {
    let cases = cases(file);
    assert!(cases.len() >= at_least, "{file} is nearly empty");
    let found = cases.iter().flat_map(|case| {
        let found = parse_email(&from_base64(&case.raw));
        differences(&case.name, &found, &case.email)
    });
    assert_no_difference(cases.len(), found.collect());
}

/// The raw emails are in base64 in the JSON. `mail-parser` decodes it, so that the code under test
/// does not check itself.
fn from_base64(text: &str) -> Vec<u8> {
    let encoding = mail_parser::Encoding::Base64;
    encoding.decode(text.as_bytes()).into_owned()
}

#[test]
fn traps() {
    check_vectors("traps.json", 400);
}

#[test]
fn charsets() {
    check_vectors("charsets.json", 30);
}

#[test]
fn random_emails() {
    check_vectors("random.json", 400);
}

/// The list of reasons must stay true: each case differs, and nothing else is in the file.
#[test]
fn known_differences() {
    let cases = cases("differences.json");
    assert_eq!(cases.len(), DIFFERENT.len());
    for case in &cases {
        let reason = DIFFERENT.iter().find(|(name, _)| *name == case.name);
        let (_, reason) = reason.unwrap_or_else(|| panic!("{} has no reason", case.name));
        let found = parse_email(&from_base64(&case.raw));
        let is_same = differences(&case.name, &found, &case.email).is_empty();
        let has_tables = cfg!(feature = "asian-charsets") && *reason == ASIAN;
        assert_eq!(is_same, has_tables, "{}: {reason}", case.name);
    }
}

/// Python keeps half of a UTF-16 pair in its text. A `String` is always valid Unicode.
#[test]
fn half_of_a_pair_becomes_a_mark() {
    let email = parse_email(b"Content-Type: text/plain; charset=utf-7\n\nx +2D0- y");
    assert_eq!(email.text_body, "x \u{fffd} y");
}

/// Pieces of email that have a meaning for the parser. Random bytes nearly never have one.
fn piece() -> impl Strategy<Value = Vec<u8>> {
    let known = prop::sample::select(vec![
        &b"--b\n"[..],
        b"--b--\r\n",
        b"\n",
        b"\r\n\r\n",
        b"\r",
        b" ",
        b"From x\n",
        b"From: ",
        b"To: a:b:<c@d.example>, (e",
        b"Subject: =?utf-8?q?=C3",
        b"=?utf-7?b?",
        b"?= ",
        b"Date: 29 Oct , 10:",
        b"Content-Type: text/html; charset=utf-7\n",
        b"Content-Type: multipart/digest; boundary=b\n",
        b"Content-Type: message/rfc822\n",
        b"Content-Type: message/delivery-status\n",
        b"Content-Type: a/b; name*0*=utf-16''%C3; name*1=\"",
        b"Content-Transfer-Encoding: base64\n",
        b"Content-Transfer-Encoding: uue\n",
        b"Content-Transfer-Encoding: quoted-printable\n",
        b"begin 644 a\n#86)C\n",
        b"\"\\(<[@.:;,>])",
        b"+2D3eAA-",
        "é\u{2028}".as_bytes(),
    ])
    .prop_map(<[u8]>::to_vec);
    prop_oneof![4 => known, 1 => vec(any::<u8>(), 0..12)]
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(3_000))]

    #[test]
    fn no_panic_on_any_bytes(raw in vec(any::<u8>(), 0..1_000)) {
        let _ = parse_email(&raw);
    }

    #[test]
    fn no_panic_on_pieces_of_email(pieces in vec(piece(), 0..60)) {
        let _ = parse_email(&pieces.concat());
    }
}

/// Emails made to be slow, by their number of repeats.
fn hostile(repeats: usize) -> Vec<(&'static str, Vec<u8>)> {
    let head = b"Content-Type: multipart/mixed; boundary=b\n\n";
    let many =
        |start: &[u8], piece: &[u8], end: &[u8]| [start, &piece.repeat(repeats), end].concat();
    // As many open parts as the parser allows, so each line is compared with 100 boundaries.
    let depth = |i| format!("Content-Type: multipart/mixed; boundary=b{i}\n\n--b{i}\n");
    let deep: String = (0..100).map(depth).collect();
    let nested = |kind: &str| -> Vec<u8> {
        let open = |i| format!("Content-Type: {kind}; boundary=b{i}\n\n--b{i}\n");
        (0..repeats).flat_map(|i| open(i).into_bytes()).collect()
    };
    vec![
        ("many parts", many(head, b"--b\n\nx\n", b"--b--")),
        ("many boundaries", many(head, b"--b\n", b"")),
        ("many unknown boundaries", many(head, b"--c\n", b"")),
        ("nested multiparts", nested("multipart/mixed")),
        (
            "nested messages",
            many(b"", b"Content-Type: message/rfc822\n\n", b"x"),
        ),
        ("lines in a deep part", many(deep.as_bytes(), b"--\n", b"")),
        (
            "status blocks",
            many(
                b"Content-Type: message/delivery-status\n\n",
                b"A: b\n\n",
                b"",
            ),
        ),
        (
            "one long header",
            many(b"Subject: ", b"long word ", b"\n\nx"),
        ),
        (
            "one long folded header",
            many(b"Subject: ", b"a\n b", b"\n\nx"),
        ),
        ("many headers", many(b"", b"X-A: b\n", b"\nx")),
        ("many senders", many(b"", b"From: a@b.example\n", b"\nx")),
        (
            "encoded words",
            many(b"Subject: ", b"=?utf-8?q?a?= ", b"\n\nx"),
        ),
        (
            "encoded words without an end",
            many(b"Subject: ", b"=?utf-8?q?a", b"\n\nx"),
        ),
        (
            "starts of encoded words",
            many(b"Subject: ", b"=?", b"\n\nx"),
        ),
        (
            "one end far away",
            many(b"Subject: ", b"=?utf-8?q?a", b"\n ?=\n\nx"),
        ),
        ("addresses", many(b"From: ", b"a <a@b.example>, ", b"\n\nx")),
        (
            "words before an address",
            many(b"From: ", b"a ", b"@b.example\n\nx"),
        ),
        ("at signs", many(b"From: ", b"@", b"\n\nx")),
        ("quotes", many(b"From: ", b"\"", b"\n\nx")),
        ("groups", many(b"From: ", b"a:", b"\n\nx")),
        (
            "parentheses",
            many(
                b"From: ",
                b"(",
                &[&b")".repeat(repeats)[..], b"\n\nx"].concat(),
            ),
        ),
        (
            "parameters",
            many(b"Content-Type: text/plain", b"; a=b", b"\n\nx"),
        ),
        (
            "parameters with a quote",
            many(b"Content-Type: text/plain", b";\"a", b"\n\nx"),
        ),
        (
            "pieces of a name",
            many(b"Content-Type: a/b", b"; name*1*=%41", b"\n\nx"),
        ),
        (
            "broken quoted-printable",
            many(
                b"Content-Transfer-Encoding: quoted-printable\n\n",
                b"=\r",
                b"",
            ),
        ),
        ("blank lines", many(head, b"\n", b"")),
    ]
}

/// Ten times more text may take about ten times longer, not a hundred times.
#[test]
fn time_is_linear_on_hostile_input() {
    let time = |raw: &[u8]| {
        let start = Instant::now();
        let _ = parse_email(raw);
        start.elapsed()
    };
    let small = hostile(10_000);
    let large = hostile(100_000);
    for ((name, small), (_, large)) in small.iter().zip(&large) {
        let small = time(small).max(Duration::from_millis(5));
        let large = time(large);
        assert!(
            large < small * 40,
            "{name}: {small:?}, then {large:?} for ten times more"
        );
    }
}
