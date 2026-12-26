//! Scores raw emails for the parity test with Python: `contrejour-cli <folder of the artifact>`.
//!
//! The emails are real, so this program never writes a word of them, not even in an error. It writes
//! numbers, yes or no, and hashes.
//!
//! On the standard input, for each email, all numbers in little-endian:
//!
//! | Bytes | Content |
//! |---|---|
//! | 4 | length of the email, `u32` |
//! | 8 | `urls__url_max_host_entropy` as Python computes it, `f64` |
//! | 8 | `headers__hdr_display_name_brand_mismatch` as Python computes it, `f64` |
//! | length | the email |
//!
//! These two are not written yet. When they are there, the two numbers can go away.
//!
//! On the standard output, one line of JSON for each email, in the same order. With a second argument,
//! `levels`, the line has the levels and the evidence instead: see `levels.rs`.

#![forbid(unsafe_code)]

mod fields;
mod levels;

use std::error::Error;
use std::io::{self, BufWriter, Read, Write};
use std::path::Path;

use contrejour_core::email::Email;
use contrejour_core::html::read_html;
use contrejour_core::model::Model;
use contrejour_core::parse::parse_email_with;
use contrejour_core::scrub::scrubbed_text;
use contrejour_core::{attachments, headers, lexicon, urls};
use serde_json::{Value, json};

/// Larger than any email of the corpus. A wrong length must not ask for all the memory.
const MAX_BYTES: u32 = 100_000_000;

fn main() -> Result<(), Box<dyn Error>> {
    // The usual message of a panic can quote the text that was being read. Ours has the place only.
    std::panic::set_hook(Box::new(|panic| {
        if let Some(place) = panic.location() {
            eprintln!("panic at {}:{}", place.file(), place.line());
        }
    }));
    let folder = std::env::args_os()
        .nth(1)
        .ok_or("give the folder of the artifact")?;
    let folder = Path::new(&folder);
    let model = Model::load(
        &std::fs::read(folder.join("model.json"))?,
        &std::fs::read(folder.join("vocab.bin"))?,
    )?;
    let wants_levels = std::env::args_os()
        .nth(2)
        .is_some_and(|mode| mode == "levels");
    let mut input = io::stdin().lock();
    let mut output = BufWriter::new(io::stdout().lock());
    while let Some(request) = read_request(&mut input)? {
        let line = if wants_levels {
            levels::answer(&model, &request)?
        } else {
            answer(&model, &request)?
        };
        writeln!(output, "{line}")?;
    }
    output.flush()?;
    Ok(())
}

struct Request {
    raw: Vec<u8>,
    /// The two features left to write, by name.
    from_python: [(&'static str, f64); 2],
}

/// `None` at the end of the input.
fn read_request(input: &mut impl Read) -> io::Result<Option<Request>> {
    let mut length = [0; 4];
    match input.read_exact(&mut length) {
        Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(None),
        other => other?,
    }
    let length = u32::from_le_bytes(length);
    if length > MAX_BYTES {
        return Err(io::Error::other("a length is too large"));
    }
    let entropy = read_f64(input)?;
    let brand = read_f64(input)?;
    let mut raw = Vec::new();
    input.take(u64::from(length)).read_to_end(&mut raw)?;
    Ok(Some(Request {
        raw,
        from_python: [
            ("urls__url_max_host_entropy", entropy),
            ("headers__hdr_display_name_brand_mismatch", brand),
        ],
    }))
}

fn read_f64(input: &mut impl Read) -> io::Result<f64> {
    let mut bytes = [0; 8];
    input.read_exact(&mut bytes)?;
    Ok(f64::from_le_bytes(bytes))
}

fn answer(model: &Model, request: &Request) -> Result<Value, Box<dyn Error>> {
    let email = parse_email_with(&request.raw, decode_asian);
    let structured = structured_features(&email, &request.from_python);
    let text = scrubbed_text(&email);
    let result = model.explain(&structured, &text)?;
    let structured: serde_json::Map<String, Value> = structured
        .into_iter()
        .map(|(name, value)| (name.to_owned(), json!(value)))
        .collect();
    Ok(json!({
        "margin": result.margin,
        "score": result.score,
        "flagged": { "1pct": result.flagged.one_percent, "01pct": result.flagged.tenth_percent },
        "structured": structured,
        "fields": fields::hashes(&email, &text),
    }))
}

/// What the `TextDecoder` of a browser does: both follow the WHATWG Encoding Standard.
fn decode_asian(label: &str, bytes: &[u8], strict: bool) -> Option<String> {
    let encoding = encoding_rs::Encoding::for_label(label.as_bytes())?;
    let (text, is_broken) = encoding.decode_without_bom_handling(bytes);
    (!(strict && is_broken)).then(|| text.into_owned())
}

/// Every structured feature, with the values of Python in place of the ones that are not written yet.
fn structured_features(
    email: &Email,
    from_python: &[(&'static str, f64)],
) -> Vec<(&'static str, f64)> {
    let anchors = read_html(&email.html_body).anchors;
    let mut found = lexicon::features(email);
    found.extend(urls::features(&email.urls, &anchors));
    found.extend(headers::features(email));
    found.extend(attachments::features(email));
    found.retain(|(name, _)| from_python.iter().all(|(other, _)| other != name));
    found.extend(from_python);
    found
}
