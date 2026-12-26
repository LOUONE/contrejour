import type { Point } from '../screen/lamp-maths.ts';
import { Painter } from './painter.ts';
import { Quality } from './quality.ts';
import './scene.css';
import {
  easeOut,
  feather,
  HORIZON,
  onlyHeader,
  type TextBoxes,
  textBands,
  WATER_SETTLES,
  waterSpeed,
  worldSun,
} from './scene-maths.ts';
import { PAPER, WORLD } from './shaders.ts';
import { drawWatermark, watermarkText } from './watermark.ts';

export type SceneParts = {
  /** The canvas behind the page, and the one inside the sheet. */
  world: HTMLCanvasElement;
  paper: HTMLCanvasElement;
  sheet: HTMLElement;
};

/** What the lamp knows about the sun. */
export type Sun = {
  /** Its place on the sheet. */
  light: Point;
  /** 0 in the night, 1 once it is up. */
  rise: number;
  moving: boolean;
};

const ALL_LIT_MS = 700;
/** After this, the page opens with the CSS version. The drawn one comes when it can. */
const LONGEST_WAIT_MS = 1500;
/** Above two pixels per CSS pixel, a phone works more and the eye sees no difference. */
const MAX_PIXEL_RATIO = 2;
/** Behind one of the two pages, the sun does not move. Shares of the page, then of the window. */
const PAGE_SUN = { x: 0.22, y: 0.45 };
/** The boat sails in the margin beside the sheet, when there is one. */
const ROOM_FOR_BOAT = 90;
/** The page counts as scrolling for this long after each scroll event. */
const SCROLL_ENDS_MS = 150;

const wideScreen = matchMedia('(width >= 900px)');
const lessMotion = matchMedia('(prefers-reduced-motion: reduce)');

const boxOf = (selector: string) =>
  document.querySelector(selector)?.getBoundingClientRect() ?? new DOMRect();

/** Where things are in the window, measured on the page. */
type Layout = {
  width: number;
  height: number;
  sheet: DOMRect;
  bands: number[];
  feather: number[];
  wide: boolean;
  /** The sheet is hidden, because one of the two pages is open. */
  isPage: boolean;
  /** The blank margin at the bottom of the sheet, which holds the watermark. */
  markHeight: number;
};

/**
 * The landscape and the paper. Without WebGL or without a graphics card, <html data-scene="css"> tells the CSS files to paint a
 * quiet version instead. This class never starts a frame by itself: it asks for one.
 */
export class Scene {
  readonly #parts: SceneParts;
  readonly #requestFrame: () => void;
  readonly #world: Painter;
  readonly #paper: Painter;
  readonly #quality = new Quality();
  readonly #listeners = new AbortController();
  readonly #resize: ResizeObserver;

  /** Null when the page has moved since it was measured. */
  #layout: Layout | null = null;
  #lastScroll = Number.NEGATIVE_INFINITY;

  /** False until the world is on its canvas: an empty one would be black. */
  #worldDrawn = false;

  #waterTime = 0;
  #sinceSunStopped = Number.POSITIVE_INFINITY;

  #allLit = 0;
  #allLitGoal = { from: 0, to: 0, start: 0 };

  #host = '';
  /** The host, the size and the font of the watermark in the texture. */
  #drawnMark = '';
  #fontLoaded = false;

  /** Resolves when the scene can be drawn, or when there is no point in waiting for it. */
  readonly ready: Promise<void>;

