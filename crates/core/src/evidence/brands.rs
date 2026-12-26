//! Brands that phishing borrows, with the domains they really write from.
//!
//! This is not the list of mailguard, and not its rule: the feature asks whether the domain
//! *contains* the brand, so `secure-paypal.example` passes. Here the domain must be on the list.
//!
//! Two mistakes are possible, and the worse one is to accuse a real email. So:
//!
//! - a brand whose domains are too many or uncertain is left out;
//! - a brand that is also a first name or a common word needs a second word;
//! - a domain where anybody can open a mailbox is left out when the company does not write from it.

use crate::evidence::browser::is_invisible;
use crate::psl::casefold;
use crate::tfidf::normalise;

pub(crate) struct Brand {
    pub name: &'static str,
    /// Small letters, no accents, no spaces. `applesupport` matches `Apple Support`.
    keys: &'static [&'static str],
    /// The brand owns each of them, and everything below.
    domains: &'static [&'static str],
}

const fn brand(
    name: &'static str,
    keys: &'static [&'static str],
    domains: &'static [&'static str],
) -> Brand {
    Brand {
        name,
        keys,
        domains,
    }
}

/// How many words of a display name can make one key: `l assurance maladie` has three.
const MAX_WORDS: usize = 5;

/// For the post office and for its parcels.
const LA_POSTE: &[&str] = &[
    "laposte.fr",
    "laposte.com",
    "laposte.net",
    "laposte.info",
    "colissimo.fr",
    "chronopost.fr",
    // The Swiss Post has the same name in French.
    "post.ch",
    "poste.ch",
    "swisspost.ch",
];

