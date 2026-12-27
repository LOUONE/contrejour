import { afterEach, beforeEach, expect, test, vi } from 'vitest';
import { Analyser, MAX_BYTES, TIMEOUT_MS } from './analyser.ts';
import { examples } from './examples.ts';
import type { Done, WorkerResponse } from './worker/messages.ts';

/** Stands in for a real Worker. The test decides what it answers, and when. */
class FakeWorker {
  onmessage: ((event: MessageEvent<WorkerResponse>) => void) | null = null;
  onerror: (() => void) | null = null;
  postMessage = vi.fn();
  terminate = vi.fn();

  answer(response: WorkerResponse): void {
    this.onmessage?.({ data: response } as MessageEvent<WorkerResponse>);
  }
}

const done: Done = { type: 'done', report: examples.fr.colleague, ms: 1, requests: 0 };

let workers: FakeWorker[];
const latest = () => workers.at(-1) as FakeWorker;
const email = () => new File(['abc'], 'a.eml');

function newAnalyser(): Analyser {
  return new Analyser(() => {
    workers.push(new FakeWorker());
    return latest() as unknown as Worker;
  });
}

/**
 * Reading the blob is asynchronous, so the request leaves a little after the call.
 * Not vi.waitFor: it moves the fake clock forward, and we count milliseconds.
 */
async function requestSent(worker: FakeWorker, times = 1): Promise<void> {
  while (worker.postMessage.mock.calls.length < times) {
    await new Promise((resolve) => setImmediate(resolve));
  }
}

beforeEach(() => {
  workers = [];
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

test('announces that the worker is ready', async () => {
  const analyser = newAnalyser();
  latest().answer({ type: 'ready', initMs: 12 });
  expect(await analyser.started).toEqual({ type: 'ready', initMs: 12 });
});

test('sends the bytes as a transfer and returns the answer', async () => {
  const result = newAnalyser().analyse(email());
  await requestSent(latest());

  const [request, transferred] = latest().postMessage.mock.calls[0] ?? [];
  expect(request).toMatchObject({ type: 'analyse', name: 'a.eml' });
  expect(request.bytes.byteLength).toBe(3);
  expect(transferred).toEqual([request.bytes]);

  latest().answer(done);
  expect(await result).toEqual(done);
  expect(latest().terminate).not.toHaveBeenCalled();
});

test('runs one analysis at a time, in order', async () => {
  const analyser = newAnalyser();
  const first = analyser.analyse(email());
  const second = analyser.analyse(email());
  await requestSent(latest(), 1);
  latest().answer(done);
  await first;
  await requestSent(latest(), 2);
  latest().answer({ ...done, ms: 2 });
  expect(await second).toMatchObject({ ms: 2 });
});

test('kills a silent worker after the timeout, then works again with a new one', async () => {
  const analyser = newAnalyser();
  const silent = latest();
  const stuck = analyser.analyse(email());
  await requestSent(silent);

  await vi.advanceTimersByTimeAsync(TIMEOUT_MS - 1);
  expect(silent.terminate).not.toHaveBeenCalled();
  await vi.advanceTimersByTimeAsync(1);
  expect(await stuck).toEqual({ type: 'failed', reason: 'timeout' });
  expect(silent.terminate).toHaveBeenCalledOnce();
  expect(workers).toHaveLength(2);

  const next = analyser.analyse(email());
  await requestSent(latest());
  silent.answer({ type: 'failed', reason: 'unreadable' }); // Too late: nobody listens any more.
  latest().answer(done);
  expect(await next).toEqual(done);
});

test('refuses a file that is too large without reading it', async () => {
  const large = { size: MAX_BYTES + 1, arrayBuffer: vi.fn() } as unknown as File;
  expect(await newAnalyser().analyse(large)).toEqual({ type: 'failed', reason: 'too-large' });
  expect(large.arrayBuffer).not.toHaveBeenCalled();
  expect(latest().postMessage).not.toHaveBeenCalled();
});

test('reports a file that the browser cannot read', async () => {
  const broken = { size: 1, arrayBuffer: () => Promise.reject(new Error('gone')) };
  const result = await newAnalyser().analyse(broken as unknown as File);
  expect(result).toEqual({ type: 'failed', reason: 'unreadable' });
});

test('keeps the worker after a file that is not an email', async () => {
  const analyser = newAnalyser();
  const result = analyser.analyse(email());
  await requestSent(latest());
  latest().answer({ type: 'failed', reason: 'not-an-email' });
  expect(await result).toEqual({ type: 'failed', reason: 'not-an-email' });
  expect(latest().terminate).not.toHaveBeenCalled();
  expect(workers).toHaveLength(1);
});

test('replaces the worker when it crashes during an analysis', async () => {
  const analyser = newAnalyser();
  latest().answer({ type: 'ready', initMs: 1 });
  const result = analyser.analyse(email());
  await requestSent(latest());
  latest().onerror?.();
  expect(await result).toEqual({ type: 'failed', reason: 'unreadable' });
  expect(workers).toHaveLength(2);
});

test('does not loop when the worker cannot start', async () => {
  const analyser = newAnalyser();
  latest().onerror?.();
  expect(await analyser.started).toEqual({ type: 'failed', reason: 'wasm-unavailable' });
  expect(workers).toHaveLength(1);
});

test('says so when the page has no engine to start', async () => {
  const analyser = new Analyser(() => {
    throw new Error('cut');
  });
  const failed = { type: 'failed', reason: 'wasm-unavailable' };
  expect(await analyser.started).toEqual(failed);
  expect(await analyser.analyse(email())).toEqual(failed);
});

test('creates no worker when the browser has no WebAssembly', async () => {
  vi.stubGlobal('WebAssembly', undefined);
  const analyser = newAnalyser();
  const failed = { type: 'failed', reason: 'wasm-unavailable' };
  expect(await analyser.started).toEqual(failed);
  expect(await analyser.analyse(email())).toEqual(failed);
  expect(workers).toHaveLength(0);
});
