//! Reads an HTML body: link targets, anchors and visible text. A port of `parsing/html.py`.
//!
//! The rules are those of `html.parser` in Python 3.14, not those of a browser. The parser goes
//! forward only: `rest` is the text not read yet, and each function returns a shorter one. There is
//! no index to get wrong, and the time grows with the length of the text, even when it is hostile.

mod entities;

use crate::chars::is_space;
use entities::{unescape, unescape_attribute};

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

/// Their content is not shown to the reader.
const INVISIBLE: [&str; 5] = ["script", "style", "head", "title", "template"];

/// Their content is plain text until the matching end tag. `plaintext` has no end.
const RAW: [&str; 9] = [
    "script",
    "style",
    "xmp",
    "iframe",
    "noembed",
    "noframes",
    "plaintext",
    "textarea",
    "title",
];

#[must_use]
pub fn read_html(html: &str) -> HtmlContent {
    let mut reader = Reader::default();
    let mut rest = html;
    while !rest.is_empty() {
        rest = match reader.raw_element {
            Some(name) => reader.read_raw(name, rest),
            None => reader.read_next(rest),
        };
    }
    reader.close_anchor(); // An <a> left open at the end of the document.
    HtmlContent {
        links: reader.links,
        text: reader.text.text,
        anchors: reader.anchors,
    }
}

/// `" ".join(text.split())`, built piece by piece.
#[derive(Default)]
struct Words {
    text: String,
    space_before_next: bool,
}

impl Words {
    fn push(&mut self, data: &str) {
        for c in data.chars() {
            if is_space(c) {
                self.space_before_next = true;
                continue;
            }
            if self.space_before_next && !self.text.is_empty() {
                self.text.push(' ');
            }
            self.space_before_next = false;
            self.text.push(c);
        }
    }
}

/// The `_Collector` of Python.
#[derive(Default)]
struct Reader {
    links: Vec<String>,
    text: Words,
    anchors: Vec<Anchor>,
    hidden_depth: usize,
    /// The target and the text of the open `<a>`.
    anchor: Option<(String, Words)>,
    /// The element of `RAW` that we are in.
    raw_element: Option<&'static str>,
}

