import type { Browser, Page } from '@playwright/test';
import { CSP, headersFor } from '../build/headers.ts';
import { examples } from '../src/examples.ts';
import {
  ARRIVES,
  capture,
  expect,
  expectLightOn,
  light,
  mainOf,
  rankOf,
  spot,
  test,
  withoutMotion,
} from './screen.ts';

// The drawn landscape and paper, and what happens without them.

const scene = (page: Page) => page.locator('html').getAttribute('data-scene');

/** Counts the drawings of both canvases from the start of the page. */
const countDraws = (page: Page) =>
  page.addInitScript(() => {
    const { prototype } = WebGL2RenderingContext;
    const draw = prototype.drawArrays;
    Object.assign(window, { draws: 0 });
    prototype.drawArrays = function (...args) {
      (window as unknown as { draws: number }).draws++;
      draw.apply(this, args);
    };
  });
const draws = (page: Page) => page.evaluate(() => (window as unknown as { draws: number }).draws);

/** Waits until half a second passes without a drawing. */
const expectRest = (page: Page) =>
  expect(async () => {
    const before = await draws(page);
    await page.waitForTimeout(500);
    expect(await draws(page)).toBe(before);
  }).toPass({ timeout: 30_000 });

/** The machines of our CI have no graphics card, and the page would show them the plain version. */
const pretendGraphicsCard = (page: Page) =>
  page.addInitScript(() => {
    const canvas = HTMLCanvasElement.prototype;
    const getContext = canvas.getContext;
    canvas.getContext = function (this: HTMLCanvasElement, type: string, options?: object) {
      const accepted = { ...options, failIfMajorPerformanceCaveat: false };
      return Reflect.apply(getContext, this, [type, accepted]);
    } as typeof getContext;
    const { prototype } = WebGL2RenderingContext;
    const getParameter = prototype.getParameter;
    prototype.getParameter = function (name) {
      const value = getParameter.call(this, name);
      return typeof value === 'string' ? 'A graphics card' : value;
    };
  });
test.beforeEach(({ page }) => pretendGraphicsCard(page));

const withoutWebGL = (page: Page) =>
  page.addInitScript(() => {
    const { prototype } = HTMLCanvasElement;
    const getContext = prototype.getContext;
    prototype.getContext = function (this: HTMLCanvasElement, type: string, ...rest: unknown[]) {
      return type === 'webgl2' ? null : Reflect.apply(getContext, this, [type, ...rest]);
    } as typeof getContext;
  });

const TEXTS = [
  '.header',
  '.verdict h2',
  '.why',
  '.act',
  '.examples',
  '.evidence',
  '.technical',
  '.calculated',
  '.links',
];

/**
 * The highest relative luminance (WCAG 2) of the pixels behind the texts that are on the screen. The
 * texts are hidden first, so only the landscape is left.
 */
async function brightestBehindTexts(page: Page): Promise<number> {
  const boxes = await page.evaluate((selectors) => {
    const found = selectors.flatMap((selector) => [...document.querySelectorAll(selector)]);
    const button = document.querySelector('.light-button');
    for (const element of [...found, button]) {
      if (element instanceof HTMLElement) element.style.visibility = 'hidden';
    }
    return found
      .map((element) => element.getBoundingClientRect())
      .map(({ left, top, right, bottom }) => ({
        x: Math.max(Math.floor(left), 0),
        y: Math.max(Math.floor(top), 0),
        right: Math.min(Math.ceil(right), innerWidth),
        bottom: Math.min(Math.ceil(bottom), innerHeight),
      }))
      .filter(({ x, y, right, bottom }) => right > x && bottom > y);
  }, TEXTS);
  expect(boxes.length).toBeGreaterThan(0);
  const picture = await capture(page);
  return page.evaluate(
    async ([data, areas]) => {
      for (const element of document.querySelectorAll<HTMLElement>('[style]')) {
        element.style.visibility = '';
      }
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      canvas.width = image.width;
      canvas.height = image.height;
      const pen = canvas.getContext('2d');
      if (!pen) throw new Error('No 2D canvas');
      pen.drawImage(image, 0, 0);
      const scale = image.width / innerWidth;
      const linear = Array.from({ length: 256 }, (_, i) =>
        i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4,
      );
      let most = 0;
      for (const { x, y, right, bottom } of areas) {
        const size = [(right - x) * scale, (bottom - y) * scale] as const;
        const { data: rgba } = pen.getImageData(x * scale, y * scale, ...size);
        for (let i = 0; i < rgba.length; i += 4) {
          const [r = 0, g = 0, b = 0] = [0, 1, 2].map((channel) => linear[rgba[i + channel] ?? 0]);
          most = Math.max(most, 0.2126 * r + 0.7152 * g + 0.0722 * b);
        }
      }
      return most;
    },
    [picture, boxes] as const,
  );
}

