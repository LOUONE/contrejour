//! From bytes to text, like `bytes.decode` in Python.
//!
//! The tables come from `mail-parser`. The names, and the bytes that have no meaning, follow Python:
//! `mail-parser` reads `ascii` as Windows 1252, as browsers do, and Python refuses an accent there.
//!
//! The tables of the Chinese, Japanese and Korean charsets are borrowed from the caller, because they
//! would add 98 KB to the compressed WASM. Every browser already has them, in its `TextDecoder`.

use std::fmt::Write;

use mail_parser::Charset;

use super::Unreadable;
use super::transfer::sextet;

/// Decodes a Chinese, Japanese or Korean charset: `decoder(label, bytes, strict)`.
///
/// `label` is a name of the WHATWG Encoding Standard: `gbk`, `gb18030`, `big5`, `shift_jis`, `euc-jp`,
/// `iso-2022-jp` or `euc-kr`. With `strict`, broken bytes give `None`. Without it, they become
/// `U+FFFD`. `fn` is the type of a plain function, a `Callable[[str, bytes, bool], str | None]`.
pub type AsianDecoder = fn(&str, &[u8], bool) -> Option<String>;

/// Every charset that we can read. It is passed along with the text, because Rust has no global
/// that a caller can set as simply as in Python.
#[derive(Clone, Copy)]
pub(super) struct Charsets {
    pub asian: Option<AsianDecoder>,
}

