//! Sentences that rush the reader or ask for a secret, in French and in English.
//!
//! The patterns are short lists of whole words, without accents and in small letters. They would
//! rather miss a sentence than accuse an honest one, so a promise ("we ship within 24 hours") and a
//! warning ("never send your password") are recognised and left alone.

use std::ops::Range;

use crate::evidence::browser::is_invisible;
use crate::report::{Finding, Secret};
use crate::tfidf::normalise;

/// A longer time does not press anybody. "Return it within 14 days" is a normal sentence.
const LONGEST_DEADLINE: u32 = 72;

/// What comes before the number. When the second list is not empty, one of its words must follow the
/// unit: "you have 24 hours to", but not "you have 2 days of holiday".
const OPENINGS: &[(&str, &[&str])] = &[
    ("within", &[]),
    ("within the next", &[]),
    ("sous", &[]),
    ("dans les", &[]),
    ("dans un delai de", &[]),
    ("you have", &["to", "left"]),
    ("you have only", &["to", "left"]),
    ("vous avez", &["pour"]),
    ("il vous reste", &["pour"]),
];

const NUMBERS: &[(&str, u32)] = &[
    ("one", 1),
    ("two", 2),
    ("three", 3),
    ("twenty four", 24),
    ("forty eight", 48),
    ("seventy two", 72),
    ("une", 1),
    ("deux", 2),
    ("trois", 3),
    ("vingt quatre", 24),
    ("quarante huit", 48),
    ("soixante douze", 72),
];

const HOURS: &[&str] = &["h", "hr", "hrs", "hour", "hours", "heure", "heures"];
const DAYS: &[&str] = &["day", "days", "jour", "jours"];

/// A shop that says how fast it works. One of the two words before the deadline.
const SERVICE: &[&str] = &[
    "ship",
    "ships",
    "shipped",
    "shipping",
    "deliver",
    "delivers",
    "delivered",
    "delivery",
    "dispatch",
    "dispatched",
    "refund",
    "refunded",
    "arrive",
    "arrives",
    "livre",
    "livree",
    "livres",
    "livrees",
    "livraison",
    "livrons",
    "expedie",
    "expediee",
    "expedies",
    "expedition",
    "expedions",
    "rembourse",
    "remboursee",
    "remboursement",
];

/// "We will reply within 24 hours", "je te réponds sous 48 h": a first person, then one of these.
const FIRST_PERSON: &[&str] = &["i", "we", "je", "j", "nous", "on"];
const PROMISES: &[&str] = &[
    "reply",
    "respond",
    "answer",
    "back",
    "contact",
    "call",
    "process",
    "send",
    "reponds",
    "repond",
    "repondrai",
    "repondrons",
    "reponse",
    "recontacte",
    "recontacterons",
    "contacterons",
    "rappelle",
    "rappellerons",
    "traiterons",
    "reviens",
    "reviendrons",
    "envoie",
    "enverrons",
];

/// "within 24 hours of delivery" starts later, unless what starts it is this very email.
const STARTS_LATER: &[&str] = &[
    "of",
    "after",
    "from",
    "following",
    "apres",
    "suivant",
    "de",
    "ouvres",
    "ouvrables",
];
const THIS_EMAIL: &[&str] = &[
    "this",
    "receiving",
    "receipt",
    "email",
    "message",
    "reception",
    "ce",
    "cet",
];

/// Verbs that ask the reader to give something.
const GIVE: &[&str] = &[
    "send",
    "give",
    "provide",
    "reply with",
    "forward",
    "share",
    "submit",
    "envoyez",
    "envoyer",
    "envoie",
    "donnez",
    "donner",
    "donne",
    "communiquez",
    "communiquer",
    "communique",
    "transmettez",
    "transmettre",
    "transmets",
    "fournissez",
    "fournir",
    "fournis",
    "indiquez",
    "indiquer",
    "indique",
];

/// Verbs that ask to write it somewhere. `entre` is left out: it also means "between".
const TYPE: &[&str] = &[
    "enter",
    "confirm",
    "verify",
    "validate",
    "type",
    "fill in",
    "update your",
    "confirmez",
    "confirmer",
    "confirme",
    "verifiez",
    "verifier",
    "verifie",
    "validez",
    "valider",
    "valide",
    "saisissez",
    "saisir",
    "saisis",
    "entrez",
    "entrer",
    "renseignez",
    "renseigner",
    "renseigne",
    "mettez a jour",
    "mettre a jour",
];