impl Reader {
    /// Text up to the next `<`, then what this `<` opens.
    fn read_next<'a>(&mut self, rest: &'a str) -> &'a str {
        let Some((data, markup)) = rest.split_once('<') else {
            self.data(&unescape(rest));
            return "";
        };
        self.data(&unescape(data));
        self.read_markup(markup)
    }

    /// `markup` starts after the `<`. Something that never ends hides the rest of the document.
    fn read_markup<'a>(&mut self, markup: &'a str) -> &'a str {
        if markup.starts_with(|c: char| c.is_ascii_alphabetic()) {
            self.start_tag(markup)
        } else if let Some(rest) = markup.strip_prefix('/') {
            self.end_tag(rest)
        } else if let Some(rest) = markup.strip_prefix("!--") {
            after_comment(rest)
        } else if let Some(rest) = markup.strip_prefix("![CDATA[") {
            after(rest, "]]>")
        } else if let Some(rest) = markup.strip_prefix(['!', '?']) {
            after(rest, ">")
        } else {
            self.data("<");
            markup
        }
    }

    /// The content of a `RAW` element, then its end tag.
    fn read_raw<'a>(&mut self, name: &str, rest: &'a str) -> &'a str {
        let (data, end_tag) = match split_at_end_tag(rest, name) {
            Some((data, end_tag)) if name != "plaintext" => (data, Some(end_tag)),
            _ => (rest, None),
        };
        // Only these two may contain character references.
        if matches!(name, "textarea" | "title") {
            self.data(&unescape(data));
        } else {
            self.data(data);
        }
        end_tag.map_or("", |rest| self.end_tag(rest))
    }

    fn start_tag<'a>(&mut self, markup: &'a str) -> &'a str {
        let Some((tag, rest)) = read_tag(markup) else {
            return "";
        };
        if is_one_of(&INVISIBLE, tag.name).is_some() {
            self.hidden_depth += 1;
        }
        let mut targets: Vec<String> = tag
            .targets
            .iter()
            .map(|raw| unescape_attribute(raw).trim_matches(is_space).to_owned())
            .filter(|target| !target.is_empty())
            .collect();
        if tag.name.eq_ignore_ascii_case("a") {
            self.close_anchor(); // An unclosed <a> ends where the next one starts.
            self.anchor = targets.first().map(|href| (href.clone(), Words::default()));
        }
        self.links.append(&mut targets);
        if tag.closes_itself {
            self.close(tag.name);
        } else {
            self.raw_element = is_one_of(&RAW, tag.name);
        }
        rest
    }

    /// `markup` starts after the `</`.
    fn end_tag<'a>(&mut self, markup: &'a str) -> &'a str {
        if markup.is_empty() {
            self.data("</");
            return "";
        }
        if !markup.starts_with(|c: char| c.is_ascii_alphabetic()) {
            return after(markup, ">"); // Python reads it as a comment.
        }
        let Some((tag, rest)) = read_tag(markup) else {
            return "";
        };
        self.close(tag.name);
        self.raw_element = None;
        rest
    }

    fn close(&mut self, name: &str) {
        if is_one_of(&INVISIBLE, name).is_some() {
            // Stops at zero. A plain `- 1` on an unsigned number would panic there.
            self.hidden_depth = self.hidden_depth.saturating_sub(1);
        }
        if name.eq_ignore_ascii_case("a") {
            self.close_anchor();
        }
    }

    fn data(&mut self, data: &str) {
        if self.hidden_depth > 0 {
            return;
        }
        // A tag always separates words in the text...
        self.text.space_before_next = true;
        self.text.push(data);
        // ...but not in a link: `www.<b>bank</b>.com` is one word there.
        if let Some((_, words)) = &mut self.anchor {
            words.push(data);
        }
    }

    fn close_anchor(&mut self) {
        // `take` moves the value out and leaves `None`.
        if let Some((href, words)) = self.anchor.take() {
            self.anchors.push(Anchor {
                href,
                text: words.text,
            });
        }
    }
}

fn is_one_of(names: &[&'static str], tag: &str) -> Option<&'static str> {
    names
        .iter()
        .find(|name| name.eq_ignore_ascii_case(tag))
        .copied()
}

/// What follows `end`, or nothing when `end` is missing.
fn after<'a>(rest: &'a str, end: &str) -> &'a str {
    rest.split_once(end).map_or("", |(_, rest)| rest)
}

/// `-->` and `--!>` close a comment. So do `>` and `->`, but only at its very start.
fn after_comment(rest: &str) -> &str {
    if let Some(rest) = rest.strip_prefix('>').or_else(|| rest.strip_prefix("->")) {
        return rest;
    }
    // One search for `>`. Searching for `-->` and for `--!>` apart would read the whole document
    // again for each comment.
    rest.match_indices('>')
        .filter_map(|(at, _)| rest.split_at_checked(at))
        .find(|(comment, _)| comment.ends_with("--") || comment.ends_with("--!"))
        .and_then(|(_, rest)| rest.strip_prefix('>'))
        .unwrap_or("")
}

/// Splits around the `</` of the end tag of `name`.
fn split_at_end_tag<'a>(rest: &'a str, name: &str) -> Option<(&'a str, &'a str)> {
    rest.match_indices("</").find_map(|(at, _)| {
        let markup = rest.get(at + 2..)?;
        let same_name = markup.get(..name.len())?.eq_ignore_ascii_case(name);
        let name_ends = markup.get(name.len()..)?.starts_with(ends_name);
        (same_name && name_ends).then_some((rest.get(..at)?, markup))
    })
}

/// The spaces of HTML, fewer than those of Python.
fn is_blank(c: char) -> bool {
    matches!(c, '\t' | '\n' | '\r' | '\x0c' | ' ')
}

