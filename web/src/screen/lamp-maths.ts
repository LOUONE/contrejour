/** The geometry of the lamp, without the page, so that it is easy to test. */

export type Point = { x: number; y: number };
export type Size = { width: number; height: number };
/** On which side of the light the handle is: 1 is right or below, -1 is left or above. */
export type Side = 1 | -1;

const clamp = (value: number, min: number, max: number) => Math.min(Math.max(value, min), max);

/** Round before taking the opposite: Math.round(-0.5) is not -Math.round(0.5). */
export const wholePixels = ({ x, y }: Point): Point => ({ x: Math.round(x), y: Math.round(y) });

/** The centre of the light can reach every point of the sheet, and stops at its edges. */
export const clampToSheet = (point: Point, sheet: Size): Point => ({
  x: clamp(point.x, 0, sheet.width),
  y: clamp(point.y, 0, sheet.height),
});

/**
 * How much of the remaining distance to cover in this frame. Using the time and not the number of
 * frames gives the same speed on a 60 Hz and on a 120 Hz screen. A pace of 0 means at once.
 */
export const shareOfWay = (elapsedMs: number, paceMs: number): number =>
  paceMs === 0 ? 1 : 1 - Math.exp(-elapsedMs / paceMs);

/** One step towards the goal. The last half pixel is skipped, so that the movement ends. */
export function stepTowards(from: Point, goal: Point, share: number): Point {
  const next = {
    x: from.x + (goal.x - from.x) * share,
    y: from.y + (goal.y - from.y) * share,
  };
  return Math.hypot(goal.x - next.x, goal.y - next.y) < 0.5 ? goal : next;
}

/**
 * Moves the handle to the other side of the light when it would leave the space between min and
 * max. It keeps its side when both fit, so it does not jump back and forth. When none fits, as on a
 * very short sheet, it takes the side where it goes out the least.
 */
export function handleSide(
  side: Side,
  light: number,
  reach: number,
  half: number,
  min: number,
  max: number,
): Side {
  /** How far the handle goes out, 0 when it fits. */
  const outside = (candidate: Side) => {
    const centre = light + candidate * reach;
    return Math.max(min - (centre - half), centre + half - max, 0);
  };
  const other: Side = side === 1 ? -1 : 1;
  return outside(other) < outside(side) ? other : side;
}
