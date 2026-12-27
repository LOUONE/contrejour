import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { translations } from '../i18n.ts';
import type { Block, Report } from '../report.ts';
import { Details } from './Details.tsx';
import { EvidenceList } from './EvidenceList.tsx';
import { Session } from './Session.tsx';
import { Sheet } from './Sheet.tsx';
import { Failure, Verdict } from './Verdict.tsx';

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
    { id: 'reply', strength: 'weak', finding: { kind: 'reply-elsewhere', address: ATTRIBUTE } },
    {
      id: 'file',
      strength: 'strong',
      finding: { kind: 'disguised-file', name: HTML, shown: 'pdf', real: ATTRIBUTE },
    },
  ],
  details: {
    score: 0.997,
    margin: 5,
    contributions: [
      { feature: 'text:word', term: HTML, value: 2 },
      { feature: 'text:letters', term: `${ATTRIBUTE}\u202E`, value: -1 },
    ],
  },
  sheet: {
    from: { name: HTML, host: ATTRIBUTE, evidence: 'sender' },
    replyTo: { address: ATTRIBUTE, evidence: 'reply' },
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
    files: [{ name: HTML, evidence: 'file' }, { name: `${HTML}\u202E` }],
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
  failure: renderToStaticMarkup(
    createElement(Failure, {
      failed: { step: 'failed', file: HTML, reason: 'not-an-email' },
      strings,
    }),
  ),
  session: renderToStaticMarkup(
    createElement(Session, {
      opened: [
        { id: 1, name: ATTRIBUTE, report: hostile, ms: 1, openedAt: 0 },
        {
          id: 2,
          ms: 1,
          openedAt: 0,
          name: ATTRIBUTE,
          report: { ...hostile, sheet: { ...hostile.sheet, subject: '' } },
        },
      ],
      shown: 1,
      strings,
      onShow: nothing,
    }),
  ),
  details: hostile.details
    ? renderToStaticMarkup(createElement(Details, { details: hostile.details, strings, ms: 6 }))
    : '',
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

/** The only link among these parts is ours, and leads to one of our pages. */
const OUR_LINK = '<a href="#eml">Get the .eml file</a>';

describe.each(Object.entries(parts))('a hostile email in the %s', (_name, whole) => {
  const markup = whole.replace(OUR_LINK, '');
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

describe('the technical details', () => {
  it('show hidden characters, and give each weight to a screen reader', () => {
    expect(parts.details).toContain('[U+202E]');
    expect(parts.details).toContain(', towards phishing, weight 2.00');
    expect(parts.details).toContain(', away from phishing, weight 1.00');
  });

  it('draw a bar on the side where it pushes', () => {
    expect(parts.details).toContain('<rect x="0" width="100"');
    expect(parts.details).toContain('<rect x="-50" width="50"');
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

  it('says where a reply would go, and what a disguised file is', () => {
    expect(parts['lit sheet']).toContain(`${strings.replyGoesTo} <code>`);
    expect(parts['lit sheet']).toContain(`${strings.really('').label} <code>`);
    // Only the first file has something to hide.
    expect(parts['lit sheet'].match(/class="paper-clip"/g)).toHaveLength(2);
    expect(parts['lit sheet'].match(/really a program/g)).toHaveLength(1);
  });

  it('does not show a date that is not one', () => {
    expect(parts['front sheet']).not.toContain('class="date"');
  });

  it.each([
    [strings.empty, [], undefined],
    [strings.onlyFiles, [], [{ name: 'a.pdf' }]],
    [strings.onlyImages, [{ type: 'image', host: 'a.example' }], [{ name: 'a.pdf' }]],
    [strings.empty, [{ type: 'paragraph', segments: [{ text: ' \n' }] }], undefined],
  ] satisfies [string, Block[], Report['sheet']['files']][])('says: %s', (text, blocks, files) => {
    const { files: _files, ...rest } = hostile.sheet;
    const report = { ...hostile, sheet: { ...rest, blocks, ...(files && { files }) } };
    const markup = renderToStaticMarkup(
      createElement(Sheet, { report, strings, passages: { ...passages, lit: false } }),
    );
    expect(markup).toContain(`<p class="note">${text}</p>`);
  });

  it('keeps the lit copy out of the keyboard order', () => {
    const buttons = parts['lit sheet'].match(/<button[^>]*>/g) ?? [];
    expect(buttons).toHaveLength(4);
    for (const button of buttons) expect(button).toContain('tabindex="-1"');
  });
});
