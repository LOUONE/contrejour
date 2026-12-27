//! The top and the bottom of the sheet, and the technical details, from raw emails.

use std::path::Path;

use contrejour_core::analyse::report;
use contrejour_core::model::Model;
use contrejour_core::parse::parse_email;
use contrejour_core::report::{Contribution, Report, Sheet};

/// The real model: the toy one knows too few words.
fn read(raw: &str) -> Report {
    let folder = Path::new(env!("CARGO_MANIFEST_DIR")).join("../../artifact");
    let file = |name: &str| std::fs::read(folder.join(name)).unwrap();
    let model = Model::load(&file("model.json"), &file("vocab.bin")).unwrap();
    report(&parse_email(raw.as_bytes()), &model, raw.as_bytes())
}

fn sheet_with(headers: &str) -> Sheet {
    read(&format!("{headers}\r\n\r\nHello\r\n")).sheet
}

#[test]
fn a_reply_is_shown_when_it_goes_to_another_address() {
    let shown = |reply: &str| {
        let sheet = sheet_with(&format!("From: a@shop.example\r\nReply-To: {reply}"));
        sheet.reply_to.map(|it| (it.address, it.evidence))
    };
    assert_eq!(shown("A@Shop.example"), None);
    assert_eq!(shown(""), None);
    // The same company, another desk: worth showing, and not evidence.
    assert_eq!(
        shown("help@shop.example"),
        Some(("help@shop.example".to_owned(), None))
    );
    assert_eq!(
        shown("x@evil.example"),
        Some((
            "x@evil.example".to_owned(),
            Some("reply-elsewhere-1".to_owned())
        ))
    );
}

#[test]
fn a_date_keeps_the_offset_of_the_email() {
    let date = |date: &str| sheet_with(&format!("Date: {date}")).date;
    for (written, expected) in [
        (
            "Thu, 29 Oct 2026 10:00:00 +0200",
            "2026-10-29T10:00:00+02:00",
        ),
        (
            "Thu, 29 Oct 2026 10:00:00 -0330",
            "2026-10-29T10:00:00-03:30",
        ),
        ("Thu, 29 Oct 2026 10:00:00 GMT", "2026-10-29T10:00:00Z"),
        // No zone that we know: the hour is still what the sender wrote.
        ("Thu, 29 Oct 2026 10:00:00", "2026-10-29T10:00:00"),
        ("", ""),
        ("yesterday", ""),
        ("Mon, 30 Feb 2026 10:00:00 +0000", ""),
        ("Thu, 29 Oct 2026 25:00:00 +0000", ""),
        ("Thu, 29 Oct 2026 10:00:00 +9900", ""),
    ] {
        assert_eq!(date(written), expected, "{written:?}");
    }
    assert_eq!(sheet_with("Subject: x").date, "");
}

fn with_files(names: &[String]) -> Sheet {
    use std::fmt::Write;
    let mut raw = "Content-Type: multipart/mixed; boundary=b\r\n\r\n".to_owned();
    for name in names {
        write!(
            raw,
            "--b\r\nContent-Type: application/octet-stream\r\n\
             Content-Disposition: attachment; filename=\"{name}\"\r\n\r\nsecret content\r\n"
        )
        .unwrap();
    }
    read(&(raw + "--b--\r\n")).sheet
}

#[test]
fn the_files_are_listed_by_name() {
    let names = ["photo.jpg", "bill.pdf.exe", "bill.pdf.exe"].map(str::to_owned);
    let sheet = with_files(&names);
    let found: Vec<_> = sheet
        .files
        .iter()
        .map(|it| (it.name.as_str(), it.evidence.as_deref()))
        .collect();
    let bill = ("bill.pdf.exe", Some("disguised-file-1"));
    assert_eq!(found, [("photo.jpg", None), bill, bill]);
    assert!(!sheet.cut);
    assert!(!serde_json::to_string(&sheet).unwrap().contains("secret"));

    let none = serde_json::to_value(sheet_with("Subject: x")).unwrap();
    assert!(none.get("files").is_none() && none.get("replyTo").is_none());
}

#[test]
fn many_files_and_long_names_are_cut() {
    let many: Vec<String> = (0..21).map(|n| format!("{n}.txt")).collect();
    let sheet = with_files(&many);
    assert_eq!((sheet.files.len(), sheet.cut), (20, true));
    assert!(!with_files(&many[..20]).cut);

    let sheet = with_files(&["x".repeat(300)]);
    assert_eq!((sheet.files[0].name.len(), sheet.cut), (253, true));
}

/// Each term must be a piece of the text that the reader has in front of them.
#[test]
fn the_details_name_words_of_the_email() {
    let body = "Dear customer,\r\n\r\nYour account has been limited. Please click the link below to \
        verify your account information:\r\n\r\nhttp://198.51.100.23/login\r\n\r\nWrite to \
        desk@bank.example within 24 hours, or your account will be suspended.\r\n";
    let raw = format!("From: a@b.example\r\nSubject: Notice\r\n\r\n{body}");
    let details = read(&raw).details.unwrap();
    assert_eq!(details.contributions.len(), 12);

    let mut terms = 0;
    for Contribution { feature, term, .. } in &details.contributions {
        match (feature.as_str(), term) {
            ("text:word" | "text:letters", Some(term)) => {
                let is_there = term.split(' ').all(|word| body.contains(word));
                assert!(is_there, "{term} is not in the email");
                terms += 1;
            }
            ("text:link" | "text:address" | "text:number", None) => {}
            (name, None) => assert!(name.contains("__"), "{name}"),
            other => panic!("{other:?}"),
        }
    }
    assert!(terms > 0);
    let sizes: Vec<f64> = details
        .contributions
        .iter()
        .map(|it| it.value.abs())
        .collect();
    assert!(sizes.is_sorted_by(|one, next| one >= next));
    println!("{:#?}", details.contributions);
}
