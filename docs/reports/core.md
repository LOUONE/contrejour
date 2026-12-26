# What the core says, measured

Date: 2026-12-26. Command: `make measure-core`. Written by `scripts/measure_core.py`, not by hand.

## Read this first

- The two thresholds were chosen on these same validation rows. So the false alarms of the score are
  optimistic here.
- The 1% threshold is exactly the score of some legitimate emails. The last digits of a sum put them
  just above it, in Python and in Rust, so they count as "over 1%". The table of the score counts
  them. Without them, the share of legitimate mail over the threshold is under 1%.
- The legitimate mail is from 2002. Modern brands, `dmarc` headers and newsletters full of images
  hardly appear in it. A kind that never fires on it is not proved harmless.
- The probe and the golden emails are made up. A rate on them is a symptom, not an error rate. The
  probe is in English only, from 12 short texts.

The rules `model`, `brief` and `both` are in `docs/adr/0005-the-verdict-needs-evidence.md`.

## The groups

| Group | Emails |
| --- | --- |
| ham, validation | 622 |
| phishing, validation | 1206 |
| spam, validation | 285 |
| personal probe, made up | 300 |
| golden, made up | 41 |

Left out, because mailguard could not score them: 0.

## The three levels under each rule

### ham, validation

| Rule | alert | doubt | nothing |
| --- | --- | --- | --- |
| model | 0 of 622 (0.00%) | 14 of 622 (2.25%) | 608 of 622 (97.75%) |
| brief | 0 of 622 (0.00%) | 14 of 622 (2.25%) | 608 of 622 (97.75%) |
| both | 0 of 622 (0.00%) | 9 of 622 (1.45%) | 613 of 622 (98.55%) |

### phishing, validation

| Rule | alert | doubt | nothing |
| --- | --- | --- | --- |
| model | 1184 of 1206 (98.18%) | 11 of 1206 (0.91%) | 11 of 1206 (0.91%) |
| brief | 372 of 1206 (30.85%) | 824 of 1206 (68.33%) | 10 of 1206 (0.83%) |
| both | 372 of 1206 (30.85%) | 306 of 1206 (25.37%) | 528 of 1206 (43.78%) |

### spam, validation

| Rule | alert | doubt | nothing |
| --- | --- | --- | --- |
| model | 11 of 285 (3.86%) | 7 of 285 (2.46%) | 267 of 285 (93.68%) |
| brief | 3 of 285 (1.05%) | 53 of 285 (18.60%) | 229 of 285 (80.35%) |
| both | 3 of 285 (1.05%) | 39 of 285 (13.68%) | 243 of 285 (85.26%) |

### personal probe, made up

| Rule | alert | doubt | nothing |
| --- | --- | --- | --- |
| model | 115 of 300 (38.33%) | 78 of 300 (26.00%) | 107 of 300 (35.67%) |
| brief | 0 of 300 (0.00%) | 193 of 300 (64.33%) | 107 of 300 (35.67%) |
| both | 0 of 300 (0.00%) | 0 of 300 (0.00%) | 300 of 300 (100.00%) |

### golden, made up

| Rule | alert | doubt | nothing |
| --- | --- | --- | --- |
| model | 36 of 41 (87.80%) | 3 of 41 (7.32%) | 2 of 41 (4.88%) |
| brief | 5 of 41 (12.20%) | 34 of 41 (82.93%) | 2 of 41 (4.88%) |
| both | 5 of 41 (12.20%) | 3 of 41 (7.32%) | 33 of 41 (80.49%) |

## The score and the evidence