/// How to read the bytes of a charset.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Codec {
    Ascii,
    Utf8,
    /// Without the mark at the start.
    Utf8Sig,
    Latin1,
    Utf7,
    /// `None`: a mark at the start gives the order of the bytes.
    Utf16(Option<Order>),
    /// One byte for each character.
    Table(Charset),
    /// The label for an [`AsianDecoder`].
    Asian(&'static str),
    /// The old version of an Asian charset: a pair starts at 0xA1, both bytes. Python refuses the
    /// letters that were added later.
    OldAsian(&'static str),
    /// Japanese in seven bits, with marks that switch from one alphabet to another.
    Iso2022Jp,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
enum Order {
    Little,
    Big,
}

impl Charsets {
    /// The charset of the email, then UTF-8, then latin-1, which gives a letter to every byte.
    pub fn to_text(self, bytes: &[u8], charset: Option<&str>) -> Result<String, Unreadable> {
        if let Some(name) = charset.filter(|name| !name.is_empty())
            && let Some(text) = self.decode(bytes, name)?
        {
            return Ok(text);
        }
        Ok(utf8_or_latin1(bytes))
    }

    /// `None` when the charset is unknown, or when a byte has no meaning in it.
    pub fn decode(self, bytes: &[u8], name: &str) -> Result<Option<String>, Unreadable> {
        let Some(codec) = find(name)? else {
            // Python does not look for the charset when there is nothing to decode.
            return Ok(bytes.is_empty().then(String::new));
        };
        Ok(match codec {
            Codec::Ascii if bytes.is_ascii() => Some(latin1(bytes)),
            Codec::Ascii => None,
            Codec::Utf8 => utf8(bytes),
            Codec::Utf8Sig => utf8(bytes.strip_prefix(b"\xef\xbb\xbf").unwrap_or(bytes)),
            Codec::Latin1 => Some(latin1(bytes)),
            Codec::Utf7 => utf7(bytes),
            Codec::Utf16(order) => utf16(bytes, order),
            Codec::Table(charset) => {
                let text = charset.decode(bytes);
                let is_known = |c| !has_no_meaning(charset, c);
                text.chars().all(is_known).then(|| text.into_owned())
            }
            Codec::OldAsian(_) if !has_old_pairs(bytes) => None,
            Codec::Asian(label) | Codec::OldAsian(label) => self.asian(label, bytes, true),
            Codec::Iso2022Jp => self.asian("iso-2022-jp", &without_useless_marks(bytes), true),
        })
    }

    /// Like [`Self::decode`], but a byte without a meaning becomes `U+FFFD`. `None` for an unknown
    /// charset.
    pub fn decode_lossy(self, bytes: &[u8], name: &str) -> Result<Option<String>, Unreadable> {
        let replaced = |text: &str, is_bad: &dyn Fn(char) -> bool| {
            text.replace(is_bad, char::REPLACEMENT_CHARACTER.encode_utf8(&mut [0; 4]))
        };
        if let Some(text) = self.decode(bytes, name)? {
            return Ok(Some(text));
        }
        let lossy_utf8 = || String::from_utf8_lossy(bytes).into_owned();
        let asian =
            |label, bytes: &[u8]| self.asian(label, bytes, false).unwrap_or_else(lossy_utf8);
        Ok(find(name)?.map(|codec| match codec {
            Codec::Ascii => replaced(&latin1(bytes), &|c| !c.is_ascii()),
            Codec::Table(charset) => {
                replaced(&charset.decode(bytes), &|c| has_no_meaning(charset, c))
            }
            Codec::Asian(label) | Codec::OldAsian(label) => asian(label, bytes),
            Codec::Iso2022Jp => asian("iso-2022-jp", &without_useless_marks(bytes)),
            Codec::Utf7 => Charset::Utf7.decode(bytes).into_owned(),
            Codec::Utf16(Some(Order::Big)) => Charset::Utf16Be.decode(bytes).into_owned(),
            Codec::Utf16(Some(Order::Little)) => Charset::Utf16Le.decode(bytes).into_owned(),
            Codec::Utf16(None) => Charset::Utf16.decode(bytes).into_owned(),
            Codec::Utf8 | Codec::Utf8Sig | Codec::Latin1 => lossy_utf8(),
        }))
    }

    /// `None` without a decoder: the charset then counts as an unknown one.
    fn asian(self, label: &str, bytes: &[u8], strict: bool) -> Option<String> {
        self.asian.and_then(|decode| decode(label, bytes, strict))
    }
}

pub(super) fn utf8_or_latin1(bytes: &[u8]) -> String {
    match std::str::from_utf8(bytes) {
        Ok(text) => text.to_owned(),
        Err(_) => latin1(bytes),
    }
}

/// Are the bytes above 127 all in pairs, from 0xA1? The letters added later break this rule.
fn has_old_pairs(bytes: &[u8]) -> bool {
    let mut runs = bytes.chunk_by(|one, next| one.is_ascii() == next.is_ascii());
    runs.all(|run| run.is_ascii() || (run.len() % 2 == 0 && run.iter().all(|byte| *byte >= 0xa1)))
}

/// Drops a mark of ISO-2022-JP that another mark follows at once. Python accepts it, and the WHATWG
/// standard sees an attack there.
fn without_useless_marks(bytes: &[u8]) -> Vec<u8> {
    let is_mark = |bytes: &[u8]| {
        matches!(
            bytes,
            [0x1b, b'(', b'B' | b'J', ..] | [0x1b, b'$', b'@' | b'B', ..]
        )
    };
    let mut out = Vec::with_capacity(bytes.len());
    let mut rest = bytes;
    while let [byte, after @ ..] = rest {
        match rest.get(3..) {
            Some(next) if is_mark(rest) && is_mark(next) => rest = next,
            _ => {
                out.push(*byte);
                rest = after;
            }
        }
    }
    out
}

/// `text.encode("raw-unicode-escape")`: one byte up to `U+00FF`, then `\u20ac` or `\U0001f600`.
pub(super) fn raw_unicode_escape(text: &str) -> Vec<u8> {
    let mut out = Vec::with_capacity(text.len());
    for c in text.chars() {
        let code = u32::from(c);
        if let Ok(byte) = u8::try_from(code) {
            out.push(byte);
            continue;
        }
        let mut escape = String::new();
        // Writing to a `String` cannot fail, but `write!` returns a `Result` all the same.
        let _ = if code < 0x1_0000 {
            write!(escape, "\\u{code:04x}")
        } else {
            write!(escape, "\\U{code:08x}")
        };
        out.extend(escape.bytes());
    }
    out
}

fn utf8(bytes: &[u8]) -> Option<String> {
    std::str::from_utf8(bytes).ok().map(str::to_owned)
}

/// The first 256 characters of Unicode are those of latin-1, in the same order.
fn latin1(bytes: &[u8]) -> String {
    bytes.iter().copied().map(char::from).collect()
}

fn utf16(bytes: &[u8], order: Option<Order>) -> Option<String> {
    let (order, bytes) = match (order, bytes) {
        (Some(order), _) => (order, bytes),
        (None, [0xfe, 0xff, rest @ ..]) => (Order::Big, rest),
        (None, [0xff, 0xfe, rest @ ..]) => (Order::Little, rest),
        (None, _) => (Order::Little, bytes),
    };
    let (pairs, []) = bytes.as_chunks::<2>() else {
        return None;
    };
    let units = pairs.iter().map(|pair| match order {
        Order::Little => u16::from_le_bytes(*pair),
        Order::Big => u16::from_be_bytes(*pair),
    });
    char::decode_utf16(units).collect::<Result<_, _>>().ok()
}

/// Letters stand for themselves, and `+AOk-` is `é` in base64.
///
/// Python keeps half of a pair of UTF-16 in its text. A `String` cannot, so it becomes `U+FFFD`.
fn utf7(bytes: &[u8]) -> Option<String> {
    let mut units: Vec<u16> = Vec::with_capacity(bytes.len());
    let mut rest = bytes;
    while let [byte, after @ ..] = rest {
        rest = after;
        match (byte, after) {
            (b'+', [b'-', after @ ..]) => {
                units.push(u16::from(b'+'));
                rest = after;
            }
            (b'+', _) => rest = utf7_run(after, &mut units)?,
            (byte, _) if byte.is_ascii() => units.push(u16::from(*byte)),
            _ => return None,
        }
    }
    Some(String::from_utf16_lossy(&units))
}

/// Reads the base64 after a `+`, and gives what follows it.
fn utf7_run<'a>(run: &'a [u8], units: &mut Vec<u16>) -> Option<&'a [u8]> {
    let mut bits: u32 = 0;
    let mut count = 0;
    let mut rest = run;
    while let [byte, after @ ..] = rest
        && let Some(value) = sextet(*byte)
    {
        rest = after;
        bits = (bits << 6) | u32::from(value);
        count += 6;
        if count >= 16 {
            count -= 16;
            let [low, high, ..] = (bits >> count).to_le_bytes();
            units.push(u16::from_le_bytes([low, high]));
            bits &= (1 << count) - 1;
        }
    }
    let is_empty = rest.len() == run.len();
    let is_half = matches!(units.last(), Some(0xd800..=0xdbff));
    let is_cut = if rest.is_empty() { is_half } else { is_empty };
    if is_cut || count >= 6 || bits != 0 {
        return None;
    }
    Some(rest.strip_prefix(b"-").unwrap_or(rest))
}

