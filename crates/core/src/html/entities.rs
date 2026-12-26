//! Character references: `&amp;`, `&#38;`, `&#x26;`. A port of `html.unescape`.

use std::borrow::Cow;

use super::text_before;

/// The 2,125 names of HTML 5, one per line and sorted, written by `scripts/make_text_vectors.py`.
/// The name ends with `,` when it also works without its semicolon, else with `;`. The code points
/// follow, in hexadecimal. The file weighs 9.5 kB once compressed.
const NAMES: &str = include_str!("entities.txt");

/// The longest name that works without a semicolon: `frac12`, `yacute`...
const LONGEST_WITHOUT_SEMICOLON: usize = 6;

/// `html.unescape`, for the text between the tags.
pub fn unescape(text: &str) -> Cow<'_, str> {
    replace(text, named)
}

/// The rule for attributes is stricter: the name must be complete, and `=` cannot follow it.
/// So `?a=1&copy=2` keeps its parameter.
pub fn unescape_attribute(text: &str) -> Cow<'_, str> {
    replace(text, named_in_attribute)
}

/// Reads the name after a `&`, writes its characters, and returns the text that is left.
/// `None` when it is not a reference.
type ReadName = for<'a> fn(&'a str, &mut String) -> Option<&'a str>;

/// `Cow` is "borrowed or owned": without any `&`, we return the same text and copy nothing.
fn replace(text: &str, read_name: ReadName) -> Cow<'_, str> {
    let Some((before, mut rest)) = text.split_once('&') else {
        return Cow::Borrowed(text);
    };
    let mut out = String::with_capacity(text.len());
    out.push_str(before);
    loop {
        if let Some(after) = numeric(rest, &mut out).or_else(|| read_name(rest, &mut out)) {
            rest = after;
        } else {
            out.push('&');
        }
        let Some((before, after)) = rest.split_once('&') else {
            out.push_str(rest);
            return Cow::Owned(out);
        };
        out.push_str(before);
        rest = after;
    }
}

/// `#38;` or `#x26;`, with or without the semicolon.
fn numeric<'a>(rest: &'a str, out: &mut String) -> Option<&'a str> {
    let rest = rest.strip_prefix('#')?;
    let (digits, radix) = match rest.strip_prefix(['x', 'X']) {
        Some(hex) => (hex, 16),
        None => (rest, 10),
    };
    let after = digits.trim_start_matches(|c: char| c.is_digit(radix));
    if after.len() == digits.len() {
        return None;
    }
    // Python integers have no limit. Here a number that is too big stays at the maximum, which is
    // not a character either.
    let code = digits
        .chars()
        .map_while(|c| c.to_digit(radix))
        .fold(0_u32, |code, digit| {
            code.saturating_mul(radix).saturating_add(digit)
        });
    out.extend(character(code));
    Some(after.strip_prefix(';').unwrap_or(after))
}

/// The character of a number, with the repairs of HTML 5. `None` writes nothing.
fn character(code: u32) -> Option<char> {
    match code {
        0 => Some('\u{fffd}'),
        0x80..=0x9f => Some(windows_1252(code)),
        0x01..=0x08 | 0x0b | 0x0e..=0x1f | 0x7f | 0xfdd0..=0xfdef => None,
        // The last two codes of each block of 65,536 are not characters.
        _ if code <= 0x0010_ffff && code & 0xfffe == 0xfffe => None,
        // Rust refuses surrogates and codes above U+10FFFF: a `char` is always a valid character.
        _ => Some(char::from_u32(code).unwrap_or('\u{fffd}')),
    }
}

