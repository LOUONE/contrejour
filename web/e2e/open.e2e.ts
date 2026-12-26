import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { TIMEOUT_MS } from '../src/analyser.ts';
import { examples } from '../src/examples.ts';
import { type Language, translations } from '../src/i18n.ts';
import type { FailureReason } from '../src/worker/messages.ts';
import { emails, example, notEmails, plain, weakClues } from './files.ts';
import {
  ARRIVES,
  dropFiles,
  evidence,
  expect,
  expectLightOn,
  openFile,
  pretendWorker,
  spot,
  test,
  textsOutside,
  withoutMotion,
} from './screen.ts';

// Opening files, and every state that comes from it.

const { fr } = translations;

const title = (page: Page) => page.getByTestId('verdict').getByRole('heading');
const subject = (page: Page) => page.locator('.front .subject');
const status = (page: Page) => page.getByRole('status');
const session = (page: Page) => page.getByTestId('session').getByRole('button');
const envelopePattern = (page: Page) => page.getByTestId('envelope').locator('pattern');

async function expectFailure(
  page: Page,
  reason: FailureReason,
  file: string,
  lang: Language = 'fr',
): Promise<void> {
  const texts = translations[lang].failure[reason];
  await expect(title(page)).toHaveText(texts.title);
  await expect(title(page)).toBeFocused();
  for (const text of [texts.why, texts.act, file]) {
    await expect(page.getByTestId('verdict').getByText(text, { exact: true })).toBeVisible();
  }
  // Empty paper, and a closed envelope.
  await expect(page.locator('.front')).toHaveText('');
  await expect(page.getByTestId('evidence')).toHaveCount(0);
  await expect(envelopePattern(page)).toHaveCount(0);
}

async function expectNoViolation(page: Page, state: string): Promise<void> {
  await page.evaluate(() =>
    Promise.all(document.getAnimations().map(({ finished }) => finished)).then(() => undefined),
  );
  const { violations } = await new AxeBuilder({ page }).analyze();
  const found = violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)]);
  expect(found, state).toEqual([]);
}

test('a chosen file is shown, and takes the focus', async ({ page, open }) => {
  await open('email=colleague');
  await openFile(page, example('paypal.fr'));
  const report = examples.fr.paypal;
  await expect(subject(page)).toHaveText(report.sheet.subject);
  await expect(page.getByTestId('verdict')).toHaveAttribute('data-level', 'alert');
  await expect(evidence(page)).toHaveCount(report.evidence.length);
  await expect(title(page)).toBeFocused();
  await expect(title(page)).toBeInViewport({ ratio: 1 });
  await expect(envelopePattern(page)).toHaveCount(1);
  await expectLightOn(page, spot(page, report.main ?? ''));
  // It is not the example, even if it is the same email.
  await expect(page.locator('.examples [aria-pressed="true"]')).toHaveCount(0);
  await expect(session(page)).toHaveText([`${fr.level.alert}, ${report.sheet.subject}`]);
});

test('the same file can be opened again', async ({ page, open }) => {
  await open();
  await openFile(page, plain('One'));
  await expect(session(page)).toHaveCount(1);
  await openFile(page, plain('One'));
  await expect(session(page)).toHaveCount(2);
});

test('the page opens a dropped file, and the browser does not', async ({ page, open }) => {
  await open();
  const address = page.url();
  const dataTransfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['Subject: Dropped\n\nHello'], 'test.eml'));
    return data;
  });
  await page.dispatchEvent('h2', 'dragover', { dataTransfer });
  await expect(page.getByRole('button', { name: fr.dropHere })).toBeVisible();
  await page.dispatchEvent('h2', 'drop', { dataTransfer });
  await expect(subject(page)).toHaveText('Dropped');
  await expect(page.getByRole('button', { name: fr.openFile })).toBeVisible();
  expect(page.url()).toBe(address);
});

