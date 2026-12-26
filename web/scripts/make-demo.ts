// Records the animation of the README from the page itself: the sun goes along the fake PayPal email,
// then the whole sheet is held to the light. Run it again when the main screen changes: make demo.
// It needs `img2webp`, which comes with the `webp` package of Homebrew or Debian.

import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, type Page } from '@playwright/test';
import { startServer } from '../server/serve.ts';
import { translations } from '../src/i18n.ts';

const IMAGE = resolve(import.meta.dirname, '../../docs/demo/contrejour.webp');
/** The screen is made for 900 px of height. The image is smaller, so that the README loads fast. */
const VIEWPORT = { width: 1440, height: 900 };
const WIDTH = 960;
const FRAME_MS = 100;
const QUALITY = 58;

type Point = { x: number; y: number };

const folder = mkdtempSync(join(tmpdir(), 'contrejour-demo-'));
const site = await startServer({ port: 0 });
const browser = await chromium.launch({ channel: 'chromium' });
let frames = 0;

async function record(page: Page, count: number): Promise<void> {
  for (let i = 0; i < count; i++) {
    await page.screenshot({ path: join(folder, `${String(frames).padStart(4, '0')}.png`) });
    frames += 1;
  }
}

/** Slow at both ends, like a hand. */
const ease = (t: number) => (1 - Math.cos(Math.PI * t)) / 2;

async function glide(page: Page, from: Point, to: Point, count: number): Promise<void> {
  for (let i = 1; i <= count; i++) {
    const t = ease(i / count);
    await page.mouse.move(from.x + (to.x - from.x) * t, from.y + (to.y - from.y) * t);
    await record(page, 1);
  }
}

try {
  const page = await browser.newPage({
    viewport: VIEWPORT,
    deviceScaleFactor: WIDTH / VIEWPORT.width,
  });
  await page.goto(`http://127.0.0.1:${site.port}/?lang=en&email=paypal`);
  await page.locator('html[data-engine="ready"][data-sun="up"]').waitFor();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
  await page.waitForTimeout(3_000);

  const box = await page.getByTestId('sheet').boundingBox();
  if (!box) throw new Error('No sheet');
  const at = (x: number, y: number): Point => ({
    x: box.x + box.width * x,
    y: box.y + box.height * y,
  });
  const path = [at(0.3, 0.12), at(0.72, 0.42), at(0.32, 0.6), at(0.55, 0.9)];
  const [start = at(0.3, 0.1), ...others] = path;
  await page.mouse.move(start.x, start.y);
  await page.waitForTimeout(1_500);
  await record(page, 6);
  let here = start;
  for (const next of others) {
    await glide(page, here, next, 14);
    await record(page, next === others.at(-1) ? 1 : 5);
    here = next;
  }
  const { holdToLight, layFlat } = translations.en;
  await page.getByRole('button', { name: holdToLight }).click();
  await record(page, 18);
  await page.getByRole('button', { name: layFlat }).click();
  await glide(page, here, start, 10);

  const names = Array.from({ length: frames }, (_, i) =>
    join(folder, `${String(i).padStart(4, '0')}.png`),
  );
  // Each frame is whole. Stored as differences, the light leaves blocks behind it on the paper.
  const whole = ['-kmin', '0', '-kmax', '1'];
  const options = ['-loop', '0', ...whole, '-lossy', '-q', String(QUALITY), '-m', '6'];
  execFileSync('img2webp', [...options, '-d', String(FRAME_MS), ...names, '-o', IMAGE]);
  console.log(`Wrote ${IMAGE}, ${frames} frames`);
} finally {
  await browser.close();
  await site.close();
  rmSync(folder, { recursive: true });
}
