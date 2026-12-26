//! Names and addresses: `Alice <alice@example.org>, bob@example.org`.
//!
//! A port of `email/_parseaddr.py` and of `getaddresses` in `email/utils.py`. When Python does not
//! find as many addresses as there are commas, it gives none at all.

use super::Unreadable;

/// Python stops after about 1,000 calls inside each other, and a comment inside a comment is two of
/// them. Nobody writes such a header, but a hostile one must not fill the stack.
const MAX_CALLS: usize = 980;

const SPACES: &str = " \t\r\n";
/// Where a word of a name ends. An address also ends at a dot.
const PHRASE_ENDS: &str = "()<>@,:;\"[] \t\r\n";

/// (name, address) for each address of these headers. Both are empty for one that is broken.
pub(super) fn get_addresses(mut values: Vec<String>) -> Result<Vec<(String, String)>, Unreadable> {
    for value in &mut values {
        if !has_balanced_parentheses(value) {
            "('', '')".clone_into(value);
        }
    }
    let mut reader = Reader {
        field: values.join(", ").chars().collect(),
        position: 0,
        comments: Vec::new(),
    };
    let mut found = reader.addresses()?;
    let commas = |value: &String| without_quoted(value).matches(',').count();
    let expected: usize = values.iter().map(|value| 1 + commas(value)).sum();
    if found.len() != expected {
        return Ok(Vec::new());
    }
    // A `[` that is left means that the domain was not read to its end.
    found.retain(|(_, address)| !address.contains('['));
    Ok(found)
}

/// Is this character behind a backslash? Goes through a text and says it for each one.
fn with_escapes(text: &str) -> impl Iterator<Item = (usize, char, bool)> {
    let mut is_escaped = false;
    text.char_indices().map(move |(at, c)| {
        let was_escaped = is_escaped;
        is_escaped = c == '\\' && !was_escaped;
        (at, c, was_escaped)
    })
}

/// The text without what is between double quotes.
fn without_quoted(text: &str) -> String {
    let mut out = String::new();
    let mut start = 0;
    let mut open = None;
    for (at, c, is_escaped) in with_escapes(text) {
        if c != '"' || is_escaped {
            continue;
        }
        match open.take() {
            None => open = Some(at),
            Some(open) => {
                out.push_str(text.get(start..open).unwrap_or_default());
                start = at + 1;
            }
        }
    }
    out.push_str(text.get(start..).unwrap_or_default());
    out
}

fn has_balanced_parentheses(text: &str) -> bool {
    let text = without_quoted(text);
    let mut open: usize = 0;
    for (_, c, is_escaped) in with_escapes(&text) {
        match c {
            '(' if !is_escaped => open += 1,
            ')' if !is_escaped => match open.checked_sub(1) {
                Some(left) => open = left,
                None => return false,
            },
            _ => {}
        }
    }
    open == 0
}

/// `AddrlistClass` in Python. It goes forward in the field, one character at a time.
struct Reader {
    field: Vec<char>,
    position: usize,
    /// What is between parentheses in the address that we read.
    comments: Vec<String>,
}

impl Reader {
    fn here(&self) -> Option<char> {
        self.field.get(self.position).copied()
    }

    /// Goes one character further if this one is `wanted`.
    fn skip(&mut self, wanted: char) -> bool {
        let is_there = self.here() == Some(wanted);
        self.position += usize::from(is_there);
        is_there
    }

    fn addresses(&mut self) -> Result<Vec<(String, String)>, Unreadable> {
        let mut found = Vec::new();
        while self.here().is_some() {
            let before = found.len();
            self.address(&mut found, 0)?;
            if found.len() == before {
                found.push((String::new(), String::new()));
            }
        }
        Ok(found)
    }

    /// Reads one address, or a group: `friends: a@example.org, b@example.org;`.
    fn address(
        &mut self,
        found: &mut Vec<(String, String)>,
        calls: usize,
    ) -> Result<(), Unreadable> {
        if calls > MAX_CALLS {
            return Err(Unreadable);
        }
        self.comments.clear();
        self.spaces()?;
        let start = self.position;
        let phrases = self.phrases()?;
        self.spaces()?;
        match self.here() {
            Some('.' | '@') => {
                // It was an address and not a name, so we read it again. The comments in it are now
                // there twice, as in Python.
                self.position = start;
                let address = self.address_spec()?;
                found.push((self.comments.join(" "), address));
            }
            Some(':') => {
                self.position += 1;
                while self.here().is_some() {
                    self.spaces()?;
                    if self.skip(';') {
                        break;
                    }
                    self.address(found, calls + 1)?;
                }
            }
            Some('<') => {
                let address = self.route_address()?;
                let mut name = phrases.join(" ");
                if !self.comments.is_empty() {
                    name = format!("{name} ({})", self.comments.join(" "));
                }
                found.push((name, address));
            }
            here => {
                if let Some(first) = phrases.into_iter().next() {
                    found.push((self.comments.join(" "), first));
                } else if here.is_some() {
                    self.position += 1;
                }
            }
        }
        self.spaces()?;
        self.skip(',');
        Ok(())
    }

