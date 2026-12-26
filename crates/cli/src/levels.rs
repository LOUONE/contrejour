//! The three levels and the evidence of one email, for `scripts/measure_core.py`.
//!
//! Only numbers and names of our own code: a level, a kind of evidence, a count.

use std::collections::BTreeMap;
use std::net::Ipv4Addr;

use contrejour_core::analyse::report;
use contrejour_core::model::{Model, UnknownFeature};
use contrejour_core::parse::parse_email;
use contrejour_core::policy::{Rule, level};
use contrejour_core::report::{Evidence, Finding, Strength};
use contrejour_core::scrub::scrubbed_text;
use serde_json::{Value, json};

use crate::{Request, structured_features};

pub fn answer(model: &Model, request: &Request) -> Result<Value, UnknownFeature> {
    let email = parse_email(&request.raw);
    // The flags come from the features of Python, where the ones of Rust are not written yet. The
    // report below still has the stubs in its score, so we take only its evidence. One kind depends
    // on that score: `known-wording`, which never counts in a level.
    let structured = structured_features(&email, &request.from_python);
    let flagged = model.explain(&structured, &scrubbed_text(&email))?.flagged;
    let evidence = report(&email, model, &request.raw).evidence;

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
            "brief": level(Rule::Brief, flagged, &evidence),
            "both": level(Rule::Both, flagged, &evidence),
        },
        "kinds": kinds,
        "strong": strong,
        "ip_shown": any_link_to_ip(&evidence, |shown, host| shown.contains(host)),
        "ip_private": any_link_to_ip(&evidence, |_, host| is_private(host)),
    }))
}

/// Whether a link to an IP address passes the test, which receives its text and its host.
fn any_link_to_ip(evidence: &[Evidence], test: impl Fn(&str, &str) -> bool) -> bool {
    evidence.iter().any(|piece| match &piece.finding {
        Finding::LinkToIp { shown, host } => test(shown, host),
        _ => false,
    })
}

/// The address of a machine at home or in an office, that nobody else can open.
fn is_private(host: &str) -> bool {
    host.parse::<Ipv4Addr>()
        .is_ok_and(|ip| ip.is_private() || ip.is_loopback() || ip.is_link_local())
}
