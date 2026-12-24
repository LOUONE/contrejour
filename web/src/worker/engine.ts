import { initSync, summarise } from '../generated/contrejour_wasm.js';
// The whole file as a data: URL string, placed in the worker bundle at build time.
import wasmDataUrl from '../generated/contrejour_wasm_bg.wasm?inline';
import type { Summary } from './messages.ts';

/** Never fetch, not even a data: URL: the CSP says connect-src 'none'. */
function decodeDataUrl(dataUrl: string): Uint8Array<ArrayBuffer> {
  const base64 = dataUrl.slice(dataUrl.indexOf(',') + 1);
  return Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));
}

/** Compiles the WebAssembly. Throws if the browser refuses. */
export function startEngine(): void {
  initSync({ module: decodeDataUrl(wasmDataUrl) });
}

export function readEmail(bytes: Uint8Array): Summary {
  return JSON.parse(summarise(bytes));
}