    /// Between `<` and `>`. An old route, `@a,@b:`, is skipped.
    fn route_address(&mut self) -> Result<String, Unreadable> {
        self.position += 1;
        self.spaces()?;
        while let Some(here) = self.here() {
            match here {
                '>' => {
                    self.position += 1;
                    break;
                }
                '@' => {
                    self.position += 1;
                    self.spaces()?;
                    if self.here().is_some() {
                        self.domain()?;
                    }
                }
                ':' => self.position += 1,
                _ => {
                    let address = self.address_spec()?;
                    self.position += 1;
                    return Ok(address);
                }
            }
            self.spaces()?;
        }
        Ok(String::new())
    }

    /// `alice@example.org`, with the spaces and comments that the old rules allow.
    fn address_spec(&mut self) -> Result<String, Unreadable> {
        let mut pieces: Vec<String> = Vec::new();
        self.spaces()?;
        while let Some(here) = self.here() {
            let mut keeps_spaces = true;
            match here {
                '.' => {
                    pop_blank(&mut pieces);
                    pieces.push(".".to_owned());
                    self.position += 1;
                    keeps_spaces = false;
                }
                '"' => {
                    let text = self.quoted()?;
                    let text = text.replace('\\', "\\\\").replace('"', "\\\"");
                    pieces.push(format!("\"{text}\""));
                }
                _ if PHRASE_ENDS.contains(here) => {
                    pop_blank(&mut pieces);
                    break;
                }
                _ => pieces.push(self.word(true)),
            }
            let spaces = self.spaces()?;
            if keeps_spaces && !spaces.is_empty() {
                pieces.push(spaces);
            }
        }
        if !self.skip('@') {
            return Ok(pieces.concat());
        }
        self.spaces()?;
        let domain = self.domain()?;
        if domain.is_empty() {
            return Ok(String::new());
        }
        Ok(format!("{}@{domain}", pieces.concat()))
    }

    fn domain(&mut self) -> Result<String, Unreadable> {
        let mut out = String::new();
        while let Some(here) = self.here() {
            match here {
                ' ' | '\t' => self.position += 1,
                '(' => self.comment()?,
                '[' => {
                    out.push('[');
                    self.delimited(&mut out, ']', 0)?;
                    out.push(']');
                }
                '.' => {
                    self.position += 1;
                    out.push('.');
                }
                // `a@evil.example@bank.example` has no address, rather than the wrong one.
                '@' => return Ok(String::new()),
                _ if PHRASE_ENDS.contains(here) => break,
                _ => out.push_str(&self.word(true)),
            }
        }
        Ok(out)
    }

    /// Words of a name, and texts between quotes.
    fn phrases(&mut self) -> Result<Vec<String>, Unreadable> {
        let mut found = Vec::new();
        while let Some(here) = self.here() {
            match here {
                '"' => found.push(self.quoted()?),
                '(' => self.comment()?,
                _ if SPACES.contains(here) => self.position += 1,
                _ if PHRASE_ENDS.contains(here) => break,
                _ => found.push(self.word(false)),
            }
        }
        Ok(found)
    }

    fn word(&mut self, ends_at_dot: bool) -> String {
        let rest = self.field.get(self.position..).unwrap_or_default();
        let is_end = |c: char| PHRASE_ENDS.contains(c) || (ends_at_dot && c == '.');
        let word: String = rest.iter().take_while(|c| !is_end(**c)).collect();
        self.position += word.chars().count();
        word
    }

    /// Skips spaces and comments. Gives the spaces, without the line breaks.
    fn spaces(&mut self) -> Result<String, Unreadable> {
        let mut spaces = String::new();
        while let Some(here) = self.here() {
            match here {
                '(' => self.comment()?,
                '\r' | '\n' => self.position += 1,
                ' ' | '\t' => {
                    spaces.push(here);
                    self.position += 1;
                }
                _ => break,
            }
        }
        Ok(spaces)
    }

    fn comment(&mut self) -> Result<(), Unreadable> {
        let mut text = String::new();
        self.delimited(&mut text, ')', 0)?;
        self.comments.push(text);
        Ok(())
    }

    fn quoted(&mut self) -> Result<String, Unreadable> {
        let mut text = String::new();
        self.delimited(&mut text, '"', 0)?;
        Ok(text)
    }

    /// Reads from the character that opens to `end`. Only a comment can hold a comment.
    fn delimited(&mut self, out: &mut String, end: char, calls: usize) -> Result<(), Unreadable> {
        if calls > MAX_CALLS {
            return Err(Unreadable);
        }
        self.position += 1;
        while let Some(here) = self.here() {
            if here == '(' && end == ')' {
                self.delimited(out, end, calls + 2)?;
                continue;
            }
            self.position += 1;
            match here {
                '\\' => {
                    // The next character counts as it is.
                    out.extend(self.here());
                    self.position += 1;
                }
                '\r' => break,
                _ if here == end => break,
                _ => out.push(here),
            }
        }
        Ok(())
    }
}

fn pop_blank(pieces: &mut Vec<String>) {
    pieces.pop_if(|last| super::strip(last).is_empty());
}
