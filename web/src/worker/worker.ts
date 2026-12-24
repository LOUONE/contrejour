import { readEmail, startEngine } from './engine.ts';
import type { AnalyseRequest, WorkerResponse } from './messages.ts';

declare const self: DedicatedWorkerGlobalScope;

function send(response: WorkerResponse): void {
  self.postMessage(response);
}

function analyse({ bytes, repeat }: AnalyseRequest): WorkerResponse {
  try {
    const email = new Uint8Array(bytes);
    const start = performance.now();
    let summary = readEmail(email);
    for (let run = 1; run < repeat; run++) summary = readEmail(email);
    return { type: 'done', summary, parseMs: (performance.now() - start) / repeat };
  } catch {
    return { type: 'failed', reason: 'unreadable' };
  }
}

try {
  const start = performance.now();
  startEngine();
  self.onmessage = (event: MessageEvent<AnalyseRequest>) => send(analyse(event.data));
  send({ type: 'ready', initMs: performance.now() - start });
} catch {
  send({ type: 'failed', reason: 'wasm-unavailable' });
}
