/**
 * Something to do in each frame. `elapsed` is the time since the last frame in milliseconds, and 0 for
 * the first one after a rest. Returns true when it needs another frame.
 */
export type Step = (now: number, elapsed: number) => boolean;

/** The only animation loop of the page. It stops when nothing moves, and when the page is hidden. */
export class Frames {
  readonly #step: Step;
  readonly #listeners = new AbortController();
  #frame = 0;
  #last: number | null = null;

  constructor(step: Step) {
    this.#step = step;
    const onVisibility = () => {
      if (document.hidden) this.#stop();
      else this.request();
    };
    document.addEventListener('visibilitychange', onVisibility, {
      signal: this.#listeners.signal,
    });
  }

  destroy(): void {
    this.#listeners.abort();
    this.#stop();
  }

  request(): void {
    if (this.#frame || document.hidden || this.#listeners.signal.aborted) return;
    this.#frame = requestAnimationFrame(this.#tick);
  }

  #stop(): void {
    cancelAnimationFrame(this.#frame);
    this.#frame = 0;
    this.#last = null;
  }

  #tick = (now: number): void => {
    this.#frame = 0;
    const elapsed = this.#last === null ? 0 : now - this.#last;
    const more = this.#step(now, elapsed);
    this.#last = more ? now : null;
    if (more) this.request();
  };
}
