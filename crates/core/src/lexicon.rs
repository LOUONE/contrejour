//! Cues of pressure and of credentials, capitals and exclamation marks. A port of `LexiconFeatures`.

use crate::chars::{is_alpha, is_space, is_word};
use crate::email::Email;
use crate::scrub::first_chars;

/// One regex of mailguard, written as a list of parts. Each part is a list of choices, and an empty
/// choice makes the part optional: `log ?in` is `[["log"], [" ", ""], ["in"]]`.
/// All of them start with `\b`.
struct Cue {
    parts: &'static [&'static [&'static str]],
    /// Whether the regex also ends with `\b`.
    ends_word: bool,
}

const fn whole(parts: &'static [&'static [&'static str]]) -> Cue {
    Cue {
        parts,
        ends_word: true,
    }
}

const fn beginning(parts: &'static [&'static [&'static str]]) -> Cue {
    Cue {
        parts,
        ends_word: false,
    }
}

const URGENCY: [Cue; 12] = [
    beginning(&[&["urgent"]]),
    whole(&[&["immediate"], &["ly", ""]]),
    whole(&[&["suspen"], &["d", "ded", "sion"]]),
    whole(&[&["expir"], &["e", "es", "ed", "ation", "ing"]]),
    whole(&[
        &["within "],
        &["24", "48", "72"],
        &[" ", ""],
        &["hours", "hrs", "h"],
    ]),
    whole(&[&["action "], &["is ", ""], &["required"]]),
    whole(&[&["final "], &["notice", "warning", "reminder"]]),
    whole(&[&["locked", "blocked", "lock out", "locked out"]]),
    whole(&[&["unusual "], &["activity", "signin", "sign-in", "login"]]),
    whole(&[&["unauthori"], &["s", "z"], &["ed"]]),
    beginning(&[&["de", "re"], &["activat"]]),
    whole(&[&["restrict"], &["ed", "ion", ""]]),
];

const CREDENTIALS: [Cue; 12] = [
    whole(&[&["pass"], &["word", "code"]]),
    whole(&[&["user"], &[" ", ""], &["name", "id"]]),
    whole(&[&["log"], &[" ", "-", ""], &["in"]]),
    whole(&[&["sign"], &[" ", ""], &["in"]]),
    whole(&[&["verif"], &["y", "ication", "ied"]]),
    whole(&[&["confirm"], &["ation", ""]]),
    whole(&[&["account"]]),
    whole(&[&["ssn", "social security"]]),
    whole(&[&["pin"]]),
    whole(&[&["credit card", "debit card", "card number", "cvv"]]),
    whole(&[&["billing"]]),
    whole(&[
        &["update "],
        &["your ", ""],
        &["account", "information", "details", "payment"],
    ]),
];

/// The features with their names, in the order of the model.
#[must_use]
pub fn features(email: &Email) -> Vec<(&'static str, f64)> {
    features_of(&email.subject, first_chars(&email.body_text()))
}

/// The same, for a caller that already has the first characters of the body.
#[must_use]
pub fn features_of(subject: &str, body: &str) -> Vec<(&'static str, f64)> {
    vec![
        ("lexicon__body_urgency_cues", cue_count(body, &URGENCY)),
        (
            "lexicon__body_credential_cues",
            cue_count(body, &CREDENTIALS),
        ),
        ("lexicon__body_uppercase_ratio", uppercase_ratio(body)),
        ("lexicon__body_exclamation_ratio", exclamation_ratio(body)),
        (
            "lexicon__subject_urgency_cues",
            cue_count(subject, &URGENCY),
        ),
        (
            "lexicon__subject_credential_cues",
            cue_count(subject, &CREDENTIALS),
        ),
        ("lexicon__subject_uppercase_ratio", uppercase_ratio(subject)),
        (
            "lexicon__subject_exclamation_ratio",
            exclamation_ratio(subject),
        ),
        (
            "lexicon__body_empty",
            f64::from(u8::from(body.chars().all(is_space))),
        ),
    ]
}

/// How many different cues the text has. A cue counts once, however often it repeats.
fn cue_count(text: &str, cues: &[Cue]) -> f64 {
    let mut missing: Vec<&Cue> = cues.iter().collect();
    for rest in from_each_word(text) {
        missing.retain(|cue| !matches(rest, cue.parts, cue.ends_word));
    }
    ratio(cues.len() - missing.len(), 1)
}

/// The text from its first word, from its second word, and so on: every place where `\b` can come
/// before a letter. Nothing is copied, a `&str` only points into the text.
fn from_each_word(text: &str) -> impl Iterator<Item = &str> {
    let mut after_word = false;
    text.char_indices().filter_map(move |(at, c)| {
        let starts = is_word(c) && !after_word;
        after_word = is_word(c);
        if starts { text.get(at..) } else { None }
    })
}

/// Whether the text starts with one choice of each part, in order. If a choice leads nowhere, `any`
/// tries the next one: this is the backtracking of a regex, over a few short words.
fn matches(text: &str, parts: &[&[&str]], ends_word: bool) -> bool {
    match parts.split_first() {
        None => !(ends_word && text.starts_with(is_word)),
        Some((choices, others)) => choices.iter().any(|choice| {
            after_literal(text, choice).is_some_and(|rest| matches(rest, others, ends_word))
        }),
    }
}

/// What follows `literal` at the start of the text, or `None`. `literal` is in lower case ASCII.
pub(crate) fn after_literal<'a>(text: &'a str, literal: &str) -> Option<&'a str> {
    let mut chars = text.chars();
    for expected in literal.chars() {
        if ascii_twin(chars.next()?) != expected {
            return None;
        }
    }
    Some(chars.as_str())
}

/// Lower case, as `re.IGNORECASE` sees it. Four letters outside ASCII are equal to an ASCII one:
/// the two Turkish `i`, the long `s` of old books, and the Kelvin sign.
pub(crate) fn ascii_twin(c: char) -> char {
    match c {
        '\u{130}' | '\u{131}' => 'i',
        '\u{17f}' => 's',
        '\u{212a}' => 'k',
        _ => c.to_ascii_lowercase(),
    }
}

fn uppercase_ratio(text: &str) -> f64 {
    let (mut letters, mut capitals) = (0, 0);
    for c in text.chars().filter(|&c| is_alpha(c)) {
        letters += 1;
        capitals += usize::from(c.is_uppercase());
    }
    ratio(capitals, letters)
}

/// Share of `!` among the characters that are not spaces.
fn exclamation_ratio(text: &str) -> f64 {
    let visible = text.chars().filter(|&c| !is_space(c)).count();
    ratio(text.matches('!').count(), visible)
}

/// 0 when there is nothing to count. Python converts to float by itself, Rust wants it written.
#[allow(clippy::cast_precision_loss)] // Exact up to 2^53, and a file has at most 25 MB.
fn ratio(part: usize, total: usize) -> f64 {
    if total == 0 {
        return 0.0;
    }
    part as f64 / total as f64
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    #[allow(clippy::float_cmp)] // Whole numbers.
    fn a_cue_counts_once_and_only_as_a_word() {
        assert_eq!(cue_count("URGENT! urgently locked out", &URGENCY), 2.0);
        assert_eq!(cue_count("unlocked, blocked_out", &URGENCY), 0.0);
        assert_eq!(cue_count("Log-in with your P\u{130}N", &CREDENTIALS), 2.0);
    }
}
