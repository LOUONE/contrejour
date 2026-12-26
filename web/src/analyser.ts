import type {
  AnalyseRequest,
  Done,
  Failed,
  FailureReason,
  Ready,
  Refusal,
  WorkerResponse,
} from './worker/messages.ts';

export const TIMEOUT_MS = 5_000;
export const MAX_BYTES = 25 * 1024 * 1024;

/** The worker read the file and is ready for the next one. */
const REFUSALS: readonly FailureReason[] = ['not-an-email', 'outlook-format'] satisfies Refusal[];

const failed = (reason: FailureReason): Failed => ({ type: 'failed', reason });

/** Vite sees this exact form at build time and bundles the worker in its own file. */
export const createWorker = () =>
  new Worker(new URL('./worker/worker.ts', import.meta.url), { type: 'module' });

/**
 * The page's side of the worker. It never throws: a failure is a normal answer with a reason.
 *
 * An email is untrusted, so it may hang or crash the parser. The worker is then thrown away and
 * replaced, and the page keeps working.
 */
export class Analyser {
  /** Settles once, when the first worker is ready or has failed to start. */
  readonly started: Promise<Ready | Failed>;

  readonly #createWorker: () => Worker;
  #settleStarted: (result: Ready | Failed) => void = () => {};
  #worker: Worker | null = null;
  #ready = false;
  /** Gives its answer to the analysis in progress. Null when there is none. */
  #answer: ((result: Done | Failed) => void) | null = null;
  #lastAnalysis: Promise<unknown> = Promise.resolve();

  constructor(create: () => Worker = createWorker) {
    this.#createWorker = create;
    this.started = new Promise((resolve) => {
      this.#settleStarted = resolve;
    });
    this.#startWorker();
  }

  /** Reads and analyses an email. Calls wait for each other, so there is one answer to expect. */
  analyse(email: File): Promise<Done | Failed> {
    const result = this.#lastAnalysis.then(() => this.#analyseNow(email));
    this.#lastAnalysis = result;
    return result;
  }

  async #analyseNow(email: File): Promise<Done | Failed> {
    if (email.size > MAX_BYTES) return failed('too-large');

    let bytes: ArrayBuffer;
    try {
      bytes = await email.arrayBuffer();
    } catch {
      return failed('unreadable');
    }

    if (!this.#worker) this.#startWorker();
    const worker = this.#worker;
    if (!worker) return failed('wasm-unavailable');

    return new Promise((resolve) => {
      const timer = setTimeout(() => this.#fail('timeout'), TIMEOUT_MS);
      this.#answer = (result) => {
        clearTimeout(timer);
        this.#answer = null;
        resolve(result);
      };
      const request: AnalyseRequest = { type: 'analyse', bytes, name: email.name };
      worker.postMessage(request, [bytes]);
    });
  }

  #startWorker(): void {
    if (typeof WebAssembly === 'undefined') {
      this.#settleStarted(failed('wasm-unavailable'));
      return;
    }
    const worker = this.#createWorker();
    worker.onmessage = (event: MessageEvent<WorkerResponse>) => this.#receive(event.data);
    worker.onerror = () => this.#fail(this.#ready ? 'unreadable' : 'wasm-unavailable');
    this.#worker = worker;
    this.#ready = false;
  }

  #receive(response: WorkerResponse): void {
    switch (response.type) {
      case 'ready':
        this.#ready = true;
        this.#settleStarted(response);
        break;
      case 'done':
        this.#answer?.(response);
        break;
      case 'failed':
        if (REFUSALS.includes(response.reason)) this.#answer?.(response);
        else this.#fail(response.reason);
        break;
    }
  }

  /** A worker that failed is in an unknown state, so it is never used again. */
  #fail(reason: FailureReason): void {
    if (this.#worker) {
      this.#worker.onmessage = null;
      this.#worker.onerror = null;
      this.#worker.terminate();
      this.#worker = null;
    }
    // Has no effect if the worker had started: a promise only settles once.
    this.#settleStarted(failed(reason));

    // Without an analysis in progress the worker failed to start. Trying again at once could loop
    // for ever, so the next analysis does it.
    const answer = this.#answer;
    if (!answer) return;
    this.#startWorker();
    answer(failed(reason));
  }
}
