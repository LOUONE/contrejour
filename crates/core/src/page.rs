//! What a mail client would show of an email: paragraphs of text, links, and places of images.
//!
//! [`html`](crate::html) keeps what mailguard reads. Here we keep what a person sees, so the rules
//! are those of a browser: a `<div>` starts a new paragraph, and a second `href` is ignored.

use crate::evidence::browser::{WebLink, read_link};
use crate::html::{Tag, Token, is_one_of};
use crate::links::{clean, is_in_url, split_at_url};

/// The whole body, before any limit.
#[derive(Debug, Default)]
pub(crate) struct Page {
    pub items: Vec<Item>,
    /// Everything that opens something when clicked. A form and an area of an image have no text.
    pub links: Vec<Link>,
}

impl Page {
    pub fn image_hosts(&self) -> impl Iterator<Item = &str> {
        self.items.iter().filter_map(|item| match item {
            Item::Image(host) => Some(host.as_str()),
            Item::Paragraph(_) => None,
        })
    }
}

#[derive(Debug)]
pub(crate) enum Item {
    Paragraph(Vec<Run>),
    /// The server that would send the image.
    Image(String),
}

/// A piece of text, inside a link or not.
#[derive(Debug)]
pub(crate) struct Run {
    pub text: String,
    /// The place of the link in `Page::links`.
    pub link: Option<usize>,
}

#[derive(Debug, Default)]
pub(crate) struct Link {
    /// `None` when it opens no web page.
    pub target: Option<WebLink>,
    /// All its text, even when it covers several paragraphs.
    pub text: String,
}

/// Their content is not on the screen.
const HIDDEN: [&str; 7] = [
    "script", "style", "title", "template", "iframe", "noembed", "noframes",
];

/// A new paragraph starts before and after them.
const BLOCKS: [&str; 33] = [
    "address",
    "article",
    "aside",
    "blockquote",
    "body",
    "center",
    "dd",
    "div",
    "dl",
    "dt",
    "fieldset",
    "figcaption",
    "figure",
    "footer",
    "form",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "header",
    "hr",
    "li",
    "main",
    "nav",
    "ol",
    "p",
    "pre",
    "section",
    "table",
    "tr",
    "ul",
];

/// They stand next to each other, so a space is enough between them.
const CELLS: [&str; 2] = ["td", "th"];

/// What stands between the last character and the next one.
#[derive(Debug, Default, Clone, Copy, PartialEq, Eq)]
enum Gap {
    #[default]
    None,
    Space,
    Line,
}

/// Builds a page piece by piece.
#[derive(Default)]
pub(crate) struct PageBuilder {
    page: Page,
    /// The paragraph being written.
    runs: Vec<Run>,
    gap: Gap,
    /// Images found inside the paragraph. They come after it, so that it stays in one piece.
    images: Vec<String>,
    hidden_depth: usize,
    /// The open `<a>`, in `page.links`.
    link: Option<usize>,
}

impl PageBuilder {
    /// Reads a plain text. An empty line ends a paragraph.
    pub fn read_text(&mut self, text: &str) {
        for line in text.lines() {
            if line.trim().is_empty() {
                self.end_paragraph();
                continue;
            }
            for c in line.trim_end().chars() {
                self.push(c);
            }
            self.gap = Gap::Line;
        }
    }

    /// Reads one piece of an HTML document.
    pub fn take(&mut self, token: &Token) {
        match token {
            Token::Start(tag) => self.start_tag(tag),
            Token::End(name) => self.end_tag(name),
            Token::Text(text) if self.hidden_depth == 0 => self.collapsed(text),
            Token::Text(_) => {}
        }
    }

    pub fn finish(mut self) -> Page {
        self.end_paragraph();
        self.page
    }

