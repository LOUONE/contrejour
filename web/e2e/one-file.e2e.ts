import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';
import type { AddressInfo } from 'node:net';
import { resolve } from 'node:path';
import type { Page } from '@playwright/test';
import { headersFor } from '../build/headers.ts';
import { partsOf } from '../build/page.ts';
import { examples } from '../src/examples.ts';
import { translations } from '../src/i18n.ts';
import { SILENCE_MS } from '../src/whole-file.ts';
import { example, plain } from './files.ts';
import {
  ARRIVES,
  changeEngine,
  changePage,
  dropFiles,
  evidence,
  expect,
  isAboutWebrtc,
  openFile,
  test,
} from './screen.ts';

// The page is one file, so it can arrive slowly or in part, but it never needs a second one.

const { fr } = translations;
const PAGE = readFileSync(resolve(import.meta.dirname, '../dist/index.html'), 'utf8');

const engine = (page: Page) => page.locator('html');
const subject = (page: Page) => page.locator('.front .subject');

/** Sends the page up to the end of its script, and the rest when the test says so. */
async function startSlowServer() {
  const { start } = partsOf(PAGE);
  let sendRest = () => {};
  let cut = () => {};
  const server = createServer((_, response) => {
    response.writeHead(200, { ...headersFor(PAGE), 'content-type': 'text/html; charset=utf-8' });
    response.write(start);
    sendRest = () => response.end(PAGE.slice(start.length));
    cut = () => response.destroy();
  });
  await new Promise<void>((done) => server.listen(0, '127.0.0.1', done));
  return {
    address: `http://127.0.0.1:${(server.address() as AddressInfo).port}/?lang=fr`,
    sendRest: () => sendRest(),
    cut: () => cut(),
    close() {
      server.close();
      server.closeAllConnections();
    },
  };
}

test('the network stops as soon as the page is there, and a file still gets its verdict', async ({
  page,
  site,
  context,
}) => {
  await page.goto(`http://127.0.0.1:${site.port}/?lang=fr`, { waitUntil: 'domcontentloaded' });
  await context.setOffline(true);
  await page.locator('input[type="file"]').setInputFiles({
    name: 'offline.eml',
    mimeType: '',
    buffer: Buffer.from(plain('Offline').content),
  });
  await expect(subject(page)).toHaveText('Offline', ARRIVES);
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-level', 'nothing');
});

test('the page is drawn before the core has arrived', async ({ page }) => {
  const server = await startSlowServer();
  await page.goto(server.address, { waitUntil: 'commit' });
  await expect(page.getByTestId('verdict')).toBeVisible();
  await expect(evidence(page).first()).toBeVisible();
  await expect
    .poll(() => page.evaluate(() => performance.getEntriesByType('paint').length))
    .toBeGreaterThan(0);
  await expect(engine(page)).not.toHaveAttribute('data-engine');
  server.sendRest();
  await expect(engine(page)).toHaveAttribute('data-engine', 'ready', ARRIVES);
  server.close();
});

const expectNoCore = async (page: Page, wait = ARRIVES) => {
  await expect(engine(page)).toHaveAttribute('data-engine', 'failed', wait);
  await expect(page.getByRole('button', { name: fr.cannotOpen })).toBeDisabled();
  await expect(page.getByRole('status')).toHaveText(fr.cannotRead);
  await dropFiles(page, [plain('Hello')]);
  await expect(page.getByTestId('verdict').getByRole('heading')).toHaveText(
    fr.failure['wasm-unavailable'].title,
  );
};

for (const [name, end] of [
  ['before the engine', PAGE.indexOf('id="engine"') - 20],
  ['inside the engine', PAGE.indexOf('id="engine"') + 200_000],
  ['inside the model', PAGE.indexOf('id="model"') + 200_000],
  // Still valid base64.
  ['inside the vocabulary', PAGE.indexOf('</script>', PAGE.indexOf('id="vocabulary"')) - 4],
] as const) {
  test(`a page cut ${name} says that it cannot read`, async ({ page, open }) => {
    await changePage(page, () => PAGE.slice(0, end));
    await open();
    await expectNoCore(page);
  });
}

test('a connection lost in the middle of the page says that it cannot read', async ({ page }) => {
  const server = await startSlowServer();
  await page.goto(server.address, { waitUntil: 'commit' });
  await expect(page.getByTestId('verdict')).toBeVisible();
  server.cut();
  await expectNoCore(page, { timeout: SILENCE_MS + ARRIVES.timeout });
  server.close();
});

test('an address that does not exist', async ({ page, site }) => {
  const errors: string[] = [];
  page.on('console', (message) => errors.push(message.text()));
  const response = await page.goto(`http://127.0.0.1:${site.port}/missing/page`);
  expect(response?.status()).toBe(404);
  await expect(page.getByText("Cette page n'existe pas.")).toBeVisible();
  // The style is applied, so its hash is right.
  await expect(page.locator('body')).toHaveCSS('background-color', 'rgb(6, 19, 71)');
  expect(errors.filter((text) => !text.includes('404') && !isAboutWebrtc(text))).toEqual([]);
  await page.getByRole('link').click();
  await expect(page).toHaveURL(`http://127.0.0.1:${site.port}/`);
  await expect(engine(page)).toHaveAttribute('data-engine', 'ready', ARRIVES);
});

test('a worker that hangs is replaced, and the new one has the model too', async ({
  page,
  open,
}) => {
  const hang = `addEventListener('message', ({ data }) => { while (data.name === 'hang.eml'); });`;
  await changeEngine(page, (code) => hang + code);
  await open();
  await openFile(page, plain('Hang', 'hang.eml'));
  await expect(page.getByTestId('verdict').getByRole('heading')).toHaveText(
    fr.failure.timeout.title,
  );
  await openFile(page, example('paypal.fr'));
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-level', 'alert');
  await expect(evidence(page)).toHaveCount(examples.fr.paypal.evidence.length);
});
