//! The report on any email at all: no panic, promises kept, and a time that grows with the length
//! only.

use std::collections::BTreeSet;
use std::sync::LazyLock;
use std::time::{Duration, Instant};

use contrejour_core::analyse::report;
use contrejour_core::email::{Attachment, Email, Header};
use contrejour_core::evidence::{MAX_PER_KIND, MAX_VALUE_CHARS, browser};
use contrejour_core::model::Model;
use contrejour_core::report::{Block, Details, Report};
use contrejour_core::sheet::{MAX_BLOCKS, MAX_CHARS, MAX_FILES, MAX_LINE_CHARS};
use proptest::collection::vec;
use proptest::option;
use proptest::prelude::*;
use serde_json::{Value, json};

/// The toy model with a threshold at zero, so that the words are always looked for.
static MODEL: LazyLock<Model> = LazyLock::new(|| {
    let toy = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/toy");
    let mut model: Value =
        serde_json::from_slice(&std::fs::read(toy.join("model.json")).unwrap()).unwrap();
    model["thresholds"]["1pct"]["value"] = json!(0.0);
    let vocab = std::fs::read(toy.join("vocab.bin")).unwrap();
    Model::load(&serde_json::to_vec(&model).unwrap(), &vocab).unwrap()
});

/// Every id on the sheet.
fn ids_on_sheet(report: &Report) -> Vec<&String> {
    let mut ids: Vec<&String> = report.sheet.from.evidence.iter().collect();
    ids.extend(
        report
            .sheet
            .reply_to
            .iter()
            .filter_map(|it| it.evidence.as_ref()),
    );
    ids.extend(
        report
            .sheet
            .files
            .iter()
            .filter_map(|it| it.evidence.as_ref()),
    );
    for block in &report.sheet.blocks {
        match block {
            Block::Image { evidence, .. } => ids.extend(evidence),
            Block::Paragraph { segments } => {
                ids.extend(segments.iter().filter_map(|it| it.evidence.as_ref()));
            }
        }
    }
    ids
}

fn check_details(details: &Details) {
    assert!(details.contributions.len() <= 12);
    for line in &details.contributions {
        let has_term = ["text:word", "text:letters"].contains(&line.feature.as_str());
        assert_eq!(line.term.is_some(), has_term, "{line:?}");
        if let Some(term) = &line.term {
            // Two words of 80 characters, and the space between them.
            assert!((1..=161).contains(&term.chars().count()), "{line:?}");
        }
    }
}

fn check(email: &Email) {
    let found = report(email, &MODEL, email.text_body.as_bytes());

    let ids: BTreeSet<&String> = found.evidence.iter().map(|it| &it.id).collect();
    assert_eq!(ids.len(), found.evidence.len(), "an id is there twice");
    for id in ids_on_sheet(&found) {
        assert!(ids.contains(id), "{id} is not in the list");
    }
    assert_eq!(found.main.as_ref(), found.evidence.first().map(|it| &it.id));
    assert_eq!(found.fingerprint.len(), 32);
    check_details(found.details.as_ref().unwrap());

    for one in &found.evidence {
        let kind = one.finding.kind();
        let same = found.evidence.iter().filter(|it| it.finding.kind() == kind);
        assert!(same.count() <= MAX_PER_KIND);
        for value in serde_json::to_value(&one.finding)
            .unwrap()
            .as_object()
            .unwrap()
            .values()
        {
            let length = value.as_str().map_or(0, |text| text.chars().count());
            assert!(length <= MAX_VALUE_CHARS, "{kind}: {length} characters");
        }
    }

    let sheet = &found.sheet;
    assert!(sheet.files.len() <= MAX_FILES);
    let names = sheet.files.iter().map(|it| &it.name);
    for value in names.chain(sheet.reply_to.iter().map(|it| &it.address)) {
        assert!(value.chars().count() <= MAX_VALUE_CHARS);
    }
    assert!(sheet.blocks.len() <= MAX_BLOCKS);
    let mut chars = 0;
    for block in &sheet.blocks {
        if let Block::Paragraph { segments } = block {
            assert_ne!(segments.as_slice(), []);
            for segment in segments {
                assert!(!segment.text.is_empty(), "an empty segment");
                chars += segment.text.chars().count();
            }
        }
    }
    assert!(chars <= MAX_CHARS);
    for line in [
        &sheet.subject,
        &sheet.from.name,
        &sheet.date,
        &sheet.from.host,
    ] {
        assert!(line.chars().count() <= MAX_LINE_CHARS);
    }
}

