# Contrejour

[![CI](https://github.com/LOUONE/contrejour/actions/workflows/ci.yml/badge.svg)](https://github.com/LOUONE/contrejour/actions/workflows/ci.yml)

Open a suspicious email and see what it hides: where its links really go, who really wrote it, what the
attached file really is. Everything happens in your browser. The email is never sent anywhere.

**[Open the page](https://contrejour-lemon.vercel.app)**, in French or in English.

<img src="docs/demo/contrejour.webp" alt="A letter held against a sunrise. As the sun moves behind the paper, the real address of a link appears between the lines, and the page says: Don't click." width="820">

*Contre-jour* is French for "against the light", the way you hold a banknote up to a window to check it.

## Why

When you are not sure about an email, the usual advice is to look at the sender and the links. Mail apps
make that hard, above all on a phone. The other option is to upload the email to a website, which means
giving a private message to a stranger.

So this one runs on your side. The page is a single file, 1.1 MB once compressed, with the program and the
model inside. Once it is open you can turn the wifi off, and it still works.

## What it finds

- A link that shows one site and opens another, or a bare IP address
- A known brand in the name, and a domain that is not theirs
- `paypal.com@evil.example`, where the browser ignores everything before the `@`
- A program that looks like a document
- Requests for a password, a card or a code, and deadlines that rush you

Each finding points at the passage in the email, with a sentence that says why it matters. The full list
is in [docs/evidence.md](docs/evidence.md).

## How well it works

On the validation emails of [mailguard](https://github.com/LOUONE/mailguard), where the model comes from:

| | "Don't click" | "Check first" | No warning |
|---|---|---|---|
| 1,206 phishing emails | 31% | 28% | 41% |
| 622 honest emails | 0% | 0% | 100% |

**It misses four phishing emails out of ten.** That is a choice. The model alone flags 99% of them, but the
honest mail that it learnt from is from 2002, and it also flags two thirds of the 300 ordinary messages that
we made up to test it. So a high score is not enough: the page only warns when it can show you a reason.
[ADR 0005](docs/adr/0005-the-verdict-needs-evidence.md) has the three rules that we compared.

These emails also served to set the thresholds, so expect worse on the mail of today. I have not measured it
on a recent mailbox yet, and nobody else has tested the page. To count the false alarms on your own mail, on
your own computer, there is a command that only prints totals:
[docs/your-own-mail.md](docs/your-own-mail.md).

## How it works

```
 .eml file ──> Web Worker ─────────────────────────────> page
               Rust core, compiled to WebAssembly        React
               parse, features, 1 MB of model,           shows text only,
               evidence, verdict                         never HTML
```

- **Rust core** (`crates/core`). Reads MIME and HTML, computes the features, runs the trees and their
  SHAP values, collects the evidence. No `unsafe`. The model was trained in Python, and the core gives the
  same verdict as Python on all 2,113 validation emails, field by field.
- **React app** (`web/`). It receives a `Report` and shows it. The landscape and the paper are two small
  shaders that share one sun.
- **No connection.** The Content Security Policy allows none. A test plays the attacker in Chromium,
  Firefox and WebKit, and reads what the servers receive. It also found the exits that a policy cannot
  close: [the results](docs/reports/zero-network.md), [the threat model](docs/threat-model.md).

## Run it

You need `rustup`, `make`, `python3`, `brotli` and Node 24.

```
make setup      # wasm-bindgen-cli and the web dependencies
make serve      # build, then open http://127.0.0.1:4173
make check      # format, lint, tests, build
make setup-e2e  # the three test browsers
make e2e        # the screen, then the attacker, in three browsers
```

`make` alone lists the rest.

## More

- [Decisions](docs/adr), one page each, with what was refused
- [How the screen behaves](docs/design.md) and [the visual identity](DESIGN.md)
- [Working with a coding agent](docs/working-with-an-agent.md): I built this with Claude Code. The rules
  I gave it, what went wrong, and what caught it

## Credits

The model learnt from the phishing corpus of [Jose Nazario](https://monkey.org/~jose/phishing/) (CC BY 4.0)
and the [SpamAssassin public corpus](https://spamassassin.apache.org/old/publiccorpus/). No message from
them is in this repository.

The fonts are [Schibsted Grotesk](https://github.com/schibsted/schibsted-grotesk) and
[Atkinson Hyperlegible Mono](https://github.com/googlefonts/atkinson-hyperlegible-next-mono), under the
SIL Open Font License. The names of domains come from the
[Public Suffix List](https://publicsuffix.org) (MPL 2.0). Their licences are at the end of the page.

MIT licence. Louis Forrer, 2026.
