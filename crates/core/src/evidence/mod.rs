//! The facts that a person can check, with the passages they are about.
//!
//! The features copy mailguard, mistakes included. The evidence is stricter, it reads links like a
//! browser, and it never changes a feature. The spec is in `docs/plan/phase-3-evidence.md`, and
//! `docs/adr/0005-the-verdict-needs-evidence.md` changed three points of it.

mod brands;
pub mod browser;
mod files;
mod known;
mod language;
mod wording;

use std::collections::HashMap;
use std::ops::Range;

use crate::email::Email;
use crate::headers::{differs, domain_of};
use crate::model::{Explanation, Model};
use crate::page::{Link, Page};
use crate::psl::registrable_domain;
use crate::report::{Evidence, Finding, Strength};

/// An email with a thousand links to a thousand servers must not give a thousand lines.
pub const MAX_PER_KIND: usize = 5;

/// The longest value that a finding carries, in characters. A host has 253 at most.
pub const MAX_VALUE_CHARS: usize = 253;

/// The longest text of a link that a finding repeats.
const MAX_SHOWN_CHARS: usize = 80;

/// Which piece of evidence each part of the sheet is about. The numbers are places in the list.
#[derive(Debug, Default)]
pub(crate) struct Marks {
    pub sender: Option<usize>,
    pub reply: Option<usize>,
    /// For each attached file.
    pub files: Vec<Option<usize>>,
    /// For each link of the page.
    pub links: Vec<Option<usize>>,
    /// By host.
    pub images: HashMap<String, usize>,
    /// The paragraph, the bytes of its text, the evidence.
    pub passages: Vec<(usize, Range<usize>, usize)>,
}

/// All the evidence, the most useful first, and what it is about.
///
/// `texts` holds the text of each block of the sheet. The links are those of the whole page, even
/// after the end of the sheet: the reader can still click them.
pub(crate) fn collect(
    email: &Email,
    page: &Page,
    texts: &[&str],
    judged: Option<(&Model, &Explanation)>,
) -> (Vec<Evidence>, Marks) {
    let mut collector = Collector::default();
    collector.marks.links = vec![None; page.links.len()];
    let mut wording: Vec<(Option<usize>, Range<usize>, Finding)> = Vec::new();
    for (place, text) in texts.iter().enumerate() {
        let found = wording::find(text).into_iter();
        wording.extend(found.map(|(range, finding)| (Some(place), range, finding)));
    }
    // The subject is a visible text too, but the sheet has no segment for it.
    let subject = wording::find(&email.subject).into_iter();
    wording.extend(subject.map(|(range, finding)| (None, range, finding)));
    let (secrets, deadlines): (Vec<_>, Vec<_>) = wording
        .into_iter()
        .partition(|(_, _, finding)| matches!(finding, Finding::AsksSecrets { .. }));

    // The order of these calls is the order of the list.
    collector.sender(email);
    collector.links(&page.links, |link| link_to_ip(link, Strength::Strong));
    collector.links(&page.links, link_with_decoy);
    collector.files(email);
    // After the strong ones: the first of the list explains the verdict.
    collector.links(&page.links, |link| link_to_ip(link, Strength::Weak));
    collector.links(&page.links, link_elsewhere);
    if says_dmarc_fail(email) {
        collector.add(Finding::UnverifiedSender);
    }
    collector.wording(secrets);
    collector.wording(deadlines);
    collector.reply(email);
    if let Some((model, explanation)) = judged {
        collector.known_wording(model, explanation, texts);
    }
    collector.images(page);
    (collector.evidence, collector.marks)
}

#[derive(Default)]
struct Collector {
    evidence: Vec<Evidence>,
    marks: Marks,
}

