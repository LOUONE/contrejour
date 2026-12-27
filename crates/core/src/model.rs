//! The whole model: loads the two files of the artifact, then explains one email at a time.
//!
//! The files are checked once, when they are loaded. After that, nothing can fail but a wrong feature
//! name: a walk down a tree ends, and every column exists.

use std::fmt;
use std::ops::Range;

use serde::Deserialize;

use crate::calibration::{Calibration, sigmoid};
use crate::shap::add_contributions;
use crate::tfidf::{KnownTerm, Normalised, known_chars, known_words, normalise, tfidf};
use crate::tree::Tree;
use crate::vocabulary::Vocabulary;

const FORMAT_VERSION: u64 = 1;

/// Why an artifact was refused.
#[derive(Debug)]
pub enum LoadError {
    /// `model.json` is not JSON, or a field is missing or has the wrong type.
    Json(serde_json::Error),
    /// A format that this code does not know.
    FormatVersion(u64),
    Vocabulary(&'static str),
    /// The columns, the names or the calibration do not hold together.
    Model(&'static str),
    Tree {
        number: usize,
        problem: &'static str,
    },
}

/// `Display` is `__str__` in Python. The `Debug` above is `__repr__`.
impl fmt::Display for LoadError {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        match self {
            Self::Json(error) => write!(f, "model.json: {error}"),
            Self::FormatVersion(version) => write!(f, "unknown format version {version}"),
            Self::Vocabulary(problem) => write!(f, "vocab.bin: {problem}"),
            Self::Model(problem) => write!(f, "model.json: {problem}"),
            Self::Tree { number, problem } => write!(f, "tree {number}: {problem}"),
        }
    }
}

impl std::error::Error for LoadError {}

/// Lets `?` turn an error of `serde_json` into ours.
impl From<serde_json::Error> for LoadError {
    fn from(error: serde_json::Error) -> Self {
        Self::Json(error)
    }
}

/// A structured feature that the model was not trained with. In Python, this is a `ValueError`.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct UnknownFeature(pub String);

impl fmt::Display for UnknownFeature {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "unknown structured feature {}", self.0)
    }
}

impl std::error::Error for UnknownFeature {}

/// Read first and alone: another version may have other fields, and the error must say so.
#[derive(Deserialize)]
struct Version {
    format_version: u64,
}

/// The fields of `model.json` that we use. serde skips the others.
#[derive(Deserialize)]
struct ModelFile {
    features: Layout,
    trees: Vec<Tree>,
    base_score: f64,
    calibration: Calibration,
    thresholds: Thresholds,
}

/// Which columns hold what: the structured features, then the words, then the runs of characters.
#[derive(Debug, Deserialize)]
struct Layout {
    structured: Vec<String>,
    /// First column included, last one excluded.
    word_columns: (usize, usize),
    char_columns: (usize, usize),
    max_text_chars: usize,
}

#[derive(Debug, Deserialize)]
struct Thresholds {
    #[serde(rename = "1pct")]
    one_percent: Threshold,
    #[serde(rename = "01pct")]
    tenth_percent: Threshold,
}

#[derive(Debug, Deserialize)]
struct Threshold {
    value: f64,
}

/// Is the score strictly above each threshold?
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct Flagged {
    /// `1pct`: at most 1% of the legitimate validation emails were above it.
    pub one_percent: bool,
    /// `01pct`: at most 0.1% of them.
    pub tenth_percent: bool,
}

/// What the model says about one email, and why.
#[derive(Debug, Clone)]
pub struct Explanation {
    /// The value of each column, zeros included.
    pub features: Vec<f64>,
    /// Log-odds, before calibration.
    pub margin: f64,
    /// Calibrated, between 0 and 1.
    pub score: f64,
    pub flagged: Flagged,
    /// For each column, how much it moved the margin, in log-odds.
    pub contributions: Vec<f64>,
    /// The margin of an email that we know nothing about. With the contributions, it gives the margin.
    pub bias: f64,
}

/// A checked model.
#[derive(Debug)]
pub struct Model {
    layout: Layout,
    vocabulary: Vocabulary,
    trees: Vec<Tree>,
    base_score: f64,
    calibration: Calibration,
    thresholds: Thresholds,
    bias: f64,
}

impl Model {
    /// Reads and checks `model.json` and `vocab.bin`.
    ///
    /// # Errors
    ///
    /// [`LoadError`] says what is wrong with the files.
    pub fn load(model_json: &[u8], vocab: &[u8]) -> Result<Self, LoadError> {
        let Version { format_version } = serde_json::from_slice(model_json)?;
        if format_version != FORMAT_VERSION {
            return Err(LoadError::FormatVersion(format_version));
        }
        let file: ModelFile = serde_json::from_slice(model_json)?;
        let vocabulary = Vocabulary::read(vocab).map_err(LoadError::Vocabulary)?;
        file.features.check(&vocabulary).map_err(LoadError::Model)?;
        file.calibration.check().map_err(LoadError::Model)?;
        for (number, tree) in file.trees.iter().enumerate() {
            tree.check(file.features.count())
                .map_err(|problem| LoadError::Tree { number, problem })?;
        }
        // The bias does not depend on the email, so once is enough.
        let bias = file.base_score + file.trees.iter().map(Tree::expected_value).sum::<f64>();
        Ok(Self {
            layout: file.features,
            vocabulary,
            trees: file.trees,
            base_score: file.base_score,
            calibration: file.calibration,
            thresholds: file.thresholds,
            bias,
        })
    }

