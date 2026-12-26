import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import { translations } from '../src/i18n.ts';
import {
  ARRIVES,
  centre,
  evidence,
  expect,
  expectLightOn,
  light,
  spot,
  test,
  withoutMotion,
} from './screen.ts';

// The main screen, as it is deployed: web/dist, with the headers of vercel.json.

const { fr } = translations;

for (const query of ['lang=fr', 'lang=en', 'light=all']) {
  for (const email of ['paypal', 'colleague', 'newsletter']) {
    test(`axe finds nothing: ${query}, ${email}`, async ({ page, open }) => {
      await withoutMotion(page);
      await open(`${query}&email=${email}`);
      // The truths still fade in.
      await page.evaluate(() =>
        Promise.all(document.getAnimations().map(({ finished }) => finished)).then(() => undefined),
      );
      const { violations } = await new AxeBuilder({ page }).analyze();
      expect(violations.map(({ id, nodes }) => [id, nodes.map(({ html }) => html)])).toEqual([]);
    });
  }
}

test('nothing leaves while someone uses the page', async ({ page, site, open }) => {
  await open();
  const before = site.requests().length;
  expect(before).toBeGreaterThan(0);

  await evidence(page).nth(1).click();
  await page.keyboard.press('l');
  await page.getByRole('button', { name: fr.exampleNames.newsletter }).click();
  await page.getByRole('button', { name: 'EN', exact: true }).click();
  await page.locator('.front .image').click();
  await page.locator('input[type="file"]').setInputFiles({
    name: 'test.eml',
    mimeType: 'message/rfc822',
    buffer: Buffer.from('Subject: test'),
  });
  await expect(page.getByText(translations.en.notYet)).toBeVisible();
  await page.waitForTimeout(500);

  expect(site.requests().slice(before)).toEqual([]);
});

test('the key L lights everything, and not with Ctrl', async ({ page, open }) => {
  await open();
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-light', 'lamp');
  await page.keyboard.press('l');
  await expect(html).toHaveAttribute('data-light', 'all');
  await expect(page.getByRole('button', { name: fr.layFlat })).toBeVisible();
  await page.keyboard.press('Alt+l');
  await expect(html).toHaveAttribute('data-light', 'all');
  await page.keyboard.press('l');
  await expect(html).toHaveAttribute('data-light', 'lamp');
});

test('the sun rests on the main evidence, then goes where you click', async ({ page, open }) => {
  await open();
  await expectLightOn(page, spot(page, 'sender'));
  await evidence(page).nth(1).click();
  await expectLightOn(page, spot(page, 'link'));
  await evidence(page).nth(2).click();
  await expectLightOn(page, spot(page, 'deadline'));
});

test('without evidence, the sun rests on the sender', async ({ page, open }) => {
  await open('email=colleague');
  await expectLightOn(page, page.locator('.front .truth'));
  await expect(page.getByText(fr.noEvidence)).toBeVisible();
});

test('the light follows the mouse, then goes back', async ({ page, open, isMobile }) => {
  test.skip(isMobile);
  await open();
  const sheet = await page.getByTestId('sheet').boundingBox();
  if (!sheet) throw new Error('No sheet');
  // In steps, like a hand: the lamp ignores a mouse that has not moved yet.
  await page.mouse.move(sheet.x + 400, sheet.y + 300, { steps: 3 });
  await expect(async () => {
    const { x, y } = await centre(light(page));
    expect(Math.hypot(x - sheet.x - 400, y - sheet.y - 300)).toBeLessThan(2);
  }).toPass(ARRIVES);
  await page.mouse.move(sheet.x + sheet.width + 40, sheet.y + 300);
  await expectLightOn(page, spot(page, 'sender'));
});

test('a passage marks its evidence in the list', async ({ page, open }) => {
  await open();
  await page.locator('.front').getByRole('button', { name: 'sous 24 heures' }).click();
  await expect(evidence(page).nth(2)).toHaveAttribute('aria-pressed', 'true');
  await expect(evidence(page).nth(0)).toHaveAttribute('aria-pressed', 'false');
});

test('everything works with the keyboard', async ({ page, open, browserName }) => {
  await open();
  // On a Mac, Safari only stops at buttons with Alt.
  const tab = browserName === 'webkit' ? 'Alt+Tab' : 'Tab';
  const link = evidence(page).nth(1);
  for (let presses = 0; presses < 30; presses++) {
    await page.keyboard.press(tab);
    if (await link.evaluate((element) => element === document.activeElement)) break;
  }
  await expect(link).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(link).toHaveAttribute('aria-pressed', 'true');
  await expectLightOn(page, spot(page, 'link'));

  await page.getByRole('button', { name: fr.moveSun }).focus();
  const before = await centre(light(page));
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowDown');
  await expect(async () => {
    const after = await centre(light(page));
    expect(after.x - before.x).toBeCloseTo(24, -0.5);
    expect(after.y - before.y).toBeCloseTo(24, -0.5);
  }).toPass(ARRIVES);
});

