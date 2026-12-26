import { type Engine, startEngine } from './engine.ts';
import type { AnalyseRequest, StartRequest, WorkerResponse } from './messages.ts';
import { refusal } from './refusal.ts';

declare const self: DedicatedWorkerGlobalScope;

function send(response: WorkerResponse): void {
  self.postMessage(response);
}

/** Everything that this worker has loaded, whatever the way. */
const countResources = () => performance.getEntriesByType('resource').length;

function analyse(engine: Engine, { bytes, name }: AnalyseRequest): WorkerResponse {
  const resources = countResources();
  try {
    const email = new Uint8Array(bytes);
    const reason = refusal(email, name);
    if (reason) return { type: 'failed', reason };
    const start = performance.now();
    const report = engine.readEmail(email);
    const ms = performance.now() - start;
    return { type: 'done', report, ms, requests: countResources() - resources };
  } catch {
    return { type: 'failed', reason: 'unreadable' };
  }
}

function start(request: StartRequest): void {
  try {
    const before = performance.now();
    const engine = startEngine(request);
    self.onmessage = (event: MessageEvent<AnalyseRequest>) => send(analyse(engine, event.data));
    send({ type: 'ready', initMs: performance.now() - before });
  } catch {
    send({ type: 'failed', reason: 'wasm-unavailable' });
  }
}

self.onmessage = (event: MessageEvent<StartRequest>) => start(event.data);