    /// The names of the first columns, in order. The other columns are terms, and have no name.
    #[must_use]
    pub fn structured_names(&self) -> &[String] {
        &self.layout.structured
    }

    /// Whether a column holds a word or a pair of words. The columns after them hold runs of characters.
    #[must_use]
    pub fn is_word_column(&self, column: usize) -> bool {
        (self.layout.word_columns.0..self.layout.word_columns.1).contains(&column)
    }

    /// How many characters of the body were read in training.
    #[must_use]
    pub fn max_text_chars(&self) -> usize {
        self.layout.max_text_chars
    }

    /// Every known term of a text: its column, and its place in the normalised text. Words come first,
    /// then the runs of characters.
    #[must_use]
    pub fn known_terms(&self, text: &Normalised) -> Vec<KnownTerm> {
        let mut known = known_words(text, &self.vocabulary);
        known.extend(known_chars(text, &self.vocabulary));
        known
    }

    /// Scores an email and explains the score. `structured` gives the features by name, and the ones
    /// left out are 0.
    ///
    /// # Errors
    ///
    /// [`UnknownFeature`] when a name is not one of [`Model::structured_names`].
    pub fn explain(
        &self,
        structured: &[(&str, f64)],
        scrubbed_text: &str,
    ) -> Result<Explanation, UnknownFeature> {
        let features = self.features(structured, scrubbed_text)?;
        let mut contributions = vec![0.0; features.len()];
        for tree in &self.trees {
            add_contributions(tree, &features, &mut contributions);
        }
        // The bias plus the contributions is the same number, up to its last digits. Many emails sit
        // exactly on a threshold, so these digits count: we add in the order of Python.
        let trees = self.trees.iter().map(|tree| tree.value(&features));
        let margin = self.base_score + trees.sum::<f64>();
        let score = self.calibration.apply(sigmoid(margin));
        Ok(Explanation {
            features,
            margin,
            score,
            flagged: Flagged {
                one_percent: score > self.thresholds.one_percent.value,
                tenth_percent: score > self.thresholds.tenth_percent.value,
            },
            contributions,
            bias: self.bias,
        })
    }

    /// The vector that the trees read: the structured features, then the terms.
    fn features(
        &self,
        structured: &[(&str, f64)],
        scrubbed_text: &str,
    ) -> Result<Vec<f64>, UnknownFeature> {
        let mut features = vec![0.0; self.layout.count()];
        for (name, value) in structured {
            let column = self.layout.structured.iter().position(|n| n == name);
            let place = column.and_then(|column| features.get_mut(column));
            *place.ok_or_else(|| UnknownFeature((*name).to_owned()))? = *value;
        }
        let text = normalise(scrubbed_text);
        // Two separate norms: words and characters never share a column.
        let words = tfidf(&known_words(&text, &self.vocabulary));
        let chars = tfidf(&known_chars(&text, &self.vocabulary));
        for (column, value) in words.into_iter().chain(chars) {
            if let Some(place) = features.get_mut(column) {
                *place = f64::from(value);
            }
        }
        Ok(features)
    }
}

impl Layout {
    fn count(&self) -> usize {
        self.char_columns.1
    }

    /// The three blocks must follow each other, and each text column must have exactly one term.
    ///
    /// So the number of columns is never larger than the files themselves. Without this, a false
    /// number in the JSON could ask for more memory than the machine has.
    fn check(&self, vocabulary: &Vocabulary) -> Result<(), &'static str> {
        let words: Range<usize> = self.word_columns.0..self.word_columns.1;
        let chars: Range<usize> = self.char_columns.0..self.char_columns.1;
        if words.start != self.structured.len()
            || words.end < words.start
            || chars.start != words.end
            || chars.end < chars.start
        {
            return Err("the blocks of columns do not follow each other");
        }
        let mut names: Vec<&String> = self.structured.iter().collect();
        names.sort_unstable();
        if !names.is_sorted_by(|a, b| a < b) {
            return Err("a structured feature is there twice");
        }
        let mut columns: Vec<usize> = vocabulary.columns().collect();
        columns.sort_unstable();
        if !columns.into_iter().eq(words.start..chars.end) {
            return Err("the terms of the vocabulary do not fill the text columns");
        }
        Ok(())
    }
}
