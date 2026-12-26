//! Cuts a message into its headers and its parts. A port of `email/feedparser.py`.
//!
//! Python builds a tree. We build a flat list in the order of `msg.walk()`: a container, then its
//! children. Nearly everything is a slice of the file, so nothing is copied.

use std::borrow::Cow;

use super::charset::Charsets;
use super::{Unreadable, params};
use crate::chars::is_space;

/// How many parts can be nested. Below, a part is not opened any more and becomes one file.
/// Python goes on to about 1,000, then fails.
const MAX_DEPTH: usize = 100;

#[derive(Debug, Clone, Copy)]
pub(super) struct RawHeader<'a> {
    pub name: &'a [u8],
    /// Line breaks of the folding included.
    pub value: &'a [u8],
}

/// `'a` is the name of a lifetime: a part borrows from the file, and cannot live longer than it.
#[derive(Debug)]
pub(super) struct Part<'a> {
    pub headers: Vec<RawHeader<'a>>,
    /// Before the transfer decoding. `None` for a container, whose children are the next parts.
    pub content: Option<Cow<'a, [u8]>>,
    /// Without a `Content-Type`. It is `message/rfc822` in a `multipart/digest`.
    default_type: &'static str,
}

impl<'a> Part<'a> {
    pub fn headers_named(&self, name: &str) -> impl Iterator<Item = &'a [u8]> {
        self.headers
            .iter()
            .filter(move |header| header.name.eq_ignore_ascii_case(name.as_bytes()))
            .map(|header| header.value)
    }

    /// The first one, like `msg.get(name)`.
    pub fn header(&self, name: &str) -> Option<&'a [u8]> {
        self.headers_named(name).next()
    }

    /// The type in lower case, without its parameters. An invalid one is `text/plain`.
    pub fn content_type(&self) -> String {
        let Some(value) = self.header("content-type") else {
            return self.default_type.to_owned();
        };
        let content_type = params::first_word(value);
        if content_type.matches('/').count() == 1 {
            content_type
        } else {
            "text/plain".to_owned()
        }
    }

    pub fn transfer_encoding(&self) -> String {
        let value = self.header("content-transfer-encoding").unwrap_or_default();
        super::strip(&params::readable(value)).to_lowercase()
    }

    pub fn is_attachment(&self) -> bool {
        self.header("content-disposition")
            .is_some_and(|value| params::first_word(value) == "attachment")
    }

    pub fn charset(&self, charsets: Charsets) -> Result<Option<String>, Unreadable> {
        let value = self.header("content-type");
        value.map_or(Ok(None), |value| params::charset(value, charsets))
    }

    fn boundary(&self, charsets: Charsets) -> Result<Option<Boundary>, Unreadable> {
        let value = self
            .header("content-type")
            .and_then(|value| params::get(value, "boundary"));
        let Some(value) = value else {
            return Ok(None);
        };
        let text = value.collapse(charsets)?;
        Ok(Some(Boundary::new(text.trim_end_matches(is_space))))
    }

    pub fn filename(&self, charsets: Charsets) -> Result<Option<String>, Unreadable> {
        let disposition = self.header("content-disposition");
        let name = match disposition.and_then(|value| params::get(value, "filename")) {
            Some(name) => Some(name),
            None => self
                .header("content-type")
                .and_then(|value| params::get(value, "name")),
        };
        let name = name.map(|name| name.collapse(charsets)).transpose()?;
        Ok(name.map(|name| super::strip(&name).to_owned()))
    }
}

/// The parts of a message, itself first.
pub(super) fn split(raw: &[u8], charsets: Charsets) -> Result<Vec<Part<'_>>, Unreadable> {
    let mut splitter = Splitter {
        charsets,
        rest: raw,
        pushed_back: None,
        stops: Vec::new(),
        parts: Vec::new(),
        last: 0,
    };
    splitter.read_message("text/plain", 0)?;
    Ok(splitter.parts)
}

/// A line where the part that we read ends, although the file goes on.
enum Stop {
    BlankLine,
    Boundary(Boundary),
}

impl Stop {
    fn is_at(&self, line: &[u8]) -> bool {
        match self {
            Self::BlankLine => is_line_break(line),
            Self::Boundary(boundary) => boundary.matches(line).is_some(),
        }
    }
}

/// `--` and the text of `boundary=`. `None` when no line can match.
#[derive(Clone)]
struct Boundary(Option<Vec<u8>>);

#[derive(PartialEq, Eq)]
enum Mark {
    /// `--b`: a part starts.
    Next,
    /// `--b--`: there is no other part.
    End,
}

impl Boundary {
    /// Python compares with lines where a byte above 127 is not a letter. So a boundary with an
    /// accent is never found.
    fn new(text: &str) -> Self {
        Self(text.is_ascii().then(|| [b"--", text.as_bytes()].concat()))
    }