/// How many words may stand between the verb and the secret.
const REACH: usize = 7;

const SECRETS: &[(Secret, &str)] = &[
    (Secret::Password, "password"),
    (Secret::Password, "passwords"),
    (Secret::Password, "passcode"),
    (Secret::Password, "mot de passe"),
    (Secret::Password, "mots de passe"),
    (Secret::Card, "card number"),
    (Secret::Card, "card details"),
    (Secret::Card, "card information"),
    (Secret::Card, "credit card"),
    (Secret::Card, "debit card"),
    (Secret::Card, "bank card"),
    (Secret::Card, "payment details"),
    (Secret::Card, "payment information"),
    (Secret::Card, "cvv"),
    (Secret::Card, "carte bancaire"),
    (Secret::Card, "carte bleue"),
    (Secret::Card, "carte de credit"),
    (Secret::Card, "numero de carte"),
    (Secret::Card, "cryptogramme"),
    (Secret::Card, "informations de paiement"),
    (Secret::Code, "your pin"),
    (Secret::Code, "pin code"),
    (Secret::Code, "code pin"),
    (Secret::Code, "code secret"),
    (Secret::Code, "code confidentiel"),
    (Secret::Identity, "passport"),
    (Secret::Identity, "id card"),
    (Secret::Identity, "identity card"),
    (Secret::Identity, "driving licence"),
    (Secret::Identity, "social security number"),
    (Secret::Identity, "date of birth"),
    (Secret::Identity, "passeport"),
    (Secret::Identity, "piece d identite"),
    (Secret::Identity, "carte d identite"),
    (Secret::Identity, "permis de conduire"),
    (Secret::Identity, "numero de securite sociale"),
    (Secret::Identity, "numero avs"),
    (Secret::Identity, "date de naissance"),
];

/// Typing one of these on a site is normal. Sending it to somebody is not.
const CODES_TO_KEEP: &[&str] = &[
    "verification code",
    "security code",
    "one time code",
    "sms code",
    "code sms",
    "code de verification",
    "code de securite",
    "code de validation",
    "code recu",
];

const NEGATIONS: &[&str] = &[
    "not", "never", "no", "don", "doesn", "won", "cannot", "without", "nobody", "ne", "n", "pas",
    "jamais", "sans", "aucun", "aucune", "personne",
];

/// The findings of a text, with the bytes of the text that say so.
pub(crate) fn find(text: &str) -> Vec<(Range<usize>, Finding)> {
    let mut found = Vec::new();
    for sentence in sentences(text) {
        find_deadlines(&sentence, &mut found);
        find_secrets(&sentence, &mut found);
    }
    found
}

/// A word in small letters and without accents, and its place in the original text.
struct Word {
    text: String,
    range: Range<usize>,
}

/// Cuts at `.`, `!`, `?` and `;` when a space follows. Digits and letters are separate words, so
/// `24h` is `24` and `h`.
fn sentences(text: &str) -> Vec<Vec<Word>> {
    let plain = normalise(text);
    let mut sentences = Vec::new();
    let mut sentence = Vec::new();
    // The word being read, and where it starts.
    let mut open: Option<(String, usize)> = None;
    let mut previous = ' ';
    // The space at the end closes the last word.
    let end = [(plain.as_str().len(), ' ')];
    for (at, c) in plain.as_str().char_indices().chain(end) {
        if is_invisible(c) {
            continue;
        }
        let goes_on = c.is_alphanumeric() && c.is_numeric() == previous.is_numeric();
        if !goes_on && let Some((text, start)) = open.take() {
            let range = plain.original_range(&(start..at));
            sentence.push(Word { text, range });
        }
        if c.is_whitespace() && matches!(previous, '.' | '!' | '?' | ';') {
            sentences.push(std::mem::take(&mut sentence));
        }
        if c.is_alphanumeric() {
            let (word, _) = open.get_or_insert_with(|| (String::new(), at));
            word.push(c);
        }
        previous = c;
    }
    sentences.push(sentence);
    sentences
}

/// The words after `phrase`, when `words` starts with it.
fn after<'a>(words: &'a [Word], phrase: &str) -> Option<&'a [Word]> {
    let mut rest = words;
    for expected in phrase.split(' ') {
        let (first, others) = rest.split_first()?;
        if first.text != expected {
            return None;
        }
        rest = others;
    }
    Some(rest)
}

