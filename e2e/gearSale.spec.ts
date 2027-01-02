import { expect, type Page, test } from '@playwright/test';
import { everywhere, openMain, placeOn, skipDrive } from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

/** Holds a key till they're this far from where they were (m). */
async function goes(page: Page, key: string, metres: number): Promise<void> {
  const from = await page.evaluate(() => document.body.dataset['at']);
  await page.keyboard.down(key);
  await page.waitForFunction(
    ([was, far]) => {
      const [x = 0, z = 0] = (was ?? '').split(' ').map(Number);
      const [a = 0, b = 0] = (document.body.dataset['at'] ?? '').split(' ').map(Number);
      return Math.hypot(a - x, b - z) >= Number(far);
    },
    [from, String(metres)] as const,
    { timeout: 150_000 },
  );
  await page.keyboard.up(key);
}

test('buying the plow at the Plowed Inn, off the lot beside it', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // The truck's theirs, and they've driven by the bar before.
  await page.addInitScript(() => {
    if (localStorage.getItem('snow-day-career')) return;
    localStorage.setItem(
      'snow-day-career',
      JSON.stringify({
        ...{ version: 1, day: 6, money: 515, worked: [] },
        ...{ tools: ['red', 'pusher', 'brush'], rides: ['truck'] },
      }),
    );
    localStorage.setItem('snow-day-settings', JSON.stringify({ been: ['bar'] }));
  });
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = page.getByRole('region', { name: 'Job board' });
  await expect(board.locator('.news')).toContainText('Mr. Larch is selling his old plow');
  await expect(board.locator('.call')).toHaveCount(5);
  await picture(page, 'word of a plow');
  await board.locator('.call').first().tap();
  await expect(board).toBeHidden();
  await page.getByRole('button', { name: 'Map' }).tap();
  const map = page.getByRole('region', { name: 'Map' });
  await placeOn(map, 'Plowed Inn').tap();
  await map.getByRole('button', { name: 'Fast travel' }).tap();
  await expect(map).toBeHidden();
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-main', 'Drift');
  // It's on the lot behind them: back past it, get out, and walk round the front of the truck to it.
  await goes(page, 'KeyS', 18);
  await page.keyboard.down('Space');
  await expect(page.locator('#hud .grab')).toHaveText('Get out', { timeout: 60_000 });
  await page.keyboard.up('Space');
  await page.keyboard.press('KeyE');
  await expect(body).not.toHaveAttribute('data-main', 'Drift');
  // However far back it came to rest, they walk on till they're level with it.
  await page.keyboard.down('KeyW');
  await page.waitForFunction(
    () => Number((document.body.dataset['at'] ?? '').split(' ')[0]) >= -144.8,
    undefined,
    { timeout: 150_000 },
  );
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyD');
  await expect(page.locator('#hud .grab')).toHaveText('For sale: snowplow', { timeout: 60_000 });
  await page.keyboard.up('KeyD');
  await picture(page, 'the plow');
  await page.keyboard.press('KeyE');
  const ask = page.getByRole('region', { name: 'Are you sure?' });
  await expect(ask).toContainText('Snowplow, $500');
  await picture(page, 'for sale');
  await ask.getByRole('button', { name: 'Buy it for $500' }).tap();
  await expect(ask).toBeHidden();
  await expect(page.locator('#hud .toast')).toContainText("It's on your truck!");
  await expect(page.locator('#hud .grab')).not.toHaveText('For sale: snowplow');
  await picture(page, 'sold');
  const saved = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  expect(JSON.parse(saved ?? '{}')).toMatchObject({ money: 15, rides: ['truck'], plow: true });
  expect(errors).toEqual([]);
});

test('the truck blower brings in the drift, and once that is dug out, the road and the big house', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openMain(page, '/?with=thrower');
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = page.getByRole('region', { name: 'Job board' });
  const calls = board.locator('.call');
  const lane = calls.filter({ hasText: 'Rosewater Ln' });
  await expect(lane).toHaveCount(1);
  await expect(lane).toContainText('Bring the truck and its blower');
  await expect(calls.filter({ hasText: 'Mrs. Whitlock' })).toHaveCount(0);
  await expect
    .poll(() => lane.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  // However many have called, they're side by side.
  const tops = await calls.evaluateAll((all) =>
    all.map((el) => Math.round(el.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);
  await picture(page, 'who wants digging out');
  await lane.tap();
  await expect(board).toBeHidden();
  await skipDrive(page);
  // Straight to the wheel, at the drift, with the blower on and down.
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Drift');
  await expect(page.locator('#hud .tool')).toHaveText('Lift blower');
  await expect(page.getByRole('button', { name: /^Clipboard: The drift/ })).toBeVisible();
  await picture(page, 'at the drift');
  // Walking off without having done a thing costs nothing, and they're still waiting.
  await page.getByRole('button', { name: 'Settings' }).tap();
  await page.getByRole('button', { name: 'Pick another job' }).tap();
  await expect(lane).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('past the drift there is the road to plow, and a court to shovel at the big house', async ({
  page,
}) => {
  await page.addInitScript((been) => {
    if (localStorage.getItem('snow-day-career')) return;
    localStorage.setItem(
      'snow-day-career',
      JSON.stringify({
        ...{ version: 1, day: 8, money: 40, worked: [], plow: true, thrower: true, opened: true },
        ...{ tools: ['red', 'pusher', 'brush', 'steel', 'blower', 'salt'], rides: ['truck'], been },
      }),
    );
  }, everywhere);
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = page.getByRole('region', { name: 'Job board' });
  const calls = board.locator('.call');
  await expect(calls.filter({ hasText: 'Rosewater Ln' })).toContainText('Bring the truck and plow');
  await calls.filter({ hasText: 'Mrs. Whitlock' }).tap();
  await expect(board).toBeHidden();
  await skipDrive(page);
  await expect(page.getByRole('button', { name: /^Clipboard: Front court/ })).toBeVisible();
  await picture(page, 'the front court');
});
