import {
  clampToSheet,
  handleSide,
  type Point,
  type Side,
  shareOfWay,
  stepTowards,
  wholePixels,
} from './lamp-maths.ts';

export type LampParts = {
  /** The box that holds the two copies of the sheet. */
  sheet: HTMLElement;
  /** The round hole, and the lit copy seen through it. */
  hole: HTMLElement;
  paper: HTMLElement;
  halo: HTMLElement;
  handle: HTMLElement;
};

/** Time constants in milliseconds. A movement is 95 % done after three of them. */
const FOLLOW = 80;
const GLIDE = 100;
const BACK_HOME_AFTER = 600;

const KEY_STEP = 24;
const ARROWS: Record<string, Point> = {
  ArrowLeft: { x: -KEY_STEP, y: 0 },
  ArrowRight: { x: KEY_STEP, y: 0 },
  ArrowUp: { x: 0, y: -KEY_STEP },
  ArrowDown: { x: 0, y: KEY_STEP },
};

const HALF_HANDLE = 28;
/** From the centre of the light to the centre of the handle, on each axis. */
const REACH = 97;
/** The light button is fixed at the bottom of a phone. The handle stays above it. */
const BOTTOM_BUTTON = 76;

const moveTo = (element: HTMLElement, { x, y }: Point) => {
  element.style.transform = `translate3d(${x}px, ${y}px, 0)`;
};

/** Moves the light. It writes on the elements itself, so React does not render at every move. */
export class Lamp {
  readonly #parts: LampParts;
  readonly #listeners = new AbortController();
  readonly #resize: ResizeObserver;
  readonly #lessMotion = matchMedia('(prefers-reduced-motion: reduce)');

  /** The evidence the light rests on. */
  #home: string | null = null;
  #light: Point = { x: 0, y: 0 };
  #lightGoal: Point = this.#light;
  #handle: Point = this.#light;
  #handleGoal: Point = this.#light;
  #sides: { x: Side; y: Side } = { x: 1, y: 1 };
  /** During a drag: from the finger to the centre of the handle. */
  #grip: Point | null = null;

  #pace = 0;
  #frame = 0;
  #lastFrame = 0;
  #homeTimer = 0;

  constructor(parts: LampParts) {
    this.#parts = parts;
    this.#resize = new ResizeObserver(() => this.jumpHome());
    this.#resize.observe(parts.sheet);
    this.#listen();
  }

  destroy(): void {
    this.#listeners.abort();
    this.#resize.disconnect();
    clearTimeout(this.#homeTimer);
    cancelAnimationFrame(this.#frame);
  }

  /** Puts the light on this evidence at once, for example when the page has a new layout. */
  jumpHome(evidence = this.#home): void {
    this.#goHome(evidence, 0);
  }

  glideHome(evidence = this.#home): void {
    this.#goHome(evidence, GLIDE);
  }

  /** The passage of this evidence, or else the first line that only the light shows. */
  spot(evidence: string | null): Element | null {
    const { sheet } = this.#parts;
    const own = evidence && sheet.querySelector(`[data-spot="${CSS.escape(evidence)}"]`);
    return own || sheet.querySelector('.truth');
  }

  #goHome(evidence: string | null, pace: number): void {
    this.#home = evidence;
    const box = this.spot(evidence)?.getBoundingClientRect();
    if (!box) return;
    this.#sides = { x: 1, y: 1 };
    this.#aim(this.#onSheet(box.x + box.width / 2, box.y + box.height / 2), pace);
  }

  /** From the coordinates of the window to those of the sheet. */
  #onSheet(clientX: number, clientY: number): Point {
    const box = this.#parts.sheet.getBoundingClientRect();
    return { x: clientX - box.x, y: clientY - box.y };
  }

