//! From the bytes of a file to an [`Email`]. A port of `parsing/parser.py`.
//!
//! Python's `email` package is the specification: the model learnt on what it reads, mistakes
//! included. For example it keeps the line break of a folded subject, and it gives up on a whole
//! list of addresses when one comma is in the wrong place.
//!
//! The crate `mail-parser` reads most messages better than Python does, and "better" is a
//! difference here. It repairs what Python leaves broken, in every step: parts, folding, encoded
//! words, base64, addresses. So we cut the message ourselves, in the order of the Python code, and
//! use the crate only for its tables of charsets.
//!
//! | File | What it ports |
//! |---|---|
//! | `mime` | `feedparser.py`: headers and parts |
//! | `params` | `message.py`: `charset=`, `filename*0*=`... |
//! | `words` | `header.py`: `=?utf-8?q?caf=C3=A9?=` |
//! | `address` | `_parseaddr.py` and `getaddresses` |
//! | `date` | `parsedate_to_datetime` |
//! | `transfer` | `binascii`: base64, quoted-printable, uuencode |
//! | `charset` | `bytes.decode` |

mod address;
mod charset;
mod date;
mod mime;
mod params;
mod transfer;
mod words;

use crate::chars::is_space;
use crate::email::{Attachment, Email, Header};
use crate::filetypes::sniff;
use crate::links::{dedupe, urls_in_html, urls_in_text};
pub use charset::AsianDecoder;
use charset::Charsets;
use mime::Part;

/// Python raises an exception that `email` does not catch, and mailguard then keeps the whole file as
/// text. We do the same. This type is the exception: a function that may "raise" returns a `Result`.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
struct Unreadable;

/// Reads a raw email. Never fails: what is broken stays empty, and the rest is there.
///
/// The page refuses a file of more than 25 MB before it gets here.
#[must_use]
pub fn parse_email(raw: &[u8]) -> Email {
    read_or_keep(raw, Charsets { asian: None })
}

/// Like [`parse_email`], with a decoder for the Chinese, Japanese and Korean charsets.
///
/// Without one, their letters come out as nonsense from latin-1.
#[must_use]
pub fn parse_email_with(raw: &[u8], decoder: AsianDecoder) -> Email {
    let asian = Some(decoder);
    read_or_keep(raw, Charsets { asian })
}

fn read_or_keep(raw: &[u8], charsets: Charsets) -> Email {
    read(raw, charsets).unwrap_or_else(|Unreadable| Email {
        text_body: charset::utf8_or_latin1(raw),
        ..Email::default()
    })
}

/// The content of the parts, sorted by what we do with them.
#[derive(Default)]
struct Bodies {
    text: Vec<String>,
    html: Vec<String>,
    attachments: Vec<Attachment>,
}

fn read(raw: &[u8], charsets: Charsets) -> Result<Email, Unreadable> {
    let parts = mime::split(raw, charsets)?;
    let mut bodies = Bodies::default();
    for part in &parts {
        // A part without content is a container. Its children come next in the list.
        if let Some(content) = &part.content {
            sort_part(part, content, charsets, &mut bodies)?;
        }
    }
    let Some(message) = parts.first() else {
        return Ok(Email::default()); // There is always one part, even in an empty file.
    };
    let text_body = bodies.text.join("\n");
    let html_body = bodies.html.join("\n");
    let mut urls = urls_in_text(&text_body);
    urls.extend(urls_in_html(&html_body));
    let (from_name, from_address) = first_address(message, "from", charsets)?.unzip();
    let single =
        |name| Ok(first_address(message, name, charsets)?.and_then(|(_, it)| normalise(&it)));

    Ok(Email {
        headers: headers(message, charsets)?,
        message_id: header(message, "message-id", charsets)?.and_then(|it| not_blank(&it)),
        subject: header(message, "subject", charsets)?.unwrap_or_default(),
        from_name: from_name.and_then(|it| not_blank(&it)),
        from_address: from_address.and_then(|it| normalise(&it)),
        reply_to: single("reply-to")?,
        return_path: single("return-path")?,
        to: addresses(message, "to", charsets)?
            .iter()
            .filter_map(|(_, it)| normalise(it))
            .collect(),
        date: header(message, "date", charsets)?.and_then(|it| date::to_iso(&it)),
        text_body,
        html_body,
        urls: dedupe(urls),
        attachments: bodies.attachments,
    })
}

