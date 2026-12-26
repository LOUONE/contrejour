//! The model side, compared with Python: `mailguard/src/mailguard/web/reader.py`.
//!
//! The made-up emails come with each artifact: the toy one of this folder, and the real one. The vectors
//! come from `scripts/make_model_vectors.py`.

mod common;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::LazyLock;
use std::time::Instant;

use common::artifacts;
use contrejour_core::calibration::Calibration;
use contrejour_core::model::{Explanation, LoadError, Model, UnknownFeature};
use contrejour_core::tfidf::{each_char_term, each_word_term, normalise};
use contrejour_core::vocabulary::fnv1a_64;
use proptest::prelude::*;
use serde::Deserialize;
use serde::de::DeserializeOwned;
use serde_json::{Value, json};

/// The gate of the phase is 1e-6. We ask for more, to see a small mistake before it grows.
const TOLERANCE: f64 = 1e-9;

fn tests_folder() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests")
}

// 1. The made-up emails of the artifact.

#[derive(Deserialize)]
struct Golden {
    name: String,
    scrubbed_text: String,
    features: ByColumn,
    margin: f64,
    score: f64,
    flagged: BTreeMap<String, bool>,
    contributions: ByColumn,
    bias: f64,
}

/// Zeros are left out.
#[derive(Deserialize)]
struct ByColumn {
    structured: BTreeMap<String, f64>,
    text: BTreeMap<usize, f64>,
}

impl ByColumn {
    fn dense(&self, model: &Model, columns: usize) -> Vec<f64> {
        let mut out = vec![0.0; columns];
        for (name, value) in &self.structured {
            let column = model.structured_names().iter().position(|n| n == name);
            out[column.unwrap()] = *value;
        }
        for (column, value) in &self.text {
            out[*column] = *value;
        }
        out
    }
}

struct Artifact {
    model_json: Vec<u8>,
    vocab: Vec<u8>,
    model: Model,
    golden: Vec<Golden>,
}

fn read_artifact(folder: &Path) -> Artifact {
    let model_json = fs::read(folder.join("model.json")).unwrap();
    let vocab = fs::read(folder.join("vocab.bin")).unwrap();
    let model = Model::load(&model_json, &vocab).unwrap();
    let golden = fs::read_dir(folder.join("golden/features"))
        .unwrap()
        .map(|file| serde_json::from_slice(&fs::read(file.unwrap().path()).unwrap()).unwrap())
        .collect();
    Artifact {
        model_json,
        vocab,
        model,
        golden,
    }
}

/// Read once and shared by the tests, which run at the same time. The toy one, then the real one.
static ARTIFACTS: LazyLock<[Artifact; 2]> =
    LazyLock::new(|| artifacts().map(|folder| read_artifact(&folder)));

/// Always the toy model: small enough to be loaded thousands of times.
static TOY: LazyLock<Artifact> = LazyLock::new(|| read_artifact(&tests_folder().join("toy")));

fn explain(model: &Model, case: &Golden) -> Explanation {
    let structured: Vec<(&str, f64)> = case
        .features
        .structured
        .iter()
        .map(|(name, value)| (name.as_str(), *value))
        .collect();
    model.explain(&structured, &case.scrubbed_text).unwrap()
}

#[test]
fn every_made_up_email_gives_the_numbers_of_python() {
    for Artifact { model, golden, .. } in &*ARTIFACTS {
        check_numbers(model, golden);
    }
}

