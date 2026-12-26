//! The words that the model has often seen in phishing, and where they stand on the sheet.

use std::collections::HashMap;
use std::ops::Range;

use crate::chars::{is_space, is_word};
use crate::model::{Explanation, Model};
use crate::tfidf::normalise;

/// How many terms of the model we look for. The others push too little to be worth a light.
const MAX_TERMS: usize = 8;
const MAX_PASSAGES: usize = 6;

/// A passage: which text, which bytes of it.
pub(crate) type Passage = (usize, Range<usize>);

/// Whether the words of the email, all together, push the score up.
pub(crate) fn words_push_up(model: &Model, explanation: &Explanation) -> bool {
    let pushes = present_terms(model, explanation).map(|(_, push)| push);
    pushes.sum::<f64>() > 0.0
}

/// Column and contribution of the terms that the email has. An absent term can push too, but it has
/// no place to show.
fn present_terms<'a>(
    model: &Model,
    explanation: &'a Explanation,
) -> impl Iterator<Item = (usize, f64)> + use<'a> {
    let first = model.structured_names().len();
    let values = explanation.features.iter().zip(&explanation.contributions);
    values
        .enumerate()
        .skip(first)
        .filter(|(_, (value, _))| **value > 0.0)
        .map(|(column, (_, push))| (column, *push))
}

/// The passages of `texts` that hold the strongest terms, at most `MAX_PASSAGES`.
///
/// The model read a text without names, links and digits, and sometimes another part of the email.
/// So we do not follow its positions: we look for its terms in the texts that the reader sees.
pub(crate) fn passages(model: &Model, explanation: &Explanation, texts: &[&str]) -> Vec<Passage> {
    let strongest = strongest_terms(model, explanation);
    let mut found: Vec<(f64, Passage)> = Vec::new();
    for (place, text) in texts.iter().enumerate() {
        let weights = word_weights(model, &strongest, text);
        found.extend(
            merged(text, &weights)
                .into_iter()
                .map(|(weight, range)| (weight, (place, range))),
        );
    }
    // `total_cmp` orders all the `f64`, even NaN. The sort is stable, so equal ones keep their order.
    found.sort_by(|(one, _), (other, _)| other.total_cmp(one));
    found.truncate(MAX_PASSAGES);
    found.into_iter().map(|(_, passage)| passage).collect()
}

/// The few terms that push the most.
fn strongest_terms(model: &Model, explanation: &Explanation) -> HashMap<usize, f64> {
    let mut terms: Vec<(usize, f64)> = present_terms(model, explanation)
        .filter(|(_, push)| *push > 0.0)
        .collect();
    terms.sort_by(|(_, one), (_, other)| other.total_cmp(one));
    terms.truncate(MAX_TERMS);
    terms.into_iter().collect()
}

/// The words of `text`, with the sum of the terms that touch them.
fn word_weights(
    model: &Model,
    strongest: &HashMap<usize, f64>,
    text: &str,
) -> Vec<(f64, Range<usize>)> {
    let mut words: Vec<(f64, Range<usize>)> =
        words(text).into_iter().map(|range| (0.0, range)).collect();
    let plain = normalise(text);
    for term in model.known_terms(&plain) {
        let Some(push) = strongest.get(&term.column) else {
            continue;
        };
        let range = plain.original_range(&term.range);
        // The words are sorted, so `partition_point` finds the first one like `bisect` does.
        let first = words.partition_point(|(_, word)| word.end <= range.start);
        for (weight, _) in words
            .iter_mut()
            .skip(first)
            .take_while(|(_, word)| word.start < range.end)
        {
            *weight += push;
        }
    }
    words
}

/// The runs of letters and digits.
fn words(text: &str) -> Vec<Range<usize>> {
    let mut words: Vec<Range<usize>> = Vec::new();
    for (at, c) in text.char_indices().filter(|(_, c)| is_word(*c)) {
        let end = at + c.len_utf8();
        match words.last_mut() {
            Some(word) if word.end == at => word.end = end,
            _ => words.push(at..end),
        }
    }
    words
}

/// Joins the words with a weight when only spaces stand between them.
fn merged(text: &str, words: &[(f64, Range<usize>)]) -> Vec<(f64, Range<usize>)> {
    let mut passages: Vec<(f64, Range<usize>)> = Vec::new();
    for (weight, word) in words.iter().filter(|(weight, _)| *weight > 0.0) {
        if let Some((total, passage)) = passages.last_mut()
            && let Some(between) = text.get(passage.end..word.start)
            && between.chars().all(is_space)
        {
            *total += weight;
            passage.end = word.end;
        } else {
            passages.push((*weight, word.clone()));
        }
    }
    passages
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn neighbours_become_one_passage() {
        let text = "Vérify your  account, now";
        let words = words(text);
        assert_eq!(words.len(), 4);
        let weights: Vec<_> = [1.0, 2.0, 0.5, 1.0].into_iter().zip(words).collect();
        let found: Vec<_> = merged(text, &weights)
            .into_iter()
            .map(|(weight, range)| (weight, &text[range]))
            .collect();
        assert_eq!(found, [(3.5, "Vérify your  account"), (1.0, "now")]);
    }
}
