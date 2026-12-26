// Prints the raw, gzip and brotli size of every built file, for the site then for the prototype.

import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';

const WEB = resolve(import.meta.dirname, '..');

const print = (name: string, cells: (string | number)[]) =>
  console.log(name.padEnd(68) + cells.map((cell) => String(cell).padStart(10)).join(''));

const sizesOf = (content: Buffer) =>
  // Brotli already uses its best level by default.
  [content, gzipSync(content, { level: 9 }), brotliCompressSync(content)].map(
    ({ length }) => length,
  );

function printBuild(title: string, folder: string) {
  const root = join(WEB, folder);
  const files = readdirSync(root, { recursive: true, encoding: 'utf8' })
    .filter((name) => statSync(join(root, name)).isFile())
    .sort();

  const rows = files.map((name) => {
    return { name, sizes: sizesOf(readFileSync(join(root, name))) };
  });

  const total = [0, 1, 2].map((column) =>
    rows.reduce((sum, { sizes }) => sum + (sizes[column] ?? 0), 0),
  );

  print(`${title}, web/${folder}, in bytes`, ['raw', 'gzip', 'brotli']);
  for (const { name, sizes } of rows) print(name, sizes);
  print('total', total);
}

// A browser only downloads the fonts in use, so a visit costs less than the total.
printBuild('Site', 'dist');
const SHADERS = join(WEB, 'src/scene/shaders');
const shaders = readdirSync(SHADERS).map((name) => readFileSync(join(SHADERS, name)));
print('of which the shaders, inside the JS', sizesOf(Buffer.concat(shaders)));
console.log();
printBuild('Prototype, not deployed', 'dist-prototype');
