//! Finds URLs in text and in HTML. A port of `parsing/urls.py`. Nothing here opens a URL.

use std::collections::HashSet;

use crate::chars::is_space;
use crate::html::{read_html, text_before};
use crate::lexicon::after_literal;

/// `http(s)://` and `www.` URLs of a text, in order.
#[must_use]
pub fn urls_in_text(text: &str) -> Vec<String> {
    let mut urls = Vec::new();
    let mut rest = text;
    while let Some((_, url, after)) = split_at_url(rest, is_in_url) {
        urls.push(clean(url).to_owned());
        rest = after;
    }
    urls.retain(|url| !url.is_empty());
    urls
}

/// URLs in the link targets, then in the visible text.
#[must_use]
pub fn urls_in_html(html: &str) -> Vec<String> {
    let content = read_html(html);
    let mut urls: Vec<String> = content
        .links
        .iter()
        .filter(|link| url_at_start(link, is_in_url).is_some())
        .map(|link| clean(link).to_owned())
        .collect();
    urls.extend(urls_in_text(&content.text));
    urls
}

/// Removes repeats and keeps the first one, like `dict.fromkeys`.
#[must_use]
pub fn dedupe(mut urls: Vec<String>) -> Vec<String> {
    let mut seen = HashSet::new();
    // `insert` returns false when the value was already there.
    urls.retain(|url| seen.insert(url.clone()));
    urls
}

/// The text before the first URL, the URL, and the text after it. `in_url` says which characters
/// may follow `http://` or `www.`.
pub(crate) fn split_at_url(
    text: &str,
    in_url: impl Fn(char) -> bool,
) -> Option<(&str, &str, &str)> {
    text.char_indices().find_map(|(at, _)| {
        let (before, from_url) = text.split_at_checked(at)?;
        let (url, after) = url_at_start(from_url, &in_url)?;
        Some((before, url, after))
    })
}

fn url_at_start(text: &str, in_url: impl Fn(char) -> bool) -> Option<(&str, &str)> {
    let rest = after_scheme(text).or_else(|| after_literal(text, "www."))?;
    let after = rest.trim_start_matches(in_url);
    if after.len() == rest.len() {
        return None;
    }
    Some((text_before(text, after), after))
}

/// `https?://`
fn after_scheme(text: &str) -> Option<&str> {
    let rest = after_literal(text, "http")?;
    after_literal(after_literal(rest, "s").unwrap_or(rest), "://")
}

pub(crate) fn is_in_url(c: char) -> bool {
    !is_space(c) && !matches!(c, '<' | '>' | '"' | '\'' | '`')
}

/// Punctuation at the end belongs to the sentence, not to the URL.
pub(crate) fn clean(url: &str) -> &str {
    url.trim_matches(is_space)
        .trim_end_matches(['.', ',', ';', ':', '!', '?', ')', ']', '}', '\'', '"'])
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn the_full_stop_is_not_in_the_url() {
        let text = "See (HTTPS://a.test/x?y=1), then www.b.test. Not www. alone";
        assert_eq!(urls_in_text(text), ["HTTPS://a.test/x?y=1", "www.b.test"]);
    }

    #[test]
    fn the_first_of_two_equal_urls_stays() {
        let urls = ["b", "a", "b"].map(str::to_owned).to_vec();
        assert_eq!(dedupe(urls), ["b", "a"]);
    }
}