fn check_numbers(model: &Model, golden: &[Golden]) {
    let mut largest = BTreeMap::from([("margin", 0.0), ("score", 0.0), ("bias", 0.0)]);
    let mut largest_contribution: f64 = 0.0;
    for case in golden {
        let name = &case.name;
        let found = explain(model, case);
        let columns = found.features.len();
        // Equal, not close: the trees compare these values with thresholds.
        for (column, (found, expected)) in found
            .features
            .iter()
            .zip(case.features.dense(model, columns))
            .enumerate()
        {
            assert_eq!(
                found.to_bits(),
                expected.to_bits(),
                "{name}, column {column}"
            );
        }
        for (what, found, expected) in [
            ("margin", found.margin, case.margin),
            ("score", found.score, case.score),
            ("bias", found.bias, case.bias),
        ] {
            let gap = (found - expected).abs();
            assert!(gap < TOLERANCE, "{name}, {what}: {found} and {expected}");
            largest.entry(what).and_modify(|l| *l = gap.max(*l));
        }
        for (column, (found, expected)) in found
            .contributions
            .iter()
            .zip(case.contributions.dense(model, columns))
            .enumerate()
        {
            let gap = (found - expected).abs();
            assert!(
                gap < TOLERANCE,
                "{name}, column {column}: {found} and {expected}"
            );
            largest_contribution = largest_contribution.max(gap);
        }
        assert_eq!(found.flagged.one_percent, case.flagged["1pct"], "{name}");
        assert_eq!(found.flagged.tenth_percent, case.flagged["01pct"], "{name}");
    }
    assert_eq!(golden.len(), 41);
    println!(
        "{} emails, {} columns. Largest gaps: {largest:?}, contribution {largest_contribution:e}",
        golden.len(),
        explain(model, &golden[0]).features.len(),
    );
}

/// `cargo test --release -p contrejour-core --test model_parity -- --ignored --nocapture`
#[test]
#[ignore = "prints times, checks nothing"]
fn time_per_email() {
    let Artifact {
        model_json,
        vocab,
        model,
        golden,
    } = &ARTIFACTS[1];
    let start = Instant::now();
    std::hint::black_box(Model::load(model_json, vocab).unwrap());
    println!("load: {:?}", start.elapsed());
    let mut times: Vec<_> = golden
        .iter()
        .map(|case| {
            let start = Instant::now();
            for _ in 0..20 {
                std::hint::black_box(explain(model, case));
            }
            (start.elapsed() / 20, case.name.as_str())
        })
        .collect();
    times.sort_unstable();
    println!("median: {:?}", times[times.len() / 2]);
    println!("slowest: {:?}", times[times.len() - 1]);
}

#[test]
fn an_unknown_name_is_an_error() {
    let found = TOY.model.explain(&[("urls__url_countt", 1.0)], "hello");
    assert_eq!(
        found.unwrap_err(),
        UnknownFeature("urls__url_countt".to_owned())
    );
}

#[test]
fn a_known_term_leads_back_to_the_text() {
    for Artifact { model, golden, .. } in &*ARTIFACTS {
        check_known_terms(model, golden);
    }
}

fn check_known_terms(model: &Model, golden: &[Golden]) {
    for case in golden {
        let text = normalise(&case.scrubbed_text);
        let found = explain(model, case);
        let known = model.known_terms(&text);
        for term in &known {
            // The piece of the original text, once normalised, is the term again.
            let origin = &case.scrubbed_text[text.original_range(&term.range)];
            let again = normalise(origin);
            assert!(again.as_str().contains(&text.as_str()[term.range.clone()]));
            assert!(found.features[term.column] > 0.0);
        }
        // Every text column with a value has at least one place.
        let first = model.structured_names().len();
        for (column, value) in found.features.iter().enumerate().skip(first) {
            let has_place = known.iter().any(|term| term.column == column);
            assert_eq!(*value != 0.0, has_place, "{}, column {column}", case.name);
        }
    }
}

// 2. The vectors.

fn vectors<T: DeserializeOwned>(name: &str) -> Vec<T> {
    let file = tests_folder().join("vectors/model").join(name);
    let rows: Vec<T> = serde_json::from_slice(&fs::read(file).unwrap()).unwrap();
    assert!(!rows.is_empty());
    rows
}

#[derive(Deserialize)]
struct TextCase {
    text: String,
    normalised: String,
    word_terms: Vec<String>,
    char_terms: Vec<String>,
}

/// The hashes that Python would look up, sorted: the order of the terms changes nothing.
fn sorted_hashes(prefix: &str, terms: &[String]) -> Vec<u64> {
    let mut hashes: Vec<u64> = terms
        .iter()
        .map(|term| fnv1a_64(format!("{prefix}{term}").as_bytes()))
        .collect();
    hashes.sort_unstable();
    hashes
}

