import type { ExampleName } from '../examples.ts';
import type { Language } from '../i18n.ts';

export type Options = {
  lang: Language;
  /** The first email on the sheet. */
  email: ExampleName;
  /** The whole sheet is lit, not only the round of the sun. */
  allLit: boolean;
};

export const EMAILS: readonly ExampleName[] = ['paypal', 'colleague', 'newsletter'];
export const LANGUAGES: readonly Language[] = ['fr', 'en'];

/** Returns the value if it is allowed. The query string can hold anything. */
function pick<T extends string>(value: string | null, allowed: readonly T[], fallback: T): T {
  return allowed.find((choice) => choice === value) ?? fallback;
}

/** Reads the first options from the address, for example `?email=newsletter&light=all`. */
export function readOptions(search: string, browserLanguage: string): Options {
  const query = new URLSearchParams(search);
  const spoken = browserLanguage.toLowerCase().startsWith('fr') ? 'fr' : 'en';
  return {
    lang: pick(query.get('lang'), LANGUAGES, spoken),
    email: pick(query.get('email'), EMAILS, 'paypal'),
    allLit: query.get('light') === 'all',
  };
}
