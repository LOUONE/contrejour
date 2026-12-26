import { readFileSync } from 'node:fs';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

const modelFile = new URL('../artifact/model.json', import.meta.url);
const { thresholds } = JSON.parse(readFileSync(modelFile, 'utf8'));

export default defineConfig({
  // See src/thresholds.ts.
  define: { MODEL_THRESHOLDS: [thresholds['1pct'].value, thresholds['01pct'].value] },
  plugins: [react()],
  // Vite does not treat it as an asset by default, and ?inline needs one.
  assetsInclude: ['**/*.wasm'],
  test: { environment: 'node' },
});
