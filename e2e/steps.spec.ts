import { expect, test, type Page } from '@playwright/test';
import { holdDown, logPicture } from './yard';

/** Starts at the top of somebody's steps, facing down them, by the link that does. */
async function atTheTop(page: Page, house: string): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
  });
  await page.goto(house === 'steps' ? '/?steps' : `/?steps=${house}`);
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-view', 'ready');
  await expect(body).toHaveAttribute('data-yard', house);
  await expect(page.getByRole('region', { name: 'Main screen' })).toBeHidden();
  // There's a step in front of them with snow on it, so the big button pushes.
  await expect(body).toHaveAttribute('data-main', 'Push');
  return errors;
}

test('clears the steps from the top: by thumb, and then all the way down by key', async ({
  page,
}) => {
  const errors = await atTheTop(page, 'steps');
  const body = page.locator('body');
  const tip = page.locator('#hud .hint');
  await expect(tip).toContainText('On steps, start at the top and push down');
  // One tap does a whole step, and there's nothing on the blade to let go of after it.
  await holdDown(page, page.locator('#hud .main'), () => page.waitForTimeout(300));
  await page.waitForTimeout(3000);
  await expect(body).toHaveAttribute('data-main', 'Push');
  await test.info().attach('one step down', {
    body: await page.screenshot({ scale: 'css' }),
    contentType: 'image/png',
  });
  await logPicture(page, 'steps one down');
  await page.keyboard.down('KeyV');
  await page.keyboard.down('KeyW');
  // At the foot of them it's an ordinary shovel again.
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  await page.keyboard.up('KeyW');
  await page.keyboard.up('KeyV');
  await expect(tip).not.toContainText('On steps');
  expect(errors).toEqual([]);
});

test('clears a lane of the big steps with a controller, held all the way down', async ({
  page,
}) => {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { id: 'Pro Controller', mapping: '', index: 0, connected: true, buttons };
    Object.assign(window, { pad: { ...pad, axes: [0, 0, 0, 0] } });
    navigator.getGamepads = () => [(window as unknown as { pad: Gamepad }).pad];
  });
  const errors = await atTheTop(page, 'grange');
  /** ZR held or let go, and the left stick forward or back in the middle. */
  const hold = (on: boolean): Promise<void> =>
    page.evaluate((down) => {
      const { pad } = window as unknown as {
        pad: { buttons: { pressed: boolean; value: number }[]; axes: number[] };
      };
      pad.buttons[7] = { pressed: down, value: down ? 1 : 0 };
      pad.axes[1] = down ? -1 : 0;
    }, on);
  await hold(true);
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Shovel');
  await hold(false);
  await logPicture(page, 'big steps one lane');
  expect(errors).toEqual([]);
});
