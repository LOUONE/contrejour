//! Totals about a private mailbox: `contrejour-cli survey [--split] PATH...`.
//!
//! The mail belongs to the person who runs this. So the program writes numbers and words of its own
//! code, and nothing else: no subject, no address, no name of a file, not even in an error. The guide
//! is in `docs/your-own-mail.md`.

use std::collections::BTreeMap;
use std::ffi::OsString;
use std::fmt::{self, Display, Formatter};
use std::num::NonZero;
use std::path::PathBuf;
use std::sync::{Mutex, mpsc};
use std::thread;
use std::time::{Duration, Instant};

use contrejour_core::analyse::report;
use contrejour_core::model::Model;
use contrejour_core::parse::parse_email_with;
use contrejour_core::report::{Finding, Level, Report};
use contrejour_core::vocabulary::fnv1a_64;

use crate::decode_asian;
use crate::mailbox::each_message;

/// Inside the program, so that it runs from any folder.
const MODEL: &[u8] = include_bytes!("../../../artifact/model.json");
const VOCABULARY: &[u8] = include_bytes!("../../../artifact/vocab.bin");

const USAGE: &str = "usage: contrejour-cli survey [--split] PATH...
A path is a folder with .eml or .mbox files, or one such file.";

const LAST_WORD: &str = "
The level \"nothing\" means that no reason was found. It proves nothing about a message.
";

/// The whole answer, ready to print. An error is a sentence of ours: it gives the position of a path,
/// never its name.
pub fn run(arguments: impl Iterator<Item = OsString>) -> Result<String, String> {
    let mut split = false;
    let mut paths: Vec<PathBuf> = Vec::new();
    for argument in arguments {
        if argument == "--split" {
            split = true;
        } else if argument.to_string_lossy().starts_with("--") {
            return Err(USAGE.to_owned());
        } else {
            paths.push(argument.into());
        }
    }
    if paths.is_empty() {
        return Err(USAGE.to_owned());
    }
    for (place, path) in paths.iter().enumerate() {
        if std::fs::metadata(path).is_err() {
            return Err(format!("path number {} cannot be opened", place + 1));
        }
    }
    let model = Model::load(MODEL, VOCABULARY).map_err(|error| error.to_string())?;

    let Counts { all, halves } = count(&model, &paths);
    if all.read() + all.unreadable == 0 {
        return Err("there is no .eml or .mbox file there".to_owned());
    }
    let halves = if split {
        let [first, second] = &halves;
        format!("\nFIRST HALF OF THE SENDERS\n\n{first}\nSECOND HALF OF THE SENDERS\n\n{second}")
    } else {
        String::new()
    };
    Ok(format!(
        "ALL MESSAGES\n\ncould not be read:    {:>6}\n{all}{halves}{LAST_WORD}",
        all.unreadable
    ))
}

/// This thread reads the files, and one thread per core analyses the messages.
fn count(model: &Model, paths: &[PathBuf]) -> Counts {
    let threads = thread::available_parallelism().map_or(1, NonZero::get);
    // A short queue: the reader waits when it is full, so the mailbox never sits in the memory.
    let (sender, receiver) = mpsc::sync_channel::<Option<Vec<u8>>>(threads);
    let receiver = Mutex::new(receiver);
    let work = || {
        let mut counts = Counts::default();
        // The lock is only held to take one message. Without a sender left, `recv` is an error.
        while let Some(raw) = receiver.lock().ok().and_then(|queue| queue.recv().ok()) {
            counts.add(raw.and_then(|raw| read(model, &raw)));
        }
        counts
    };
    thread::scope(|scope| {
        let workers: Vec<_> = (0..threads).map(|_| scope.spawn(work)).collect();
        for path in paths {
            each_message(path, &mut |raw| {
                // It only fails when every worker is gone, and `join` says it below.
                let _ = sender.send(raw);
            });
        }
        drop(sender);
        let mut total = Counts::default();
        for worker in workers {
            match worker.join() {
                Ok(counts) => total.merge(counts),
                Err(panic) => std::panic::resume_unwind(panic),
            }
        }
        total
    })
}

#[derive(Default)]
struct Counts {
    all: Totals,
    halves: [Totals; 2],
}

impl Counts {
    fn add(&mut self, answer: Option<Answer>) {
        let Some(answer) = answer else {
            self.all.unreadable += 1;
            return;
        };
        let [first, second] = &mut self.halves;
        if answer.is_first_half { first } else { second }.add(&answer);
        self.all.add(&answer);
    }

    fn merge(&mut self, other: Self) {
        self.all.merge(other.all);
        for (mine, its) in self.halves.iter_mut().zip(other.halves) {
            mine.merge(its);
        }
    }
}

/// What we keep of one message.
struct Answer {
    report: Report,
    time: Duration,
    is_first_half: bool,
}

/// `None` when these bytes are not an email: they have no header at all.
fn read(model: &Model, raw: &[u8]) -> Option<Answer> {
    let clock = Instant::now();
    let email = parse_email_with(raw, decode_asian);
    if email.headers.is_empty() {
        return None;
    }
    let report = report(&email, model, raw);
    Some(Answer {
        report,
        time: clock.elapsed(),
        is_first_half: is_first_half(email.from_address.as_deref().unwrap_or("")),
    })
}

