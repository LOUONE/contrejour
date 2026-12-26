//! Reads an HTML body: link targets, anchors and visible text. A port of `parsing/html.py`.

/// An `<a href>` and the visible text between its tags.
#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct Anchor {
    pub href: String,
    pub text: String,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct HtmlContent {
    /// Targets of `a`, `area` and `form`, in order.
    pub links: Vec<String>,
    pub text: String,
    pub anchors: Vec<Anchor>,
}

#[must_use]
pub fn read_html(_html: &str) -> HtmlContent {
    HtmlContent::default() // To be written.
}
