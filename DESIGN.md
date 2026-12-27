---
version: alpha
name: Contrejour
description: A letter held against a window at dawn. You move the sun, and the paper stops hiding things.
colors:
  ink: "#0E1838"
  ink-soft: "#3B4767"
  link: "#1D3F9B"
  cream: "#FFF6E6"
  cream-soft: "#D9E2F3"
  sun: "#FF7A3D"
  on-sun: "#1A0B04"
  sky:
    night: "#061347"
    deep: "#0A1D66"
    blue: "#1C4FB4"
    air: "#5E9DC4"
    straw: "#E6CFA0"
    glow: "#FF9E4F"
    core: "#FFF0CC"
  paper:
    shade: "#BAC3D2"
    lit: "#FFF1D0"
    edge: "#FFE3B4"
  truth:
    strong: "#A3210C"
    weak: "#7A4B00"
  sign:
    strong: "#FF7F5C"
    weak: "#FFC247"
    address: "#FFC9A8"
  envelope:
    inside: "#0E2F8F"
    pattern: "#6FA6F5"
typography:
  verdict:
    fontFamily: Schibsted Grotesk
    fontSize: 104px
    fontWeight: 800
    lineHeight: 0.92
    letterSpacing: -0.045em
  verdict-narrow:
    fontFamily: Schibsted Grotesk
    fontSize: 64px
    fontWeight: 800
    lineHeight: 0.94
    letterSpacing: -0.045em
  reason:
    fontFamily: Schibsted Grotesk
    fontSize: 24px
    fontWeight: 600
    lineHeight: 1.3
  subject:
    fontFamily: Schibsted Grotesk
    fontSize: 27px
    fontWeight: 700
    lineHeight: 1.2
    letterSpacing: -0.02em
  body:
    fontFamily: Schibsted Grotesk
    fontSize: 17px
    fontWeight: 400
    lineHeight: 1.5
  address:
    fontFamily: Atkinson Hyperlegible Mono
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.4
spacing:
  gap: 24px
  sheet-inset: 48px
  sheet-inset-narrow: 22px
  gutter: 60px
rounded:
  none: 0px
  full: 999px
motion:
  sunrise:
    duration: 2200ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
  sun-follow:
    duration: 240ms
    timingFunction: ease-out
  light-all:
    duration: 700ms
    timingFunction: cubic-bezier(0.22, 1, 0.36, 1)
components:
  light-button:
    backgroundColor: "{colors.sun}"
    textColor: "{colors.on-sun}"
    rounded: "{rounded.full}"
    height: 48px
---

# Contrejour

## Overview

*Contre-jour* is the French word for a subject lit from behind. The whole identity comes from it:
**everything on the screen is lit from behind by one sun, and you hold the sun.**

You are at a window over Lake Geneva, before sunrise. A letter hangs against the glass. The sun comes
up behind it, light goes through the paper, and what the letter was hiding appears between its lines.
Move the pointer and you move the sun: the sky, the lake, the Alps and the paper all answer.

Three ideas hold it together.

1. **One light.** Sky, water, clouds, mountains, paper and envelope take their colour from the same
   sun. Nothing has its own glow.
2. **Engraved.** The landscape is cut in fine lines that swell in the dark and thin out in the light,
   like a postage stamp, a banknote, or the tint printed inside a bank envelope so that nobody reads
   through it. Privacy has had this texture for more than a century.
3. **Calculated, not downloaded.** There is no picture. A small program draws the scene on the
   device, from nothing, the way the analysis runs. The page says so.

The feeling is calm and physical. The email is the only thing that lies.

References: Ferdinand Hodler's views of Lake Geneva (horizontal bands, clouds in rows), Swiss stamp
engraving, security tints, and laid paper seen in transmitted light. Nothing is copied from them.

## Colors

The palette is one ramp, read outwards from the sun: `core`, `glow`, `straw`, `air`, `blue`, `deep`,
`night`. **Orange never touches blue.** Mixing them gives violet, which is both the tired gradient of
the moment and the colour of another company. Between them there is always pale straw, then pale air,
as in a real dawn.

- **Cream** is the text on the sky and the lake. **Ink** is the text on paper. There is no other.
- **Sun** is for one thing: the light, and the button that spreads it.
- **Truth** inks only exist on lit paper: vermilion for strong evidence, ochre for weak evidence.
- **Sign** colours are the same two meanings on the sky.

The sky knows where the text is. In the bands behind the text its luminance never goes above 0.10, so
cream keeps at least 6 to 1, and an address at least 4.5 to 1, wherever the sun is. A test measures
the pixels. Snow and clouds turn blue there too: straw that is made darker looks like mud.

## Typography

**Schibsted Grotesk** speaks: verdict, reasons, the email. Drawn for newspapers, sober at 17 px and
loud at 104 px. **Atkinson Hyperlegible Mono** quotes: domains, addresses, numbers. It was drawn so that
`I`, `l` and `1` cannot be confused, and confusing them is how some fake domains work. The font is
part of the protection.

