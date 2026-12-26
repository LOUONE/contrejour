# 0005: The verdict needs evidence

Date: 2026-12-26. Status: proposed.

## Context

The model gives a score. The screen shows one of three levels, and a sentence that says why.

- The training mail is in English, and its legitimate part is from 2002. On made-up personal emails
  the score is often too high, more in French than in English (`docs/brief-notes.md`, rows 2 and 8).
- A score has no sentence. "Check before you act" without a reason teaches nothing, and a person who
  sees it on the emails of friends stops reading it.
- Some facts are hard to explain in an honest email: a link to an IP address, a program that looks
  like a PDF. We call them strong. The others are weak.

## Choice

`policy::level` in the core knows three rules, so that a script can measure them side by side.

| Name | Alert | Doubt |
|---|---|---|
| `model` | score over 0.1% | score over 1% |
| `brief` | over 0.1% **and** a strong piece | over 1%, **or** a strong piece |
| `both` | over 0.1% **and** a strong piece | a strong piece, **or** over 1% **and** a weak piece that counts |

"Over 1%" means over the threshold that at most 1% of the legitimate validation emails passed.

The core uses `both` for now. It is one constant, `policy::RULE`.

Two weak pieces never count:

- `known-wording` comes from the score. Next to the score, it would count the same thing twice.
- `remote-image` is in almost every newsletter. With it, "a weak piece" would be true nearly always,
  and `both` would be `brief` again.

They still appear in the list, because they are true and useful to know.

## The numbers

From `docs/reports/core.md`, on the validation emails of mailguard and on made-up personal emails.
Read its limits first: the legitimate mail is from 2002, and the thresholds were chosen on these rows.

| Rule | Phishing: alert | Phishing: doubt | Phishing: nothing | Legitimate: doubt | Personal, made up: doubt |
|---|---|---|---|---|---|
| `model` | 1184 of 1206 | 11 | 11 | 5 of 622 | 78 of 300, and 115 alerts |
| `brief` | 376 of 1206 | 820 | 10 | 7 of 622 | 193 of 300 |
| `both` | 376 of 1206 | 333 | 497 | 2 of 622 | 0 of 300 |

No rule gives an alert on the 622 legitimate emails.

- `both` never accuses a made-up personal email, and says "Nothing suspicious found" for 41% of the
  phishing.
- `brief` misses 10 phishing emails, and doubts 64% of the made-up personal emails.
- No setting of the rule repairs this. The model has never seen a personal email of today, so its
  score is high on most of them. Phase 5 measures the rules on a real mailbox of today.
- `reply-elsewhere` fires more on legitimate mail (95 of 622) than on phishing (61 of 1206). It is
  normal in mailing lists, so it is a poor reason for a doubt.
- `link-to-ip` fires on 2 legitimate emails. In both, the text of the link already shows the numbers,
  so nothing is hidden.

**TODO: decide.**

- [ ] TODO: the rule that the core ships until phase 5 (`both` for now).
- [ ] TODO: whether `reply-elsewhere` counts in a doubt.
- [ ] TODO: whether a link that already shows its IP address stays a strong piece.
- [ ] TODO: the final rule after phase 5, then the status "accepted".

If the rule becomes `brief`, a doubt can come from the score alone. The screen then needs a sentence
for it: 61 of these phishing emails have no evidence at all.

## Refused

- **A percentage on the main screen.** People read 60% as "probably fine". The score stays in the
  technical details.
- **Points for each piece of evidence, with a total.** It would be a second model, tuned by hand.
- **A level that says the email is fine.** No rule can know that.

## Consequences

- Every alert and every doubt of `both` has a sentence and a passage to look at, or a fact about the
  headers or the files.
- A phishing email with a high score and no evidence that counts gets "Nothing suspicious found", with the
  sentence that this proves nothing. There are 487 of them in the 1206 of the validation emails.
- An email with a weak piece and a low score also gets that level, and its list is not empty.
- A strong piece alone gives a doubt, even when the score is low. A mistake in the list of brands is
  then visible at once: the list must stay careful.