  constructor(parts: SceneParts, requestFrame: () => void) {
    this.#parts = parts;
    this.#requestFrame = requestFrame;
    const onChange = () => this.#onPainterChange();
    this.#world = new Painter(parts.world, WORLD, onChange);
    this.#paper = new Painter(parts.paper, PAPER, onChange);
    const longEnough = new Promise((done) => setTimeout(done, LONGEST_WAIT_MS));
    const bothTried = Promise.all([this.#world.tried, this.#paper.tried]);
    this.ready = Promise.race([bothTried, longEnough]).then(() => {
      this.#showState();
      this.#requestFrame();
    });

    const { signal } = this.#listeners;
    const onScroll = () => {
      this.#lastScroll = performance.now();
      this.refresh();
    };
    window.addEventListener('scroll', onScroll, { signal, passive: true });
    window.addEventListener('resize', () => this.refresh(), { signal });
    this.#resize = new ResizeObserver(() => this.refresh());
    for (const element of [parts.world, parts.sheet, document.body]) this.#resize.observe(element);
  }

  destroy(): void {
    this.#listeners.abort();
    this.#resize.disconnect();
    this.#world.destroy();
    this.#paper.destroy();
  }

  /** To call when something on the page may have moved. */
  refresh(): void {
    this.#layout = null;
    this.#requestFrame();
  }

  setHost(host: string): void {
    this.#host = host;
    this.#requestFrame();
    // A font only loads when a text needs it, and a canvas does not count as one.
    document.fonts.load(`700 40px ${this.#fontFamily()}`, watermarkText(host)).then(() => {
      this.#fontLoaded = true;
      this.#requestFrame();
    });
  }

  /** The light fills the whole sheet, or comes back to the lamp. */
  setAllLit(allLit: boolean, atOnce: boolean): void {
    const to = allLit ? 1 : 0;
    if (atOnce || lessMotion.matches) this.#allLit = to;
    this.#allLitGoal = { from: this.#allLit, to, start: performance.now() };
    this.#requestFrame();
  }

  /** Draws one frame. Returns true when something still moves. */
  step(now: number, elapsed: number, sun: Sun): boolean {
    this.#moveWater(elapsed, sun.moving);
    this.#moveAllLit(now);
    const waterMoves = this.#sinceSunStopped < WATER_SETTLES;
    const lightMoves = sun.moving || this.#allLit !== this.#allLitGoal.to;
    const scrolls = now - this.#lastScroll < SCROLL_ENDS_MS;

    if (document.documentElement.dataset.scene !== 'webgl') return lightMoves;
    this.#quality.add(elapsed);
    const { onlyAtRest } = this.#quality;
    const moves = lightMoves || (onlyAtRest ? scrolls : waterMoves);
    this.#draw(sun, !(onlyAtRest && moves && this.#worldDrawn));
    return moves;
  }

  /** The lake moves with the sun, and settles after it. */
  #moveWater(elapsed: number, sunMoves: boolean): void {
    if (lessMotion.matches) return;
    this.#sinceSunStopped = sunMoves ? 0 : this.#sinceSunStopped + elapsed;
    this.#waterTime += (elapsed / 1000) * waterSpeed(this.#sinceSunStopped);
  }

  #moveAllLit(now: number): void {
    const { from, to, start } = this.#allLitGoal;
    if (this.#allLit === to) return;
    const progress = (now - start) / ALL_LIT_MS;
    this.#allLit = progress >= 1 ? to : from + (to - from) * easeOut(progress);
  }

  #draw(sun: Sun, drawWorld: boolean): void {
    this.#layout ??= this.#measure();
    const { width, height, sheet, bands, feather, wide, isPage, markHeight } = this.#layout;
    if (!width || !height || !sheet.width || !sheet.height) return;
    const ratio = Math.min(devicePixelRatio, MAX_PIXEL_RATIO);
    const light = isPage
      ? { x: sheet.x + sheet.width * PAGE_SUN.x, y: height * PAGE_SUN.y }
      : { x: sheet.x + sun.light.x, y: sheet.y + sun.light.y };
    const shared = {
      uWindow: [width, height],
      uHorizon: height * HORIZON,
      uRise: sun.rise,
      uAll: this.#allLit,
      // On a phone, the high peaks come into view.
      uAnchor: wide ? 0.8 : 1.22,
    };

    if (drawWorld) {
      const { x, y } = worldSun(light, sheet.x + sheet.width / 2, height * HORIZON);
      const worldRatio = ratio * this.#quality.scale;
      this.#world.draw(width, height, worldRatio, {
        ...shared,
        uPixelRatio: worldRatio,
        uSun: [x, y],
        uTime: this.#waterTime,
        uText: bands,
        uFeather: feather,
        uFold: wide ? 0 : innerHeight,
        uBoat: wide && sheet.x > ROOM_FOR_BOAT ? sheet.x * 0.5 : -1,
      });
      this.#worldDrawn = true;
    }

    if (isPage || sheet.bottom < 0 || sheet.top > height) return;
    this.#updateMark(sheet.width, markHeight);
    this.#paper.draw(sheet.width, sheet.height, ratio, {
      ...shared,
      uPixelRatio: ratio,
      uSun: [light.x, light.y],
      uSheet: [sheet.width, sheet.height],
      uOrigin: [sheet.x, sheet.y],
      uMarkHeight: markHeight,
    });
  }

  #measure(): Layout {
    const { world, sheet } = this.#parts;
    const page = document.querySelector('.leaf');
    const wide = wideScreen.matches;
    const print = sheet.querySelector('.print');
    const boxes: TextBoxes = {
      header: boxOf('.header'),
      title: boxOf('.verdict h2'),
      advice: boxOf('.act'),
      examples: boxOf('.examples'),
      findings: boxOf('.findings'),
    };
    const texts = page ? onlyHeader(boxes) : boxes;
    return {
      width: world.clientWidth,
      height: world.clientHeight,
      sheet: (page ?? sheet).getBoundingClientRect(),
      bands: textBands(texts, wide),
      feather: feather(texts, wide),
      wide,
      isPage: page !== null,
      markHeight: print ? Number.parseFloat(getComputedStyle(print).paddingBottom) : 1,
    };
  }

  #fontFamily(): string {
    return getComputedStyle(this.#parts.sheet).getPropertyValue('--font-address');
  }

  /** Draws the watermark again if it changed. */
  #updateMark(width: number, height: number): void {
    const mark = [this.#host, width, height, this.#fontLoaded].join();
    if (mark === this.#drawnMark) return;
    this.#paper.setTexture(drawWatermark(this.#host, width, height, this.#fontFamily()));
    this.#drawnMark = mark;
  }

  #onPainterChange(): void {
    // The page still waits for the first try: neither version is right yet.
    if (!document.documentElement.dataset.scene) return;
    this.#showState();
    this.#requestFrame();
  }

  #showState(): void {
    if (this.#listeners.signal.aborted) return;
    // Both were lost with the context.
    this.#drawnMark = '';
    this.#worldDrawn = false;
    const drawn = this.#world.ready && this.#paper.ready;
    document.documentElement.dataset.scene = drawn ? 'webgl' : 'css';
  }
}
