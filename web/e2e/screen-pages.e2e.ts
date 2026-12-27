import type { Page } from '@playwright/test';
import { startServer } from '../server/serve.ts';
import { examples } from '../src/examples.ts';
import { translations } from '../src/i18n.ts';
import { pageTexts } from '../src/pages/texts.ts';
import { emails, example, plain } from './files.ts';
import {
  ARRIVES,
  centre,
  dropFiles,
  expect,
  expectNoViolation,
  openFile,
  pretendWorker,
  readHere,
  test,
  textsOutside,
  withoutMotion,
} from './screen.ts';

// The two pages, the technical details, the counter of requests, and the second open button.

const { fr } = translations;
const texts = pageTexts.fr;

const leaf = (page: Page) => page.getByTestId('page');
const heading = (page: Page) => leaf(page).getByRole('heading', { level: 1 });
const subject = (page: Page) => page.locator('.front .subject');
const details = (page: Page) => page.getByTestId('details');
const scroll = (page: Page) => page.evaluate(() => scrollY);

for (const width of [390, 1440]) {
  test(`a page opens, and Back finds everything again: ${width} px`, async ({ page, open }) => {
    // Low, so that the wide screen scrolls too.
    await page.setViewportSize({ width, height: 600 });
    await withoutMotion(page);
    await open();
    await openFile(page, plain('One'));
    await openFile(page, plain('Two'));
    await expect(subject(page)).toHaveText('Two');
    const link = page.locator('.links').getByRole('link', { name: fr.links.method });
    await link.scrollIntoViewIfNeeded();
    const before = await scroll(page);
    expect(before).toBeGreaterThan(100);
    await link.focus();
    await page.keyboard.press('Enter');

    await expect(heading(page)).toHaveText(texts.method.title);
    await expect(heading(page)).toBeFocused();
    await expect(page).toHaveTitle(`Contrejour | ${texts.method.title}`);
    await expect(subject(page)).toBeHidden();
    await expect(page.locator('.examples')).toBeHidden();
    await expect(page.getByRole('main')).toHaveCount(1);
    await expect(page.getByRole('heading', { level: 1 })).toHaveCount(1);
    expect(await scroll(page)).toBe(0);
    // There is no light button here, so its key does nothing.
    await page.keyboard.press('l');
    await expect(page.locator('html')).toHaveAttribute('data-light', 'lamp');

    await page.evaluate(() => scrollTo(0, 300));
    await page.goBack();
    await expect(leaf(page)).toHaveCount(0);
    await expect(subject(page)).toHaveText('Two');
    await expect(page.getByTestId('session').getByRole('button')).toHaveCount(2);
    await expect(page).toHaveTitle(`Contrejour | ${fr.lead}`);
    await expect.poll(() => scroll(page)).toBe(before);
    await expect(link).toBeFocused();

    await page.goForward();
    await expect(heading(page)).toBeFocused();
    expect(await scroll(page)).toBe(0);
    await leaf(page).getByRole('link', { name: texts.back }).click();
    await expect(subject(page)).toHaveText('Two');
    await expect.poll(() => scroll(page)).toBe(before);
  });
}

test('a page can be the first one, and an unknown one is the main screen', async ({
  page,
  open,
}) => {
  await open('lang=en', '#eml');
  await expect(heading(page)).toHaveText(pageTexts.en.eml.title);
  await expect(heading(page)).toBeFocused();
  await page.getByRole('button', { name: 'FR', exact: true }).click();
  await expect(heading(page)).toHaveText(texts.eml.title);
  await leaf(page).getByRole('link', { name: texts.back }).click();
  await expect(subject(page)).toHaveText(examples.fr.paypal.sheet.subject);
  await expect(page.getByTestId('light')).toBeInViewport();
  await page.evaluate(() => {
    location.hash = '#nothing';
  });
  await expect(leaf(page)).toHaveCount(0);
  await expect(subject(page)).toBeVisible();
});