    fn matches(&self, line: &[u8]) -> Option<Mark> {
        let after = line.strip_prefix(self.0.as_deref()?)?;
        let (mark, after) = match after.strip_prefix(b"--") {
            Some(after) => (Mark::End, after),
            None => (Mark::Next, after),
        };
        let spaces = after.iter().take_while(|byte| b" \t".contains(byte));
        let after = after.get(spaces.count()..)?;
        (after.is_empty() || is_line_break(after)).then_some(mark)
    }
}

/// A line of headers, and the file from this line on. A folded value is then one slice of the file.
struct Line<'a> {
    text: &'a [u8],
    onwards: &'a [u8],
}

struct Splitter<'a> {
    charsets: Charsets,
    rest: &'a [u8],
    /// A line that is read again before `rest`.
    pushed_back: Option<&'a [u8]>,
    /// One for each container that is open. The last one is the deepest.
    stops: Vec<Stop>,
    parts: Vec<Part<'a>>,
    /// The part that was touched last. The line break before a boundary is taken from it.
    last: usize,
}

impl<'a> Splitter<'a> {
    /// The next line, line break included. `None` at the end of the file or of the part.
    fn peek_line(&self) -> Option<&'a [u8]> {
        let line = match self.pushed_back {
            Some(line) => line,
            None => first_line(self.rest),
        };
        let stops = line.is_empty() || self.stops.iter().any(|stop| stop.is_at(line));
        (!stops).then_some(line)
    }

    fn next_line(&mut self) -> Option<&'a [u8]> {
        let line = self.peek_line()?;
        if self.pushed_back.take().is_none() {
            self.rest = self.rest.get(line.len()..).unwrap_or_default();
        }
        Some(line)
    }

    /// Everything up to the end of the part.
    fn read_all(&mut self) -> Cow<'a, [u8]> {
        let first = self.pushed_back.and_then(|_| self.next_line());
        let start = self.rest;
        while self.next_line().is_some() {}
        let content = taken(start, self.rest);
        match first {
            None => Cow::Borrowed(content),
            Some(first) => Cow::Owned([first, content].concat()),
        }
    }

    /// Reads a message or a part: the headers, then what the type asks for.
    fn read_message(&mut self, parent_type: &str, depth: usize) -> Result<(), Unreadable> {
        let number = self.parts.len();
        let headers = self.read_headers();
        self.parts.push(Part {
            headers,
            content: None,
            default_type: if parent_type == "multipart/digest" {
                "message/rfc822"
            } else {
                "text/plain"
            },
        });
        self.last = number;
        let Some(part) = self.parts.get(number) else {
            return Ok(());
        };
        let content_type = part.content_type();
        let main_type = content_type.split('/').next();
        let content = match main_type {
            _ if depth >= MAX_DEPTH => Some(self.read_all()),
            Some("message") if content_type == "message/delivery-status" => {
                self.read_status_blocks(depth)?;
                None
            }
            Some("message") => {
                self.read_message(&content_type, depth + 1)?;
                None
            }
            Some("multipart") => match part.boundary(self.charsets)? {
                Some(boundary) => self.read_multipart(number, &boundary, &content_type, depth)?,
                None => Some(self.read_all()),
            },
            _ => Some(self.read_all()),
        };
        if let Some(part) = self.parts.get_mut(number) {
            part.content = content;
        }
        Ok(())
    }

    /// Reads up to the blank line, or up to the first line that is not a header.
    fn read_headers(&mut self) -> Vec<RawHeader<'a>> {
        let mut lines = Vec::new();
        while let Some(line) = self.peek_line() {
            if is_header_line(line) {
                lines.push(Line {
                    text: line,
                    onwards: self.rest,
                });
                self.next_line();
                continue;
            }
            if starts_with_line_break(line) {
                self.next_line();
            }
            break;
        }
        self.parse_headers(&lines)
    }

    fn parse_headers(&mut self, lines: &[Line<'a>]) -> Vec<RawHeader<'a>> {
        let mut headers: Vec<RawHeader> = Vec::new();
        // Where the value of the open header starts, and its length. A line that we drop closes the
        // header, and its continuation lines are dropped too.
        let mut open: Option<(&'a [u8], usize)> = None;
        for (number, line) in lines.iter().enumerate() {
            if line.text.starts_with(b" ") || line.text.starts_with(b"\t") {
                if let (Some((start, length)), Some(header)) = (&mut open, headers.last_mut()) {
                    *length += line.text.len();
                    header.value = start.get(..*length).unwrap_or(start);
                }
                continue;
            }
            open = None;
            if line.text.starts_with(b"From ") {
                // The first line of an mbox file. At the end, it is rather the start of the body.
                if number > 0 && number + 1 == lines.len() {
                    self.pushed_back = Some(line.text);
                }
                continue;
            }
            let Some(colon) = line.text.iter().position(|byte| *byte == b':') else {
                continue;
            };
            if let Some((name, value)) = line.text.split_at_checked(colon)
                && !name.is_empty()
            {
                let start = line.onwards.get(colon + 1..).unwrap_or_default();
                let length = value.len() - 1; // Without the colon.
                let value = start.get(..length).unwrap_or(start);
                headers.push(RawHeader { name, value });
                open = Some((start, length));
            }
        }
        for header in &mut headers {
            header.value = trim_folding(header.value);
        }
        headers
    }

    /// `message/delivery-status`: blocks of headers with a blank line between them.
    fn read_status_blocks(&mut self, depth: usize) -> Result<(), Unreadable> {
        loop {
            self.stops.push(Stop::BlankLine);
            self.read_message("message/delivery-status", depth + 1)?;
            self.stops.pop();
            self.next_line();
            if self.peek_line().is_none() {
                return Ok(());
            }
        }
    }

    /// The content when no boundary was found, `None` when there are children.
    fn read_multipart(
        &mut self,
        number: usize,
        boundary: &Boundary,
        content_type: &str,
        depth: usize,
    ) -> Result<Option<Cow<'a, [u8]>>, Unreadable> {
        let pushed_back = self.pushed_back;
        let start = self.rest;
        let mut before_mark = self.rest;
        let mut has_children = false;
        while let Some(line) = self.next_line() {
            match boundary.matches(line) {
                Some(Mark::End) => break,
                Some(Mark::Next) => {
                    has_children = true;
                    self.read_child(number, boundary, content_type, depth)?;
                }
                None => before_mark = self.rest,
            }
        }
        let preamble = taken(start, before_mark);
        // What follows the end is for old mail readers. Nobody sees it.
        while self.next_line().is_some() {}
        Ok((!has_children).then(|| match pushed_back {
            Some(first) => Cow::Owned([first, preamble].concat()),
            None => Cow::Borrowed(preamble),
        }))
    }

    fn read_child(
        &mut self,
        parent: usize,
        boundary: &Boundary,
        parent_type: &str,
        depth: usize,
    ) -> Result<(), Unreadable> {
        // Several boundaries in a row count as one.
        while self
            .peek_line()
            .is_some_and(|line| boundary.matches(line).is_some())
        {
            self.next_line();
        }
        self.stops.push(Stop::Boundary(boundary.clone()));
        self.read_message(parent_type, depth + 1)?;
        self.stops.pop();
        // The line break before a boundary belongs to the boundary. Python forgets it when the last
        // part is a multipart that could not be cut.
        if let Some(last) = self.parts.get_mut(self.last)
            && !last.content_type().starts_with("multipart/")
            && let Some(content) = &mut last.content
        {
            remove_line_break(content);
        }
        self.last = parent;
        Ok(())
    }
}

/// `start` without what is left of it: the piece that was read in between.
fn taken<'a>(start: &'a [u8], rest: &[u8]) -> &'a [u8] {
    let length = start.len().saturating_sub(rest.len());
    start.get(..length).unwrap_or(start)
}

