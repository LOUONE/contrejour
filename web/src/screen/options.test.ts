import { describe, expect, it } from 'vitest';
import { readOptions } from './options.ts';

const defaults = { lang: 'fr', lamp: 'room', fonts: 'press', email: 'paypal', allLit: false };

describe('readOptions', () => {
  it('has defaults', () => {
    expect(readOptions('', 'fr-CH')).toEqual(defaults);
  });

  it('speaks English to everyone else', () => {
    expect(readOptions('', 'de-CH').lang).toBe('en');
    expect(readOptions('', '').lang).toBe('en');
  });

  it('reads every option', () => {
    const search = '?lang=en&lamp=torch&fonts=postal&email=newsletter&light=all';
    expect(readOptions(search, 'fr')).toEqual({
      lang: 'en',
      lamp: 'torch',
      fonts: 'postal',
      email: 'newsletter',
      allLit: true,
    });
  });

  it('ignores unknown values', () => {
    const search = '?lang=xx&lamp=__proto__&fonts=&email=constructor&light=ALL';
    expect(readOptions(search, 'fr')).toEqual(defaults);
  });
});
