import react from '@vitejs/plugin-react';
import { defineConfig } from 'vitest/config';

export default defineConfig({
  plugins: [react()],
  // Vite does not treat it as an asset by default, and ?inline needs one.
  assetsInclude: ['**/*.wasm'],
  test: { environment: 'node' },
});
