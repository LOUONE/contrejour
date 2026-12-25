import AxeBuilder from '@axe-core/playwright';
import { test as base, expect, type Locator, type Page } from '@playwright/test';
import { type RunningServer, startServer } from '../server/serve.ts';
import { translations } from '../src/i18n.ts';

// The main screen, as it is deployed: web/dist, with the headers of vercel.json.

const { fr } = translations;

/**
 * These tests check where the light goes, not how fast. On the machine of the CI, which has no
 * graphics card, a WebKit that has just started can need 3 seconds for its very first frame.
 */
const ARRIVES = { timeout: 15_000 };

type Fixtures = {
  site: RunningServer;
  /** Opens the screen, in French unless the query says otherwise. Waits until the lamp is on. */
  open: (query?: string) => Promise<void>;
};

const test = base.extend<Fixtures>({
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
      if (message.type() === 'error') errors.push(message.text());
    });
    await use(async (query = '') => {
      // The page takes the first `lang`, so the one of the query wins.
      await page.goto(`http://127.0.0.1:${site.port}/?${query}&lang=fr`);
      if (!query.includes('torch')) {
        await expect(page.locator('html')).toHaveAttribute('data-room', 'night');
      }
      await page.evaluate(() => document.fonts.ready.then(() => undefined));
    });
    expect(errors).toEqual([]);
  },
});

const light = (page: Page) => page.getByTestId('light');
const evidence = (page: Page) => page.getByTestId('evidence').getByRole('button');
/** What the lamp aims at, on the front sheet. */
const spot = (page: Page, id: string) => page.locator(`.front [data-spot="${id}"]`);

async function centre(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('This element is not on the page');
  return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

/** Waits for the end of the movement. Reads both places at once, as the page may be scrolling. */
const expectLightOn = (page: Page, target: Locator) =>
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

for (const query of ['lamp=torch', 'lamp=room', 'light=all']) {
  for (const email of ['paypal', 'colleague', 'newsletter']) {
    test(`axe finds nothing: ${query}, ${email}`, async ({ page, open }) => {
      await page.emulateMedia({ reducedMotion: 'reduce' });
      await open(`${query}&email=${email}`);
      // The room and the lamp still fade.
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
  await open('lamp=torch');
  const html = page.locator('html');
  await expect(html).toHaveAttribute('data-room', 'day');
  await page.keyboard.press('l');
  await expect(html).toHaveAttribute('data-light', 'all');
  await expect(html).toHaveAttribute('data-room', 'night');
  await expect(page.getByRole('button', { name: fr.layFlat })).toBeVisible();
  await page.keyboard.press('Alt+l');
  await expect(html).toHaveAttribute('data-light', 'all');
  await page.keyboard.press('l');
  await expect(html).toHaveAttribute('data-light', 'lamp');
  await expect(html).toHaveAttribute('data-room', 'day');
});

test('the lamp rests on the main evidence, then goes where you click', async ({ page, open }) => {
  await open();
  await expectLightOn(page, spot(page, 'sender'));
  await evidence(page).nth(1).click();
  await expectLightOn(page, spot(page, 'link'));
  await evidence(page).nth(2).click();
  await expectLightOn(page, spot(page, 'deadline'));
});

test('without evidence, the lamp rests on the sender', async ({ page, open }) => {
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

  await page.getByRole('button', { name: fr.moveLamp }).focus();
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
    await open('lamp=torch');
    const handle = page.getByRole('button', { name: fr.moveLamp });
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

  test('the verdict and the truth of the link need no scrolling', async ({ page, open }) => {
    await open();
    const bar = await page.getByTestId('trial-bar').boundingBox();
    const truth = await spot(page, 'link').boundingBox();
    if (!bar || !truth) throw new Error('Missing');
    expect(truth.y + truth.height - bar.height).toBeLessThan(760);
  });

  test('a choice in the list brings its passage into view', async ({ page, open }) => {
    await open();
    await evidence(page).nth(3).tap();
    await expect(spot(page, 'image')).toBeInViewport();
    await expectLightOn(page, spot(page, 'image'));
  });
});

for (const width of [320, 390, 900, 1100]) {
  test(`nothing overflows at ${width} px`, async ({ page, open }) => {
    await page.setViewportSize({ width, height: 760 });
    // The room is then dark at once, which saves time.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    for (const query of ['fonts=press', 'fonts=legible&lang=en', 'fonts=postal&email=newsletter']) {
      await open(query);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
      // overflow-x: clip would hide a text that is too wide, so look at the texts too.
      const outside = await page.evaluate(() =>
        [...document.querySelectorAll('h1, h2, p, code, button:not(.handle), label')]
          .filter((element) => !element.closest('.lit, .for-screen-readers'))
          .filter((element) => element.getBoundingClientRect().right > innerWidth)
          .map((element) => element.textContent),
      );
      expect(outside).toEqual([]);
    }
  });
}

for (const fonts of ['press', 'legible', 'postal']) {
  test(`everything fits in 1440 x 900 with the fonts: ${fonts}`, async ({ page, open }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    for (const lang of ['fr', 'en'] as const) {
      await open(`fonts=${fonts}&lang=${lang}`);
      await expect(page.locator('html')).toHaveAttribute('lang', lang);
      for (const part of ['envelope', 'evidence']) {
        const box = await page.getByTestId(part).boundingBox();
        expect(box && box.y + box.height).toBeLessThanOrEqual(900);
      }
    }
  });
}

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
  for (const lamp of ['torch', 'room']) {
    test(`at rest, the light shows the whole truth: ${lamp}, ${width} px`, async ({
      page,
      open,
    }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion: 'reduce' });
      for (const fonts of ['press', 'legible', 'postal']) {
        for (const [email, main] of [
          ['paypal', 'sender'],
          ['newsletter', 'link'],
        ] as const) {
          await open(`lamp=${lamp}&fonts=${fonts}&email=${email}`);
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
          expect(farthest, `${fonts}, ${email}`).toBeLessThanOrEqual(disc.radius * disc.clear);
        }
      }
    });
  }
}
