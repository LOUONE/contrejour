# The evidence

What the core looks for in an email, and how much each finding weighs. The choice of the verdict is in
[ADR 0005](adr/0005-the-verdict-needs-evidence.md), and how often each kind fires is in
[core.md](reports/core.md).

## Two families of functions

- **Features** go into the model. They copy mailguard, mistakes included, because the model was trained
  on them.
- **Evidence** is what a person reads. It is stricter, it reads a link like a browser does, and it works
  in French and in English. It never changes a feature.

The two really differ. For mailguard, "PayPal Security" at `secure-paypal.example` is fine, because the
domain contains the brand. For a person it is not PayPal.

## The kinds

| Kind | Strength | When |
|---|---|---|
| `brand-mismatch` | strong | The display name names a known brand, and the sender's domain is not one of its domains |
| `link-to-ip` | strong | The host of a link is an IP address, however it is written: `203.0.113.9`, octal, hexadecimal, one integer. Weak when the text of the link shows the same address |
| `link-with-decoy` | strong | `http://paypal.com@evil.example`: a domain stands before the `@`, where the browser ignores it |
| `disguised-file` | strong | The name or the declared type says document, and the file is a program: `facture.pdf.exe`, or a "PDF" that starts with `MZ` |
| `link-elsewhere` | weak | The text of the link names a domain, and the link goes to another one |
| `unverified-sender` | weak | `dmarc=fail` in the first `Authentication-Results` header |
| `asks-secrets` | weak | The text asks for a password, a card, a code or an identity document |
| `deadline` | weak | "within 24 hours", "sous 48 h", "dans les deux jours" |
| `reply-elsewhere` | weak | The reply would go to another domain |
| `known-wording` | weak, never counts | The words push the score up, the score is over the 1% threshold, and the text is in English |
| `remote-image` | weak, never counts | An image would be loaded from a server |

"Domain" means the registrable one: `mail.example.co.uk` and `example.co.uk` are the same.

A few choices behind this table:

- `link-elsewhere` is weak because honest newsletters do it too: their links go through a service that
  counts the clicks.
- The authentication header never reassures. Anyone can write one, so only a failure counts.
- A brand that is also a first name or a common word ("Chase", "Orange") needs a second word, or is left
  out. The list has brands that French and Swiss readers know.
- At most five pieces of each kind are listed. An email with a thousand links to a thousand servers does
  not give a thousand lines.

## The sheet

It shows what a mail client would show: the HTML part when there is one, otherwise the plain text.

- Text only, in paragraphs. Links are pieces of text with the host that they open.
- An image is one line with its host.
- At most 20,000 characters and 400 blocks. The page says so when the end is missing.
- Invisible characters, and those that reverse the reading order, are kept. The interface shows them.
