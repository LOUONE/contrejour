//! The sheet of paper: the text of the email, cut to a size that a screen can show, with the ids of
//! the evidence on it.

use std::collections::HashSet;

use crate::email::Email;
use crate::evidence::{MAX_VALUE_CHARS, Marks, crop};
use crate::page::{Item, Page, Run};
use crate::report::{AttachedFile, Block, Evidence, ReplyTo, Segment, Sender, Sheet};

/// In characters, for all the blocks together.
pub const MAX_CHARS: usize = 20_000;
pub const MAX_BLOCKS: usize = 400;

/// For the subject, the name of the sender and the date.
pub const MAX_LINE_CHARS: usize = 500;

/// The files that the sheet lists.
pub const MAX_FILES: usize = 20;

/// The start of the page, within the limits.
pub(crate) struct Shown {
    pub items: Vec<Item>,
    /// The text of each item. An image has none.
    pub texts: Vec<String>,
    cut: bool,
}

/// Copies the page up to the limits. An image comes once per host.
pub(crate) fn cut(page: &Page) -> Shown {
    let mut shown = Shown {
        items: Vec::new(),
        texts: Vec::new(),
        cut: false,
    };
    let mut chars_left = MAX_CHARS;
    let mut hosts = HashSet::new();
    for item in &page.items {
        // `insert` returns false when the host was already there.
        if matches!(item, Item::Image(host) if !hosts.insert(host)) {
            continue;
        }
        if shown.items.len() == MAX_BLOCKS || chars_left == 0 {
            shown.cut = true;
            break;
        }
        let (item, text) = match item {
            Item::Image(host) => (Item::Image(host.clone()), String::new()),
            Item::Paragraph(runs) => {
                let (runs, is_whole) = first_chars(runs, &mut chars_left);
                shown.cut |= !is_whole;
                let text = runs.iter().map(|run| run.text.as_str()).collect();
                (Item::Paragraph(runs), text)
            }
        };
        shown.items.push(item);
        shown.texts.push(text);
    }
    shown
}

/// The runs that fit, and whether all of them did.
fn first_chars(runs: &[Run], chars_left: &mut usize) -> (Vec<Run>, bool) {
    let mut kept = Vec::new();
    for run in runs {
        if *chars_left == 0 {
            return (kept, false);
        }
        let text = crop(&run.text, *chars_left);
        *chars_left -= text.chars().count();
        kept.push(Run {
            text: text.to_owned(),
            link: run.link,
        });
        if text.len() < run.text.len() {
            return (kept, false);
        }
    }
    (kept, true)
}

/// Puts the ids of the evidence on the text.
pub(crate) fn write(
    email: &Email,
    page: &Page,
    shown: Shown,
    evidence: &[Evidence],
    marks: &Marks,
) -> Sheet {
    let writer = Writer {
        page,
        evidence,
        marks,
    };
    let mut paints: Vec<Vec<Option<usize>>> = shown
        .texts
        .iter()
        .map(|text| vec![None; text.len()])
        .collect();
    paint(&mut paints, marks);
    let blocks = shown
        .items
        .into_iter()
        .zip(&paints)
        .map(|(item, paint)| writer.block(item, paint))
        .collect();
    let from = email.from_address.as_deref().unwrap_or("");
    let name = email.from_name.as_deref().unwrap_or("");
    let date = email.date.as_deref().unwrap_or("");
    let is_long = |text: &str| crop(text, MAX_LINE_CHARS).len() < text.len();
    let line = |text: &str| crop(text, MAX_LINE_CHARS).to_owned();
    let (files, all_files) = writer.files(email);
    Sheet {
        from: Sender {
            name: line(name),
            host: crop(from.rsplit('@').next().unwrap_or(""), MAX_VALUE_CHARS).to_owned(),
            evidence: writer.id(marks.sender),
        },
        reply_to: writer.reply_to(email),
        subject: line(&email.subject),
        date: line(date),
        blocks,
        files,
        cut: shown.cut || !all_files || is_long(&email.subject) || is_long(name) || is_long(date),
    }
}

