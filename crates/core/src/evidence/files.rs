//! A program that looks like a document.
//!
//! mailguard counts every mismatch between a name and a content. A report that is really a ZIP file
//! is one of them, and also an honest Word file. A person only needs to hear about programs.

use crate::email::Attachment;
use crate::evidence::browser::is_invisible;
use crate::filetypes::extensions;

/// They run when opened.
const PROGRAMS: &[&str] = &[
    "bat", "cmd", "com", "cpl", "dll", "exe", "hta", "jar", "js", "jse", "lnk", "msi", "pif",
    "ps1", "scr", "vbe", "vbs", "wsf",
];

/// They are only read or looked at.
const DOCUMENTS: &[&str] = &[
    "csv", "doc", "docx", "gif", "jpeg", "jpg", "mp3", "mp4", "odt", "pdf", "png", "ppt", "pptx",
    "rtf", "txt", "xls", "xlsx",
];

/// What the file claims to be, and what it is: `("pdf", "exe")`.
pub(crate) fn disguise(file: &Attachment) -> Option<(String, String)> {
    let name = file.filename.as_deref().unwrap_or("");
    let ends = extensions(name);
    let last = ends.last().map_or("", String::as_str);
    // The first bytes say more than the name.
    let real = if file.detected_type.as_deref() == Some("exe") {
        "exe"
    } else if PROGRAMS.contains(&last) {
        last
    } else {
        return None;
    };
    let shown = document_in_name(name, &ends).or_else(|| document_type(&file.content_type))?;
    Some((shown, real.to_owned()))
}

/// The `pdf` of `facture.pdf`, of `facture.pdf.exe`, and of a name written backwards.
fn document_in_name(name: &str, extensions: &[String]) -> Option<String> {
    let seen = extension_seen(name);
    let last_two = extensions.iter().rev().take(2).cloned();
    seen.into_iter()
        .chain(last_two)
        .find(|it| DOCUMENTS.contains(&it.as_str()))
}

/// U+202E turns the text after it around: `facture\u{202e}fdp.exe` looks like `factureexe.pdf`.
fn extension_seen(name: &str) -> Option<String> {
    let (_, turned) = name.split_once('\u{202e}')?;
    let turned = turned.split('\u{202c}').next()?;
    let seen: String = turned.chars().rev().filter(|c| !is_invisible(*c)).collect();
    extensions(&seen).pop()
}

/// `text/plain` is not here: people send honest scripts that way.
fn document_type(content_type: &str) -> Option<String> {
    let content_type = content_type.to_ascii_lowercase();
    let shown = match content_type.as_str() {
        "application/pdf" => "pdf",
        "application/msword" => "doc",
        "application/vnd.ms-excel" => "xls",
        "application/vnd.ms-powerpoint" => "ppt",
        "application/rtf" => "rtf",
        other if other.starts_with("application/vnd.openxmlformats-officedocument.") => {
            match other.rsplit('.').nth(1) {
                Some("spreadsheetml") => "xlsx",
                Some("presentationml") => "pptx",
                _ => "docx",
            }
        }
        other => return other.strip_prefix("image/").map(str::to_owned),
    };
    Some(shown.to_owned())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn found(name: &str, content_type: &str, detected: Option<&str>) -> Option<(String, String)> {
        disguise(&Attachment {
            filename: Some(name.to_owned()).filter(|name| !name.is_empty()),
            content_type: content_type.to_owned(),
            detected_type: detected.map(str::to_owned),
            size: 1,
        })
    }

    #[test]
    fn programs_that_look_like_documents() {
        for (name, content_type, detected, shown, real) in [
            ("facture.pdf.exe", "", None, "pdf", "exe"),
            ("facture.PDF       .scr", "", None, "pdf", "scr"),
            ("facture.pdf", "", Some("exe"), "pdf", "exe"),
            ("facture.exe", "application/pdf", None, "pdf", "exe"),
            ("", "application/pdf", Some("exe"), "pdf", "exe"),
            ("facture\u{202e}fdp.exe", "", None, "pdf", "exe"),
            ("photo.vbs", "image/jpeg", None, "jpeg", "vbs"),
        ] {
            let expected = Some((shown.to_owned(), real.to_owned()));
            assert_eq!(found(name, content_type, detected), expected, "{name}");
        }
    }

    #[test]
    fn files_that_say_what_they_are() {
        for (name, content_type, detected) in [
            ("setup.exe", "application/octet-stream", Some("exe")),
            ("script.js", "text/plain", None),
            ("report.pdf", "application/pdf", Some("pdf")),
            ("report.pdf", "application/pdf", Some("zip")),
            ("photos.jpg.zip", "application/zip", Some("zip")),
            ("", "", None),
        ] {
            assert_eq!(found(name, content_type, detected), None, "{name}");
        }
    }
}
