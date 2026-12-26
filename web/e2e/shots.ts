// Takes captures of the main screen in web/shots, to look at them after each visible change.
//
// Usage: npm run shots [-- <part of a name> ...], for example: npm run shots -- 390 room

import { mkdirSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { type Browser, type BrowserContextOptions, webkit } from '@playwright/test';
import { startServer } from '../server/serve.ts';

const SHOTS = resolve(import.meta.dirname, '../shots');
const PARALLEL_PAGES = 8;
const OPENING_MS = 1_500;

type Screen = { size: '390' | '1440'; name: string; url: string };

const DEVICES: Record<Screen['size'], BrowserContextOptions> = {
  390: {
    viewport: { width: 390, height: 760 },
    deviceScaleFactor: 2,
    hasTouch: true,
    isMobile: true,
  },
  1440: { viewport: { width: 1440, height: 900 } },
};

function listScreens(): Screen[] {
  const variants = ['torch', 'room'].flatMap((lamp) => {
    const base = { lang: 'fr', lamp, fonts: 'press', email: 'paypal' };
    return [
      base,
      { ...base, light: 'all' },
      { ...base, fonts: 'legible' },
      { ...base, fonts: 'postal' },
      { ...base, email: 'colleague' },
      { ...base, email: 'newsletter' },
      { ...base, lang: 'en' },
    ];
  });
  return (['390', '1440'] as const).flatMap((size) =>
    variants.map((variant) => ({
      size,
      name: [size, ...Object.values(variant)].join('-'),
      url: `/?${new URLSearchParams(variant)}`,
    })),
  );
}

/** Returns one line about the layout. */
async function capture(browser: Browser, port: number, { size, name, url }: Screen) {
  const context = await browser.newContext(DEVICES[size]);
  const page = await context.newPage();
  await page.goto(`http://127.0.0.1:${port}${url}`);
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(OPENING_MS);

  const { contentWidth, verdict, envelope } = await page.evaluate(() => {
    const bottom = (id: string) => {
      const element = document.querySelector(`[data-testid="${id}"]`);
      return element ? Math.round(element.getBoundingClientRect().bottom + scrollY) : 'missing';
    };
    return {
      contentWidth: document.documentElement.scrollWidth,
      verdict: bottom('verdict'),
      envelope: bottom('envelope'),
    };
  });
  await page.screenshot({ path: join(SHOTS, `${name}.png`) });
  if (size === '390') {
    await page.screenshot({ path: join(SHOTS, `${name}-full.png`), fullPage: true });
  }
  await context.close();

  const overflow = contentWidth > Number(size) ? `YES, ${contentWidth} px` : 'no';
  return `${name.padEnd(36)} overflow: ${overflow}, verdict bottom: ${verdict}, envelope bottom: ${envelope}`;
}

const filters = process.argv.slice(2);
const screens = listScreens().filter(
  ({ name }) => filters.length === 0 || filters.some((filter) => name.includes(filter)),
);
if (screens.length === 0) throw new Error(`No capture has a name with ${filters.join(' or ')}`);

mkdirSync(SHOTS, { recursive: true });
// The site server prints every request.
const print = console.log;
console.log = () => {};
const site = await startServer({ port: 0 });
const browser = await webkit.launch();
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
