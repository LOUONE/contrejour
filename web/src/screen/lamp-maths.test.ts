import { describe, expect, it } from 'vitest';
import { clampToSheet, handleSide, shareOfWay, stepTowards, wholePixels } from './lamp-maths.ts';

describe('clampToSheet', () => {
  const sheet = { width: 300, height: 500 };

  it('reaches the corners and no further', () => {
    expect(clampToSheet({ x: -20, y: 900 }, sheet)).toEqual({ x: 0, y: 500 });
    expect(clampToSheet({ x: 120, y: 80 }, sheet)).toEqual({ x: 120, y: 80 });
  });
});

describe('wholePixels', () => {
  it('lets the hole and the paper cancel each other', () => {
    const { x, y } = wholePixels({ x: 60.5, y: 0.5 });
    expect(x + -x).toBe(0);
    expect([x, y].every(Number.isInteger)).toBe(true);
  });
});

describe('shareOfWay', () => {
  it('is all of it without a pace', () => {
    expect(shareOfWay(0, 0)).toBe(1);
  });

  it('does not depend on the number of frames', () => {
    const oneFrame = 1 - shareOfWay(32, 80);
    const twoFrames = (1 - shareOfWay(16, 80)) ** 2;
    expect(oneFrame).toBeCloseTo(twoFrames);
  });

  it('is nearly done after three times the pace', () => {
    expect(shareOfWay(300, 100)).toBeCloseTo(0.95, 2);
  });
});

describe('stepTowards', () => {
  const goal = { x: 100, y: 50 };

  it('covers a share of the way', () => {
    expect(stepTowards({ x: 0, y: 0 }, goal, 0.5)).toEqual({ x: 50, y: 25 });
  });

  it('arrives exactly', () => {
    expect(stepTowards({ x: 99.8, y: 50 }, goal, 0.1)).toBe(goal);
  });
});

describe('handleSide', () => {
  // A light with a handle 97 px away, 28 px in radius, on a sheet of 358 px.
  const side = (from: 1 | -1, light: number) => handleSide(from, light, 97, 28, 0, 358);

  it('stays on the right as long as there is room', () => {
    expect(side(1, 0)).toBe(1);
    expect(side(1, 233)).toBe(1);
  });

  it('changes near the right edge, and comes back near the left one', () => {
    expect(side(1, 234)).toBe(-1);
    expect(side(-1, 200)).toBe(-1);
    expect(side(-1, 124)).toBe(1);
  });

  it('goes out the least when there is room nowhere, and does not hesitate', () => {
    expect(handleSide(1, 50, 97, 28, 0, 100)).toBe(1);
    expect(handleSide(-1, 50, 97, 28, 0, 100)).toBe(-1);
    for (const from of [1, -1] as const) {
      expect(handleSide(from, 60, 97, 28, 0, 100)).toBe(-1);
      expect(handleSide(from, 40, 97, 28, 0, 100)).toBe(1);
    }
  });

  it('always keeps the handle on a phone sheet', () => {
    for (let light = 0; light <= 288; light++) {
      const centre = light + handleSide(1, light, 97, 28, 0, 288) * 97;
      expect(centre).toBeGreaterThanOrEqual(28);
      expect(centre).toBeLessThanOrEqual(288 - 28);
    }
  });
});
