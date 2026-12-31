import { expect, type Page, test } from '@playwright/test';
import { tour } from '../src/data/tour';
import { apart, nextFrame, openMain } from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

test('the main screen looks round town, stops for Arcade, and carries on after', async ({
  page,
}) => {
  await openMain(page);
  const body = page.locator('body');
  const [first, second] = tour.places.map((p) => p.id);
  await expect(body).toHaveAttribute('data-tour', first ?? '');
  // Frames are few and far between here, and it never skips ahead, so this takes a good while.
  await expect(body).toHaveAttribute('data-tour', second ?? '', { timeout: 300_000 });
  // Settings leaves it be. It's what's behind them too.
  await page.getByRole('button', { name: 'Settings' }).tap();
  await nextFrame(page);
  await expect(body).toHaveAttribute('data-tour', second ?? '');
  await page.keyboard.press('Escape');
  await page.getByRole('button', { name: 'Arcade' }).tap();
  await expect(body).not.toHaveAttribute('data-tour');
  await expect(page.locator('#app canvas.melting')).toBeHidden();
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  await storms.getByRole('button', { name: 'Back' }).tap();
  await expect(body).toHaveAttribute('data-tour');
});

test('with less motion asked for, the main screen stays still', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await openMain(page);
  await expect(page.locator('body')).toHaveAttribute('data-tour', tour.places[0]?.id ?? '');
  let last = await page.screenshot();
  await expect
    .poll(
      async () => {
        await nextFrame(page);
        const now = await page.screenshot();
        const same = now.equals(last);
        last = now;
        return same;
      },
      { timeout: 120_000 },
    )
    .toBe(true);
});

// What each place looks like behind the menu, on a phone and on a computer, for somebody to look at.
for (const { id } of tour.places)
  test(`${id} is there behind the main screen, with nothing over its buttons`, async ({ page }) => {
    await openMain(page, `/?look=${id}`);
    await expect(page.locator('body')).toHaveAttribute('data-tour', id, { timeout: 200_000 });
    await nextFrame(page);
    const main = page.getByRole('region', { name: 'Main screen' });
    await apart(
      main.getByRole('button', { name: 'Arcade' }),
      main.getByRole('button', { name: 'Career' }),
    );
    await picture(page, `${id}-phone`);
    await page.setViewportSize({ width: 1280, height: 720 });
    await nextFrame(page);
    await nextFrame(page);
    await picture(page, `${id}-pc`);
  });
