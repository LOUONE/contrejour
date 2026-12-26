//! What Python calls a letter, a digit or a space.
//!
//! The model learnt on text that Python had cut into words. Rust has the same methods with nearly the
//! same answers, and "nearly" is enough to change a word, then a feature, then a verdict. For example,
//! Rust counts the vowel signs of Hindi as letters, and Python does not.

mod tables;

use std::cmp::Ordering;

use tables::{DECIMAL, NOT_ALPHABETIC, NOT_ALPHANUMERIC};

/// The tables are sorted, so this halves the search at each step, like `bisect` in Python.
fn is_in(table: &[(char, char)], c: char) -> bool {
    table
        .binary_search_by(|&(first, last)| {
            if last < c {
                Ordering::Less
            } else if first > c {
                Ordering::Greater
            } else {
                Ordering::Equal
            }
        })
        .is_ok()
}

/// `\w` in a Python regex: a letter, a number of any kind, or `_`.
#[must_use]
pub fn is_word(c: char) -> bool {
    if c.is_ascii() {
        return c.is_ascii_alphanumeric() || c == '_';
    }
    c.is_alphanumeric() && !is_in(NOT_ALPHANUMERIC, c)
}

/// `str.isalpha` in Python, for one character.
#[must_use]
pub fn is_alpha(c: char) -> bool {
    if c.is_ascii() {
        return c.is_ascii_alphabetic();
    }
    c.is_alphabetic() && !is_in(NOT_ALPHANUMERIC, c) && !is_in(NOT_ALPHABETIC, c)
}

/// `\d` in a Python regex: a decimal digit of any script.
#[must_use]
pub fn is_digit(c: char) -> bool {
    if c.is_ascii() {
        return c.is_ascii_digit();
    }
    is_in(DECIMAL, c)
}

/// `\s` and `str.split()` in Python. Four old control characters count as spaces there.
#[must_use]
pub fn is_space(c: char) -> bool {
    c.is_whitespace() || ('\u{1c}'..='\u{1f}').contains(&c)
}

/// `text.split()` in Python: the pieces between runs of spaces, never an empty one.
pub fn split_spaces(text: &str) -> impl Iterator<Item = &str> {
    text.split(is_space).filter(|piece| !piece.is_empty())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_vowel_sign_is_not_a_letter() {
        // The Hindi vowel sign in "हिन्दी". Rust says it is alphabetic.
        assert!('\u{93f}'.is_alphabetic());
        assert!(!is_word('\u{93f}') && !is_alpha('\u{93f}'));
        assert!(is_word('ह') && is_alpha('ह'));
    }

    #[test]
    fn a_roman_numeral_is_a_word_but_not_a_letter() {
        assert!(is_word('Ⅷ') && !is_alpha('Ⅷ') && !is_digit('Ⅷ'));
    }

    #[test]
    fn digits_of_other_scripts_are_digits() {
        assert!(is_digit('7') && is_digit('٣') && !is_digit('½') && !is_digit('²'));
        assert!(is_word('½') && is_word('²'));
    }

    #[test]
    fn old_separators_are_spaces() {
        assert_eq!(
            split_spaces(" a\u{1c}b\u{a0}\u{2003}c\n").collect::<Vec<_>>(),
            ["a", "b", "c"]
        );
    }
}
