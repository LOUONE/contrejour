# Design of the main screen

Phase 1. `BRIEF.md` section 6 gives the intent, this page gives the decisions. The interface shows a
`Report` (`web/src/report.ts`). In phase 1 the reports are made up (`web/src/examples.ts`).

## One object, two states

The email is a sheet of paper on a table. Flat, it looks the way its author wants. Held against the
light, the room goes dark, the paper glows, and the truth shows **between the lines**, under the
words that lie: "leads to 198.51.100.23" under "www.paypal.com/verification".

The space for the truth is always there, empty, so nothing moves when the light comes. For the same
reason the two states never differ in font, weight or size, only in colour.

## Layout

| | Wide, from 900 px | Narrow |
|---|---|---|
| Order | Sheet left (620 px), verdict and evidence right | Header, verdict, examples, sheet, evidence, envelope |
| First view | Everything, at 1440 x 900 | Verdict, and the link with the truth under it, at 390 x 760 |
| Light button | Above the sheet | Fixed at the bottom, near the thumb |

The envelope lies open under the sheet, which has just come out of it. Its inside is the only place
with the pattern. It is also where you open a file, and where the page says the email stays here:
the pattern of a bank envelope exists so that nobody reads through it.

## Signs

Colour never speaks alone.

| Level | Title colour | Shape | Meaning of the shape |
|---|---|---|---|
| Alert | alert | Full disc with a bar | No entry |
| Doubt | doubt | Empty triangle | Give way |
| Nothing found | text | Empty ring | Nothing in it. No tick, no green |

| Evidence | Mark in the list | On the lit paper |
|---|---|---|
| Strong | Thick full line | Truth in the alert ink |
| Weak | Dotted line | Truth or underline in the doubt ink |
| None, such as a sender that matches | Not listed | Truth in the soft ink |

## The lamp

Two copies of the sheet lie on top of each other. The bottom one is real. The top one is lit, hidden
from screen readers, and only seen through a round window. The window moves with `transform`, and its
content moves the other way by the same amount, so the lit copy stays in place while the hole
travels. The browser only moves layers: no repaint, and no React render.

Two versions to compare, then one is deleted:

| | Torch | Dark room |
|---|---|---|
| Room | Stays light | Goes dark shortly after the page opens |
| Light | Small disc, clear edge, radius 180 px, or 170 when narrow | Wide, fades to amber, leaks around the sheet, radius 250 px, or 190 when narrow |
| Good at | The email stays easy to read, you search word by word | The idea is clear at first sight |
| Weak at | Quieter | The unlit text is dimmer |

- At rest, the lamp is on the main evidence, so the idea is visible without touching anything. The
  clear part of the light holds the whole truth: a test checks it for each font and width.
- With a mouse, it follows the pointer over the sheet, and goes back to its place after.
- With a finger, you drag a handle beside the centre of the light, so the hand does not cover the
  truth. The page still scrolls everywhere else.
- Choosing a piece of evidence, by click or keyboard, moves the lamp to its passage. Choosing a
  passage marks its evidence in the list.
- `L` or the button lights the whole sheet.
- With `prefers-reduced-motion`, everything is a fade.

## Fonts to compare

| Name | Text | Addresses | Why |
|---|---|---|---|
| Press | Schibsted Grotesk | Martian Mono | The pair of the brief. Drawn for newspapers, sober. |
| Legible | Atkinson Hyperlegible Next | Atkinson Hyperlegible Mono | Drawn so that `I`, `l` and `1` cannot be confused. That is how some fake domains work. |
| Postal | Besley | Spline Sans Mono | A Clarendon, the letters of old post offices and forms. The strongest character. |

## Tokens

`web/src/tokens.css` is still to write, once he has chosen. Until then `web/src/trial.css` gives
the same variables, and the trial bar at the top switches between the options. Both are deleted after
the choice.

## Not in phase 1

The envelope that opens when a file is dropped, the empty and error states, the technical details
and the counter of requests. They need the core: phase 4.
