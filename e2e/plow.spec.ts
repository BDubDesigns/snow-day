import { expect, test } from '@playwright/test';
import { openMain } from './yard';

test('plowing the road out front, with the plow on their own car', async ({ page }) => {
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

  // The car's out on the road, off to the left of the gate they start in.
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
  await expect(blade).toHaveText('Drop blade');
  await expect(page.locator('#hud .tip.right')).toBeHidden();
  await blade.tap();
  await expect(blade).toHaveText('Lift blade');
  await picture('blade down');
  await page.locator('#hud .tip.left').tap();
  await expect(page.locator('#hud .tip.right')).toBeVisible();
  await page.locator('#hud .tip.right').tap();
  await picture('buttons');

  await page.keyboard.down('KeyW');
  await expect(body).toHaveAttribute('data-yard', 'brick', { timeout: 90_000 });
  await page.keyboard.up('KeyW');
  await picture('plowed');
  await page.keyboard.press('KeyQ');
  await expect(blade).toHaveText('Drop blade');
  expect(errors).toEqual([]);
});
