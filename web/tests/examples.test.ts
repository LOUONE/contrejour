// The reports of the examples, in git, against the core. `make test-web` builds it first.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeReports, REPORTS } from '../scripts/make-examples.ts';
import { examples } from '../src/examples.ts';
import { LANGUAGES } from '../src/screen/options.ts';

it('is what the core says today. If not: npm run examples', () => {
  expect(readFileSync(REPORTS, 'utf8')).toBe(makeReports());
});

describe.each(LANGUAGES)('the examples in %s', (lang) => {
  const { paypal, colleague, newsletter } = examples[lang];

  it('show an alert, with its strong evidence first', () => {
    expect(paypal.level).toBe('alert');
    expect(paypal.evidence[0]).toMatchObject({ id: paypal.main, strength: 'strong' });
  });

  it('show an ordinary message, with nothing in the list', () => {
    expect(colleague.level).toBe('nothing');
    expect(colleague.evidence).toEqual([]);
  });

  it('show a newsletter, with weak clues only', () => {
    expect(['doubt', 'nothing']).toContain(newsletter.level);
    expect(newsletter.evidence.length).toBeGreaterThan(0);
    for (const { strength } of newsletter.evidence) expect(strength).toBe('weak');
  });
});
