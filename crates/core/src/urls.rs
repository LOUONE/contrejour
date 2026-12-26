//! What the links of an email look like. Nothing is resolved or fetched. A port of `features/urls.py`.

use std::collections::BTreeSet;
use std::net::{Ipv4Addr, Ipv6Addr};

use unicode_normalization::UnicodeNormalization;

use crate::chars::{is_digit, is_space};
use crate::entropy::shannon_entropy;
use crate::html::Anchor;
use crate::lists::{SHORTENERS, SUSPICIOUS_TLDS, URL_KEYWORDS};
use crate::psl::{casefold, registrable_domain};

/// Python refuses to turn a longer text into an `int`.
const MAX_INT_DIGITS: usize = 4300;

#[derive(Debug, Clone, PartialEq, Eq)]
pub struct ParsedUrl {
    pub url: String,
    /// In lower case, never empty.
    pub host: String,
    /// The registrable domain, or the host itself for an IP address and for a bare suffix.
    pub domain: String,
    pub is_ip: bool,
    /// `a.b.example.org` has two labels in front of `example.org`.
    pub subdomain_depth: usize,
    /// No port, 80 or 443.
    pub port_is_standard: bool,
    /// `https://paypal.com@evil.example` goes to `evil.example`.
    pub has_userinfo: bool,
}

/// The columns of the model, by name. `anchors` comes from the HTML body.
#[must_use]
pub fn features(urls: &[String], anchors: &[Anchor]) -> Vec<(&'static str, f64)> {
    let parsed: Vec<ParsedUrl> = urls.iter().filter_map(|url| parse_url(url)).collect();
    // A closure is a small function that sees the variables around it, like a `lambda`.
    let how_many = |test: fn(&ParsedUrl) -> bool| count(parsed.iter().filter(|url| test(url)));
    let domains: BTreeSet<&str> = parsed.iter().map(|url| url.domain.as_str()).collect();
    let entropies = parsed.iter().map(|url| shannon_entropy(&url.host));
    let depth = parsed.iter().map(|url| url.subdomain_depth).max();
    let mismatches = anchors.iter().filter(|anchor| anchor_mismatch(anchor));
    vec![
        ("urls__url_count", count(parsed.iter())),
        ("urls__url_distinct_domains", count(domains.iter())),
        ("urls__url_ip_hosts", how_many(|url| url.is_ip)),
        // `max` does not exist for `f64`, because NaN has no order. We fold with `f64::max`.
        ("urls__url_max_host_entropy", entropies.fold(0.0, f64::max)),
        ("urls__url_max_subdomain_depth", to_f64(depth.unwrap_or(0))),
        (
            "urls__url_punycode_hosts",
            how_many(|url| url.host.contains("xn--")),
        ),
        ("urls__url_userinfo", how_many(|url| url.has_userinfo)),
        (
            "urls__url_shorteners",
            how_many(|url| SHORTENERS.contains(&url.domain.as_str())),
        ),
        ("urls__url_suspicious_tlds", how_many(has_suspicious_tld)),
        (
            "urls__url_nonstandard_ports",
            how_many(|url| !url.port_is_standard),
        ),
        ("urls__url_keyword_hits", how_many(has_keyword)),
        ("urls__url_anchor_mismatches", count(mismatches)),
    ]
}

/// The features are `f64`, and Rust never converts a number in silence.
pub(crate) fn count(items: impl Iterator) -> f64 {
    to_f64(items.count())
}

fn to_f64(number: usize) -> f64 {
    // An email has far fewer than four billion links, and `u32` fits in an `f64` without loss.
    f64::from(u32::try_from(number).unwrap_or(u32::MAX))
}

fn has_suspicious_tld(url: &ParsedUrl) -> bool {
    let last_label = url.host.rsplit('.').next().unwrap_or("");
    !url.is_ip && SUSPICIOUS_TLDS.contains(&last_label)
}

fn has_keyword(url: &ParsedUrl) -> bool {
    let folded = casefold(&url.url);
    URL_KEYWORDS.iter().any(|word| folded.contains(word))
}

/// The link text names a domain, and the link goes to another one.
#[must_use]
pub fn anchor_mismatch(anchor: &Anchor) -> bool {
    let shown = domains_in_text(&anchor.text).next().and_then(parse_url);
    match (shown, parse_url(&anchor.href)) {
        (Some(shown), Some(target)) => shown.domain != target.domain,
        _ => false,
    }
}

