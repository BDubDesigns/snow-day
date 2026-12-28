import { expect, test } from '@playwright/test';
import { openYard } from './yard';

test('getting in the car by the road, and driving it to the yard next door', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openYard(page);
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-yard', 'short');
  // Next door takes a moment to get ready, and longer with no graphics chip.
  await page.waitForTimeout(8000);
  // The car's out on the road, off to the left of the gate they start in.
  await page.keyboard.down('KeyS');
  await page.waitForFunction(() => Number(document.body.dataset['at']?.split(' ')[1]) >= 13);
  await page.keyboard.up('KeyS');
  await page.keyboard.down('KeyA');
  await page.waitForFunction(() => Number(document.body.dataset['at']?.split(' ')[0]) <= -5);
  await page.keyboard.up('KeyA');
  await page.keyboard.press('KeyE');
  await expect(body).toHaveAttribute('data-main', 'Drift');
  // It's pointing away from next door, so back it up.
  await page.keyboard.down('KeyS');
  await expect(body).toHaveAttribute('data-yard', 'brick', { timeout: 60_000 });
  await page.keyboard.up('KeyS');
  await expect(body).toHaveAttribute('data-main', 'Drift');
  expect(errors).toEqual([]);
});
