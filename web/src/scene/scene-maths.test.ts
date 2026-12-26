import { describe, expect, it } from 'vitest';
import { easeOut, feather, textBands, WATER_SETTLES, waterSpeed, worldSun } from './scene-maths.ts';

describe('worldSun', () => {
  it('is behind the light in the middle of the sheet, and moves less than it', () => {
    expect(worldSun({ x: 400, y: 540 }, 400, 540)).toEqual({ x: 400, y: 540 });
    const sun = worldSun({ x: 500, y: 140 }, 400, 540);
    expect(sun.x).toBeCloseTo(472);
    expect(sun.y).toBeCloseTo(252);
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
    title: box(700, 100, 240),
    advice: box(700, 280, 300),
    examples: box(20, 300, 340),
    findings: box(20, 900, 1200),
  };

  it('leaves the dawn between the verdict and the evidence of a wide screen', () => {
    const bands = textBands({ ...boxes, findings: box(700, 520, 800) }, true);
    expect(bands).toHaveLength(16);
    expect(bands[3]).toBe(62);
    expect([bands[4], bands[7]]).toEqual([688, 304]);
    expect([bands[8], bands[9]]).toEqual([688, 512]);
    expect(bands.slice(12)).toEqual(Array(4).fill(0));
  });

  it('gets softer edges when there is more room for the dawn', () => {
    const vertical = (top: number) => feather({ ...boxes, findings: box(700, top, 800) }, true)[1];
    expect(vertical(310)).toBe(44);
    expect(vertical(400)).toBeCloseTo(70);
    expect(vertical(900)).toBe(160);
  });

  it('covers what is above and below the sheet on a narrow one', () => {
    const bands = textBands(boxes, false);
    expect(bands[3]).toBe(344);
    expect([bands[5], bands[7]]).toEqual([892, 1208]);
  });
});
