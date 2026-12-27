import { describe, expect, test } from 'vitest';
import { CSP, headersFor } from './headers.ts';
import {
  changeBlock,
  dataBlock,
  fill,
  inlineScript,
  inlineStyle,
  notice,
  readBlock,
} from './page.ts';

const HOSTILE = '"</script><!--<script>$&"';

test.each([
  ['a script', inlineScript(`x=${HOSTILE}`)],
  ['the engine', dataBlock('engine', `x=${HOSTILE}`)],
  ['the model', dataBlock('model', `{"a":${HOSTILE}}`)],
])('nothing ends the block early: %s', (_name, html) => {
  expect(html.match(/<\/script|<!--/gi)).toEqual(['</script']);
  const content = html.slice(html.indexOf('>') + 1, -'</script>'.length);
  // Both are read back as they were.
  const value = content.startsWith('{')
    ? JSON.parse(content).a
    : new Function(`var ${content};return x`)();
  expect(value).toBe(JSON.parse(HOSTILE));
});

test('refuses what it cannot escape', () => {
  expect(() => inlineStyle('a{}</style>')).toThrow('The style contains "</style"');
  expect(() => dataBlock('vocabulary', 'a\rb')).toThrow('vocabulary');
});

test('a block says its length, and can be changed', () => {
  const html = `<p>${dataBlock('engine', 'one')}</p>`;
  expect(html).toContain('data-length="3"');
  const changed = changeBlock(html, 'engine', (code) => `${code}, $& two`);
  expect(readBlock(changed, 'engine')).toBe('one, $& two');
  expect(changed).toContain('data-length="11"');
});

test('the template gets each part once, and loses its other comments', () => {
  expect(fill('a<!-- style -->b<!-- a note -->c', { style: '$&' })).toBe('a$&bc');
  expect(() => fill('a', { style: '' })).toThrow('style');
});

test('the licences stay in one comment', () => {
  expect(notice(' MIT\r\n----\n')).toBe('<!--\nMIT\n----\n-->');
  expect(() => notice('a --> b')).toThrow('early');
});

describe('the CSP', () => {
  const page = headersFor(`${inlineStyle('a{}')}${inlineScript('1')}`)[CSP] ?? '';

  test('allows no address, not even ours', () => {
    expect(page).not.toMatch(/'self'|https?:|\*|unsafe-(inline|eval|hashes)(?<!wasm-unsafe-eval)/);
    expect(page).toContain("connect-src 'none'");
  });

  test('allows the script by its hash', () => {
    // echo -n 1 | openssl dgst -sha256 -binary | base64
    expect(page).toContain("script-src 'sha256-a4ayc/80/OGda4BO/1o/V0etpOqiLx1JwB5S3beHW0s='");
  });

  test('allows no script and no worker where there is none', () => {
    const without = headersFor(inlineStyle('a{}'))[CSP];
    expect(without).toMatch(/^default-src 'none'; style-src 'sha256-/);
    expect(without).not.toMatch(/script-src|worker-src/);
  });
});
