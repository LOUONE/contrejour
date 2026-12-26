import { describe, expect, it } from 'vitest';
import { examples } from '../examples.ts';
import { translations } from '../i18n.ts';
import type { Finding, Report } from '../report.ts';
import { EMAILS, LANGUAGES } from './options.ts';

/** One of each. The type makes this list fail to compile when a kind is missing. */
const findings: { [Kind in Finding['kind']]: Extract<Finding, { kind: Kind }> } = {
  'brand-mismatch': { kind: 'brand-mismatch', brand: 'PayPal', address: 'a@b.example' },
  'link-to-ip': { kind: 'link-to-ip', shown: 'paypal.com', host: '198.51.100.23' },
  'link-with-decoy': { kind: 'link-with-decoy', decoy: 'paypal.com', host: 'evil.example' },
  'disguised-file': { kind: 'disguised-file', name: 'facture.pdf.exe', shown: 'pdf', real: 'exe' },
  'link-elsewhere': { kind: 'link-elsewhere', shown: 'a.example', host: 'b.example' },
  'unverified-sender': { kind: 'unverified-sender' },
  'asks-secrets': { kind: 'asks-secrets', what: 'password' },
  deadline: { kind: 'deadline', hours: 24 },
  'reply-elsewhere': { kind: 'reply-elsewhere', address: 'a@b.example' },
  'known-wording': { kind: 'known-wording' },
  'remote-image': { kind: 'remote-image', host: 'pixel.example' },
};

describe.each(LANGUAGES)('the sentences in %s', (lang) => {
  it.each(Object.values(findings))('exist for $kind', (finding) => {
    const strings = translations[lang];
    const { text } = strings.describe(finding);
    for (const sentence of [strings.why(finding), strings.act(finding), text]) {
      expect(sentence).toMatch(/\S{2,}.*\.$/);
      expect(sentence).not.toContain('undefined');
    }
  });
});

/** The ids that the sheet points to. */
function usedIds({ sheet }: Report): string[] {
  const inBlocks = sheet.blocks.flatMap((block) =>
    block.type === 'image' ? [block.evidence] : block.segments.map(({ evidence }) => evidence),
  );
  return [sheet.from.evidence, ...inBlocks].filter((id) => id !== undefined);
}

describe.each(LANGUAGES)('the examples in %s', (lang) => {
  it.each(EMAILS)('link each piece of evidence of %s to one passage', (email) => {
    const report = examples[lang][email];
    const ids = report.evidence.map(({ id }) => id);
    expect(usedIds(report).sort()).toEqual(ids.sort());
    if (report.main) expect(ids).toContain(report.main);
    else expect(ids).toEqual([]);
  });
});
