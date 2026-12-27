// The reports of the examples, in git, against the core. `make test-web` builds it first.

import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { makeReports, REPORTS } from '../scripts/make-examples.ts';
import { examples } from '../src/examples.ts';
import { LANGUAGES } from '../src/screen/options.ts';

const artifact = new URL('../../artifact/model.json', import.meta.url);
const { thresholds } = JSON.parse(readFileSync(artifact, 'utf8'));

it('is what the core says today. If not: npm run examples', () => {
  expect(readFileSync(REPORTS, 'utf8')).toBe(makeReports());
});

describe.each(LANGUAGES)('the examples in %s', (lang) => {
  const { paypal, colleague, parcel } = examples[lang];

  it('show an alert, with its strong evidence first', () => {
    expect(paypal.level).toBe('alert');
    expect(paypal.evidence[0]).toMatchObject({ id: paypal.main, strength: 'strong' });
  });

  it('show an ordinary message, with nothing in the list', () => {
    expect(colleague.level).toBe('nothing');
    expect(colleague.evidence).toEqual([]);
  });

  /** A very common trick, without a strong clue: it must stay a good example of a doubt. */
  it('show a parcel notice, with a doubt that comes from weak clues', () => {
    expect(parcel.level).toBe('doubt');
    expect(parcel.evidence.map(({ finding }) => finding.kind)).toEqual([
      'link-elsewhere',
      'deadline',
      // The model learnt from English mail, so it only speaks about the wording of an English text.
      ...(lang === 'en' ? ['known-wording'] : []),
    ]);
    for (const { strength } of parcel.evidence) expect(strength).toBe('weak');
    // Far from the threshold, so that a small change of the model does not change the level.
    expect(parcel.details?.score).toBeGreaterThan(thresholds['1pct'].value + 0.3);
  });
});