/// Old pages wrote `&#146;` for an apostrophe: these codes mean the Windows character.
fn windows_1252(code: u32) -> char {
    match code {
        0x80 => '\u{20ac}',
        0x82 => '\u{201a}',
        0x83 => '\u{192}',
        0x84 => '\u{201e}',
        0x85 => '\u{2026}',
        0x86 => '\u{2020}',
        0x87 => '\u{2021}',
        0x88 => '\u{2c6}',
        0x89 => '\u{2030}',
        0x8a => '\u{160}',
        0x8b => '\u{2039}',
        0x8c => '\u{152}',
        0x8e => '\u{17d}',
        0x91 => '\u{2018}',
        0x92 => '\u{2019}',
        0x93 => '\u{201c}',
        0x94 => '\u{201d}',
        0x95 => '\u{2022}',
        0x96 => '\u{2013}',
        0x97 => '\u{2014}',
        0x98 => '\u{2dc}',
        0x99 => '\u{2122}',
        0x9a => '\u{161}',
        0x9b => '\u{203a}',
        0x9c => '\u{153}',
        0x9e => '\u{17e}',
        0x9f => '\u{178}',
        _ => char::from_u32(code).unwrap_or('\u{fffd}'),
    }
}

/// A name in the text. Without a semicolon, the longest known beginning counts: `&notit` is `¬it`.
fn named<'a>(rest: &'a str, out: &mut String) -> Option<&'a str> {
    let end = rest
        .find(['\t', '\n', '\x0c', ' ', '<', '&', '#', ';'])
        .unwrap_or(rest.len());
    // `get` is slicing that returns `None` where `text[a:b]` would panic in Rust.
    if let Some(after) = rest.get(end..).and_then(|after| after.strip_prefix(';'))
        && let Some(entity) = rest.get(..end).and_then(find)
    {
        entity.write(out);
        return Some(after);
    }
    (2..=end.min(LONGEST_WITHOUT_SEMICOLON))
        .rev()
        .find_map(|length| {
            let entity = find(rest.get(..length)?)?;
            if !entity.works_without_semicolon {
                return None;
            }
            entity.write(out);
            rest.get(length..)
        })
}

fn named_in_attribute<'a>(rest: &'a str, out: &mut String) -> Option<&'a str> {
    let after = rest.trim_start_matches(|c: char| c.is_ascii_alphanumeric());
    let entity = find(text_before(rest, after))?;
    let after = match after.strip_prefix(';') {
        Some(after) => after,
        None if entity.works_without_semicolon && !after.starts_with('=') => after,
        None => return None,
    };
    entity.write(out);
    Some(after)
}

struct Entity {
    works_without_semicolon: bool,
    codes: &'static str,
}

impl Entity {
    fn write(&self, out: &mut String) {
        let code = |hex| u32::from_str_radix(hex, 16).ok();
        out.extend(
            self.codes
                .split(' ')
                .filter_map(code)
                .filter_map(char::from_u32),
        );
    }
}

/// Binary search in the text itself: jump to the middle, then go back to the start of the line.
/// A real table of pairs would add a pointer and a length for each string.
fn find(name: &str) -> Option<Entity> {
    let mut lines = NAMES;
    while !lines.is_empty() {
        let (before, _) = lines.split_at_checked(lines.len() / 2)?;
        let start = before.rfind('\n').map_or(0, |at| at + 1);
        let (before, from_line) = lines.split_at_checked(start)?;
        let (line, after) = from_line.split_once('\n')?;
        let end = line.find([',', ';'])?;
        let (found, codes) = line.split_at_checked(end)?;
        match name.cmp(found) {
            std::cmp::Ordering::Less => lines = before,
            std::cmp::Ordering::Greater => lines = after,
            std::cmp::Ordering::Equal => {
                return Some(Entity {
                    works_without_semicolon: codes.starts_with(','),
                    codes: codes.get(1..)?,
                });
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn every_name_is_found() {
        assert_eq!(NAMES.lines().count(), 2_125);
        for line in NAMES.lines() {
            let (name, _) = line.split_once([',', ';']).unwrap();
            assert!(find(name).is_some(), "{name}");
        }
        assert!(find("").is_none() && find("zzz").is_none() && find("A").is_none());
    }

    #[test]
    fn an_attribute_keeps_its_parameters() {
        assert_eq!(unescape("a&copy=1&notit"), "a\u{a9}=1\u{ac}it");
        assert_eq!(unescape_attribute("a&copy=1&notit"), "a&copy=1&notit");
        assert_eq!(unescape_attribute("a&amp;b&#61;c"), "a&b=c");
    }
}
