//! Where a link really leads, read like a browser reads it.
//!
//! [`urls`](crate::urls) copies Python, because the model was trained that way. Here we follow the
//! URL standard of browsers (<https://url.spec.whatwg.org>), and only the rules that change the host.
//! Two examples where Python is wrong: `http://a.example\@b.example/` opens `a.example`, and
//! `http://0306.063.0144.027/` opens `198.51.100.23`.

use std::net::{Ipv4Addr, Ipv6Addr};

use crate::links::is_in_url;
use crate::psl::{casefold, has_known_top_level, to_ascii};

/// A link that a browser would open on the web.
#[derive(Debug, Clone, PartialEq, Eq)]
pub struct WebLink {
    /// In lower case and in ASCII. An IP address is in its usual form.
    pub host: String,
    pub is_ip: bool,
    /// What stands before the last `@`, once decoded. The browser does not use it to find the host.
    pub user: String,
}

/// `None` when the link does not open a web page: `mailto:`, a relative link, a broken address.
#[must_use]
pub fn read_link(link: &str) -> Option<WebLink> {
    let link: String = link
        .trim_matches(|c| c <= ' ')
        .chars()
        .filter(|c| !matches!(c, '\t' | '\n' | '\r'))
        .collect();
    let authority = authority(&link)?;
    // The last `@` counts, so `a@b@c` opens `c`.
    let (user, host_and_port) = authority.rsplit_once('@').unwrap_or(("", authority));
    let (host, is_ip) = read_host(without_port(host_and_port)?)?;
    Some(WebLink {
        host,
        is_ip,
        user: percent_decode(user),
    })
}

/// What stands between the slashes and the path. A backslash is a slash, and the number of slashes
/// after `http:` does not matter.
fn authority(link: &str) -> Option<&str> {
    let is_slash = |c| matches!(c, '/' | '\\');
    let rest = match link.split_once(':') {
        Some((scheme, rest))
            if scheme.eq_ignore_ascii_case("http") || scheme.eq_ignore_ascii_case("https") =>
        {
            rest
        }
        // Without a scheme, this is a path on the same site, and an email has no site. But mail
        // clients open these two.
        _ if link.starts_with("//") || starts_with_www(link) => link,
        _ => return None,
    };
    rest.trim_start_matches(is_slash)
        .split(|c| is_slash(c) || matches!(c, '?' | '#'))
        .next()
}

fn starts_with_www(link: &str) -> bool {
    link.get(..4)
        .is_some_and(|start| start.eq_ignore_ascii_case("www."))
}

/// `None` when the port is not a number up to 65535: the browser refuses such a link.
fn without_port(host_and_port: &str) -> Option<&str> {
    // The colons of an IPv6 address are inside its brackets.
    let after_brackets = host_and_port.rfind(']').map_or(0, |at| at + 1);
    let (brackets, rest) = host_and_port.split_at_checked(after_brackets)?;
    let Some((name, port)) = rest.split_once(':') else {
        return Some(host_and_port);
    };
    let is_number = port.chars().all(|c| c.is_ascii_digit());
    let number = port.trim_start_matches('0');
    let is_valid = is_number && (number.is_empty() || number.parse::<u16>().is_ok());
    is_valid
        .then(|| host_and_port.get(..brackets.len() + name.len()))
        .flatten()
}

/// The host as the browser shows it, and whether it is an IP address.
fn read_host(host: &str) -> Option<(String, bool)> {
    if let Some(inside) = host.strip_prefix('[') {
        let address: Ipv6Addr = inside.strip_suffix(']')?.parse().ok()?;
        return Some((format!("[{address}]"), true));
    }
    let name = to_ascii(&casefold(&percent_decode(host)));
    if name.is_empty() || name.contains(is_forbidden) {
        return None;
    }
    if ends_in_a_number(&name) {
        return Some((read_ipv4(&name)?.to_string(), true));
    }
    Some((name, false))
}

/// Characters that a host cannot contain. What is left outside ASCII is what IDNA refused.
fn is_forbidden(c: char) -> bool {
    !c.is_ascii() || c <= ' ' || c == '\u{7f}' || "#/:<>?@[\\]^|%".contains(c)
}

