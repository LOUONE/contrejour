import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { translations } from '../i18n.ts';
import type { Report } from '../report.ts';
import { EvidenceList } from './EvidenceList.tsx';
import { Sheet } from './Sheet.tsx';
import { Verdict } from './Verdict.tsx';

const HTML = '<img src=x onerror=alert(1)>';
const ATTRIBUTE = '" onclick="alert(1)" style="color:red';
const SCRIPT = 'javascript:alert(1)';

/** Every text of this email tries something. The second link is in the middle of a sentence. */
const hostile: Report = {
  level: 'alert',
  main: 'sender',
  fingerprint: '0'.repeat(32),
  evidence: [
    {
      id: 'sender',
      strength: 'strong',
      finding: { kind: 'brand-mismatch', brand: HTML, address: ATTRIBUTE },
    },
    { id: 'link', strength: 'strong', finding: { kind: 'link-to-ip', shown: HTML, host: SCRIPT } },
    { id: 'image', strength: 'weak', finding: { kind: 'remote-image', host: ATTRIBUTE } },
  ],
  sheet: {
    from: { name: HTML, host: ATTRIBUTE, evidence: 'sender' },
    subject: `${HTML}\u202E`,
    date: ATTRIBUTE,
    blocks: [
      {
        type: 'paragraph',
        segments: [
          { text: 'Before ' },
          { text: SCRIPT, leadsTo: SCRIPT, evidence: 'link' },
          { text: ' after ' },
          { text: HTML, leadsTo: HTML },
        ],
      },
      { type: 'image', host: ATTRIBUTE, evidence: 'image' },
    ],
  },
};

const nothing = () => {};
const passages = { selected: 'link', focused: null, onSelect: nothing, onFocus: nothing };
const strings = translations.en;

const sheet = (lit: boolean) =>
  renderToStaticMarkup(
    createElement(Sheet, { report: hostile, strings, passages: { ...passages, lit } }),
  );

const parts = {
  'front sheet': sheet(false),
  'lit sheet': sheet(true),
  verdict: renderToStaticMarkup(createElement(Verdict, { report: hostile, strings })),
  evidence: renderToStaticMarkup(
    createElement(EvidenceList, {
      report: hostile,
      strings,
      selected: null,
      onSelect: nothing,
      onFocus: nothing,
    }),
  ),
};

describe.each(Object.entries(parts))('a hostile email in the %s', (_name, markup) => {
  const tags = markup.match(/<[^>]*>/g)?.join('') ?? '';

  it('stays text', () => {
    expect(markup).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(markup).not.toMatch(/<(a|img|script|iframe)\b/);
  });

  it('never gets into a tag', () => {
    expect(tags).not.toMatch(/ (style|href|src|on\w+)=/);
    expect(tags).not.toContain('alert(1)');
  });
});

describe('the sheet', () => {
  it('shows hidden characters', () => {
    expect(parts['front sheet']).toContain('[U+202E]');
  });

  it('puts the truth under a link inside a sentence', () => {
    const link = 'class="link"><button';
    expect(parts['front sheet']).toContain(`Before <span ${link}`);
    expect(parts['front sheet']).toContain('</span> after <span class="link">');
  });

  it('keeps the lit copy out of the keyboard order', () => {
    const buttons = parts['lit sheet'].match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(3);
    for (const button of buttons) expect(button).toContain('tabindex="-1"');
  });
});