test.describe('on a phone', () => {
  test.use({ viewport: { width: 390, height: 760 }, hasTouch: true });

  test('the handle takes the light to the far corner', async ({ page, open, browserName }) => {
    await open();
    const handle = page.getByRole('button', { name: fr.moveSun });
    await expectLightOn(page, spot(page, 'sender'));
    const from = await centre(handle);
    const sheet = await page.getByTestId('sheet').boundingBox();
    if (!sheet) throw new Error('No sheet');
    const to = { x: sheet.x + sheet.width - 8, y: from.y + 60 };

    const expectLightAtTheEdge = () =>
      expect(async () => {
        const { x } = await centre(light(page));
        expect(Math.abs(x - sheet.x - sheet.width)).toBeLessThan(2);
      }).toPass(ARRIVES);

    if (browserName === 'chromium') {
      const devtools = await page.context().newCDPSession(page);
      const touch = (
        type: 'touchStart' | 'touchMove' | 'touchEnd',
        points: { x: number; y: number }[],
      ) => devtools.send('Input.dispatchTouchEvent', { type, touchPoints: points });
      await touch('touchStart', [from]);
      for (const step of [0.25, 0.5, 0.75, 1]) {
        const x = from.x + (to.x - from.x) * step;
        await touch('touchMove', [{ x, y: from.y + (to.y - from.y) * step }]);
      }
      await expectLightAtTheEdge();
      await touch('touchEnd', []);
      // The handle changed side, so it is still on the screen.
      await expect(async () => {
        const { x } = await centre(handle);
        expect(x).toBeLessThan(sheet.x + sheet.width - 28);
      }).toPass(ARRIVES);
    } else {
      // Playwright cannot drag a finger here. The mouse sends the same pointer events.
      await handle.focus();
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(to.x, to.y, { steps: 4 });
      // Once released, a mouse leads the light again, so look before.
      await expectLightAtTheEdge();
      await page.mouse.up();
    }

    expect(await page.evaluate(() => scrollY)).toBe(0);
  });

  test('a tap moves the light', async ({ page, open }) => {
    await open();
    const target = page.locator('.front .subject');
    const box = await target.boundingBox();
    if (!box) throw new Error('No subject');
    await page.touchscreen.tap(box.x + 20, box.y + 10);
    await expect(async () => {
      const { x, y } = await centre(light(page));
      expect(Math.hypot(x - box.x - 20, y - box.y - 10)).toBeLessThan(2);
    }).toPass(ARRIVES);
  });

  test('the verdict and the first truth need no scrolling', async ({ page, open }) => {
    for (const lang of ['fr', 'en']) {
      await open(`lang=${lang}`);
      const truth = await spot(page, 'sender').boundingBox();
      const button = await page.locator('.light-button').boundingBox();
      if (!truth || !button) throw new Error('Missing');
      expect(truth.y + truth.height).toBeLessThan(button.y);
    }
  });

  test('a finger that moved is not a tap', async ({ page, open }) => {
    await open();
    await page.getByTestId('sheet').evaluate((sheet) => {
      const { x, y } = sheet.getBoundingClientRect();
      const send = (type: string, clientY: number) =>
        sheet.dispatchEvent(
          new PointerEvent(type, {
            pointerType: 'touch',
            clientX: x + 300,
            clientY,
            bubbles: true,
          }),
        );
      send('pointerdown', y + 300);
      send('pointerup', y + 100);
    });
    await page.waitForTimeout(500);
    await expectLightOn(page, spot(page, 'sender'));
  });

  test('the light button stays with the sheet, and never covers the envelope', async ({
    page,
    open,
  }) => {
    await open();
    const button = page.locator('.light-button');
    await expect(button).toBeInViewport({ ratio: 1 });
    await page.evaluate(() => scrollTo(0, document.documentElement.scrollHeight));
    await expect(page.getByTestId('envelope')).toBeInViewport();
    await expect(button).not.toBeInViewport();
  });

  test('a choice in the list brings its passage into view', async ({ page, open }) => {
    await open();
    await evidence(page).nth(3).tap();
    await expect(spot(page, 'image')).toBeInViewport();
    await expectLightOn(page, spot(page, 'image'));
  });
});

/** The texts that go over the right edge. overflow-x: clip hides them, so scrollWidth is not enough. */
const textsOutside = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll('h1, h2, p, code, button:not(.handle)')]
      .filter((element) => !element.closest('.lit, .for-screen-readers'))
      .filter((element) => element.getBoundingClientRect().right > innerWidth)
      .map((element) => element.textContent),
  );