test('several files: the first is shown, and all are in the list', async ({ page, open }) => {
  await open();
  await dropFiles(page, [plain('One'), plain('Two'), plain('Three')]);
  await expect(session(page)).toHaveCount(3);
  await expect(session(page).locator('.session-name')).toHaveText(['Three', 'Two', 'One']);
  await expect(subject(page)).toHaveText('One');
  await expect(session(page).nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(status(page)).toHaveText(fr.privacy);

  await dropFiles(page, [plain('Four'), { name: 'photo.png', content: 'no' }]);
  await expect(status(page)).toHaveText(fr.skipped(1));
  await expect(subject(page)).toHaveText('Four');

  await dropFiles(
    page,
    Array.from({ length: 22 }, (_, i) => plain(`Many ${i + 1}`)),
  );
  await expect(status(page)).toHaveText(fr.skipped(2));
  await expect(session(page).first()).toContainText('Many 20');
  await expect(session(page)).toHaveCount(20);
  await expect(subject(page)).toHaveText('Many 1');
});

test('two files, one after the other: the last one stays', async ({ page, open }) => {
  await open();
  // Without a wait between them.
  await page.evaluate(() => {
    for (const name of ['First', 'Second']) {
      const data = new DataTransfer();
      data.items.add(new File([`Subject: ${name}\n\nHello`], `${name}.eml`));
      window.dispatchEvent(new DragEvent('drop', { dataTransfer: data }));
    }
  });
  await expect(session(page)).toHaveCount(2);
  await expect(subject(page)).toHaveText('Second');
});

test('the list shows an email again, without its file', async ({ page, open }) => {
  await open();
  await openFile(page, example('newsletter.fr'));
  await openFile(page, { name: 'without-a-subject.eml', content: 'From: a@b.example\n\nHello' });
  await expect(session(page).first()).toContainText('without-a-subject.eml');
  await page.getByRole('button', { name: fr.exampleNames.paypal }).click();
  await expect(page.getByTestId('session').locator('[aria-pressed="true"]')).toHaveCount(0);

  await session(page).nth(1).click();
  await expect(subject(page)).toHaveText(examples.fr.newsletter.sheet.subject);
  await expect(title(page)).toBeFocused();
  await expect(title(page)).toBeInViewport({ ratio: 1 });
  await expect(session(page)).toHaveCount(2);

  // In memory only.
  const stored = await page.evaluate(async () => [
    localStorage.length,
    sessionStorage.length,
    document.cookie,
    (await indexedDB.databases()).length,
  ]);
  expect(stored).toEqual([0, 0, '', 0]);
  await page.reload();
  await expect(page.locator('html')).toHaveAttribute('data-engine', 'ready', ARRIVES);
  await expect(page.getByTestId('session')).toHaveCount(0);
});

for (const file of notEmails) {
  test(`not an email: ${file.name}`, async ({ page, open }) => {
    await open();
    await openFile(page, file);
    await expectFailure(page, file.reason, file.name);
    // And the page still works.
    await openFile(page, plain('Hello'));
    await expect(subject(page)).toHaveText('Hello');
    await expect(session(page)).toHaveCount(1);
  });
}

test('a file over 25 MB', async ({ page, open }) => {
  await open();
  const content = new Uint8Array(25 * 1024 * 1024 + 1);
  await openFile(page, { name: 'large.eml', content });
  await expectFailure(page, 'too-large', 'large.eml');
});

test('an analysis that never ends', async ({ page, open }) => {
  await pretendWorker(page, null);
  await open();
  await openFile(page, plain('Hello'));
  // Meanwhile, the email before stays, and one line says what happens.
  await expect(status(page)).toHaveText(fr.reading);
  await expect(subject(page)).toHaveText(examples.fr.paypal.sheet.subject);
  await expectFailure(page, 'timeout', 'Hello.eml');
  await expect(status(page)).toHaveText(fr.privacy);
});

test('a file that comes before the core waits for it', async ({ page, open }) => {
  // Longer than the time limit of an analysis.
  await page.route('**/assets/worker-*.js', async (route) => {
    await new Promise((done) => setTimeout(done, TIMEOUT_MS + 1_000));
    await route.continue();
  });
  await open();
  await expect(page.locator('html')).not.toHaveAttribute('data-engine');
  await page.locator('input[type="file"]').setInputFiles({
    name: 'early.eml',
    mimeType: '',
    buffer: Buffer.from('Subject: Early'),
  });
  await expect(status(page)).toHaveText(fr.reading);
  await expect(subject(page)).toHaveText('Early');
});

test('a file that cannot be read', async ({ page, open }) => {
  await pretendWorker(page, { type: 'failed', reason: 'unreadable' });
  await open();
  await openFile(page, plain('Hello'));
  await expectFailure(page, 'unreadable', 'Hello.eml');
});

test('a browser that cannot run the core', async ({ page, open }) => {
  await page.route('**/assets/worker-*.js', (route) =>
    route.fulfill({
      contentType: 'text/javascript',
      body: `postMessage({ type: 'failed', reason: 'wasm-unavailable' });`,
    }),
  );
  await open();
  await expect(page.getByRole('button', { name: fr.cannotOpen })).toBeDisabled();
  await expect(status(page)).toHaveText(fr.cannotRead);
  await expect(subject(page)).toHaveText(examples.fr.paypal.sheet.subject);
  await dropFiles(page, [plain('Hello')]);
  await expectFailure(page, 'wasm-unavailable', 'Hello.eml');
  await page.getByRole('button', { name: fr.exampleNames.newsletter }).click();
  await expect(subject(page)).toHaveText(examples.fr.newsletter.sheet.subject);
});

test('a quick file does not say that it is being read', async ({ page, open }) => {
  await open();
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { seen });
    const line = document.querySelector('[role="status"]');
    new MutationObserver(() => seen.push(line?.textContent ?? '')).observe(document.body, {
      subtree: true,
      characterData: true,
      childList: true,
    });
  });
  await openFile(page, plain('Hello'));
  await expect(subject(page)).toHaveText('Hello');
  const seen = await page.evaluate(() => (window as unknown as { seen: string[] }).seen);
  expect(seen.length).toBeGreaterThan(0);
  expect(seen).not.toContain(fr.reading);
});

