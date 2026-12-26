/** The main screen, and the two pages. They are views of one page, so nothing loads. */
export type View = 'main' | 'eml' | 'method';

/** Any hash without a page does the same. */
export const MAIN_HASH = '#email';

/** The view of an address. An unknown hash is the main screen. */
export function viewOf(hash: string): View {
  if (hash === '#eml') return 'eml';
  if (hash === '#method') return 'method';
  return 'main';
}
