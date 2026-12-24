//! One test per kind of email. All fixtures are made up.

use contrejour_core::{Attachment, Summary, summarise};

fn chars(text: &str) -> usize {
    text.chars().count()
}

#[test]
fn plain_text() {
    let raw = include_bytes!("fixtures/plain.eml");
    let expected = Summary {
        from_name: Some("Alice Martin".into()),
        from_address: Some("alice@voisins.example".into()),
        subject: Some("Lunch on Sunday".into()),
        text_chars: chars("See you at noon.\r\n"),
        html_chars: 0,
        parts: 1,
        attachments: vec![],
        bytes: raw.len(),
    };
    assert_eq!(summarise(raw), expected);
}

#[test]
fn html_only_does_not_count_a_converted_text_body() {
    let summary = summarise(include_bytes!("fixtures/html_only.eml"));
    let html = "<p>Track it <a href=\"http://198.51.100.23/track\">here</a>.</p>\r\n";
    assert_eq!(summary.text_chars, 0);
    assert_eq!(summary.html_chars, chars(html));
    assert_eq!(summary.parts, 1);
}

#[test]
fn alternative_counts_both_versions() {
    let summary = summarise(include_bytes!("fixtures/alternative.eml"));
    assert_eq!(summary.text_chars, chars("Short text."));
    assert_eq!(summary.html_chars, chars("<p>A longer page.</p>"));
    assert_eq!(summary.parts, 3);
    assert_eq!(summary.attachments, []);
}

#[test]
fn encoded_french_headers_are_decoded() {
    let summary = summarise(include_bytes!("fixtures/french_subject.eml"));
    assert_eq!(summary.from_name.as_deref(), Some("Hélène Dupré"));
    assert_eq!(summary.subject.as_deref(), Some("Réunion décalée à Noël"));
    // Characters, not bytes: each accented letter counts once.
    assert_eq!(summary.text_chars, chars("À bientôt\r\n"));
}

#[test]
fn attachment_is_listed_with_its_decoded_size() {
    let summary = summarise(include_bytes!("fixtures/attachment.eml"));
    let expected = Attachment {
        name: Some("invoice.pdf".into()),
        declared_type: Some("application/pdf".into()),
        size: b"%PDF-1.4\n".len(),
    };
    assert_eq!(summary.attachments, [expected]);
    assert_eq!(summary.text_chars, chars("Invoice attached."));
}

#[test]
fn text_file_attached_is_not_body_text() {
    let raw = b"Content-Type: multipart/mixed; boundary=b\r\n\r\n\
        --b\r\n\r\nHello\r\n\
        --b\r\nContent-Type: text/plain\r\n\
        Content-Disposition: attachment; filename=notes.txt\r\n\r\nLong notes\r\n--b--\r\n";
    let summary = summarise(raw);
    assert_eq!(summary.text_chars, chars("Hello"));
    assert_eq!(summary.attachments.len(), 1);
}

#[test]
fn text_hidden_from_every_body_list_is_still_counted() {
    // The parser puts the last part in neither body and does not call it an attachment.
    let raw = b"Content-Type: multipart/alternative; boundary=a\r\n\r\n\
        --a\r\nContent-Type: multipart/mixed; boundary=m\r\n\r\n\
        --m\r\nContent-Type: text/plain\r\n\r\nOne\r\n\
        --m\r\nContent-Type: text/html\r\n\r\n<p>Two</p>\r\n\
        --m\r\nContent-Type: text/plain\r\n\r\nThree\r\n\
        --m--\r\n--a--\r\n";
    let summary = summarise(raw);
    assert_eq!(summary.text_chars, chars("OneThree"));
    assert_eq!(summary.html_chars, chars("<p>Two</p>"));
    assert_eq!(summary.attachments, []);
}

#[test]
fn empty_input_gives_an_empty_summary() {
    assert_eq!(summarise(b""), Summary::default());
}

#[test]
fn binary_garbage_gives_an_empty_summary() {
    let garbage = [0x89, 0x50, 0x4e, 0x47, 0x00, 0xff, 0xfe, 0x1a, 0x00, 0x80];
    let expected = Summary {
        bytes: garbage.len(),
        ..Summary::default()
    };
    assert_eq!(summarise(&garbage), expected);
}

#[test]
fn deep_nesting_stops_at_the_parser_limit() {
    // Fixed-width numbers: when no exact boundary is left, the parser accepts any line that
    // contains it, so `b62` would also match `b620`.
    let levels = (0..5_000).map(|level| {
        format!("Content-Type: multipart/mixed; boundary=b{level:04}\r\n\r\n--b{level:04}\r\n")
    });
    let raw = format!(
        "Subject: Deep\r\n{}\r\nBottom\r\n",
        levels.collect::<String>()
    );
    let summary = summarise(raw.as_bytes());
    assert_eq!(summary.subject.as_deref(), Some("Deep"));
    // The parser opens 64 containers at most and leaves the rest unread.
    assert_eq!(summary.parts, 64);
}

#[test]
fn json_has_the_names_the_web_app_reads() {
    let json = serde_json::to_value(summarise(b"")).unwrap();
    let expected = serde_json::json!({
        "from_name": null, "from_address": null, "subject": null,
        "text_chars": 0, "html_chars": 0, "parts": 0, "attachments": [], "bytes": 0,
    });
    assert_eq!(json, expected);
}
