//! How random a text looks. Hosts made by a machine score higher than names chosen by a person.

use std::collections::HashMap;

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
///
/// A sum of floats depends on its order, so two details of this line matter for the last digits. A
/// `Counter` gives the characters in the order of their first appearance, and `sum` carries the
/// rounding error along (see [`python_sum`]).
#[must_use]
pub fn shannon_entropy(text: &str) -> f64 {
    let mut places: HashMap<char, usize> = HashMap::new();
    let mut counts: Vec<u32> = Vec::new();
    let mut length: u32 = 0;
    for c in text.chars() {
        length += 1;
        let place = *places.entry(c).or_insert(counts.len());
        match counts.get_mut(place) {
            Some(count) => *count += 1,
            None => counts.push(1),
        }
    }
    let shares = counts
        .into_iter()
        .map(|count| f64::from(count) / f64::from(length));
    -python_sum(shares.map(|share| share * share.log2()))
}

/// The `sum` of Python, since its version 3.12: Neumaier's version of Kahan's sum. It keeps what each
/// addition loses, and gives it back at the end.
fn python_sum(values: impl Iterator<Item = f64>) -> f64 {
    let (mut total, mut lost) = (0.0_f64, 0.0_f64);
    for value in values {
        let next = total + value;
        lost += if total.abs() >= value.abs() {
            (total - next) + value
        } else {
            (value - next) + total
        };
        total = next;
    }
    total + lost
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_sum_keeps_what_an_addition_loses() {
        // `sum([1e16, 1.0, -1e16])` in Python. A plain running sum gives 0.
        assert_eq!(
            python_sum([1e16, 1.0, -1e16].into_iter()).to_bits(),
            1.0_f64.to_bits()
        );
    }
}
