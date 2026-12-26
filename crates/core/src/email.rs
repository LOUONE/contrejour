//! A parsed email: the input of every feature.
//!
//! The field names are those of mailguard, so the same struct reads the JSON that Python wrote.

use serde::{Deserialize, Serialize};

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Email {
    /// In the order of the message, repeats included.
    pub headers: Vec<Header>,
    pub message_id: Option<String>,
    pub subject: String,
    pub from_name: Option<String>,
    /// Addresses are in lower case. One without a domain is `None`.
    pub from_address: Option<String>,
    pub reply_to: Option<String>,
    pub return_path: Option<String>,
    pub to: Vec<String>,
    /// Written by the sender, so not to be trusted.
    pub date: Option<String>,
    pub text_body: String,
    pub html_body: String,
    /// From the text and from the links of the HTML, without duplicates.
    pub urls: Vec<String>,
    pub attachments: Vec<Attachment>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Header {
    pub name: String,
    pub value: String,
}

/// What we keep of an attached file. Never its content.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(default)]
pub struct Attachment {
    pub filename: Option<String>,
    pub content_type: String,
    pub size: usize,
    /// The family that the first bytes show: `pdf`, `zip`, `exe`...
    pub detected_type: Option<String>,
}
