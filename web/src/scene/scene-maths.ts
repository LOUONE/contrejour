/** The numbers of the scene, without the page, so that they are easy to test. */

import type { Point } from '../screen/lamp-maths.ts';

/** Where the lake starts, as a share of the height of the window. */
export const HORIZON = 0.6;

/** The world moves less than the light on the sheet, because it is farther away. */
const PARALLAX = 0.72;

export const worldSun = (light: Point, middleOfSheet: number, horizon: number): Point => ({
  x: middleOfSheet + (light.x - middleOfSheet) * PARALLAX,
  y: horizon + (light.y - horizon) * PARALLAX,
});

/** Starts fast and ends softly. The same curve as cubic-bezier(0.22, 1, 0.36, 1). */
export const easeOut = (progress: number): number =>
  1 - (1 - Math.min(Math.max(progress, 0), 1)) ** 5;

/** The water calms down for this long after the sun stops, in milliseconds. */
export const WATER_SETTLES = 3000;

/** How fast the time of the water passes: 1 while the sun moves, then down to 0. */
export const waterSpeed = (sinceSunStopped: number): number =>
  Math.max(1 - sinceSunStopped / WATER_SETTLES, 0) ** 2;

type Box = { left: number; top: number; bottom: number };
/** The blocks of text that lie on the scene, in the window. */
export type TextBoxes = {
  header: Box;
  /** The title, and the last line under it. */
  title: Box;
  advice: Box;
  examples: Box;
  findings: Box;
};

/** How soft the edges of the bands are: at their sides, then above and below. In CSS pixels. */
export function feather({ advice, findings }: TextBoxes, wide: boolean): number[] {
  if (!wide) return [56, 56];
  // The dawn needs most of the space between the verdict and the evidence to grow and to fade.
  return [120, Math.min(Math.max((findings.top - advice.bottom) * 0.7, 44), 160)];
}

/** Farther than any edge of the window. */
const FAR = 10_000;

/** On the two pages, the header is the only text on the scene. */
export function onlyHeader({ header }: TextBoxes): TextBoxes {
  const below = { left: 0, top: FAR, bottom: FAR };
  return { header, title: header, advice: header, examples: header, findings: below };
}

/**
 * The bands where the sky must stay dark: four times left, top, right, bottom. A band that is not
 * used is all zeros. On a wide screen the dawn crosses the page between the verdict and the evidence.
 */
export function textBands({ header, title, advice, examples, findings }: TextBoxes, wide: boolean) {
  const bands = wide
    ? [
        [-FAR, -FAR, FAR, header.bottom + 2],
        [title.left - 12, -FAR, FAR, advice.bottom + 4],
        [findings.left - 12, findings.top - 8, FAR, FAR],
      ]
    : [
        [-FAR, -FAR, FAR, Math.max(advice.bottom, examples.bottom) + 4],
        [-FAR, findings.top - 8, FAR, findings.bottom + 8],
      ];
  return [...bands.flat(), ...Array<number>(16 - bands.length * 4).fill(0)];
}