impl Collector {
    /// The place of the finding in the list. `None` when there are already enough of its kind.
    fn add(&mut self, finding: Finding) -> Option<usize> {
        let kind = finding.kind();
        let mut same_kind = 0;
        for (place, known) in self.evidence.iter().enumerate() {
            if is_same_fact(&known.finding, &finding) {
                return Some(place);
            }
            same_kind += usize::from(known.finding.kind() == kind);
        }
        if same_kind >= MAX_PER_KIND {
            return None;
        }
        self.evidence.push(Evidence {
            id: format!("{kind}-{}", same_kind + 1),
            strength: finding.strength(),
            finding,
        });
        Some(self.evidence.len() - 1)
    }

    fn sender(&mut self, email: &Email) {
        let (Some(name), Some(address)) = (&email.from_name, &email.from_address) else {
            return;
        };
        if let Some(brand) = brands::borrowed_brand(name, address) {
            self.marks.sender = self.add(Finding::BrandMismatch {
                brand: brand.to_owned(),
                address: crop(address, MAX_VALUE_CHARS).to_owned(),
            });
        }
    }

    /// `read` says what is wrong with one link. A segment carries one id, so the first kind keeps it.
    fn links(&mut self, links: &[Link], read: fn(&Link) -> Option<Finding>) {
        for (place, link) in links.iter().enumerate() {
            let id = read(link).and_then(|finding| self.add(finding));
            if let Some(mark) = self.marks.links.get_mut(place) {
                *mark = mark.or(id);
            }
        }
    }

    fn files(&mut self, email: &Email) {
        for file in &email.attachments {
            let id = files::disguise(file).and_then(|(shown, real)| {
                let name = file.filename.as_deref().unwrap_or("");
                self.add(Finding::DisguisedFile {
                    name: crop(name, MAX_VALUE_CHARS).to_owned(),
                    shown: crop(&shown, MAX_SHOWN_CHARS).to_owned(),
                    real,
                })
            });
            self.marks.files.push(id);
        }
    }

    fn wording(&mut self, found: Vec<(Option<usize>, Range<usize>, Finding)>) {
        for (place, range, finding) in found {
            if let (Some(id), Some(place)) = (self.add(finding), place) {
                self.marks.passages.push((place, range, id));
            }
        }
    }

    fn reply(&mut self, email: &Email) {
        let Some(reply) = email.reply_to.as_deref() else {
            return;
        };
        let sender = email.from_address.as_deref().and_then(domain_of);
        if differs(domain_of(reply).as_deref(), sender.as_deref()) {
            self.marks.reply = self.add(Finding::ReplyElsewhere {
                address: crop(reply, MAX_VALUE_CHARS).to_owned(),
            });
        }
    }

    /// One piece of evidence, however many passages it has. The model learnt English only, so its
    /// words say nothing about a text in another language.
    fn known_wording(&mut self, model: &Model, explanation: &Explanation, texts: &[&str]) {
        if !explanation.flagged.one_percent
            || !known::words_push_up(model, explanation)
            || !language::is_english(texts)
        {
            return;
        }
        if let Some(id) = self.add(Finding::KnownWording) {
            let passages = known::passages(model, explanation, texts);
            let passages = passages
                .into_iter()
                .map(|(place, range)| (place, range, id));
            self.marks.passages.extend(passages);
        }
    }

    fn images(&mut self, page: &Page) {
        for host in page.image_hosts() {
            let id = self.add(Finding::RemoteImage {
                host: crop(host, MAX_VALUE_CHARS).to_owned(),
            });
            if let Some(id) = id {
                self.marks.images.insert(host.to_owned(), id);
            }
        }
    }
}

/// Ten links to one server are one fact, even when their texts differ.
fn is_same_fact(one: &Finding, other: &Finding) -> bool {
    match (one, other) {
        (Finding::LinkToIp { host: one, .. }, Finding::LinkToIp { host: other, .. })
        | (Finding::LinkWithDecoy { host: one, .. }, Finding::LinkWithDecoy { host: other, .. }) => {
            one == other
        }
        _ => one == other,
    }
}

