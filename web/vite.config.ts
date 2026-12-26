import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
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