/// Splits a URL as Python does. `None` when there is no usable host, as in `mailto:a@b.example`.
#[must_use]
pub fn parse_url(url: &str) -> Option<ParsedUrl> {
    let netloc = netloc(&with_scheme(url.trim_matches(is_space))?)?;
    let (_, host_and_port) = split_userinfo(&netloc);
    let (raw_host, port) = split_port(host_and_port);
    let lowered = lower_host(raw_host);
    let host = lowered.trim_end_matches('.');
    if host.is_empty() {
        return None;
    }
    let is_ip = is_ip_host(host);
    let domain = if is_ip {
        None
    } else {
        registrable_domain(host)
    };
    let domain = domain.unwrap_or_else(|| host.to_string());
    let dots = |text: &str| text.matches('.').count();
    Some(ParsedUrl {
        url: url.to_string(),
        host: host.to_string(),
        is_ip,
        // An odd dot like `。` counts in the domain and not in the host, so this could go below zero.
        subdomain_depth: dots(host).saturating_sub(dots(&domain)),
        port_is_standard: is_standard_port(port),
        has_userinfo: netloc.contains('@'),
        domain,
    })
}

/// Adds `http://` to `www.example.org/x`. `None` for `mailto:` and others, which have no host.
fn with_scheme(url: &str) -> Option<String> {
    if let Some((name, rest)) = url.split_once(':')
        && is_scheme(name)
    {
        if rest.starts_with("//") {
            return Some(url.to_string());
        }
        // "example.org:8080" is a host with a port, "javascript:x" is not.
        if !rest.starts_with(is_digit) {
            return None;
        }
    }
    Some(format!("http://{url}"))
}

fn is_scheme(name: &str) -> bool {
    let allowed = |c: char| is_letter(c) || c.is_ascii_digit() || "+.-".contains(c);
    name.starts_with(is_letter) && name.chars().all(allowed)
}

/// `[a-z]` in a Python regex that ignores case. Four letters outside ASCII match too, because their
/// other case is a plain `i`, `s` or `k`.
fn is_letter(c: char) -> bool {
    c.is_ascii_alphabetic() || matches!(c, 'İ' | 'ı' | 'ſ' | '\u{212a}')
}

/// What stands between `//` and the path: `urlsplit(url).netloc`. `None` where Python raises
/// `ValueError`, and where it finds no netloc.
fn netloc(url: &str) -> Option<String> {
    let url: String = url
        .trim_start_matches(|c| c <= ' ')
        .chars()
        .filter(|c| !matches!(c, '\t' | '\r' | '\n'))
        .collect();
    let (scheme, rest) = url.split_once(':')?;
    let rest = rest.strip_prefix("//")?;
    // Here Python wants real ASCII letters, unlike in the regex above.
    if !scheme.is_ascii() || !is_scheme(scheme) {
        return None;
    }
    let netloc = rest.split(['/', '?', '#']).next()?;
    let is_valid = has_valid_brackets(netloc) && !hides_a_separator(netloc);
    is_valid.then(|| netloc.to_string())
}

/// Some characters turn into a separator when a browser normalises them: `℀` becomes `a/c`.
fn hides_a_separator(netloc: &str) -> bool {
    let plain = |c: &char| !"/?#@:".contains(*c);
    !netloc.is_ascii()
        && netloc
            .chars()
            .filter(plain)
            .nfkc()
            .any(|c| "/?#@:".contains(c))
}

/// Brackets are for IPv6 (`[::1]:8080`) and for a future version of IP (`[v7.x]`), nothing else.
fn has_valid_brackets(netloc: &str) -> bool {
    match (netloc.contains('['), netloc.contains(']')) {
        (false, false) => return true,
        (true, true) => {}
        _ => return false,
    }
    let (_, host_and_port) = split_userinfo(netloc);
    if let Some((before, inside)) = host_and_port.split_once('[') {
        let after = inside.split_once(']').map_or("", |(_, after)| after);
        if !before.is_empty() || !(after.is_empty() || after.starts_with(':')) {
            return false;
        }
    }
    // The brackets can also be in the user info. Python then checks the host as if it had them.
    let (host, _) = split_port(host_and_port);
    if host.starts_with(['v', 'V']) {
        is_future_ip(host)
    } else {
        is_ipv6(host)
    }
}

/// `[vV][a-fA-F0-9]+\..+`
fn is_future_ip(host: &str) -> bool {
    let Some((version, address)) = host.split_once('.') else {
        return false;
    };
    let digits = version.strip_prefix(['v', 'V']).unwrap_or("");
    !digits.is_empty() && digits.chars().all(|c| c.is_ascii_hexdigit()) && !address.is_empty()
}

