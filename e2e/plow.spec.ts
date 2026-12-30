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

test('the truck blower in the drift, picked with a link', async ({ page }) => {
  const picture = async (name: string): Promise<void> => {
    await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
  };
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openMain(page, '/?route=drift');
  await page.getByRole('button', { name: 'Arcade' }).tap();
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  const roads = storms.getByRole('group', { name: 'Or a road job' });
  const [none, drift] = [
    roads.getByRole('button', { name: 'None' }),
    roads.getByRole('button', { name: 'The drift' }),
  ];
  await expect(drift).toHaveAttribute('aria-pressed', 'true');
  // There's no yard to pick or walk to be icy, and the town has plowed everything else.
  const extras = [
    storms.getByRole('button', { name: 'Town hall' }),
    storms.getByRole('switch', { name: 'Icy patch' }),
    storms.getByRole('switch', { name: 'Plow the roads' }),
  ];
  for (const el of extras) await expect(el).toBeHidden();
  await picture('the drift picked');
  await none.tap();
  await expect(none).toHaveAttribute('aria-pressed', 'true');
  for (const el of extras) await expect(el).toBeVisible();
  // The switches and the roads fit in one row, and the whole panel's on the screen.
  const middle = (el: Element): number => {
    const { top, bottom } = el.getBoundingClientRect();
    return Math.round((top + bottom) / 2);
  };
  const heights = await Promise.all([...extras.slice(1), roads].map((el) => el.evaluate(middle)));
  expect(Math.max(...heights) - Math.min(...heights)).toBeLessThan(3);
  const all = await storms.boundingBox();
  expect(all && all.y + all.height).toBeLessThanOrEqual(page.viewportSize()?.height ?? 0);
  await drift.tap();
  await storms.locator('.card').first().tap();
  await expect(storms).toBeHidden();

  // Straight to the wheel, with the blower down and the drift ahead.
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Drift');
  await page.touchscreen.tap(500, 120);
  await expect(page.locator('#hud .tool')).toHaveText('Lift blower');
  const clipboard = page.getByRole('button', { name: /^Clipboard: The drift/ });
  await expect(clipboard).toBeVisible();
  await picture('at the drift');
  await page.keyboard.down('KeyW');
  await expect(clipboard).toHaveAttribute('aria-label', /The drift [1-9]\d*%/, {
    timeout: 200_000,
  });
  await picture('eating it');
  await page.keyboard.up('KeyW');
  // The chute goes over to the other side.
  const keys = page.locator('#hud .tips');
  await expect(keys).toContainText('Swing left');
  await expect(keys).not.toContainText('Swing right');
  await page.keyboard.press('KeyZ');
  await expect(keys).toContainText('Swing right');
  expect(errors).toEqual([]);
});
