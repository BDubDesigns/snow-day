import { expect, type Page } from '@playwright/test';

/** Opens the page as a fresh player, and waits for the main screen. */
export async function openMain(page: Page): Promise<void> {
  // Without going full screen on the first touch, so the page keeps its size.
  await page.addInitScript(() => {
    if (!localStorage.getItem('snow-day-settings'))
      localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
  });
  await page.goto('/');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'ready');
  await expect(page.getByRole('region', { name: 'Main screen' })).toBeVisible();
}

/** Into Arcade's yard, by the first card: ordinary fresh snow. */
export async function openYard(page: Page): Promise<void> {
  await openMain(page);
  await page.getByRole('button', { name: 'Arcade' }).tap();
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  await storms.locator('.card').first().tap();
  await expect(storms).toBeHidden();
}

/** A thumb on the big button: holds it until the shovel is up with snow on it, then lets go. */
export async function scoopAndThrow(page: Page): Promise<void> {
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  const button = await page.locator('#hud .main').boundingBox();
  if (!button) throw new Error('The big button is not on the screen');
  const at = { x: button.x + button.width / 2, y: button.y + button.height / 2 };
  const thumb = await page.context().newCDPSession(page);
  await thumb.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  // "Let go" only shows once snow is off the ground.
  await expect(body).toHaveAttribute('data-main', 'Let go');
  await thumb.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(body).toHaveAttribute('data-main', 'Shovel');
}