// Safari runs the script of the page before the stylesheet has arrived. The other browsers wait.
test('a stylesheet that arrives late breaks nothing', async ({ page, open }) => {
  await page.route('**/*.css', async (route) => {
    await new Promise((done) => setTimeout(done, 1000));
    await route.continue();
  });
  await open('email=paypal');
  await expect(page.locator('.verdict h2')).toBeVisible();
});

for (const width of [320, 390, 900, 1024, 1200, 1280, 1440, 1920]) {
  for (const lang of ['fr', 'en']) {
    test(`everything fits in the width: ${width} px, ${lang}`, async ({ page, open }) => {
      await page.setViewportSize({ width, height: 900 });
      await withoutMotion(page);
      for (const email of ['paypal', 'colleague', 'newsletter']) {
        await open(`lang=${lang}&email=${email}`);
        await expect(page.locator('html')).toHaveAttribute('lang', lang);
        expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
        expect(await textsOutside(page)).toEqual([]);

        const { title, column, word, sign, header } = await page.evaluate(() => {
          const box = (selector: string) => {
            const element = document.querySelector(selector);
            if (!element) throw new Error(`No ${selector}`);
            const range = document.createRange();
            range.selectNodeContents(element);
            const { left, right, bottom } = range.getBoundingClientRect();
            return { left, right, bottom };
          };
          return {
            title: box('.verdict h2 > [aria-hidden]'),
            column: document.querySelector('.verdict')?.getBoundingClientRect().right ?? 0,
            word: box('.last-word'),
            sign: document.querySelector('.last-word .sign')?.getBoundingClientRect().bottom ?? 0,
            // On a smaller screen, the lead is one hidden pixel.
            header: ['.header h1', '.lead', '.examples', '.languages']
              .filter((selector) => (document.querySelector(selector)?.clientWidth ?? 0) > 1)
              .map(box),
          };
        });
        expect(title.right, 'the title stays in its column').toBeLessThanOrEqual(column);
        expect(sign, 'the sign is on the line of the last word').toBeLessThan(word.bottom);
        if (width < 900) continue;
        for (const [i, { left }] of header.entries()) {
          const before = header[i - 1];
          if (before) expect(left, 'the header has no collision').toBeGreaterThan(before.right + 8);
        }
      }
    });
  }
}

test('everything fits in 1440 x 900, with room for the reflection', async ({ page, open }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await withoutMotion(page);
  for (const lang of ['fr', 'en'] as const) {
    for (const email of ['paypal', 'colleague', 'newsletter']) {
      await open(`lang=${lang}&email=${email}`);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      const name = `${lang}, ${email}`;
      expect(await page.evaluate(() => document.documentElement.scrollHeight), name).toBe(900);
      const sheet = await page.getByTestId('sheet').boundingBox();
      const envelope = await page.getByTestId('envelope').boundingBox();
      if (!sheet || !envelope) throw new Error('Missing');
      expect(envelope.y - sheet.y - sheet.height, name).toBeGreaterThanOrEqual(70);
      expect(envelope.y + envelope.height, name).toBe(900);
    }
  }
});

test('a dropped file is not opened', async ({ page, open }) => {
  await open();
  const address = page.url();
  const dataTransfer = await page.evaluateHandle(() => {
    const data = new DataTransfer();
    data.items.add(new File(['Subject: test'], 'test.eml'));
    return data;
  });
  await page.dispatchEvent('h2', 'dragover', { dataTransfer });
  await expect(page.getByRole('button', { name: fr.dropHere })).toBeVisible();
  await page.dispatchEvent('h2', 'drop', { dataTransfer });
  await expect(page.getByRole('status')).toHaveText(fr.notYet);
  await expect(page.getByRole('button', { name: fr.openFile })).toBeVisible();
  expect(page.url()).toBe(address);
});

for (const [width, height] of [
  [1440, 900],
  [390, 760],
] as const) {
  for (const lang of ['fr', 'en']) {
    test(`at rest, the light shows the whole truth: ${width} px, ${lang}`, async ({
      page,
      open,
    }) => {
      await page.setViewportSize({ width, height });
      await withoutMotion(page);
      for (const [email, main] of [
        ['paypal', 'sender'],
        ['newsletter', 'link'],
      ] as const) {
        await open(`lang=${lang}&email=${email}`);
        await expectLightOn(page, spot(page, main));
        const truth = await spot(page, main).boundingBox();
        const disc = await light(page).evaluate((hole) => ({
          radius: hole.getBoundingClientRect().width / 2,
          clear: Number.parseFloat(getComputedStyle(hole).getPropertyValue('--clear')) / 100,
        }));
        if (!truth) throw new Error('No truth');
        const { x, y } = await centre(light(page));
        const farthest = Math.hypot(
          Math.max(x - truth.x, truth.x + truth.width - x),
          Math.max(y - truth.y, truth.y + truth.height - y),
        );
        expect(farthest, email).toBeLessThanOrEqual(disc.radius * disc.clear);
      }
    });
  }
}
