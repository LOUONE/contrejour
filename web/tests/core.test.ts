// The Rust core inside its WebAssembly, in Node. `make test-web` builds it first.

import { readdirSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { Core, initSync } from '../src/generated/contrejour_wasm.js';
import type { Report } from '../src/report.ts';

const read = (path: string) => readFileSync(new URL(path, import.meta.url));
const readJson = (path: string) => JSON.parse(read(path).toString());

const CORE = '../../crates/core/tests';
const GOLDEN = `${CORE}/toy/golden/raw`;
const MODEL = read(`${CORE}/toy/model.json`);
const VOCAB = read(`${CORE}/toy/vocab.bin`);

let core: Core;
const analyse = (bytes: Uint8Array): Report => JSON.parse(core.analyse(bytes));

beforeAll(() => {
  initSync({ module: read('../src/generated/contrejour_wasm_bg.wasm') });
  core = new Core(MODEL, VOCAB);
});

describe('the made-up emails', () => {
  const reports: Record<string, Report> = readJson(`${CORE}/reports.json`);
  const names = readdirSync(new URL(GOLDEN, import.meta.url))
    .filter((name) => name.endsWith('.eml'))
    .map((name) => name.slice(0, -'.eml'.length));

  it('are 41', () => expect(names).toHaveLength(41));

  it.each(names)('give the report of the native core for %s', (name) => {
    const { details, ...found } = analyse(read(`${GOLDEN}/${name}.eml`));
    const { details: expected, ...rest } = reports[name] as Report;
    expect(found).toEqual(rest);

    // `ln` differs in its last bit between native code and WASM, so the sixth decimal may change.
    const near = (value: number) => expect.closeTo(value, 5);
    expect(expected).toBeDefined();
    if (!expected) return;
    expect(details).toEqual({
      score: near(expected.score),
      margin: near(expected.margin),
      contributions: expected.contributions.map(({ feature, value }) => ({
        feature,
        value: near(value),
      })),
    });
  });
});

describe('the Asian charsets, with the TextDecoder of JavaScript', () => {
  type Case = { name: string; raw: string; email: { subject: string; text_body: string } };
  const cases: Case[] = readJson(`${CORE}/vectors/parse/asian.json`);

  it('are 14 emails', () => expect(cases).toHaveLength(14));

  it.each(cases)('are read like Python does for $name', ({ raw, email }) => {
    const { sheet } = analyse(Buffer.from(raw, 'base64'));
    const text = sheet.blocks.flatMap((block) =>
      block.type === 'paragraph' ? block.segments.map((segment) => segment.text) : [],
    );
    expect(sheet.subject).toBe(email.subject);
    expect(text.join('')).toBe(email.text_body.trim());
  });
});

describe('a broken model', () => {
  const message = 'the files of the model are not valid';

  it.each([
    ['a file cut in the middle', MODEL.subarray(0, MODEL.length / 2), VOCAB],
    ['an empty file', new Uint8Array(), VOCAB],
    ['a vocabulary cut by one byte', MODEL, VOCAB.subarray(0, -1)],
  ])('is refused with a fixed message: %s', (_what, model, vocab) => {
    expect(() => new Core(model, vocab)).toThrow(new Error(message));
  });

  it('does not harm the core that already works', () => {
    expect(analyse(new Uint8Array()).level).toBe('nothing');
  });
});
