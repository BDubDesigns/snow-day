import { expect, test } from '@playwright/test';
import { openYard, placeOn } from './yard';

test('driving to the store, walking in through its doors, and back out to the car', async ({
  page,
}) => {
  const picture = async (name: string): Promise<void> => {
    await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
  };
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // They've driven out there before, so it's on the map to pick.
  await page.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false, been: ['store'] }));
  });
  await openYard(page);
  const body = page.locator('body');
  await expect(page.getByRole('button', { name: 'Map' })).toBeVisible();
  await page.keyboard.press('KeyM');
  const map = page.getByRole('region', { name: 'Map' });
  await placeOn(map, 'Store').tap();
  await map.getByRole('button', { name: 'Fast travel' }).tap();
  await expect(map).toBeHidden();
  await expect(body).toHaveAttribute('data-main', 'Drift');
  await picture('parked');
  // Out of the car, nose in to the front. Round it, over to the right, and on up to the doors. Out here
  // the yard's own metres count up toward the store, and up to the right along it.
  await page.keyboard.press('KeyE');
  await expect(body).not.toHaveAttribute('data-main', 'Drift');
  const walk = async (key: string, axis: 0 | 1, to: number): Promise<void> => {
    await page.keyboard.down(key);
    await page.waitForFunction(
      ([a, least]) => Number(document.body.dataset['at']?.split(' ')[a as number]) >= least,
      [axis, to] as const,
    );
    await page.keyboard.up(key);
  };
  await walk('KeyW', 0, 505);
  await walk('KeyD', 1, -232);
  await picture('at-the-doors');
  const store = page.getByRole('region', { name: 'Store' });
  await expect(store).toBeHidden();
  await page.keyboard.down('KeyW');
  await expect(store).toBeVisible();
  await page.keyboard.up('KeyW');
  // In Arcade it's all theirs, so there's nothing to pay for, and nothing to pay with.
  await expect(store).toContainText('In Arcade, all of it is yours already');
  await expect(store.locator('.purse')).toBeHidden();
  await page.keyboard.down('KeyW');
  // They come in as far to one side of the doors as they walked up to them, so it can slip out of view again on
  // the way past. So what it says is read in the same moment they're looking at it.
  await page.waitForFunction(() => {
    const at = document.querySelector<HTMLElement>('.store[data-at="pusher"]');
    const buy = at?.querySelector<HTMLButtonElement>('.buy');
    return buy?.disabled && buy.textContent.includes('Yours in Arcade');
  });
  await page.keyboard.up('KeyW');
  await picture('inside');
  // The map's for out in the car, and the main screen is out in the yard.
  await page.keyboard.press('KeyM');
  await expect(map).toBeHidden();
  await store.getByRole('button', { name: 'Leave' }).tap();
  await expect(store).toBeHidden();
  await expect(body).toHaveAttribute('data-at', /^50[67] -23[23]$/);
  await picture('back-out');
  // And they can walk off from it, with the doors behind them.
  await page.keyboard.down('KeyW');
  await page.waitForFunction(() => Number(document.body.dataset['at']?.split(' ')[0]) <= 502);
  await page.keyboard.up('KeyW');
  await expect(store).toBeHidden();
  expect(errors).toEqual([]);
});
