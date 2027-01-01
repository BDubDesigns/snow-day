import { expect, type Page, test } from '@playwright/test';
import { openMain, openYard, turnTo } from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

interface Sent {
  n: number;
  what: string;
  value: number | null;
}

/** The site's stand-in: whatever's in `sent`, from the number that's asked for on. */
class Away {
  readonly sent: Sent[] = [];
  readonly codes = new Set<string | null>();
  asked = 0;
  readonly errors: string[] = [];

  async stand(page: Page): Promise<void> {
    page.on('pageerror', (error) => this.errors.push(error.message));
    await page.route('**/api/tuning*', async (route) => {
      this.asked++;
      const query = new URL(route.request().url()).searchParams;
      this.codes.add(query.get('code'));
      const after = Number(query.get('after'));
      const news = this.sent.filter((s) => s.n > after).map((s) => ({ ...s, ago: 1 }));
      await route.fulfill({ json: { sent: news } });
    });
  }
}

test('tuning the car by thumb, and leaving it just as it shipped', async ({ page }) => {
  const away = new Away();
  await away.stand(page);
  await openMain(page);
  const body = page.locator('body');
  const settings = page.getByRole('region', { name: 'Settings' });
  const panel = page.getByRole('region', { name: 'Car tuning' });
  const top = panel.locator('.dial').filter({ hasText: 'Top speed', hasNotText: 'Truck' });

  // Off to begin with, and nobody's asked for anything.
  await page.getByRole('button', { name: 'Settings' }).tap();
  await turnTo(page, 'Help');
  await expect(settings.getByRole('button', { name: 'Car tuning' })).toBeHidden();
  await page.waitForTimeout(6000);
  expect(away.asked).toBe(0);
  await settings.getByLabel('Live tuning').tap();
  await expect(body).toHaveAttribute('data-tuning', 'listening');
  await settings.getByRole('button', { name: 'Car tuning' }).tap();

  await expect(panel).toBeVisible();
  await expect(top.locator('output')).toHaveText('48 mph');
  await expect(panel.getByRole('button', { name: 'Undo' })).toBeDisabled();
  await top.getByRole('slider').fill('50');
  await expect(top.locator('output')).toHaveText('50 mph');
  await expect(top.locator('.own')).toHaveText('Was 48 mph');
  await panel.getByRole('button', { name: 'Top speed up', exact: true }).tap();
  await expect(top.locator('output')).toHaveText('51 mph');
  await expect(panel.locator('.note').first()).toContainText(
    /flat out on a plowed road is about \d+ mph/,
  );
  await picture(page, 'tuning panel');
  // Everything along the top and the bottom is on the screen, and nothing runs off the side.
  const box = await panel.boundingBox();
  const view = page.viewportSize();
  expect(box && view && box.x >= 0 && box.x + box.width <= view.width).toBe(true);
  expect(box && view && box.y >= 0 && box.y + box.height <= view.height).toBe(true);
  expect(await panel.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
  await expect(panel.getByRole('button', { name: 'Done' })).toBeInViewport();

  await panel.getByRole('button', { name: 'Done' }).tap();
  await expect(panel).toBeHidden();

  // It's all still there after coming back.
  await page.reload();
  await expect(body).toHaveAttribute('data-tuning', 'listening');
  expect(away.codes.size).toBe(1);
  await page.getByRole('button', { name: 'Settings' }).tap();
  await turnTo(page, 'Help');
  await settings.getByRole('button', { name: 'Car tuning' }).tap();
  await expect(top.locator('output')).toHaveText('51 mph');
  await panel.getByRole('button', { name: 'Reset all' }).tap();
  await expect(top.locator('output')).toHaveText('48 mph');
  await panel.getByRole('button', { name: 'Undo' }).tap();
  await expect(top.locator('output')).toHaveText('51 mph');
  await panel.getByRole('button', { name: 'Done' }).tap();

  // Off again: nothing more is asked.
  await page.getByRole('button', { name: 'Settings' }).tap();
  await settings.getByLabel('Live tuning').tap();
  await expect(body).toHaveAttribute('data-tuning', 'off');
  const quiet = away.asked;
  await page.waitForTimeout(6000);
  expect(away.asked).toBe(quiet);
  expect(away.errors).toEqual([]);
});

test('changes from away reach the panel, and the yard', async ({ page }) => {
  const away = new Away();
  await away.stand(page);
  await page.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false, tuning: true }));
  });
  await openYard(page);
  const body = page.locator('body');
  const panel = page.getByRole('region', { name: 'Car tuning' });
  await expect(body).toHaveAttribute('data-tuning', 'listening');
  await page.locator('.tune-sign').tap();
  await expect(panel).toBeVisible();

  // From away, on another page of it: it says so, and marks where.
  away.sent.push({ n: 1, what: 'drive.twist', value: 1.1 }, { n: 2, what: 'drive.nope', value: 1 });
  const steering = panel.getByRole('button', { name: 'Steering', exact: true });
  await expect(steering).toHaveClass(/fresh/, { timeout: 20_000 });
  await steering.tap();
  const swing = panel.locator('.dial').filter({ hasText: 'Swing weight', hasNotText: 'Truck' });
  await expect(swing.locator('output')).toHaveText('1.1');
  await expect(swing).toHaveClass(/fresh/);
  await picture(page, 'changed from away');
  await panel.getByRole('button', { name: 'Done' }).tap();
  await expect(panel).toBeHidden();

  // In the yard, word of it comes up over the snow, and the button asks right away.
  away.sent.push({ n: 3, what: 'undo', value: null }, { n: 4, what: 'drive.brakeMps2', value: 30 });
  await page.keyboard.press('KeyL');
  await expect(page.locator('.tune-news')).toContainText('Brakes: 30 mph/s, was 17.9 mph/s');
  await picture(page, 'news in the yard');
  expect(away.errors).toEqual([]);
});
