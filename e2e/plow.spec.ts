import { expect, test } from '@playwright/test';
import { openMain } from './yard';

test('plowing the road out front, with the plow on the truck', async ({ page }) => {
  const picture = async (name: string): Promise<void> => {
    await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
  };
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openMain(page);
  await page.getByRole('button', { name: 'Arcade' }).tap();
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  const plows = storms.getByRole('switch', { name: 'Plow the roads' });
  await expect(plows).toHaveAttribute('aria-checked', 'false');
  await plows.tap();
  await expect(plows).toHaveAttribute('aria-checked', 'true');
  await picture('storms');
  await storms.locator('.card').first().tap();
  await expect(storms).toBeHidden();
  const body = page.locator('body');

  // The truck's out on the road with the blade on it, off to the left of the gate they start in.
  await page.keyboard.down('KeyS');
  await page.waitForFunction(() => Number(document.body.dataset['at']?.split(' ')[1]) >= 13);
  await page.keyboard.up('KeyS');
  await page.keyboard.down('KeyA');
  await page.waitForFunction(() => Number(document.body.dataset['at']?.split(' ')[0]) <= -5);
  await page.keyboard.up('KeyA');
  await page.keyboard.press('KeyE');
  await expect(body).toHaveAttribute('data-main', 'Drift');

  // The blade's by the right thumb, and there's only one other side for it to swing round to.
  const blade = page.locator('#hud .tool');
  const [left, right] = [page.locator('#hud .tip.left'), page.locator('#hud .tip.right')];
  // The round buttons are for thumbs, so they come up with the first touch.
  await page.touchscreen.tap(500, 120);
  await expect(blade).toBeVisible();
  await expect(blade).toHaveText('Drop blade');
  await expect(right).toBeHidden();
  await blade.tap();
  await expect(blade).toHaveText('Lift blade');
  await picture('blade down');
  await left.tap();
  await expect(right).toBeVisible();
  await picture('buttons');
  // None of them is on top of another, or off the screen.
  const size = page.viewportSize() ?? { width: 0, height: 0 };
  const boxes = [];
  for (const button of await page.locator('#hud button.round:visible, #hud .grab:visible').all()) {
    const box = await button.boundingBox();
    if (!box) continue;
    const [x, y, r] = [box.x + box.width / 2, box.y + box.height / 2, box.width / 2];
    expect(Math.min(x - r, y - r)).toBeGreaterThanOrEqual(0);
    expect(x + r).toBeLessThanOrEqual(size.width);
    expect(y + r).toBeLessThanOrEqual(size.height);
    for (const other of boxes) {
      const apart =
        Math.abs(box.x + box.width / 2 - other.x - other.width / 2) >=
          (box.width + other.width) / 2 - 2 ||
        Math.abs(box.y + box.height / 2 - other.y - other.height / 2) >=
          (box.height + other.height) / 2 - 2 ||
        Math.hypot(x - other.x - other.width / 2, y - other.y - other.height / 2) >=
          (box.width + other.width) / 2 - 2;
      expect(apart, JSON.stringify([box, other])).toBe(true);
    }
    boxes.push(box);
  }
  await right.tap();

  await page.keyboard.down('KeyW');
  const from = await body.getAttribute('data-at');
  await page.waitForFunction(
    (was) => {
      const [x = 0, z = 0] = (was ?? '').split(' ').map(Number);
      const [toX = 0, toZ = 0] = (document.body.dataset['at'] ?? '').split(' ').map(Number);
      return Math.hypot(toX - x, toZ - z) > 6;
    },
    from,
    { timeout: 150_000 },
  );
  await page.keyboard.up('KeyW');
  await picture('plowed');
  await page.keyboard.press('KeyQ');
  await expect(blade).toHaveText('Drop blade');
  expect(errors).toEqual([]);
});
