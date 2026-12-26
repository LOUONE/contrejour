import { describe, expect, it } from 'vitest';
import { Quality } from './quality.ts';

/** Feeds frames until the size is stable. `cost` gives the time of a frame at a scale. */
function run(cost: (scale: number) => number, frames = 60): Quality {
  const quality = new Quality();
  for (let i = 0; i < frames; i++) quality.add(cost(quality.scale));
  return quality;
}

describe('Quality', () => {
  it('stays at full size when the frames are fast', () => {
    expect(run(() => 16.7)).toMatchObject({ scale: 1, onlyAtRest: false });
  });

  it('ignores one slow frame, and the first frame after a rest', () => {
    const quality = new Quality();
    for (const time of [0, 16, 16, 400, 16, 16, 16, 16, 0, 16, 16, 16, 16]) quality.add(time);
    expect(quality.scale).toBe(1);
  });

  it('goes down one step at a time, and stops when it is fast enough', () => {
    expect(run((scale) => 40 * scale ** 2)).toMatchObject({ scale: 0.75, onlyAtRest: false });
    expect(run((scale) => 80 * scale ** 2)).toMatchObject({ scale: 0.5, onlyAtRest: false });
  });

  it('only draws at rest when even the smallest size is too slow, and decides quickly', () => {
    expect(run((scale) => 900 * scale ** 2, 9)).toMatchObject({ scale: 0.5, onlyAtRest: true });
  });

  it('starts at the smallest size without a graphics card', () => {
    const quality = new Quality(true);
    for (let i = 0; i < 60; i++) quality.add(16);
    expect(quality).toMatchObject({ scale: 0.5, onlyAtRest: true });
  });

  it('keeps the full size when the browser limits the frames on its own', () => {
    expect(run(() => 33.3)).toMatchObject({ scale: 1, onlyAtRest: false });
  });
});
