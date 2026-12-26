// Takes captures of the main screen in web/shots, to look at them after each visible change.
//
// Usage: npm run shots [-- <part of a name> ...], for example: npm run shots -- 390 en
// BROWSER=chromium or BROWSER=firefox takes them in another browser than WebKit.

import { mkdirSync, rmSync } from 'node:fs';
import { join, resolve } from 'node:path';
import {
  type Browser,
  type BrowserContextOptions,
  chromium,
  firefox,
  type Page,
  webkit,
} from '@playwright/test';
import { startServer } from '../server/serve.ts';

const SHOTS = resolve(import.meta.dirname, '../shots');
const PARALLEL_PAGES = 3;
/** The sunrise, then the water. */
const SETTLED_MS = 6_000;
/** Early in the sunrise. */
const NIGHT_MS = 60;

type Size = '1440' | '900' | '390';
type Moment = 'rest' | 'all' | 'low' | 'night';
type Screen = { size: Size; lang: string; email: string; moment: Moment; name: string };

const DEVICES: Record<Size, BrowserContextOptions> = {
  1440: { viewport: { width: 1440, height: 900 } },
  900: { viewport: { width: 900, height: 900 } },
  390: { viewport: { width: 390, height: 760 }, deviceScaleFactor: 2, hasTouch: true },
};

function listScreens(): Screen[] {
  const screens: Screen[] = [];
  for (const size of ['1440', '900', '390'] as const) {
    const add = (lang: string, email: string, moment: Moment) =>
      screens.push({ size, lang, email, moment, name: [size, lang, email, moment].join('-') });
    for (const lang of ['fr', 'en']) {
      for (const email of ['paypal', 'colleague', 'newsletter']) add(lang, email, 'rest');
      add(lang, 'paypal', 'all');
    }
    add('fr', 'paypal', 'low');
    add('fr', 'paypal', 'night');
  }
  return screens;
}

/** Takes the sun to the lower part of the sheet, which must be on the screen. */
async function lowerTheSun(page: Page, touch: boolean): Promise<void> {
  const box = await page.getByTestId('sheet').boundingBox();
  if (!box) throw new Error('No sheet');
  const x = box.x + box.width * 0.35;
  const y = Math.min(box.y + box.height * 0.75, (page.viewportSize()?.height ?? 0) - 90);
  if (touch) await page.touchscreen.tap(x, y);
  else await page.mouse.move(x, y, { steps: 3 });
  await page.waitForTimeout(3_500);
}

/** Returns one line about the layout. */
async function capture(browser: Browser, port: number, screen: Screen): Promise<string> {
  const { size, lang, email, moment, name } = screen;
  const context = await browser.newContext(DEVICES[size]);
  const page = await context.newPage();
  // With a clock that we hold, the page stops in the middle of the sunrise.
  if (moment === 'night') await page.clock.install({ time: 0 });
  if (moment === 'night') await page.clock.pauseAt(1_000);
  await page.goto(`http://127.0.0.1:${port}/?${new URLSearchParams({ lang, email })}`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  if (moment === 'night') {
    while (!(await page.evaluate(() => document.documentElement.dataset.scene))) {
      await page.clock.runFor(20);
    }
    await page.clock.runFor(NIGHT_MS);
  } else await page.waitForTimeout(SETTLED_MS);
  if (moment === 'all') {
    await page.keyboard.press('l');
    await page.waitForTimeout(1_000);
  }
  if (moment === 'low') await lowerTheSun(page, size === '390');

  const layout = await page.evaluate(() => {
    const box = (id: string) =>
      document.querySelector(`[data-testid="${id}"]`)?.getBoundingClientRect() ?? new DOMRect();
    return {
      scene: document.documentElement.dataset.scene,
      width: document.documentElement.scrollWidth,
      height: document.documentElement.scrollHeight,
      gap: Math.round(box('envelope').top - box('sheet').bottom),
    };
  });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
  // The landscape is fixed, so a capture of the full page would be wrong. Scroll like a person.
  if (layout.height > (page.viewportSize()?.height ?? 0) && moment !== 'night') {
    for (const [part, share] of [
      ['middle', 0.5],
      ['end', 1],
    ] as const) {
      await page.evaluate((to) => scrollTo(0, to * document.documentElement.scrollHeight), share);
      await page.waitForTimeout(400);
      await page.screenshot({ path: join(SHOTS, `${name}-${part}.png`) });
    }
  }
  await context.close();

  const overflow = layout.width > Number(size) ? `YES, ${layout.width} px` : 'no';
  return `${name.padEnd(30)} ${layout.scene}, overflow: ${overflow}, height: ${layout.height}, sheet to envelope: ${layout.gap}`;
}

const filters = process.argv.slice(2);
const screens = listScreens().filter(
  ({ name }) => filters.length === 0 || filters.some((filter) => name.includes(filter)),
);
if (screens.length === 0) throw new Error(`No capture has a name with ${filters.join(' or ')}`);

if (filters.length === 0) rmSync(SHOTS, { recursive: true, force: true });
mkdirSync(SHOTS, { recursive: true });
// The site server prints every request.
const print = console.log;
console.log = () => {};
const site = await startServer({ port: 0 });
const browserType = { chromium, firefox, webkit }[process.env.BROWSER ?? 'webkit'] ?? webkit;
const browser = await browserType.launch();
try {
  const queue = screens.values();
  const work = async () => {
    for (const screen of queue) print(await capture(browser, site.port, screen));
  };
  await Promise.all(Array.from({ length: PARALLEL_PAGES }, work));
} finally {
  await browser.close();
  await site.close();
}
print(`Captures are in ${SHOTS}`);
