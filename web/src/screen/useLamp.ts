import { useEffect, useRef } from 'react';
import { Lamp } from './lamp.ts';

const NARROW = '(width < 900px)';

/**
 * Gives the lamp its elements. `layout` is a text that changes when the page has a new layout, so
 * that the lamp finds its passage again.
 */
export function useLamp(home: string | null, layout: string) {
  const sheet = useRef<HTMLDivElement>(null);
  const hole = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLDivElement>(null);
  const halo = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const lamp = useRef<Lamp>(null);

  useEffect(() => {
    if (!sheet.current || !hole.current || !paper.current || !halo.current || !handle.current) {
      return;
    }
    lamp.current = new Lamp({
      sheet: sheet.current,
      hole: hole.current,
      paper: paper.current,
      halo: halo.current,
      handle: handle.current,
    });
    return () => lamp.current?.destroy();
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new layout moves it at once. A new home glides, see show().
  useEffect(() => {
    lamp.current?.jumpHome(home);
    // The text moves again when a new font arrives.
    document.fonts.ready.then(() => lamp.current?.jumpHome());
  }, [layout]);

  return {
    parts: { sheet, hole, paper, halo, handle },
    /** Takes the light to a passage. */
    show(evidence: string) {
      lamp.current?.glideHome(evidence);
    },
    /** On a narrow screen the list is below the sheet, so the passage can be out of view. */
    scrollTo(evidence: string) {
      if (!matchMedia(NARROW).matches) return;
      const spot = lamp.current?.spot(evidence);
      const box = spot?.getBoundingClientRect();
      if (!box || (box.top >= 0 && box.bottom <= innerHeight)) return;
      const lessMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
      spot?.scrollIntoView({ block: 'center', behavior: lessMotion ? 'auto' : 'smooth' });
    },
  };
}

export type LampControls = ReturnType<typeof useLamp>;
