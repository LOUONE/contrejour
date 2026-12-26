import type { ExampleName } from '../examples.ts';
import type { Language } from '../i18n.ts';

export type LampKind = 'torch' | 'room';
export type FontSet = 'press' | 'legible' | 'postal';

export type Options = {
  lang: Language;
  lamp: LampKind;
  fonts: FontSet;
  email: ExampleName;
  /** The whole sheet is lit, not only the round of the lamp. */
  allLit: boolean;
};

export const LAMPS: readonly LampKind[] = ['torch', 'room'];
export const FONT_SETS: readonly FontSet[] = ['press', 'legible', 'postal'];
export const EMAILS: readonly ExampleName[] = ['paypal', 'colleague', 'newsletter'];
export const LANGUAGES: readonly Language[] = ['fr', 'en'];

/** Returns the value if it is allowed. The query string can hold anything. */
function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.find((choice) => choice === value) ?? fallback;
}

/** Reads the first options from the address, for example `?lamp=torch&light=all`. */
export function readOptions(search: string, browserLanguage: string): Options {
  const query = new URLSearchParams(search);
  const spoken = browserLanguage.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  return {
    lang: pick(query.get('lang'), LANGUAGES, spoken),
    lamp: pick(query.get('lamp'), LAMPS, 'room'),
    fonts: pick(query.get('fonts'), FONT_SETS, 'press'),
    email: pick(query.get('email'), EMAILS, 'paypal'),
    allLit: query.get('light') === 'all',
  };
}
