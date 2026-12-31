import { expect, test } from '@playwright/test';

for (const [house, line] of [
  ['grange', 'Walkway'],
  ['double', 'Car'],
  ['shed', 'Walkway'],
] as const)
  test(`a link starts right in the yard it names: ${house}`, async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (error) => errors.push(error.message));
    await page.addInitScript(() => {
      localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
    });
    await page.goto(`/?house=${house}`);
    const body = page.locator('body');
    await expect(body).toHaveAttribute('data-view', 'ready');
    await expect(body).toHaveAttribute('data-yard', house);
    await expect(page.getByRole('region', { name: 'Main screen' })).toBeHidden();
    await page.getByRole('button', { name: `Clipboard: ${line}` }).tap();
    await expect(body).toHaveAttribute('data-main', 'Put away');
    await page.waitForTimeout(500);
    await test
      .info()
      .attach('clipboard', { body: await page.screenshot(), contentType: 'image/png' });
    expect(errors).toEqual([]);
  });

test('every place on the map fits on a small phone, with nothing to scroll', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
  });
  await page.goto('/?house=shed');
  await expect(page.locator('body')).toHaveAttribute('data-yard', 'shed');
  await page.getByRole('button', { name: 'Map' }).tap();
  const map = page.getByRole('region', { name: 'Map' });
  await expect(map).toBeVisible();
  for (const [width, height] of [
    [844, 390],
    [740, 360],
    [667, 375],
  ] as const) {
    await page.setViewportSize({ width, height });
    const { below, wide } = await map.evaluate((el) => ({
      below: el.scrollHeight - el.clientHeight,
      wide: [...el.querySelectorAll('li span')].filter((s) => s.scrollWidth > s.clientWidth).length,
    }));
    const size = `${String(width)} by ${String(height)}`;
    expect.soft(below, `has to be scrolled, ${size}`).toBeLessThanOrEqual(0);
    expect.soft(wide, `words cut off, ${size}`).toBe(0);
    await test
      .info()
      .attach(`map, ${size}`, { body: await page.screenshot(), contentType: 'image/png' });
  }
});