/// `mail-parser` gives an old control character, or `U+FFFD`, to a byte that Python refuses.
fn has_no_meaning(charset: Charset, c: char) -> bool {
    let is_iso = matches!(
        charset,
        Charset::Iso8859_2
            | Charset::Iso8859_3
            | Charset::Iso8859_4
            | Charset::Iso8859_5
            | Charset::Iso8859_6
            | Charset::Iso8859_7
            | Charset::Iso8859_8
            | Charset::Iso8859_9
            | Charset::Iso8859_10
            | Charset::Iso8859_13
            | Charset::Iso8859_14
            | Charset::Iso8859_15
            | Charset::Iso8859_16
    );
    let is_control = ('\u{80}'..='\u{9f}').contains(&c);
    // Browsers know one Hebrew vowel sign more than Python.
    let is_new_vowel = charset == Charset::Windows1255 && c == '\u{5ba}';
    c == char::REPLACEMENT_CHARACTER || (is_control && !is_iso) || is_new_vowel
}

/// `codecs.lookup`. An error for a name with a zero in it: Python fails there, and not with the
/// exception that mailguard expects.
fn find(name: &str) -> Result<Option<Codec>, Unreadable> {
    if name.contains('\0') {
        return Err(Unreadable);
    }
    let name = normalise(name);
    if !name.contains('.') {
        return Ok(by_name(&name));
    }
    // With a dot, Python only tries its list of other names, not the main name of a charset. So
    // `iso-8859.1` is known, and `latin.1` is not.
    let other_name = name.replace('.', "_");
    let is_other = !is_main_name(&other_name);
    Ok(by_name(&name).or_else(|| by_name(&other_name).filter(|_| is_other)))
}

