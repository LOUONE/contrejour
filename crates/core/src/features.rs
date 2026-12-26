//! All the structured columns of the model in one call.

use crate::email::Email;
use crate::html::HtmlContent;
use crate::{attachments, headers, lexicon, urls};

/// The 36 columns, by name.
///
/// `html` is the HTML body, already read. `body` is the start of the text of the email, cut like in
/// training. The caller has both, because it needs them again: nothing is read twice.
#[must_use]
pub fn structured(email: &Email, html: &HtmlContent, body: &str) -> Vec<(&'static str, f64)> {
    let mut columns = headers::features(email);
    columns.extend(attachments::features(email));
    columns.extend(urls::features(&email.urls, &html.anchors));
    columns.extend(lexicon::features_of(&email.subject, body));
    columns
}
