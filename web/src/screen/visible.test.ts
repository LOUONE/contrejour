import { describe, expect, it } from 'vitest';
import { shortName, visible } from './visible.ts';

const code = (character: string) =>
  (character.codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, '0');

describe('visible', () => {
  it.each([
    ['right to left override', '\u202E'],
    ['isolates', '\u2066'],
    ['end of isolate', '\u2069'],
    ['zero width space', '\u200B'],
    ['soft hyphen', '\u00AD'],
    ['byte order mark', '\uFEFF'],
    ['zero byte', '\0'],
    ['escape', '\u001B'],
    ['line separator', '\u2028'],
    ['Hangul filler', '\u3164'],
    ['invisible tag letter', '\u{E0041}'],
  ])('shows: %s', (_name, character) => {
    expect(visible(`a${character}b`)).toBe(`a[U+${code(character)}]b`);
  });

  it('shows each one, not only the first', () => {
    expect(visible('\u202Egpj.\u202Cexe')).toBe('[U+202E]gpj.[U+202C]exe');
  });

  it.each([
    'Votre compte a été limité, ça presse',
    'une ligne\nune autre',
    'Attention\u00A0: 10\u202F000 francs\u00A0!',
    '\u{1F469}\u200D\u{1F4BB}',
    '\u{1F469}\u{1F3FD}\u200D\u{1F4BB}',
    '\u2764\uFE0F\u200D\u{1F525}',
  ])('leaves normal text alone: %j', (text) => {
    expect(visible(text)).toBe(text);
  });

  it('shows a joiner that joins no emoji', () => {
    expect(visible('pay\u200Dpal')).toBe('pay[U+200D]pal');
  });
});

describe('shortName', () => {
  it('keeps both ends of a long name', () => {
    expect(shortName('facture.eml')).toBe('facture.eml');
    const long = shortName(`relance-${'tres-'.repeat(40)}importante.pdf.eml`);
    expect(long).toBe('relance-tres-tres-tr\u2026ante.pdf.eml');
  });

  it('shows hidden characters, and never cuts an emoji', () => {
    expect(shortName('a\u202Elme.exe')).toBe('a[U+202E]lme.exe');
    expect(shortName('\u{1F600}'.repeat(50))).toBe(
      `${'\u{1F600}'.repeat(20)}\u2026${'\u{1F600}'.repeat(12)}`,
    );
  });
});
