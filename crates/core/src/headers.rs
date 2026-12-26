//! Is the sender consistent? A port of `HeaderFeatures`.
//!
//! Python first removes the headers that say where a corpus comes from. Here nothing reads the list
//! of headers, only the few fields of [`Email`], so there is nothing to remove.

use std::collections::BTreeSet;

use crate::brand::brand_mismatch;
use crate::chars::{is_space, split_spaces};
use crate::email::Email;
use crate::lists::ARTEFACT_DOMAINS;
use crate::psl::{casefold, registrable_domain};
use crate::urls::{domains_in_text, top_level_length};

/// The columns of the model, by name.
#[must_use]
pub fn features(email: &Email) -> Vec<(&'static str, f64)> {
    // `as_deref` lends the text inside the `Option`, and `and_then` stops at the first `None`.
    let sender = email.from_address.as_deref().and_then(domain_of);
    let sender = sender.as_deref();
    let is_elsewhere = |address: Option<&str>| {
        let domain = address.and_then(domain_of);
        differs(domain.as_deref(), sender)
    };
    let name = email.from_name.as_deref().unwrap_or("");
    let message_id = email.message_id.as_deref().unwrap_or("");
    let id_address = Some(message_id.trim_matches(['<', '>', ' ']));
    let flags = [
        ("headers__hdr_from_missing", email.from_address.is_none()),
        ("headers__hdr_reply_to_present", email.reply_to.is_some()),
        (
            "headers__hdr_reply_to_mismatch",
            is_elsewhere(email.reply_to.as_deref()),
        ),
        (
            "headers__hdr_return_path_mismatch",
            is_elsewhere(email.return_path.as_deref()),
        ),
        (
            "headers__hdr_display_name_has_address",
            contains_address(&without_artefacts(name)),
        ),
        (
            "headers__hdr_display_name_domain_mismatch",
            display_name_domains(name)
                .iter()
                .any(|domain| differs(Some(domain), sender)),
        ),
        (
            "headers__hdr_display_name_brand_mismatch",
            brand_mismatch(email.from_name.as_deref(), sender),
        ),
        ("headers__hdr_message_id_missing", message_id.is_empty()),
        (
            "headers__hdr_message_id_domain_mismatch",
            message_id.contains('@') && is_elsewhere(id_address),
        ),
        ("headers__hdr_date_missing", email.date.is_none()),
    ];
    flags
        .into_iter()
        .map(|(column, flag)| (column, f64::from(u8::from(flag))))
        .collect()
}

/// The registrable domain of an address or of a host. `None` when it is unknown.
#[must_use]
pub fn domain_of(address_or_host: &str) -> Option<String> {
    let host = address_or_host.rsplit('@').next()?;
    let host = host
        .trim_matches(is_space)
        .trim_matches(['<', '>', '[', ']']);
    let host = casefold(host);
    if host.is_empty() || is_artefact(&host) {
        return None;
    }
    registrable_domain(&host)
}

/// Two known domains that are not the same. An unknown one is never a mismatch.
#[must_use]
pub fn differs(one: Option<&str>, other: Option<&str>) -> bool {
    // `==` on two `Option` would say that `None` differs from a domain. Here it must not.
    matches!((one, other), (Some(one), Some(other)) if one != other)
}

/// The domains written inside a display name: `"paypal.com" <x@evil.example>`.
#[must_use]
pub fn display_name_domains(name: &str) -> BTreeSet<String> {
    domains_in_text(&without_artefacts(name))
        .filter_map(domain_of)
        .collect()
}

/// `host` is in lower case. It is an artefact domain or below one.
fn is_artefact(host: &str) -> bool {
    let host = host.trim_end_matches('.');
    ARTEFACT_DOMAINS.iter().any(|artefact| {
        host.strip_suffix(artefact)
            .is_some_and(|before| before.is_empty() || before.ends_with('.'))
    })
}

fn without_artefacts(name: &str) -> String {
    let is_clean = |word: &&str| {
        let word = casefold(word);
        !ARTEFACT_DOMAINS.iter().any(|it| word.contains(it))
    };
    let words: Vec<&str> = split_spaces(name).filter(is_clean).collect();
    words.join(" ")
}

/// `[^\s<>@"']+@[^\s<>@"']+\.[a-z]{2,63}` somewhere in the text.
///
/// We cut at what an address cannot contain, then look at what stands on each side of each `@`.
fn contains_address(text: &str) -> bool {
    text.split(|c| is_space(c) || "<>\"'".contains(c))
        .any(|run| {
            let sides = run.split('@').zip(run.split('@').skip(1));
            sides
                .into_iter()
                .any(|(user, host)| !user.is_empty() && has_top_level(host))
        })
}

/// A dot that is not the first character, with two letters behind it.
fn has_top_level(host: &str) -> bool {
    host.match_indices('.').any(|(dot, _)| {
        let after = host.get(dot + 1..).and_then(top_level_length);
        dot > 0 && after.is_some()
    })
}