/// Random characters rarely build a link or a sentence, so we mix in the pieces that matter.
const PIECES: &[&str] = &[
    "<a href='http://1.2.3.4'>",
    "<a href=//a.example>",
    "<a>",
    "</a>",
    "<a href='",
    "<p>",
    "</p>",
    "<br>",
    "<td>",
    "<img src='http://b.example/1' alt='x y'>",
    "<img src=",
    "<title>",
    "</title>",
    "<script>",
    "</script>",
    "<template>",
    "<div background=//c.example>",
    "<area href=//d.example>",
    "<form action='//0x7f.1'>",
    "<",
    ">",
    "'",
    "&amp;",
    "&#x202e;",
    "http://",
    "https://",
    "www.",
    "paypal.com",
    "@",
    "evil.example",
    "0306.063.0144.027",
    ":80",
    "/",
    "\\",
    "%31",
    "%",
    "[::1]",
    " ",
    "\n",
    "\n\n",
    "\t",
    ".",
    ". ",
    "!",
    "within ",
    "24",
    " hours ",
    "sous 48 h",
    "dans les deux jours",
    "verify your ",
    "password",
    "confirmez ",
    "mot de passe",
    "not ",
    "account",
    "é",
    "e\u{301}",
    "\u{200b}",
    "\u{202e}",
    "İ",
    "ß",
    "ﬁ",
    "™",
    "\u{1f600}",
    "PayPal",
    "La Poste",
    ".pdf",
    ".exe",
    "dmarc=fail",
    ";",
    "(",
    ")",
    "xn--",
    "。",
    "\u{ad}",
];

fn text() -> impl Strategy<Value = String> {
    let piece = prop::sample::select(PIECES).prop_map(str::to_owned);
    prop_oneof![
        1 => any::<String>(),
        5 => vec(prop_oneof![9 => piece, 1 => any::<String>()], 0..25).prop_map(|it| it.concat()),
    ]
}

prop_compose! {
    fn any_attachment()(
        filename in option::of(text()),
        content_type in prop_oneof![text(), Just("application/pdf".to_owned())],
        size in any::<usize>(),
        detected_type in option::of(prop_oneof![text(), Just("exe".to_owned())]),
    ) -> Attachment {
        Attachment { filename, content_type, size, detected_type }
    }
}

prop_compose! {
    fn any_email()(
        results in vec(text(), 0..3),
        (from_name, date, message_id) in (option::of(text()), option::of(text()), option::of(text())),
        (from_address, reply_to) in (option::of(text()), option::of(text())),
        (subject, text_body, html_body) in (text(), text(), prop_oneof![Just(String::new()), text()]),
        (urls, to) in (vec(text(), 0..3), vec(text(), 0..3)),
        attachments in vec(any_attachment(), 0..3),
    ) -> Email {
        let headers = results.into_iter().map(|value| Header {
            name: "Authentication-Results".to_owned(),
            value,
        });
        Email {
            headers: headers.collect(),
            message_id, subject, from_name, from_address, reply_to, to, date, text_body, html_body,
            urls, attachments,
            ..Email::default()
        }
    }
}

proptest! {
    #![proptest_config(ProptestConfig::with_cases(3_000))]

    #[test]
    fn the_report_of_any_email_keeps_its_promises(email in any_email()) {
        check(&email);
    }

    #[test]
    fn the_browser_rules_never_panic(link in text()) {
        for link in [link.clone(), format!("http://{link}")] {
            if let Some(found) = browser::read_link(&link) {
                // The host that we show is a host that opens the same place.
                let again = browser::read_link(&format!("http://{}/", found.host)).unwrap();
                prop_assert_eq!((again.host, again.is_ip), (found.host, found.is_ip));
            }
            let _ = browser::domain_shown_in(&link);
        }
    }
}

/// An email where every text is the same piece, again and again. With a cost that grows like the
/// square of the length, one of these would take minutes.
#[test]
fn long_hostile_emails_stay_fast() {
    const LENGTH: usize = 40_000;
    let links = [
        "<a href='http://1.2.3.4'>x</a>",
        "<a href=//a.example>b.example ",
        "<img src=//a.example>",
        "x<img src=//a.example>",
        "<p>x",
        "verify your account ",
        "send ",
        "within 24 hours ",
        "aaaa",
    ];
    for piece in PIECES.iter().chain(&links) {
        let long = piece.repeat(LENGTH / piece.len());
        for (text_body, html_body) in [(&*long, ""), ("", &*long)] {
            let email = Email {
                headers: vec![Header {
                    name: "Authentication-Results".to_owned(),
                    value: long.clone(),
                }],
                subject: long.clone(),
                from_name: Some(long.clone()),
                from_address: Some(format!("a@{long}")),
                reply_to: Some(format!("a@{long}")),
                text_body: text_body.to_owned(),
                html_body: html_body.to_owned(),
                attachments: vec![Attachment {
                    filename: Some(long.clone()),
                    detected_type: Some("exe".to_owned()),
                    ..Attachment::default()
                }],
                ..Email::default()
            };
            let clock = Instant::now();
            check(&email);
            let elapsed = clock.elapsed();
            assert!(
                elapsed < Duration::from_secs(5),
                "{piece:?} took {elapsed:?}"
            );
        }
    }
}

/// The end of a long email is cut, and its links still count.
#[test]
fn a_link_after_the_cut_is_still_evidence() {
    let html_body = "word ".repeat(10_000) + "<a href='http://198.51.100.23'>x</a>";
    let email = Email {
        html_body,
        ..Email::default()
    };
    check(&email);
    let found = report(&email, &MODEL, b"");
    assert!(found.sheet.cut);
    assert_eq!(found.main.as_deref(), Some("link-to-ip-1"));

    let many = Email {
        text_body: "x\n\n".repeat(401),
        ..Email::default()
    };
    let found = report(&many, &MODEL, b"");
    assert!(found.sheet.cut && found.sheet.blocks.len() == 400);
}