/// Body text, body HTML, or attached file?
fn sort_part(
    part: &Part,
    content: &[u8],
    charsets: Charsets,
    bodies: &mut Bodies,
) -> Result<(), Unreadable> {
    let mut content_type = part.content_type();
    if content_type.starts_with("multipart/") {
        // It has no usable boundary, so it could not be cut. Keep it as text.
        "text/plain".clone_into(&mut content_type);
    }
    let payload = transfer::decode(content, &part.transfer_encoding());
    let filename = filename(part, charsets)?;
    let is_body = filename.is_none() && !part.is_attachment();
    match content_type.as_str() {
        "text/plain" if is_body => bodies
            .text
            .push(charsets.to_text(&payload, part.charset(charsets)?.as_deref())?),
        "text/html" if is_body => bodies
            .html
            .push(charsets.to_text(&payload, part.charset(charsets)?.as_deref())?),
        _ => bodies.attachments.push(Attachment {
            filename,
            content_type,
            size: payload.len(),
            detected_type: sniff(&payload).map(String::from),
        }),
    }
    Ok(())
}

fn filename(part: &Part, charsets: Charsets) -> Result<Option<String>, Unreadable> {
    let Some(name) = part.filename(charsets)? else {
        return Ok(None);
    };
    Ok(Some(words::decode(&name, charsets)?).filter(|name| !name.is_empty()))
}

fn headers(message: &Part, charsets: Charsets) -> Result<Vec<Header>, Unreadable> {
    // `collect` can build a `Result` of a list: it stops at the first error.
    message
        .headers
        .iter()
        .map(|header| {
            Ok(Header {
                name: String::from_utf8_lossy(header.name).into_owned(),
                value: words::decode_raw(header.value, charsets)?,
            })
        })
        .collect()
}

/// The first header with this name, decoded.
fn header(message: &Part, name: &str, charsets: Charsets) -> Result<Option<String>, Unreadable> {
    message
        .header(name)
        .map(|value| words::decode_raw(value, charsets))
        .transpose()
}

/// Names and addresses of every header with this name. The ones without an address are left out.
fn addresses(
    message: &Part,
    name: &str,
    charsets: Charsets,
) -> Result<Vec<(String, String)>, Unreadable> {
    let values: Vec<String> = message
        .headers_named(name)
        .map(|value| words::decode_raw(value, charsets))
        .collect::<Result<_, _>>()?;
    let mut found = address::get_addresses(values)?;
    found.retain(|(_, address)| !address.is_empty());
    Ok(found)
}

fn first_address(
    message: &Part,
    name: &str,
    charsets: Charsets,
) -> Result<Option<(String, String)>, Unreadable> {
    Ok(addresses(message, name, charsets)?.into_iter().next())
}

/// `str.strip()` in Python, which removes a few more characters than `trim`.
fn strip(text: &str) -> &str {
    text.trim_matches(is_space)
}

fn not_blank(text: &str) -> Option<String> {
    Some(strip(text).to_owned()).filter(|text| !text.is_empty())
}

/// An address in lower case, without `<` and `>`. `None` when a side of the last `@` is empty.
fn normalise(address: &str) -> Option<String> {
    let bare = strip(strip(address).trim_matches(['<', '>'])).to_lowercase();
    let (user, domain) = bare.rsplit_once('@')?;
    (!user.is_empty() && !domain.is_empty()).then_some(bare)
}
