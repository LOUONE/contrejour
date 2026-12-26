import { setTimeout as sleep } from 'node:timers/promises';
import { type BrowserType, expect, type TestInfo, test } from '@playwright/test';
import { startServer } from '../server/serve.ts';
import { translations } from '../src/i18n.ts';
import { launch, openApp } from './app.ts';
import { type BrowserName, expected, type Variant } from './expected.ts';
import { instrumentedCopy } from './instrument.ts';
import { startAttacker } from './receivers.ts';
import { type Result, runAttempts, type Verdict } from './run-attempts.ts';
import { DIST, serveStrictVariant } from './strict-variant/build.ts';

const EMAIL = [
  'From: "Louise" <louise@maison.example>',
  'Subject: Petit fichier de test',
  'Content-Type: text/plain; charset=utf-8',
  '',
  'Bonjour.',
].join('\r\n');

const { fr } = translations;

/** The two ways to serve the app. `csp: false` is the positive control. */
const serve = {
  current: (root: string, csp: boolean) => startServer({ port: 0, root, csp }),
  strict: (root: string, csp: boolean) => serveStrictVariant({ root, csp }),
};

/** The report is written from these, see report.ts. */
const publish = (testInfo: TestInfo, name: string, data: unknown) =>
  testInfo.attach(name, { body: JSON.stringify(data), contentType: 'application/json' });

/** Uses the app like a person would, and counts what the servers receive once it is ready. */
async function useNormally(
  browserType: BrowserType,
  variant: Variant,
  offline: boolean,
): Promise<number> {
  const site = await serve[variant](DIST, true);
  const attacker = await startAttacker();
  const count = () => site.requests().length + attacker.received().length;

  const browser = await launch(browserType);
  const page = await browser.newPage();
  await openApp(page, site.port);
  const before = count();
  expect(before, 'the site server sees the page load').toBeGreaterThan(0);

  await browser.setOffline(offline);
  const subject = page.locator('.front .subject');
  await page.getByRole('button', { name: fr.exampleNames.newsletter }).click();
  await expect(subject).toHaveText('Cinq cols à grimper ce printemps');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'test.eml',
    mimeType: 'message/rfc822',
    buffer: Buffer.from(EMAIL),
  });
  await expect(subject).toHaveText('Petit fichier de test');
  await sleep(1_000);

  const after = count();
  await browser.close();
  await Promise.all([site.close(), attacker.close()]);
  return after - before;
}

/** One line per attempt, such as "own, page: dynamic import". */
const list = (results: Result[], wanted: Verdict) =>
  results
    .filter(({ verdict }) => verdict === wanted)
    .map(({ target, place, name }) => `${target}, ${place}: ${name}`)
    .sort();

for (const variant of ['current', 'strict'] as const) {
  test.describe(`${variant} CSP`, () => {
    for (const offline of [false, true]) {
      const mode = offline ? 'offline' : 'online';
      test(`normal use sends nothing, ${mode}`, async ({ playwright, browserName }, testInfo) => {
        const received = await useNormally(playwright[browserName], variant, offline);
        await publish(testInfo, 'normal', { variant, mode, received });
        expect(received).toBe(0);
      });
    }

    test('the leaks are exactly the known ones', async ({ playwright, browserName }, testInfo) => {
      const app = instrumentedCopy();
      const csp = await serve[variant](app.root, true);
      const open = await serve[variant](app.root, false);
      const attacker = await startAttacker();
      const browser = await launch(playwright[browserName]);
      const version = browser.browser()?.version();
      const results = await runAttempts(browser, { csp, open }, attacker);
      await browser.close();
      await Promise.all([csp.close(), open.close(), attacker.close()]);
      app.remove();

      await publish(testInfo, 'attempts', { variant, version, results });
      const known = expected[variant][testInfo.project.name as BrowserName];
      expect.soft(list(results, 'LEAKS')).toEqual([...known.leaks].sort());
      // If the control stops working, "blocked" loses its meaning. So this list is checked too.
      expect.soft(list(results, 'not proven')).toEqual([...known.notProven].sort());
    });
  });
}
