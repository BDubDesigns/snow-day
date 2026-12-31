import { expect, test } from '@playwright/test';
import { openYard } from './yard';

test('holding the button for tools opens the wheel, and letting go takes one', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openYard(page);
  const body = page.locator('body');
  const wheel = page.locator('#hud .wheel');
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  await expect(wheel).not.toHaveClass(/up/);

  // By thumb: hold the small button, slide down and to the left for the brush.
  const button = await page.locator('#hud .tool').boundingBox();
  if (!button) throw new Error('The button for tools is not on the screen');
  const at = { x: button.x + button.width / 2, y: button.y + button.height / 2 };
  const thumb = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove' | 'touchEnd', by?: number): Promise<unknown> =>
    thumb.send('Input.dispatchTouchEvent', {
      type,
      touchPoints: by === undefined ? [] : [{ x: at.x - by, y: at.y + by }],
    });
  await touch('touchStart', 0);
  await expect(body).toHaveAttribute('data-wheel', 'open');
  await expect(wheel).toHaveClass(/up/);
  for (let px = 5; px <= 30; px += 5) {
    await touch('touchMove', px);
    await page.waitForTimeout(30);
  }
  await expect(body).toHaveAttribute('data-wheel', 'brush');
  await expect(wheel.locator('b')).toHaveText('Snow brush');
  await test.info().attach('the wheel, by thumb', {
    body: await page.screenshot({ scale: 'css' }),
    contentType: 'image/png',
  });
  await touch('touchEnd');
  await expect(body).toHaveAttribute('data-main', 'Brush');
  await expect(body).not.toHaveAttribute('data-wheel', /./);

  // By keys: a tap goes back to the shovel, and held it's the wheel. Letting go in the middle changes nothing.
  await page.keyboard.press('KeyQ');
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  await page.keyboard.down('KeyQ');
  await expect(body).toHaveAttribute('data-wheel', 'open');
  await page.keyboard.up('KeyQ');
  await expect(body).not.toHaveAttribute('data-wheel', /./);
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  await page.keyboard.down('KeyQ');
  await page.keyboard.down('ArrowUp');
  await page.keyboard.down('ArrowRight');
  await expect(body).toHaveAttribute('data-wheel', 'pusher');
  await page.keyboard.up('KeyQ');
  await expect(body).toHaveAttribute('data-main', 'Push');
  await page.keyboard.up('ArrowUp');
  await page.keyboard.up('ArrowRight');
  expect(errors).toEqual([]);
});
