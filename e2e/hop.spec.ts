import { expect, test } from '@playwright/test';

test('jumps by thumb and by key, and the shovel waits till they are down', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
  });
  // The link that starts on the lawn, facing the drift with something under it.
  await page.goto('/?bounce');
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-view', 'ready');
  await expect(page.getByRole('region', { name: 'Main screen' })).toBeHidden();
  await expect(body).toHaveAttribute('data-yard', 'manor');
  await expect(body).toHaveAttribute('data-feet', 'ground');

  // Its button's clear of the others, and of the edge of the screen.
  const jump = page.locator('#hud .jump');
  await expect(jump).toHaveText('Jump');
  const box = await jump.boundingBox();
  if (!box) throw new Error('The button for jumping is not on the screen');
  for (const other of ['.main', '.tool', '.gear', '.problem']) {
    const o = await page.locator(`#hud ${other}`).first().boundingBox();
    if (!o) continue;
    const apart = Math.hypot(
      box.x + box.width / 2 - o.x - o.width / 2,
      box.y + box.height / 2 - o.y - o.height / 2,
    );
    expect(apart, other).toBeGreaterThan((box.width + o.width) / 2);
  }
  await test.info().attach('the drift on the lawn', {
    body: await page.screenshot({ scale: 'css' }),
    contentType: 'image/png',
  });
  await jump.tap();
  await expect(body).toHaveAttribute('data-feet', 'air');
  await expect(body).toHaveAttribute('data-feet', 'ground');

  // By key, held down it's one hop and no more, with the shovel asked for on the way up.
  await page.keyboard.down('Space');
  await expect(body).toHaveAttribute('data-feet', 'air');
  await page.keyboard.down('KeyV');
  await expect(body).toHaveAttribute('data-main', 'Let go');
  await expect(body).toHaveAttribute('data-feet', 'ground');
  await page.keyboard.up('Space');
  await page.keyboard.up('KeyV');
  expect(errors).toEqual([]);
});
