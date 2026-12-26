//! Encoded words in a header: `=?utf-8?q?caf=C3=A9?=`. A port of `decode_header` in `email/header.py`.

use super::charset::{Charsets, raw_unicode_escape};
use super::params::hex_byte;
use super::transfer::base64;
use super::{Unreadable, strip};
use crate::chars::is_space;

/// The text of a header, from the bytes of the file.
///
/// With one byte above 127, Python does not look for encoded words any more.
pub(super) fn decode_raw(value: &[u8], charsets: Charsets) -> Result<String, Unreadable> {
    match std::str::from_utf8(value) {
        Ok(text) if text.is_ascii() => decode(text, charsets),
        _ => Ok(strip(&charsets.to_text(value, None)?).to_owned()),
    }
}

/// The same for a text that was already decoded, such as the name of a file.
pub(super) fn decode(value: &str, charsets: Charsets) -> Result<String, Unreadable> {
    if next_word(value, &mut Marks::default()).is_none() {
        return Ok(strip(value).to_owned());
    }
    let words = without_gaps(cut(value));
    let mut chunks: Vec<(Vec<u8>, Option<String>)> = Vec::new();
    for word in words {
        let Some(bytes) = word.bytes() else {
            // Broken base64: Python gives up on the whole header, and shows it as it is, with the
            // spaces around it.
            return Ok(value.to_owned());
        };
        let charset = word.code.map(|code| code.charset);
        match chunks.last_mut() {
            // A letter can be cut between two words, so they are glued before they are decoded.
            Some((all, last)) if *last == charset => {
                if charset.is_none() {
                    all.push(b' '); // Two lines of plain text.
                }
                all.extend(bytes);
            }
            _ => chunks.push((bytes, charset)),
        }
    }
    let texts = chunks
        .iter()
        .map(|(bytes, charset)| charsets.to_text(bytes, charset.as_deref()));
    let text = texts.collect::<Result<String, _>>()?;
    Ok(strip(&text).to_owned())
}

struct Word<'a> {
    text: &'a str,
    /// `None` for plain text.
    code: Option<Code>,
}

struct Code {
    charset: String,
    is_base64: bool,
}

impl Word<'_> {
    fn bytes(&self) -> Option<Vec<u8>> {
        let bytes = raw_unicode_escape(self.text);
        match &self.code {
            None => Some(bytes),
            Some(code) if code.is_base64 => {
                let missing = (4 - self.text.chars().count() % 4) % 4;
                let padding = b"===".get(..missing).unwrap_or_default();
                base64(&[&bytes, padding].concat())
            }
            Some(_) => Some(q_decode(&bytes)),
        }
    }
}

/// `_` is a space and `=C3` a byte.
fn q_decode(text: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(text.len());
    let mut rest = text;
    while let [byte, after @ ..] = rest {
        rest = after;
        match (byte, after) {
            (b'=', [high, low, after @ ..]) if let Some(byte) = hex_byte([*high, *low]) => {
                out.push(byte);
                rest = after;
            }
            (b'_', _) => out.push(b' '),
            _ => out.push(*byte),
        }
    }
    out
}

/// Cuts each line into plain text and encoded words. The spaces at the start of a line go away.
fn cut(value: &str) -> Vec<Word<'_>> {
    let mut words = Vec::new();
    for line in value.split(is_line_end) {
        let mut marks = Marks::default();
        let mut rest = line.trim_start_matches(is_space);
        while let Some(found) = next_word(rest, &mut marks) {
            words.push(Word {
                text: found.before,
                code: None,
            });
            words.push(Word {
                text: found.text,
                code: Some(found.code),
            });
            rest = found.after;
        }
        words.push(Word {
            text: rest,
            code: None,
        });
    }
    words.retain(|word| word.code.is_some() || !word.text.is_empty());
    words
}

/// Where `str.splitlines` cuts. A pair `\r\n` gives one empty line more here, which changes nothing.
fn is_line_end(c: char) -> bool {
    matches!(c, '\n'..='\r' | '\u{1c}'..='\u{1e}' | '\u{85}' | '\u{2028}' | '\u{2029}')
}

/// Removes the spaces between two encoded words.
fn without_gaps(words: Vec<Word<'_>>) -> Vec<Word<'_>> {
    let is_gap = |before: &Word, word: &Word, after: &Word| {
        let is_blank = !word.text.is_empty() && word.text.chars().all(is_space);
        before.code.is_some() && is_blank && after.code.is_some()
    };
    let middle = words.windows(3).map(|it| match it {
        [before, word, after] => is_gap(before, word, after),
        _ => false,
    });
    // The first word and the last one have a neighbour on one side only.
    let gaps: Vec<bool> = std::iter::once(false).chain(middle).collect();
    let mut gaps = gaps.into_iter();
    let mut words = words;
    words.retain(|_| !gaps.next().unwrap_or(false));
    words
}

struct Found<'a> {
    before: &'a str,
    code: Code,
    text: &'a str,
    after: &'a str,
}

/// The next `=?charset?q?text?=` in a text. `text` holds no line break.
fn next_word<'a>(text: &'a str, marks: &mut Marks) -> Option<Found<'a>> {
    let mut from = 0;
    loop {
        let start = from + text.get(from..)?.find("=?")?;
        from = start + 2;
        let (before, _) = text.split_at_checked(start)?;
        let Some((charset, rest)) = text.get(from..)?.split_once('?') else {
            return None; // No other `?` in the text, so no other word.
        };
        let is_base64 = match rest.as_bytes() {
            [b'b' | b'B', b'?', ..] => true,
            [b'q' | b'Q', b'?', ..] => false,
            _ => continue,
        };
        let body = rest.get(2..)?;
        let Some(length) = marks.end_of_word(body) else {
            continue;
        };
        return Some(Found {
            before,
            code: Code {
                charset: charset.to_lowercase(),
                is_base64,
            },
            text: body.get(..length)?,
            after: body.get(length + 2..)?,
        });
    }
}

/// Remembers where the next `?=` and the next line break are.
///
/// A hostile header has 100,000 starts of a word and no end. Without this memory, each start would
/// read the header up to its end.
#[derive(Default)]
struct Marks {
    end: Mark,
    line_break: Mark,
}

#[derive(Default, Clone, Copy)]
enum Mark {
    /// Not looked for yet.
    #[default]
    Unknown,
    /// There is none up to the end of the text.
    Nowhere,
    /// Counted from the end of the text, which does not move when we go forward.
    FromEnd(usize),
}

impl Marks {
    /// The length of the encoded text, when a `?=` comes before the next line break.
    fn end_of_word(&mut self, body: &str) -> Option<usize> {
        let end = self.end.next(body, "?=")?;
        let line_break = self.line_break.next(body, "\n");
        line_break.is_none_or(|it| end < it).then_some(end)
    }
}

impl Mark {
    /// Where `wanted` is in `body`. Searches only when the place that we know is behind us.
    fn next(&mut self, body: &str, wanted: &str) -> Option<usize> {
        let is_ahead = match self {
            Self::Unknown => false,
            Self::Nowhere => true,
            Self::FromEnd(distance) => *distance <= body.len(),
        };
        if !is_ahead {
            let found = body.find(wanted);
            *self = found.map_or(Self::Nowhere, |at| Self::FromEnd(body.len() - at));
        }
        match self {
            Self::FromEnd(distance) => Some(body.len() - *distance),
            Self::Unknown | Self::Nowhere => None,
        }
    }
}
