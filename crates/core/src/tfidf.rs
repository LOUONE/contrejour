//! From a text to the numbers that the trees read, and back from a term to its place in the text.
//!
//! ```text
//! text -> normalised text -> terms -> known terms -> counts -> TF-IDF values
//! ```

use std::collections::BTreeMap;
use std::ops::Range;

use unicode_normalization::char::{canonical_combining_class, decompose_compatible};

use crate::chars::{is_space, is_word};
use crate::vocabulary::{Fnv1a, Vocabulary};

// --- The normalised text -----------------------------------------------------------------------

/// A text in small letters and without accents, which remembers where each piece came from.
#[derive(Debug, Clone, Default)]
pub struct Normalised {
    text: String,
    /// For each original character that left something: where it starts here, then in the original.
    origins: Vec<(usize, usize)>,
    original_len: usize,
}

/// Lowercase, then decompose (NFKD), then drop the marks: "É" gives "e".
///
/// The order matters. NFKD can bring capitals back: the trademark sign becomes "TM" and stays so. The
/// model was trained that way.
#[must_use]
pub fn normalise(original: &str) -> Normalised {
    // The whole text at once, because a Greek sigma has another form at the end of a word.
    let lowered = original.to_lowercase();
    let mut lowered = lowered.chars();
    let mut out = Normalised {
        original_len: original.len(),
        ..Normalised::default()
    };
    for (place, c) in original.char_indices() {
        let start = out.text.len();
        // One capital can give several small letters. `c` alone tells how many of them are its own.
        for small in lowered.by_ref().take(c.to_lowercase().count()) {
            push_decomposed(small, &mut out.text);
        }
        if out.text.len() > start {
            out.origins.push((start, place));
        }
    }
    out
}

/// NFKD also sorts the marks that follow a letter. We drop them all, so there is nothing to sort, and
/// one character at a time is enough.
fn push_decomposed(c: char, out: &mut String) {
    if c.is_ascii() {
        out.push(c);
        return;
    }
    decompose_compatible(c, |piece| {
        // `unicodedata.combining(c)` in Python. Some vowel signs of Hindi have the class 0: they stay.
        if canonical_combining_class(piece) == 0 {
            out.push(piece);
        }
    });
}

impl Normalised {
    #[must_use]
    pub fn as_str(&self) -> &str {
        &self.text
    }

    /// The bytes of the original text that gave these bytes of the normalised text.
    ///
    /// The answer always covers whole characters, with the accents that follow them. For example, "e"
    /// in the normalised text leads to the two or three bytes of "é".
    #[must_use]
    pub fn original_range(&self, range: &Range<usize>) -> Range<usize> {
        if range.is_empty() {
            return 0..0;
        }
        // The last character that starts at or before the range, then the first one after it.
        let first = self
            .origins
            .partition_point(|(here, _)| *here <= range.start);
        let after = self.origins.partition_point(|(here, _)| *here < range.end);
        let original = |index: usize| self.origins.get(index).map(|(_, there)| *there);
        let start = first.checked_sub(1).and_then(original).unwrap_or(0);
        start..original(after).unwrap_or(self.original_len)
    }
}

// --- The terms ---------------------------------------------------------------------------------

/// A term of the text: its hash, and the bytes of the normalised text where it stands.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct Term {
    pub hash: u64,
    pub range: Range<usize>,
}

/// The longest runs of characters that all pass the test, each with the place where it starts.
fn runs(text: &str, keep: fn(char) -> bool) -> impl Iterator<Item = (usize, &str)> {
    let mut next = 0;
    // Each piece ends with the character that cut it, so the lengths of the pieces add up.
    text.split_inclusive(move |c| !keep(c))
        .map(move |piece| {
            let start = next;
            next += piece.len();
            (start, piece.trim_end_matches(|c| !keep(c)))
        })
        .filter(|(_, run)| !run.is_empty())
}

/// Calls `found` on each word of two characters or more, and on each pair of neighbouring words.
///
/// It is `\b\w\w+\b` in Python. A pair is hashed with one space between its words, whatever stands
/// there in the text. Its range goes from the start of the first word to the end of the second one.
///
/// Python returns a list of strings. Here the caller gives a function that receives the terms one by
/// one, so nothing is stored for the terms that the model does not know.
pub fn each_word_term(text: &str, mut found: impl FnMut(Term)) {
    let mut previous: Option<(usize, Fnv1a)> = None;
    let words = runs(text, is_word).filter(|(_, word)| word.chars().nth(1).is_some());
    for (start, word) in words {
        let end = start + word.len();
        let single = Fnv1a::default().with(b"w:").with(word.as_bytes());
        found(Term {
            hash: single.finish(),
            range: start..end,
        });
        if let Some((pair_start, before)) = previous {
            found(Term {
                hash: before.with(b" ").with(word.as_bytes()).finish(),
                range: pair_start..end,
            });
        }
        previous = Some((start, single));
    }
}