#[test]
fn texts_give_the_terms_of_python() {
    for case in vectors::<TextCase>("text.json") {
        let text = normalise(&case.text);
        assert_eq!(text.as_str(), case.normalised, "{:?}", case.text);

        let (mut words, mut chars) = (Vec::new(), Vec::new());
        each_word_term(text.as_str(), |term| words.push(term.hash));
        each_char_term(text.as_str(), |term| chars.push(term.hash));
        words.sort_unstable();
        chars.sort_unstable();
        assert_eq!(
            words,
            sorted_hashes("w:", &case.word_terms),
            "{:?}",
            case.text
        );
        assert_eq!(
            chars,
            sorted_hashes("c:", &case.char_terms),
            "{:?}",
            case.text
        );
    }
}

#[test]
fn hashes_are_the_ones_of_python() {
    for (text, expected) in vectors::<(String, String)>("hashes.json") {
        assert_eq!(format!("{:016x}", fnv1a_64(text.as_bytes())), expected);
    }
}

#[derive(Deserialize)]
struct Characters {
    first: u32,
    last: u32,
    hash: String,
}

#[test]
fn every_character_that_python_knows_is_normalised_alike() {
    for Characters { first, last, hash } in vectors("characters.json") {
        let normalised: Vec<String> = (first..=last)
            .map(|code| char::from_u32(code).unwrap().to_string())
            .map(|c| normalise(&c).as_str().to_owned())
            .collect();
        let found = fnv1a_64(normalised.join("\n").as_bytes());
        assert_eq!(format!("{found:016x}"), hash, "{first:x} to {last:x}");
    }
}

#[derive(Deserialize)]
struct CalibrationCase {
    calibration: Calibration,
    points: Vec<(f64, f64)>,
}

#[test]
fn both_calibrations_agree() {
    for case in vectors::<CalibrationCase>("calibration.json") {
        case.calibration.check().unwrap();
        for (probability, expected) in case.points {
            let found = case.calibration.apply(probability);
            assert!((found - expected).abs() < 1e-15, "{probability}: {found}");
        }
    }
}

// 3. Files that must be refused.

/// Loads the toy model after a change in its JSON, and returns the error as text.
#[track_caller]
fn refused(change: impl FnOnce(&mut Value)) -> String {
    let mut model: Value = serde_json::from_slice(&TOY.model_json).unwrap();
    change(&mut model);
    Model::load(&serde_json::to_vec(&model).unwrap(), &TOY.vocab)
        .unwrap_err()
        .to_string()
}

#[track_caller]
fn refused_vocab(change: impl FnOnce(&mut Vec<u8>)) -> String {
    let mut vocab = TOY.vocab.clone();
    change(&mut vocab);
    Model::load(&TOY.model_json, &vocab)
        .unwrap_err()
        .to_string()
}

