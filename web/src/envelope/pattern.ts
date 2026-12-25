export const FAMILIES = ['weave', 'scales', 'hatch', 'waves', 'chevrons'] as const;
export type Family = (typeof FAMILIES)[number];

/** One tile. Strokes that cross an edge are drawn again on the other side, so it has no seam. */
export type Pattern = {
  family: Family;
  width: number;
  height: number;
  rotation: number;
  paths: { d: string; strokeWidth: number }[];
};

type Tile = Omit<Pattern, 'family' | 'rotation'>;
type Point = [x: number, y: number];
/** A number between `min` and `max`, chosen by byte `i` of the fingerprint. */
type Pick = (i: number, min: number, max: number) => number;

const ROTATIONS = [-45, -32, -15, 0, 15, 32, 45, 90];
/** Other angles turn the zigzags into stairs. */
const CHEVRON_ROTATIONS = [0, 90];

const round = (n: number) => Math.round(n * 100) / 100;

/** The stroke that inks a share of the tile, given the length of the lines in it. */
const strokeFor = (ink: number, width: number, height: number, length: number) =>
  round(Math.min(2.2, Math.max(1, (ink * width * height) / length)));

const line = (points: Point[]) => `M${points.map(([x, y]) => `${round(x)} ${round(y)}`).join('L')}`;

const curve = ([x, y]: Point, quads: [Point, Point][]) =>
  `M${round(x)} ${round(y)}${quads
    .map(([c, p]) => `Q${round(c[0])} ${round(c[1])} ${round(p[0])} ${round(p[1])}`)
    .join('')}`;

function waves(
  width: number,
  height: number,
  wantedRise: number,
  strokeWidth: number,
  shift: number,
): Tile {
  const pitch = height / 2;
  const half = width / 2;
  // Two shifted lines come closer to each other: flatten them to keep some paper between.
  const closer = 2 * Math.sin(Math.PI * shift);
  const rise = closer ? Math.min(wantedRise, (pitch - strokeWidth - 1) / closer) : wantedRise;
  let d = '';
  for (let row = -1; row <= 2; row++) {
    const y = (row + 0.5) * pitch;
    const start = -width + (row % 2 ? shift * width : 0);
    const quads = [0, 1, 2, 3, 4, 5].map((i): [Point, Point] => [
      [start + (i + 0.5) * half, y + (i % 2 ? 2 : -2) * rise],
      [start + (i + 1) * half, y],
    ]);
    d += curve([start, y], quads);
  }
  return { width, height, paths: [{ d, strokeWidth }] };
}

function pickWaves(pick: Pick): Tile {
  const width = pick(1, 14, 30);
  const height = pick(2, 10, 13);
  const rise = width * pick(3, 0.07, 0.14);
  const length = 2 * width * (1 + (8 / 3) * ((2 * rise) / width) ** 2);
  const stroke = strokeFor(pick(4, 0.37, 0.46), width, height, length);
  return waves(width, height, rise, stroke, pick(5, 0, 0.14));
}

function pickWeave(pick: Pick): Tile {
  const strands = Math.floor(pick(1, 2, 4.99));
  const cell = Math.min(15, Math.max(5, strands * pick(2, 2.8, 4.2)));
  const gap = pick(3, 0.8, 1.8);
  const size = 2 * cell;
  const length = 4 * strands * (cell - gap);
  let d = '';
  for (let i = 0; i < strands; i++) {
    const across = ((i + 0.5) * cell) / strands;
    const [from, to] = [gap / 2, cell - gap / 2];
    for (const [x, y] of [
      [0, 0],
      [cell, cell],
    ] as Point[]) {
      d += line([
        [x + from, y + across],
        [x + to, y + across],
      ]);
      d += line([
        [cell - x + across, y + from],
        [cell - x + across, y + to],
      ]);
    }
  }
  const strokeWidth = strokeFor(pick(4, 0.36, 0.46), size, size, length);
  return { width: round(size), height: round(size), paths: [{ d, strokeWidth }] };
}