/// `%31` is `1`. A lone `%` stays, like in `urllib.parse.unquote`.
fn percent_decode(text: &str) -> String {
    let mut bytes = Vec::with_capacity(text.len());
    let mut rest = text.as_bytes();
    while let [first, after @ ..] = rest {
        rest = after;
        // A slice pattern: "at least two bytes, then anything".
        if let (b'%', [high, low, after @ ..]) = (first, after)
            && let (Some(high), Some(low)) = (hex_digit(*high), hex_digit(*low))
        {
            bytes.push(high * 16 + low);
            rest = after;
        } else {
            bytes.push(*first);
        }
    }
    String::from_utf8_lossy(&bytes).into_owned()
}

fn hex_digit(byte: u8) -> Option<u8> {
    char::from(byte)
        .to_digit(16)
        .and_then(|digit| u8::try_from(digit).ok())
}

/// If so, the browser wants an IPv4 address, and refuses the link when it is not one.
fn ends_in_a_number(name: &str) -> bool {
    let name = name.strip_suffix('.').unwrap_or(name);
    let last = name.rsplit('.').next().unwrap_or("");
    let digits_only = !last.is_empty() && last.chars().all(|c| c.is_ascii_digit());
    digits_only || (last.starts_with("0x") && read_number(last).is_some())
}

/// One to four numbers. The last one fills the bytes that are left: `127.1` is `127.0.0.1`, and
/// `3325256727` is `198.51.100.23`.
fn read_ipv4(name: &str) -> Option<Ipv4Addr> {
    let name = name.strip_suffix('.').unwrap_or(name);
    let mut rest = name;
    let mut address: u64 = 0;
    let mut free_bytes: u32 = 4;
    while let Some((part, after)) = rest.split_once('.') {
        let number = read_number(part).filter(|number| *number < 256)?;
        free_bytes = free_bytes.checked_sub(1).filter(|left| *left > 0)?;
        address += number << (8 * free_bytes);
        rest = after;
    }
    let last = read_number(rest).filter(|number| *number < 1 << (8 * free_bytes))?;
    u32::try_from(address + last).ok().map(Ipv4Addr::from)
}

/// `0x` starts a hexadecimal number and `0` an octal one, like in C.
fn read_number(part: &str) -> Option<u64> {
    let (digits, base) = match (part.strip_prefix("0x"), part.strip_prefix('0')) {
        (Some(digits), _) => (digits, 16),
        (None, Some(digits)) => (digits, 8),
        (None, None) if part.is_empty() => return None,
        (None, None) => (part, 10),
    };
    if digits.is_empty() {
        return Some(0); // `0` and `0x`.
    }
    // `from_str_radix` accepts a sign, and a browser does not.
    if digits.starts_with('+') {
        return None;
    }
    // A number too large for `u64` is an error here, and is also too large for an address.
    u64::from_str_radix(digits, base).ok()
}

/// The domain that a person reads in a text, for example in the text of a link.
///
/// A whole word must be a web address or a domain name with a known ending. So `Node.js`,
/// `facture.pdf` and `marie@bank.example` name no domain.
#[must_use]
pub fn domain_shown_in(text: &str) -> Option<String> {
    let visible: String = text.chars().filter(|c| !is_invisible(*c)).collect();
    visible.split(|c| !is_in_url(c)).find_map(domain_in_word)
}

fn domain_in_word(word: &str) -> Option<String> {
    let word = word.trim_start_matches(|c: char| !c.is_alphanumeric());
    let (has_scheme, rest) = match word.split_once("://") {
        Some((_, rest)) => (true, rest),
        None => (false, word),
    };
    let (host, after) = rest
        .find(|c: char| !(c.is_alphanumeric() || matches!(c, '.' | '-')))
        .and_then(|end| rest.split_at_checked(end))
        .unwrap_or((rest, ""));
    if after.starts_with('@') && !has_scheme {
        return None; // An email address.
    }
    let host = host.trim_end_matches('.');
    let last = host.rsplit_once('.').map(|(_, last)| last)?;
    let is_name = !host.split('.').any(str::is_empty)
        && last.chars().nth(1).is_some()
        && last.chars().all(char::is_alphabetic);
    let is_known = has_scheme || starts_with_www(host) || is_reserved(last);
    (is_name && (is_known || has_known_top_level(host))).then(|| to_ascii(&casefold(host)))
}

/// Reserved for examples and tests, so no real email has them. The made-up emails do.
fn is_reserved(top_level: &str) -> bool {
    ["example", "test"]
        .iter()
        .any(|name| name.eq_ignore_ascii_case(top_level))
}

