import { describe, expect, it } from 'vitest';
import { easeOut, textBands, WATER_SETTLES, waterSpeed, worldSun } from './scene-maths.ts';

describe('worldSun', () => {
  it('is behind the light in the middle of the sheet, and moves less than it', () => {
    expect(worldSun({ x: 400, y: 80 }, 400)).toEqual({ x: 400, y: 80 });
    expect(worldSun({ x: 500, y: 80 }, 400).x).toBeCloseTo(472);
  });
});

describe('easeOut', () => {
  it('goes from 0 to 1 and no further', () => {
    expect([-1, 0, 1, 2].map(easeOut)).toEqual([0, 0, 1, 1]);
    expect(easeOut(0.5)).toBeGreaterThan(0.9);
  });
});

describe('waterSpeed', () => {
  it('is full while the sun moves, and nothing three seconds later', () => {
    expect(waterSpeed(0)).toBe(1);
    expect(waterSpeed(WATER_SETTLES / 2)).toBeCloseTo(0.25);
    expect(waterSpeed(WATER_SETTLES)).toBe(0);
    expect(waterSpeed(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('textBands', () => {
  const box = (left: number, top: number, bottom: number) => ({ left, top, bottom });
  const boxes = {
    header: box(0, 0, 60),
    verdict: box(700, 100, 300),
    examples: box(20, 300, 340),
    findings: box(20, 900, 1200),
  };

  it('covers the header and all the right side of a wide screen', () => {
    const bands = textBands(boxes, true);
    expect(bands).toHaveLength(16);
    expect(bands[3]).toBe(62);
    expect(bands[4]).toBe(688);
    expect(bands.slice(8)).toEqual(Array(8).fill(0));
  });

  it('covers what is above and below the sheet on a narrow one', () => {
    const bands = textBands(boxes, false);
    expect(bands[3]).toBe(344);
    expect([bands[5], bands[7]]).toEqual([892, 1208]);
  });
});
