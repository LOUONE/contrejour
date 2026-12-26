# Behaviour of the main screen

[`DESIGN.md`](../DESIGN.md) decides how the screen looks. `BRIEF.md` section 6 gives the intent. This
page keeps the decisions about behaviour. The interface shows a `Report` (`web/src/report.ts`), which the
core writes. The reports of the examples are in git, so the page opens before the core has loaded.

## The truth between the lines

The space for a truth is always there, empty, so nothing moves when the light comes. For the same
reason the two copies of the sheet never differ in font, weight or size, only in colour.

The front copy has all the text. The lit copy lies over it and only has ink for the truths. It is
hidden from screen readers, which always read the truth in the front copy. You see the lit copy
through a round hole. The hole moves, and its content moves the other way by the same amount, so the
words stay in place while the hole travels.

## The sun

- At rest, it is on the main evidence, so the idea is visible without touching anything. The clear
  part of the light holds the whole truth: a test checks it.
- With a mouse, it follows the pointer over the sheet, and goes back to its place after.
- With a finger, you drag a small sun beside the centre of the light, so the hand does not cover the
  truth. The page still scrolls everywhere else.
- Choosing a piece of evidence, by click or keyboard, moves the sun to its passage. Choosing a
  passage marks its evidence in the list.
- `L` or the button lights the whole sheet.
- The sunrise plays once. A pointer, a touch, a key or the wheel finishes it at once.

## The scene

`web/src/scene` draws two canvases: the world, fixed behind the page, and the paper, inside the
sheet. The reasons are in [ADR 0004](adr/0004-draw-the-scene-without-a-library.md).

- One animation loop moves the lamp, then draws. React does not render while the sun moves.
- At rest, nothing is drawn. Scrolling draws again, at most once per frame.
- The page measures where its texts are, and the sky stays dark there.
- When the frames are slow, the world is drawn with fewer pixels, then only when the sun stops.
- Without a graphics card, the page shows the plain version. The processor would need seconds to
  draw the first landscape, and the page could not answer in the meantime.
- When the browser cannot draw, `data-scene="css"` on `<html>` gives a quiet sky and a plain paper.
  All the texts and the lamp still work.
- The watermark repeats the domain of the sender. It comes from the email, so hidden characters are
  shown and its length is capped.

## Opening a file

- The worker starts after the first paint. A file that arrives earlier waits for it.
- While a file is read, the email before stays. It takes milliseconds, so only after 300 ms one line says
  that the email is being read.
- Then the focus goes to the title of the verdict, and the page scrolls to it if it is hidden.
- Several files at once: the first is shown, and all go to the list. Files one after the other: the last
  one wins.
- The list of the session holds 20 emails, in memory only. A file that is not in the list is counted in
  the line under the button.
- The line under the button says one thing at a time: reading, then a browser that cannot, then files
  left out, then no network, then the promise about privacy.

## When there is no email to show

A failure takes the place of the verdict: a title, the name of the file, one sentence, one thing to do. It
has no sign, because it says nothing about an email. The paper is empty and the envelope is closed.

The core reads any bytes, so the worker decides first what is an email (`web/src/worker/refusal.ts`): the
file must start with lines like `Name: value`, and one name must be a header that mail programs write. A
file that ends in `.msg` and starts like an Outlook file gets its own message.

## Weak clues only

At the level `nothing` with a list that is not empty, "Nothing suspicious found" would be wrong. The title
is "Not enough clues", with the same ring.

## Not done yet

The technical details and the counter of requests.
