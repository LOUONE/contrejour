//! Parity A: from a parsed email to the score, compared with Python at each step.
//!
//! The emails are those of the toy artifact, or of the folder in `CONTREJOUR_ARTIFACT`.

use std::collections::BTreeMap;
use std::path::PathBuf;

use contrejour_core::analyse::{model_inputs, report};
use contrejour_core::email::Email;
use contrejour_core::html::read_html;
use contrejour_core::model::Model;
use serde::Deserialize;

/// The gate of the phase.
const TOLERANCE: f64 = 1e-6;

/// To write: the functions behind these two columns. Until then they are stubs, so their values
/// come from Python, here and nowhere else. When `make to-write` is green, empty this list.
const NOT_WRITTEN_YET: [&str; 2] = [
    "urls__url_max_host_entropy",
    "headers__hdr_display_name_brand_mismatch",
];

#[derive(Deserialize)]
struct Golden {
    name: String,
    email: Email,
    scrubbed_text: String,
    features: ByColumn,
    margin: f64,
    score: f64,
    flagged: BTreeMap<String, bool>,
    contributions: ByColumn,
}

/// Zeros are left out.
#[derive(Deserialize)]
struct ByColumn {
    structured: BTreeMap<String, f64>,
    text: BTreeMap<usize, f64>,
}

impl ByColumn {
    fn at(&self, model: &Model, column: usize) -> f64 {
        let value = match model.structured_names().get(column) {
            Some(name) => self.structured.get(name),
            None => self.text.get(&column),
        };
        value.copied().unwrap_or(0.0)
    }
}

fn artifact() -> (Model, Vec<Golden>) {
    let folder = std::env::var_os("CONTREJOUR_ARTIFACT").map_or_else(
        || PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("tests/toy"),
        PathBuf::from,
    );
    let read = |name: &str| std::fs::read(folder.join(name)).unwrap();
    let model = Model::load(&read("model.json"), &read("vocab.bin")).unwrap();
    let golden = std::fs::read_dir(folder.join("golden/features"))
        .unwrap()
        .map(|file| serde_json::from_slice(&std::fs::read(file.unwrap().path()).unwrap()).unwrap())
        .collect();
    (model, golden)
}

#[track_caller]
fn assert_close(what: &str, found: f64, expected: f64) {
    let gap = (found - expected).abs();
    assert!(gap < TOLERANCE, "{what}: {found}, Python says {expected}");
}

#[test]
fn from_the_email_to_the_score() {
    let (model, golden) = artifact();
    for case in &golden {
        let name = &case.name;
        let (mut structured, text) = model_inputs(&case.email, &read_html(&case.email.html_body));
        for (column, value) in &mut structured {
            if NOT_WRITTEN_YET.contains(column) {
                *value = case
                    .features
                    .structured
                    .get(*column)
                    .copied()
                    .unwrap_or(0.0);
            }
        }
        assert_eq!(text, case.scrubbed_text, "{name}");

        let found = model.explain(&structured, &text).unwrap();
        for (column, value) in found.features.iter().enumerate() {
            let what = format!("{name}, feature {column}");
            assert_close(&what, *value, case.features.at(&model, column));
        }
        for (column, value) in found.contributions.iter().enumerate() {
            let what = format!("{name}, contribution {column}");
            assert_close(&what, *value, case.contributions.at(&model, column));
        }
        assert_close(&format!("{name}, margin"), found.margin, case.margin);
        assert_close(&format!("{name}, score"), found.score, case.score);
        assert_eq!(found.flagged.one_percent, case.flagged["1pct"], "{name}");
        assert_eq!(found.flagged.tenth_percent, case.flagged["01pct"], "{name}");
    }
    assert!(golden.len() >= 41, "only {} emails", golden.len());
    println!("{} emails agree with Python", golden.len());
}

/// A name that the model does not know would leave the report without a score, and one that we do
/// not give would count as zero.
#[test]
fn the_columns_are_those_of_the_model() {
    let (model, golden) = artifact();
    let (structured, _) = model_inputs(&Email::default(), &read_html(""));
    let names: Vec<&str> = structured.iter().map(|(name, _)| *name).collect();
    assert_eq!(names, model.structured_names());
    assert_eq!(names.len(), 36);
    for case in &golden {
        assert!(report(&case.email, &model, b"").details.is_some());
    }
}