test('the ways in lead to the page about .eml files', async ({ page, open }) => {
  await open();
  await page.getByRole('link', { name: fr.whereIsTheFile }).click();
  await expect(heading(page)).toHaveText(texts.eml.title);
  await page.goBack();
  await openFile(page, { name: 'a.pdf', content: '%PDF' });
  await page.getByTestId('verdict').getByRole('link', { name: fr.links.eml }).click();
  await expect(heading(page)).toHaveText(texts.eml.title);
});

test('a file dropped on a page is shown on the main screen', async ({ page, open }) => {
  await open('', '#eml');
  await dropFiles(page, [plain('Dropped')]);
  await expect(subject(page)).toHaveText('Dropped');
  await expect(page.getByTestId('verdict').getByRole('heading')).toBeFocused();
  await expect(leaf(page)).toHaveCount(0);
});

for (const lang of ['fr', 'en'] as const) {
  for (const width of [390, 1440]) {
    test(`axe finds nothing in the pages and the details: ${width} px, ${lang}`, async ({
      page,
      open,
    }) => {
      await page.setViewportSize({ width, height: 900 });
      await withoutMotion(page);
      await open(`lang=${lang}`);
      await details(page).locator('summary').click();
      await expect(details(page).getByRole('listitem')).toHaveCount(6);
      await expectNoViolation(page, 'details');
      for (const hash of ['#eml', '#method']) {
        await open(`lang=${lang}`, hash);
        await expect(heading(page)).toBeVisible();
        await expectNoViolation(page, hash);
      }
    });
  }

  test(`the pages and the details fit in every width: ${lang}`, async ({ page, open }) => {
    await withoutMotion(page);
    for (const hash of ['', '#eml', '#method']) {
      await open(`lang=${lang}`, hash);
      if (hash === '') await details(page).locator('summary').click();
      for (const width of [320, 390, 900, 1024, 1440, 1920]) {
        await page.setViewportSize({ width, height: 900 });
        const state = `${hash}, ${width} px`;
        expect(await page.evaluate(() => document.documentElement.scrollWidth), state).toBe(width);
        expect(await textsOutside(page), state).toEqual([]);
        if (!hash) continue;
        // Nothing goes out of the paper either.
        const outside = await leaf(page).evaluate((paper) => {
          const edge = paper.getBoundingClientRect().right;
          return [...paper.querySelectorAll('*')]
            .filter((element) => !element.closest('.for-screen-readers'))
            .filter((element) => element.getBoundingClientRect().right > edge)
            .map((element) => element.textContent);
        });
        expect(outside, state).toEqual([]);
      }
    }
  });
}

test('the technical details are closed, then show the score and what weighed', async ({
  page,
  open,
}) => {
  await open();
  await expect(details(page).getByText(fr.details.neverEnough)).toBeHidden();
  await details(page).locator('summary').click();
  await expect(details(page)).toContainText('Score du modèle\u00a0: 0,997.');
  await expect(details(page)).toContainText('Seuils\u00a0: 0,299 et 0,653.');
  await expect(details(page).getByText(fr.details.readAtBuild)).toBeVisible();

  await openFile(page, example('parcel.fr'));
  await expect(details(page)).toContainText('0,974');
  await expect(
    details(page).getByText(/^Lu en (moins de 1|\d+)\u00a0ms sur cet appareil\.$/),
  ).toBeVisible();
});

test('without details in the report, there is no section', async ({ page, open }) => {
  const { details: _details, ...report } = examples.fr.paypal;
  await pretendWorker(page, { type: 'done', report, ms: 1, requests: 0 });
  await open();
  await expect(details(page)).toHaveCount(1);
  await openFile(page, plain('Hello'));
  await expect(page.getByTestId('session')).toBeVisible();
  await expect(details(page)).toHaveCount(0);
});

test('the counter adds the requests of the worker', async ({ page, open }) => {
  await pretendWorker(page, { type: 'done', report: examples.fr.paypal, ms: 0.4, requests: 2 });
  await open();
  await openFile(page, plain('Hello'));
  await expect(page.getByRole('status')).toHaveText(readHere(2));
  await expect(page.getByRole('status')).toContainText('moins de 1');
});

