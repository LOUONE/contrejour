//! A parsed email: the input of every feature.
//!
//! The field names are those of mailguard, so the same struct reads the JSON that Python wrote.

use std::borrow::Cow;

use serde::{Deserialize, Serialize};

use crate::chars::is_space;
use crate::html::{HtmlContent, read_html};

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

impl Email {
    /// What the reader sees: the plain text, or the visible text of the HTML when there is none.
    ///
    /// `Cow` is "borrowed or owned": the plain text is lent, and only the HTML makes a new string.
    #[must_use]
    pub fn body_text(&self) -> Cow<'_, str> {
        if self.has_text() {
            Cow::Borrowed(&self.text_body)
        } else {
            Cow::Owned(read_html(&self.html_body).text)
        }
    }

    /// The same, for a caller that has already read the HTML.
    ///
    /// `'a` says that the answer points into the email or into `html`, so both must live as long.
    #[must_use]
    pub fn body_text_with<'a>(&'a self, html: &'a HtmlContent) -> &'a str {
        if self.has_text() {
            &self.text_body
        } else {
            &html.text
        }
    }

    fn has_text(&self) -> bool {
        !self.text_body.chars().all(is_space)
    }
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
