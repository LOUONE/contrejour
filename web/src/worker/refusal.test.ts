import { describe, expect, it } from 'vitest';
import { refusal } from './refusal.ts';

const bytes = (text: string) => Buffer.from(text, 'latin1');
const OUTLOOK = '\xD0\xCF\x11\xE0\xA1\xB1\x1A\xE1';

describe('refusal', () => {
  it.each([
    ['a normal email', 'From: a@b.example\r\nSubject: Hi\r\n\r\nHello'],
    ['old line ends', 'Subject: Hi\rFrom: a@b.example\r\rHello'],
    ['one known header, after others', 'X-Spam: no\n  at all\nRECEIVED : from here\n\nHello'],
    ['a mailbox', 'From camille Mon Jan  4 10:00:00 2027\nTo: a@b.example\n\nHello'],
    ['headers without a body', 'Subject: Hi'],
  ])('accepts %s', (_name, text) => {
    expect(refusal(bytes(text), 'a.eml')).toBeNull();
  });

  it.each([
    ['an empty file', ''],
    ['a PDF', '%PDF-1.7\n%\xE2\xE3\xCF\xD3\n1 0 obj\n<</Type: /Catalog>>'],
    ['a PNG', '\x89PNG\r\n\x1A\n\0\0\0\rIHDR'],
    ['a .docx', 'PK\x03\x04\x14\0\x06\0[Content_Types].xml'],
    ['a text', 'Shopping list\n\n- bread\n- milk'],
    ['a text with a header lower down', 'Dear all,\nSubject: the garden\n'],
    ['headers that nobody knows', 'colour: blue\nsize: 12\n\nHello'],
  ])('refuses %s', (_name, text) => {
    // The name proves nothing.
    expect(refusal(bytes(text), 'a.eml')).toBe('not-an-email');
  });

  it('knows the format of Outlook, and not only by its first bytes', () => {
    expect(refusal(bytes(OUTLOOK), 'Facture.MSG')).toBe('outlook-format');
    expect(refusal(bytes(OUTLOOK), 'budget.xls')).toBe('not-an-email');
    expect(refusal(bytes('Subject: Hi\n\n'), 'renamed.msg')).toBeNull();
  });
});
