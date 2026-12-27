//! What moved the score the most, in words that a person can find in the email.
//!
//! The model has one column per term, and knows a term by its hash only. So we look for each term in
//! the text that the model read, and show the piece of the email that stands there.

use std::collections::BTreeMap;
use std::ops::Range;

use crate::chars::{is_digit, is_word};
use crate::evidence::crop;
use crate::model::{Explanation, Model};
use crate::report::Contribution;
use crate::scrub::{ADDRESS_MARK, LINK_MARK};
use crate::tfidf::{Normalised, normalise};

/// How many lines the technical details show.
const MAX_CONTRIBUTIONS: usize = 12;

/// A letter can carry thousands of accents, so a short term may be a long piece of text.
const MAX_TERM_CHARS: usize = 80;

/// The strongest first, up or down. `text` is what the model read.
///
/// The names are described in `web/src/report.ts`. Terms that read the same are one line: the model
/// has a column for `ver` at the start of a word, and another one for `ver` in the middle.
pub(crate) fn strongest(model: &Model, explanation: &Explanation, text: &str) -> Vec<Contribution> {
    let structured = model
        .structured_names()
        .iter()
        .zip(&explanation.contributions)
        .map(|(feature, value)| Contribution {
            feature: feature.clone(),
            term: None,
            value: *value,
        });
    let mut all: Vec<Contribution> = structured
        .chain(of_the_text(model, explanation, text))
        .map(|it| Contribution {
            value: rounded(it.value),
            ..it
        })
        .filter(|it| it.value != 0.0)
        .collect();
    all.sort_by(|one, other| other.value.abs().total_cmp(&one.value.abs()));
    all.truncate(MAX_CONTRIBUTIONS);
    all
}

/// One line for each term, and one for each thing that the model does not read as it is written.
fn of_the_text(model: &Model, explanation: &Explanation, text: &str) -> Vec<Contribution> {
    let text = Text::new(text);
    // The first place of each column, and a better one if there is one: a place in the email itself.
    let mut places: BTreeMap<usize, (Feature, Range<usize>)> = BTreeMap::new();
    for term in model.known_terms(&text.normalised) {
        let is_word = model.is_word_column(term.column);
        let found = (text.feature(&term.range, is_word), term.range);
        let place = places.entry(term.column).or_insert_with(|| found.clone());
        if place.0.has_no_term() && !found.0.has_no_term() {
            *place = found;
        }
    }
    let mut lines: BTreeMap<(Feature, &str), Contribution> = BTreeMap::new();
    for (column, (feature, range)) in places {
        let value = explanation.contributions.get(column).copied();
        let term = text.normalised.as_str().get(range.clone()).unwrap_or("");
        let key = (feature, if feature.has_no_term() { "" } else { term });
        let line = lines.entry(key).or_insert_with(|| Contribution {
            feature: feature.name().to_owned(),
            term: (!feature.has_no_term()).then(|| text.as_written(&range, feature)),
            value: 0.0,
        });
        line.value += value.unwrap_or(0.0);
    }
    lines.into_values().collect()
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, PartialOrd, Ord)]
enum Feature {
    Word,
    Letters,
    /// The model reads the same word in place of every link, so there is no term to show.
    Link,
    Address,
    /// Every number is a zero for the model.
    Number,
}

impl Feature {
    fn name(self) -> &'static str {
        match self {
            Self::Word => "text:word",
            Self::Letters => "text:letters",
            Self::Link => "text:link",
            Self::Address => "text:address",
            Self::Number => "text:number",
        }
    }

    fn has_no_term(self) -> bool {
        !matches!(self, Self::Word | Self::Letters)
    }
}

/// The text that the model read, and where the words stand that the email does not have.
struct Text<'a> {
    original: &'a str,
    normalised: Normalised,
    marks: Vec<(Range<usize>, Feature)>,
}

