import { expect, test } from '@playwright/test';
import { openYard } from './yard';

test('walking off along the sidewalk goes straight on into the yard next door', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openYard(page);
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-yard', 'short');
  // Next door takes a moment to get ready, and longer with no graphics chip.
  await page.waitForTimeout(8000);
  // They start in the gate facing the house. Back out of it, and next door is off to their left.
  await page.keyboard.down('KeyS');
  await page.waitForFunction(() => Number(document.body.dataset['at']?.split(' ')[1]) >= 10);
  await page.keyboard.up('KeyS');
  await page.keyboard.down('KeyA');
  await expect(body).toHaveAttribute('data-yard', 'brick', { timeout: 60_000 });
  await page.keyboard.up('KeyA');
  expect(errors).toEqual([]);
});