    fn start_tag(&mut self, tag: &Tag) {
        if is_one_of(&HIDDEN, tag.name).is_some() {
            self.hidden_depth += 1;
        }
        if self.hidden_depth > 0 {
            return;
        }
        self.separate(tag.name);
        match tag.name.to_ascii_lowercase().as_str() {
            "a" => {
                self.link = tag.attribute("href").map(|href| self.add_link(&href));
            }
            "area" => {
                tag.attribute("href").map(|href| self.add_link(&href));
            }
            "form" => {
                tag.attribute("action").map(|action| self.add_link(&action));
            }
            "br" => self.line_break(),
            "img" => self.image(tag),
            _ => {}
        }
        if let Some(background) = tag.attribute("background") {
            self.remote(&background);
        }
    }

    fn end_tag(&mut self, name: &str) {
        if is_one_of(&HIDDEN, name).is_some() {
            self.hidden_depth = self.hidden_depth.saturating_sub(1);
        } else if self.hidden_depth == 0 {
            self.separate(name);
            if name.eq_ignore_ascii_case("a") {
                self.link = None;
            }
        }
    }

    fn separate(&mut self, name: &str) {
        if is_one_of(&BLOCKS, name).is_some() {
            self.end_paragraph();
        } else if is_one_of(&CELLS, name).is_some() {
            self.space();
        }
    }

    fn add_link(&mut self, target: &str) -> usize {
        self.page.links.push(Link {
            target: read_link(target),
            text: String::new(),
        });
        self.page.links.len() - 1
    }

    /// The description of an image is all that a link has, when its content is a picture of a button.
    fn image(&mut self, tag: &Tag) {
        if let (Some(_), Some(description)) = (self.link, tag.attribute("alt")) {
            self.space();
            self.collapsed(&description);
            self.space();
        }
        if let Some(source) = tag.attribute("src") {
            self.remote(&source);
        }
    }

    /// Remembers an image that a mail client would ask a server for. `cid:` and `data:` images travel
    /// inside the email, so they tell nobody.
    fn remote(&mut self, source: &str) {
        let Some(image) = read_link(source) else {
            return;
        };
        if self.runs.is_empty() {
            self.page.items.push(Item::Image(image.host));
        } else {
            self.images.push(image.host);
        }
    }

    /// In HTML, spaces and line ends in a row are one space. A no-break space is not one of them.
    fn collapsed(&mut self, text: &str) {
        for c in text.chars() {
            if matches!(c, ' ' | '\t' | '\n' | '\r' | '\x0c') {
                self.space();
            } else {
                self.push(c);
            }
        }
    }

    fn space(&mut self) {
        if self.gap == Gap::None {
            self.gap = Gap::Space;
        }
    }

    /// Two in a row leave an empty line, so they end the paragraph.
    fn line_break(&mut self) {
        if self.gap == Gap::Line {
            self.end_paragraph();
        } else {
            self.gap = Gap::Line;
        }
    }

    fn push(&mut self, c: char) {
        // `replace` gives the old value and puts the new one in its place.
        let gap = match std::mem::replace(&mut self.gap, Gap::None) {
            Gap::Space if !self.runs.is_empty() => Some(' '),
            Gap::Line if !self.runs.is_empty() => Some('\n'),
            _ => None,
        };
        if let Some(gap) = gap {
            // The space next to a link is not part of it.
            let last = self.runs.last().and_then(|run| run.link);
            self.append(gap, if last == self.link { last } else { None });
        }
        self.append(c, self.link);
    }

    fn append(&mut self, c: char, link: Option<usize>) {
        if let Some(link) = link.and_then(|link| self.page.links.get_mut(link)) {
            link.text.push(c);
        }
        match self.runs.last_mut() {
            Some(run) if run.link == link => run.text.push(c),
            _ => self.runs.push(Run {
                text: c.to_string(),
                link,
            }),
        }
    }

    fn end_paragraph(&mut self) {
        self.gap = Gap::None;
        // `take` leaves an empty list behind, ready for the next paragraph.
        let runs = std::mem::take(&mut self.runs);
        if !runs.is_empty() {
            let runs = runs
                .into_iter()
                .flat_map(|run| self.with_written_links(run))
                .collect();
            self.page.items.push(Item::Paragraph(runs));
            // A link that goes on in the next paragraph has a space there.
            if let Some(link) = self.link.and_then(|link| self.page.links.get_mut(link))
                && !link.text.is_empty()
            {
                link.text.push(' ');
            }
        }
        let images = std::mem::take(&mut self.images);
        self.page.items.extend(images.into_iter().map(Item::Image));
    }