test.describe('without the CSP', () => {
  test.use({
    // biome-ignore lint/correctness/noEmptyPattern: Playwright needs the braces, even empty.
    site: async ({}, use) => {
      const site = await startServer({ port: 0, csp: false });
      await use(site);
      await site.close();
    },
  });

  test('the counter sees a request of the page', async ({ page, open }) => {
    await open();
    await expect(page.locator('html')).toHaveAttribute('data-engine', 'ready', ARRIVES);
    // Before the file: it does not count.
    await page.evaluate(() => fetch('/?before').then(() => undefined));
    await openFile(page, plain('Hello'));
    await expect(page.getByRole('status')).toHaveText(readHere(0));
    // Already in the page: it does not count either.
    await page.evaluate(() => fetch('data:,x').then(() => undefined));
    await page.evaluate(() => fetch('/?after').then(() => undefined));
    await expect(page.getByRole('status')).toHaveText(readHere(1));
  });
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true });

  test('the examples end with a button that opens a file', async ({ page, open }) => {
    for (const lang of ['fr', 'en'] as const) {
      const strings = translations[lang];
      const button = page.getByRole('button', { name: strings.openYours });
      for (const email of ['paypal', 'parcel', 'colleague']) {
        await open(`lang=${lang}&email=${email}`);
        await expect(button).toBeInViewport({ ratio: 1 });
        const tops = await page
          .locator('.examples button')
          .evaluateAll((all) => all.map((element) => element.getBoundingClientRect().top));
        expect(tops).toHaveLength(4);
        expect(new Set(tops).size, `${lang}, ${email}: one line`).toBe(1);
      }
      const chooser = page.waitForEvent('filechooser');
      await button.tap();
      const { name, content } = plain('Mine');
      await (await chooser).setFiles({ name, mimeType: '', buffer: Buffer.from(content) });
      await expect(subject(page)).toHaveText('Mine');
    }
    await page.setViewportSize({ width: 1023, height: 760 });
    await expect(page.locator('.open-yours')).toBeVisible();
    await page.setViewportSize({ width: 1024, height: 760 });
    await expect(page.locator('.open-yours')).toBeHidden();
  });

  test('on a short email, the light button does not cover the handle', async ({ page, open }) => {
    await withoutMotion(page);
    await open();
    for (const file of [emails.nobody, emails.empty, plain('Short')]) {
      await openFile(page, file);
      await expect(page.getByTestId('session').getByRole('button').first()).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      await expect(async () => {
        const handle = await centre(page.getByRole('button', { name: fr.moveSun }));
        const button = await page.locator('.light-button').boundingBox();
        expect(handle.y + 28).toBeLessThanOrEqual(button?.y ?? 0);
      }).toPass(ARRIVES);
    }
  });

  test('a long address breaks where a reader expects it', async ({ page, open }) => {
    await page.setViewportSize({ width: 320, height: 760 });
    await withoutMotion(page);
    await open();
    await openFile(page, emails.replyAndFiles);
    await expect(subject(page)).toHaveText('The invoice');
    const address = 'camille.rey.atelier@post.example';
    for (const code of [
      page.locator('.lit .truth code').filter({ hasText: address }),
      page.getByTestId('evidence').locator('code').filter({ hasText: address }),
    ]) {
      // The characters after which a new line starts.
      const breaks = await code.evaluate((element) => {
        const found: string[] = [];
        let before: { top: number; letter: string } | null = null;
        const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode()) {
          const text = node.textContent ?? '';
          for (let i = 0; i < text.length; i++) {
            const range = document.createRange();
            range.setStart(node, i);
            range.setEnd(node, i + 1);
            const { top } = range.getBoundingClientRect();
            if (before && top > before.top + 4) found.push(before.letter);
            before = { top, letter: text[i] ?? '' };
          }
        }
        return found;
      });
      expect(breaks.length).toBeGreaterThan(0);
      for (const letter of breaks) expect('@.-').toContain(letter);
    }
  });
});
