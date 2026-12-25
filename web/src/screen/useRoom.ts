import { useEffect, useLayoutEffect, useState } from 'react';
import type { Strings } from '../i18n.ts';
import type { Options } from './options.ts';

/** The page opens by day, so that you see the room go dark. */
const DARK_AFTER = 500;

/** Writes the state of the room on <html>, where all the CSS files read it. */
export function useRoom({ lang, lamp, fonts, allLit }: Options, strings: Strings): void {
  const [opened, setOpened] = useState(
    () => matchMedia('(prefers-reduced-motion: reduce)').matches,
  );
  useEffect(() => {
    const timer = setTimeout(() => setOpened(true), DARK_AFTER);
    return () => clearTimeout(timer);
  }, []);

  const night = allLit || (lamp === 'room' && opened);

  // A layout effect runs before the browser draws, and before the lamp measures the sheet.
  useLayoutEffect(() => {
    const html = document.documentElement;
    html.lang = lang;
    html.dataset.fonts = fonts;
    html.dataset.lamp = lamp;
    html.dataset.light = allLit ? 'all' : 'lamp';
    html.dataset.room = night ? 'night' : 'day';
    document.title = `Contrejour | ${strings.lead}`;
  }, [lang, fonts, lamp, allLit, night, strings]);
}
