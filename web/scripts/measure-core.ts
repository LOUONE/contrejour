// Times the Rust core in Node, with the model of a folder. `make wasm` first, then, from web/:
//
//   node scripts/measure-core.ts ../artifact
//
// Every email here is made up: those of golden/raw in the folder, and two long ones.

import { readdirSync, readFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { performance } from 'node:perf_hooks';
import { Core, initSync } from '../src/generated/contrejour_wasm.js';

const RUNS = 20;

const folder = process.argv[2];
if (!folder) {
  console.error('usage: node scripts/measure-core.ts FOLDER, with model.json and vocab.bin in it');
  process.exit(1);
}

function timed<T>(work: () => T): { result: T; ms: number } {
  const start = performance.now();
  const result = work();
  return { result, ms: performance.now() - start };
}

function print(name: string, times: number[]): void {
  const sorted = times.toSorted((a, b) => a - b);
  const median = sorted[Math.floor(sorted.length / 2)] ?? 0;
  const cells = [median, sorted.at(-1) ?? 0].map((ms) => ms.toFixed(2).padStart(10));
  console.log(name.padEnd(36) + cells.join(''));
}

/** An HTML newsletter of about `size` bytes. Words change, or the core would look up only a few. */
function longEmail(size: number): Buffer {
  const words = 'account invoice garden train verify dinner photo update meeting password'.split(
    ' ',
  );
  const paragraphs: string[] = [];
  for (let i = 0, length = 0; length < size; i++) {
    const text = Array.from(
      { length: 40 },
      (_, k) => `${words[(i * 7 + k * k) % words.length]}${i % 90}`,
    );
    const link = `<a href="https://shop.example/item/${i}">see item ${i}</a>`;
    const paragraph = `<p>${text.join(' ')} ${link}</p>\n`;
    paragraphs.push(paragraph);
    length += paragraph.length;
  }
  const headers =
    'From: Shop <news@shop.example>\nSubject: News\nContent-Type: text/html; charset=utf-8';
  return Buffer.from(`${headers}\n\n${paragraphs.join('')}`);
}

const wasm = readFileSync(resolve(import.meta.dirname, '../src/generated/contrejour_wasm_bg.wasm'));
const compiled = timed(() => initSync({ module: wasm }));
const model = readFileSync(join(folder, 'model.json'));
const vocab = readFileSync(join(folder, 'vocab.bin'));

console.log('milliseconds'.padEnd(36) + 'median'.padStart(10) + 'slowest'.padStart(10));
print('compile the WASM, once', [compiled.ms]);

// The first load is the one that a visitor waits for.
const first = timed(() => new Core(model, vocab));
print('load the model, first time', [first.ms]);
print(
  'load the model, again',
  Array.from({ length: RUNS }, () => {
    const { result, ms } = timed(() => new Core(model, vocab));
    result.free();
    return ms;
  }),
);

const core = first.result;
const analyse = (email: Uint8Array) => timed(() => core.analyse(email)).ms;

const golden = join(folder, 'golden/raw');
const emails = readdirSync(golden)
  .filter((name) => name.endsWith('.eml'))
  .map((name) => readFileSync(join(golden, name)));
print(`${emails.length} emails, first time`, emails.map(analyse));
print(`${emails.length} emails, ${RUNS} times`, Array(RUNS).fill(emails).flat().map(analyse));
for (const [name, size] of [
  ['50 KB', 50_000],
  ['1 MB', 1_000_000],
] as const) {
  const email = longEmail(size);
  print(`one email of ${name}, ${RUNS} times`, Array(RUNS).fill(email).map(analyse));
}
