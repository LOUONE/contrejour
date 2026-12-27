// What the two tests of the main screen share: how to open it, and where to look.

import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { changeBlock } from '../build/page.ts';
import { type RunningServer, startServer } from '../server/serve.ts';
import { examples } from '../src/examples.ts';
import type { Language } from '../src/i18n.ts';
import type { WorkerResponse } from '../src/worker/messages.ts';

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
  open: (query?: string, hash?: string) => Promise<void>;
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
    await use(async (query = '', hash = '') => {
      // The page takes the first `lang`, so the one of the query wins.
      await page.goto(`http://127.0.0.1:${site.port}/?${query}&lang=fr${hash}`);
      await expect(page.locator('html')).toHaveAttribute('data-sun', 'up', ARRIVES);
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
    });
    expect(errors).toEqual([]);
  },
});

export const light = (page: Page) => page.getByTestId('light');
/** The main evidence of an example: its sun rests there. */
export const mainOf = (email: 'paypal' | 'parcel', lang: Language = 'fr') =>
  examples[lang][email].main ?? '';
/** The rank of a kind of evidence in the list. */
export const rankOf = (kind: string) =>
  examples.fr.paypal.evidence.findIndex(({ finding }) => finding.kind === kind);
export const evidence = (page: Page) => page.getByTestId('evidence').getByRole('button');
/** What the sun aims at, on the front sheet. */
export const spot = (page: Page, id: string) => page.locator(`.front [data-spot="${id}"]`).first();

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

export type TestFile = { name: string; content: string | Uint8Array };

/** Chooses files with the button. */
export async function openFile(page: Page, { name, content }: TestFile): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-engine', /./, ARRIVES);
  await page.locator('input[type="file"]').setInputFiles({
    name,
    mimeType: 'application/octet-stream',
    buffer: Buffer.from(content),
  });
}

/** Drops files on the page, all at once. */
export async function dropFiles(page: Page, files: TestFile[]): Promise<void> {
  await expect(page.locator('html')).toHaveAttribute('data-engine', /./, ARRIVES);
  const list = files.map(({ name, content }) => ({
    name,
    base64: Buffer.from(content).toString('base64'),
  }));
  const dataTransfer = await page.evaluateHandle((given) => {
    const data = new DataTransfer();
    for (const { name, base64 } of given) {
      data.items.add(new File([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))], name));
    }
    return data;
  }, list);
  await page.dispatchEvent('body', 'dragover', { dataTransfer });
  await page.dispatchEvent('body', 'drop', { dataTransfer });
}

/** The texts that go over the right edge. overflow-x: clip hides them, so scrollWidth is not enough. */
export const textsOutside = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('h1, h2, h3, p, a, li, th, td, code, button:not(.handle)')]
      .filter((element) => !element.closest('.lit, .for-screen-readers'))
      .filter((element) => element.getBoundingClientRect().right > innerWidth)
      .map((element) => element.textContent),
  );

/** The line under the open button, once a file is shown. */
export const readHere = (requests: number) =>
  new RegExp(
    `^Lu sur ton appareil en (moins de 1|\\d+)\u00a0ms\\. Requêtes réseau depuis\u00a0: ${requests}\\.$`,
  );

/** What axe finds, once nothing moves. */
export async function expectNoViolation(page: Page, state?: string): Promise<void> {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map(({ finished }) => finished)).then(() => undefined),
  );
  // axe has a rule about small targets, 24 px, and does not turn it on by default.
  const rules = { 'target-size': { enabled: true } };
  const { violations } = await new AxeBuilder({ page }).options({ rules }).analyze();
  const found = violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)]);
  expect(found, state).toEqual([]);
}

/** Changes the page on its way to the browser. The headers stay, so the script must stay too. */
export async function changePage(page: Page, change: (html: string) => string): Promise<void> {
  await page.route(/\/(\?.*)?$/, async (route) => {
    const response = await route.fetch();
    await route.fulfill({ response, body: change(await response.text()) });
  });
}

/** Changes the code of the worker. */
export const changeEngine = (page: Page, change: (code: string) => string): Promise<void> =>
  changePage(page, (html) => changeBlock(html, 'engine', change));

/** A worker that answers what we want, for the states that no file can cause. */
export function pretendWorker(page: Page, answer: WorkerResponse | null): Promise<void> {
  const ready: WorkerResponse = { type: 'ready', initMs: 1 };
  const reply = answer ? `postMessage(${JSON.stringify(answer)})` : '';
  return changeEngine(
    page,
    () => `onmessage = ({ data }) => {
      if (data.type === 'start') postMessage(${JSON.stringify(ready)});
      else { ${reply} }
    };`,
  );
}
