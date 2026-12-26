/** Lowers the resolution of the world when the machine cannot follow. */

const SCALES = [1, 0.75, 0.5];
/** Under 42 frames per second. */
const TOO_SLOW_MS = 24;
const FRAMES = 10;
/** Without a graphics card a frame can take a second. Ten of them would be a long wait. */
const FAR_TOO_SLOW_MS = 100;
const FEWER_FRAMES = 3;
/** A phone that saves its battery allows 30 frames per second, whatever we draw. */
const CAPPED_MS = 36;

const median = (values: number[]) =>
  values.toSorted((a, b) => a - b)[Math.floor(values.length / 2)] ?? 0;

export class Quality {
  /** Pixels to draw for one pixel of the screen, on each side. */
  scale = 1;
  /** Even the smallest size is too slow: only draw the world when the sun stops. */
  onlyAtRest = false;

  #times: number[] = [];
  #firstMedian = 0;
  #settled = false;

  /** When the browser already knows that it has no graphics card, there is nothing to measure. */
  constructor(slow = false) {
    if (!slow) return;
    this.scale = SCALES.at(-1) ?? 1;
    this.onlyAtRest = true;
    this.#settled = true;
  }

  /** `elapsed` is the time between two frames that follow each other. */
  add(elapsed: number): void {
    if (this.#settled || elapsed <= 0) return;
    this.#times.push(elapsed);
    const time = median(this.#times);
    const enough = time > FAR_TOO_SLOW_MS ? FEWER_FRAMES : FRAMES;
    if (this.#times.length < enough) return;
    this.#times = [];
    if (time > TOO_SLOW_MS) this.#lower(time);
  }

  #lower(time: number): void {
    if (this.scale === 1) this.#firstMedian = time;
    const smaller = SCALES[SCALES.indexOf(this.scale) + 1];
    if (smaller) {
      this.scale = smaller;
      return;
    }
    this.#settled = true;
    // Four times fewer pixels changed nothing, so the pixels were not the problem.
    if (time < CAPPED_MS && time > this.#firstMedian * 0.9) this.scale = 1;
    else this.onlyAtRest = true;
  }
}