/// `rpartition("@")`: the last `@` counts, so `a@b@c` goes to `c`.
fn split_userinfo(netloc: &str) -> (&str, &str) {
    netloc.rsplit_once('@').unwrap_or(("", netloc))
}

/// Host and port, without the brackets of IPv6. The port may be empty, or not a number.
fn split_port(host_and_port: &str) -> (&str, &str) {
    let Some((_, inside)) = host_and_port.split_once('[') else {
        return host_and_port.split_once(':').unwrap_or((host_and_port, ""));
    };
    let (host, after) = inside.split_once(']').unwrap_or((inside, ""));
    (host, after.split_once(':').map_or("", |(_, port)| port))
}

/// The zone of an IPv6 address (`fe80::1%eth0`) keeps its case.
fn lower_host(host: &str) -> String {
    match host.split_once('%') {
        Some((address, zone)) => format!("{}%{zone}", address.to_lowercase()),
        None => host.to_lowercase(),
    }
}

/// Python reads the port as an `int`, so `0080` is 80. A port that is not a number is not standard.
fn is_standard_port(port: &str) -> bool {
    let number = port.trim_start_matches('0');
    port.is_empty() || (port.len() <= MAX_INT_DIGITS && matches!(number, "80" | "443"))
}

/// An IPv4 or IPv6 address, or the whole number that browsers also accept (`2130706433`,
/// `0x7f000001`).
#[must_use]
pub fn is_ip_host(host: &str) -> bool {
    // `Ipv4Addr` accepts the same texts as `ipaddress` in Python. The tests compare them.
    host.parse::<Ipv4Addr>().is_ok()
        || is_ipv6(host)
        || host.starts_with("0x")
        || (!host.is_empty() && host.chars().all(|c| is_digit(c) || is_drawn_digit(c)))
}

/// `Ipv6Addr` does not know the zone after `%`, so we check it here.
fn is_ipv6(host: &str) -> bool {
    let (address, zone) = host.split_once('%').unwrap_or((host, "none"));
    !zone.is_empty() && !zone.contains(['%', '/']) && address.parse::<Ipv6Addr>().is_ok()
}

/// What `str.isdigit` accepts and `\d` does not: `²`, `①` and the like.
fn is_drawn_digit(c: char) -> bool {
    matches!(c, '²' | '³' | '¹' | '\u{1369}'..='\u{1371}' | '\u{19da}' | '\u{2070}'
        | '\u{2074}'..='\u{2079}' | '\u{2080}'..='\u{2089}' | '\u{2460}'..='\u{2468}'
        | '\u{2474}'..='\u{247c}' | '\u{2488}'..='\u{2490}' | '\u{24ea}'
        | '\u{24f5}'..='\u{24fd}' | '\u{24ff}' | '\u{2776}'..='\u{277e}'
        | '\u{2780}'..='\u{2788}' | '\u{278a}'..='\u{2792}' | '\u{10a40}'..='\u{10a43}'
        | '\u{10e60}'..='\u{10e68}' | '\u{11052}'..='\u{1105a}' | '\u{1f100}'..='\u{1f10a}')
}

/// Domains written in a text: `findall` of `(?:[a-z0-9-]+\.)+[a-z]{2,63}`, case ignored.
///
/// A regex engine tries, fails and goes back. We cut the text into chains of labels instead. In
/// `see a.mail.example.x9`, the only long chain is `a.mail.example.x9`, and the match ends at the last
/// label that starts with two letters. A chain holds one match at most, so one pass is enough.
pub(crate) fn domains_in_text(text: &str) -> impl Iterator<Item = &str> {
    let in_chain = |c: char| is_letter(c) || c.is_ascii_digit() || c == '-' || c == '.';
    text.split(move |c| !in_chain(c))
        .flat_map(|run| run.split(".."))
        .filter_map(|chain| domain_in_chain(chain.trim_matches('.')))
}

fn domain_in_chain(chain: &str) -> Option<&str> {
    chain.rmatch_indices('.').find_map(|(dot, _)| {
        let letters = top_level_length(chain.get(dot + 1..)?)?;
        chain.get(..dot + 1 + letters)
    })
}

/// How many bytes `[a-z]{2,63}` takes at the start of `text`. `None` when it does not match.
pub(crate) fn top_level_length(text: &str) -> Option<usize> {
    let letters = || text.chars().take_while(|&c| is_letter(c)).take(63);
    (letters().count() >= 2).then(|| letters().map(char::len_utf8).sum())
}
