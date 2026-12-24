// Checks the built files, so `npm run build` must run first. `make test-web` does it.

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from 'vitest';

const DIST = resolve(import.meta.dirname, '../dist');
const html = readFileSync(resolve(DIST, 'index.html'), 'utf8');
const assets = readdirSync(resolve(DIST, 'assets'));

test('the page has no inline script and no inline style', () => {
  const scripts = html.match(/<script\b[^>]*>[^<]*/g) ?? [];
  expect(scripts).toHaveLength(1);
  expect(scripts[0]).toMatch(/\ssrc="\/assets\/[^"]+"[^>]*>$/);
  expect(html).not.toMatch(/<style/i);
  expect(html).not.toMatch(/\sstyle\s*=/i);
  expect(html).not.toMatch(/\son\w+\s*=/i);
});

test('the page loads nothing from another host', () => {
  // The favicon holds the SVG namespace, which looks like a URL but is only a name.
  const withoutDataUrls = html.replace(/"data:[^"]*"/g, '""');
  expect(withoutDataUrls).not.toMatch(/https?:|["'(=]\s*\/\//i);
});

test('the WebAssembly is inside the worker, with no way to fetch it', () => {
  const workers = assets.filter((name) => name.startsWith('worker-'));
  expect(workers).toHaveLength(1);
  const code = readFileSync(resolve(DIST, 'assets', workers[0] ?? ''), 'utf8');
  expect(code).toContain('data:application/wasm;base64,');
  expect(code).not.toMatch(/\bfetch\b/);
});

test('there is no other kind of file, such as a source map or a loose .wasm', () => {
  expect(assets.filter((name) => !/\.(js|css)$/.test(name))).toEqual([]);
});
