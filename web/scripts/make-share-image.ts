// Takes the image that other sites show next to a link to the page, from the page itself. Run it again
// when the main screen changes: make share-image. Then look at web/public/og.png.

import { resolve } from 'node:path';
import { chromium } from '@playwright/test';
import { startServer } from '../server/serve.ts';

const IMAGE = resolve(import.meta.dirname, '../public/og.png');
const WIDTH = 1200;
const HEIGHT = 630;
/** The screen is made for 900 px of height, so take all of it, smaller. */
const VIEWPORT = { width: 1714, height: 900 };
/** The water and the paper are drawn after the page. */
const SETTLED_MS = 3_000;

const site = await startServer({ port: 0 });
const browser = await chromium.launch({ channel: 'chromium' });
try {
  const page = await browser.newPage({
    viewport: VIEWPORT,
    deviceScaleFactor: HEIGHT / VIEWPORT.height,
    reducedMotion: 'reduce',
  });
  await page.goto(`http://127.0.0.1:${site.port}/?lang=en&email=paypal&light=all`);
  await page.locator('html[data-engine="ready"][data-sun="up"]').waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(SETTLED_MS);
  const image = await page.screenshot({ path: IMAGE });
  const size = [image.readUInt32BE(16), image.readUInt32BE(20)];
  if (size[0] !== WIDTH || size[1] !== HEIGHT) throw new Error(`The image is ${size.join(' x ')}`);
  console.log(`Wrote ${IMAGE}, ${image.length} bytes`);
} finally {
  await browser.close();
  await site.close();
}
