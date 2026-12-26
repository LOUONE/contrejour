//! From an email and a model to the object that the interface shows.

use crate::email::Email;
use crate::html::{Collector, HtmlContent, each_token};
use crate::model::{Explanation, Flagged, Model};
use crate::page::{Page, PageBuilder};
use crate::report::{Contribution, Details, Report};
use crate::vocabulary::Fnv1a;
use crate::{evidence, features, policy, scrub, sheet};

/// How many features the technical details show.
const MAX_CONTRIBUTIONS: usize = 8;

/// Everything that we say about an email. `raw` is the file as received, for its fingerprint.
///
/// This cannot fail. If the model was trained with features that this core does not have, the score
/// is missing and the evidence is still there.
#[must_use]
pub fn report(email: &Email, model: &Model, raw: &[u8]) -> Report {
    let (html, page) = read_body(email);
    let explanation = explain(email, &html, model);
    let flagged = explanation.as_ref().map_or(
        Flagged {
            one_percent: false,
            tenth_percent: false,
        },
        |it| it.flagged,
    );
    let shown = sheet::cut(&page);
    let texts: Vec<&str> = shown.texts.iter().map(String::as_str).collect();
    let judged = explanation.as_ref().map(|it| (model, it));
    let (evidence, marks) = evidence::collect(email, &page, &texts, judged);
    Report {
        level: policy::level(policy::RULE, flagged, &evidence),
        main: evidence.first().map(|it| it.id.clone()),
        sheet: sheet::write(email, &page, shown, &evidence, &marks),
        evidence,
        fingerprint: fingerprint(raw),
        details: explanation.map(|it| details(model, &it)),
    }
}

/// What the model reads: the structured columns by name, and the text without names, links and
/// digits.
#[must_use]
pub fn model_inputs(email: &Email, html: &HtmlContent) -> (Vec<(&'static str, f64)>, String) {
    let body = scrub::first_chars(email.body_text_with(html));
    (
        features::structured(email, html, body),
        scrub::scrub(body, &email.to),
    )
}

fn explain(email: &Email, html: &HtmlContent, model: &Model) -> Option<Explanation> {
    let (structured, text) = model_inputs(email, html);
    model.explain(&structured, &text).ok()
}

/// Reads the HTML once, for the features and for the sheet.
fn read_body(email: &Email) -> (HtmlContent, Page) {
    let mut collector = Collector::default();
    let mut builder = PageBuilder::default();
    each_token(&email.html_body, |token| {
        collector.take(&token);
        builder.take(&token);
    });
    if email.html_body.trim().is_empty() {
        builder.read_text(&email.text_body);
    }
    (collector.finish(), builder.finish())
}

fn details(model: &Model, explanation: &Explanation) -> Details {
    let mut contributions: Vec<Contribution> = model
        .structured_names()
        .iter()
        .zip(&explanation.contributions)
        .map(|(feature, value)| Contribution {
            feature: feature.clone(),
            value: rounded(*value),
        })
        .filter(|it| it.value != 0.0)
        .collect();
    contributions.sort_by(|one, other| other.value.abs().total_cmp(&one.value.abs()));
    contributions.truncate(MAX_CONTRIBUTIONS);
    Details {
        score: rounded(explanation.score),
        margin: rounded(explanation.margin),
        contributions,
    }
}

/// Six decimals. The last ones of an `f64` change from one processor to the next.
fn rounded(value: f64) -> f64 {
    // `+ 0.0` turns `-0.0` into `0.0`.
    (value * 1e6).round() / 1e6 + 0.0
}

/// 32 hexadecimal digits for the pattern of the envelope. This is not a cryptographic hash: somebody
/// who tries can make two files with the same one.
fn fingerprint(raw: &[u8]) -> String {
    let half = |start: &[u8]| mix(Fnv1a::default().with(start).with(raw).finish());
    format!("{:016x}{:016x}", half(b"left"), half(b"right"))
}

/// Spreads each bit over the whole number (the last step of `SplitMix64`). Without it, two files
/// that differ in their last byte would give nearly the same digits.
fn mix(mut bits: u64) -> u64 {
    bits = (bits ^ (bits >> 30)).wrapping_mul(0xbf58_476d_1ce4_e5b9);
    bits = (bits ^ (bits >> 27)).wrapping_mul(0x94d0_49bb_1331_11eb);
    bits ^ (bits >> 31)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_byte_changes_the_whole_fingerprint() {
        let (one, other) = (fingerprint(b"hello a"), fingerprint(b"hello b"));
        assert_eq!((one.len(), other.len()), (32, 32));
        let same = one.bytes().zip(other.bytes()).filter(|(a, b)| a == b);
        assert!(same.count() < 8, "{one} {other}");
    }
}
