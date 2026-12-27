import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { MAIN_HASH, type View, viewOf } from './view.ts';

/** Where the reader was on the main screen. */
type Place = { scroll: number; focused: Element | null };

/**
 * The view follows the hash of the address, so the Back button of the browser works. The main screen
 * is hidden meanwhile, not removed: it keeps its email, its list and its light.
 */
export function useView() {
  const [view, setView] = useState<View>(() => viewOf(location.hash));
  /** The view on the screen, for the listener. */
  const current = useRef(view);
  const place = useRef<Place>({ scroll: 0, focused: null });
  const title = useRef<HTMLHeadingElement>(null);

  useEffect(() => {
    // The browser would scroll before the view has changed.
    history.scrollRestoration = 'manual';
    const onHashChange = () => {
      history.scrollRestoration = 'manual';
      const next = viewOf(location.hash);
      if (current.current === 'main' && next !== 'main') {
        place.current = { scroll: scrollY, focused: document.activeElement };
      }
      current.current = next;
      setView(next);
    };
    window.addEventListener('hashchange', onHashChange);
    // It can change between the first drawing and this effect.
    onHashChange();
    return () => window.removeEventListener('hashchange', onHashChange);
  }, []);

  const isFirst = useRef(true);
  useLayoutEffect(() => {
    const opensOnMain = isFirst.current && view === 'main';
    isFirst.current = false;
    if (opensOnMain) return;
    if (view === 'main') {
      const { scroll, focused } = place.current;
      if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
      scrollTo({ top: scroll, behavior: 'instant' });
    } else {
      title.current?.focus({ preventScroll: true });
      scrollTo({ top: 0, behavior: 'instant' });
    }
  }, [view]);

  /** For a file that is dropped on one of the pages. */
  const showMain = useCallback(() => {
    if (current.current === 'main') return;
    current.current = 'main';
    setView('main');
    location.hash = MAIN_HASH;
  }, []);

  return { view, showMain, title };
}
