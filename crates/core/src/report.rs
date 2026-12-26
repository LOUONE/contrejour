//! What the interface shows, and nothing else. The same shape as `web/src/report.ts`.
//!
//! `serde` writes the JSON from these types. The attributes give the names of TypeScript: `leadsTo`
//! for `leads_to`, and a `kind` beside the fields of a finding. A test compares both files.
//!
//! Every string except the ids comes from the email, so from a possible attacker.

use serde::{Deserialize, Serialize};

/// There is no "safe" level, on purpose.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Level {
    Alert,
    Doubt,
    Nothing,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Strength {
    Strong,
    Weak,
}

/// What an email asks for.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "kebab-case")]
pub enum Secret {
    Password,
    Card,
    Code,
    Identity,
}

/// A fact, without a sentence. The most useful kind comes first.
///
/// A Rust `enum` can hold fields, and each variant has its own: it is a union of small dataclasses.
/// `tag = "kind"` writes `{"kind": "deadline", "hours": 24}`.
#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "kebab-case")]
pub enum Finding {
    BrandMismatch {
        brand: String,
        address: String,
    },
    /// `shown` is the text of the link, or the domain that it names. It may be empty.
    LinkToIp {
        shown: String,
        host: String,
    },
    LinkWithDecoy {
        decoy: String,
        host: String,
    },
    /// `shown` and `real` are extensions: `pdf` and `exe`. `name` may be empty.
    DisguisedFile {
        name: String,
        shown: String,
        real: String,
    },
    LinkElsewhere {
        shown: String,
        host: String,
    },
    UnverifiedSender,
    AsksSecrets {
        what: Secret,
    },
    Deadline {
        hours: u32,
    },
    ReplyElsewhere {
        address: String,
    },
    KnownWording,
    RemoteImage {
        host: String,
    },
}

impl Finding {
    /// Every kind, in the order of the list. A test compares it with the variants.
    pub const KINDS: [&str; 11] = [
        "brand-mismatch",
        "link-to-ip",
        "link-with-decoy",
        "disguised-file",
        "link-elsewhere",
        "unverified-sender",
        "asks-secrets",
        "deadline",
        "reply-elsewhere",
        "known-wording",
        "remote-image",
    ];

    /// The `kind` of the JSON.
    #[must_use]
    pub fn kind(&self) -> &'static str {
        match self {
            Self::BrandMismatch { .. } => "brand-mismatch",
            Self::LinkToIp { .. } => "link-to-ip",
            Self::LinkWithDecoy { .. } => "link-with-decoy",
            Self::DisguisedFile { .. } => "disguised-file",
            Self::LinkElsewhere { .. } => "link-elsewhere",
            Self::UnverifiedSender => "unverified-sender",
            Self::AsksSecrets { .. } => "asks-secrets",
            Self::Deadline { .. } => "deadline",
            Self::ReplyElsewhere { .. } => "reply-elsewhere",
            Self::KnownWording => "known-wording",
            Self::RemoteImage { .. } => "remote-image",
        }
    }

    /// A strong fact is hard to explain in an honest email.
    #[must_use]
    pub fn strength(&self) -> Strength {
        match self {
            // The reader already sees where the link goes, so nothing is hidden.
            Self::LinkToIp { shown, host } if shows_address(shown, host) => Strength::Weak,
            Self::BrandMismatch { .. }
            | Self::LinkToIp { .. }
            | Self::LinkWithDecoy { .. }
            | Self::DisguisedFile { .. } => Strength::Strong,
            // `LinkElsewhere` was measured on 3% of legitimate mail: newsletters count the clicks.
            // `UnverifiedSender` never fired there, but that mail is older than DMARC.
            _ => Strength::Weak,
        }
    }
}

