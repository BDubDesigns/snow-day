import { expect, test } from '@playwright/test';
import { openYard, scoopAndThrow } from './yard';

test('the yard loads, and holding the big button scoops snow that letting go throws', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('console', (message) => {
    if (message.type() === 'error') errors.push(message.text());
  });
  page.on('pageerror', (error) => errors.push(error.message));

  await openYard(page);
  await expect(page.locator('#app canvas')).toBeVisible();
  await scoopAndThrow(page);
  expect(errors).toEqual([]);
});
