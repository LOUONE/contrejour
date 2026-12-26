//! Is a text in English? The words of the model come from English mail, so in another language they
//! mean nothing.

/// Very common words of English. A word that is also common in French, German, Italian or Spanish is
/// not here: `me`, `on`, `was`, `all`, `or`, `an`, `will`, `also`.
const COMMON: &[&str] = &[
    "the", "and", "of", "to", "is", "are", "be", "been", "am", "you", "your", "this", "that",
    "these", "with", "for", "have", "has", "not", "but", "it", "its", "we", "us", "our", "they",
    "them", "their", "there", "from", "by", "at", "if", "can", "could", "should", "would", "may",
    "do", "my", "any", "here", "what", "when", "which", "who", "how", "then", "than", "only",
    "because", "after", "before", "below", "within", "into", "up", "out", "now", "need", "please",
    "i'm", "don't",
];

/// Fewer than this many, and a brand or a quoted title could be the reason.
const MIN_COMMON: usize = 3;

/// One word in five. In English prose it is about one in three, and in the four other languages about
/// zero. An English title inside a French email stays below.
const ONE_IN: usize = 5;

/// "No" also means "too short to tell".
pub(crate) fn is_english(texts: &[&str]) -> bool {
    let (mut words, mut common) = (0_usize, 0_usize);
    for word in texts.iter().flat_map(|text| text.split_whitespace()) {
        let word = word.trim_matches(|c: char| !c.is_alphabetic());
        // An address, a number or a piece of code belongs to no language.
        let is_word = |c: char| c.is_alphabetic() || matches!(c, '\'' | '\u{2019}' | '-');
        if word.is_empty() || !word.chars().all(is_word) {
            continue;
        }
        words += 1;
        let word = word.replace('\u{2019}', "'");
        common += usize::from(COMMON.iter().any(|it| it.eq_ignore_ascii_case(&word)));
    }
    common >= MIN_COMMON && common * ONE_IN >= words
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn english_texts() {
        for text in [
            "Dear customer, your account is suspended. Please verify your password at \
             http://a.example/login within 24 hours.",
            "Click here to verify your account.",
            "Hi Sam,\n\nI\u{2019}m at the station. Can you bring the blue bag?\n\nLouise",
            "We noticed unusual activity. To restore access, confirm the card linked to your profile.",
            "THE PARCEL IS WAITING FOR YOU",
        ] {
            assert!(is_english(&[text]), "{text}");
        }
        // The paragraphs of one email count together.
        assert!(is_english(&["Is it here?", "Thank you", "The team"]));
    }

    #[test]
    fn other_languages() {
        for text in [
            "Bonjour, votre compte est suspendu. Merci de confirmer votre mot de passe sous 24 heures \
             pour \u{e9}viter la fermeture de votre dossier. On peut vous aider par email.",
            "Salut ! On mange \u{e0} la maison vendredi, tu me dis si tu viens ? Le train est \u{e0} 18 h.",
            "Sehr geehrter Kunde, Ihr Konto wurde gesperrt. Bitte best\u{e4}tigen Sie Ihr Passwort \
             innerhalb von 24 Stunden, sonst wird es gel\u{f6}scht. Was ist passiert? Die Bank hilft.",
            "Gentile cliente, il suo conto \u{e8} stato sospeso. Per favore confermi la password entro \
             24 ore, altrimenti verr\u{e0} chiuso. Non rispondere a questo messaggio.",
            "Estimado cliente, su cuenta ha sido suspendida. Por favor confirme su contrase\u{f1}a en \
             24 horas o ser\u{e1} cerrada. No responda a este mensaje, me lo dice el banco.",
        ] {
            assert!(!is_english(&[text]), "{text}");
        }
    }

    #[test]
    fn a_little_english_in_another_language_is_not_enough() {
        for text in [
            "Bonjour, le nouvel album The Best of You and Me est disponible. Vous pouvez l'\u{e9}couter \
             d\u{e8}s maintenant dans votre biblioth\u{e8}que, ou l'acheter dans notre boutique.",
            "Hallo zusammen, das Meeting zum Thema State of the Art ist am Montag um zehn Uhr im \
             gro\u{df}en Saal. Bitte bringt eure Notizen und den Laptop mit.",
        ] {
            assert!(!is_english(&[text]), "{text}");
        }
    }

    #[test]
    fn too_short_to_tell() {
        for text in [
            "",
            "OK",
            "Your invoice",
            "Verify your account",
            "http://the.example/to/you",
            "1 2 3",
        ] {
            assert!(!is_english(&[text]), "{text}");
        }
    }
}
