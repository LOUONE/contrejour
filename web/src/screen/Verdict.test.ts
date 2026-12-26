import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { examples } from '../examples.ts';
import { translations } from '../i18n.ts';
import type { Level, Report } from '../report.ts';
import { LANGUAGES } from './options.ts';
import { Verdict } from './Verdict.tsx';

describe.each(LANGUAGES)('the verdict in %s', (lang) => {
  const strings = translations[lang];
  const { newsletter } = examples[lang];
  /** The newsletter has two weak pieces of evidence. */
  const markup = (level: Level, clues = 2) => {
    const report: Report = { ...newsletter, level, evidence: newsletter.evidence.slice(0, clues) };
    // React writes an apostrophe as a reference.
    return renderToStaticMarkup(createElement(Verdict, { report, strings })).replaceAll(
      '&#x27;',
      "'",
    );
  };

  it('says that nothing found proves nothing', () => {
    expect(markup('nothing', 0)).toContain(strings.title.nothing);
    expect(markup('nothing', 0)).toContain(strings.nothingWhy);
    expect(markup('nothing', 0)).toContain(strings.nothingAct);
  });

  it('does not say that nothing was found when the list shows something', () => {
    for (const clues of [1, 2]) {
      expect(markup('nothing', clues)).not.toContain(strings.title.nothing);
      expect(markup('nothing', clues)).toContain(strings.fewClues.title);
      expect(markup('nothing', clues)).toContain(strings.fewClues.why(clues));
      expect(markup('nothing', clues)).toContain(strings.nothingAct);
    }
    expect(strings.fewClues.why(1)).not.toBe(strings.fewClues.why(2));
  });

  it('gives the main evidence as the reason of a doubt', () => {
    expect(markup('doubt')).not.toContain(strings.nothingWhy);
    expect(markup('doubt')).toContain(strings.why({ kind: 'link-elsewhere', shown: '', host: '' }));
  });
});
