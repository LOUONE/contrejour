import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { examples } from '../examples.ts';
import { startEngine } from './engine.ts';

// Runs the real WebAssembly in Node, with the model as the bundler gives it.
test('the inlined core and model read an email', () => {
  const { readEmail } = startEngine();
  const email = readFileSync(new URL('../examples/paypal.fr.eml', import.meta.url));
  expect(readEmail(email)).toEqual(examples.fr.paypal);
});
