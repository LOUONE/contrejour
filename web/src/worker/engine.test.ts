import { expect, test } from 'vitest';
import { EXAMPLE_EMAIL } from '../example.ts';
import { readEmail, startEngine } from './engine.ts';

// Runs the real WebAssembly in Node, so a field renamed in Rust fails here.
test('the inlined WebAssembly reads the example', () => {
  startEngine();
  const bytes = new TextEncoder().encode(EXAMPLE_EMAIL);
  expect(readEmail(bytes)).toEqual({
    from_name: 'Service Client PayPal',
    from_address: 'alerte@secure-paypal.example',
    subject: 'Votre compte a été limité',
    text_chars: expect.any(Number),
    html_chars: expect.any(Number),
    parts: 3,
    attachments: [],
    bytes: bytes.length,
  });
});