| Emails | ham, validation | phishing, validation | spam, validation | personal probe, made up | golden, made up |
| --- | --- | --- | --- | --- | --- |
| score over 1% | 14 of 622 (2.25%) | 1195 of 1206 (99.09%) | 18 of 285 (6.32%) | 193 of 300 (64.33%) | 39 of 41 (95.12%) |
| over 1%, by the last digits only | 10 of 622 (1.61%) | 0 of 1206 (0.00%) | 0 of 285 (0.00%) | 0 of 300 (0.00%) | 0 of 41 (0.00%) |
| score over 0.1% | 0 of 622 (0.00%) | 1184 of 1206 (98.18%) | 11 of 285 (3.86%) | 115 of 300 (38.33%) | 36 of 41 (87.80%) |
| over 1%, and no evidence that counts | 5 of 622 (0.80%) | 518 of 1206 (42.95%) | 14 of 285 (4.91%) | 193 of 300 (64.33%) | 31 of 41 (75.61%) |
| over 1%, and no evidence at all | 3 of 622 (0.48%) | 101 of 1206 (8.37%) | 9 of 285 (3.16%) | 160 of 300 (53.33%) | 28 of 41 (68.29%) |
| under 1%, and a strong piece | 0 of 622 (0.00%) | 1 of 1206 (0.08%) | 38 of 285 (13.33%) | 0 of 300 (0.00%) | 0 of 41 (0.00%) |
| at least one strong piece | 0 of 622 (0.00%) | 373 of 1206 (30.93%) | 41 of 285 (14.39%) | 0 of 300 (0.00%) | 5 of 41 (12.20%) |

## Emails where each kind fires at least once

| Kind | ham, validation | phishing, validation | spam, validation | personal probe, made up | golden, made up |
| --- | --- | --- | --- | --- | --- |
| brand-mismatch (strong) | 0 of 622 (0.00%) | 124 of 1206 (10.28%) | 0 of 285 (0.00%) | 0 of 300 (0.00%) | 2 of 41 (4.88%) |
| link-to-ip (strong) | 2 of 622 (0.32%) | 269 of 1206 (22.31%) | 59 of 285 (20.70%) | 0 of 300 (0.00%) | 4 of 41 (9.76%) |
| link-with-decoy (strong) | 0 of 622 (0.00%) | 1 of 1206 (0.08%) | 2 of 285 (0.70%) | 0 of 300 (0.00%) | 1 of 41 (2.44%) |
| disguised-file (strong) | 0 of 622 (0.00%) | 0 of 1206 (0.00%) | 0 of 285 (0.00%) | 0 of 300 (0.00%) | 1 of 41 (2.44%) |
| link-elsewhere | 19 of 622 (3.05%) | 255 of 1206 (21.14%) | 9 of 285 (3.16%) | 0 of 300 (0.00%) | 1 of 41 (2.44%) |
| unverified-sender | 0 of 622 (0.00%) | 7 of 1206 (0.58%) | 0 of 285 (0.00%) | 0 of 300 (0.00%) | 0 of 41 (0.00%) |
| asks-secrets | 1 of 622 (0.16%) | 45 of 1206 (3.73%) | 1 of 285 (0.35%) | 0 of 300 (0.00%) | 4 of 41 (9.76%) |
| deadline | 1 of 622 (0.16%) | 76 of 1206 (6.30%) | 17 of 285 (5.96%) | 0 of 300 (0.00%) | 4 of 41 (9.76%) |
| reply-elsewhere | 95 of 622 (15.27%) | 61 of 1206 (5.06%) | 35 of 285 (12.28%) | 0 of 300 (0.00%) | 2 of 41 (4.88%) |
| known-wording | 0 of 622 (0.00%) | 970 of 1206 (80.43%) | 4 of 285 (1.40%) | 33 of 300 (11.00%) | 7 of 41 (17.07%) |
| remote-image | 31 of 622 (4.98%) | 639 of 1206 (52.99%) | 53 of 285 (18.60%) | 0 of 300 (0.00%) | 1 of 41 (2.44%) |

## The links to an IP address

| Emails with | ham, validation | phishing, validation | spam, validation | personal probe, made up | golden, made up |
| --- | --- | --- | --- | --- | --- |
| a link to an IP address | 2 | 269 | 59 | 0 | 4 |
| strong: its text does not show the address | 0 | 264 | 39 | 0 | 3 |
| weak: its text already shows it | 2 | 5 | 21 | 0 | 1 |
| the address is private, like 192.168.x.x | 0 | 0 | 0 | 0 | 0 |
