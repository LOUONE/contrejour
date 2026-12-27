//! Finds the messages of a private mailbox: `.eml` files in folders, and `.mbox` files.
//!
//! No error here names a file or quotes a line. The caller only learns that something could not be
//! read.

use std::ffi::OsStr;
use std::fs::{self, File};
use std::io::{self, BufRead, BufReader, Read};
use std::path::{Path, PathBuf};

/// The page refuses a larger file too.
const MAX_BYTES: usize = 25_000_000;

/// How much of a line is read at once. A file without any line end must not fill the memory.
const MAX_PIECE: u64 = 1 << 16;

/// Calls `found` with the bytes of each message, or with `None` for one that cannot be read.
///
/// `path` is a folder, read with all its folders, or one file. Links to other places are not followed,
/// so a folder that holds a link to itself does no harm.
pub fn each_message(path: &Path, found: &mut impl FnMut(Option<Vec<u8>>)) {
    let mut waiting: Vec<PathBuf> = vec![path.to_owned()];
    let mut is_named_by_the_user = true;
    while let Some(path) = waiting.pop() {
        let is_named = std::mem::take(&mut is_named_by_the_user);
        let kind = if is_named {
            fs::metadata(&path)
        } else {
            fs::symlink_metadata(&path)
        };
        let result = match kind {
            Ok(kind) if kind.is_dir() => files_in(&path).map(|files| waiting.extend(files)),
            Ok(kind) if kind.is_file() && has_extension(&path, "eml") => {
                read_file(&path).map(&mut *found)
            }
            Ok(kind) if kind.is_file() && has_extension(&path, "mbox") => {
                File::open(&path).and_then(|file| read_mbox(BufReader::new(file), found))
            }
            Ok(_) => Ok(()),
            Err(error) => Err(error),
        };
        if result.is_err() {
            found(None);
        }
    }
}

fn has_extension(path: &Path, expected: &str) -> bool {
    path.extension()
        .and_then(OsStr::to_str)
        .is_some_and(|it| it.eq_ignore_ascii_case(expected))
}

fn files_in(folder: &Path) -> io::Result<Vec<PathBuf>> {
    fs::read_dir(folder)?
        .map(|entry| entry.map(|entry| entry.path()))
        .collect()
}

fn read_file(path: &Path) -> io::Result<Option<Vec<u8>>> {
    let mut raw = Vec::new();
    let limit = MAX_BYTES as u64 + 1;
    File::open(path)?.take(limit).read_to_end(&mut raw)?;
    Ok(Some(raw).filter(|raw| raw.len() <= MAX_BYTES))
}

/// An mbox is a list of messages, each one after a line like `From ana@a.example Thu Oct 29 ...`.
///
/// It is read piece by piece, because an export of a whole mailbox may be larger than the memory.
pub fn read_mbox(
    mut input: impl BufRead,
    found: &mut impl FnMut(Option<Vec<u8>>),
) -> io::Result<()> {
    let mut message = Message::default();
    let mut piece = Vec::new();
    let (mut starts_a_line, mut after_empty_line) = (true, true);
    loop {
        piece.clear();
        if (&mut input).take(MAX_PIECE).read_until(b'\n', &mut piece)? == 0 {
            break;
        }
        if starts_a_line && after_empty_line && is_separator(&piece) {
            std::mem::take(&mut message).end(found);
        } else if starts_a_line && is_quoted(&piece) {
            message.push(piece.get(1..).unwrap_or(&[]));
        } else {
            message.push(&piece);
        }
        after_empty_line = starts_a_line && matches!(&*piece, b"\n" | b"\r\n");
        starts_a_line = piece.ends_with(b"\n");
    }
    message.end(found);
    Ok(())
}

#[derive(Default)]
struct Message {
    raw: Vec<u8>,
    is_too_large: bool,
}

impl Message {
    fn push(&mut self, piece: &[u8]) {
        if self.raw.len() + piece.len() > MAX_BYTES {
            self.is_too_large = true;
        } else {
            self.raw.extend(piece);
        }
    }

    /// What stands before the first separator is empty in a correct file, and is not a message.
    fn end(self, found: &mut impl FnMut(Option<Vec<u8>>)) {
        if self.is_too_large || !self.raw.iter().all(u8::is_ascii_whitespace) {
            found((!self.is_too_large).then_some(self.raw));
        }
    }
}

/// `From `, then somewhere a day and a month. Programs forget to quote a sentence that starts with
/// "From", so the word alone is not enough.
fn is_separator(line: &[u8]) -> bool {
    const DAYS: [&[u8]; 7] = [b"Mon", b"Tue", b"Wed", b"Thu", b"Fri", b"Sat", b"Sun"];
    const MONTHS: [&[u8]; 12] = [
        b"Jan", b"Feb", b"Mar", b"Apr", b"May", b"Jun", b"Jul", b"Aug", b"Sep", b"Oct", b"Nov",
        b"Dec",
    ];
    let words: Vec<&[u8]> = line
        .split(u8::is_ascii_whitespace)
        .filter(|word| !word.is_empty())
        .collect();
    line.starts_with(b"From ")
        && words.windows(2).any(
            |pair| matches!(pair, [day, month] if DAYS.contains(day) && MONTHS.contains(month)),
        )
}

/// `>From` at the start of a line stands for `From`, and `>>From` for `>From`.
fn is_quoted(line: &[u8]) -> bool {
    let quotes = line.iter().take_while(|byte| **byte == b'>').count();
    quotes > 0
        && line
            .get(quotes..)
            .is_some_and(|rest| rest.starts_with(b"From "))
}

#[cfg(test)]
mod tests {
    use super::*;

    fn messages(mbox: &[u8]) -> Vec<Option<String>> {
        let mut found = Vec::new();
        read_mbox(mbox, &mut |raw| {
            found.push(raw.map(|raw| String::from_utf8(raw).unwrap()));
        })
        .unwrap();
        found
    }

    #[test]
    fn an_mbox_is_cut_at_its_separators() {
        let mbox = b"From 1795@xxx Thu Oct 29 10:00:00 +0000 2026\r\nSubject: one\r\n\r\n\
            From Monday on, we are closed.\r\n>From here\r\n>>From there\r\n\r\n\
            From ana@a.example Fri Oct 30 10:00:00 2026\nSubject: two\n\nHello\n\
            From ben@a.example Fri Oct 30 10:00:00 2026\n";
        let text = |text: &str| Some(text.to_owned());
        assert_eq!(
            messages(mbox),
            [
                text(
                    "Subject: one\r\n\r\nFrom Monday on, we are closed.\r\nFrom here\r\n\
                     >From there\r\n\r\n"
                ),
                // Without an empty line before it, the last line is text.
                text("Subject: two\n\nHello\nFrom ben@a.example Fri Oct 30 10:00:00 2026\n"),
            ]
        );
        assert_eq!(messages(b""), []);
        assert_eq!(messages(b"\n\n"), []);
    }

    #[test]
    fn a_message_that_is_too_large_is_left_out() {
        let separator = "From a@a.example Thu Oct 29 10:00:00 2026\n";
        let large = "x".repeat(MAX_BYTES + 1);
        let mbox = format!("{separator}{large}\n\n{separator}Subject: small\n");
        assert_eq!(
            messages(mbox.as_bytes()),
            [None, Some("Subject: small\n".to_owned())]
        );
    }
}
