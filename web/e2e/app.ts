import { type BrowserContext, type BrowserType, expect, type Page } from '@playwright/test';
import { strings } from '../prototype/strings.ts';

/**
 * Starts the browser with a normal profile, in a new temporary folder.
 * Playwright's usual contexts are private windows, where Chromium does not follow `preconnect` or
 * `manifest` links: two leaks would stay hidden.
 */
export const launch = (browserType: BrowserType): Promise<BrowserContext> =>
  browserType.launchPersistentContext('');

/** Opens the app in this tab, as a new document with a new worker, and waits for the engine. */
export async function openApp(tab: Page, port: number): Promise<void> {
  await tab.goto(`http://127.0.0.1:${port}/`);
  const engine = tab.locator('dl > div', { hasText: strings.wasmInit });
  await expect(engine).toContainText('ms', { timeout: 20_000 });
}
