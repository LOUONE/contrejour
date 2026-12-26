//! Still to write.

/// How surprising the characters of `text` are, in bits per character.
///
/// `"aaaa"` gives 0: you always know what comes next. `"abcd"` gives 2: four letters with the same
/// chance need two yes or no questions. The host `x7f9q2kz.example` gives more than `paypal.com`.
///
/// In Python:
///
/// ```python
/// n = len(text)
/// return -sum(c / n * math.log2(c / n) for c in Counter(text).values())
/// ```
#[must_use]
pub fn shannon_entropy(_text: &str) -> f64 {
    0.0 // TODO: write this function.
}
