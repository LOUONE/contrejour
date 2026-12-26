import { describe, expect, it } from 'vitest';
import { FAMILIES, type Pattern, patternFrom } from './pattern.ts';

/** mulberry32, so that every run sees the same fingerprints. */
function generator(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return (t ^ (t >>> 14)) >>> 0;
  };
}

const next = generator(1);
const word = () => next().toString(16).padStart(8, '0');
const fingerprints = Array.from({ length: 2000 }, () => word() + word() + word() + word());
const patterns = fingerprints.map(patternFrom);

type Segment = [x1: number, y1: number, x2: number, y2: number, halfStroke: number];

/** The strokes as short straight segments. Paths only use absolute M, L and Q. */
function flatten(pattern: Pattern): Segment[] {
  const segments: Segment[] = [];
  for (const { d, strokeWidth } of pattern.paths) {
    let x = 0;
    let y = 0;
    const to = (nx: number, ny: number) => {
      segments.push([x, y, nx, ny, strokeWidth / 2]);
      [x, y] = [nx, ny];
    };
    for (const [, command, rest = ''] of d.matchAll(/([MLQ])([^MLQ]*)/g)) {
      const [a = NaN, b = NaN, c = NaN, e = NaN] = rest.split(' ').map(Number);
      if (command === 'M') [x, y] = [a, b];
      else if (command === 'L') to(a, b);
      else {
        const [x0, y0] = [x, y];
        for (let i = 1; i <= 8; i++) {
          const t = i / 8;
          const u = 1 - t;
          to(u * u * x0 + 2 * u * t * a + t * t * c, u * u * y0 + 2 * u * t * b + t * t * e);
        }
      }
    }
  }
  return segments;
}

function inked(segments: Segment[], px: number, py: number): boolean {
  for (const [x1, y1, x2, y2, half] of segments) {
    const dx = x2 - x1;
    const dy = y2 - y1;
    const length2 = dx * dx + dy * dy;
    const along = (px - x1) * dx + (py - y1) * dy;
    const across = (px - x1) * dy - (py - y1) * dx;
    if (along >= 0 && along <= length2 && across * across < half * half * length2) return true;
  }
  return false;
}

const steps = (count: number) => Array.from({ length: count }, (_, i) => (i + 0.5) / count);

describe('patternFrom', () => {
  it('gives the same pattern for the same fingerprint', () => {
    expect(fingerprints.map(patternFrom)).toEqual(patterns);
  });

  it('reaches the five families', () => {
    expect(new Set(patterns.map((p) => p.family))).toEqual(new Set(FAMILIES));
  });

  it('stays in the ranges', () => {
    for (const p of patterns) {
      for (const size of [p.width, p.height]) {
        expect(size).toBeGreaterThanOrEqual(10);
        expect(size).toBeLessThanOrEqual(30);
      }
      for (const { d, strokeWidth } of p.paths) {
        expect(strokeWidth).toBeGreaterThanOrEqual(1);
        expect(strokeWidth).toBeLessThanOrEqual(2.2);
        expect(d).toMatch(/^[MLQ\d. -]+$/);
      }
    }
  });

  it('inks about 35 to 55 percent of the paper', () => {
    for (const [i, p] of patterns.entries()) {
      const segments = flatten(p);
      // 19 is prime, so the samples cannot line up with the strokes of a weave.
      const points = steps(19).flatMap((x) => steps(19).map((y) => [x * p.width, y * p.height]));
      const share = points.filter(([x = 0, y = 0]) => inked(segments, x, y)).length / points.length;
      expect(share, `${fingerprints[i]} ${p.family}`).toBeGreaterThan(0.3);
      expect(share, `${fingerprints[i]} ${p.family}`).toBeLessThan(0.55);
    }
  });

  it('has no seam: opposite edges carry the same ink', () => {
    for (const [i, p] of patterns.entries()) {
      const segments = flatten(p);
      const name = `${fingerprints[i]} ${p.family}`;
      const differing = steps(100).flatMap((t) => {
        const [x, y] = [t * p.width, t * p.height];
        return [
          inked(segments, 0, y) !== inked(segments, p.width, y),
          inked(segments, x, 0) !== inked(segments, x, p.height),
        ].filter(Boolean);
      });
      // Coordinates are rounded, so the very edge of a stroke may differ. A stroke is 3 points wide.
      expect(differing.length, name).toBeLessThan(3);
    }
  });

  it.each(['', 'abc', 'g'.repeat(32), '0'.repeat(33), `${'0'.repeat(32)}\n`])(
    'falls back to a fixed pattern for %j',
    (invalid) => {
      expect(patternFrom(invalid)).toEqual(patternFrom(''));
      expect(patternFrom(invalid)).toMatchObject({ family: 'waves', width: 26, height: 13 });
    },
  );
});
