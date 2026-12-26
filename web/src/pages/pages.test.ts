import { existsSync, readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { REPOSITORY_URL } from '../repository.ts';
import { LANGUAGES } from '../screen/options.ts';
import { EmlPage } from './EmlPage.tsx';
import { LINKS } from './links.ts';
import { MethodPage } from './MethodPage.tsx';
import { numbers } from './numbers.ts';
import { pageTexts } from './texts.ts';
import { viewOf } from './view.ts';

const ROOT = new URL('../../../', import.meta.url);
const read = (path: string) => readFileSync(new URL(path, ROOT), 'utf8');
const { levels, date } = JSON.parse(read('docs/reports/core.json'));

describe('viewOf', () => {
  it('knows two pages, and the rest is the main screen', () => {
    expect(['#eml', '#method'].map(viewOf)).toEqual(['eml', 'method']);
    for (const hash of ['', '#', '#EML', '#eml/', '#constructor', '#email']) {
      expect(viewOf(hash)).toBe('main');
    }
  });
});

it('has the numbers of the last measure', () => {
  expect(numbers.date).toBe(date);
  for (const name of ['phishing', 'honest', 'personal'] as const) {
    const { alert, doubt, nothing } = levels[name];
    const total = alert + doubt + nothing;
    expect(numbers[name]).toEqual({
      total,
      alert: Math.round((alert / total) * 100),
      doubt: Math.round((doubt / total) * 100),
      nothing: Math.round((nothing / total) * 100),
    });
  }
});

describe('the links', () => {
  it('to our repository lead to files that exist', () => {
    const files = Object.values(LINKS).filter((url) => url.startsWith(REPOSITORY_URL));
    expect(files).toHaveLength(2);
    for (const url of files) {
      const path = url.replace(`${REPOSITORY_URL}/blob/main/`, '');
      expect(existsSync(new URL(path, ROOT)), path).toBe(true);
    }
  });

  it('to the corpora are those of the credits', () => {
    const credits: string[] = JSON.parse(read('artifact/model.json')).credits;
    expect(credits).toHaveLength(2);
    for (const url of [LINKS.nazario, LINKS.spamassassin]) {
      expect(credits.join('\n')).toContain(url);
    }
  });
});

describe.each(LANGUAGES)('the pages in %s', (lang) => {
  const texts = pageTexts[lang];
  const eml = renderToStaticMarkup(createElement(EmlPage, { texts, titleRef: null }));
  const method = renderToStaticMarkup(createElement(MethodPage, { texts, titleRef: null }));

  it.each([
    ['eml', eml, 4],
    ['method', method, 5],
  ])('open every outside link without a trace: %s', (_name, markup, count) => {
    const links = markup.match(/<a [^>]*href="https:[^>]*>/g) ?? [];
    expect(links).toHaveLength(count);
    for (const link of links) {
      expect(link).toContain('rel="noreferrer noopener"');
      expect(link).not.toContain('target');
    }
    // No link was left as it is written in the texts.
    expect(markup).not.toMatch(/\]\(|undefined|NaN/);
  });

  it('show the table, with a caption and a heading for each cell', () => {
    expect(method.match(/<caption/g)).toHaveLength(1);
    expect(method.match(/scope="col"/g)).toHaveLength(4);
    expect(method.match(/scope="row"/g)).toHaveLength(3);
    expect(method.match(/<td>\d+\u00a0?%<\/td>/g)).toHaveLength(9);
  });

  it('never let a line start with a sign', () => {
    if (lang === 'fr') expect(eml + method).not.toMatch(/ [:;?!»%]|« |\d \d{3}/);
  });
});