/// The same answer for the same sender, on any day and any machine. All the messages of one sender
/// look alike, so they must not be on both sides: a rule tuned on one half would know the other.
fn is_first_half(sender: &str) -> bool {
    // A bit from the middle: the last bits of this hash follow those of the text.
    (fnv1a_64(sender.to_lowercase().as_bytes()) >> 32) & 1 == 0
}

#[derive(Default)]
struct Totals {
    unreadable: usize,
    /// One for each message that was read.
    times: Vec<Duration>,
    alert: usize,
    doubt: usize,
    nothing: usize,
    /// For each kind: messages that have it, and pieces of evidence.
    kinds: BTreeMap<&'static str, (usize, usize)>,
}

impl Totals {
    fn read(&self) -> usize {
        self.times.len()
    }

    fn add(&mut self, answer: &Answer) {
        self.times.push(answer.time);
        *match answer.report.level {
            Level::Alert => &mut self.alert,
            Level::Doubt => &mut self.doubt,
            Level::Nothing => &mut self.nothing,
        } += 1;
        let mut here: BTreeMap<&'static str, usize> = BTreeMap::new();
        for piece in &answer.report.evidence {
            *here.entry(piece.finding.kind()).or_default() += 1;
        }
        for (kind, pieces) in here {
            let total = self.kinds.entry(kind).or_default();
            total.0 += 1;
            total.1 += pieces;
        }
    }

    fn merge(&mut self, other: Self) {
        self.unreadable += other.unreadable;
        self.times.extend(other.times);
        self.alert += other.alert;
        self.doubt += other.doubt;
        self.nothing += other.nothing;
        for (kind, (messages, pieces)) in other.kinds {
            let total = self.kinds.entry(kind).or_default();
            total.0 += messages;
            total.1 += pieces;
        }
    }
}

impl Display for Totals {
    fn fmt(&self, f: &mut Formatter<'_>) -> fmt::Result {
        let read = self.read();
        writeln!(f, "messages read:        {read:>6}")?;
        if read == 0 {
            return Ok(());
        }
        writeln!(
            f,
            "\n{:<20}{:>8}{:>9}   95% interval",
            "level", "messages", "share"
        )?;
        for (level, count) in [
            ("alert", self.alert),
            ("doubt", self.doubt),
            ("nothing", self.nothing),
        ] {
            let (low, high) = wilson(count, read);
            let share = percent(count, read);
            writeln!(
                f,
                "{level:<20}{count:>8}{share:>8.2}%   {low:.2}% to {high:.2}%"
            )?;
        }
        writeln!(
            f,
            "\n{:<20}{:>8}{:>9}{:>9}",
            "evidence", "messages", "share", "pieces"
        )?;
        for kind in Finding::KINDS {
            let (messages, pieces) = self.kinds.get(kind).copied().unwrap_or_default();
            let share = percent(messages, read);
            writeln!(f, "{kind:<20}{messages:>8}{share:>8.2}%{pieces:>9}")?;
        }
        let mut times = self.times.clone();
        times.sort_unstable();
        let at = |place: usize| times.get(place).map_or(0.0, |it| it.as_secs_f64() * 1e3);
        let (median, slowest) = (at(read / 2), at(read - 1));
        writeln!(
            f,
            "\ntime per message:     median {median:.1} ms, slowest {slowest:.1} ms"
        )
    }
}

/// A mailbox has far fewer than four billion messages, and `u32` fits in an `f64` without loss.
fn real(count: usize) -> f64 {
    f64::from(u32::try_from(count).unwrap_or(u32::MAX))
}

fn percent(part: usize, whole: usize) -> f64 {
    100.0 * real(part) / real(whole)
}

/// Wilson's interval at 95%, in percent. Unlike the usual one, it is right for rare events: 0 of 100
/// gives 0% to 3.7%, and not "0%, for sure".
fn wilson(part: usize, whole: usize) -> (f64, f64) {
    let z = 1.959_963_984_540_054_f64;
    let (n, share) = (real(whole), real(part) / real(whole));
    let scale = 1.0 + z * z / n;
    let centre = (share + z * z / (2.0 * n)) / scale;
    let half = z / scale * (share * (1.0 - share) / n + z * z / (4.0 * n * n)).sqrt();
    let bound = |value: f64| 100.0 * value.clamp(0.0, 1.0);
    (bound(centre - half), bound(centre + half))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn wilson_like_in_the_books() {
        for (part, whole, low, high) in [
            (0, 100, 0.0, 3.699),
            (10, 100, 5.523, 17.437),
            (100, 100, 96.301, 100.0),
        ] {
            let found = wilson(part, whole);
            let gap = (found.0 - low).abs().max((found.1 - high).abs());
            assert!(gap < 0.001, "{part} of {whole}: {found:?}");
        }
    }

    #[test]
    fn a_sender_stays_in_its_half_and_both_halves_have_some() {
        assert_eq!(
            is_first_half("Ana@A.example"),
            is_first_half("ana@a.example")
        );
        let first = (0..1000)
            .filter(|n| is_first_half(&format!("person{n}@a.example")))
            .count();
        assert!((400..600).contains(&first), "{first} of 1000");
    }
}
