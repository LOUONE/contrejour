// Prints the raw, gzip and brotli size of every built file, then of what a visit needs.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const WEB = resolve(import.meta.dirname, '..');
const DIST = join(WEB, 'dist');
const SHADERS = join(WEB, 'src/scene/shaders');

const print = (name: string, cells: (string | number)[]) =>
  console.log(name.padEnd(68) + cells.map((cell) => String(cell).padStart(10)).join(''));

const sizesOf = (content: Buffer) =>
  // Brotli already uses its best level by default.
  [content, gzipSync(content, { level: 9 }), brotliCompressSync(content)].map(
    ({ length }) => length,
  );

const files = readdirSync(DIST, { recursive: true, encoding: 'utf8' })
  .filter((name) => statSync(join(DIST, name)).isFile())
  .sort()
  .map((name) => ({ name, sizes: sizesOf(readFileSync(join(DIST, name))) }));

const isWorker = (name: string) => /worker-[^/]*\.js$/.test(name);
const isFont = (name: string) => name.endsWith('.woff2');

function printSum(title: string, isCounted: (name: string) => boolean) {
  const counted = files.filter(({ name }) => isCounted(name));
  print(
    title,
    [0, 1, 2].map((column) => counted.reduce((sum, { sizes }) => sum + (sizes[column] ?? 0), 0)),
  );
}

print('Site, web/dist, in bytes', ['raw', 'gzip', 'brotli']);
for (const { name, sizes } of files) print(name, sizes);
console.log();
printSum('the page: HTML, CSS and JS', (name) => !isWorker(name) && !isFont(name));
const shaders = readdirSync(SHADERS).map((name) => readFileSync(join(SHADERS, name)));
print('  of which the shaders', sizesOf(Buffer.concat(shaders)));
printSum('the worker, with the core and the model', isWorker);
// A browser only downloads the fonts in use, so a visit costs less than the total.
printSum('the fonts', isFont);
printSum('total', () => true);
