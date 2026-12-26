import { describe, expect, it } from 'vitest';
import { readOptions } from './options.ts';

const defaults = { lang: 'fr', email: 'paypal', allLit: false };

describe('readOptions', () => {
  it('has defaults', () => {
    expect(readOptions('', 'fr-CH')).toEqual(defaults);
  });

  it('speaks English to everyone else', () => {
    expect(readOptions('', 'de-CH').lang).toBe('en');
    expect(readOptions('', '').lang).toBe('en');
  });

  it('reads every option', () => {
    const search = '?lang=en&email=newsletter&light=all';
    expect(readOptions(search, 'fr')).toEqual({
      lang: 'en',
      email: 'newsletter',
      allLit: true,
    });
  });

  it('ignores unknown values', () => {
    for (const email of ['constructor', '__proto__', '']) {
      const search = `?lang=xx&email=${email}&light=ALL`;
      expect(readOptions(search, 'fr')).toEqual(defaults);
    }
  });
});
