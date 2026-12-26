// The files that the tests and the captures open. All made up.

import { readFileSync } from 'node:fs';
import { examples } from '../src/examples.ts';
import type { Report } from '../src/report.ts';
import type { FailureReason } from '../src/worker/messages.ts';
import type { TestFile } from './screen.ts';

const HEADERS = [
  'From: Camille Rey <camille.rey@atelier.example>',
  'Date: Thu, 14 Jan 2027 10:15:31 +0100',
];
const HTML = 'Content-Type: text/html; charset=utf-8';

const eml = (name: string, headers: string[], body: string): TestFile => ({
  name,
  content: `${headers.join('\r\n')}\r\n\r\n${body}`,
});

export const plain = (subject: string, name = `${subject}.eml`): TestFile =>
  eml(name, [...HEADERS, `Subject: ${subject}`], 'Hello,\n\nSee you on Friday.\n');

export const example = (name: string): TestFile => ({
  name: `${name}.eml`,
  content: readFileSync(new URL(`../src/examples/${name}.eml`, import.meta.url)),
});

const attachment = (name: string) =>
  [
    '--b',
    `Content-Type: application/octet-stream; name="${name}"`,
    `Content-Disposition: attachment; filename="${name}"`,
    'Content-Transfer-Encoding: base64',
    '',
    'TVqQAAMAAAAEAAAA',
  ].join('\r\n');

export const emails = {
  empty: eml('empty.eml', [...HEADERS, 'Subject: Nothing inside'], ''),
  onlyImages: eml(
    'images.eml',
    [...HEADERS, 'Subject: Our offers', HTML],
    '<img src="https://img.shop.example/a.png"><img src="https://cdn.shop.example/b.png">',
  ),
  noSubject: eml('no-subject.eml', HEADERS, 'Hello,\n\nCall me back.\n'),
  nobody: eml('nobody.eml', ['Subject: Who wrote this?'], 'Guess.\n'),
  cut: eml(
    'long.eml',
    [...HEADERS, 'Subject: A very long story'],
    'One more sentence of this story. '.repeat(900),
  ),
  oneClue: eml(
    'one-clue.eml',
    [...HEADERS, 'Subject: Photos of the garden', HTML],
    '<p>Hello,</p><p>Here are the photos of the garden.</p><img src="https://img.garden.example/a.png">',
  ),
  longSubject: eml(
    `${'a-very-long-file-name-'.repeat(8)}final.eml`,
    [...HEADERS, `Subject: ${'Minutes of the meeting about the garden and the fence '.repeat(4)}`],
    'Hello,\n\nHere they are.\n',
  ),
  replyAndFiles: eml(
    'reply.eml',
    [
      'From: Camille Rey <camille.rey@atelier.example>',
      'Reply-To: camille.rey.atelier@post.example',
      'Date: Thu, 14 Jan 2027 10:15:31 +0100',
      'Subject: The invoice',
      'MIME-Version: 1.0',
      'Content-Type: multipart/mixed; boundary="b"',
    ],
    [
      '--b',
      'Content-Type: text/plain; charset=utf-8',
      '',
      'Hello,',
      '',
      'The invoice is attached.',
      attachment('invoice.pdf.exe'),
      attachment('plan.pdf'),
      '--b--',
      '',
    ].join('\r\n'),
  ),
};

const PNG =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';

/** Files that are not emails, and what the page says about them. */
export const notEmails: (TestFile & { reason: FailureReason })[] = [
  {
    name: 'invoice.pdf',
    content: '%PDF-1.7\n%\u00e2\u00e3\n1 0 obj\n<</Type /Catalog>>\nendobj\n',
    reason: 'not-an-email',
  },
  { name: 'photo.png', content: Buffer.from(PNG, 'base64'), reason: 'not-an-email' },
  {
    name: 'letter.docx',
    content: Buffer.from('PK\x03\x04\x14\0\x06\0\x08\0[Content_Types].xml', 'latin1'),
    reason: 'not-an-email',
  },
  {
    name: 'notes.txt',
    content: 'Shopping list\n\n- bread\n- milk: two\n',
    reason: 'not-an-email',
  },
  { name: 'empty.eml', content: '', reason: 'not-an-email' },
  {
    name: 'message.msg',
    content: Buffer.from([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1, 0, 0]),
    reason: 'outlook-format',
  },
];

/** The core does not send `replyTo` and `files` yet, so this report is written by hand. */
export const replyAndFiles: Report = {
  ...examples.fr.colleague,
  level: 'doubt',
  main: 'disguised-file-1',
  evidence: [
    {
      id: 'disguised-file-1',
      strength: 'strong',
      finding: { kind: 'disguised-file', name: 'facture.pdf.exe', shown: 'pdf', real: 'exe' },
    },
    {
      id: 'reply-elsewhere-1',
      strength: 'weak',
      finding: { kind: 'reply-elsewhere', address: 'camille.rey.atelier@courrier.example' },
    },
  ],
  sheet: {
    ...examples.fr.colleague.sheet,
    replyTo: {
      address: 'camille.rey.atelier@courrier.example',
      evidence: 'reply-elsewhere-1',
    },
    files: [
      { name: 'facture.pdf.exe', evidence: 'disguised-file-1' },
      { name: `plan-du-jardin-${'version-'.repeat(8)}finale.pdf` },
    ],
  },
};
