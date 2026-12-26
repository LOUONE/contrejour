import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const modelFile = new URL('../artifact/model.json', import.meta.url);
const { thresholds } = JSON.parse(readFileSync(modelFile, 'utf8'));

export default defineConfig({
  // See src/thresholds.ts.
  define: { MODEL_THRESHOLDS: [thresholds['1pct'].value, thresholds['01pct'].value] },
  plugins: [react()],
  // Vite does not treat these as assets by default, and ?inline needs one.
  assetsInclude: ['**/*.wasm', '**/*.bin'],
  // The model is in ../artifact.
  server: { fs: { allow: ['..'] } },
  build: {
    // The polyfill calls fetch, which the CSP blocks.
    modulePreload: { polyfill: false },
    // The CSP blocks data: fonts and styles. The WASM is inlined on purpose, with ?inline.
    assetsInlineLimit: 0,
    sourcemap: false,
  },
  worker: { format: 'es' },
  test: { environment: 'node' },
});
