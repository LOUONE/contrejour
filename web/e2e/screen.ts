// What the two tests of the main screen share: how to open it, and where to look.

import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { type RunningServer, startServer } from '../server/serve.ts';

export { expect };

/**
 * These tests check where the light goes, not how fast. On the machine of the CI, which has no
 * graphics card, a WebKit that has just started can need 3 seconds for its very first frame.
 */
export const ARRIVES = { timeout: 15_000 };

/**
 * For each capture, Playwright adds an empty stylesheet in WebKit, and our CSP refuses it. This message
 * is about the test, not about the page. It can arrive late, so each capture excuses one message.
 */
const excused = new WeakMap<Page, number>();
export async function capture(page: Page): Promise<string> {
  const isWebKit = page.context().browser()?.browserType().name() === 'webkit';
  if (isWebKit) excused.set(page, (excused.get(page) ?? 0) + 1);
  return (await page.screenshot({ caret: 'initial' })).toString('base64');
}

function isExcused(page: Page, message: string): boolean {
  const left = excused.get(page) ?? 0;
  if (left === 0 || !message.startsWith('Refused to apply a stylesheet')) return false;
  excused.set(page, left - 1);
  return true;
}

type Fixtures = {
  site: RunningServer;
  /** Opens the screen, in French unless the query says otherwise. Waits until the sun is up. */
  open: (query?: string) => Promise<void>;
};

export const test = base.extend<Fixtures>({
  // Playwright needs the braces, even empty.
  // biome-ignore lint/correctness/noEmptyPattern: see above.
  site: async ({}, use) => {
    const site = await startServer({ port: 0 });
    await use(site);
    await site.close();
  },
  open: async ({ page, site }, use) => {
    // A violation of the CSP is a console error too.
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    page.on('console', (message) => {
      if (message.type() !== 'error' || isExcused(page, message.text())) return;
      errors.push(message.text());
    });
    await use(async (query = '') => {
      // The page takes the first `lang`, so the one of the query wins.
      await page.goto(`http://127.0.0.1:${site.port}/?${query}&lang=fr`);
      await expect(page.locator('html')).toHaveAttribute('data-sun', 'up', ARRIVES);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
    });
    expect(errors).toEqual([]);
  },
});

export const light = (page: Page) => page.getByTestId('light');
export const evidence = (page: Page) => page.getByTestId('evidence').getByRole('button');
/** What the sun aims at, on the front sheet. */
export const spot = (page: Page, id: string) => page.locator(`.front [data-spot="${id}"]`);

export async function centre(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('This element is not on the page');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Waits for the end of the movement. Reads both places at once, as the page may be scrolling. */
export const expectLightOn = (page: Page, target: Locator) =>
  expect(async () => {
    const distance = await target.evaluate(
      (element, hole) => {
        const from = element.getBoundingClientRect();
        const to = hole?.getBoundingClientRect() ?? new DOMRect();
        const x = from.x + from.width / 2 - to.x - to.width / 2;
        return Math.hypot(x, from.y + from.height / 2 - to.y - to.height / 2);
      },
      await light(page).elementHandle(),
    );
    expect(distance).toBeLessThan(2);
  }).toPass(ARRIVES);

/** Moves the sun without a wait. The colours are the same. */
export const withoutMotion = (page: Page) => page.emulateMedia({ reducedMotion: 'reduce' });
