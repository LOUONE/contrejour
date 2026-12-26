import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { examples } from '../examples.ts';
import { startEngine } from './engine.ts';

// Runs the real WebAssembly in Node, with the model as the page sends it.
test('the inlined core and model read an email', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url));
  const { readEmail } = startEngine({
    model: read('../../../artifact/model.json').toString(),
    vocabulary: read('../../../artifact/vocab.bin').toString('base64'),
  });
  const email = read('../examples/paypal.fr.eml');
  expect(readEmail(email)).toEqual(examples.fr.paypal);
});
