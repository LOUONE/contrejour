import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: '.',
  // Not *.spec.ts: Vitest would try to run them.
  testMatch: '*.e2e.ts',
  outputDir: '../node_modules/.cache/playwright',
  timeout: 300_000,
  // A browser that has just started can be slow to draw, see ARRIVES in screen.e2e.ts.
  expect: { timeout: 15_000 },
  fullyParallel: true,
  workers: 6,
  // A failed attempt must be looked at, not tried again until it passes.
  retries: 0,
  // The site server prints every request.
  quiet: true,
  reporter: [['list'], ['./report.ts']],
  projects: [
    {
      name: 'chromium',
      // The full browser. The default is a lighter build that skips some requests.
      use: { browserName: 'chromium', channel: 'chromium' },
    },
    {
      name: 'firefox',
      use: {
        browserName: 'firefox',
        // Playwright turns early connections off, which would hide a leak. 20 is Firefox's default.
        launchOptions: { firefoxUserPrefs: { 'network.http.speculative-parallel-limit': 20 } },
      },
    },
    { name: 'webkit', use: { browserName: 'webkit' } },
  ],
});
