// Checks that the colours of the page are the ones of DESIGN.md, and that every text is readable.

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const WEB = resolve(import.meta.dirname, '..');
const read = (path: string) => readFileSync(resolve(WEB, path), 'utf8');

/** The colours of the front matter, with the names that CSS gives them: sky.night is sky-night. */
function designColours(): Map<string, string> {
  const block = read('../DESIGN.md').match(/^colors:\n((?: {2}.*\n)+)/m)?.[1] ?? '';
  const colours = new Map<string, string>();
  let group = '';
  for (const [, indent = '', name = '', value] of block.matchAll(/^( +)([\w-]+):(?: "(.+)")?$/gm)) {
    if (!value) group = name;
    else colours.set(indent.length > 2 ? `${group}-${name}` : name, value.toLowerCase());
  }
  return colours;
}

const design = designColours();
const css = read('src/tokens.css').replace(/\/\*.*?\*\//gs, '');
const tokens = new Map(
  [...css.matchAll(/--([\w-]+):\s*(#[0-9a-f]+);/g)].map(([, name = '', value = '']) => [
    name,
    value,
  ]),
);

test('DESIGN.md is read', () => {
  expect(design.size).toBe(24);
  expect(design.get('ink')).toBe('#0e1838');
  expect(design.get('sky-night')).toBe('#061347');
});

test('tokens.css has the colours of DESIGN.md, and no other', () => {
  expect(Object.fromEntries(tokens)).toEqual(Object.fromEntries(design));
});

/** https://www.w3.org/TR/WCAG22/#dfn-relative-luminance */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

const contrast = (one: number, other: number) =>
  (Math.max(one, other) + 0.05) / (Math.min(one, other) + 0.05);

test('the contrast function gives the known values of WCAG', () => {
  expect(contrast(luminance('#000000'), luminance('#ffffff'))).toBeCloseTo(21);
  expect(contrast(luminance('#777777'), luminance('#ffffff'))).toBeCloseTo(4.48, 2);
});

/** WCAG 2, level AA, for text of normal size. */
const MIN_CONTRAST = 4.5;
/** The sky is never brighter than this behind a text: scene.e2e.ts measures the pixels. */
const SKY = 0.1;

describe('is readable', () => {
  test.each([
    ['ink', 'paper-shade'],
    ['ink', 'paper-lit'],
    ['ink-soft', 'paper-shade'],
    ['ink-soft', 'paper-lit'],
    ['link', 'paper-shade'],
    ['link', 'paper-lit'],
    ['truth-strong', 'paper-lit'],
    ['truth-weak', 'paper-lit'],
    ['on-sun', 'sun'],
  ])('%s on %s', (text, background) => {
    const ratio = contrast(
      luminance(tokens.get(text) ?? ''),
      luminance(tokens.get(background) ?? ''),
    );
    expect(ratio).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });

  test.each(['cream', 'cream-soft', 'sign-address'])('%s on the sky', (text) => {
    expect(contrast(luminance(tokens.get(text) ?? ''), SKY)).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });
});

/** All the files under src, without the generated ones. */
const sources = readdirSync(resolve(WEB, 'src'), { recursive: true, encoding: 'utf8' })
  .filter((name) => /\.(css|tsx?|glsl)$/.test(name) && !name.startsWith('generated'))
  .map((name) => ({ name, content: read(`src/${name}`) }));

const COLOUR = /#[0-9a-f]{6}\b|#[0-9a-f]{3}\b(?!\w)|\b(?:rgba?|hsla?|oklch|oklab|lab|lch)\(/gi;

test('no colour is written outside tokens.css and the palette of the shaders', () => {
  const literals = sources
    .filter(({ name }) => name !== 'tokens.css' && !name.endsWith('.test.ts'))
    .flatMap(({ name, content }) =>
      (content.match(COLOUR) ?? []).map((found) => `${name}: ${found}`),
    )
    // A mask only uses its transparency.
    .filter((found) => found !== 'screen/letter.css: #000');
  expect(literals).toEqual([]);
});

test('index.html only uses colours of the design', () => {
  const used = read('index.html').match(/(?:#|%23)[0-9a-f]{6}\b/gi) ?? [];
  expect(used.length).toBeGreaterThan(0);
  const known = [...design.values()];
  for (const colour of used) expect(known).toContain(colour.replace('%23', '#').toLowerCase());
});

describe('the palette of the shaders', () => {
  const palette = read('src/scene/shaders/palette.glsl');
  const colours = [...palette.matchAll(/const vec3 (\w+) = COLOUR\(0x([0-9A-F]{6})\);/g)];

  test('has the values of the tokens of the same name', () => {
    const shared = colours.filter(([, name = '']) => /^(SKY|PAPER)_/.test(name));
    expect(shared).toHaveLength(8);
    for (const [, name = '', value = ''] of shared) {
      const token = name.toLowerCase().replace('_', '-');
      expect(`#${value.toLowerCase()}`, token).toBe(design.get(token));
    }
  });

  test('is the only shader file with colours', () => {
    const others = sources.filter(
      ({ name }) => name.endsWith('.glsl') && !name.endsWith('palette.glsl'),
    );
    expect(others.length).toBeGreaterThan(0);
    for (const { name, content } of others)
      expect(content, name).not.toMatch(/0x[0-9A-Fa-f]{6}|COLOUR/);
  });
});