/// The files of the folder `encodings` of Python that no other name repeats, when they have a `_`.
fn is_main_name(name: &str) -> bool {
    matches!(
        name,
        "euc_jp"
            | "euc_kr"
            | "iso2022_jp"
            | "iso8859_10"
            | "iso8859_13"
            | "iso8859_14"
            | "iso8859_15"
            | "iso8859_16"
            | "iso8859_2"
            | "iso8859_3"
            | "iso8859_4"
            | "iso8859_5"
            | "iso8859_6"
            | "iso8859_7"
            | "iso8859_8"
            | "iso8859_9"
            | "koi8_r"
            | "koi8_u"
            | "latin_1"
            | "mac_roman"
            | "shift_jis"
            | "tis_620"
            | "utf_16"
            | "utf_16_be"
            | "utf_16_le"
            | "utf_7"
            | "utf_8"
            | "utf_8_sig"
    )
}

/// `encodings.normalize_encoding`: runs of anything but letters and digits become one `_`.
fn normalise(name: &str) -> String {
    let mut out = String::new();
    let mut is_after_gap = false;
    for c in name.chars() {
        if !c.is_alphanumeric() && c != '.' {
            is_after_gap = true;
            continue;
        }
        if is_after_gap && !out.is_empty() {
            out.push('_');
        }
        if c.is_ascii() {
            out.push(c.to_ascii_lowercase());
        }
        is_after_gap = false;
    }
    out
}