/// Colours each byte of each text with the evidence it belongs to, like a brush on paper.
///
/// Two passages may overlap. The most useful evidence is painted last, so it stays on top.
fn paint(paints: &mut [Vec<Option<usize>>], marks: &Marks) {
    let mut passages: Vec<_> = marks.passages.iter().collect();
    passages.sort_by_key(|(_, _, evidence)| std::cmp::Reverse(*evidence));
    for (place, range, evidence) in passages {
        let bytes = paints
            .get_mut(*place)
            .and_then(|paint| paint.get_mut(range.clone()));
        if let Some(bytes) = bytes {
            bytes.fill(Some(*evidence));
        }
    }
}

struct Writer<'a> {
    page: &'a Page,
    evidence: &'a [Evidence],
    marks: &'a Marks,
}

impl Writer<'_> {
    fn id(&self, place: Option<usize>) -> Option<String> {
        Some(self.evidence.get(place?)?.id.clone())
    }

    fn reply_to(&self, email: &Email) -> Option<ReplyTo> {
        let address = email.reply_to.as_deref()?;
        (email.from_address.as_deref() != Some(address)).then(|| ReplyTo {
            address: crop(address, MAX_VALUE_CHARS).to_owned(),
            evidence: self.id(self.marks.reply),
        })
    }

    /// The first files, and whether they are all there with their whole names.
    fn files(&self, email: &Email) -> (Vec<AttachedFile>, bool) {
        let name = |place: usize| {
            let file = email.attachments.get(place);
            file.and_then(|it| it.filename.as_deref()).unwrap_or("")
        };
        let count = email.attachments.len().min(MAX_FILES);
        let files = (0..count).map(|place| AttachedFile {
            name: crop(name(place), MAX_VALUE_CHARS).to_owned(),
            evidence: self.id(self.marks.files.get(place).copied().flatten()),
        });
        let is_whole = |place| crop(name(place), MAX_VALUE_CHARS).len() == name(place).len();
        (
            files.collect(),
            count == email.attachments.len() && (0..count).all(is_whole),
        )
    }

    fn block(&self, item: Item, paint: &[Option<usize>]) -> Block {
        match item {
            Item::Image(host) => Block::Image {
                evidence: self.id(self.marks.images.get(&host).copied()),
                host: crop(&host, MAX_VALUE_CHARS).to_owned(),
            },
            Item::Paragraph(runs) => {
                let mut segments = Vec::new();
                let mut paint = paint;
                for run in runs {
                    let (own, others) = paint
                        .split_at_checked(run.text.len())
                        .unwrap_or((paint, &[]));
                    paint = others;
                    match run.link {
                        Some(link) => segments.push(self.link(run.text, link, own)),
                        None => self.text(&run.text, own, &mut segments),
                    }
                }
                Block::Paragraph { segments }
            }
        }
    }

    /// A link stays in one piece. What it opens matters more than the words in it.
    fn link(&self, text: String, link: usize, paint: &[Option<usize>]) -> Segment {
        let target = self.page.links.get(link).and_then(|it| it.target.as_ref());
        let own = self.marks.links.get(link).copied().flatten();
        let in_text = || paint.iter().flatten().min().copied();
        Segment {
            text,
            leads_to: target.map(|it| crop(&it.host, MAX_VALUE_CHARS).to_owned()),
            evidence: self.id(own.or_else(in_text)),
        }
    }

    /// Cuts a text where its colour changes.
    fn text(&self, text: &str, paint: &[Option<usize>], segments: &mut Vec<Segment>) {
        let mut start = 0;
        for bytes in paint.chunk_by(|one, next| one == next) {
            let end = start + bytes.len();
            segments.push(Segment {
                text: text.get(start..end).unwrap_or("").to_owned(),
                leads_to: None,
                evidence: self.id(bytes.first().copied().flatten()),
            });
            start = end;
        }
    }
}
