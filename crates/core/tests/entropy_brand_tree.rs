//! Three small functions that the score depends on: the entropy of a host, a brand in a name, and the
//! walk down a tree.

use std::fs;
use std::path::PathBuf;

use contrejour_core::brand::brand_mismatch;
use contrejour_core::entropy::shannon_entropy;
use contrejour_core::tree::Tree;
use serde::Deserialize;
use serde_json::Value;

#[track_caller]
fn assert_close(found: f64, expected: f64) {
    let gap = (found - expected).abs();
    assert!(gap < 1e-9, "found {found}, expected {expected}");
}

// 1. Entropy. The expected values come from Python.

#[test]
fn entropy_of_one_repeated_letter_is_zero() {
    assert_close(shannon_entropy("aaaa"), 0.0);
    assert_close(shannon_entropy(""), 0.0);
}

#[test]
fn entropy_counts_questions() {
    assert_close(shannon_entropy("ab"), 1.0);
    assert_close(shannon_entropy("abcd"), 2.0);
    assert_close(shannon_entropy("aab"), 0.918_295_834_054_489_6);
}

#[test]
fn entropy_of_real_looking_hosts() {
    assert_close(shannon_entropy("www.paypal.com"), 3.039_148_671_903_070_5);
    assert_close(shannon_entropy("x7f9q2kz.example"), 3.75);
}

#[test]
fn entropy_counts_characters_and_not_bytes() {
    // "é" is one character and two bytes. With bytes, this would give 1.52.
    assert_close(shannon_entropy("été"), 0.918_295_834_054_489_6);
}

/// Hosts and other texts, made up. The answers are those of mailguard, bit for bit on the machine that
/// wrote them (`scripts/make_address_vectors.py`).
///
/// `log2` comes from the system, and two systems may differ in the last bit.
#[test]
fn entropy_gives_the_bits_of_python() {
    let file = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("tests/vectors/addresses/shannon_entropy.json");
    let cases: Vec<(String, f64)> = serde_json::from_slice(&fs::read(file).unwrap()).unwrap();
    assert!(cases.len() > 2_000);
    for (text, expected) in cases {
        let found = shannon_entropy(&text);
        if cfg!(target_os = "macos") {
            // `+ 0.0` turns -0 into 0: they are the same for a tree.
            let bits = |value: f64| (value + 0.0).to_bits();
            assert_eq!(bits(found), bits(expected), "{text:?}");
        } else {
            let gap = (found - expected).abs();
            assert!(gap < 1e-14, "{text:?}: {found} and {expected}");
        }
    }
}

// 2. Brand mismatch.

#[test]
fn a_brand_from_another_domain_is_a_mismatch() {
    assert!(brand_mismatch(
        Some("PayPal Security"),
        Some("evil.example")
    ));
    assert!(brand_mismatch(Some("Pay Pal"), Some("evil.example")));
    assert!(brand_mismatch(Some("Bank of America"), Some("boa.example")));
}

#[test]
fn a_domain_that_contains_the_brand_is_not() {
    assert!(!brand_mismatch(Some("PayPal Security"), Some("paypal.com")));
    assert!(!brand_mismatch(
        Some("PayPal"),
        Some("secure-paypal.example")
    ));
    assert!(!brand_mismatch(
        Some("Wells-Fargo"),
        Some("wells-fargo.com")
    ));
    // One of the two brands is enough.
    assert!(!brand_mismatch(Some("Apple and PayPal"), Some("apple.com")));
}

#[test]
fn nothing_to_compare() {
    assert!(!brand_mismatch(Some("Camille"), Some("evil.example")));
    assert!(!brand_mismatch(
        Some("Pineapple Club"),
        Some("club.example")
    ));
    assert!(!brand_mismatch(None, Some("evil.example")));
    // A brand is named and we do not know who writes: Python says mismatch.
    assert!(brand_mismatch(Some("PayPal"), None));
}

// 3. The walk down a tree.

/// ```text
///            column 0 <= 1.5 ?
///            /              \
///        leaf 0        column 1 <= 0.0 ?
///        (-1.0)          /          \
///                    leaf 1       leaf 2
///                    (0.25)       (2.0)
/// ```
const SMALL: &str = r#"{
    "feature": [0, 1], "threshold": [1.5, 0.0],
    "left": [-1, -2], "right": [1, -3],
    "node_count": [10, 6],
    "leaf_value": [-1.0, 0.25, 2.0], "leaf_count": [4, 3, 3]
}"#;

#[test]
fn a_small_tree() {
    let tree: Tree = serde_json::from_str(SMALL).unwrap();
    assert_close(tree.value(&[1.0, 9.0]), -1.0);
    assert_close(tree.value(&[1.5, 9.0]), -1.0); // Equal goes left.
    assert_close(tree.value(&[2.0, 0.0]), 0.25);
    assert_close(tree.value(&[2.0, 0.1]), 2.0);
}

#[test]
fn a_tree_that_is_only_a_leaf() {
    let only_leaf = r#"{"feature": [], "threshold": [], "left": [], "right": [], "node_count": [],
        "leaf_value": [0.5], "leaf_count": [10]}"#;
    let tree: Tree = serde_json::from_str(only_leaf).unwrap();
    assert_close(tree.value(&[1.0]), 0.5);
}

#[derive(Deserialize)]
struct ToyModel {
    trees: Vec<Tree>,
    features: ToyColumns,
}

#[derive(Deserialize)]
struct ToyColumns {
    structured: Vec<String>,
    char_columns: (usize, usize),
}

/// The sum of all the trees gives the margin that `LightGBM` computed, for each of the made-up emails.
#[test]
fn the_trees_of_the_toy_model_give_the_margin_of_python() {
    let toy = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/toy");
    let model: ToyModel =
        serde_json::from_slice(&fs::read(toy.join("model.json")).unwrap()).unwrap();
    let mut cases = 0;
    for file in fs::read_dir(toy.join("golden/features")).unwrap() {
        let case: Value = serde_json::from_slice(&fs::read(file.unwrap().path()).unwrap()).unwrap();
        let mut features = vec![0.0; model.features.char_columns.1];
        for (column, name) in model.features.structured.iter().enumerate() {
            features[column] = case["features"]["structured"][name].as_f64().unwrap_or(0.0);
        }
        for (column, value) in case["features"]["text"].as_object().unwrap() {
            features[column.parse::<usize>().unwrap()] = value.as_f64().unwrap();
        }
        let margin: f64 = model.trees.iter().map(|tree| tree.value(&features)).sum();
        assert_close(margin, case["margin"].as_f64().unwrap());
        cases += 1;
    }
    assert_eq!(cases, 41);
}
