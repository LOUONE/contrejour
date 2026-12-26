//! Registrable domains, from the Public Suffix List that mailguard uses.
//!
//! The list says where anybody can register a name: `co.uk`, `github.io`, `*.ck`. The registrable
//! domain is one label more, so `login.paypal.co.uk` and `www.paypal.co.uk` are both `paypal.co.uk`.
//!
//! A name with accents is compared in its ASCII form (`bücher.de` is `xn--bcher-kva.de`), which is
//! the second half of this file. Python has IDNA 2003 in its standard library, we have to write it.
//! Three differences remain, on names that hardly exist:
//!
//! - Python freezes this step at Unicode 3.2, from 2002, and leaves younger characters alone. We use
//!   the rules of today, so a boxed letter like U+1F130 becomes a plain `a` here and not there.
//! - Five rare Chinese characters (U+2F868, 2F874, 2F91F, 2F95F, 2F9BF) got a corrected form since.
//! - A label that mixes Hebrew or Arabic with left to right characters is refused by Python. We refuse
//!   it when these are letters, and not when they are signs or digits of a few scripts.

use std::cmp::Ordering;

use unicode_normalization::UnicodeNormalization;

/// Written by `scripts/pack_psl.py`, which explains the format. `include_str!` copies the file into
/// the program when it is compiled. Licence: `crates/core/data/README.md`.
static SUFFIXES: &str = include_str!("../data/public_suffixes.txt");

/// No suffix of the list has more labels. The script checks it. Without this limit, a host made of a
/// million dots would cost a million searches.
const MAX_LABELS: usize = 8;

/// `a.b.example.co.uk` gives `example.co.uk`. `None` for a bare suffix, or when a label is empty.
#[must_use]
pub fn registrable_domain(host: &str) -> Option<String> {
    let ascii = to_ascii(&casefold(host));
    let name = ascii.trim_end_matches('.');
    if name.split('.').any(str::is_empty) {
        return None;
    }
    let suffix = suffix_length(name);
    // `rmatch_indices` gives the dots from the right. `suffix - 1` of them are inside the suffix, the
    // next one stands in front of it, and the one after that starts the registrable domain.
    match name.rmatch_indices('.').nth(suffix) {
        Some((dot, _)) => name.get(dot + 1..).map(String::from),
        None if name.split('.').count() > suffix => Some(name.to_string()),
        None => None,
    }
}

/// Whether the last label of `host` is a top level domain of the list: `com` is, `pdf` is not.
#[must_use]
pub fn has_known_top_level(host: &str) -> bool {
    let ascii = to_ascii(&casefold(host));
    let last = ascii.rsplit('.').next().unwrap_or("");
    children_of("").is_some_and(|all| find(all, ' ', last, |label| label).is_some())
}

/// How many labels at the end of `name` form the public suffix. An unknown top level domain is one.
fn suffix_length(name: &str) -> usize {
    let labels = name.split('.').count();
    let skipped = labels.saturating_sub(MAX_LABELS);
    let mut rest = name.splitn(skipped + 1, '.').last().unwrap_or(name);
    let mut length = labels - skipped;
    loop {
        // Longest candidate first: `label` in front of `parent`.
        let (label, parent) = rest.split_once('.').unwrap_or((rest, ""));
        if let Some(children) = children_of(parent) {
            if find(children, ' ', &format!("!{label}"), |child| child).is_some() {
                return length - 1;
            }
            let known = |name| find(children, ' ', name, |child| child).is_some();
            if known(label) || (known("*") && !parent.is_empty()) {
                return length;
            }
        }
        if parent.is_empty() {
            return 1;
        }
        rest = parent;
        length -= 1;
    }
}

/// The labels that the list allows in front of `parent`.
fn children_of(parent: &str) -> Option<&'static str> {
    let key = |line: &'static str| line.split_once(' ').map_or(line, |(parent, _)| parent);
    let line = find(SUFFIXES, '\n', parent, key)?;
    line.split_once(' ').map(|(_, children)| children)
}

/// `bisect` on a text: the items are sorted and `separator` stands between them.
///
/// It jumps to the middle, looks around for the two ends of the item there, and keeps one half.
fn find(
    sorted: &'static str,
    separator: char,
    wanted: &str,
    key: impl Fn(&'static str) -> &'static str,
) -> Option<&'static str> {
    let mut left = sorted;
    while !left.is_empty() {
        let (before, after) = left.split_at_checked(left.len() / 2)?;
        let start = before.rfind(separator).map_or(0, |at| at + 1);
        let end = before.len() + after.find(separator).unwrap_or(after.len());
        let item = left.get(start..end)?;
        left = match key(item).cmp(wanted) {
            Ordering::Equal => return Some(item),
            Ordering::Less => left.get(end + 1..).unwrap_or(""),
            Ordering::Greater => left.get(..start.saturating_sub(1))?,
        };
    }
    None
}

