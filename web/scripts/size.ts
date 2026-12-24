// Prints the raw, gzip and brotli size of every file in web/dist, then the total.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const DIST = resolve(import.meta.dirname, '../dist');

const files = readdirSync(DIST, { recursive: true, encoding: 'utf8' })
  .filter((name) => statSync(join(DIST, name)).isFile())
  .sort();

const rows = files.map((name) => {
  const content = readFileSync(join(DIST, name));
  // Brotli already uses its best level by default.
  const sizes = [content, gzipSync(content, { level: 9 }), brotliCompressSync(content)];
  return { name, sizes: sizes.map((bytes) => bytes.length) };
});

const total = [0, 1, 2].map((column) =>
  rows.reduce((sum, { sizes }) => sum + (sizes[column] ?? 0), 0),
);

const print = (name: string, cells: (string | number)[]) =>
  console.log(name.padEnd(36) + cells.map((cell) => String(cell).padStart(10)).join(''));

print('web/dist, in bytes', ['raw', 'gzip', 'brotli']);
for (const { name, sizes } of rows) print(name, sizes);
print('total', total);
