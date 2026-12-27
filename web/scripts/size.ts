// Prints the raw, gzip and brotli size of the page, and of each of its parts.

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { brotliCompressSync, gzipSync } from 'node:zlib';
import { partsOf } from '../build/page.ts';

const WEB = resolve(import.meta.dirname, '..');
const SHADERS = join(WEB, 'src/scene/shaders');

const print = (name: string, cells: (string | number)[]) =>
  console.log(name.padEnd(48) + cells.map((cell) => String(cell).padStart(10)).join(''));

const printSizes = (name: string, content: string) =>
  print(name, [
    Buffer.byteLength(content),
    gzipSync(content, { level: 9 }).length,
    // Brotli already uses its best level by default.
    brotliCompressSync(content).length,
  ]);

const html = readFileSync(join(WEB, 'dist/index.html'), 'utf8');
const parts = partsOf(html);
const shaders = readdirSync(SHADERS).map((name) => readFileSync(join(SHADERS, name), 'utf8'));

print('The page, web/dist/index.html, in bytes', ['raw', 'gzip', 'brotli']);
printSizes('the whole file', html);
printSizes('up to the end of the script, to draw the page', parts.start);
console.log();
// Each part is compressed alone here, so the sum is not exactly the file.
printSizes('style', parts.style);
printSizes('fonts', parts.fonts);
printSizes('script', parts.script);
printSizes('  of which the shaders', shaders.join('\n'));
printSizes('engine', parts.engine);
printSizes('model', parts.model);
printSizes('vocabulary', parts.vocabulary);