/// Calls `found` on each run of 3, 4 and 5 characters inside a word wrapped in two spaces.
///
/// Here a word is anything between spaces, punctuation included: "me!" gives " me", "me!", "e! ",
/// " me!", "me! " and " me! ". A wrapped word that is not longer than n gives itself once, and longer
/// runs are not tried.
///
/// The two spaces are not in the text, so the range leaves them out: " me" has the range of "me".
pub fn each_char_term(text: &str, mut found: impl FnMut(Term)) {
    // Where each character of the word starts. One list for all the words, to allocate it only once.
    let mut cuts: Vec<usize> = Vec::new();
    for (start, word) in runs(text, |c| !is_space(c)) {
        cuts.clear();
        cuts.extend(word.char_indices().map(|(place, _)| place));
        cuts.push(word.len());
        // One character has two cuts and is three characters long once wrapped.
        let wrapped_len = cuts.len() + 1;
        for n in 3..=5 {
            for first in 0..=wrapped_len.saturating_sub(n) {
                let (range, hash) = char_term(word, &cuts, first, n);
                found(Term {
                    hash,
                    range: start + range.start..start + range.end,
                });
            }
            if wrapped_len <= n {
                break;
            }
        }
    }
}

/// The run of `n` characters that starts at the character `first` of the wrapped word, whose character
/// 0 is a space. Returns its range inside the word without the spaces, and its hash.
fn char_term(word: &str, cuts: &[usize], first: usize, n: usize) -> (Range<usize>, u64) {
    let cut = |index: usize| cuts.get(index).copied().unwrap_or(word.len());
    let range = cut(first.saturating_sub(1))..cut(first + n - 1);
    let mut hash = Fnv1a::default().with(b"c:");
    if first == 0 {
        hash = hash.with(b" ");
    }
    hash = hash.with(word.get(range.clone()).unwrap_or_default().as_bytes());
    // `cuts` ends with the end of the word. A run that goes past it takes the last space.
    if first + n > cuts.len() {
        hash = hash.with(b" ");
    }
    (range, hash.finish())
}

// --- The values --------------------------------------------------------------------------------

/// A term that the model knows, and where it stands in the normalised text.
///
/// [`Normalised::original_range`] leads back to the original text.
#[derive(Debug, Clone, PartialEq)]
pub struct KnownTerm {
    pub column: usize,
    pub idf: f64,
    pub range: Range<usize>,
}

/// The known words and pairs of words, in the order of the text.
#[must_use]
pub fn known_words(text: &Normalised, vocabulary: &Vocabulary) -> Vec<KnownTerm> {
    let mut known = Vec::new();
    each_word_term(text.as_str(), |term| {
        known.extend(look_up(term, vocabulary));
    });
    known
}

/// The known runs of characters, word after word.
#[must_use]
pub fn known_chars(text: &Normalised, vocabulary: &Vocabulary) -> Vec<KnownTerm> {
    let mut known = Vec::new();
    each_char_term(text.as_str(), |term| {
        known.extend(look_up(term, vocabulary));
    });
    known
}

fn look_up(term: Term, vocabulary: &Vocabulary) -> Option<KnownTerm> {
    vocabulary.get(term.hash).map(|entry| KnownTerm {
        column: entry.column,
        idf: entry.idf,
        range: term.range,
    })
}

/// The column and the value of each known term, for one kind of term.
///
/// A value is `(1 + ln(count)) * idf`, divided by the norm of all of them. The terms that the model
/// does not know are not here, so they do not count in the norm either.
#[must_use]
pub fn tfidf(known: &[KnownTerm]) -> Vec<(usize, f32)> {
    // A `BTreeMap` is a dict that stays sorted by key. The order of the columns matters: a sum of
    // floats depends on its order, and training added the squares in this one.
    let mut counts: BTreeMap<usize, (u32, f64)> = BTreeMap::new();
    for term in known {
        counts.entry(term.column).or_insert((0, term.idf)).0 += 1;
    }
    let weights: Vec<(usize, f64)> = counts
        .into_iter()
        .map(|(column, (count, idf))| (column, (1.0 + f64::from(count).ln()) * idf))
        .collect();
    let norm = weights.iter().map(|(_, w)| w * w).sum::<f64>().sqrt();
    weights
        .into_iter()
        .map(|(column, weight)| (column, to_f32(weight / norm)))
        .collect()
}

/// The only rounding, after all the steps in `f64`. The trees were trained on the rounded values.
#[expect(
    clippy::cast_possible_truncation,
    reason = "losing the last digits is the goal"
)]
fn to_f32(value: f64) -> f32 {
    value as f32
}
