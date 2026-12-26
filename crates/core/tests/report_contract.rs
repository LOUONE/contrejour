//! The reports that Rust writes, kept in git for TypeScript to read.
//!
//! `web/tests/report-contract.test.ts` reads the same file and checks it against `report.ts`. When a
//! change of the core is wanted, write the file again and read the difference before the commit:
//!
//! ```text
//! CONTREJOUR_WRITE_REPORTS=1 cargo test -p contrejour-core --test report_contract
//! ```

use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

use contrejour_core::analyse::report;
use contrejour_core::email::{Attachment, Email, Header};
use contrejour_core::model::Model;
use contrejour_core::report::{Block, Finding, Level, Report, Strength};
use serde_json::{Value, json};

fn tests_folder() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("tests")
}

fn read(path: &Path) -> String {
    std::fs::read_to_string(path).unwrap_or_else(|error| panic!("{}: {error}", path.display()))
}

/// Always the toy model: the file in git cannot depend on the real one.
fn toy_model(change: impl FnOnce(&mut Value)) -> Model {
    let toy = tests_folder().join("toy");
    let mut model: Value = serde_json::from_str(&read(&toy.join("model.json"))).unwrap();
    change(&mut model);
    let vocab = std::fs::read(toy.join("vocab.bin")).unwrap();
    Model::load(&serde_json::to_vec(&model).unwrap(), &vocab).unwrap()
}

/// The toy model flags nothing. With thresholds at zero, it flags everything.
fn model_that_flags() -> Model {
    toy_model(|model| {
        model["thresholds"]["1pct"]["value"] = json!(0.0);
        model["thresholds"]["01pct"]["value"] = json!(0.0);
    })
}

fn golden_reports() -> BTreeMap<String, Report> {
    let model = toy_model(|_| {});
    let golden = tests_folder().join("toy/golden");
    std::fs::read_dir(golden.join("features"))
        .unwrap()
        .map(|file| {
            let path = file.unwrap().path();
            let name = path.file_stem().unwrap().to_str().unwrap().to_owned();
            let case: Value = serde_json::from_str(&read(&path)).unwrap();
            let email: Email = serde_json::from_value(case["email"].clone()).unwrap();
            let raw = std::fs::read(golden.join("raw").join(format!("{name}.eml"))).unwrap();
            (name, report(&email, &model, &raw))
        })
        .collect()
}

/// The 41 emails do not have every kind of evidence. This one does.
fn every_kind() -> Email {
    let text = |text: &str| Some(text.to_owned());
    Email {
        headers: vec![Header {
            name: "Authentication-Results".to_owned(),
            value: "mx.example; dmarc=fail header.from=evil.example".to_owned(),
        }],
        subject: "Your account".to_owned(),
        from_name: text("PayPal Security"),
        from_address: text("alert@secure-paypal.example"),
        reply_to: text("desk@other.example"),
        date: text("2026-10-29T10:00:00Z"),
        html_body: "<p>Dear customer, your account is suspended. Please verify your password \
            within 24 hours:</p>\
            <p><a href='http://0306.063.0144.027/login'>www.paypal.com</a> or \
            <a href='https://paypal.com@evil.example/'>our site</a></p>\
            <p><a href='https://click.track.example/8f3a'>www.shop.example/help</a>\
            <img src='https://pixel.track.example/1.gif'></p>"
            .to_owned(),
        attachments: vec![Attachment {
            filename: text("invoice.pdf.exe"),
            content_type: "application/octet-stream".to_owned(),
            size: 11,
            detected_type: text("exe"),
        }],
        ..Email::default()
    }
}

#[test]
fn the_file_in_git_is_up_to_date() {
    let mut reports = golden_reports();
    assert_eq!(reports.len(), 41);
    let full = report(&every_kind(), &model_that_flags(), b"every kind");
    reports.insert("every-kind".to_owned(), full);
    let found = serde_json::to_string_pretty(&reports).unwrap() + "\n";

    let path = tests_folder().join("reports.json");
    if std::env::var_os("CONTREJOUR_WRITE_REPORTS").is_some() {
        std::fs::write(&path, &found).unwrap();
    }
    let in_git = std::fs::read_to_string(&path).unwrap_or_default();
    let different = found.lines().zip(in_git.lines()).find(|(a, b)| a != b);
    assert!(
        found == in_git,
        "tests/reports.json is not up to date. First difference: {different:?}.\n\
         If you changed the core on purpose, this is normal: run this test again with \
         CONTREJOUR_WRITE_REPORTS=1."
    );
    // What Rust wrote, Rust can read.
    let again: BTreeMap<String, Report> = serde_json::from_str(&in_git).unwrap();
    assert_eq!(again, reports);
}

/// serde names all the variants of an `enum` when it meets one it does not know.
fn kinds_of_rust() -> BTreeSet<String> {
    let error = serde_json::from_value::<Finding>(json!({ "kind": "?" })).unwrap_err();
    let names = error.to_string();
    let (_, names) = names.split_once("expected one of").unwrap();
    names
        .split('`')
        .skip(1)
        .step_by(2)
        .map(str::to_owned)
        .collect()
}

fn kinds_of_typescript() -> BTreeSet<String> {
    let source = read(&tests_folder().join("../../../web/src/report.ts"));
    let (_, after) = source.split_once("export type Finding =").unwrap();
    let (finding, _) = after.split_once(";\n\n").unwrap();
    let kinds = finding.split("kind: '").skip(1);
    kinds
        .map(|it| it.split('\'').next().unwrap().to_owned())
        .collect()
}

