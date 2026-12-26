# 0004: Draw the scene without a library

Date: 2026-12-26. Status: accepted.

## Context

The identity needs a landscape and a paper that answer to one sun, which the reader moves. The CSP
allows no request, and images only as `data:`. The page must weigh less than 200 KB of compressed JS
and CSS. Text lies on the landscape and must stay readable wherever the sun is.

## Choice

Two small programs for the graphics card, in GLSL, compute the colour of each pixel: one for the
world, one for the paper. About 160 lines of TypeScript give them their numbers with WebGL2
(`web/src/scene/painter.ts`). The programs are text inside the JS, so nothing is loaded.

- The sun is a number, so the sky, the lake, the mountains and the paper always agree.
- The page gives the program the places of its texts. The luminance behind them is capped at 0.10,
  and a test measures the pixels.
- Nothing is drawn at rest.

`make size` gives, with gzip: 27 KB of shaders become about 9 KB. The whole JS is 91 KB and the CSS
4 KB.

## Refused

- **A photo.** The light could not move in it. It would also belong to someone.
- **A video.** The sun would follow a film and not the hand.
- **three.js.** It is made for 3D objects, and there is none here. We would still write the same
  shaders, and add a dependency to read and to update.
- **CSS only.** Gradients can make a sky, but no engraved lines that follow the light, no reflection
  and no fibres. We keep it as the plain version, for browsers without WebGL2 and machines without a
  graphics card.

## Consequences

- GLSL is a new language in the repo. The files are short, with one idea per function.
- The drawing depends on the machine. The resolution adapts, and the plain version must stay tested.
- The system can take the graphics card back. The painter prepares itself again, and a test does it.
- The colours are written twice, in `tokens.css` and in `palette.glsl`. A test compares them.
- In CI there is no graphics card. The tests of the scene pretend that there is one, and the processor
  draws, slowly. They check where things arrive, not how fast.