/// The names of Python for each charset, from `encodings/aliases.py`.
fn by_name(name: &str) -> Option<Codec> {
    Some(match name {
        "646" | "ansi_x3.4_1968" | "ansi_x3.4_1986" | "ansi_x3_4_1968" | "ascii" | "cp367"
        | "csascii" | "ibm367" | "iso646_us" | "iso_646.irv_1991" | "iso_ir_6" | "us"
        | "us_ascii" => Codec::Ascii,
        "cp65001" | "u8" | "utf" | "utf8" | "utf8_ucs2" | "utf8_ucs4" | "utf_8" => Codec::Utf8,
        "utf_8_sig" => Codec::Utf8Sig,
        "8859" | "cp819" | "csisolatin1" | "ibm819" | "iso8859" | "iso8859_1" | "iso_8859_1"
        | "iso_8859_1_1987" | "iso_ir_100" | "l1" | "latin" | "latin1" | "latin_1" => Codec::Latin1,
        "u7" | "unicode_1_1_utf_7" | "utf7" | "utf_7" => Codec::Utf7,
        "u16" | "utf16" | "utf_16" => Codec::Utf16(None),
        "unicodelittleunmarked" | "utf_16_le" | "utf_16le" => Codec::Utf16(Some(Order::Little)),
        "unicodebigunmarked" | "utf_16_be" | "utf_16be" => Codec::Utf16(Some(Order::Big)),
        "csisolatin2" | "iso8859_2" | "iso_8859_2" | "iso_8859_2_1987" | "iso_ir_101" | "l2"
        | "latin2" => Codec::Table(Charset::Iso8859_2),
        "csisolatin3" | "iso8859_3" | "iso_8859_3" | "iso_8859_3_1988" | "iso_ir_109" | "l3"
        | "latin3" => Codec::Table(Charset::Iso8859_3),
        "csisolatin4" | "iso8859_4" | "iso_8859_4" | "iso_8859_4_1988" | "iso_ir_110" | "l4"
        | "latin4" => Codec::Table(Charset::Iso8859_4),
        "csisolatincyrillic" | "cyrillic" | "iso8859_5" | "iso_8859_5" | "iso_8859_5_1988"
        | "iso_ir_144" => Codec::Table(Charset::Iso8859_5),
        "arabic" | "asmo_708" | "csisolatinarabic" | "ecma_114" | "iso8859_6" | "iso_8859_6"
        | "iso_8859_6_1987" | "iso_ir_127" => Codec::Table(Charset::Iso8859_6),
        "csisolatingreek" | "ecma_118" | "elot_928" | "greek" | "greek8" | "iso8859_7"
        | "iso_8859_7" | "iso_8859_7_1987" | "iso_ir_126" => Codec::Table(Charset::Iso8859_7),
        "csisolatinhebrew" | "hebrew" | "iso8859_8" | "iso_8859_8" | "iso_8859_8_1988"
        | "iso_8859_8_e" | "iso_8859_8_i" | "iso_ir_138" => Codec::Table(Charset::Iso8859_8),
        "csisolatin5" | "iso8859_9" | "iso_8859_9" | "iso_8859_9_1989" | "iso_ir_148" | "l5"
        | "latin5" => Codec::Table(Charset::Iso8859_9),
        "csisolatin6" | "iso8859_10" | "iso_8859_10" | "iso_8859_10_1992" | "iso_ir_157" | "l6"
        | "latin6" => Codec::Table(Charset::Iso8859_10),
        "iso8859_13" | "iso_8859_13" | "l7" | "latin7" => Codec::Table(Charset::Iso8859_13),
        "iso8859_14" | "iso_8859_14" | "iso_8859_14_1998" | "iso_celtic" | "iso_ir_199" | "l8"
        | "latin8" => Codec::Table(Charset::Iso8859_14),
        "iso8859_15" | "iso_8859_15" | "l9" | "latin9" => Codec::Table(Charset::Iso8859_15),
        "iso8859_16" | "iso_8859_16" | "iso_8859_16_2001" | "iso_ir_226" | "l10" | "latin10" => {
            Codec::Table(Charset::Iso8859_16)
        }
        "1250" | "cp1250" | "windows_1250" => Codec::Table(Charset::Windows1250),
        "1251" | "cp1251" | "windows_1251" => Codec::Table(Charset::Windows1251),
        "1252" | "cp1252" | "windows_1252" => Codec::Table(Charset::Windows1252),
        "1253" | "cp1253" | "windows_1253" => Codec::Table(Charset::Windows1253),
        "1254" | "cp1254" | "windows_1254" => Codec::Table(Charset::Windows1254),
        "1255" | "cp1255" | "windows_1255" => Codec::Table(Charset::Windows1255),
        "1256" | "cp1256" | "windows_1256" => Codec::Table(Charset::Windows1256),
        "1257" | "cp1257" | "windows_1257" => Codec::Table(Charset::Windows1257),
        "1258" | "cp1258" | "windows_1258" => Codec::Table(Charset::Windows1258),
        "cskoi8r" | "koi8_r" => Codec::Table(Charset::Koi8R),
        "koi8_u" => Codec::Table(Charset::Koi8U),
        "mac_roman" | "macintosh" | "macroman" => Codec::Table(Charset::Macintosh),
        "850" | "cp850" | "cspc850multilingual" | "ibm850" => Codec::Table(Charset::Ibm850),
        "874" | "cp874" | "ms874" | "windows_874" => Codec::Table(Charset::Windows874),
        "iso_ir_166" | "tis620" | "tis_620" | "tis_620_0" | "tis_620_2529_0" | "tis_620_2529_1" => {
            Codec::Table(Charset::Tis620)
        }
        "csshiftjis" | "s_jis" | "shift_jis" | "shiftjis" | "sjis" | "x_mac_japanese" | "932"
        | "cp932" | "ms932" | "ms_kanji" | "mskanji" | "windows_31j" => Codec::Asian("shift_jis"),
        "euc_jp" | "eucjp" | "u_jis" | "ujis" => Codec::Asian("euc-jp"),
        "csiso2022jp" | "iso2022_jp" | "iso2022jp" | "iso_2022_jp" => Codec::Iso2022Jp,
        "cseuckr" | "euc_kr" | "euckr" | "korean" | "ks_c_5601" | "ks_c_5601_1987"
        | "ks_x_1001" | "ksc5601" | "ksx1001" | "x_mac_korean" => Codec::OldAsian("euc-kr"),
        "949" | "cp949" | "ms949" | "uhc" => Codec::Asian("euc-kr"),
        "big5" | "big5_tw" | "csbig5" | "x_mac_trad_chinese" | "950" | "cp950" | "ms950" => {
            Codec::Asian("big5")
        }
        "chinese" | "csiso58gb231280" | "euc_cn" | "euccn" | "eucgb2312_cn" | "gb2312"
        | "gb2312_1980" | "gb2312_80" | "iso_ir_58" | "x_mac_simp_chinese" => {
            Codec::OldAsian("gbk")
        }
        "936" | "cp936" | "gbk" | "ms936" => Codec::Asian("gbk"),
        "gb18030" | "gb18030_2000" => Codec::Asian("gb18030"),
        _ => return None,
    })
}
