# 0005: The verdict needs evidence

Date: 2026-12-26. Status: accepted.

## Context

The model gives a score. The screen shows one of three levels, and a sentence that says why.

- The training mail is in English, and its legitimate part is from 2002. On made-up personal emails
  the score is often too high (`docs/brief-notes.md`, rows 2 and 8).
- A score has no sentence. "Check before you act" without a reason teaches nothing, and a person who
  sees it on the emails of friends stops reading it.
- Some facts are hard to explain in an honest email, like a program that looks like a PDF. We call
  them strong. The others are weak.

Three rules were measured side by side. "Over 1%" means over the threshold that was set so that at most
1% of the legitimate validation emails pass it.

| Rule | Alert | Doubt |
|---|---|---|
| `model` | score over 0.1% | score over 1% |
| `brief` | over 0.1% **and** a strong piece | over 1%, **or** a strong piece |
| `both` | over 0.1% **and** a strong piece | a strong piece, **or** over 1% **and** a weak piece that counts |

The numbers, from `docs/reports/core.md`, with the three changes below. Read its limits first.

| Rule | Phishing: alert | Phishing: doubt | Phishing: nothing | Legitimate: doubt | Personal, made up |
|---|---|---|---|---|---|
| `model` | 1184 of 1206 | 11 | 11 | 14 of 622 | 115 alerts and 78 doubts of 300 |
| `brief` | 372 of 1206 | 824 | 10 | 14 of 622 | 193 doubts of 300 |
| `both` | 372 of 1206 | 306 | 528 | 9 of 622 | nothing on all 300 |

No rule gives an alert on a legitimate email.

## Choice

The core ships `both` (`policy::RULE`). The score alone never gives an alert or a doubt.

Three changes to the evidence. Each line is measured with the ones above it, under `both`.

| Change | Legitimate: doubt | Phishing: alert, doubt, nothing | Other effect |
|---|---|---|---|
| Before | 11 of 622 | 376, 333, 497 | |
| `reply-elsewhere` stays in the list and no longer counts | 11 | 376, 302, 528 | It fires on 15% of legitimate mail and 5% of phishing |
| `link-to-ip` is weak when the text of the link shows the same address. It still counts | 9 | 372, 306, 528 | Doubts on spam: 59 to 39 of 285 |
| `known-wording` only when the text is in English | 9 | 372, 306, 528 | It fires on 970 phishing emails instead of 1099 |

Two more weak pieces never count. `known-wording` comes from the score, so it would count the same thing
twice. `remote-image` is in almost every newsletter.

## Refused

- **`brief`.** It misses 10 phishing emails only, but it doubts 64% of the made-up personal emails, and
  often without any reason to show.
- **A percentage on the main screen.** People read 60% as "probably fine". The score stays in the
  technical details.
- **Points for each piece of evidence, with a total.** It would be a second model, tuned by hand.
- **A level that says the email is fine.** No rule can know that.

## Consequences

- **528 of 1206 phishing emails (44%) get "Nothing suspicious found".** For 518 of them the score was
  over 1%, and we stay silent because we have no reason to give. The screen must say that this level
  proves nothing.
- The first change removed no doubt on this legitimate mail, and cost 31 doubts on phishing. We keep it
  because a reply to another domain is normal in a mailing list, so it is a poor reason.
- The language test also silences English emails that are too short to tell.
- The 1% threshold is exactly the score of 10 legitimate emails, and the last digits of a sum put them
  above it. All 9 doubts on legitimate mail come from there. A threshold between two scores would
  remove them, and it belongs in the export of mailguard.
- A strong piece alone gives a doubt, even when the score is low. The list of brands must stay careful.
- The survey of a mailbox of today (`docs/your-own-mail.md`) can show that this choice is wrong.
