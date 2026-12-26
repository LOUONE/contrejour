//! The text the model reads, without what names the corpus, the recipient or the date.
//!
//! A port of `scrubbed_text`. Python makes five passes of `re.sub`, and so do we, in the same order:
//! each pass reads what the one before wrote. Every pass goes forward only.

use std::collections::HashSet;

use crate::chars::{is_alpha, is_digit, is_space, is_word};
use crate::email::Email;
use crate::lexicon::{after_literal, ascii_twin};
use crate::links::split_at_url;

/// The model never reads further. In characters, not in bytes: `é` is one character and two bytes.
pub const MAX_TEXT_CHARS: usize = 20_000;

/// Words that name the training mail or its owner.
const CORPUS_WORDS: [&str; 5] = ["jose", "nazario", "monkey", "spamassassin", "taint"];

/// What the model reads in place of an email address, and of a link.
pub(crate) const ADDRESS_MARK: &str = "emailaddress";
pub(crate) const LINK_MARK: &str = "urladdress";

#[must_use]
pub fn scrubbed_text(email: &Email) -> String {
    scrub(first_chars(&email.body_text()), &email.to)
}

/// The same, for a caller that already has the first characters of the body.
#[must_use]
pub fn scrub(body: &str, recipients: &[String]) -> String {
    let text = replace_addresses(body);
    let text = replace_urls(&text);
    let text = replace_digits(&text);
    let text = remove_corpus_words(&text);
    remove_names(&text, &recipient_words(recipients))
}

/// `text[:MAX_TEXT_CHARS]`, without a copy.
#[must_use]
pub fn first_chars(text: &str) -> &str {
    match text.char_indices().nth(MAX_TEXT_CHARS) {
        Some((end, _)) => text.get(..end).unwrap_or(text),
        None => text,
    }
}

/// Splits after the characters that `belongs` accepts. The first part may be empty.
fn split_run(text: &str, belongs: impl Fn(char) -> bool) -> (&str, &str) {
    let end = text.find(|c| !belongs(c)).unwrap_or(text.len());
    text.split_at_checked(end).unwrap_or((text, ""))
}

/// `[\w.+-]+@[\w-]+(?:\.[\w-]+)+`
///
/// If a run of `[\w.+-]` is not followed by a good domain, no shorter run is either: we copy it whole.
/// Python tries again from each of its characters.
fn replace_addresses(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while !rest.is_empty() {
        let (other, from_local) = split_run(rest, |c| !is_in_local_part(c));
        let (local, after) = split_run(from_local, is_in_local_part);
        out.push_str(other);
        rest = after;
        if local.is_empty() {
            continue;
        }
        if let Some(after) = after.strip_prefix('@').and_then(after_domain) {
            push_mark(&mut out, ADDRESS_MARK);
            rest = after;
        } else {
            out.push_str(local);
        }
    }
    out
}

fn push_mark(out: &mut String, mark: &str) {
    out.push(' ');
    out.push_str(mark);
    out.push(' ');
}

fn is_in_local_part(c: char) -> bool {
    is_word(c) || matches!(c, '.' | '+' | '-')
}

/// Two labels or more. A dot at the end stays outside.
fn after_domain(text: &str) -> Option<&str> {
    let mut rest = after_label(text)?;
    let mut labels = 1;
    while let Some(after) = rest.strip_prefix('.').and_then(after_label) {
        rest = after;
        labels += 1;
    }
    (labels >= 2).then_some(rest)
}

fn after_label(text: &str) -> Option<&str> {
    let (label, after) = split_run(text, |c| is_word(c) || c == '-');
    (!label.is_empty()).then_some(after)
}

/// `(?:https?://|www\.)\S+`
fn replace_urls(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some((before, _, after)) = split_at_url(rest, |c| !is_space(c)) {
        out.push_str(before);
        push_mark(&mut out, LINK_MARK);
        rest = after;
    }
    out.push_str(rest);
    out
}

/// `\d+` becomes `0`.
fn replace_digits(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut after_digit = false;
    for c in text.chars() {
        let digit = is_digit(c);
        if !digit {
            out.push(c);
        } else if !after_digit {
            out.push('0');
        }
        after_digit = digit;
    }
    out
}

