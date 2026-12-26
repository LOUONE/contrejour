//! Families of files, from the first bytes and from the name. A port of `parsing/filetypes.py`.
//!
//! An `invoice.pdf` that starts like a program is one of the clearest signs there is.

use crate::chars::is_space;
use crate::psl::casefold;

/// The first match wins. Word, Excel, JAR and APK files are ZIP archives.
const MAGIC: &[(&[u8], &str)] = &[
    (b"%PDF-", "pdf"),
    (b"PK\x03\x04", "zip"),
    (b"PK\x05\x06", "zip"),                       // An empty archive.
    (b"\xd0\xcf\x11\xe0\xa1\xb1\x1a\xe1", "ole"), // Old Office files.
    (b"MZ", "exe"),
    (b"\x7fELF", "exe"),
    (b"Rar!\x1a\x07", "rar"),
    (b"7z\xbc\xaf\x27\x1c", "7z"),
    (b"\x1f\x8b", "gzip"),
    (b"\x89PNG\r\n\x1a\n", "image"),
    (b"\xff\xd8\xff", "image"),
    (b"GIF87a", "image"),
    (b"GIF89a", "image"),
    (b"BM", "image"),
];

const HTML_STARTS: &[&[u8]] = &[b"<!doctype html", b"<html", b"<head", b"<body", b"<script"];

/// The family that the first bytes of a file show, or `None` when we do not know them.
#[must_use]
pub fn sniff(payload: &[u8]) -> Option<&'static str> {
    let magic = MAGIC.iter().find(|(start, _)| payload.starts_with(start));
    if let Some((_, family)) = magic {
        return Some(family);
    }
    let head = payload.get(..512).unwrap_or(payload);
    // A byte order mark and spaces may come first.
    let text_start = head
        .iter()
        .position(|byte| !b"\xef\xbb\xbf \t\r\n".contains(byte))?;
    let text = head.get(text_start..)?.to_ascii_lowercase();
    let is_html = HTML_STARTS.iter().any(|start| text.starts_with(start));
    is_html.then_some("html")
}

/// The extensions of a name, in lower case, the last one at the end: `Invoice.PDF.exe` gives `pdf`,
/// `exe`.
#[must_use]
pub fn extensions(filename: &str) -> Vec<String> {
    let name = filename.trim_matches(is_space).trim_end_matches(['.', ' ']);
    // `rsplit` starts from the right, so its first piece is what follows the last slash.
    let name = name.rsplit('/').next().unwrap_or(name);
    let name = name.rsplit('\\').next().unwrap_or(name);
    casefold(name)
        .split('.')
        .skip(1)
        .map(|part| part.trim_matches(is_space).to_string())
        .filter(|part| !part.is_empty())
        .collect()
}

/// The family that an extension promises.
#[must_use]
pub fn family_of(extension: &str) -> Option<&'static str> {
    Some(match extension {
        "pdf" => "pdf",
        "zip" | "docx" | "xlsx" | "pptx" | "docm" | "xlsm" | "pptm" | "jar" | "apk" => "zip",
        "doc" | "xls" | "ppt" | "msg" => "ole",
        "exe" | "scr" | "dll" | "com" | "pif" | "cpl" | "msi" => "exe",
        "rar" => "rar",
        "7z" => "7z",
        "gz" | "tgz" => "gzip",
        "png" | "jpg" | "jpeg" | "gif" | "bmp" => "image",
        "html" | "htm" | "shtml" | "xhtml" => "html",
        _ => return None,
    })
}
