// Checks the built files. `make test-web` builds them first.

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, test } from 'vitest';

const WEB = resolve(import.meta.dirname, '..');

describe.each(['dist', 'dist-prototype'])('web/%s', (folder) => {
  const html = readFileSync(resolve(WEB, folder, 'index.html'), 'utf8');
  const assets = readdirSync(resolve(WEB, folder, 'assets'));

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

  test('there is no other kind of file, such as a source map or a loose .wasm', () => {
    expect(assets.filter((name) => !/\.(js|css|woff2)$/.test(name))).toEqual([]);
  });
});

// Only the prototype starts the worker for now.
test('the WebAssembly is inside the worker, with no way to fetch it', () => {
  const assets = resolve(WEB, 'dist-prototype/assets');
  const workers = readdirSync(assets).filter((name) => name.startsWith('worker-'));
  expect(workers).toHaveLength(1);
  const code = readFileSync(resolve(assets, workers[0] ?? ''), 'utf8');
  expect(code).toContain('data:application/wasm;base64,');
  expect(code).not.toMatch(/\bfetch\b/);
});
