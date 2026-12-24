//! Turns the parsed message into a [`Summary`].

use mail_parser::{ContentType, Message, MessageParser, MessagePart, PartKind};

use crate::{Attachment, Summary};

/// Describes a raw email. Never fails: when the input is not an email, only `bytes` is filled.
#[must_use]
pub fn summarise(raw: &[u8]) -> Summary {
    match MessageParser::new().parse(raw) {
        Some(message) => describe(&message, raw.len()),
        None => Summary {
            bytes: raw.len(),
            ..Summary::default()
        },
    }
}

fn describe(message: &Message, bytes: usize) -> Summary {
    let sender = message.from().and_then(|from| from.first());

    let mut summary = Summary {
        from_name: sender.and_then(|it| it.name()).map(String::from),
        from_address: sender.and_then(|it| it.address()).map(String::from),
        subject: message.subject().map(String::from),
        attachments: message.attachments().map(describe_attachment).collect(),
        bytes,
        ..Summary::default()
    };

    // We walk the real parts instead of calling `body_text` or `body_html`. Those two convert HTML
    // to text, or text to HTML, when one version is missing, and would report a body nobody sent.
    for part in message.root().parts() {
        summary.parts += 1;
        if part.is_attachment() {
            continue;
        }
        match part.kind() {
            PartKind::Text => summary.text_chars += count_chars(part),
            PartKind::Html => summary.html_chars += count_chars(part),
            _ => {}
        }
    }
    summary
}

fn count_chars(part: MessagePart) -> usize {
    // `len()` would count bytes, and an accented letter takes two of them in UTF-8.
    part.text().map_or(0, |text| text.chars().count())
}

fn describe_attachment(part: MessagePart) -> Attachment {
    Attachment {
        name: part.attachment_name().map(String::from),
        declared_type: part.content_type().map(full_type),
        size: part.decoded_len(),
    }
}

/// Joins the two halves of a type: `application` and `pdf` give `application/pdf`.
fn full_type(content_type: ContentType) -> String {
    match content_type.subtype() {
        Some(subtype) => format!("{}/{subtype}", content_type.ctype()),
        None => content_type.ctype().to_string(),
    }
}
