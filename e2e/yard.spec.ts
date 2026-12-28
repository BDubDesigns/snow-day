import { expect, test } from '@playwright/test';
import { openYard, scoopAndThrow } from './yard';

test('the yard loads, and holding the big button scoops snow that letting go throws', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    // Google's font server having a bad minute isn't the game's fault, and it plays without.
    if (message.type() === 'error' && !message.location().url.includes('fonts.g'))
      errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await openYard(page);
  await expect(page.locator('#app canvas')).toBeVisible();
  await scoopAndThrow(page);
  expect(errors).toEqual([]);
});

test('the clipboard comes up with a tap, says what the job is, and goes away again', async ({
  page,
}) => {
  await openYard(page);
  const body = page.locator('body');
  await page.getByRole('button', { name: 'Clipboard: Walkway' }).tap();
  // Nothing to sign for yet, so that's all there is to do with it.
  await expect(body).toHaveAttribute('data-main', 'Put away');
  await page.waitForTimeout(500);
  await test
    .info()
    .attach('clipboard', { body: await page.screenshot(), contentType: 'image/png' });
  await page.locator('#hud .main').tap();
  await expect(body).toHaveAttribute('data-main', 'Shovel');
});