/// Characters that take no place on the screen. Between two letters, the reader does not see them.
pub(crate) fn is_invisible(c: char) -> bool {
    matches!(c, '\u{ad}' | '\u{200b}'..='\u{200f}' | '\u{202a}'..='\u{202e}'
        | '\u{2060}'..='\u{2064}' | '\u{2066}'..='\u{2069}' | '\u{feff}')
}

#[cfg(test)]
mod tests {
    use super::*;

    fn host(link: &str) -> Option<String> {
        read_link(link).map(|link| link.host)
    }

    #[test]
    fn a_host_like_in_a_browser() {
        for (link, expected) in [
            ("http://A.Example/x", "a.example"),
            ("HTTPS:a.example?x", "a.example"),
            ("http:\\\\a.example\\b", "a.example"),
            ("http:////a.example", "a.example"),
            ("//a.example/x", "a.example"),
            ("www.a.example#x", "www.a.example"),
            (" \u{1}http://a.exa\n\tmple:8080/", "a.example"),
            ("http://a.example\\@b.example/", "a.example"),
            ("http://a.example/@b.example/", "a.example"),
            ("http://a.example@b.example/", "b.example"),
            ("http://a@b@c.example/", "c.example"),
            ("http://%61.ex%61mple/", "a.example"),
            ("http://b\u{e1}nk.example/", "xn--bnk-ela.example"),
            ("http://pay\u{ad}pal\u{3002}example", "paypal.example"),
            ("http://[2001:DB8:0::1]:80/", "[2001:db8::1]"),
        ] {
            assert_eq!(host(link).as_deref(), Some(expected), "{link:?}");
        }
    }

    #[test]
    fn an_ip_address_in_disguise() {
        for link in [
            "http://198.51.100.23/",
            "http://198.51.100.23./",
            "http://0306.063.0144.027/",
            "http://0xc6.0x33.0x64.0x17/",
            "http://0XC6336417/",
            "http://3325256727/",
            "http://198.51.25623/",
            "http://198.0x33.25623/",
            "http://%31%398.51.100.23/",
            "http://\u{ff11}98.51.100.23/",
            "http://paypal.com@3325256727/",
        ] {
            let found = read_link(link).unwrap();
            assert_eq!(
                (found.host.as_str(), found.is_ip),
                ("198.51.100.23", true),
                "{link}"
            );
        }
        assert_eq!(host("http://127.1").as_deref(), Some("127.0.0.1"));
        assert_eq!(host("http://0x/").as_deref(), Some("0.0.0.0"));
    }

    #[test]
    fn links_that_open_no_web_page() {
        for link in [
            "",
            "mailto:a@b.example",
            "javascript:alert(1)",
            "tel:123",
            "page.html",
            "#top",
            "cid:logo",
            "http://",
            "http://a b.example/",
            "http://a%2fb.example/",
            "http://a.example:x/",
            "http://a.example:65536/",
            "http://256.1.1.1/",
            "http://1.2.3.4.5/",
            "http://08.1.1.1/",
            "http://a.1/",
            "http://1..2/",
            "http://4294967296/",
            "http://+1.2.3.4/",
            "http://[::1/",
            "http://[x]/",
        ] {
            assert_eq!(host(link), None, "{link:?}");
        }
    }

    #[test]
    fn a_name_that_starts_with_numbers_is_not_an_address() {
        let link = read_link("http://1.2.3.4.example/").unwrap();
        assert!(!link.is_ip);
    }

    #[test]
    fn the_domain_that_a_text_shows() {
        let shown = |text| domain_shown_in(text);
        for (text, expected) in [
            ("www.bank.example", "www.bank.example"),
            ("Go to (https://Bank.example/help).", "bank.example"),
            ("see pay\u{200b}pal.com, now", "paypal.com"),
            ("https://paypal.com@evil.example", "paypal.com"),
            ("b\u{e1}nk.example", "xn--bnk-ela.example"),
        ] {
            assert_eq!(shown(text).as_deref(), Some(expected), "{text}");
        }
        for text in [
            "",
            "Read more",
            "Node.js",
            "facture.pdf",
            "marie@bank.example",
            "3.5",
            "a..com",
        ] {
            assert_eq!(shown(text), None, "{text}");
        }
    }
}