#[test]
fn another_format_version_is_refused_before_the_rest() {
    let error = Model::load(br#"{"format_version": 2}"#, &TOY.vocab).unwrap_err();
    assert!(matches!(error, LoadError::FormatVersion(2)));
}

#[test]
fn a_broken_vocabulary_is_refused() {
    let count = usize::try_from(u32::from_le_bytes(TOY.vocab[8..12].try_into().unwrap())).unwrap();
    let columns = 16 + 12 * count;
    assert_eq!(
        refused_vocab(|v| v[0] = b'X'),
        "vocab.bin: not a vocabulary file"
    );
    assert_eq!(
        refused_vocab(Vec::clear),
        "vocab.bin: not a vocabulary file"
    );
    assert_eq!(refused_vocab(|v| v.truncate(12)), "vocab.bin: truncated");
    let length = "vocab.bin: its length does not match its number of terms";
    assert_eq!(refused_vocab(|v| v.truncate(v.len() - 1)), length);
    assert_eq!(refused_vocab(|v| v.push(0)), length);
    assert_eq!(refused_vocab(|v| v[8..12].fill(0xff)), length);
    let order = "vocab.bin: its hashes are not strictly increasing";
    assert_eq!(refused_vocab(|v| v.copy_within(16..24, 24)), order);
    assert_eq!(
        refused_vocab(|v| v[16 + 8 * count..][..4].fill(0)),
        "vocab.bin: an IDF weight is not a positive number"
    );
    let fill = "model.json: the terms of the vocabulary do not fill the text columns";
    assert_eq!(refused_vocab(|v| v[columns..][..4].fill(0xff)), fill);
    assert_eq!(
        refused_vocab(|v| v.copy_within(columns..columns + 4, columns + 4)),
        fill
    );
}

#[test]
fn a_broken_tree_is_refused() {
    let tree =
        |list: &str, place: usize, value: Value| refused(|m| m["trees"][0][list][place] = value);
    assert_eq!(
        tree("feature", 0, json!(95)),
        "tree 0: a column is out of range"
    );
    assert_eq!(
        tree("left", 0, json!(99)),
        "tree 0: a child is out of range"
    );
    assert_eq!(
        tree("left", 3, json!(-99)),
        "tree 0: a leaf is out of range"
    );
    assert_eq!(
        tree("left", 2, json!(2)),
        "tree 0: a child does not come after its parent"
    );
    assert_eq!(
        tree("left", 2, json!(0)),
        "tree 0: a child does not come after its parent"
    );
    assert_eq!(
        tree("left", 0, json!(3)),
        "tree 0: a node has no parent before it"
    );
    assert_eq!(
        tree("left", 3, json!(-2)),
        "tree 0: a node or a leaf has two parents"
    );
    assert_eq!(
        tree("leaf_count", 0, json!(0)),
        "tree 0: a node or a leaf has no training row"
    );
    let lengths = "tree 0: its lists have different lengths";
    for list in [
        "feature",
        "threshold",
        "left",
        "right",
        "node_count",
        "leaf_value",
        "leaf_count",
    ] {
        let shorter = refused(|m| {
            m["trees"][0][list].as_array_mut().unwrap().pop();
        });
        assert_eq!(shorter, lengths, "{list}");
    }
    let no_leaf = json!({"feature": [], "threshold": [], "left": [], "right": [], "node_count": [],
        "leaf_value": [], "leaf_count": []});
    assert_eq!(
        refused(|m| m["trees"][0] = no_leaf),
        "tree 0: it has no leaf"
    );
}

#[test]
fn a_tree_that_is_too_deep_is_refused() {
    // Each node has a leaf on its left and the next node on its right.
    let chain = |depth: i32| {
        let mut right: Vec<i32> = (1..=depth).collect();
        right[usize::try_from(depth).unwrap() - 1] = -depth - 1;
        let nodes = right.len();
        json!({
            "feature": vec![0; nodes], "threshold": vec![0.0; nodes],
            "left": (0..depth).map(|n| -n - 1).collect::<Vec<_>>(), "right": right,
            "node_count": vec![1; nodes],
            "leaf_value": vec![0.0; nodes + 1], "leaf_count": vec![1; nodes + 1],
        })
    };
    assert_eq!(refused(|m| m["trees"][0] = chain(65)), "tree 0: too deep");
    // At 64, the first tree is accepted, and the error is the one we put in the second.
    let error = refused(|m| {
        m["trees"][0] = chain(64);
        m["trees"][1] = chain(100_000);
    });
    assert_eq!(error, "tree 1: too deep");
}

#[test]
fn a_model_that_does_not_hold_together_is_refused() {
    let blocks = "model.json: the blocks of columns do not follow each other";
    assert_eq!(
        refused(|m| m["features"]["word_columns"][0] = json!(35)),
        blocks
    );
    assert_eq!(
        refused(|m| m["features"]["char_columns"][0] = json!(51)),
        blocks
    );
    // Without the check, this one would ask for eight terabytes.
    assert_eq!(
        refused(|m| m["features"]["char_columns"][1] = json!(1_000_000_000_000_u64)),
        "model.json: the terms of the vocabulary do not fill the text columns"
    );
    assert_eq!(
        refused(|m| m["features"]["structured"][0] = m["features"]["structured"][1].clone()),
        "model.json: a structured feature is there twice"
    );
    assert_eq!(
        refused(|m| m["calibration"]["clip"] = json!(0.5)),
        "model.json: the clip is out of range"
    );
    assert_eq!(
        refused(|m| m["calibration"] = json!({"method": "isotonic", "x": [0.1], "y": []})),
        "model.json: the points are missing or incomplete"
    );
    assert_eq!(
        refused(|m| {
            m["calibration"] = json!({"method": "isotonic", "x": [0.2, 0.1], "y": [0, 1]});
        }),
        "model.json: the points are not in order"
    );
    refused(|m| m["calibration"]["method"] = json!("magic"));
    refused(|m| m["thresholds"] = json!({}));
}

// 4. Properties.

/// Any text, or pieces that the toy model knows, mixed with characters that cut or change words.
fn text() -> impl Strategy<Value = String> {
    let known = prop::sample::select(vec![
        "photos ", "bonjour", "account", "your ", "http", "É", "\u{301}", "\u{130}", "ΑΣ", "™",
        "\u{1c}", "\0", "\n", " a ",
    ])
    .prop_map(str::to_owned);
    let piece = prop_oneof![3 => known, 1 => any::<String>()];
    prop::collection::vec(piece, 0..40).prop_map(|pieces| pieces.concat())
}

/// Loads two files that may be broken. If they are accepted, the model must work.
fn load_and_explain(model_json: &[u8], vocab: &[u8]) {
    if let Ok(model) = Model::load(model_json, vocab) {
        for case in TOY.golden.iter().take(3) {
            // A changed name is an error, and that is fine.
            let _ = model.explain(&[("urls__url_count", 2.0)], &case.scrubbed_text);
        }
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(2_000))]

    #[test]
    fn any_text_has_an_explanation(text in text(), value in any::<f64>()) {
        let found = TOY.model.explain(&[("urls__url_count", value)], &text).unwrap();
        prop_assert!((found.contributions.iter().sum::<f64>() + found.bias).is_finite());
        prop_assert!((0.0..=1.0).contains(&found.score));
    }

    #[test]
    fn any_range_leads_back_to_whole_characters(text in text(), a in 0..500_usize, b in 0..500_usize) {
        let normalised = normalise(&text);
        prop_assert!(text.get(normalised.original_range(&(a..b))).is_some());
        let check = |range| text.get(normalised.original_range(&range)).is_some_and(|t| !t.is_empty());
        each_word_term(normalised.as_str(), |term| assert!(check(term.range)));
        each_char_term(normalised.as_str(), |term| assert!(check(term.range)));
    }

    #[test]
    fn a_vocabulary_with_wrong_bytes(changes in prop::collection::vec((0..960_usize, any::<u8>()), 1..4)) {
        let mut vocab = TOY.vocab.clone();
        for (place, byte) in changes {
            vocab[place] = byte;
        }
        load_and_explain(&TOY.model_json, &vocab);
    }

    #[test]
    fn a_model_with_wrong_bytes(place in any::<prop::sample::Index>(), byte in any::<u8>()) {
        let mut model = TOY.model_json.clone();
        *place.get_mut(&mut model) = byte;
        load_and_explain(&model, &TOY.vocab);
    }

    /// Only digits change, so the file is still JSON most of the time.
    #[test]
    fn a_model_with_wrong_digits(
        changes in prop::collection::vec((any::<prop::sample::Index>(), b'0'..=b'9'), 1..20)
    ) {
        let mut model = TOY.model_json.clone();
        let digits: Vec<usize> = (0..model.len()).filter(|&i| model[i].is_ascii_digit()).collect();
        for (place, digit) in changes {
            model[*place.get(&digits)] = digit;
        }
        load_and_explain(&model, &TOY.vocab);
    }

    #[test]
    fn cut_files(model in any::<prop::sample::Index>(), vocab in any::<prop::sample::Index>()) {
        let (json, terms) = (&TOY.model_json, &TOY.vocab);
        prop_assert!(Model::load(&json[..model.index(json.len())], terms).is_err()
            || model.index(json.len()) + 2 > json.len());
        prop_assert!(Model::load(json, &terms[..vocab.index(terms.len())]).is_err());
    }
}