/// Only the links of one strength. If one link to a server hides it and another one shows it, the first
/// call finds the strong fact, and the second one adds nothing.
fn link_to_ip(link: &Link, strength: Strength) -> Option<Finding> {
    let target = link.target.as_ref().filter(|target| target.is_ip)?;
    let shown = shown_domain(&link.text)
        .unwrap_or_else(|| crop(link.text.trim(), MAX_SHOWN_CHARS).to_owned());
    let finding = Finding::LinkToIp {
        shown,
        host: target.host.clone(),
    };
    (finding.strength() == strength).then_some(finding)
}

fn link_with_decoy(link: &Link) -> Option<Finding> {
    let target = link.target.as_ref()?;
    let decoy = browser::domain_shown_in(&target.user)?;
    Some(Finding::LinkWithDecoy {
        decoy: crop(&decoy, MAX_VALUE_CHARS).to_owned(),
        host: crop(&target.host, MAX_VALUE_CHARS).to_owned(),
    })
}

/// An IP address is left to `link_to_ip`, which says more.
fn link_elsewhere(link: &Link) -> Option<Finding> {
    let target = link.target.as_ref().filter(|target| !target.is_ip)?;
    let shown = shown_domain(&link.text)?;
    let real = registrable_domain(&target.host).unwrap_or_else(|| target.host.clone());
    (shown != real).then(|| Finding::LinkElsewhere {
        shown: crop(&shown, MAX_VALUE_CHARS).to_owned(),
        host: crop(&target.host, MAX_VALUE_CHARS).to_owned(),
    })
}

/// `www.bank.example/help` shows `bank.example`.
fn shown_domain(text: &str) -> Option<String> {
    let host = browser::domain_shown_in(text)?;
    Some(registrable_domain(&host).unwrap_or(host))
}

/// The server that received the email writes its header above the others, so only the first one
/// counts. Anyone can write such a header: it accuses, and never reassures.
fn says_dmarc_fail(email: &Email) -> bool {
    let first = email
        .headers
        .iter()
        .find(|header| header.name.eq_ignore_ascii_case("Authentication-Results"));
    first.is_some_and(|header| {
        // The first piece is the name of the server.
        without_comments(&header.value)
            .split(';')
            .skip(1)
            .any(is_dmarc_fail)
    })
}

/// `dmarc=fail`, then the end or a space.
fn is_dmarc_fail(result: &str) -> bool {
    let Some((method, rest)) = result.split_once('=') else {
        return false;
    };
    let value = rest.split_whitespace().next().unwrap_or("");
    method.trim().eq_ignore_ascii_case("dmarc") && value.eq_ignore_ascii_case("fail")
}

/// Comments are between parentheses, and may hold other parentheses.
fn without_comments(value: &str) -> String {
    let mut depth = 0_usize;
    let mut out = String::new();
    for c in value.chars() {
        match c {
            '(' => depth += 1,
            ')' if depth > 0 => {
                depth -= 1;
                out.push(' ');
            }
            _ if depth == 0 => out.push(c),
            _ => {}
        }
    }
    out
}

/// `text[:length]` in Python: it counts characters, not bytes.
pub(crate) fn crop(text: &str, length: usize) -> &str {
    match text.char_indices().nth(length) {
        Some((end, _)) => text.get(..end).unwrap_or(text),
        None => text,
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::email::Header;

    #[test]
    fn only_the_first_result_of_dmarc_counts() {
        let says = |values: &[&str]| {
            let header = |value: &&str| Header {
                name: "authentication-results".to_owned(),
                value: (*value).to_owned(),
            };
            says_dmarc_fail(&Email {
                headers: values.iter().map(header).collect(),
                ..Email::default()
            })
        };
        assert!(says(&[
            "mx.example; spf=pass; dmarc=fail (p=NONE) header.from=a.example"
        ]));
        assert!(says(&["mx.example;\r\n DMARC = Fail"]));
        assert!(!says(&[
            "mx.example; dmarc=pass (was dmarc=fail; dmarc=fail)"
        ]));
        assert!(!says(&["mx.example; spf=fail; dmarc=failure"]));
        assert!(!says(&["mx.example; dmarc=pass", "mx.example; dmarc=fail"]));
        assert!(!says(&["dmarc=fail"]));
        assert!(!says(&[]));
    }
}
