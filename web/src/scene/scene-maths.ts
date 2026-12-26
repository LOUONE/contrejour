/** The numbers of the scene, without the page, so that they are easy to test. */

import type { Point } from '../screen/lamp-maths.ts';

/** Where the lake starts, as a share of the height of the window. */
export const HORIZON = 0.6;

/** The world moves less than the light on the sheet, because it is farther away. */
const PARALLAX = 0.72;

export const worldSun = (light: Point, middleOfSheet: number): Point => ({
  x: middleOfSheet + (light.x - middleOfSheet) * PARALLAX,
  y: light.y,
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
  verdict: Box;
  examples: Box;
  findings: Box;
};

/** Farther than any edge of the window. */
const FAR = 10_000;

/**
 * The bands where the sky must stay dark: four times left, top, right, bottom. A band that is not
 * used is all zeros.
 */
export function textBands({ header, verdict, examples, findings }: TextBoxes, wide: boolean) {
  const bands = wide
    ? [
        [-FAR, -FAR, FAR, header.bottom + 2],
        [verdict.left - 12, -FAR, FAR, FAR],
      ]
    : [
        [-FAR, -FAR, FAR, Math.max(verdict.bottom, examples.bottom) + 4],
        [-FAR, findings.top - 8, FAR, findings.bottom + 8],
      ];
  return [...bands.flat(), ...Array<number>(8).fill(0)];
}
