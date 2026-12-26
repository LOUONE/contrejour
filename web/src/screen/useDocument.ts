import { useLayoutEffect } from 'react';
import type { Options } from './options.ts';

/** Writes on <html> what the browser and the CSS files read there: the language and the light. And the title. */
export function useDocument({ lang, allLit }: Options, title: string): void {
  // A layout effect runs before the browser draws, and before the lamp measures the sheet.
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dataset.light = allLit ? 'all' : 'lamp';
    document.title = `Contrejour | ${title}`;
  }, [lang, allLit, title]);
}