pub(crate) const BRANDS: &[Brand] = &[
    // Accounts, shops and streaming.
    brand(
        "PayPal",
        &["paypal"],
        &[
            "paypal.com",
            "paypal.fr",
            "paypal.ch",
            "paypal.de",
            "paypal.co.uk",
            "paypal.it",
            "paypal.es",
        ],
    ),
    brand(
        "Microsoft",
        &["microsoft", "microsoft365", "office365", "onedrive"],
        &[
            "microsoft.com",
            "microsoftonline.com",
            "mail.microsoft",
            "cloud.microsoft",
            "sharepointonline.com",
            "office.com",
            "office365.com",
            "microsoft365.com",
            "xbox.com",
        ],
    ),
    brand(
        "Google",
        &["google"],
        &[
            "google.com",
            "google.fr",
            "google.ch",
            "google.co.uk",
            "youtube.com",
        ],
    ),
    brand(
        "Apple",
        &[
            "appleid",
            "applesupport",
            "applepay",
            "applestore",
            "applesecurity",
            "assistanceapple",
            "supportapple",
            "serviceclientapple",
            "icloud",
            "itunes",
        ],
        &["apple.com", "icloud.com", "itunes.com"],
    ),
    brand(
        "Amazon",
        &["amazon", "amazonprime"],
        &[
            "amazon.com",
            "amazon.fr",
            "amazon.co.uk",
            "amazon.de",
            "amazon.it",
            "amazon.es",
            "amazon.nl",
            "amazon.ca",
            "amazon.com.be",
            "amazon.jobs",
            "amazon.pl",
            "amazon.se",
            "amazon.ie",
            "primevideo.com",
        ],
    ),
    brand("Netflix", &["netflix"], &["netflix.com"]),
    brand("Spotify", &["spotify"], &["spotify.com", "spotifymail.com"]),
    brand("Disney+", &["disneyplus"], &["disneyplus.com"]),
    brand(
        "Facebook",
        &["facebook"],
        &[
            "facebook.com",
            "facebookmail.com",
            "fb.com",
            "meta.com",
            "metamail.com",
        ],
    ),
    brand(
        "Instagram",
        &["instagram"],
        &[
            "instagram.com",
            "facebookmail.com",
            "facebook.com",
            "meta.com",
            "metamail.com",
        ],
    ),
    brand(
        "WhatsApp",
        &["whatsapp"],
        &[
            "whatsapp.com",
            "facebookmail.com",
            "facebook.com",
            "meta.com",
            "metamail.com",
        ],
    ),
    brand("LinkedIn", &["linkedin"], &["linkedin.com"]),
    brand(
        "Dropbox",
        &["dropbox"],
        &["dropbox.com", "dropboxmail.com", "dropboxsign.com"],
    ),
    brand("Docusign", &["docusign"], &["docusign.com", "docusign.net"]),
    brand(
        "Adobe",
        &["adobe"],
        &["adobe.com", "adobesign.com", "echosign.com"],
    ),
    brand("WeTransfer", &["wetransfer"], &["wetransfer.com"]),
    brand(
        "eBay",
        &["ebay"],
        &["ebay.com", "ebay.fr", "ebay.ch", "ebay.de", "ebay.co.uk"],
    ),
    brand("Booking.com", &["bookingcom"], &["booking.com"]),
    brand(
        "Airbnb",
        &["airbnb"],
        &["airbnb.com", "airbnb.fr", "airbnb.ch", "airbnb.co.uk"],
    ),
    brand("Leboncoin", &["leboncoin"], &["leboncoin.fr"]),
    brand("Coinbase", &["coinbase"], &["coinbase.com"]),
    brand(
        "OVHcloud",
        &["ovh", "ovhcloud"],
        &["ovh.com", "ovhcloud.com", "ovh.net"],
    ),
    brand(
        "Infomaniak",
        &["infomaniak"],
        &["infomaniak.com", "infomaniak.ch"],
    ),
    // Banks.
    brand("Revolut", &["revolut"], &["revolut.com"]),
    brand(
        "BoursoBank",
        &["boursobank", "boursorama"],
        &["boursobank.com", "boursorama.com", "boursorama.fr"],
    ),
    brand(
        "Société Générale",
        &["societegenerale"],
        &[
            "societegenerale.fr",
            "societegenerale.com",
            "socgen.com",
            "sg.fr",
        ],
    ),
    brand(
        "La Banque Postale",
        &["labanquepostale", "banquepostale"],
        &["labanquepostale.fr", "labanquepostale.com"],
    ),
    brand("PostFinance", &["postfinance"], &["postfinance.ch"]),
    brand("UBS", &["ubs"], &["ubs.com", "ubs.ch"]),
    brand("TWINT", &["twint"], &["twint.ch", "twint.com"]),
    brand(
        "Barclays",
        &["barclays"],
        &["barclays.co.uk", "barclays.com", "barclaycard.co.uk"],
    ),
    brand("NatWest", &["natwest"], &["natwest.com", "natwest.co.uk"]),
    brand(
        "Chase",
        &["chasebank", "jpmorganchase", "chaseonline"],
        &[
            "chase.com",
            "jpmorgan.com",
            "jpmchase.com",
            "jpmorganchase.com",
        ],
    ),
    brand(
        "Bank of America",
        &["bankofamerica"],
        &["bankofamerica.com", "bofa.com"],
    ),
    brand("Wells Fargo", &["wellsfargo"], &["wellsfargo.com"]),
    // Parcels and post offices.
    brand("La Poste", &["laposte"], LA_POSTE),
    brand("Colissimo", &["colissimo"], LA_POSTE),
    brand(
        "Swiss Post",
        &["swisspost", "lapostesuisse", "schweizerischepost"],
        &[
            "post.ch",
            "poste.ch",
            "posta.ch",
            "swisspost.ch",
            "swisspost.com",
        ],
    ),
    brand(
        "Chronopost",
        &["chronopost"],
        &["chronopost.fr", "chronopost.com", "pickup.fr", "laposte.fr"],
    ),
    brand(
        "Mondial Relay",
        &["mondialrelay"],
        &["mondialrelay.fr", "mondialrelay.com"],
    ),
    brand(
        "DHL",
        &["dhl"],
        &[
            "dhl.com",
            "dpdhl.com",
            "dhl-news.com",
            "dhl.de",
            "dhl.fr",
            "dhl.ch",
            "dhl.at",
            "dhl.it",
            "dhl.es",
            "dhl.be",
            "dhl.nl",
            "dhl.lu",
            "dhl.co.uk",
        ],
    ),
    brand("FedEx", &["fedex"], &["fedex.com"]),
    // "Follow ups" and "start-ups" are not the company.
    brand(
        "UPS",
        &[
            "upsexpress",
            "upsdelivery",
            "upstracking",
            "upsmychoice",
            "upsfrance",
            "upssuisse",
        ],
        &["ups.com", "upsemail.com"],
    ),
    brand(
        "DPD",
        &["dpd"],
        &[
            "dpd.com",
            "dpd.fr",
            "dpd.ch",
            "dpd.de",
            "dpd.co.uk",
            "dpdgroup.com",
        ],
    ),
    brand("USPS", &["usps"], &["usps.com", "usps.gov"]),
    brand(
        "Royal Mail",
        &["royalmail"],
        &["royalmail.com", "royalmail.co.uk"],
    ),
    // Phone companies.
    brand(
        "Orange",
        &[
            "orangefrance",
            "orangemobile",
            "orangefacture",
            "orangeserviceclient",
            "serviceclientorange",
            "orangebank",
        ],
        &["orange.fr", "orange.com", "orangebank.fr"],
    ),
    brand(
        "SFR",
        &["sfr", "redbysfr"],
        &[
            "sfr.fr",
            "sfr.com",
            "sfr.net",
            "red-by-sfr.fr",
            "sfrbusiness.fr",
        ],
    ),
    brand(
        "Bouygues Telecom",
        &["bouyguestelecom"],
        &["bouyguestelecom.fr", "bbox.fr"],
    ),
    brand("Swisscom", &["swisscom"], &["swisscom.com", "swisscom.ch"]),
    // Taxes, fines, trains and health insurance.
    brand(
        "impots.gouv.fr",
        &[
            "impotsgouv",
            "directiongeneraledesfinancespubliques",
            "dgfip",
        ],
        &["impots.gouv.fr", "finances.gouv.fr"],
    ),
    brand("ANTAI", &["antai"], &["antai.gouv.fr", "antai.fr"]),
    brand("Urssaf", &["urssaf"], &["urssaf.fr"]),
    // Without the article, any health insurer could match.
    brand(
        "l'Assurance Maladie",
        &["lassurancemaladie", "compteameli", "amelifr"],
        &["ameli.fr", "assurance-maladie.fr"],
    ),
    brand(
        "Administration fédérale des contributions",
        &[
            "administrationfederaledescontributions",
            "eidgenossischesteuerverwaltung",
        ],
        &["admin.ch"],
    ),
    brand(
        "HMRC",
        &["hmrc", "hmrevenue"],
        &[
            "hmrc.gov.uk",
            "tax.service.gov.uk",
            "notifications.service.gov.uk",
            "govdelivery.com",
        ],
    ),
    brand(
        "IRS",
        &["irs", "internalrevenueservice"],
        &["irs.gov", "govdelivery.com"],
    ),
    brand(
        "CFF",
        &["sbbcff", "cffffs", "swisspass"],
        &["sbb.ch", "cff.ch", "ffs.ch", "swisspass.ch"],
    ),
    brand("Helsana", &["helsana"], &["helsana.ch"]),
    brand("Groupe Mutuel", &["groupemutuel"], &["groupemutuel.ch"]),
];

