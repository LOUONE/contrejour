import type { StartRequest } from './messages.ts';

/** Reads a block of data that the page carries, see build/page.ts. */
function readBlock(id: 'engine' | 'model' | 'vocabulary'): string {
  const block = document.getElementById(id);
  const text = block?.textContent ?? '';
  if (!block || text.length !== Number(block.dataset.length)) {
    throw new Error(`The page was cut before the end of its ${id}`);
  }
  return text;
}

/** Starts the engine from the page itself, without a request. Throws if the page is not whole. */
export function createWorker(): Worker {
  const code = readBlock('engine');
  const start: StartRequest = {
    type: 'start',
    model: readBlock('model'),
    vocabulary: readBlock('vocabulary'),
  };
  const url = URL.createObjectURL(new Blob([code], { type: 'text/javascript' }));
  const worker = new Worker(url);
  // The first answer proves that the browser has read the code.
  for (const event of ['message', 'error']) {
    worker.addEventListener(event, () => URL.revokeObjectURL(url), { once: true });
  }
  worker.postMessage(start);
  return worker;
}
