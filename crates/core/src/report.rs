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
            Self::BrandMismatch { .. }
            | Self::LinkToIp { .. }
            | Self::LinkWithDecoy { .. }
            | Self::DisguisedFile { .. } => Strength::Strong,
            // `LinkElsewhere` and `UnverifiedSender` stay weak until they are measured.
            _ => Strength::Weak,
        }
    }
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

#[derive(Debug, Clone, Default, PartialEq, Eq, Serialize, Deserialize)]
pub struct Sheet {
    pub from: Sender,
    pub subject: String,
    /// As the core received it. The interface writes it for the reader.
    pub date: String,
    pub blocks: Vec<Block>,
    /// Something was too long and is not shown. Left out when false.
    #[serde(default, skip_serializing_if = "std::ops::Not::not")]
    pub cut: bool,
}

/// One feature of the model, and how much it moved the score, in log-odds.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Contribution {
    pub feature: String,
    pub value: f64,
}

/// For the technical details. The numbers are rounded: they are read, not calculated with.
#[derive(Debug, Clone, PartialEq, Serialize, Deserialize)]
pub struct Details {
    pub score: f64,
    pub margin: f64,
    /// The strongest first, up or down. The words are not here.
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
