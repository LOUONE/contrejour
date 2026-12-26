//! From the score and the evidence to one of three levels.
//!
//! Three rules exist so that a script can measure them side by side. The choice between them is in
//! `docs/adr/0005-the-verdict-needs-evidence.md`.

use crate::model::Flagged;
use crate::report::{Evidence, Finding, Level, Strength};

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Rule {
    /// The score decides alone.
    Model,
    /// The rule of the brief: an alert needs a strong piece of evidence, a doubt needs the score or a
    /// strong piece.
    Brief,
    /// The score never speaks alone: a doubt needs evidence too.
    Both,
}

/// The rule that the core ships.
pub const RULE: Rule = Rule::Both;

#[must_use]
pub fn level(rule: Rule, flagged: Flagged, evidence: &[Evidence]) -> Level {
    let is_strong = |it: &Evidence| it.strength == Strength::Strong;
    let strong = evidence.iter().any(is_strong);
    let weak = evidence
        .iter()
        .any(|it| !is_strong(it) && counts(&it.finding));

    let alert = flagged.tenth_percent && (strong || rule == Rule::Model);
    let doubt = match rule {
        Rule::Model => flagged.one_percent,
        Rule::Brief => flagged.one_percent || strong,
        Rule::Both => strong || (flagged.one_percent && weak),
    };
    if alert {
        Level::Alert
    } else if doubt {
        Level::Doubt
    } else {
        Level::Nothing
    }
}

/// `KnownWording` comes from the score, so it would count the same thing twice. `RemoteImage` is in
/// almost every newsletter. `ReplyElsewhere` is normal in a mailing list: it was measured on more
/// legitimate mail (15%) than phishing (5%).
fn counts(finding: &Finding) -> bool {
    !matches!(
        finding,
        Finding::KnownWording | Finding::RemoteImage { .. } | Finding::ReplyElsewhere { .. }
    )
}

#[cfg(test)]
mod tests {
    use super::*;

    fn piece(finding: Finding) -> Evidence {
        Evidence {
            id: finding.kind().to_owned(),
            strength: finding.strength(),
            finding,
        }
    }

    #[test]
    fn every_rule_on_every_case() {
        use Level::{Alert, Doubt, Nothing};
        let strong = || {
            piece(Finding::LinkToIp {
                shown: String::new(),
                host: "198.51.100.23".to_owned(),
            })
        };
        let weak = || piece(Finding::Deadline { hours: 24 });
        let wording = || piece(Finding::KnownWording);
        let image = || {
            piece(Finding::RemoteImage {
                host: "a.example".to_owned(),
            })
        };
        let reply = || {
            piece(Finding::ReplyElsewhere {
                address: "a@b.example".to_owned(),
            })
        };
        // Over 1%, over 0.1%, the evidence, then the levels of `Model`, `Brief` and `Both`.
        let cases = [
            (false, false, vec![], [Nothing, Nothing, Nothing]),
            (false, false, vec![weak()], [Nothing, Nothing, Nothing]),
            (false, false, vec![strong()], [Nothing, Doubt, Doubt]),
            (true, false, vec![], [Doubt, Doubt, Nothing]),
            (
                true,
                false,
                vec![wording(), image(), reply()],
                [Doubt, Doubt, Nothing],
            ),
            (true, false, vec![weak()], [Doubt, Doubt, Doubt]),
            (true, false, vec![strong()], [Doubt, Doubt, Doubt]),
            (true, true, vec![], [Alert, Doubt, Nothing]),
            (
                true,
                true,
                vec![wording(), image(), reply()],
                [Alert, Doubt, Nothing],
            ),
            (true, true, vec![weak()], [Alert, Doubt, Doubt]),
            (true, true, vec![strong()], [Alert, Alert, Alert]),
            (true, true, vec![weak(), strong()], [Alert, Alert, Alert]),
        ];
        for (one_percent, tenth_percent, evidence, expected) in cases {
            let flagged = Flagged {
                one_percent,
                tenth_percent,
            };
            let found =
                [Rule::Model, Rule::Brief, Rule::Both].map(|rule| level(rule, flagged, &evidence));
            assert_eq!(found, expected, "{flagged:?} {evidence:?}");
        }
    }
}