  #chooseSides(light: Point): void {
    const box = this.#parts.sheet.getBoundingClientRect();
    const top = Math.max(0, -box.y);
    const bottom = Math.min(box.height, innerHeight - box.y - BOTTOM_BUTTON);
    const { x, y } = this.#sides;
    this.#sides = {
      x: handleSide(x, light.x, REACH, HALF_HANDLE, 0, box.width),
      y: handleSide(y, light.y, REACH, HALF_HANDLE, top, bottom),
    };
  }

  #aim(point: Point, pace: number): void {
    clearTimeout(this.#homeTimer);
    this.#lightGoal = clampToSheet(point, this.#parts.sheet.getBoundingClientRect());
    this.#chooseSides(this.#lightGoal);
    this.#handleGoal = {
      x: this.#lightGoal.x + this.#sides.x * REACH,
      y: this.#lightGoal.y + this.#sides.y * REACH,
    };
    this.#start(pace);
  }

  /** The handle stays under the finger, and the light beside it. */
  #drag(finger: Point): void {
    const lightFor = () => ({
      x: finger.x - this.#sides.x * REACH,
      y: finger.y - this.#sides.y * REACH,
    });
    this.#chooseSides(lightFor());
    this.#lightGoal = clampToSheet(lightFor(), this.#parts.sheet.getBoundingClientRect());
    this.#handleGoal = finger;
    this.#start(FOLLOW);
  }

  #start(pace: number): void {
    this.#pace = this.#lessMotion.matches ? 0 : pace;
    if (this.#pace === 0) {
      cancelAnimationFrame(this.#frame);
      this.#frame = 0;
    }
    if (this.#frame) return;
    this.#lastFrame = performance.now();
    this.#frame = requestAnimationFrame(this.#tick);
  }

  #tick = (now: number): void => {
    const share = shareOfWay(Math.max(now - this.#lastFrame, 0), this.#pace);
    this.#lastFrame = now;
    this.#light = stepTowards(this.#light, this.#lightGoal, share);
    this.#handle = stepTowards(this.#handle, this.#handleGoal, share);

    const { hole, paper, halo, handle } = this.#parts;
    const light = wholePixels(this.#light);
    moveTo(hole, light);
    // The opposite movement keeps the lit copy exactly over the front one.
    moveTo(paper, { x: -light.x, y: -light.y });
    moveTo(halo, light);
    moveTo(handle, wholePixels(this.#handle));

    const arrived = this.#light === this.#lightGoal && this.#handle === this.#handleGoal;
    this.#frame = arrived ? 0 : requestAnimationFrame(this.#tick);
  };

  #listen(): void {
    const { sheet, handle } = this.#parts;
    const { signal } = this.#listeners;

    // A mouse or a pen: the light follows, then goes back. A finger must be free to scroll.
    sheet.addEventListener(
      'pointermove',
      (event) => {
        if (event.pointerType === 'touch' || this.#grip) return;
        // The page scrolled under a mouse that did not move.
        if (event.movementX === 0 && event.movementY === 0) return;
        this.#aim(this.#onSheet(event.clientX, event.clientY), FOLLOW);
      },
      { signal },
    );
    sheet.addEventListener(
      'pointerleave',
      (event) => {
        if (event.pointerType === 'touch') return;
        clearTimeout(this.#homeTimer);
        this.#homeTimer = window.setTimeout(() => this.glideHome(), BACK_HOME_AFTER);
      },
      { signal },
    );
    // When a finger scrolls, the browser sends pointercancel. So this is a tap.
    sheet.addEventListener(
      'pointerup',
      (event) => {
        if (event.pointerType !== 'touch' || this.#grip) return;
        this.#aim(this.#onSheet(event.clientX, event.clientY), GLIDE);
      },
      { signal },
    );

    handle.addEventListener(
      'pointerdown',
      (event) => {
        clearTimeout(this.#homeTimer);
        handle.setPointerCapture(event.pointerId);
        const finger = this.#onSheet(event.clientX, event.clientY);
        this.#grip = { x: this.#handle.x - finger.x, y: this.#handle.y - finger.y };
      },
      { signal },
    );
    handle.addEventListener(
      'pointermove',
      (event) => {
        if (!this.#grip) return;
        const finger = this.#onSheet(event.clientX, event.clientY);
        this.#drag({ x: finger.x + this.#grip.x, y: finger.y + this.#grip.y });
      },
      { signal },
    );
    // Sent after pointerup and after pointercancel.
    handle.addEventListener(
      'lostpointercapture',
      () => {
        this.#grip = null;
        this.#aim(this.#lightGoal, GLIDE);
      },
      { signal },
    );
    handle.addEventListener(
      'keydown',
      (event) => {
        const step = ARROWS[event.key];
        if (!step) return;
        event.preventDefault(); // The arrows also scroll the page.
        this.#aim({ x: this.#lightGoal.x + step.x, y: this.#lightGoal.y + step.y }, GLIDE);
      },
      { signal },
    );
  }
}
