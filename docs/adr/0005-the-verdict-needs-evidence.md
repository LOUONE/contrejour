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

**TODO: decide.** `scripts/measure_core.py` writes `docs/reports/core.md`. Copy from it:

- [ ] TODO: for each rule, the alerts and the doubts on phishing, on legitimate mail and on the probe.
- [ ] TODO: how much phishing `both` misses that `model` finds.
- [ ] TODO: how often `link-elsewhere` and `unverified-sender` fire on legitimate mail, and whether
      they stay weak.
- [ ] TODO: the final rule, then the status "accepted".

## Refused

- **A percentage on the main screen.** People read 60% as "probably fine". The score stays in the
  technical details.
- **Points for each piece of evidence, with a total.** It would be a second model, tuned by hand.
- **A level that says the email is fine.** No rule can know that.

## Consequences

- Every alert and every doubt of `both` has a sentence and a passage to look at, or a fact about the
  headers or the files.
- A phishing email with a high score and no evidence gets "Nothing suspicious found", with the
  sentence that this proves nothing. The measure must say how many there are.
- An email with a weak piece and a low score also gets that level, and its list is not empty.
- A strong piece alone gives a doubt, even when the score is low. A mistake in the list of brands is
  then visible at once: the list must stay careful.
