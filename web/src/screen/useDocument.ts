import { useLayoutEffect } from 'react';
import type { Strings } from '../i18n.ts';
import type { Options } from './options.ts';

/** Writes on <html> what the browser and the CSS files read there: the language and the light. */
export function useDocument({ lang, allLit }: Options, strings: Strings): void {
  // A layout effect runs before the browser draws, and before the lamp measures the sheet.
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dataset.light = allLit ? 'all' : 'lamp';
    document.title = `Contrejour | ${strings.lead}`;
  }, [lang, allLit, strings]);
}