    /// Mail clients make a link of an address written in the text. So do we.
    fn with_written_links(&mut self, run: Run) -> Vec<Run> {
        if run.link.is_some() {
            return vec![run];
        }
        let mut runs = Vec::new();
        let mut add = |text: &str, link| {
            if !text.is_empty() {
                runs.push(Run {
                    text: text.to_owned(),
                    link,
                });
            }
        };
        let mut rest = run.text.as_str();
        while let Some((before, address, after)) = split_at_url(rest, is_in_url) {
            let address = clean(address);
            // The full stop at the end goes back to the text.
            let end = rest.len() - after.len();
            let start = before.len() + address.len();
            let punctuation = rest.get(start..end).unwrap_or("");
            add(before, None);
            let link = self.add_link(address);
            if let Some(link) = self.page.links.get_mut(link) {
                address.clone_into(&mut link.text);
            }
            add(address, Some(link));
            add(punctuation, None);
            rest = after;
        }
        add(rest, None);
        runs
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::html::each_token;

    /// One line per item. `[text>host]` is a link, `{host}` an image.
    fn drawn(page: &Page) -> Vec<String> {
        let run = |run: &Run| match run.link {
            Some(link) => {
                let host = page.links[link].target.as_ref().map(|it| it.host.as_str());
                format!("[{}>{}]", run.text, host.unwrap_or(""))
            }
            None => run.text.clone(),
        };
        page.items
            .iter()
            .map(|item| match item {
                Item::Paragraph(runs) => runs.iter().map(run).collect(),
                Item::Image(host) => format!("{{{host}}}"),
            })
            .collect()
    }

    fn html(html: &str) -> Vec<String> {
        let mut builder = PageBuilder::default();
        each_token(html, |token| builder.take(&token));
        drawn(&builder.finish())
    }

    fn text(text: &str) -> Vec<String> {
        let mut builder = PageBuilder::default();
        builder.read_text(text);
        drawn(&builder.finish())
    }

    #[test]
    fn paragraphs_and_lines() {
        assert_eq!(
            html(
                "<head><title>T</title><style>p{}</style><p> One\n <b>tw</b>o<div>Three<br>four<br><br>five</div>"
            ),
            ["One two", "Three\nfour", "five"]
        );
        assert_eq!(html("<table><tr><td>a<td>b<tr><td>c</table>"), ["a b", "c"]);
        assert_eq!(text("One\r\n  two \n \n\nthree"), ["One\n  two", "three"]);
    }

    #[test]
    fn links_keep_the_spaces_outside() {
        assert_eq!(
            html("At <a href='http://1.2.3.4'> www.<b>bank</b>.example </a> now"),
            ["At [www.bank.example>1.2.3.4] now"]
        );
        // The second `href` does nothing, and a link that opens no page is still a text.
        assert_eq!(
            html(
                "<a href='//a.example' href='//b.example'>x</a><a href='mailto:a@b.example'>y</a>"
            ),
            ["[x>a.example][y>]"]
        );
    }

    #[test]
    fn an_address_in_a_text_is_a_link() {
        assert_eq!(
            text("See (http://a.example/x), or www.b.example."),
            ["See ([http://a.example/x>a.example]), or [www.b.example>www.b.example]."]
        );
    }

    #[test]
    fn only_remote_images_have_a_place() {
        assert_eq!(
            html(
                "<img src=cid:x><img src='https://a.example/1'>Hi <img src='//b.example/2'>you\
                 <p><a href='//c.example'><img src='data:,' alt='Log in'></a>"
            ),
            ["{a.example}", "Hi you", "{b.example}", "[Log in>c.example]"]
        );
    }
}
