import { expect, type Page, test } from '@playwright/test';
import { apart, openMain, turnTo } from './yard';

const kept = (page: Page): Promise<{ pick?: string; found?: { level: number } }> =>
  page.evaluate(
    () =>
      JSON.parse(localStorage.getItem('snow-day-graphics') ?? '{}') as {
        pick?: string;
        found?: { level: number };
      },
  );

/** What's wrong on the page, or with how it's drawn. */
function troubles(page: Page): string[] {
  const all: string[] = [];
  page.on('pageerror', (e) => all.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error' || /GL_INVALID/.test(m.text())) all.push(m.text());
  });
  return all;
}

test('every level can be picked in Settings, there and then, and is remembered', async ({
  page,
}) => {
  const wrong = troubles(page);
  await openMain(page);
  await page.getByRole('button', { name: 'Settings' }).tap();
  await turnTo(page, 'Graphics');
  const levels = page.getByRole('group', { name: 'Graphics' });
  const buttons = levels.getByRole('button');
  await expect(buttons).toHaveText(['Auto', 'Low', 'Medium', 'High', 'Ultra']);
  await apart(buttons.nth(0), buttons.nth(1));
  await apart(buttons.nth(3), buttons.nth(4));
  for (const name of ['Low', 'Ultra', 'High']) {
    const button = levels.getByRole('button', { name });
    await button.tap();
    await expect(button).toHaveAttribute('aria-pressed', 'true');
    await expect(page.locator('body')).toHaveAttribute('data-graphics', name.toLowerCase());
  }
  expect((await kept(page)).pick).toBe('high');
  expect(wrong).toEqual([]);
});

test('left to itself, a machine with no graphics chip finds out what it can do', async ({
  page,
}) => {
  const wrong = troubles(page);
  await page.addInitScript(() => {
    localStorage.setItem('snow-day-graphics', JSON.stringify({ pick: 'auto' }));
  });
  await openMain(page);
  await expect
    .poll(async () => (await kept(page)).found?.level, { timeout: 120_000 })
    .toBeDefined();
  const level = ['low', 'medium', 'high'][(await kept(page)).found?.level ?? -1];
  await expect(page.locator('body')).toHaveAttribute('data-graphics', level ?? '');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await turnTo(page, 'Graphics');
  // And says so, right on the button.
  const auto = page.getByRole('group', { name: 'Graphics' }).getByRole('button').first();
  await expect(auto).toHaveText(new RegExp(`^Auto \\(${level ?? ''}\\)$`, 'i'));
  expect(wrong).toEqual([]);
});