/// The same with a list of phrases. The first one that matches wins.
fn after_any<'a>(words: &'a [Word], phrases: &[&str]) -> Option<&'a [Word]> {
    phrases.iter().find_map(|phrase| after(words, phrase))
}

fn has_one_of(words: &[Word], list: &[&str]) -> bool {
    words.iter().any(|word| list.contains(&word.text.as_str()))
}

/// The bytes from the first word of `words` to the last word before `rest`, which is its end.
fn range_before(words: &[Word], rest: &[Word]) -> Range<usize> {
    let last = words.len().saturating_sub(rest.len() + 1);
    let start = words.first().map_or(0, |word| word.range.start);
    start..words.get(last).map_or(start, |word| word.range.end)
}

fn find_deadlines(sentence: &[Word], found: &mut Vec<(Range<usize>, Finding)>) {
    // The first promise word that comes after a first person: what follows it is a promise.
    let person = sentence
        .iter()
        .position(|word| FIRST_PERSON.contains(&word.text.as_str()));
    let promise = person.and_then(|person| {
        let is_promise = |word: &Word| PROMISES.contains(&word.text.as_str());
        let after_person = sentence.get(person..)?.iter().position(is_promise)?;
        Some(person + after_person)
    });
    for start in 0..sentence.len() {
        let (Some(before), Some(words)) = (sentence.get(..start), sentence.get(start..)) else {
            break;
        };
        let Some((hours, rest)) = deadline_at(words) else {
            continue;
        };
        let nearby = before.get(start.saturating_sub(2)..).unwrap_or(before);
        let is_promised = promise.is_some_and(|at| at < start);
        if !is_promised && !has_one_of(nearby, SERVICE) && !starts_later(rest) {
            found.push((range_before(words, rest), Finding::Deadline { hours }));
        }
    }
}

/// The hours of the deadline that `words` starts with, and the words after it.
fn deadline_at(words: &[Word]) -> Option<(u32, &[Word])> {
    OPENINGS.iter().find_map(|(opening, followers)| {
        let rest = after(words, opening)?;
        let (number, rest) = number_at(rest)?;
        let rest = after_any(rest, &["prochaines", "prochains"]).unwrap_or(rest);
        let (unit, rest) = match (after_any(rest, HOURS), after_any(rest, DAYS)) {
            (Some(rest), _) => (1, rest),
            (None, Some(rest)) => (24, rest),
            (None, None) => return None,
        };
        let hours = number.checked_mul(unit)?;
        let follows = followers.is_empty() || after_any(rest, followers).is_some();
        (follows && (1..=LONGEST_DEADLINE).contains(&hours)).then_some((hours, rest))
    })
}

fn number_at(words: &[Word]) -> Option<(u32, &[Word])> {
    let (first, rest) = words.split_first()?;
    if let Ok(number) = first.text.parse() {
        return Some((number, rest));
    }
    NUMBERS
        .iter()
        .find_map(|(name, number)| Some((*number, after(words, name)?)))
}

fn starts_later(rest: &[Word]) -> bool {
    let next = rest.get(..5).unwrap_or(rest);
    after_any(rest, STARTS_LATER).is_some() && !has_one_of(next, THIS_EMAIL)
}

fn find_secrets(sentence: &[Word], found: &mut Vec<(Range<usize>, Finding)>) {
    for start in 0..sentence.len() {
        let Some(words) = sentence.get(start..) else {
            break;
        };
        // "Never send your password": the reader is warned, not asked.
        if has_one_of(words.get(..1).unwrap_or(&[]), NEGATIONS) {
            break;
        }
        let gives = after_any(words, GIVE);
        let Some(rest) = gives.or_else(|| after_any(words, TYPE)) else {
            continue;
        };
        if let Some((what, rest)) = secret_after(rest, gives.is_some()) {
            found.push((range_before(words, rest), Finding::AsksSecrets { what }));
        }
    }
}

