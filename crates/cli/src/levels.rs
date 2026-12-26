//! The three levels and the evidence of one email, for `scripts/measure_core.py`.
//!
//! Only numbers and names of our own code: a level, a kind of evidence, a count.

use std::collections::BTreeMap;
use std::net::Ipv4Addr;

use contrejour_core::analyse::{model_inputs, report};
use contrejour_core::html::read_html;
use contrejour_core::model::{Model, UnknownFeature};
use contrejour_core::parse::parse_email;
use contrejour_core::policy::{Rule, level};
use contrejour_core::report::{Evidence, Finding, Strength};
use serde_json::{Value, json};

pub fn answer(model: &Model, raw: &[u8]) -> Result<Value, UnknownFeature> {
    let email = parse_email(raw);
    let (structured, text) = model_inputs(&email, &read_html(&email.html_body));
    let flagged = model.explain(&structured, &text)?.flagged;
    let evidence = report(&email, model, raw).evidence;

    let mut kinds: BTreeMap<&str, usize> = BTreeMap::new();
    for piece in &evidence {
        *kinds.entry(piece.finding.kind()).or_default() += 1;
    }
    let strong = evidence
        .iter()
        .filter(|piece| piece.strength == Strength::Strong)
        .count();
    Ok(json!({
        "flagged": { "1pct": flagged.one_percent, "01pct": flagged.tenth_percent },
        "levels": {
            "model": level(Rule::Model, flagged, &evidence),
            "either": level(Rule::Either, flagged, &evidence),
            "both": level(Rule::Both, flagged, &evidence),
        },
        "kinds": kinds,
        "strong": strong,
        "ip_shown": any_link_to_ip(&evidence, |piece, _| piece.strength == Strength::Weak),
        "ip_hidden": any_link_to_ip(&evidence, |piece, _| piece.strength == Strength::Strong),
        "ip_private": any_link_to_ip(&evidence, |_, host| is_private(host)),
    }))
}

/// Whether a link to an IP address passes the test, which receives the evidence and its host.
fn any_link_to_ip(evidence: &[Evidence], test: impl Fn(&Evidence, &str) -> bool) -> bool {
    evidence.iter().any(|piece| match &piece.finding {
        Finding::LinkToIp { host, .. } => test(piece, host),
        _ => false,
    })
}

/// The address of a machine at home or in an office, that nobody else can open.
fn is_private(host: &str) -> bool {
    host.parse::<Ipv4Addr>()
        .is_ok_and(|ip| ip.is_private() || ip.is_loopback() || ip.is_link_local())
}
