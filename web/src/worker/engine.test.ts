import { expect, test } from 'vitest';
import { readEmail, startEngine } from './engine.ts';

const EMAIL = [
  'From: "Service Client PayPal" <alerte@secure-paypal.example>',
  'Subject: =?utf-8?Q?Votre_compte_a_=C3=A9t=C3=A9_limit=C3=A9?=',
  'Content-Type: multipart/alternative; boundary="limite"',
  '',
  '--limite',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Bonjour.',
  '--limite',
  'Content-Type: text/html; charset=utf-8',
  '',
  '<p>Bonjour.</p>',
  '--limite--',
  '',
].join('\r\n');

// Runs the real WebAssembly in Node, so a field renamed in Rust fails here.
test('the inlined WebAssembly reads an email', () => {
  startEngine();
  const bytes = new TextEncoder().encode(EMAIL);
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