for (const count of [1, 2]) {
  test(`weak clues only are not called nothing: ${count}`, async ({ page, open }) => {
    await pretendWorker(page, { type: 'done', report: weakClues(count), ms: 1, requests: 0 });
    await open();
    await openFile(page, plain('Hello'));
    await expect(page.getByTestId('verdict')).toHaveAttribute('data-level', 'nothing');
    await expect(title(page).locator('.for-screen-readers')).toHaveText(fr.fewClues.title);
    await expect(page.getByText(fr.fewClues.why(count))).toBeVisible();
    await expect(evidence(page)).toHaveCount(count);
  });
}

test('what the sheet says about an unusual email', async ({ page, open }) => {
  await open();
  const front = page.locator('.front');
  for (const [file, text] of [
    [emails.empty, fr.empty],
    [emails.onlyImages, fr.onlyImages],
    [emails.noSubject, fr.noSubject],
    [emails.nobody, fr.noSender],
    [emails.cut, fr.cut],
  ] as const) {
    await openFile(page, file);
    await expect(front.getByText(text, { exact: true })).toBeVisible();
  }
});

test('the light shows where a reply goes, and what a file is', async ({ page, open }) => {
  await withoutMotion(page);
  await open();
  await openFile(page, emails.replyAndFiles);
  await expect(evidence(page).first()).toContainText('invoice.pdf.exe');
  await expectLightOn(page, spot(page, 'disguised-file-1'));
  await expect(spot(page, 'disguised-file-1')).toHaveText('en fait un programme .exe');
  await evidence(page).filter({ hasText: 'camille.rey.atelier@post.example' }).click();
  await expectLightOn(page, spot(page, 'reply-elsewhere-1'));
  await expect(spot(page, 'reply-elsewhere-1')).toContainText(fr.replyGoesTo);
  await expectNoViolation(page, 'reply and files');
  for (const width of [320, 390, 900, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    expect(await textsOutside(page), `${width} px`).toEqual([]);
  }
});

test('without a network, the page says so and still reads', async ({ page, open, context }) => {
  await open();
  await expect(page.locator('html')).toHaveAttribute('data-engine', 'ready', ARRIVES);
  await context.setOffline(true);
  await expect(status(page)).toHaveText(fr.offline);
  await openFile(page, plain('Offline'));
  await expect(subject(page)).toHaveText('Offline');
  await context.setOffline(false);
  await expect(status(page)).toHaveText(fr.privacy);
});

test('everything works with the keyboard', async ({ page, open, browserName }) => {
  await open();
  await dropFiles(page, [plain('One'), plain('Two')]);
  await expect(session(page)).toHaveCount(2);
  // On a Mac, Safari only stops at buttons with Alt.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const press = async (key: string, target: ReturnType<typeof session>) => {
    for (let presses = 0; presses < 30; presses++) {
      if (await target.evaluate((element) => element === document.activeElement)) break;
      await page.keyboard.press(tab);
    }
    await expect(target).toBeFocused();
    await page.keyboard.press(key);
  };

  const chooser = page.waitForEvent('filechooser');
  await press('Enter', page.getByRole('button', { name: fr.openFile }));
  const { name, content } = plain('Three');
  await (await chooser).setFiles({ name, mimeType: '', buffer: Buffer.from(content) });
  await expect(subject(page)).toHaveText('Three');
  await expect(title(page)).toBeFocused();

  await press('Space', session(page).nth(1));
  await expect(subject(page)).toHaveText('Two');
  await expect(title(page)).toBeFocused();
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true });

  for (const reducedMotion of ['no-preference', 'reduce'] as const) {
    test(`the page goes back up to the verdict, motion: ${reducedMotion}`, async ({
      page,
      open,
    }) => {
      await page.emulateMedia({ reducedMotion });
      await open();
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await expect(title(page)).not.toBeInViewport();
      await openFile(page, plain('Hello'));
      await expect(title(page)).toBeInViewport({ ratio: 1 });
      await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
      await openFile(page, { name: 'a.pdf', content: '%PDF' });
      await expect(title(page)).toBeInViewport({ ratio: 1 });
    });
  }
});