/// `str.casefold` in Python: a lower case made for comparing, where `ß` is `ss`.
///
/// Rust has no such method. Lower, upper, then lower again gives the same characters, with two
/// exceptions: the Turkish `ı`, and Cherokee, whose reference form is the upper case.
pub(crate) fn casefold(text: &str) -> String {
    if text.is_ascii() {
        return text.to_ascii_lowercase();
    }
    let mut folded = String::with_capacity(text.len());
    for c in text.chars() {
        match c {
            'ı' | '\u{13a0}'..='\u{13f5}' => folded.push(c),
            '\u{13f8}'..='\u{13fd}' | '\u{ab70}'..='\u{abbf}' => folded.extend(c.to_uppercase()),
            _ => folded.extend(
                c.to_lowercase()
                    .flat_map(char::to_uppercase)
                    .flat_map(char::to_lowercase),
            ),
        }
    }
    folded
}

/// Each label in its ASCII form. Like mailguard, a label that IDNA refuses stays as it is.
pub(crate) fn to_ascii(name: &str) -> String {
    if name.is_ascii() {
        return name.to_string();
    }
    let labels: Vec<String> = name
        .split('.')
        .map(|label| encode_label(label).unwrap_or_else(|| label.to_string()))
        .collect();
    labels.join(".")
}

/// `label.encode("idna")` in Python. It also cuts at three other dots, so `a。b` gives two labels.
fn encode_label(label: &str) -> Option<String> {
    if label.is_ascii() {
        return Some(label.to_string());
    }
    let other_dots = ['\u{3002}', '\u{ff0e}', '\u{ff61}'];
    let mut pieces: Vec<&str> = label.split(other_dots).collect();
    let ends_with_dot = pieces.last().is_some_and(|last| last.is_empty());
    if ends_with_dot {
        pieces.pop();
    }
    // `collect` into an `Option` stops at the first `None`, like an exception in a loop.
    let encoded: Option<Vec<String>> = pieces.into_iter().map(encode_piece).collect();
    let mut joined = encoded?.join(".");
    if ends_with_dot {
        joined.push('.');
    }
    Some(joined)
}

/// `ToASCII` of RFC 3490. DNS allows 63 characters in a label.
fn encode_piece(piece: &str) -> Option<String> {
    let clean = if piece.is_ascii() {
        piece.to_string()
    } else {
        nameprep(piece)?
    };
    let encoded = if clean.is_ascii() {
        clean
    } else if clean.starts_with("xn--") {
        return None;
    } else {
        format!("xn--{}", punycode(&clean)?)
    };
    (1..64).contains(&encoded.len()).then_some(encoded)
}

/// `nameprep` of RFC 3491: one spelling for the characters that look the same, and no strange ones.
fn nameprep(label: &str) -> Option<String> {
    let visible = || label.chars().filter(|&c| !is_ignored(c));
    // Unicode joins four characters into one at most, so a longer label can never fit in 63.
    if visible().nth(4 * 63).is_some() {
        return None;
    }
    let mapped: String = visible()
        .map(|c| casefold(&c.nfkc().collect::<String>()))
        .collect();
    let clean: String = mapped.nfkc().collect();
    let allowed = !clean.chars().any(is_prohibited) && has_one_direction(&clean);
    allowed.then_some(clean)
}

/// Table B.1 of RFC 3454: characters that nobody sees, like the soft hyphen.
fn is_ignored(c: char) -> bool {
    matches!(c, '\u{ad}' | '\u{34f}' | '\u{1806}' | '\u{180b}'..='\u{180d}'
        | '\u{200b}'..='\u{200d}' | '\u{2060}' | '\u{fe00}'..='\u{fe0f}' | '\u{feff}')
}

/// Tables C.1.2 to C.9: odd spaces, controls, private characters.
fn is_prohibited(c: char) -> bool {
    matches!(c, '\u{80}'..='\u{a0}' | '\u{340}' | '\u{341}' | '\u{6dd}' | '\u{70f}' | '\u{1680}'
        | '\u{180e}' | '\u{2000}'..='\u{200f}' | '\u{2028}'..='\u{202f}' | '\u{205f}'..='\u{2063}'
        | '\u{206a}'..='\u{206f}' | '\u{2ff0}'..='\u{2ffb}' | '\u{3000}' | '\u{e000}'..='\u{f8ff}'
        | '\u{fdd0}'..='\u{fdef}' | '\u{feff}' | '\u{fff9}'..='\u{ffff}'
        | '\u{1d173}'..='\u{1d17a}' | '\u{e0001}' | '\u{e0020}'..='\u{e007f}'
        | '\u{efffe}'..='\u{10ffff}')
        // The last two places of each block of 65,536 are never characters.
        || u32::from(c) & 0xfffe == 0xfffe
}

/// A label with Hebrew or Arabic starts and ends with it, and has no letter of another direction.
fn has_one_direction(label: &str) -> bool {
    if !label.chars().any(is_right_to_left) {
        return true;
    }
    label.starts_with(is_right_to_left)
        && label.ends_with(is_right_to_left)
        && !label
            .chars()
            .any(|c| crate::chars::is_alpha(c) && !is_right_to_left(c))
}

