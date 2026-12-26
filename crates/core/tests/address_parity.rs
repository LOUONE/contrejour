//! Links, headers and attached files: the same numbers as Python.
//!
//! Two kinds of cases. `vectors/addresses` has made-up inputs for each public function, answered by
//! mailguard (`scripts/make_address_vectors.py`). `golden/features` has whole emails, answered by the
//! exported model. No expected value is written by hand.

mod common;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::time::{Duration, Instant};

use common::artifacts;
use contrejour_core::brand::{brand_mismatch, brands_in};
use contrejour_core::email::{Attachment, Email, Header};
use contrejour_core::filetypes::sniff;
use contrejour_core::html::{Anchor, read_html};
use contrejour_core::urls::ParsedUrl;
use contrejour_core::{attachments, headers, psl, urls};
use proptest::collection::vec;
use proptest::option;
use proptest::prelude::*;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

type Features = Vec<(&'static str, f64)>;

// 1. Vectors.

/// Runs `answer` on each input of a file, and lists all the disagreements at once.
fn check<I: DeserializeOwned>(file: &str, answer: impl Fn(I) -> Value) {
    let path = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests/vectors/addresses")
        .join(file);
    let cases: Vec<(Value, Value)> = serde_json::from_slice(&fs::read(path).unwrap()).unwrap();
    assert!(cases.len() >= 16, "{file} is nearly empty");
    let mut wrong = Vec::new();
    for (input, expected) in &cases {
        let found = answer(serde_json::from_value(input.clone()).unwrap());
        if !is_same(&found, expected) {
            wrong.push(format!("{input}\n  rust   {found}\n  python {expected}"));
        }
    }
    let total = cases.len();
    let count = wrong.len();
    wrong.truncate(20);
    assert!(
        count == 0,
        "{file}: {count} of {total}\n{}",
        wrong.join("\n")
    );
    println!("{file}: {total} cases");
}

/// Equal, except for the last digits of an entropy: `log2` comes from the system, and CI has another
/// one than the machine that wrote the vectors.
fn is_same(found: &Value, expected: &Value) -> bool {
    match (found, expected) {
        (Value::Object(one), Value::Object(other)) => {
            one.len() == other.len()
                && one
                    .iter()
                    .all(|(name, it)| other.get(name).is_some_and(|that| is_same(it, that)))
        }
        (Value::Number(one), Value::Number(other)) if one.is_f64() && other.is_f64() => {
            matches!((one.as_f64(), other.as_f64()), (Some(a), Some(b)) if (a - b).abs() < 1e-14)
        }
        _ => found == expected,
    }
}

/// Python wrote the features without prefix, and without the zeros.
fn as_python(features: Features) -> Value {
    let found: BTreeMap<&str, f64> = features
        .into_iter()
        .filter(|(_, value)| *value != 0.0)
        .map(|(name, value)| (name.split_once("__").unwrap().1, value))
        .collect();
    json!(found)
}

fn describe(url: &ParsedUrl) -> Value {
    json!({
        "url": url.url, "host": url.host, "domain": url.domain, "is_ip": url.is_ip,
        "subdomain_depth": url.subdomain_depth, "port_is_standard": url.port_is_standard,
        "has_userinfo": url.has_userinfo,
    })
}

fn anchor((href, text): (String, String)) -> Anchor {
    Anchor { href, text }
}

#[test]
fn parse_url() {
    check("parse_url.json", |url: String| {
        json!(urls::parse_url(&url).as_ref().map(describe))
    });
}

#[test]
fn is_ip_host() {
    check("is_ip_host.json", |host: String| {
        json!(urls::is_ip_host(&host))
    });
}

#[test]
fn registrable_domain() {
    check("registrable_domain.json", |host: String| {
        json!(psl::registrable_domain(&host))
    });
}

#[test]
fn anchor_mismatch() {
    check("anchor_mismatch.json", |pair| {
        json!(urls::anchor_mismatch(&anchor(pair)))
    });
}

#[test]
fn url_features() {
    check(
        "url_features.json",
        |(links, pairs): (Vec<String>, Vec<_>)| {
            let anchors: Vec<Anchor> = pairs.into_iter().map(anchor).collect();
            as_python(urls::features(&links, &anchors))
        },
    );
}

#[test]
fn domain_of() {
    check("domain_of.json", |address: String| {
        json!(headers::domain_of(&address))
    });
}

#[test]
fn differs() {
    check(
        "differs.json",
        |(one, other): (Option<String>, Option<String>)| {
            json!(headers::differs(one.as_deref(), other.as_deref()))
        },
    );
}

#[test]
fn display_name_domains() {
    check("display_name_domains.json", |name: String| {
        json!(headers::display_name_domains(&name))
    });
}

#[test]
fn brands() {
    check("brands_in.json", |name: String| json!(brands_in(&name)));
}

#[test]
fn brand_mismatches() {
    check(
        "brand_mismatch.json",
        |(name, domain): (Option<String>, Option<String>)| {
            json!(brand_mismatch(name.as_deref(), domain.as_deref()))
        },
    );
}

#[test]
fn header_features() {
    check("header_features.json", |email: Email| {
        as_python(headers::features(&email))
    });
}

#[test]
fn double_extension() {
    check("double_extension.json", |name: String| {
        json!(attachments::double_extension(&name))
    });
}

#[test]
fn type_mismatch() {
    check("type_mismatch.json", |file: Attachment| {
        json!(attachments::type_mismatch(&file))
    });
}

#[test]
fn attachment_features() {
    check(
        "attachment_features.json",
        |attachments: Vec<Attachment>| {
            let email = Email {
                attachments,
                ..Email::default()
            };
            as_python(attachments::features(&email))
        },
    );
}

#[test]
fn sniffed_types() {
    check("sniff.json", |hex: String| {
        let digits = hex.as_bytes().chunks(2);
        let bytes: Vec<u8> = digits
            .map(|pair| u8::from_str_radix(std::str::from_utf8(pair).unwrap(), 16).unwrap())
            .collect();
        json!(sniff(&bytes))
    });
}

// 2. Golden emails.

fn all_features(email: &Email) -> Features {
    let anchors = read_html(&email.html_body).anchors;
    [
        headers::features(email),
        attachments::features(email),
        urls::features(&email.urls, &anchors),
    ]
    .concat()
}

#[test]
fn golden_emails() {
    for artifact in artifacts() {
        check_golden_emails(&artifact.join("golden/features"));
    }
}

fn check_golden_emails(folder: &Path) {
    let mut cases = 0;
    for file in fs::read_dir(folder).unwrap() {
        let case: Value = serde_json::from_slice(&fs::read(file.unwrap().path()).unwrap()).unwrap();
        let email: Email = serde_json::from_value(case["email"].clone()).unwrap();
        for (column, found) in all_features(&email) {
            // The files only hold the features that are not zero.
            let expected = case["features"]["structured"][column]
                .as_f64()
                .unwrap_or(0.0);
            assert!(
                (found - expected).abs() < 1e-12,
                "{}, {column}: found {found}, expected {expected}",
                case["name"]
            );
        }
        cases += 1;
    }
    assert!(cases >= 41, "only {cases} golden emails");
}

/// A feature with a wrong name would be compared with zero above, and pass.
#[test]
fn the_names_are_those_of_the_model() {
    for artifact in artifacts() {
        check_names(&artifact.join("model.json"));
    }
}

fn check_names(model: &Path) {
    let model: Value = serde_json::from_slice(&fs::read(model).unwrap()).unwrap();
    let is_ours = |name: &&str| {
        ["headers__", "attachments__", "urls__"]
            .iter()
            .any(|prefix| name.starts_with(prefix))
    };
    let expected: Vec<&str> = model["features"]["structured"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(Value::as_str)
        .filter(is_ours)
        .collect();
    let found: Vec<&str> = all_features(&Email::default())
        .iter()
        .map(|(name, _)| *name)
        .collect();
    assert_eq!(found, expected);
}

// 3. Any input at all.

/// Random characters rarely build a URL, so we also mix in the pieces that matter.
fn text() -> impl Strategy<Value = String> {
    let pieces = prop::sample::select(vec![
        "http://",
        "//",
        ":",
        "@",
        "[",
        "]",
        "::1",
        "%",
        ".",
        "..",
        "0x",
        "80",
        "a",
        "com",
        ".ck",
        ".co.uk",
        "monkey.org",
        "paypal",
        "<",
        ">",
        " ",
        "\t",
        "/",
        "\\",
        ".pdf",
        ".exe",
        "é",
        "ß",
        "İ",
        "ſ",
        "。",
        "℀",
        "א",
        "e\u{301}",
        "\u{ad}",
        "\u{10ffff}",
        "xn--",
    ])
    .prop_map(String::from);
    prop_oneof![
        1 => any::<String>(),
        3 => vec(pieces, 0..14).prop_map(|pieces| pieces.concat()),
    ]
}

prop_compose! {
    fn any_email()(
        headers in vec((text(), text()).prop_map(|(name, value)| Header { name, value }), 0..3),
        (message_id, from_name, date) in (option::of(text()), option::of(text()), option::of(text())),
        from_address in option::of(text()),
        reply_to in option::of(text()),
        return_path in option::of(text()),
        (subject, text_body, html_body) in (text(), text(), text()),
        urls in vec(text(), 0..5),
        to in vec(text(), 0..3),
        attachments in vec(any_attachment(), 0..4),
    ) -> Email {
        Email {
            headers, message_id, subject, from_name, from_address, reply_to, return_path, to, date,
            text_body, html_body, urls, attachments,
        }
    }
}

prop_compose! {
    fn any_attachment()(
        filename in option::of(text()),
        content_type in text(),
        size in any::<usize>(),
        detected_type in option::of(text()),
    ) -> Attachment {
        Attachment { filename, content_type, size, detected_type }
    }
}

fn call_everything_on(text: &str) {
    let _ = urls::parse_url(text);
    let _ = urls::is_ip_host(text);
    let _ = urls::anchor_mismatch(&anchor((text.into(), text.into())));
    let _ = psl::registrable_domain(text);
    let _ = headers::domain_of(text);
    let _ = headers::display_name_domains(text);
    let _ = attachments::double_extension(text);
    let _ = brands_in(text);
    let _ = sniff(text.as_bytes());
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(2_000))]

    #[test]
    fn no_panic_on_any_text(text in text()) {
        call_everything_on(&text);
        call_everything_on(&format!("http://{text}"));
    }

    #[test]
    fn no_panic_on_any_bytes(bytes in vec(any::<u8>(), 0..600)) {
        let _ = sniff(&bytes);
    }

    #[test]
    fn features_of_any_email_are_finite(email in any_email(), texts in vec(text(), 0..3)) {
        let anchors: Vec<Anchor> = texts.iter().map(|it| anchor((it.clone(), it.clone()))).collect();
        let found = [all_features(&email), urls::features(&email.urls, &anchors)].concat();
        prop_assert!(found.iter().all(|(_, value)| value.is_finite() && *value >= 0.0));
    }

    #[test]
    fn a_registrable_domain_is_its_own(host in text()) {
        if let Some(domain) = psl::registrable_domain(&host) {
            prop_assert_eq!(psl::registrable_domain(&domain), Some(domain.clone()));
        }
    }
}

/// With a cost that grows like the square of the length, one of these would take minutes.
#[test]
fn long_hostile_texts_stay_fast() {
    let units = [
        "a",
        ".",
        "a.",
        "a.b",
        "-.",
        "@",
        "a@",
        "a@b.",
        ":",
        "[",
        "]",
        "[]",
        "%",
        "/",
        "\\",
        " ",
        "é",
        "é.",
        "。",
        "\u{301}",
        "\u{ad}",
        "א",
        "ß",
        "0",
        ".pdf",
        "\t",
        "<",
        "apple ",
        ".bcd",
        "monkey.org ",
        "\u{fdfa}",
        "b.com ",
    ];
    for unit in units {
        let long = unit.repeat(100_000 / unit.len());
        for text in [format!("http://{long}"), format!("http://a.b/{long}"), long] {
            let start = Instant::now();
            call_everything_on(&text);
            let email = Email {
                from_name: Some(text.clone()),
                from_address: Some(text.clone()),
                message_id: Some(text.clone()),
                ..Email::default()
            };
            let _ = headers::features(&email);
            let elapsed = start.elapsed();
            assert!(
                elapsed < Duration::from_secs(5),
                "{unit:?} took {elapsed:?}"
            );
        }
    }
}
