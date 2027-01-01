import { expect, type Page, test } from '@playwright/test';
import { openMain, openYard, turnTo } from './yard';

interface Sent {
  why: string;
  about: Record<string, unknown>;
  body: {
    build: string;
    events: { type: string }[];
    report: {
      why: string;
      takenAt: string;
      note?: string;
      error?: { message: string };
      at: Record<string, unknown>;
      rate: { fps: number[] };
      picture?: string;
      small?: string;
    };
  };
}

/** Stands in for the site's own address, so nothing's ever really sent. Returns what came. */
async function pretendSite(page: Page): Promise<Sent[]> {
  const came: Sent[] = [];
  await page.route('**/api/logs', async (route) => {
    const request = route.request();
    const about = JSON.parse(
      decodeURIComponent((await request.headerValue('x-report')) ?? '{}'),
    ) as Record<string, unknown>;
    came.push({ why: String(about['why']), about, body: request.postDataJSON() as Sent['body'] });
    await route.fulfill({ json: { code: 'K7QX', key: 'x' } });
  });
  return came;
}

/** How many different colours there are in a picture, looked at here and there. A blank one has one. */
const coloursIn = (page: Page, url: string): Promise<{ width: number; colours: number }> =>
  page.evaluate(async (src) => {
    const image = new Image();
    image.src = src;
    await image.decode();
    const canvas = document.createElement('canvas');
    canvas.width = image.width;
    canvas.height = image.height;
    const flat = canvas.getContext('2d') as CanvasRenderingContext2D;
    flat.drawImage(image, 0, 0);
    const { data } = flat.getImageData(0, 0, canvas.width, canvas.height);
    const seen = new Set<string>();
    for (let i = 0; i < data.length; i += 4 * 97) seen.add(data.slice(i, i + 3).join());
    return { width: image.width, colours: seen.size };
  }, url);

test('a problem is reported from the yard with a tap, a few words and Send', async ({ page }) => {
  const came = await pretendSite(page);
  await openYard(page);
  const button = page.locator('#hud .problem');
  await test.info().attach('button', { body: await page.screenshot(), contentType: 'image/png' });
  const panel = page.getByRole('region', { name: 'Report a problem' });
  // Called off, so the next has a picture of its own. Straight after, it's only a double tap. All in one go,
  // since a slow machine takes longer over two taps than a double tap lasts.
  const up = await button.evaluate((el: HTMLElement) => {
    const report = document.querySelector('#hud section.report') as HTMLElement;
    const seen: boolean[] = [];
    for (const press of [el, report.querySelector('.never') as HTMLElement, el]) {
      press.click();
      seen.push(!report.hidden);
    }
    return seen;
  });
  expect(up).toEqual([true, false, false]);
  await expect(panel).toBeHidden();
  await page.waitForTimeout(3200);
  const before = await page.evaluate(() => Date.now());
  await button.tap();
  await expect(panel.locator('.shot canvas')).toBeVisible();
  // Small and up at the top: a phone's keyboard comes up over the rest.
  const box = await panel.boundingBox();
  const send = await panel.getByRole('button', { name: 'Send' }).boundingBox();
  const screen = page.viewportSize();
  if (!box || !send || !screen) throw new Error('The panel is not on the screen');
  expect(box.y).toBeLessThan(20);
  expect(box.height).toBeLessThan(screen.height * 0.6);
  expect(send.y + send.height).toBeLessThan(box.y + box.height);
  // Letters that do things in the yard are only letters here.
  await panel.getByRole('textbox').pressSequentially('grumpy map');
  await expect(panel).toBeVisible();
  await test.info().attach('panel', { body: await page.screenshot(), contentType: 'image/png' });
  await panel.getByRole('button', { name: 'Send' }).tap();
  await expect(panel).toBeHidden();
  await expect(page.locator('.report-news')).toHaveText('Report sent. Thanks!');

  // Any that went by itself would be here too, and on this address none may.
  expect(came.map((c) => c.why)).toEqual(['asked']);
  const [{ about, body }] = came as [Sent];
  expect(about).toMatchObject({ note: 'grumpy map', picture: true });
  expect(body.events.map((e) => e.type)).toContain('session.start');
  const { report } = body;
  expect(Date.parse(report.takenAt)).toBeGreaterThanOrEqual(before);
  expect(report).toMatchObject({ note: 'grumpy map', at: { screen: 'yard', mode: 'arcade' } });
  // It really is the yard, and not the blank a browser leaves behind.
  const { width, colours } = await coloursIn(page, report.picture ?? '');
  expect(width).toBeGreaterThan(300);
  expect(colours).toBeGreaterThan(50);
  const small = await coloursIn(page, report.small ?? '');
  expect(small.width).toBeGreaterThan(200);
  expect(report.small?.length).toBeLessThan(7000);
});

test('a report from Settings goes back there, and one called off sends nothing', async ({
  page,
}) => {
  const came = await pretendSite(page);
  await openMain(page);
  await page.getByRole('button', { name: 'Settings' }).tap();
  const settings = page.getByRole('region', { name: 'Settings' });
  await turnTo(page, 'Help');
  await settings.locator('.tell').tap();
  const panel = page.getByRole('region', { name: 'Report a problem' });
  await expect(panel).toBeVisible();
  await expect(settings).toBeHidden();
  await panel.getByRole('button', { name: 'Cancel' }).tap();
  await expect(settings).toBeVisible();
  // Something breaking is only ever reported by itself on a preview, and this isn't one.
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('Made to break by a test');
    });
  });
  await page.waitForTimeout(1500);
  expect(came).toEqual([]);
});

test('on a preview, something breaking is reported by itself, and the screen says so', async ({
  page,
  baseURL,
}) => {
  const preview = 'https://a-test.snow-day-847.pages.dev';
  // The same build, under a preview's address. Nothing leaves this machine.
  await page.route(`${preview}/**`, async (route) => {
    const url = route.request().url().replace(preview, String(baseURL));
    await route.fulfill({ response: await route.fetch({ url }) });
  });
  const came = await pretendSite(page);
  await openMain(page, `${preview}/`);
  await page.evaluate(() => {
    setTimeout(() => {
      throw new Error('Made to break by a test');
    });
  });
  await expect(page.locator('.report-news')).toContainText('Something broke');
  // A slow machine may have reported a stutter of its own.
  const [broke] = came.filter((c) => c.why === 'broke');
  expect(broke?.body.report).toMatchObject({
    error: { message: 'Made to break by a test' },
    at: { screen: 'menu' },
  });
  expect(broke?.body.report.picture).toMatch(/^data:image\/webp;base64,/);
});