/// Table D.1. The presentation forms after U+FB1D are left out: `nfkc` has replaced most of them.
fn is_right_to_left(c: char) -> bool {
    matches!(c, '\u{5be}' | '\u{5c0}' | '\u{5c3}' | '\u{5d0}'..='\u{5ea}' | '\u{5f0}'..='\u{5f4}'
        | '\u{61b}' | '\u{61f}' | '\u{621}'..='\u{63a}' | '\u{640}'..='\u{64a}'
        | '\u{66d}'..='\u{66f}' | '\u{671}'..='\u{6d5}' | '\u{6dd}' | '\u{6e5}' | '\u{6e6}'
        | '\u{6fa}'..='\u{6fe}' | '\u{700}'..='\u{70d}' | '\u{710}' | '\u{712}'..='\u{72c}'
        | '\u{780}'..='\u{7a5}' | '\u{7b1}' | '\u{200f}')
}

/// The algorithm of RFC 3492, with its names. The plain letters come first, then numbers that say
/// which character to insert and where: `bücher` gives `bcher-kva`.
fn punycode(label: &str) -> Option<String> {
    let count = label.chars().count();
    if count >= 64 {
        return None; // The result would be too long. This also keeps the loops below short.
    }
    let count = u32::try_from(count).ok()?;
    let mut out: String = label.chars().filter(char::is_ascii).collect();
    let basic = u32::try_from(out.len()).ok()?;
    if basic > 0 {
        out.push('-');
    }
    let (mut n, mut delta, mut bias, mut handled) = (0x80, 0u32, 72, basic);
    while handled < count {
        let next = label.chars().map(u32::from).filter(|&c| c >= n).min()?;
        delta = delta.checked_add((next - n).checked_mul(handled + 1)?)?;
        n = next;
        for c in label.chars().map(u32::from) {
            if c < n {
                delta = delta.checked_add(1)?;
            }
            if c == n {
                push_number(&mut out, delta, bias);
                bias = adapt(delta, handled + 1, handled == basic);
                delta = 0;
                handled += 1;
            }
        }
        delta = delta.checked_add(1)?;
        n += 1;
    }
    Some(out)
}

/// Writes `number` with digits `a` to `z` then `0` to `9`, the smallest first.
fn push_number(out: &mut String, mut number: u32, bias: u32) {
    let mut k = 36_u32;
    loop {
        let threshold = k.saturating_sub(bias).clamp(1, 26);
        if number < threshold {
            break;
        }
        let base = 36 - threshold;
        out.push(digit(threshold + (number - threshold) % base));
        number = (number - threshold) / base;
        k += 36;
    }
    out.push(digit(number));
}

fn digit(value: u32) -> char {
    // `from_digit` counts 0 to 9 then a to z. Punycode has the letters first.
    let rotated = if value < 26 { value + 10 } else { value - 26 };
    char::from_digit(rotated, 36).unwrap_or('a')
}

fn adapt(delta: u32, handled: u32, first: bool) -> u32 {
    let mut delta = if first { delta / 700 } else { delta / 2 };
    delta += delta / handled;
    let mut k = 0;
    while delta > 455 {
        delta /= 35;
        k += 36;
    }
    k + 36 * delta / (delta + 38)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn one_label_more_than_the_suffix() {
        let domain = |host| registrable_domain(host);
        assert_eq!(
            domain("a.b.example.co.uk").as_deref(),
            Some("example.co.uk")
        );
        assert_eq!(domain("Example.ORG.").as_deref(), Some("example.org"));
        assert_eq!(domain("me.github.io").as_deref(), Some("me.github.io"));
        assert_eq!(domain("co.uk"), None);
        assert_eq!(domain("a..com"), None);
        assert_eq!(domain(""), None);
    }

    #[test]
    fn wildcards_and_exceptions() {
        assert_eq!(registrable_domain("shop.ck"), None);
        assert_eq!(
            registrable_domain("a.shop.ck").as_deref(),
            Some("a.shop.ck")
        );
        assert_eq!(registrable_domain("a.www.ck").as_deref(), Some("www.ck"));
    }

    #[test]
    fn accents_become_ascii() {
        assert_eq!(to_ascii("bücher.de"), "xn--bcher-kva.de");
        assert_eq!(to_ascii("пример.рф"), "xn--e1afmkfd.xn--p1ai");
        // A soft hyphen is invisible. IDNA removes it.
        assert_eq!(to_ascii("pay\u{ad}pal.com"), "paypal.com");
    }

    #[test]
    fn folding_is_more_than_lower_case() {
        assert_eq!(casefold("STRASSE"), casefold("straße"));
        assert_eq!(casefold("ΣΑΣ"), "σασ");
    }

    #[test]
    fn every_line_and_every_label_can_be_found() {
        for line in SUFFIXES.lines() {
            let (parent, children) = line.split_once(' ').unwrap();
            assert_eq!(children_of(parent), Some(children), "{parent}");
            for child in children.split(' ') {
                assert_eq!(find(children, ' ', child, |it| it), Some(child));
            }
        }
    }
}
