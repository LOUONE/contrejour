// Checks the colours and fonts of the interface: every variable exists, every text is readable.

import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const COLOURS = [
  'table',
  'sheet',
  'ink',
  'ink-soft',
  'pattern',
  'alert',
  'doubt',
  'night',
  'light',
  'night-text',
  'night-text-soft',
  'night-alert',
  'night-doubt',
];
const FONTS = ['font-text', 'font-mono', 'mono-size', 'title-weight', 'title-tracking'];

/** Text colour, then the background it is read on. */
const PAIRS = [
  ['ink', 'table'],
  ['ink', 'sheet'],
  ['ink', 'light'],
  ['ink-soft', 'table'],
  ['ink-soft', 'sheet'],
  ['ink-soft', 'light'],
  ['pattern', 'sheet'],
  ['pattern', 'light'],
  ['alert', 'table'],
  ['alert', 'light'],
  ['doubt', 'table'],
  ['doubt', 'light'],
  ['night-text', 'night'],
  ['night-text-soft', 'night'],
  ['night-alert', 'night'],
  ['night-doubt', 'night'],
] as const;

/** WCAG 2, level AA, for text of normal size. */
const MIN_CONTRAST = 4.5;
const HEX_COLOUR = /^#[0-9a-f]{6}$/i;

const readCss = (name: string) =>
  readFileSync(resolve(import.meta.dirname, '../src', name), 'utf8').replace(/\/\*.*?\*\//gs, '');

/** The custom properties declared in some CSS, by name, without the two dashes. */
const variablesOf = (css: string) =>
  new Map(
    [...css.matchAll(/--([\w-]+)\s*:\s*([^;}]+)/g)].map(([, name = '', value = '']) => [
      name,
      value.trim(),
    ]),
  );

/** https://www.w3.org/TR/WCAG22/#dfn-relative-luminance */
function luminance(hex: string): number {
  const [r = 0, g = 0, b = 0] = [1, 3, 5].map((start) => {
    const channel = Number.parseInt(hex.slice(start, start + 2), 16) / 255;
    return channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(one: string, other: string): number {
  const [dark = 0, light = 0] = [luminance(one), luminance(other)].sort((a, b) => a - b);
  return (light + 0.05) / (dark + 0.05);
}

function checkVariables(variables: Map<string, string>) {
  test.each([...COLOURS, ...FONTS])('--%s exists', (name) => {
    expect(variables.get(name), `--${name} is missing`).toBeTruthy();
  });

  test.each(COLOURS)('--%s is a #rrggbb colour', (name) => {
    expect(variables.get(name), `--${name} must be a #rrggbb colour`).toMatch(HEX_COLOUR);
  });

  test.each(PAIRS)('--%s is readable on --%s', (text, background) => {
    const ratio = contrast(variables.get(text) ?? '', variables.get(background) ?? '');
    const problem = Number.isNaN(ratio)
      ? 'one of the two is not a #rrggbb colour'
      : `contrast ${ratio.toFixed(2)}, needs ${MIN_CONTRAST}`;
    const message = `--${text} on --${background}: ${problem}`;
    expect(ratio, message).toBeGreaterThanOrEqual(MIN_CONTRAST);
  });
}

test('the contrast function gives the known values of WCAG', () => {
  expect(contrast('#000000', '#ffffff')).toBeCloseTo(21);
  expect(contrast('#777777', '#ffffff')).toBeCloseTo(4.48, 2);
});

describe.each(['press', 'legible', 'postal'])('trial.css, fonts %s', (fonts) => {
  const css = readCss('trial.css');
  const blockOf = (selector: string) => css.split(`${selector} {`)[1]?.split('}')[0] ?? '';
  checkVariables(variablesOf(blockOf(':root') + blockOf(`:root[data-fonts="${fonts}"]`)));
});

const tokens = variablesOf(readCss('tokens.css'));
const title = tokens.size > 0 ? 'tokens.css' : 'tokens.css, skipped until it declares a variable';
describe.skipIf(tokens.size === 0)(title, () => checkVariables(tokens));