/// The brand that `name` announces, when `address` belongs to none of the brands it announces.
pub(crate) fn borrowed_brand(name: &str, address: &str) -> Option<&'static str> {
    if is_bounce_of_exchange(name, address) {
        return None;
    }
    let named = brands_named(name);
    let host = casefold(address.rsplit('@').next().unwrap_or(""));
    let is_own = |brand: &&Brand| brand.domains.iter().any(|domain| is_below(&host, domain));
    if named.iter().any(is_own) {
        return None;
    }
    named.first().map(|brand| brand.name)
}

/// Exchange, the mail server of many companies, signs "Microsoft Outlook" when it returns an email. The
/// address is then in the domain of the company.
fn is_bounce_of_exchange(name: &str, address: &str) -> bool {
    let user = address.split('@').next().unwrap_or("").to_ascii_lowercase();
    name.trim().eq_ignore_ascii_case("Microsoft Outlook")
        && (user == "postmaster" || user.starts_with("microsoftexchange"))
}

/// `mail.paypal.com` and `paypal.com` are below `paypal.com`. `mypaypal.com` is not.
fn is_below(host: &str, domain: &str) -> bool {
    host.strip_suffix(domain)
        .is_some_and(|before| before.is_empty() || before.ends_with('.'))
}

/// Whole words only, glued together: `Pay Pal` is `paypal`, `Pineapple` is not `apple`. The longest
/// match comes first, so `La Poste Suisse` is not the French one.
fn brands_named(name: &str) -> Vec<&'static Brand> {
    let visible: String = name
        .chars()
        .filter(|c| !is_invisible(*c))
        .map(|c| if matches!(c, '™' | '℠') { ' ' } else { c })
        .collect();
    let plain = normalise(&visible);
    let words: Vec<&str> = plain
        .as_str()
        .split(|c: char| !c.is_alphanumeric())
        .filter(|word| !word.is_empty())
        .collect();
    let mut found: Vec<(usize, &Brand)> = Vec::new();
    for start in 0..words.len() {
        let mut run = String::new();
        for word in words.iter().skip(start).take(MAX_WORDS) {
            run.push_str(word);
            let known = BRANDS.iter().filter(|it| it.keys.contains(&run.as_str()));
            found.extend(known.map(|brand| (run.len(), brand)));
        }
    }
    // A stable sort: two matches of the same length stay in the order of the name.
    found.sort_by_key(|(length, _)| std::cmp::Reverse(*length));
    found.into_iter().map(|(_, brand)| brand).collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::psl::registrable_domain;

    #[test]
    fn the_list_is_well_written() {
        for brand in BRANDS {
            for key in brand.keys {
                let is_plain = |c: char| c.is_ascii_lowercase() || c.is_ascii_digit();
                assert!(key.chars().all(is_plain), "{key}");
            }
            for domain in brand.domains {
                // Never a bare suffix like `co.uk`, where anybody can have a name.
                assert!(registrable_domain(domain).is_some(), "{domain}");
            }
        }
        assert!((40..=60).contains(&BRANDS.len()), "{}", BRANDS.len());
    }

    #[test]
    fn a_borrowed_name() {
        for (name, address, expected) in [
            ("PayPal Security", "x@secure-paypal.example", Some("PayPal")),
            ("Pay Pal", "x@paypal.com.evil.example", Some("PayPal")),
            (
                "P\u{e0}y\u{200b}P\u{e2}l™",
                "x@evil.example",
                Some("PayPal"),
            ),
            (
                "Votre banque Société Générale",
                "x@evil.example",
                Some("Société Générale"),
            ),
            ("Colissimo", "x@evil.example", Some("Colissimo")),
            // Only the bounces of Exchange may use this name.
            ("Microsoft Outlook", "help@firm.example", Some("Microsoft")),
            (
                "Microsoft Outlook",
                "postmaster2@firm.example",
                Some("Microsoft"),
            ),
            (
                "Microsoft Support",
                "postmaster@firm.example",
                Some("Microsoft"),
            ),
            ("La Poste Suisse", "x@evil.example", Some("Swiss Post")),
            ("Apple Support", "x@evil.example", Some("Apple")),
            ("PayPal", "x@localhost", Some("PayPal")),
            ("PayPal", "x@mypaypal.com", Some("PayPal")),
        ] {
            assert_eq!(borrowed_brand(name, address), expected, "{name}");
        }
    }

    #[test]
    fn an_honest_name() {
        for (name, address) in [
            ("PayPal", "service@mail.paypal.com"),
            ("La Poste", "x@notifications.post.ch"),
            ("Amazon", "x@amazon.com.be"),
            ("Amazon Prime", "x@primevideo.com"),
            ("Colissimo", "x@notif.laposte.fr"),
            ("La Poste", "x@colissimo.fr"),
            ("Facebook", "x@metamail.com"),
            ("Microsoft Outlook", "postmaster@firm.example"),
            (
                "Microsoft Outlook",
                "MicrosoftExchange329e71ec@firm.example",
            ),
            ("Impots.gouv.fr", "x@impots.gouv.fr"),
            // The sender belongs to one of the two brands.
            ("PayPal via Google", "x@google.com"),
            ("Chase Martin", "chase@home.example"),
            ("Orange Blossom", "x@flowers.example"),
            ("Apple Pie Bakery", "x@bakery.example"),
            ("Follow ups", "x@office.example"),
            ("Pineapple", "x@fruit.example"),
            ("", "x@evil.example"),
        ] {
            assert_eq!(borrowed_brand(name, address), None, "{name}");
        }
    }
}
