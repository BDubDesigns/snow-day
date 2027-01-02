import { expect, type Page, test } from '@playwright/test';
import { beenAround, getUp, nextFrame, openMain, takeFirstJob } from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

/** Where they are, in the metres of the yard they'd go back to. */
const spot = (page: Page): Promise<number[]> =>
  page.evaluate(() => (document.body.dataset['at'] ?? '').split(' ').map(Number));

/** From the job board through the store and out of its front doors, and over to the truck by the road. */
async function walkToTruck(page: Page): Promise<void> {
  const store = page.getByRole('region', { name: 'Store' });
  await page.getByRole('button', { name: 'Visit the store' }).tap();
  await expect(store).toContainText("There's a truck for sale out front");
  await page.keyboard.down('KeyS');
  await expect(store).toBeHidden();
  await page.keyboard.up('KeyS');
  await expect(page.getByRole('button', { name: 'Go home', exact: true })).toBeVisible();
  await expect.poll(async () => (await spot(page)).length).toBe(2);
  await picture(page, 'out-of-the-doors');
  // It's straight on and a bit to the left.
  const from = await spot(page);
  await page.keyboard.down('KeyW');
  await page.waitForFunction(([x = 0, z = 0]) => {
    const [a = 0, b = 0] = (document.body.dataset['at'] ?? '').split(' ').map(Number);
    return Math.hypot(a - x, b - z) >= 9;
  }, from);
  await page.keyboard.up('KeyW');
  await page.keyboard.down('KeyA');
  await expect(page.locator('#hud .grab')).toHaveText('For sale: old pickup');
  await page.keyboard.up('KeyA');
}

test('finding the truck out by the store, buying it, and it being out front of the next job', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openMain(page, '/?money=1015');
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = page.getByRole('region', { name: 'Job board' });
  await expect(board.locator('.purse')).toContainText('$1,015');
  await walkToTruck(page);
  const ask = page.getByRole('region', { name: 'Are you sure?' });
  await page.keyboard.press('KeyE');
  await expect(ask).toContainText('Old pickup, $1,000');
  await picture(page, 'for-sale');
  // Walking away from it costs nothing.
  await ask.getByRole('button', { name: 'Not today' }).tap();
  await expect(ask).toBeHidden();
  await nextFrame(page);
  await page.keyboard.press('KeyE');
  await ask.getByRole('button', { name: 'Buy it for $1,000' }).tap();
  await expect(ask).toBeHidden();
  // It's theirs, sign gone, and the same button gets them in.
  const body = page.locator('body');
  await expect(page.locator('#hud .grab')).toHaveText('Get in');
  await page.keyboard.press('KeyE');
  await expect(body).toHaveAttribute('data-main', 'Drift');
  await page.waitForTimeout(1500);
  await picture(page, 'behind-the-wheel');
  await page.getByRole('button', { name: 'Go home', exact: true }).tap();
  await expect(board.locator('.purse')).toContainText('$15');
  const saved = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  expect(JSON.parse(saved ?? '{}')).toMatchObject({ money: 15, rides: ['truck'] });
  // With something to drive, there's a map to go places by.
  await takeFirstJob(page);
  await expect(page.getByRole('button', { name: 'Map' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Go home', exact: true })).toBeHidden();
  await picture(page, 'next-job');
  expect(errors).toEqual([]);
});

test('the truck says how much more to save, and the job board is a press away', async ({
  page,
}) => {
  await beenAround(page);
  await openMain(page);
  await getUp(page);
  await walkToTruck(page);
  await page.keyboard.press('KeyE');
  const ask = page.getByRole('region', { name: 'Are you sure?' });
  await expect(ask).toContainText('$1,000 more to go');
  await expect(ask.getByRole('button', { name: /^Buy it/ })).toBeHidden();
  await picture(page, 'too-dear');
  await ask.getByRole('button', { name: 'Keep saving' }).tap();
  await page.getByRole('button', { name: 'Go home', exact: true }).tap();
  await expect(page.getByRole('region', { name: 'Job board' }).locator('.call')).toHaveCount(1);
});