/// Whether a text shows this very address: `1.2.3.4` is not in `1.2.3.45`, nor in `1.2.3.4.example`.
/// The same address written as one large number does not count, because nobody can read it.
fn shows_address(text: &str, address: &str) -> bool {
    let goes_on = |c: char| c.is_alphanumeric() || c == '-';
    text.match_indices(address).any(|(start, found)| {
        let before = text.get(..start).unwrap_or("");
        let after = text.get(start + found.len()..).unwrap_or("");
        // A full stop may end a sentence. Before a letter, it continues the name of a host.
        let next = after.trim_start_matches('.');
        !before.ends_with(|c| goes_on(c) || c == '.')
            && !after.starts_with(goes_on)
            && (next.len() == after.len() || !next.starts_with(goes_on))
    })
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
pub struct Evidence {
    /// Made from the kind and a number, never from the email.
    pub id: String,
    pub strength: Strength,
    pub finding: Finding,
}

/// A run of text.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Segment {
    pub text: String,
    /// The host that the link really opens.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub leads_to: Option<String>,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub evidence: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Eq, Serialize, Deserialize)]
#[serde(tag = "type", rename_all = "kebab-case")]
pub enum Block {
    Paragraph {
        segments: Vec<Segment>,
    },
    /// Never loaded. `host` is the server that would learn that the email was opened.
    Image {
        host: String,
        #[serde(default, skip_serializing_if = "Option::is_none")]
        evidence: Option<String>,
    },
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sender {
    pub name: String,
    pub host: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub evidence: Option<String>,
}

/// Where an answer would go.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct ReplyTo {
    pub address: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub evidence: Option<String>,
}

/// An attached file. Its content is never shown.
#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct AttachedFile {
    /// Empty when the email gives no name.
    pub name: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub evidence: Option<String>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct Sheet {
    pub from: Sender,
    /// Only when it is not the address of the sender.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub reply_to: Option<ReplyTo>,
    pub subject: String,
    /// `2026-10-29T10:00:00+01:00`: the clock of the sender. Without an offset when the email gives no
    /// zone that we know, and empty when there is no date or an impossible one.
    pub date: String,
    pub blocks: Vec<Block>,
    #[serde(default, skip_serializing_if = "Vec::is_empty")]
    pub files: Vec<AttachedFile>,
    /// Something was too long and is not shown. Left out when false.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub cut: bool,
}

/// One feature of the model, and how much it moved the score, in log-odds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Contribution {
    /// A name of ours. For the text, `text:word` (a word, or two words in a row) or `text:letters` (a
    /// few characters in a row, inside one word).
    pub feature: String,
    /// The piece of the email behind a `text:` feature, as it is written there.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub term: Option<String>,
    pub value: f64,
}

/// For the technical details. The numbers are rounded: they are read, not calculated with.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Details {
    pub score: f64,
    pub margin: f64,
    /// The strongest first, up or down. A word that the email does not have can move the margin too, and
    /// it is not here.
    pub contributions: Vec<Contribution>,
}

#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Report {
    pub level: Level,
    /// The id of the first piece of evidence. `null` in JSON when there is none.
    pub main: Option<String>,
    pub evidence: Vec<Evidence>,
    pub sheet: Sheet,
    /// 32 hexadecimal digits that depend on the file only.
    pub fingerprint: String,
    /// Missing when the model does not know the features of this core.
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub details: Option<Details>,
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn a_link_that_shows_its_address_is_weak() {
        let strength = |shown: &str, host: &str| {
            Finding::LinkToIp {
                shown: shown.to_owned(),
                host: host.to_owned(),
            }
            .strength()
        };
        for (shown, host) in [
            ("198.51.100.23", "198.51.100.23"),
            ("http://198.51.100.23:8080/login", "198.51.100.23"),
            ("Open 198.51.100.23.", "198.51.100.23"),
            ("not 198.51.100.234 but 198.51.100.23", "198.51.100.23"),
            ("http://[2001:db8::1]/", "[2001:db8::1]"),
        ] {
            assert_eq!(strength(shown, host), Strength::Weak, "{shown}");
        }
        for shown in [
            "",
            "Log in",
            "bank.example",
            "198.51.100.234",
            "1198.51.100.23",
            "9.198.51.100.23",
            "198.51.100.23.example",
            "198.51.100.23-bank.example",
            "http://3325256727/",
            "198.51.100\u{200b}.23",
        ] {
            assert_eq!(
                strength(shown, "198.51.100.23"),
                Strength::Strong,
                "{shown}"
            );
        }
    }
}