const CORNERS = {
  'top left': [0, 0],
  'top right': [1, 0],
  'low left': [0, 1],
  'low right': [1, 1],
};

for (const [name, width, height] of [
  ['wide', 1440, 900],
  ['narrow', 390, 760],
] as const) {
  for (const drawn of [true, false]) {
    test.describe(`${name}, ${drawn ? 'with' : 'without'} WebGL`, () => {
      test.use({ viewport: { width, height }, hasTouch: name === 'narrow' });

      test('the landscape stays dark behind the texts', async ({ page, open }) => {
        await withoutMotion(page);
        if (!drawn) await withoutWebGL(page);
        await open();
        const sheet = page.getByTestId('sheet');

        const check = async (where: string) => {
          for (const end of [0, 1]) {
            await page.evaluate((to) => scrollTo(0, to * document.body.scrollHeight), end);
            await page.waitForTimeout(300);
            const most = await brightestBehindTexts(page);
            expect
              .soft(most, `${where}, ${end ? 'end' : 'start'} of the page`)
              .toBeLessThanOrEqual(0.11);
          }
        };

        for (const [corner, [right = 0, down = 0]] of Object.entries(CORNERS)) {
          // The corner in the middle of the window, away from the floating button.
          await sheet.evaluate((element, share) => {
            const box = element.getBoundingClientRect();
            scrollBy(0, box.y + box.height * share - innerHeight / 2);
          }, down);
          const box = await sheet.boundingBox();
          if (!box) throw new Error('No sheet');
          const x = box.x + 2 + right * (box.width - 4);
          const y = box.y + 2 + down * (box.height - 4);
          if (name === 'narrow') await page.touchscreen.tap(x, y);
          else {
            await page.mouse.move(x + 9, y + 9);
            await page.mouse.move(x, y, { steps: 2 });
          }
          await check(corner);
        }
        await page.keyboard.press('l');
        await check('everything lit');
      });
    });
  }
}

for (const width of [390, 1440]) {
  test(`behind a page, the sun is up and the header stays readable: ${width} px`, async ({
    page,
    open,
  }) => {
    await page.setViewportSize({ width, height: 900 });
    await withoutMotion(page);
    // The page opens here, so the sheet of the email never had a size.
    await open('', '#method');
    await page.waitForTimeout(500);
    expect(await brightestBehindTexts(page)).toBeLessThanOrEqual(0.11);
    // Beside the page, on the horizon: the dawn, or the painted sky.
    const leaf = await page.getByTestId('page').boundingBox();
    expect(leaf?.x).toBeGreaterThan(0);
    const picture = await capture(page);
    const brightest = await page.evaluate(
      async ([data, width]) => {
        const image = new Image();
        image.src = `data:image/png;base64,${data}`;
        await image.decode();
        const canvas = document.createElement('canvas');
        const pen = canvas.getContext('2d');
        if (!pen) throw new Error('No 2D canvas');
        pen.drawImage(image, 0, -380);
        const { data: rgba } = pen.getImageData(0, 0, width, 60);
        return Math.max(...rgba.filter((_, i) => i % 4 === 0));
      },
      [picture, Math.floor(leaf?.x ?? 0)] as const,
    );
    expect(brightest).toBeGreaterThan((await scene(page)) === 'webgl' ? 120 : 20);
  });
}

