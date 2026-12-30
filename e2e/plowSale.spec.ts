import { expect, type Page, test } from '@playwright/test';
import { openMain } from './yard';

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

test('buying the plow at the Plowed Inn, which puts the loop on the job board', async ({
  page,
}) => {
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
  await expect(board.locator('.news')).toContainText('The old guy at the Plowed Inn');
  await expect(board.locator('.call')).toHaveCount(5);
  await picture(page, 'word of a plow');
  await board.locator('.call').first().tap();
  await expect(board).toBeHidden();
  await page.getByRole('button', { name: 'Map' }).tap();
  const map = page.getByRole('region', { name: 'Map' });
  await map.getByRole('button', { name: /Plowed Inn/ }).tap();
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
  await goes(page, 'KeyW', 7);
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

test('once they have been through the blockade, the loop is a contract with only the road to plow', async ({
  page,
}) => {
  await page.addInitScript(() => {
    if (localStorage.getItem('snow-day-career')) return;
    localStorage.setItem(
      'snow-day-career',
      JSON.stringify({
        ...{ version: 1, day: 8, money: 40, worked: [], plow: true, opened: true },
        ...{ tools: ['red', 'pusher', 'brush', 'steel', 'salt'], rides: ['truck'] },
      }),
    );
  });
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = page.getByRole('region', { name: 'Job board' });
  const loop = board.locator('.call').filter({ hasText: 'Contract' });
  await expect(loop).toHaveCount(1);
  await expect(loop).toContainText('Folks on the loop');
  await loop.tap();
  await expect(board).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Drift');
  await expect(page.getByRole('button', { name: /^Clipboard: The loop/ })).toBeVisible();
  await picture(page, 'the way in is open');
});

test('the loop is a job on the board once the plow is theirs', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openMain(page, '/?with=plow');
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = page.getByRole('region', { name: 'Job board' });
  const calls = board.locator('.call');
  const loop = calls.filter({ hasText: 'Folks on the loop' });
  await expect(loop).toHaveCount(1);
  await expect
    .poll(() => loop.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  // However many have called, they're side by side.
  const tops = await calls.evaluateAll((all) =>
    all.map((el) => Math.round(el.getBoundingClientRect().top)),
  );
  expect(new Set(tops).size).toBe(1);
  await picture(page, 'who wants plowing out');
  await loop.tap();
  await expect(board).toBeHidden();
  // Straight to the wheel, at the pile, with the blade down.
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Drift');
  await expect(page.locator('#hud .tool')).toHaveText('Lift blade');
  await expect(page.getByRole('button', { name: /^Clipboard: Blockade/ })).toBeVisible();
  await picture(page, 'at the pile');
  // Walking off without having done a thing costs nothing, and they're still waiting.
  await page.getByRole('button', { name: 'Settings' }).tap();
  await page.getByRole('button', { name: 'Job board' }).last().tap();
  await expect(loop).toHaveCount(1);
  expect(errors).toEqual([]);
});
