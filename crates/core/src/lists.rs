//! Reference lists. The same as `features/lists.py` in mailguard, which gives the source of each one.
//!
//! They are short, so `contains` on a slice is enough: no `set` as in Python.

/// Public services that hide the real destination of a link.
pub const SHORTENERS: &[&str] = &[
    "bit.ly",
    "bit.do",
    "buff.ly",
    "cutt.ly",
    "goo.gl",
    "is.gd",
    "lnkd.in",
    "ow.ly",
    "qrco.de",
    "rb.gy",
    "rebrand.ly",
    "s.id",
    "shorturl.at",
    "t.co",
    "t.ly",
    "tiny.cc",
    "tinyurl.com",
    "v.gd",
    "x.co",
];

/// The 20 top level domains with the highest phishing score, May 2024 to April 2025 (Interisle).
pub const SUSPICIOUS_TLDS: &[&str] = &[
    "xin", "bond", "help", "win", "cfd", "finance", "support", "top", "world", "fyi", "lol", "icu",
    "cyou", "mom", "zone", "monster", "pics", "sbs", "best", "buzz",
];

/// Words that make a link look like the way to a login page.
pub const URL_KEYWORDS: &[&str] = &[
    "account", "banking", "confirm", "login", "password", "secure", "signin", "update", "verify",
    "webscr",
];

/// The brands that phishing names most often, without spaces.
pub const BRANDS: &[&str] = &[
    "adobe",
    "amazon",
    "americanexpress",
    "apple",
    "bankofamerica",
    "barclays",
    "chase",
    "citibank",
    "dhl",
    "docusign",
    "dropbox",
    "ebay",
    "facebook",
    "fedex",
    "google",
    "hsbc",
    "instagram",
    "irs",
    "linkedin",
    "microsoft",
    "netflix",
    "office365",
    "outlook",
    "paypal",
    "santander",
    "usps",
    "wellsfargo",
    "whatsapp",
    "yahoo",
];

/// Files that run code or draw a page when opened.
pub const RISKY_EXTENSIONS: &[&str] = &[
    "bat", "cmd", "com", "cpl", "exe", "hta", "htm", "html", "img", "iso", "jar", "js", "jse",
    "lnk", "msi", "pif", "ps1", "scr", "shtml", "vbe", "vbs", "wsf", "docm", "xlsm", "pptm",
];

pub const ARCHIVE_EXTENSIONS: &[&str] = &["7z", "gz", "rar", "tgz", "zip"];

/// Domains that the makers of the training corpora wrote over the real ones. They count as unknown.
pub const ARTEFACT_DOMAINS: &[&str] = &["spamassassin.taint.org", "taint.org", "monkey.org"];
