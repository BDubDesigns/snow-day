import { expect, type Page, test } from '@playwright/test';
import { openMain } from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

const garageOf = (page: Page) => page.getByRole('region', { name: 'Garage' });
const boardOf = (page: Page) => page.getByRole('region', { name: 'Job board' });

/** Holds some keys until something's so. */
async function hold(page: Page, keys: readonly string[], till: () => Promise<void>): Promise<void> {
  for (const key of keys) await page.keyboard.down(key);
  await till();
  for (const key of keys) await page.keyboard.up(key);
}

test('a job that needs something off the wall is packed for in the garage, and home is there halfway through', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openMain(page, '/?with=salt');
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = boardOf(page);
  await expect(board.locator('.call').first()).toContainText('Bring: Steel, Salt');
  await picture(page, 'what-to-bring');
  await board.locator('.call').first().tap();
  const garage = garageOf(page);
  await expect(garage).toBeVisible();
  await expect(garage.locator('.purse')).toContainText('3 of 3');
  await expect(garage.locator('.news')).toContainText('bring the steel shovel and ice melt shaker');
  await picture(page, 'packing');
  // Picking the job leaves them facing their tools, the way they were.
  await hold(page, ['KeyW'], async () => {
    await expect(garage).toHaveAttribute('data-at', /red|pusher|steel|brush|salt/);
  });
  // Up close it's all about that one tool, so back to where they were.
  await hold(page, ['KeyS'], async () => {
    await expect(garage).toHaveAttribute('data-at', '');
  });
  // There's no room for another till something comes out, and a shovel always comes along.
  const peg = (name: string) => garage.locator('.pegs').getByRole('button', { name });
  await peg('Ice melt shaker').tap();
  await expect(garage.locator('.news')).toContainText('The trunk is full');
  await peg('Steel shovel').tap();
  await expect(garage.locator('.news')).toContainText('One shovel always comes along');
  // One press does all of it.
  await garage.getByRole('button', { name: 'Load what it needs' }).tap();
  await expect(garage).toHaveAttribute('data-load', /steel.*salt/);
  await page.waitForTimeout(1500);
  await picture(page, 'packed');
  await garage.getByRole('button', { name: 'Head out' }).tap();
  await expect(garage).toBeHidden();
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  await picture(page, 'at-the-job');
  // Home for something else, and back to the same spot.
  const at = await body.getAttribute('data-at');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await page.getByRole('button', { name: 'Go home for a tool' }).tap();
  await expect(garage).toBeVisible();
  await peg('Ice melt shaker').tap();
  await peg('Snow brush').tap();
  await expect(garage).toHaveAttribute('data-load', /brush/);
  await garage.locator('.out').tap();
  await expect(garage).toBeHidden();
  await expect(body).toHaveAttribute('data-at', at ?? '');
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  // It's kept.
  const saved = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  expect((JSON.parse(saved ?? '{}') as { load: string[] }).load).toContain('brush');
  expect(errors).toEqual([]);
});

test('a morning at home: up to the tools, out by the big door, and back in again', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
  });
  await page.goto('/?home&with=brush');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'ready');
  const garage = garageOf(page);
  await expect(garage).toBeVisible();
  await expect(garage).toContainText('Good morning!');
  await expect(garage.getByRole('button', { name: 'See who called' })).toBeVisible();
  await picture(page, 'morning');
  // Up to the wall. What's on the way there depends on how fast this machine is, but it's one of the tools.
  await hold(page, ['KeyW'], async () => {
    await expect(garage).toHaveAttribute('data-at', /red|pusher|steel|brush|salt/);
  });
  await picture(page, 'at-the-wall');
  // Left and on together goes straight out by the door from where they started, so back there first.
  await page.reload();
  await expect(garage).toBeVisible();
  await hold(page, ['KeyW', 'KeyA'], async () => {
    await expect(garage).toBeHidden();
  });
  await expect(page.getByRole('button', { name: 'Job board' })).toBeVisible();
  await picture(page, 'driveway');
  // The door's still open behind them.
  await hold(page, ['KeyS'], async () => {
    await expect(garage).toBeVisible();
  });
  await picture(page, 'back-in');
  await garage.locator('.out').tap();
  await expect(garage).toBeHidden();
  await expect(boardOf(page)).toBeHidden();
  expect(errors).toEqual([]);
});
