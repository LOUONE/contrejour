//! Brands in a display name. `brand_mismatch` is still to write.

use std::collections::BTreeSet;

use crate::lists::BRANDS;
use crate::psl::casefold;

/// The known brands that `name` contains, as whole words. `Pay Pal` and `Bank of America` count too:
/// up to three words in a row are glued together. `Pineapple` is not `apple`.
///
/// A `BTreeSet` is a `set` that keeps its items sorted. `&'static str` means that the texts live as
/// long as the program: they are the ones of the list, not copies.
#[must_use]
pub fn brands_in(name: &str) -> BTreeSet<&'static str> {
    let folded = casefold(name);
    let is_letter = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit();
    let words: Vec<&str> = folded
        .split(|c| !is_letter(c))
        .filter(|word| !word.is_empty())
        .collect();

    let mut found = BTreeSet::new();
    for start in 0..words.len() {
        let mut run = String::new();
        for word in words.iter().skip(start).take(3) {
            run.push_str(word);
            found.extend(BRANDS.iter().find(|brand| **brand == run));
        }
    }
    found
}

/// The display name names a brand that the domain of the sender does not contain.
///
/// `"PayPal Security"` written from `evil.example` is a mismatch. From `secure-paypal.example` it is
/// not: this feature stays silent there, and another one looks at the address.
///
/// `name` and `sender_domain` can be missing. `None` is what Python writes `None`, except that the
/// compiler makes you handle it.
#[must_use]
pub fn brand_mismatch(_name: Option<&str>, _sender_domain: Option<&str>) -> bool {
    false // TODO: write this function.
}
