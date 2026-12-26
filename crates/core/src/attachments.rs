//! Names and types of attached files. A port of `AttachmentFeatures`.

use crate::email::{Attachment, Email};
use crate::filetypes::{extensions, family_of};
use crate::lists::{ARCHIVE_EXTENSIONS, RISKY_EXTENSIONS};
use crate::psl::casefold;
use crate::urls::count;

/// The columns of the model, by name.
#[must_use]
pub fn features(email: &Email) -> Vec<(&'static str, f64)> {
    let files = &email.attachments;
    let names = || files.iter().filter_map(|file| file.filename.as_deref());
    let last_extensions: Vec<String> = names().filter_map(|name| extensions(name).pop()).collect();
    let in_list = |list: &[&str]| {
        let found = last_extensions.iter().filter(|it| is_in(list, it));
        count(found)
    };
    vec![
        ("attachments__att_count", count(files.iter())),
        (
            "attachments__att_risky_extension",
            in_list(RISKY_EXTENSIONS),
        ),
        ("attachments__att_archive", in_list(ARCHIVE_EXTENSIONS)),
        (
            "attachments__att_double_extension",
            count(names().filter(|name| double_extension(name))),
        ),
        (
            "attachments__att_type_mismatch",
            count(files.iter().filter(|file| type_mismatch(file))),
        ),
    ]
}

fn is_in(list: &[&str], extension: &str) -> bool {
    list.contains(&extension)
}

/// `invoice.pdf.exe`: a known extension in front of a risky one or of an archive.
#[must_use]
pub fn double_extension(filename: &str) -> bool {
    // A slice pattern: "anything, then these two". It does not match when there is only one.
    let found = extensions(filename);
    let [.., first, last] = found.as_slice() else {
        return false;
    };
    family_of(first).is_some() && (is_in(RISKY_EXTENSIONS, last) || is_in(ARCHIVE_EXTENSIONS, last))
}

/// The first bytes show one family, and the name or the declared type promises another.
#[must_use]
pub fn type_mismatch(attachment: &Attachment) -> bool {
    let Some(detected) = attachment.detected_type.as_deref() else {
        return false;
    };
    let name = attachment.filename.as_deref().unwrap_or("");
    let promised = [
        extensions(name).pop().and_then(|last| family_of(&last)),
        family_of_type(&attachment.content_type),
    ];
    // `flatten` skips the `None`, like `- {None}` in the Python version.
    promised.into_iter().flatten().any(|it| it != detected)
}

fn family_of_type(content_type: &str) -> Option<&'static str> {
    Some(match casefold(content_type).as_str() {
        "application/pdf" => "pdf",
        "application/zip" | "application/x-zip-compressed" => "zip",
        "application/msword" | "application/vnd.ms-excel" => "ole",
        "application/x-msdownload" | "application/x-dosexec" => "exe",
        "application/x-rar-compressed" => "rar",
        "application/gzip" => "gzip",
        "text/html" => "html",
        _ => return None,
    })
}