fn ends_name(c: char) -> bool {
    is_blank(c) || matches!(c, '/' | '>')
}

struct Tag<'a> {
    name: &'a str,
    /// Ends with `/>`.
    closes_itself: bool,
    /// The raw values of the attribute that holds a link: `href` or `action`.
    targets: Vec<&'a str>,
}

/// Reads a tag up to its `>`, from its name. `None` when it never ends.
///
/// Python matches the whole tag with one regex, then each attribute with another. Both have the same
/// grammar, so one reading is enough.
fn read_tag(markup: &str) -> Option<(Tag<'_>, &str)> {
    let (name, mut rest) = split_before(markup, ends_name);
    let link_attribute = match name.to_ascii_lowercase().as_str() {
        "a" | "area" => "href",
        "form" => "action",
        _ => "",
    };
    let mut targets = Vec::new();
    loop {
        let start = rest.trim_start_matches(|c| is_blank(c) || c == '/');
        if let Some(after) = start.strip_prefix('>') {
            let separators = text_before(rest, start);
            let tag = Tag {
                name,
                closes_itself: separators.ends_with('/'),
                targets,
            };
            return Some((tag, after));
        }
        let (attribute, after) = read_attribute_name(start)?;
        if let Some((value, after)) = read_value(after) {
            if attribute.eq_ignore_ascii_case(link_attribute) {
                targets.push(value);
            }
            rest = after;
        } else if after.starts_with('=') && !attribute.ends_with(['\'', '"']) {
            return None; // `x='...` without its second quote: for Python this tag never ends.
        } else {
            rest = after;
        }
    }
}

/// The first character may be anything, even `=`. `None` at the end of the document.
fn read_attribute_name(rest: &str) -> Option<(&str, &str)> {
    let first = rest.chars().next()?;
    let others = rest.get(first.len_utf8()..)?;
    let (_, after) = split_before(others, |c| ends_name(c) || c == '=');
    Some((text_before(rest, after), after))
}

/// `= value`, with or without quotes. `None` when there is no value.
fn read_value(rest: &str) -> Option<(&str, &str)> {
    let after_equals = rest.trim_start_matches(is_blank).strip_prefix('=')?;
    let value = after_equals.trim_start_matches(is_blank);
    for quote in ['\'', '"'] {
        if let Some(quoted) = value.strip_prefix(quote) {
            // Without its second quote, the regex of Python goes back to the space before the
            // first one, and finds an empty value there. Without a space, it finds no value.
            let spaced = value.len() < after_equals.len();
            return quoted
                .split_once(quote)
                .or_else(|| spaced.then_some(("", value)));
        }
    }
    Some(split_before(value, |c| is_blank(c) || c == '>'))
}

/// The start of `text`, when `rest` is its end. `text.strip_suffix(rest)` gives the same answer, but it
/// compares every byte of `rest`: once per attribute, that is quadratic.
pub(crate) fn text_before<'a>(text: &'a str, rest: &str) -> &'a str {
    let end = text.len().saturating_sub(rest.len());
    text.get(..end).unwrap_or("")
}

/// Splits before the first character that `stops`, or at the end.
fn split_before(text: &str, stops: impl Fn(char) -> bool) -> (&str, &str) {
    let end = text.find(stops).unwrap_or(text.len());
    text.split_at_checked(end).unwrap_or((text, ""))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_link_with_tags_inside() {
        let content =
            read_html("<p>Go to <a href=' https://x.test/?a=1&amp;b=2 '>www.<b>bank</b>.test</a>");
        assert_eq!(content.links, ["https://x.test/?a=1&b=2"]);
        assert_eq!(content.text, "Go to www. bank .test");
        assert_eq!(content.anchors[0].text, "www.bank.test");
    }

    #[test]
    fn what_is_hidden_stays_hidden() {
        let content =
            read_html("<title>T</title><script>if (a</b) '<a href=x>'</script>seen<!-- no -->");
        assert_eq!(content.text, "seen");
        assert_eq!(content.links, Vec::<String>::new());
    }
}