/// Replaces words by a space. `read` receives each whole word (a run of `\w`) and the text after it,
/// and returns the text to go on with, or `None` to keep the word.
fn remove_words(text: &str, read: impl for<'a> Fn(&str, &'a str) -> Option<&'a str>) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while !rest.is_empty() {
        let (other, from_word) = split_run(rest, |c| !is_word(c));
        let (word, after) = split_run(from_word, is_word);
        out.push_str(other);
        rest = after;
        if let Some(after) = read(word, after) {
            out.push(' ');
            rest = after;
        } else {
            out.push_str(word);
        }
    }
    out
}

/// `\b(?:jose|...)(?:\.[a-z]{2,})*\b`
fn remove_corpus_words(text: &str) -> String {
    remove_words(text, |word, after| {
        CORPUS_WORDS
            .iter()
            .any(|name| after_literal(word, name) == Some(""))
            .then(|| after_domain_labels(after))
    })
}

/// Skips `.org`, `.co.uk`... The last `\b` of the regex wants whole words, so `.v2` stays.
fn after_domain_labels(text: &str) -> &str {
    let mut rest = text;
    while let Some(after_dot) = rest.strip_prefix('.') {
        let (label, after) = split_run(after_dot, is_word);
        let letters_only = label.chars().all(|c| ascii_twin(c).is_ascii_lowercase());
        if !letters_only || label.chars().count() < 2 {
            break;
        }
        rest = after;
    }
    rest
}

fn remove_names(text: &str, names: &HashSet<String>) -> String {
    if names.is_empty() {
        return text.to_owned();
    }
    remove_words(text, |word, after| {
        names.contains(&ignoring_case(word)).then_some(after)
    })
}

/// The words of the recipients: `jane.doe@x` gives `jane` and `doe`. Three letters or more.
fn recipient_words(recipients: &[String]) -> HashSet<String> {
    let mut names = HashSet::new();
    for address in recipients {
        let Some((local, _)) = address.rsplit_once('@') else {
            continue;
        };
        let folded = casefold(local);
        let words = folded.split(['.', '_', '+', '-']);
        names.extend(
            words
                .filter(|word| word.chars().count() >= 3 && word.chars().all(is_alpha))
                .map(ignoring_case),
        );
    }
    names
}

/// Nearly `str.casefold`, which Rust does not have: `Strauß` gives `strauss`.
/// It differs for the Turkish dotless `i` and for Cherokee, and `ignoring_case` removes both
/// differences.
fn casefold(text: &str) -> String {
    text.chars()
        .flat_map(char::to_lowercase)
        .flat_map(char::to_uppercase)
        .flat_map(char::to_lowercase)
        .collect()
}

/// Two words are equal for `re.IGNORECASE` when this gives the same text for both.
fn ignoring_case(word: &str) -> String {
    word.chars().map(same_for_both_cases).collect()
}

/// Lower, upper, then lower again: `σ` and `ς` have the same capital, so they meet.
/// A regex compares one character with one character, so `ß`, whose capital is `SS`, stays alone.
fn same_for_both_cases(c: char) -> char {
    let lower = first_lowercase(c);
    let mut upper = lower.to_uppercase();
    match (upper.next(), upper.next()) {
        (Some(upper), None) => first_lowercase(upper),
        _ => lower,
    }
}

/// A capital may have several lower case characters in Rust. Only `İ` does: `i` and a dot above.
fn first_lowercase(c: char) -> char {
    c.to_lowercase().next().unwrap_or(c)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn everything_in_order() {
        let email = Email {
            text_body: "Dear JANE, monkey.org wrote on 12/05 to a.b@c.test. See www.x.test/1 !"
                .to_owned(),
            to: vec!["jane.d@c.test".to_owned()],
            ..Email::default()
        };
        assert_eq!(
            scrubbed_text(&email),
            "Dear  ,   wrote on 0/0 to  emailaddress . See  urladdress  !"
        );
    }
}
