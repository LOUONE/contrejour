import model from '../../../artifact/model.json?raw';
import vocabDataUrl from '../../../artifact/vocab.bin?inline';
import { Core, initSync } from '../generated/contrejour_wasm.js';
// The whole file as a data: URL string, placed in the worker bundle at build time.
import wasmDataUrl from '../generated/contrejour_wasm_bg.wasm?inline';
import type { Report } from '../report.ts';

/** Never fetch, not even a data: URL: the CSP says connect-src 'none'. */
function decodeDataUrl(dataUrl: string): Uint8Array<ArrayBuffer> {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

export type Engine = { readEmail: (bytes: Uint8Array) => Report };

/** Compiles the WebAssembly and loads the model, once. Throws if the browser refuses. */
export function startEngine(): Engine {
  initSync({ module: decodeDataUrl(wasmDataUrl) });
  const core = new Core(new TextEncoder().encode(model), decodeDataUrl(vocabDataUrl));
  return { readEmail: (bytes) => JSON.parse(core.analyse(bytes)) };
}
