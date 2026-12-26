//! The text side gives the same answers as Python: on the emails of the artifact, then on the
//! made-up cases of `scripts/make_text_vectors.py`. Never change an expected value by hand.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use contrejour_core::email::Email;
use contrejour_core::html::read_html;
use contrejour_core::links::{dedupe, urls_in_html, urls_in_text};
use contrejour_core::{lexicon, scrub};
use serde::Deserialize;
use serde::de::DeserializeOwned;

const TOLERANCE: f64 = 1e-12;

fn read_json<T: DeserializeOwned>(path: &Path) -> T {
    let json = std::fs::read_to_string(path).unwrap_or_else(|e| panic!("{}: {e}", path.display()));
    serde_json::from_str(&json).unwrap_or_else(|e| panic!("{}: {e}", path.display()))
}

fn vectors<T: DeserializeOwned>(name: &str) -> T {
    let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/vectors/text");
    read_json(&folder.join(name))
}

/// Compares names and values, both ways: a feature too many is also a mistake.
fn assert_lexicon(case: &str, email: &Email, expected: &BTreeMap<String, f64>) {
    let found = lexicon::features(email);
    assert_eq!(found.len(), expected.len(), "{case}");
    for (name, value) in found {
        let wanted = expected[name];
        assert!(
            (value - wanted).abs() <= TOLERANCE,
            "{case}: {name} is {value}, Python says {wanted}"
        );
    }
}

#[derive(Deserialize)]
struct GoldenFeatures {
    /// Only the features that are not zero.
    structured: BTreeMap<String, f64>,
}

#[derive(Deserialize)]
struct Golden {
    name: String,
    email: Email,
    scrubbed_text: String,
    features: GoldenFeatures,
}

#[test]
fn golden_emails() {
    let artifact = std::env::var_os("CONTREJOUR_ARTIFACT").map_or_else(
        || Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/toy"),
        PathBuf::from,
    );
    let folder = artifact.join("golden/features");
    let mut count = 0;
    for entry in std::fs::read_dir(&folder).expect("the folder of goldens") {
        let path = entry.expect("a file").path();
        if path.extension().is_none_or(|extension| extension != "json") {
            continue;
        }
        let golden: Golden = read_json(&path);
        let mut expected = golden.features.structured;
        expected.retain(|name, _| name.starts_with("lexicon__"));
        for (name, _) in lexicon::features(&Email::default()) {
            expected.entry(name.to_owned()).or_insert(0.0);
        }
        assert_lexicon(&golden.name, &golden.email, &expected);
        assert_eq!(
            scrub::scrubbed_text(&golden.email),
            golden.scrubbed_text,
            "{}",
            golden.name
        );
        count += 1;
    }
    assert!(count >= 41, "only {count} goldens in {}", folder.display());
}

#[derive(Deserialize)]
struct HtmlCase {
    html: String,
    links: Vec<String>,
    text: String,
    anchors: Vec<(String, String)>,
}

#[test]
fn html_vectors() {
    for case in vectors::<Vec<HtmlCase>>("html.json") {
        let found = read_html(&case.html);
        let anchors: Vec<_> = found
            .anchors
            .into_iter()
            .map(|a| (a.href, a.text))
            .collect();
        assert_eq!(
            (found.links, found.text, anchors),
            (case.links, case.text, case.anchors),
            "{:?}",
            case.html
        );
    }
}

#[derive(Deserialize)]
struct LinkCase {
    text: String,
    in_text: Vec<String>,
    in_html: Vec<String>,
    deduped: Vec<String>,
}

#[test]
fn link_vectors() {
    for case in vectors::<Vec<LinkCase>>("links.json") {
        let (in_text, in_html) = (urls_in_text(&case.text), urls_in_html(&case.text));
        assert_eq!(in_text, case.in_text, "{:?}", case.text);
        assert_eq!(in_html, case.in_html, "{:?}", case.text);
        assert_eq!(dedupe([in_text, in_html].concat()), case.deduped);
    }
}

#[derive(Deserialize)]
struct LexiconCase {
    email: Email,
    features: BTreeMap<String, f64>,
}

#[test]
fn lexicon_vectors() {
    for case in vectors::<Vec<LexiconCase>>("lexicon.json") {
        let start: String = case.email.text_body.chars().take(80).collect();
        assert_lexicon(&start, &case.email, &case.features);
    }
}

#[derive(Deserialize)]
struct ScrubCase {
    email: Email,
    scrubbed: String,
}

#[test]
fn scrub_vectors() {
    for case in vectors::<Vec<ScrubCase>>("scrub.json") {
        let found = scrub::scrubbed_text(&case.email);
        assert_eq!(found, case.scrubbed, "to {:?}", case.email.to);
    }
}

#[derive(Deserialize)]
struct Letters {
    ascii_twins: BTreeMap<char, Vec<char>>,
    /// First and last character of each range.
    #[serde(rename = "letters")]
    all: Vec<(char, char)>,
    capitals: Vec<(char, char)>,
}

fn feature(email: &Email, wanted: &str) -> f64 {
    let features = lexicon::features(email);
    features.iter().find(|(name, _)| *name == wanted).unwrap().1
}

/// Every character of Unicode, one by one.
#[test]
fn letters_of_python() {
    let letters: Letters = vectors("letters.json");
    let twins: Vec<_> = letters.ascii_twins.into_iter().collect();
    let expected_twins = [
        ('i', vec!['\u{130}', '\u{131}']),
        ('k', vec!['\u{212a}']),
        ('s', vec!['\u{17f}']),
    ];
    assert_eq!(twins, expected_twins);

    let with_subject = |subject: String| Email {
        subject,
        ..Email::default()
    };
    let is_twin = |word: &str, c: char| {
        let email = with_subject(word.replace('?', &c.to_string()));
        feature(&email, "lexicon__subject_credential_cues") > 0.5
    };
    for c in letters.all.iter().flat_map(|&(a, b)| a..=b) {
        let capital = feature(
            &with_subject(c.to_string()),
            "lexicon__subject_uppercase_ratio",
        );
        let expected = letters.capitals.iter().any(|&(a, b)| (a..=b).contains(&c));
        assert_eq!(capital > 0.5, expected, "{c:?}");
        let twin =
            |letter: char, others: &[char]| c.eq_ignore_ascii_case(&letter) || others.contains(&c);
        assert_eq!(is_twin("p?n", c), twin('i', &expected_twins[0].1), "{c:?}");
        assert_eq!(is_twin("s?n", c), twin('s', &expected_twins[2].1), "{c:?}");
    }
}
