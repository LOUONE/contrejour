import { Core, initSync } from '../generated/contrejour_wasm.js';
// The whole file as a data: URL string, placed in the worker bundle at build time.
import wasmDataUrl from '../generated/contrejour_wasm_bg.wasm?inline';
import type { Report } from '../report.ts';
import type { StartRequest } from './messages.ts';

/** Never fetch, not even a data: URL: the CSP says connect-src 'none'. */
const decode = (base64: string): Uint8Array<ArrayBuffer> =>
  Uint8Array.from(atob(base64), (char) => char.charCodeAt(0));

export type Engine = { readEmail: (bytes: Uint8Array) => Report };

/** Compiles the WebAssembly and loads the model, once. Throws if the browser refuses. */
export function startEngine({ model, vocabulary }: Omit<StartRequest, 'type'>): Engine {
  initSync({ module: decode(wasmDataUrl.slice(wasmDataUrl.indexOf(',') + 1)) });
  const core = new Core(new TextEncoder().encode(model), decode(vocabulary));
  return { readEmail: (bytes) => JSON.parse(core.analyse(bytes)) };
}