/// The first secret that the next words name, and the words after it.
fn secret_after(words: &[Word], gives: bool) -> Option<(Secret, &[Word])> {
    let codes: &[&str] = if gives { CODES_TO_KEEP } else { &[] };
    for start in 0..=REACH {
        let rest = words.get(start..)?;
        if has_one_of(rest.get(..1).unwrap_or(&[]), NEGATIONS) {
            return None;
        }
        let known = SECRETS
            .iter()
            .find_map(|(what, name)| Some((*what, after(rest, name)?)));
        let code = || Some((Secret::Code, after_any(rest, codes)?));
        if let Some(found) = known.or_else(code) {
            return Some(found);
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    /// The passages, each with a short form of its finding.
    fn passages(text: &str) -> Vec<(String, String)> {
        find(text)
            .into_iter()
            .map(|(range, finding)| {
                let what = match finding {
                    Finding::Deadline { hours } => hours.to_string(),
                    Finding::AsksSecrets { what } => format!("{what:?}"),
                    other => panic!("{other:?}"),
                };
                (text[range].to_owned(), what)
            })
            .collect()
    }

    #[track_caller]
    fn says(text: &str, passage: &str, what: &str) {
        assert_eq!(passages(text), [(passage.to_owned(), what.to_owned())]);
    }

    #[test]
    fn deadlines_that_press() {
        for (text, passage, hours) in [
            (
                "Your account will be closed within 24 hours.",
                "within 24 hours",
                "24",
            ),
            ("Pay WITHIN 48HRS or lose it", "WITHIN 48HRS", "48"),
            (
                "Act within twenty-four hours!",
                "within twenty-four hours",
                "24",
            ),
            (
                "Confirm within 24 hours of receiving this email",
                "within 24 hours",
                "24",
            ),
            (
                "We will close your account within 2 days",
                "within 2 days",
                "48",
            ),
            ("You have 24 hours to pay", "You have 24 hours", "24"),
            ("Votre livraison sera annulée sous 48 h.", "sous 48 h", "48"),
            ("Répondez sous 24h", "sous 24h", "24"),
            ("À régler dans les deux jours", "dans les deux jours", "48"),
            (
                "dans un de\u{301}lai de 24 heures",
                "dans un de\u{301}lai de 24 heures",
                "24",
            ),
            (
                "Il vous reste 12 heures pour payer",
                "Il vous reste 12 heures",
                "12",
            ),
            ("with\u{200b}in 24 hours", "with\u{200b}in 24 hours", "24"),
        ] {
            says(text, passage, hours);
        }
    }

    #[test]
    fn deadlines_that_press_nobody() {
        for text in [
            "Within 24 hours of delivery we ship the rest.",
            "We ship within 24 hours.",
            "Your order will be delivered within 2 days.",
            "We will reply within 24 hours.",
            "Return it within 14 days.",
            "Three logins within the last 24 hours",
            "Livraison sous 48 h",
            "Votre colis sera livré sous 48h",
            "Nous vous répondrons sous 24 heures.",
            "Je reviens dans les deux jours",
            "Vous avez 2 jours de congé",
            "Ouvert 24h/24",
            "sous 0 h, sous 99999999999 h, sous 4000000000 jours",
        ] {
            assert_eq!(passages(text), [], "{text}");
        }
    }

    #[test]
    fn somebody_asks_for_a_secret() {
        for (text, passage, what) in [
            (
                "Please verify your password now",
                "verify your password",
                "Password",
            ),
            (
                "Enter your username and password",
                "Enter your username and password",
                "Password",
            ),
            (
                "Confirmez votre mot de passe.",
                "Confirmez votre mot de passe",
                "Password",
            ),
            (
                "CONFIRMEZ votre numéro de carte",
                "CONFIRMEZ votre numéro de carte",
                "Card",
            ),
            (
                "Update your payment details",
                "Update your payment details",
                "Card",
            ),
            (
                "Send me the verification code",
                "Send me the verification code",
                "Code",
            ),
            (
                "Saisissez votre code PIN",
                "Saisissez votre code PIN",
                "Code",
            ),
            (
                "Envoyez une copie de votre pièce d’identité",
                "Envoyez une copie de votre pièce d’identité",
                "Identity",
            ),
        ] {
            says(text, passage, what);
        }
    }

    #[test]
    fn nobody_asks_for_a_secret() {
        for text in [
            "Never share your password.",
            "We will never ask you to confirm your password",
            "Don't send your card number by email",
            "Ne communiquez jamais votre mot de passe",
            "Please confirm your dietary needs. My passport is at home.",
            "Enter the verification code 123456 to sign in",
            "Your password was changed",
            "Une réunion entre nous, le mot de passe du wifi est au mur",
            "Bring your passport",
        ] {
            assert_eq!(passages(text), [], "{text}");
        }
    }
}