impl<'a> Text<'a> {
    fn new(original: &'a str) -> Self {
        let normalised = normalise(original);
        let mut marks: Vec<_> = [(LINK_MARK, Feature::Link), (ADDRESS_MARK, Feature::Address)]
            .into_iter()
            .flat_map(|(mark, feature)| {
                let found = normalised.as_str().match_indices(mark);
                found.map(move |(start, _)| (start..start + mark.len(), feature))
            })
            .collect();
        marks.sort_by_key(|(range, _)| range.start);
        Self {
            original,
            normalised,
            marks,
        }
    }

    fn feature(&self, range: &Range<usize>, is_word_term: bool) -> Feature {
        let next = self.marks.partition_point(|(it, _)| it.end <= range.start);
        if let Some((mark, feature)) = self.marks.get(next)
            && mark.start < range.end
        {
            return *feature;
        }
        let term = self.normalised.as_str().get(range.clone()).unwrap_or("");
        if term.contains(is_digit) {
            Feature::Number
        } else if is_word_term {
            Feature::Word
        } else {
            Feature::Letters
        }
    }

    /// The piece of the email, with its capitals and its accents. Two words may have anything between
    /// them, even a word of one letter that the model skips: we show a space.
    fn as_written(&self, range: &Range<usize>, feature: Feature) -> String {
        let piece = |range: &Range<usize>| {
            let written = self.normalised.original_range(range);
            crop(self.original.get(written).unwrap_or(""), MAX_TERM_CHARS)
        };
        let term = self.normalised.as_str().get(range.clone()).unwrap_or("");
        if feature != Feature::Word || !term.contains(|c| !is_word(c)) {
            return piece(range).to_owned();
        }
        let first = term.find(|c| !is_word(c)).unwrap_or(term.len());
        let last = term.trim_end_matches(is_word).len();
        let (first, last) = (
            range.start..range.start + first,
            range.start + last..range.end,
        );
        format!("{} {}", piece(&first), piece(&last))
    }
}

/// Six decimals. The last ones of an `f64` change from one processor to the next.
pub(crate) fn rounded(value: f64) -> f64 {
    // `+ 0.0` turns `-0.0` into `0.0`.
    (value * 1e6).round() / 1e6 + 0.0
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The feature and the piece of a term, given by its place in the normalised text.
    fn shown(text: &str, term: &str, is_word: bool) -> (&'static str, String) {
        let text = Text::new(text);
        let start = text.normalised.as_str().find(term).unwrap();
        let range = start..start + term.len();
        let feature = text.feature(&range, is_word);
        (feature.name(), text.as_written(&range, feature))
    }

    #[test]
    fn a_term_is_shown_as_the_email_writes_it() {
        let text = "V\u{e9}rify  your, a   ACCOUNT";
        assert_eq!(
            shown(text, "verify", true),
            ("text:word", "V\u{e9}rify".to_owned())
        );
        assert_eq!(
            shown(text, "your, a   account", true),
            ("text:word", "your ACCOUNT".to_owned())
        );
        assert_eq!(
            shown(text, "eri", false),
            ("text:letters", "\u{e9}ri".to_owned())
        );
    }

    #[test]
    fn what_the_email_does_not_say_has_its_own_feature() {
        let text = "write to emailaddress or open urladdress in 0 hours";
        for (term, expected) in [
            ("emailaddress", "text:address"),
            ("open urladdress", "text:link"),
            ("0 hours", "text:number"),
            ("hours", "text:word"),
        ] {
            assert_eq!(shown(text, term, true).0, expected, "{term}");
        }
        assert_eq!(shown(text, "ladd", false).0, "text:address");
    }

    #[test]
    fn a_letter_with_a_thousand_accents_is_cut() {
        let text = format!("caf{}", "e".to_owned() + &"\u{301}".repeat(1_000));
        let (_, term) = shown(&text, "cafe", true);
        assert_eq!(term.chars().count(), MAX_TERM_CHARS);
    }
}
