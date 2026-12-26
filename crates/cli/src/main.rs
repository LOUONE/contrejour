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
//! | length | the email |
//!
//! On the standard output, one line of JSON for each email, in the same order. With a second argument,
//! `levels`, the line has the levels and the evidence instead: see `levels.rs`.
//!
//! `contrejour-cli survey PATH...` is for a person with a mailbox of their own: see `survey.rs`.

#![forbid(unsafe_code)]

mod fields;
mod levels;
mod mailbox;
mod survey;

use std::error::Error;
use std::io::{self, BufWriter, Read, Write};
use std::path::Path;

use contrejour_core::analyse::model_inputs;
use contrejour_core::html::read_html;
use contrejour_core::model::Model;
use contrejour_core::parse::parse_email_with;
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
    if std::env::args_os().nth(1).is_some_and(|it| it == "survey") {
        match survey::run(std::env::args_os().skip(2)) {
            Ok(answer) => print!("{answer}"),
            Err(problem) => {
                eprintln!("{problem}");
                std::process::exit(1);
            }
        }
        return Ok(());
    }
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
    while let Some(raw) = read_email(&mut input)? {
        let line = if wants_levels {
            levels::answer(&model, &raw)?
        } else {
            answer(&model, &raw)?
        };
        writeln!(output, "{line}")?;
    }
    output.flush()?;
    Ok(())
}

/// `None` at the end of the input.
fn read_email(input: &mut impl Read) -> io::Result<Option<Vec<u8>>> {
    let mut length = [0; 4];
    match input.read_exact(&mut length) {
        Err(error) if error.kind() == io::ErrorKind::UnexpectedEof => return Ok(None),
        other => other?,
    }
    let length = u32::from_le_bytes(length);
    if length > MAX_BYTES {
        return Err(io::Error::other("a length is too large"));
    }
    let mut raw = Vec::new();
    input.take(u64::from(length)).read_to_end(&mut raw)?;
    Ok(Some(raw))
}

fn answer(model: &Model, raw: &[u8]) -> Result<Value, Box<dyn Error>> {
    let email = parse_email_with(raw, decode_asian);
    let (structured, text) = model_inputs(&email, &read_html(&email.html_body));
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
