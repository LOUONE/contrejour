// Checks the built files. `make test-web` builds them first.

import { readdirSync, readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, test } from 'vitest';
import { headersFor } from '../build/headers.ts';
import { partsOf } from '../build/page.ts';

const WEB = resolve(import.meta.dirname, '..');
const DIST = resolve(WEB, 'dist');
const OUTPUT = resolve(WEB, '../.vercel/output');

const html = readFileSync(resolve(DIST, 'index.html'), 'utf8');
const notFound = readFileSync(resolve(DIST, '404.html'), 'utf8');
const parts = partsOf(html);
/** What the browser reads as HTML: the tags, without the content of the scripts and the styles. */
const markupOf = (page: string) => page.replace(/(<(script|style)[^>]*>)[\s\S]*?<\/\2>/g, '$1');
const pages = [
  ['the page', html],
  ['the page 404', notFound],
] as const;

test('there is no other file', () => {
  expect(readdirSync(DIST, { recursive: true }).sort()).toEqual([
    '404.html',
    'index.html',
    'og.jpg',
  ]);
});

describe('the page', () => {
  test('carries its parts in this order', () => {
    const tags = markupOf(html).match(/<(?:style|div id="root"|script[^>]*)>/g);
    expect(tags?.map((tag) => tag.replace(/ data-length="\d+"/, ''))).toEqual([
      '<style>',
      '<div id="root">',
      '<script>',
      '<script type="text/plain" id="engine">',
      '<script type="application/json" id="model">',
      '<script type="text/plain" id="vocabulary">',
    ]);
  });

  test('has each data block as it was', () => {
    const artifact = resolve(WEB, '../artifact');
    const model = readFileSync(resolve(artifact, 'model.json'), 'utf8');
    expect(JSON.parse(parts.model)).toEqual(JSON.parse(model));
    const vocabulary = readFileSync(resolve(artifact, 'vocab.bin'));
    expect(Buffer.from(parts.vocabulary, 'base64').equals(vocabulary)).toBe(true);
  });

  test('has the two thresholds of the model in its script, and nothing else of it', () => {
    const model = readFileSync(resolve(WEB, '../artifact/model.json'), 'utf8');
    const { thresholds } = JSON.parse(model);
    for (const { value, meaning } of Object.values<{ value: number; meaning: string }>(
      thresholds,
    )) {
      expect(parts.script).toContain(String(value).replace(/^0/, ''));
      expect(parts.script).not.toContain(meaning);
    }
  });

  test('has the core in its engine, with no way to fetch it', () => {
    expect(parts.engine).toContain('data:application/wasm;base64,');
    expect(parts.engine).not.toMatch(/\bfetch\b/);
  });

  test('names its image for other sites, with the same address everywhere', () => {
    const { width, height } = readJpegSize(resolve(DIST, 'og.jpg'));
    expect([width, height]).toEqual([1200, 630]);
    const metas = [...html.matchAll(/<meta\s+(?:property|name)="([^"]+)"\s+content="([^"]+)"/g)];
    const meta = Object.fromEntries(metas.map(([, name = '', content]) => [name, content]));
    expect(meta).toMatchObject({
      'og:url': 'https://contrejour-lemon.vercel.app/',
      'og:image': 'https://contrejour-lemon.vercel.app/og.jpg',
      'og:image:width': '1200',
      'og:image:height': '630',
      'og:title': 'Contrejour',
      'og:description': meta.description,
      'twitter:card': 'summary_large_image',
    });
  });
});

/** The frame header of a JPEG, `FF C0`, holds its precision, its height and its width. */
function readJpegSize(path: string) {
  const image = readFileSync(path);
  const frame = image.indexOf(Buffer.from([0xff, 0xc0]));
  return { height: image.readUInt16BE(frame + 5), width: image.readUInt16BE(frame + 7) };
}

test.each(pages)('%s asks for nothing by itself', (_name, page) => {
  const markup = markupOf(page);
  expect(markup).not.toMatch(/\s(?:src|srcset|style|on\w+)\s*=/i);
  const links = markup.match(/<link\b[^>]*>/g) ?? [];
  expect(links).toHaveLength(1);
  expect(links[0]).toMatch(/rel="icon"\s+href="data:image\/svg\+xml,/);
  const [style = ''] = /<style>[\s\S]*?<\/style>/.exec(page) ?? [];
  expect(style.match(/url\((?!["']?data:)[^)]*\)|@import/g)).toBeNull();
});

describe('the weight of the page, in bytes after gzip', () => {
  const weigh = (text: string) => gzipSync(text, { level: 9 }).length;

  test('210 KB at most until it can be drawn', () => {
    expect(weigh(parts.start)).toBeLessThanOrEqual(210_000);
  });

  test('1.5 MB at most in all', () => {
    expect(weigh(html)).toBeLessThanOrEqual(1_500_000);
  });
});

describe('.vercel/output', () => {
  type Route = {
    src?: string;
    headers?: Record<string, string>;
    continue?: boolean;
    status?: number;
    dest?: string;
    handle?: string;
  };
  const config: { version: number; routes: Route[] } = JSON.parse(
    readFileSync(resolve(OUTPUT, 'config.json'), 'utf8'),
  );
  const border = config.routes.findIndex(({ handle }) => handle === 'error');
  const matching = (routes: Route[], path: string) =>
    routes.filter(({ src }) => src && new RegExp(src).test(path));

  test('has the same files as web/dist', () => {
    const files = readdirSync(resolve(OUTPUT, 'static'), { recursive: true, encoding: 'utf8' });
    expect(files.sort()).toEqual(readdirSync(DIST, { recursive: true }).sort());
    for (const file of files) {
      const same = readFileSync(resolve(OUTPUT, 'static', file)).equals(
        readFileSync(resolve(DIST, file)),
      );
      expect(same, file).toBe(true);
    }
  });

  test.each([
    ['/', html],
    ['/index.html', html],
    ['/404.html', notFound],
    ['/og.jpg', notFound],
    ['/INDEX.HTML', notFound],
    ['/index.html/', notFound],
    ['/missing', notFound],
    ['/a/deep/path.js', notFound],
    ['//', notFound],
  ])('gives all the headers to %s, once', (path, page) => {
    expect(config.version).toBe(3);
    const routes = matching(config.routes.slice(0, border), path);
    expect(routes).toHaveLength(1);
    expect(routes[0]).toMatchObject({ headers: headersFor(page), continue: true });
  });

  test('answers 404 when there is no file', () => {
    expect(matching(config.routes.slice(border), '/missing')).toEqual([
      { status: 404, src: '^/.*$', dest: '/404.html' },
    ]);
  });
});
