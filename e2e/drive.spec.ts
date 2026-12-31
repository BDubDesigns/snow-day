import { expect, test } from '@playwright/test';
import { openYard, placeOn } from './yard';

test('getting in the car by the road, and driving it to the yard next door', async ({ page }) => {
  const picture = async (name: string): Promise<void> => {
    await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
  };
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // With live tuning on, since that's how it's played on a call.
  const sent: { n: number; what: string; value: number; ago: number }[] = [];
  await page.route('**/api/tuning*', async (route) => {
    const after = Number(new URL(route.request().url()).searchParams.get('after'));
    await route.fulfill({ json: { sent: sent.filter((s) => s.n > after) } });
  });
  await page.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false, tuning: true }));
  });
  await openYard(page);
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-yard', 'short');
  await expect(body).toHaveAttribute('data-tuning', 'listening');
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
  // A change from away gets to them behind the wheel.
  sent.push({ n: 1, what: 'drive.pullMps2', value: 20, ago: 1 });
  await page.keyboard.press('KeyL');
  await expect(page.locator('.tune-news')).toContainText('Acceleration: 20 mph/s, was 8.9 mph/s');
  // It's pointing toward next door.
  await page.keyboard.down('KeyW');
  await expect(body).toHaveAttribute('data-yard', 'brick', { timeout: 60_000 });
  await page.keyboard.up('KeyW');
  await expect(body).toHaveAttribute('data-main', 'Drift');
  await picture('driving');

  // They've driven to both of these, and nowhere near the store.
  const map = page.getByRole('region', { name: 'Map' });
  await page.keyboard.press('KeyM');
  await expect(map).toBeVisible();
  await expect(placeOn(map, 'Store')).not.toHaveClass(/known/);
  await picture('map');
  // All of it fits, with nothing to scroll.
  const over = await map.evaluate((el) => [
    el.scrollHeight - el.clientHeight,
    el.scrollWidth - el.clientWidth,
  ]);
  expect(Math.max(...over)).toBeLessThanOrEqual(1);
  await placeOn(map, 'Hedge walk').tap();
  await map.getByRole('button', { name: 'Fast travel' }).tap();
  await expect(map).toBeHidden();
  await expect(body).toHaveAttribute('data-yard', 'short');
  await expect(body).toHaveAttribute('data-main', 'Drift');
  expect(errors).toEqual([]);
});
