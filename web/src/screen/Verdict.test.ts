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
  /** The newsletter has two weak pieces of evidence. */
  const markup = (level: Level) => {
    const report: Report = { ...examples[lang].newsletter, level };
    // React writes an apostrophe as a reference.
    return renderToStaticMarkup(createElement(Verdict, { report, strings })).replaceAll(
      '&#x27;',
      "'",
    );
  };

  it('always says that nothing found proves nothing', () => {
    expect(markup('nothing')).toContain(strings.nothingWhy);
    expect(markup('nothing')).toContain(strings.nothingAct);
  });

  it('gives the main evidence as the reason of a doubt', () => {
    expect(markup('doubt')).not.toContain(strings.nothingWhy);
    expect(markup('doubt')).toContain(strings.why({ kind: 'link-elsewhere', shown: '', host: '' }));
  });
});
