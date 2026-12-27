import { type BrowserContext, type BrowserType, expect, type Page } from '@playwright/test';

/**
 * Starts the browser with a normal profile, in a new temporary folder.
 * Playwright's usual contexts are private windows, where Chromium does not follow `preconnect` or
 * `manifest` links: two leaks would stay hidden.
 */
export const launch = (
  browserType: BrowserType,
  options: { reducedMotion?: 'reduce' } = {},
): Promise<BrowserContext> => browserType.launchPersistentContext('', options);

/** The worker has loaded the core and the model. */
export const engineReady = (tab: Page): Promise<void> =>
  expect(tab.locator('html')).toHaveAttribute('data-engine', 'ready', { timeout: 20_000 });

/** Opens the page in this tab, as a new document with a new worker, and waits for the engine. */
export async function openApp(tab: Page, port: number): Promise<void> {
  await tab.goto(`http://127.0.0.1:${port}/?lang=fr`);
  await engineReady(tab);
}