test('the lake shows between the sheet and the envelope', async ({ page, open }) => {
  await withoutMotion(page);
  await open();
  const sheet = await page.getByTestId('sheet').boundingBox();
  const envelope = await page.getByTestId('envelope').boundingBox();
  if (!sheet || !envelope) throw new Error('No sheet or no envelope');
  await page.waitForTimeout(500);
  const picture = await capture(page);
  // A Chromium without a graphics card once left it black.
  const darkest = await page.evaluate(
    async ([data, x, y]) => {
      const image = new Image();
      image.src = `data:image/png;base64,${data}`;
      await image.decode();
      const canvas = document.createElement('canvas');
      const pen = canvas.getContext('2d');
      if (!pen) throw new Error('No 2D canvas');
      pen.drawImage(image, -x, -y);
      const { data: rgba } = pen.getImageData(0, 0, 60, 30);
      const blues = Array.from({ length: rgba.length / 4 }, (_, i) => rgba[i * 4 + 2] ?? 0);
      return Math.min(...blues);
    },
    [picture, sheet.x + 20, envelope.y - 34] as const,
  );
  expect(darkest).toBeGreaterThan(40);
});

test('at rest, the page draws nothing', async ({ page, open }) => {
  await countDraws(page);
  await open();
  test.skip((await scene(page)) !== 'webgl', 'This browser has no WebGL2');
  await expectRest(page);
  const before = await draws(page);
  expect(before).toBeGreaterThan(0);
  await page.waitForTimeout(1_000);
  expect(await draws(page)).toBe(before);

  // And it wakes up.
  await page.getByTestId('evidence').getByRole('button').nth(rankOf('link-to-ip')).click();
  await expectLightOn(page, spot(page, 'link-to-ip-1'));
  expect(await draws(page)).toBeGreaterThan(before);
  await expectRest(page);
});

test('without WebGL2, the screen still says everything', async ({ page, open }) => {
  await withoutWebGL(page);
  await open();
  expect(await scene(page)).toBe('css');
  await expect(page.getByRole('heading', { name: 'Ne clique pas.' })).toBeVisible();
  await expect(page.getByTestId('evidence').getByRole('button')).toHaveCount(
    examples.fr.paypal.evidence.length,
  );
  await expectLightOn(page, spot(page, mainOf('paypal')));
  await expect(page.locator('.lit .truth').first()).toBeVisible();
  await page.keyboard.press('l');
  await expect(page.locator('html')).toHaveAttribute('data-light', 'all');
});

test('a lost graphics card comes back', async ({ page, open }) => {
  await countDraws(page);
  await open();
  test.skip((await scene(page)) !== 'webgl', 'This browser has no WebGL2');
  for (const canvas of ['.world', '.paper']) {
    const card = await page.locator(canvas).evaluateHandle((element) => {
      const context = (element as HTMLCanvasElement).getContext('webgl2');
      return context?.getExtension('WEBGL_lose_context');
    });
    await card.evaluate((extension) => extension?.loseContext());
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'css');
    const before = await draws(page);
    await card.evaluate((extension) => extension?.restoreContext());
    await expect(page.locator('html')).toHaveAttribute('data-scene', 'webgl');
    await expect.poll(() => draws(page)).toBeGreaterThan(before);
  }
});

/** Every value of data-sun, in order. */
const recordSun = (page: Page) =>
  page.addInitScript(() => {
    const seen: (string | undefined)[] = [];
    Object.assign(window, { seenSun: seen });
    new MutationObserver(() => seen.push(document.documentElement.dataset.sun)).observe(document, {
      subtree: true,
      attributeFilter: ['data-sun'],
    });
  });
const seenSun = (page: Page) =>
  page.evaluate(() => (window as unknown as { seenSun: string[] }).seenSun);

test('the sun rises once', async ({ page, open }) => {
  await recordSun(page);
  await open();
  await page.getByRole('button', { name: 'Le colis' }).click();
  await expectLightOn(page, spot(page, mainOf('parcel')));
  expect(await seenSun(page)).toEqual(['rising', 'up']);
});

