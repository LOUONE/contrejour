//! Undoes the transfer encoding of a part: base64, quoted-printable or uuencode.
//!
//! A port of what Python's `binascii` does with broken input. The size of a file and its first bytes
//! depend on it, and they are features of the model.

use std::borrow::Cow;

use super::params::hex_byte;

/// `encoding` is in lower case. An unknown one leaves the content as it is.
pub(super) fn decode<'a>(content: &'a [u8], encoding: &str) -> Cow<'a, [u8]> {
    match encoding {
        "quoted-printable" => Cow::Owned(quoted_printable(content)),
        "base64" => Cow::Owned(base64_body(content)),
        "x-uuencode" | "uuencode" | "uue" | "x-uue" => {
            uuencoded(content).map_or(Cow::Borrowed(content), Cow::Owned)
        }
        _ => Cow::Borrowed(content),
    }
}

/// `decode_b` in Python: as it is, then with more padding. When both fail, the encoded text itself.
fn base64_body(content: &[u8]) -> Vec<u8> {
    let mut one_line = content.to_vec();
    one_line.retain(|byte| !b"\r\n".contains(byte));
    if let Some(found) = base64(&one_line) {
        return found;
    }
    one_line.extend(b"==");
    base64(&one_line).unwrap_or_else(|| {
        one_line.truncate(one_line.len() - 2);
        one_line
    })
}

/// `binascii.a2b_base64`: skips what is not in the alphabet. `None` when the end is not complete.
pub(super) fn base64(text: &[u8]) -> Option<Vec<u8>> {
    let mut out = Vec::with_capacity(text.len() / 4 * 3 + 2);
    let mut bits: u32 = 0;
    let mut waiting = 0; // How many characters of the group of four we have.
    let mut padding = 0; // How many `=` since the last character.
    for byte in text {
        let Some(value) = sextet(*byte) else {
            padding += usize::from(*byte == b'=');
            continue;
        };
        padding = 0;
        bits = (bits << 6) | u32::from(value);
        waiting = (waiting + 1) % 4;
        // The first character is not enough for a byte. Each other one completes a byte.
        let extra_bits = match waiting {
            1 => continue,
            2 => 4,
            3 => 2,
            _ => 0,
        };
        let [lowest, ..] = (bits >> extra_bits).to_le_bytes();
        out.push(lowest);
    }
    let is_complete = waiting == 0 || (waiting >= 2 && waiting + padding >= 4);
    is_complete.then_some(out)
}

/// The six bits that a character of base64 stands for.
pub(super) fn sextet(byte: u8) -> Option<u8> {
    match byte {
        b'A'..=b'Z' => Some(byte - b'A'),
        b'a'..=b'z' => Some(byte - b'a' + 26),
        b'0'..=b'9' => Some(byte - b'0' + 52),
        b'+' => Some(62),
        b'/' => Some(63),
        _ => None,
    }
}

/// `binascii.a2b_qp`. A `=` that means nothing stays in the text.
fn quoted_printable(content: &[u8]) -> Vec<u8> {
    let mut out = Vec::with_capacity(content.len());
    let mut rest = content;
    // A slice pattern takes the first byte and names what follows.
    while let [byte, after @ ..] = rest {
        rest = after;
        if *byte != b'=' {
            out.push(*byte);
            continue;
        }
        match after {
            [] => {}
            // The line goes on: skip up to the next `\n`, even when it is far away.
            [b'\n' | b'\r', ..] => {
                let end = after.iter().position(|byte| *byte == b'\n');
                rest = end.and_then(|end| after.get(end + 1..)).unwrap_or_default();
            }
            [b'=', after @ ..] => {
                out.push(b'=');
                rest = after;
            }
            [high, low, after @ ..] if let Some(byte) = hex_byte([*high, *low]) => {
                out.push(byte);
                rest = after;
            }
            _ => out.push(b'='),
        }
    }
    out
}

/// `_decode_uu` in Python. `None` when there is no file inside, or a broken one.
fn uuencoded(content: &[u8]) -> Option<Vec<u8>> {
    let mut lines = byte_lines(content);
    lines.find(|line| is_uu_start(line))?;
    let mut out = Vec::new();
    for line in lines {
        if line.is_empty() {
            return None;
        }
        // `trim_ascii` strips the same spaces as Python here.
        if line.trim_ascii() == b"end" {
            break;
        }
        if let Some(bytes) = uu_line(line) {
            out.extend(bytes);
            continue;
        }
        // Some programs write a few characters too many. The first one gives the length.
        let length = line.first().map_or(0, |byte| byte.wrapping_sub(32) & 63);
        let useful = (usize::from(length) * 4 + 5) / 3;
        out.extend(uu_line(line.get(..useful).unwrap_or(line))?);
    }
    Some(out)
}

/// `begin 644 name.txt`, with a number in base 8.
fn is_uu_start(line: &[u8]) -> bool {
    let Some(rest) = line.strip_prefix(b"begin ") else {
        return false;
    };
    let mode = rest.split(|byte| *byte == b' ').next().unwrap_or_default();
    let mode = mode.trim_ascii();
    !mode.is_empty() && mode.iter().all(|byte| (b'0'..=b'7').contains(byte))
}

/// `binascii.a2b_uu`: one line. Missing characters count as zeros.
fn uu_line(line: &[u8]) -> Option<Vec<u8>> {
    let (first, text) = line.split_first()?;
    let length = usize::from(first.wrapping_sub(32) & 63);
    let used = (length * 8).div_ceil(6);
    let mut out = Vec::with_capacity(length + 2);
    let mut bits: u32 = 0;
    let mut count = 0;
    for place in 0..used {
        let value = match text.get(place) {
            None => 0,
            Some(byte @ 32..=96) => (byte - 32) & 63,
            Some(_) => return None,
        };
        bits = (bits << 6) | u32::from(value);
        count += 6;
        if count >= 8 {
            count -= 8;
            let [lowest, ..] = (bits >> count).to_le_bytes();
            out.push(lowest);
        }
    }
    let after = text.get(used..).unwrap_or_default();
    after.iter().all(|byte| b" `".contains(byte)).then_some(out)
}

/// `bytes.splitlines()`: without the line breaks, and without an empty last line.
fn byte_lines(content: &[u8]) -> impl Iterator<Item = &[u8]> {
    let mut rest = content;
    std::iter::from_fn(move || {
        if rest.is_empty() {
            return None;
        }
        let end = rest.iter().position(|byte| b"\r\n".contains(byte));
        let (line, after) = rest.split_at_checked(end.unwrap_or(rest.len()))?;
        rest = after
            .strip_prefix(b"\r\n")
            .or_else(|| after.get(1..))
            .unwrap_or_default();
        Some(line)
    })
}
