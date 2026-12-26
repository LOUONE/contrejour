//! One hash for each field of an `Email`, so that two parsers can be compared without their texts.
//!
//! `scripts/parity_raw.py` computes the same hashes in Python.

use contrejour_core::email::Email;
use contrejour_core::vocabulary::fnv1a_64;
use serde_json::{Map, Value};

/// A field is a list of texts, some of them missing. We hash them with marks that no UTF-8 text can
/// contain: 0xFF after each text, 0xFE for a missing one.
fn hash<'a>(texts: impl IntoIterator<Item = Option<&'a str>>) -> Value {
    let mut bytes = Vec::new();
    for text in texts {
        match text {
            Some(text) => {
                bytes.extend(text.as_bytes());
                bytes.push(0xff);
            }
            None => bytes.push(0xfe),
        }
    }
    // As text: JavaScript and some JSON readers round a number of 64 bits.
    Value::String(format!("{:016x}", fnv1a_64(&bytes)))
}

pub fn hashes(email: &Email, scrubbed_text: &str) -> Map<String, Value> {
    let list = |texts: &[String]| hash(texts.iter().map(|text| Some(text.as_str())));
    let files = &email.attachments;
    let sizes: Vec<String> = files.iter().map(|file| file.size.to_string()).collect();
    let headers = email.headers.iter();
    let fields = [
        (
            "headers",
            hash(headers.flat_map(|it| [Some(it.name.as_str()), Some(it.value.as_str())])),
        ),
        ("message_id", hash([email.message_id.as_deref()])),
        ("subject", hash([Some(email.subject.as_str())])),
        ("from_name", hash([email.from_name.as_deref()])),
        ("from_address", hash([email.from_address.as_deref()])),
        ("reply_to", hash([email.reply_to.as_deref()])),
        ("return_path", hash([email.return_path.as_deref()])),
        ("to", list(&email.to)),
        ("date", hash([email.date.as_deref()])),
        ("text_body", hash([Some(email.text_body.as_str())])),
        ("html_body", hash([Some(email.html_body.as_str())])),
        ("urls", list(&email.urls)),
        (
            "attachment_names",
            hash(files.iter().map(|file| file.filename.as_deref())),
        ),
        (
            "attachment_types",
            hash(files.iter().map(|file| Some(file.content_type.as_str()))),
        ),
        ("attachment_sizes", list(&sizes)),
        (
            "attachment_families",
            hash(files.iter().map(|file| file.detected_type.as_deref())),
        ),
        ("scrubbed_text", hash([Some(scrubbed_text)])),
    ];
    fields
        .into_iter()
        .map(|(name, hash)| (name.to_owned(), hash))
        .collect()
}
