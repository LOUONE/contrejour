// The files that the tests and the captures open. All made up.

import { readFileSync } from 'node:fs';
import { examples } from '../src/examples.ts';
import type { Evidence, Report } from '../src/report.ts';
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

const PROGRAM = 'TVqQAAMAAAAEAAAA';
const PDF = 'JVBERi0xLjcK';

const attachment = (name: string, content: string) =>
  [
    '--b',
    `Content-Type: application/octet-stream; name="${name}"`,
    `Content-Disposition: attachment; filename="${name}"`,
    'Content-Transfer-Encoding: base64',
    '',
    content,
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
      attachment('invoice.pdf.exe', PROGRAM),
      attachment(`plan-of-the-garden-${'version-'.repeat(8)}final.pdf`, PDF),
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

const image = (id: string): Evidence => ({
  id,
  strength: 'weak',
  finding: { kind: 'remote-image', host: `${id}.garden.example` },
});

/** Weak clues and the level `nothing`, whatever the threshold of the model is. */
export const weakClues = (count: number): Report => {
  const evidence = Array.from({ length: count }, (_, i) => image(`image-${i + 1}`));
  return {
    ...examples.fr.colleague,
    level: 'nothing',
    main: evidence[0]?.id ?? null,
    evidence,
    sheet: {
      ...examples.fr.colleague.sheet,
      blocks: [
        ...examples.fr.colleague.sheet.blocks,
        ...evidence.map(({ id }) => ({
          type: 'image' as const,
          host: `${id}.garden.example`,
          evidence: id,
        })),
      ],
    },
  };
};