Both are served by the page itself. The verdict is the only very large text. Sentence case everywhere.

## Layout

| | Wide, from 900 px | Narrow |
|---|---|---|
| Order | Sheet left (600 px), verdict and evidence right | Header, verdict, examples, sheet, evidence, envelope |
| First view | Everything, at 1440 x 900 | Verdict, and the top of the lit sheet, at 390 x 760 |
| Horizon | 60 % of the height | 60 % of the height |

The verdict stands in the sky, the evidence lies on the lake, and **the dawn crosses the page between
them**: this strip has no text, so it is allowed to be bright. The envelope rests on the window sill: it
touches the bottom of the page. Between the sheet and the envelope, leave room for the reflection of the
sun.

Under 1024 px, the row of examples ends with a button that opens a file: the envelope is far below. The
four fit on one line of 390 px, so they are smaller there.

**The two pages** (how to get an .eml file, method and limits) lie on the same landscape, as one wide
sheet of paper in full light. The sun stays low behind their left edge. The title is at the size of a
verdict, and the text has 68 characters per line at most. On a wide screen the titles of the sections
stand in the margin, as in a book.

## Elevation & Depth

Depth comes from the light, not from shadows. The sheet has one soft shadow towards you and a warm rim
where the light leaks around it. Through it you can guess the shadow of the Alps. No blur of the background, no frosted glass, no floating cards.

## Shapes

Paper has square corners. Only the controls are round, because they belong to the sun. The mark of the
product is a square sheet over a round sun, lighter where they overlap.

Meaning always has a shape as well as a colour:

| | Shape | Where |
|---|---|---|
| Alert, strong evidence | Full disc with a bar, no entry | **The full stop of the verdict**, and the list |
| Doubt, weak evidence | Empty triangle, give way | Same places |
| Nothing found | Empty ring. No tick, no green | The full stop of the verdict |

## Motion & Micro-interaction

- **Sunrise**, once, when the page opens. From blue night to dawn, the light crosses the sheet and
  stops on the main evidence. Any gesture finishes it at once.
- **The sun follows** the pointer with a short delay, like something heavy.
- **On a phone, a small sun** is the handle of the light. It mixes with the ink under it, so it never hides
  a word.
- **The lake moves only when the sun moves**, and settles three seconds later. At rest the page draws
  nothing at all, which is also good for the battery.
- With `prefers-reduced-motion`: no sunrise, no ripples, the sun is simply where it should be.

No fake progress and no fake scan. The analysis takes milliseconds, and a tool you should trust does
not act out work that it does not do.

## Voice & Content Strategy

Short, plain, kind. Tell people what to do before why. Never "safe". Never frighten. French says *tu*.

## Components

- **Sheet.** Laid paper drawn by the browser: fibres, wire lines, two folds. In its lower margin, a
  **watermark: the domain the email really comes from**. Like a real one, you only see it against the
  light. It repeats what the text already says, so it is hidden from screen readers.
- **Blocked image.** Filled with engraved lines, as engravers do with an empty place. Its truth is a
  label on top.
- **Truths.** Printed between the lines, in space that is always reserved. Only the light shows them.
- **Light button.** One, orange, on the lower corner of the sheet. Spreads the light over the whole
  sheet, or takes it back. Key `L`. On a phone it stays near the thumb while the sheet is there, and
  leaves with it.
- **Evidence.** A ruled list, no cards. Choosing a line sends the sun to its passage.
- **Technical details.** Under the list, closed, in small letters: the verdict does not come from here.
  Each weight is a thin cream bar from a middle line, to the right towards phishing, to the left away
  from it. The two sides are named once. No colour, because a weight is not evidence.
- **Address.** A long one breaks after `@`, a dot or a hyphen before it breaks inside a word.
- **Printed page.** `paper.lit`, ink, thin rules, no texture and no lamp. A link takes the link ink and a
  line under it.
- **Envelope.** Its inside has a pattern drawn from the fingerprint of the email. The same
  email always has the same pattern. This is where you open a file. Closed, without a pattern, when there is
  no email to show.
- **Session.** A quiet ruled list on the paper of the envelope. Its signs take the truth inks, because
  the sign colours are made for the sky.

## Do's and Don'ts

- Do let the landscape stay empty. It is the light that is interesting. One barque with lateen sails,
  as on Lake Geneva a century ago, gives the scale. It is enough.
- Do check every state with the sun high, low, left and right.
- Do keep a plain version: without WebGL or a graphics card the page has a quiet painted sky and the same content.
- Don't add a second light, a glow on text, or a gradient on a button.
- Don't use violet, frosted glass, shields, padlocks, hooded hackers, emojis or neon.
- Don't put text on the bright part of the sky.
- Don't load anything: no picture, no remote font, no request.
