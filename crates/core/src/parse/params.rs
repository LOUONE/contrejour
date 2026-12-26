//! Parameters of a header: `text/plain; charset=utf-8; name="a.pdf"`.
//!
//! A port of `_parseparam` in `email/message.py` and of the RFC 2231 functions of `email/utils.py`.
//! In RFC 2231, a long name comes in pieces, `name*0=`, `name*1=`, and a name with accents looks like
//! `name*=utf-8''caf%C3%A9.pdf`.

use super::charset::{Charsets, raw_unicode_escape};
use super::{Unreadable, strip};

/// The value of a parameter.
#[derive(Debug, Clone, PartialEq, Eq)]
pub(super) enum Value {
    /// Between quotes, or not.
    Plain(String),
    /// `utf-8'en'text`. Each character of `text` stands for one byte.
    Encoded {
        charset: Option<String>,
        text: String,
    },
}

impl Value {
    /// The text of a name or of a boundary. A byte that the charset does not know becomes `U+FFFD`.
    pub fn collapse(self, charsets: Charsets) -> Result<String, Unreadable> {
        match self {
            // The quotes were already removed once. Python does it again, so we do too.
            Self::Plain(text) => Ok(unquote(&text)),
            Self::Encoded { charset, text } => {
                let bytes = raw_unicode_escape(&text);
                let charset = charset.as_deref().unwrap_or("us-ascii");
                let decoded = charsets.decode_lossy(&bytes, charset)?;
                Ok(decoded.unwrap_or_else(|| unquote(&text)))
            }
        }
    }
}

/// `str(value)` in Python: a byte above 127 shows as `U+FFFD` when a header is read for its structure.
pub(super) fn readable(value: &[u8]) -> String {
    let to_char = |byte: &u8| {
        if byte.is_ascii() {
            char::from(*byte)
        } else {
            char::REPLACEMENT_CHARACTER
        }
    };
    value.iter().map(to_char).collect()
}

/// What comes before the first `;`, in lower case.
pub(super) fn first_word(value: &[u8]) -> String {
    let end = value.iter().position(|byte| *byte == b';');
    let word = readable(value.get(..end.unwrap_or(value.len())).unwrap_or(value));
    strip(&word).to_lowercase()
}

/// `charset=` of a `Content-Type`, in lower case. `None` when it is missing or not ASCII.
pub(super) fn charset(header: &[u8], charsets: Charsets) -> Result<Option<String>, Unreadable> {
    let name = match get(header, "charset") {
        None => return Ok(None),
        Some(Value::Plain(name)) => name,
        Some(Value::Encoded { charset, text }) => {
            let charset = charset.filter(|it| !it.is_empty());
            let charset = charset.as_deref().unwrap_or("us-ascii");
            let bytes = raw_unicode_escape(&text);
            charsets.decode(&bytes, charset)?.unwrap_or(text)
        }
    };
    Ok(name.is_ascii().then(|| name.to_lowercase()))
}

/// The first parameter with this name, which is given in lower case.
pub(super) fn get(header: &[u8], name: &str) -> Option<Value> {
    let header = readable(header);
    let mut pieces = Vec::new();
    for (number, (key, value)) in Params(Some(&header)).enumerate() {
        // The first one is the type itself, but Python also looks there. It never comes in pieces.
        let piece = if number == 0 { None } else { split_key(&key) };
        match piece {
            Some((key, order)) if key == name => pieces.push((order, value)),
            // A whole parameter wins over one in pieces, wherever they are.
            None if key == name => return Some(Value::Plain(unquote(value))),
            Some(_) | None => {}
        }
    }
    join(pieces)
}

/// Where a piece goes, and whether its `%C3%A9` must be decoded.
#[derive(Clone, Copy)]
struct Order {
    /// `None` for `name*=`, which has no number.
    number: Option<u64>,
    is_encoded: bool,
}