function pickScales(pick: Pick): Tile {
  const nested = pick(1, 0, 1) > 0.4;
  const width = nested ? pick(2, 15, 22) : pick(2, 10, 14);
  const depth = width * pick(3, 0.5, 0.62);
  const height = round(2 * depth);
  const sizes = nested ? [1, 0.5] : [1];
  let d = '';
  for (let row = -1; row <= 2; row++) {
    for (let column = -1; column <= 1; column++) {
      const x = (column + (row % 2 ? 1 : 0.5)) * width;
      const y = (row * height) / 2;
      for (const size of sizes) {
        const [rx, ry] = [(size * width) / 2, (size * height) / 2];
        d += curve(
          [x - rx, y],
          [
            [
              [x - rx, y + ry],
              [x, y + ry],
            ],
            [
              [x + rx, y + ry],
              [x + rx, y],
            ],
          ],
        );
      }
    }
  }
  const length = 1.6 * (width + height) * (nested ? 1.5 : 1);
  const strokeWidth = strokeFor(pick(4, 0.4, 0.5), width, height, length);
  return { width, height, paths: [{ d, strokeWidth }] };
}

function pickHatch(pick: Pick): Tile {
  const width = pick(1, 10, 17);
  const height = pick(2, 10, 12);
  const diagonal = Math.hypot(width, height);
  const strokeWidth = strokeFor(pick(4, 0.44, 0.54), width, height, 2 * diagonal);
  let d = '';
  for (const x of [-width, 0, width]) {
    d += line([
      [x - width, -height],
      [x + 2 * width, 2 * height],
    ]);
  }
  // The other set stops at each crossing, in the middle and at the corners of the tile.
  const gap = (strokeWidth + pick(3, 1, 2)) / diagonal;
  for (const t of [-0.5, 0, 0.5, 1]) {
    const [from, to] = [t + gap / 2, t + 0.5 - gap / 2];
    d += line([
      [from * width, (1 - from) * height],
      [to * width, (1 - to) * height],
    ]);
  }
  return { width, height, paths: [{ d, strokeWidth }] };
}

function pickChevrons(pick: Pick): Tile {
  const width = pick(1, 11, 28);
  const height = pick(2, 10, 12);
  const slope = pick(3, 0.6, 1.2);
  const rise = (slope * width) / 2;
  const zigzags = (offset: number) => {
    let d = '';
    for (let y = offset - 2 * height; y < 2 * height; y += height) {
      d += line([
        [-width / 2, y + rise],
        [0, y],
        [width / 2, y + rise],
        [width, y],
        [1.5 * width, y + rise],
      ]);
    }
    return d;
  };
  const thin = pick(5, 1, 1.5);
  const length = width * Math.hypot(1, slope);
  const thick = strokeFor(
    pick(4, 0.42, 0.5) - (thin * length) / (width * height),
    width,
    height,
    length,
  );
  return {
    width,
    height,
    paths: [
      { d: zigzags(0), strokeWidth: thick },
      { d: zigzags(height / 2), strokeWidth: thin },
    ],
  };
}

const PICKERS: Record<Family, (pick: Pick) => Tile> = {
  weave: pickWeave,
  scales: pickScales,
  hatch: pickHatch,
  waves: pickWaves,
  chevrons: pickChevrons,
};

export function patternFrom(fingerprint: string): Pattern {
  if (!/^[0-9a-f]{32}$/i.test(fingerprint)) {
    return { family: 'waves', rotation: -32, ...waves(26, 13, 3, 1.7, 0) };
  }
  const byte = (i: number) => Number.parseInt(fingerprint.slice(2 * i, 2 * i + 2), 16);
  const pick: Pick = (i, min, max) => round(min + (byte(i) / 255) * (max - min));
  const family = FAMILIES[byte(15) % FAMILIES.length] ?? 'waves';
  const rotations = family === 'chevrons' ? CHEVRON_ROTATIONS : ROTATIONS;
  const rotation = rotations[byte(0) % rotations.length] ?? 0;
  return { family, rotation, ...PICKERS[family](pick) };
}