/// A line ends with `\r\n`, `\r` or `\n`, which stays in the line.
fn first_line(text: &[u8]) -> &[u8] {
    let Some(end) = text.iter().position(|byte| b"\r\n".contains(byte)) else {
        return text;
    };
    let after = text.get(end..).unwrap_or_default();
    let length = end + if after.starts_with(b"\r\n") { 2 } else { 1 };
    text.get(..length).unwrap_or(text)
}

fn is_line_break(line: &[u8]) -> bool {
    matches!(line, b"\r\n" | b"\r" | b"\n")
}

fn starts_with_line_break(line: &[u8]) -> bool {
    line.first().is_some_and(|byte| b"\r\n".contains(byte))
}

/// `^(From |[\041-\071\073-\176]*:|[\t ])` in Python: a name without a space, then a colon.
fn is_header_line(line: &[u8]) -> bool {
    if line.starts_with(b"From ") || line.starts_with(b" ") || line.starts_with(b"\t") {
        return true;
    }
    let after_name = line
        .iter()
        .find(|byte| !byte.is_ascii_graphic() || **byte == b':');
    after_name == Some(&b':')
}

/// Python strips `" \t\r\n"` on the left and only line breaks on the right.
fn trim_folding(value: &[u8]) -> &[u8] {
    let count = |it: &mut dyn Iterator<Item = &u8>, set: &[u8]| {
        it.take_while(|byte| set.contains(byte)).count()
    };
    let start = count(&mut value.iter(), b" \t\r\n");
    let value = value.get(start..).unwrap_or_default();
    let end = value.len() - count(&mut value.iter().rev(), b"\r\n");
    value.get(..end).unwrap_or(value)
}

fn remove_line_break(content: &mut Cow<[u8]>) {
    let breaks: [&[u8]; 3] = [b"\r\n", b"\r", b"\n"];
    let found = breaks.iter().find(|it| content.ends_with(it));
    let length = content.len() - found.map_or(0, |it| it.len());
    match content {
        Cow::Borrowed(slice) => *slice = slice.get(..length).unwrap_or(slice),
        Cow::Owned(vec) => vec.truncate(length),
    }
}