/** Opens every state in turn. */
async function eachState(page: Page, lang: Language, check: (state: string) => Promise<void>) {
  const strings = translations[lang];
  for (const [state, file] of Object.entries(emails)) {
    await openFile(page, file);
    // Each file goes to the top of the list.
    await expect(session(page).first()).toHaveAttribute('aria-pressed', 'true');
    await expect(session(page)).toHaveCount(Object.keys(emails).indexOf(state) + 1);
    await check(state);
  }
  for (const file of [notEmails[0], notEmails.at(-1)]) {
    if (!file) continue;
    await openFile(page, { ...file, name: `${'long-name-'.repeat(12)}${file.name}` });
    await expect(title(page)).toHaveText(strings.failure[file.reason].title);
    await check(file.reason);
  }
}

for (const lang of ['fr', 'en'] as const) {
  test(`axe finds nothing in the new states: ${lang}`, async ({ page, open, context }) => {
    await withoutMotion(page);
    await open(`lang=${lang}`);
    await eachState(page, lang, (state) => expectNoViolation(page, state));
    await context.setOffline(true);
    await expect(status(page)).toHaveText(translations[lang].offline);
    await expectNoViolation(page, 'offline');
  });

  for (const reason of ['too-large', 'timeout', 'unreadable', 'wasm-unavailable'] as const) {
    test(`a failure fits and is clean for axe: ${reason}, ${lang}`, async ({ page, open }) => {
      await withoutMotion(page);
      await pretendWorker(page, { type: 'failed', reason });
      await open(`lang=${lang}`);
      await openFile(page, plain('Hello'));
      await expectFailure(page, reason, 'Hello.eml', lang);
      await expectNoViolation(page, reason);
      for (const width of [320, 390, 900, 1440]) {
        await page.setViewportSize({ width, height: 900 });
        expect(await textsOutside(page), `${width} px`).toEqual([]);
      }
    });
  }

  for (const width of [320, 390, 900, 1024, 1200, 1440, 1920]) {
    test(`the new states fit in the width: ${width} px, ${lang}`, async ({ page, open }) => {
      await page.setViewportSize({ width, height: 900 });
      await withoutMotion(page);
      await open(`lang=${lang}`);
      await eachState(page, lang, async (state) => {
        const scrollWidth = await page.evaluate(() => document.documentElement.scrollWidth);
        expect(scrollWidth, state).toBe(width);
        expect(await textsOutside(page), state).toEqual([]);
        // The title stays in its column, which is narrower than the page.
        const { word, column } = await page.evaluate(() => {
          const heading = document.querySelector('.verdict h2');
          const range = document.createRange();
          if (heading) range.selectNodeContents(heading.querySelector('[aria-hidden]') ?? heading);
          return {
            word: range.getBoundingClientRect().right,
            column: document.querySelector('.verdict')?.getBoundingClientRect().right ?? 0,
          };
        });
        expect(word, state).toBeLessThanOrEqual(column);
      });
    });
  }
}
