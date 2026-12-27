# 0005: The verdict needs evidence

Date: 2026-12-26. Status: accepted.

## Context

The model gives a score. The screen shows one of three levels, and a sentence that says why.

- The training mail is in English, and its legitimate part is from 2002. On made-up personal emails the
  score is far too often high.
- A score has no sentence. "Check before you act" without a reason teaches nothing, and a person who
  sees it on the emails of friends stops reading it.
- Some facts are hard to explain in an honest email, like a program that looks like a PDF. We call them
  strong. The others are weak.

Three rules were measured side by side. "Over 1%" means over the threshold that was set so that at most
1% of the legitimate validation emails pass it.

| Rule | Alert | Doubt |
|---|---|---|
| `model` | score over 0.1% | score over 1% |
| `either` | over 0.1% **and** a strong piece | over 1%, **or** a strong piece |
| `both` | over 0.1% **and** a strong piece | a strong piece, **or** over 1% **and** a weak piece that counts |

The numbers come from `docs/reports/core.md`. Read its limits first.

| Rule | Phishing: alert, doubt, nothing (of 1206) | Legitimate: doubt (of 622) | Personal, made up (of 300) |
|---|---|---|---|
| `model` | 1184, 11, 11 | 5 | 115 alerts, 78 doubts |
| `either` | 372, 824, 10 | 5 | 193 doubts |
| `both` | 372, 337, 497 | 0 | nothing |

No rule gives an alert on a legitimate email.

## Choice

The core ships `both` (`policy::RULE`). The score alone never gives an alert or a doubt.

Three details of the evidence were measured too:

- **`link-to-ip` is weak when the text of the link shows the same address.** Nothing is hidden there.
  This cost 4 alerts on phishing, which became doubts, and removed 20 doubts on spam.
- **`known-wording` needs a text in English**, the only language that the model learnt. It never counts
  in a level: it comes from the score, so it would count the same thing twice.
- **`remote-image` never counts.** It is in almost every newsletter.

## Refused

- **`either`.** It misses 10 phishing emails only, but it doubts 64% of the made-up personal emails, and
  often without any reason to show.
- **Not counting `reply-elsewhere`.** A reply to another domain is normal on a mailing list: it is on 15%
  of the legitimate mail and 5% of the phishing. We tried it. It removed no false doubt and lost 31 good
  ones, because this piece only counts when the score is high too.
- **A percentage on the main screen.** People read 60% as "probably fine". The score stays in the
  technical details.
- **Points for each piece of evidence, with a total.** It would be a second model, tuned by hand.
- **A level that says the email is fine.** No rule can know that.

## Consequences

- **497 of 1206 phishing emails (41%) get "Nothing suspicious found".** For 487 of them the score was
  over 1%, and we stay silent because we have no reason to give. The screen must say that this level
  proves nothing.
- The language test also silences English emails that are too short to tell.
- Ten legitimate emails have exactly the score of the 1% threshold. Adding the trees in another order
  changes the last digit, and flagged them all. The export of mailguard now puts the thresholds 1e-9
  higher.
- A strong piece alone gives a doubt, even when the score is low. The list of brands must stay careful.
- The survey of a mailbox of today (`docs/your-own-mail.md`) can show that this choice is wrong.