test('with reduced motion, the sun is already up', async ({ page, open }) => {
  await withoutMotion(page);
  await recordSun(page);
  await open();
  expect(await seenSun(page)).toEqual(['up']);
  await expect(light(page)).toHaveCSS('opacity', '1');
});

test('any gesture finishes the sunrise', async ({ page, site }) => {
  const html = page.locator('html');
  for (const gesture of ['wheel', 'keydown', 'pointerdown', 'touchstart']) {
    // The clock of the page does not move, so the sunrise cannot end by itself.
    await page.clock.install({ time: 0 });
    await page.clock.pauseAt(1_000);
    await page.goto(`http://127.0.0.1:${site.port}/?lang=fr`);
    await expect(html).toHaveAttribute('data-sun', 'rising');
    await page.evaluate((type) => window.dispatchEvent(new Event(type)), gesture);
    await expect(html).toHaveAttribute('data-sun', 'up');
  }
});

for (const width of [390, 1440]) {
  test(`a hostile domain breaks nothing: ${width} px`, async ({ page, open }) => {
    await page.setViewportSize({ width, height: 900 });
    const hostile = `\u202E\u2066${'long-'.repeat(48)}\u05D0\u05D1.example`;
    // The reports of the examples are in the script, so its hash changes too.
    await page.route(/\/(\?.*)?$/, async (route) => {
      const response = await route.fetch();
      const body = (await response.text()).replaceAll('secure-paypal.example', hostile);
      const headers = { ...response.headers(), [CSP.toLowerCase()]: headersFor(body)[CSP] ?? '' };
      await route.fulfill({ body, headers });
    });
    await open();
    await expect(spot(page, mainOf('paypal'))).toContainText('[U+202E][U+2066]long-');
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    const outside = await page.evaluate(
      () =>
        [...document.querySelectorAll('.front *, .evidence *, .verdict *')].filter(
          (element) =>
            !element.closest('.for-screen-readers') &&
            element.getBoundingClientRect().right > innerWidth,
        ).length,
    );
    expect(outside).toBe(0);
    await page.keyboard.press('l');
    await expect(page.locator('html')).toHaveAttribute('data-light', 'all');
  });
}

test.describe('without a graphics card', () => {
  let slow: Browser | undefined;
  test.skip(({ browserName }) => browserName !== 'chromium', 'Only Chromium can be told to');
  test.beforeAll(async ({ playwright }) => {
    slow = await playwright.chromium.launch({
      channel: 'chromium',
      args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
    });
  });
  test.afterAll(() => slow?.close());

  test('the page shows the plain version, and still answers', async ({ site }) => {
    if (!slow) throw new Error('No browser');
    const page = await slow.newPage({ viewport: { width: 1440, height: 900 } });
    await page.addInitScript(() => {
      // The longest time during which the page could not answer.
      let last = performance.now();
      Object.assign(window, { longest: 0 });
      setInterval(() => {
        const now = performance.now();
        const state = window as unknown as { longest: number };
        state.longest = Math.max(state.longest, now - last);
        last = now;
      }, 10);
    });
    await page.goto(`http://127.0.0.1:${site.port}/?lang=fr`);
    await expect(page.locator('html')).toHaveAttribute('data-sun', 'up', ARRIVES);
    expect(await scene(page)).toBe('css');
    // Opening the page is not measured: to answer that it has no graphics card, Chromium first starts
    // its own software renderer, which takes 0.5 to 5 seconds on slow cores. From here on, it is us.
    await page.evaluate(() => Object.assign(window, { longest: 0 }));
    await page.getByTestId('evidence').getByRole('button').nth(rankOf('link-to-ip')).click();
    await expectLightOn(page, spot(page, 'link-to-ip-1'));
    const longest = await page.evaluate(() => (window as unknown as { longest: number }).longest);
    expect(longest).toBeLessThan(500);
    await page.close();
  });
});