#[test]
fn both_languages_have_the_same_kinds() {
    assert_eq!(kinds_of_rust(), kinds_of_typescript());
    assert_eq!(kinds_of_rust().len(), 11);
}

#[test]
fn one_email_with_every_kind_in_order() {
    let found = report(&every_kind(), &model_that_flags(), b"");
    let kinds: Vec<&str> = found.evidence.iter().map(|it| it.finding.kind()).collect();
    assert_eq!(
        kinds,
        [
            "brand-mismatch",
            "link-to-ip",
            "link-with-decoy",
            "disguised-file",
            "link-elsewhere",
            "unverified-sender",
            "asks-secrets",
            "deadline",
            "reply-elsewhere",
            "known-wording",
            "remote-image",
        ]
    );
    assert_eq!(found.level, Level::Alert);
    assert_eq!(found.main.as_deref(), Some("brand-mismatch-1"));
    assert_eq!(
        found.sheet.from.evidence.as_deref(),
        Some("brand-mismatch-1")
    );
}

/// The passages of one piece of evidence, in the order of the sheet.
fn passages<'a>(report: &'a Report, id: &str) -> Vec<&'a str> {
    let paragraphs = report.sheet.blocks.iter().filter_map(|block| match block {
        Block::Paragraph { segments } => Some(segments),
        Block::Image { .. } => None,
    });
    paragraphs
        .flatten()
        .filter(|segment| segment.evidence.as_deref() == Some(id))
        .map(|segment| segment.text.as_str())
        .collect()
}

#[test]
fn each_passage_has_its_evidence() {
    let found = report(&every_kind(), &model_that_flags(), b"");
    assert_eq!(passages(&found, "link-to-ip-1"), ["www.paypal.com"]);
    assert_eq!(passages(&found, "link-with-decoy-1"), ["our site"]);
    assert_eq!(
        passages(&found, "link-elsewhere-1"),
        ["www.shop.example/help"]
    );
    assert_eq!(passages(&found, "asks-secrets-1"), ["verify your password"]);
    assert_eq!(passages(&found, "deadline-1"), ["within 24 hours"]);
    let wording = passages(&found, "known-wording-1");
    assert!((1..=6).contains(&wording.len()), "{wording:?}");
    println!("{wording:?}");
}

/// The words of a French email are not those that the model learnt.
#[test]
fn the_wording_of_another_language_is_not_evidence() {
    let has_wording = |text: &str| {
        let email = Email {
            text_body: text.to_owned(),
            ..Email::default()
        };
        let found = report(&email, &model_that_flags(), b"");
        found
            .evidence
            .iter()
            .any(|it| it.finding == Finding::KnownWording)
    };
    let english = "Your account is suspended. Please verify it here, or the bank will close it.";
    let french =
        "Votre compte account est suspendu. Merci de le verify ici, ou la banque le ferme.";
    assert!(has_wording(english));
    assert!(!has_wording(french));
}

/// The first piece of the list explains the verdict, so a weak link must not stand before a strong file.
#[test]
fn a_link_that_shows_its_address_comes_after_the_strong_facts() {
    let shown = "<a href='http://198.51.100.23/a'>http://198.51.100.23/a</a>";
    let hidden = "<a href='http://198.51.100.23/b'>Log in</a>";
    let ids = |html: &str, attachments: Vec<Attachment>| {
        let email = Email {
            html_body: html.to_owned(),
            attachments,
            ..Email::default()
        };
        let found = report(&email, &toy_model(|_| {}), b"");
        let ids: Vec<(String, Strength)> = found
            .evidence
            .into_iter()
            .map(|it| (it.id, it.strength))
            .collect();
        (found.level, ids)
    };
    let strong = |id: &str| (id.to_owned(), Strength::Strong);
    let weak = |id: &str| (id.to_owned(), Strength::Weak);
    let file = every_kind().attachments;
    assert_eq!(
        ids(shown, vec![]),
        (Level::Nothing, vec![weak("link-to-ip-1")])
    );
    assert_eq!(
        ids(shown, file),
        (
            Level::Doubt,
            vec![strong("disguised-file-1"), weak("link-to-ip-1")]
        )
    );
    // One server, shown once and hidden once: one fact, and it is strong.
    assert_eq!(
        ids(&format!("{shown} {hidden}"), vec![]),
        (Level::Doubt, vec![strong("link-to-ip-1")])
    );
    // Many visible addresses do not push a hidden one out of the list.
    let many: Vec<String> = (1..10)
        .map(|n| format!("<a href='//192.0.2.{n}'>192.0.2.{n}</a> "))
        .collect();
    let (level, found) = ids(&(many.concat() + hidden), vec![]);
    assert_eq!((level, found.len()), (Level::Doubt, 5));
    assert_eq!(found[0], strong("link-to-ip-1"));
}

/// Under the threshold, the words are not evidence, and a strong fact alone is a doubt.
#[test]
fn without_a_score_the_words_say_nothing() {
    let found = report(&every_kind(), &toy_model(|_| {}), b"");
    assert_eq!(found.level, Level::Doubt);
    assert_eq!(passages(&found, "known-wording-1"), [""; 0]);
}