/// `^(\w+)\*(([0-9]+)\*?)?$` in Python: `name*`, `name*0` or `name*0*`.
fn split_key(key: &str) -> Option<(&str, Order)> {
    let (name, rest) = key.split_once('*')?;
    let is_name = |byte: u8| byte.is_ascii_alphanumeric() || byte == b'_';
    if name.is_empty() || !name.bytes().all(is_name) {
        return None;
    }
    let digits = rest.strip_suffix('*').unwrap_or(rest);
    let order = |number| Order {
        number,
        is_encoded: key.ends_with('*'),
    };
    if rest.is_empty() {
        return Some((name, order(None)));
    }
    if digits.is_empty() || !digits.bytes().all(|byte| byte.is_ascii_digit()) {
        return None;
    }
    // The only way to fail is a number too big for 64 bits: it goes last.
    Some((name, order(Some(digits.parse().unwrap_or(u64::MAX)))))
}

/// Puts the pieces of a long value in order. The name of the charset is in the first one.
fn join(mut pieces: Vec<(Order, &str)>) -> Option<Value> {
    if pieces.is_empty() {
        return None;
    }
    // `name*=` counts as number 0, unless there is a real number 0.
    if pieces.iter().any(|(order, _)| order.number == Some(0)) {
        pieces.retain(|(order, _)| order.number.is_some());
    }
    pieces.sort_by_key(|(order, _)| order.number.unwrap_or(0));
    let texts = pieces.iter().map(|(order, value)| {
        let text = unquote(value);
        if order.is_encoded {
            percent_decode(&text)
        } else {
            text
        }
    });
    let text: String = texts.collect();
    if !pieces.iter().any(|(order, _)| order.is_encoded) {
        return Some(Value::Plain(text));
    }
    let mut fields = text.splitn(3, '\'');
    if let (Some(charset), Some(_language), Some(rest)) =
        (fields.next(), fields.next(), fields.next())
    {
        return Some(Value::Encoded {
            charset: Some(charset.to_owned()),
            text: rest.to_owned(),
        });
    }
    Some(Value::Encoded {
        charset: None,
        text,
    })
}

/// `%E9` becomes the character number 0xE9. What is not a percent and two digits stays.
fn percent_decode(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some((before, after)) = rest.split_once('%') {
        out.push_str(before);
        if let Some(byte) = after.as_bytes().first_chunk().copied().and_then(hex_byte) {
            out.push(char::from(byte));
            rest = after.get(2..).unwrap_or_default();
        } else {
            out.push('%');
            rest = after;
        }
    }
    out.push_str(rest);
    out
}

/// Two hexadecimal digits: `C3` gives 0xC3.
pub(super) fn hex_byte(digits: [u8; 2]) -> Option<u8> {
    let [high, low] = digits.map(|digit| char::from(digit).to_digit(16));
    u8::try_from(high? * 16 + low?).ok()
}

/// Cuts a header at each `;` that is not between quotes, and gives keys (in lower case) and values.
///
/// In Python, this would be a generator. Here, a type with a `next` method. It holds what is left to
/// read, `None` at the end.
struct Params<'a>(Option<&'a str>);

impl<'a> Iterator for Params<'a> {
    type Item = (String, &'a str);

    fn next(&mut self) -> Option<Self::Item> {
        let rest = self.0?;
        let mut is_quoted = false;
        // An escaped quote, `\"`, does not open or close anything.
        let mut previous = ' ';
        let end = rest.find(|c| {
            is_quoted ^= c == '"' && previous != '\\';
            previous = c;
            c == ';' && !is_quoted
        });
        let (param, after) = match end.and_then(|end| rest.split_at_checked(end)) {
            Some((param, after)) => (param, after.strip_prefix(';')),
            None => (rest, None),
        };
        self.0 = after;
        let (key, value) = param.split_once('=').unwrap_or((param, ""));
        Some((strip(key).to_lowercase(), strip(value)))
    }
}

/// Removes the quotes around a value, or `<` and `>`.
fn unquote(text: &str) -> String {
    let inside = |open, close| {
        let text = text.strip_prefix(open)?;
        text.strip_suffix(close)
    };
    if let Some(text) = inside('"', '"') {
        return text.replace("\\\\", "\\").replace("\\\"", "\"");
    }
    inside('<', '>').unwrap_or(text).to_owned()
}
