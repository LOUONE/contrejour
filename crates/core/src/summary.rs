//! The shape of the result. No logic here.

use serde::Serialize;

/// What the outer message contains. A forwarded email inside it counts as one attachment.
///
/// `derive` writes code for us, a bit like `@dataclass` in Python. `Default` gives an empty
/// summary, `Serialize` lets it become JSON.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize)]
pub struct Summary {
    /// `Option` is Rust's `str | None`: the compiler makes us handle the missing case.
    pub from_name: Option<String>,
    pub from_address: Option<String>,
    pub subject: Option<String>,
    /// Characters in the `text/plain` parts that are not attachments.
    pub text_chars: usize,
    /// Characters in the `text/html` parts that are not attachments, tags included.
    pub html_chars: usize,
    /// MIME parts of the message, multipart containers included.
    pub parts: usize,
    /// The parser leaves out images it considers part of the body, even when they have a name.
    pub attachments: Vec<Attachment>,
    /// Size of the file as received.
    pub bytes: usize,
}

/// A file carried by the email, described as the sender declared it.
#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
pub struct Attachment {
    pub name: Option<String>,
    /// The type written in the email, for example `application/pdf`. The sender can lie.
    pub declared_type: Option<String>,
    /// Bytes once decoded, so the size of the file on disk.
    pub size: usize,
}
