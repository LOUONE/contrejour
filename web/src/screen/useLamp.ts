import { useEffect, useRef } from 'react';
import { Frames } from '../scene/frames.ts';
import { Scene } from '../scene/scene.ts';
import { Lamp } from './lamp.ts';

const NARROW = '(width < 900px)';

/** Brings an element into view, unless all of it already is. */
export function scrollIfHidden(element: Element, block: ScrollLogicalPosition): void {
  const { top, bottom } = element.getBoundingClientRect();
  if (top >= 0 && bottom <= innerHeight) return;
  const lessMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
  element.scrollIntoView({ block, behavior: lessMotion ? 'auto' : 'smooth' });
}

type LampState = {
  /** The evidence the light rests on. */
  home: string | null;
  allLit: boolean;
  /** The domain the email really comes from, for the watermark. */
  host: string;
  /** A text that changes when the page has a new layout, so that the lamp finds its passage again. */
  layout: string;
};

/** Gives their elements to the lamp and to the scene, and runs both in the same animation loop. */
export function useLamp({ home, allLit, host, layout }: LampState) {
  const world = useRef<HTMLCanvasElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const paper = useRef<HTMLCanvasElement>(null);
  const hole = useRef<HTMLDivElement>(null);
  const lit = useRef<HTMLDivElement>(null);
  const handle = useRef<HTMLButtonElement>(null);
  const lamp = useRef<Lamp>(null);
  const scene = useRef<Scene>(null);

  useEffect(() => {
    if (!world.current || !sheet.current || !paper.current) return;
    if (!hole.current || !lit.current || !handle.current) return;

    const frames = new Frames((now, elapsed) => {
      const moving = newLamp.step(now, elapsed);
      const { light, rise } = newLamp;
      const settling = newScene.step(now, elapsed, { light, rise, moving });
      return moving || settling;
    });
    const requestFrame = () => frames.request();
    const newScene = new Scene(
      { world: world.current, paper: paper.current, sheet: sheet.current },
      requestFrame,
    );
    const newLamp = new Lamp(
      { sheet: sheet.current, hole: hole.current, lit: lit.current, handle: handle.current },
      requestFrame,
    );
    newScene.ready.then(() => newLamp.startSunrise());
    scene.current = newScene;
    lamp.current = newLamp;
    return () => {
      frames.destroy();
      newLamp.destroy();
      newScene.destroy();
    };
  }, []);

  // biome-ignore lint/correctness/useExhaustiveDependencies: only a new layout moves it at once. A new home glides, see show().
  useEffect(() => {
    const placeAgain = (evidence?: string | null) => {
      lamp.current?.jumpHome(evidence);
      scene.current?.refresh();
    };
    placeAgain(home);
    // The text moves again when a new font arrives.
    document.fonts.ready.then(() => placeAgain());
  }, [layout]);

  useEffect(() => scene.current?.setHost(host), [host]);

  const firstLight = useRef(true);
  useEffect(() => {
    scene.current?.setAllLit(allLit, firstLight.current);
    firstLight.current = false;
  }, [allLit]);

  return {
    world,
    parts: { sheet, paper, hole, lit, handle },
    /** Takes the light to a passage. */
    show(evidence: string) {
      lamp.current?.glideHome(evidence);
    },
    /** On a narrow screen the list is below the sheet, so the passage can be out of view. */
    scrollTo(evidence: string) {
      const spot = lamp.current?.spot(evidence);
      if (spot && matchMedia(NARROW).matches) scrollIfHidden(spot, 'center');
    },
  };
}

export type LampControls = ReturnType<typeof useLamp>;
