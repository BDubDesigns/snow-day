import { expect, type Page, test } from '@playwright/test';
import { openMain, scoopAndThrow, takeFirstJob } from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

test('Career starts with only the red shovel, and Settings leads back to the main screen', async ({
  page,
}) => {
  await openMain(page);
  const main = page.getByRole('region', { name: 'Main screen' });
  const stay = main.getByRole('button', { name: 'Keep shoveling' });
  await expect(stay).toBeHidden();
  await picture(page, 'main-screen');
  await main.getByRole('button', { name: 'Career' }).tap();
  await expect(main).toBeHidden();
  await takeFirstJob(page);
  await scoopAndThrow(page);
  // Nothing else to switch to.
  await expect(page.locator('#hud .tool')).toBeHidden();
  await picture(page, 'career');

  await page.getByRole('button', { name: 'Settings' }).tap();
  const settings = page.getByRole('region', { name: 'Settings' });
  await expect(settings.getByRole('button', { name: 'New storm' })).toBeHidden();
  await picture(page, 'career-settings');
  await settings.getByRole('button', { name: 'Main screen' }).tap();
  await expect(main).toBeVisible();
  await picture(page, 'main-screen-mid-job');
  await stay.tap();
  await expect(main).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Shovel');
});

test('Arcade asks what fell, can be backed out of, and remembers it was played last', async ({
  page,
}) => {
  await openMain(page);
  const main = page.getByRole('region', { name: 'Main screen' });
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  await main.getByRole('button', { name: 'Arcade' }).tap();
  await expect(storms).toBeVisible();
  await picture(page, 'arcade');
  await storms.getByRole('button', { name: 'Back' }).tap();
  await expect(main).toBeVisible();
  await expect(storms).toBeHidden();

  // The same with a keyboard: 2 is Career and 1 its first job, R goes back to the board, and Escape
  // leaves that.
  const board = page.getByRole('region', { name: 'Job board' });
  await page.keyboard.press('2');
  await expect(board).toBeVisible();
  await page.keyboard.press('1');
  await expect(board).toBeHidden();
  await page.keyboard.press('r');
  await expect(board).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(main).toBeVisible();
  await page.keyboard.press('1');
  await page.keyboard.press('2');
  await expect(storms).toBeHidden();
  await expect(main).toBeHidden();
  // Arcade has more than one tool.
  await expect(page.locator('#hud .tool, #hud .tips li').filter({ visible: true })).not.toHaveCount(
    0,
  );
});

test('a controller works the main screen', async ({ page }) => {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { id: 'Pro Controller', mapping: '', index: 0, connected: true, buttons };
    Object.assign(window, { pad: { ...pad, axes: [0, 0, 0, 0] } });
    navigator.getGamepads = () => [(window as unknown as { pad: Gamepad }).pad];
  });
  const hold = (button: number, value: number): Promise<void> =>
    page.evaluate(
      ([b, v]) => {
        const { pad } = window as unknown as {
          pad: { buttons: { pressed: boolean; value: number }[] };
        };
        pad.buttons[b as number] = { pressed: v === 1, value: v as number };
      },
      [button, value],
    );
  /** Two frames drawn, so a press or a letting go has been looked at. */
  const frames = (): Promise<void> =>
    page.evaluate(
      () =>
        new Promise((done) => {
          requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done)));
        }),
    );
  const tap = async (button: number): Promise<void> => {
    await hold(button, 1);
    await frames();
    await hold(button, 0);
    await frames();
  };
  await openMain(page);
  const main = page.getByRole('region', { name: 'Main screen' });
  const arcade = main.getByRole('button', { name: 'Arcade' });
  const career = main.getByRole('button', { name: 'Career' });
  await expect(arcade).toHaveClass(/picked/);
  // The arrows move, and A (the right-hand button on this one) picks.
  await tap(13);
  await expect(career).toHaveClass(/picked/);
  await tap(1);
  await expect(main).toBeHidden();
  // The first neighbor is ready to take.
  const board = page.getByRole('region', { name: 'Job board' });
  await expect(board.locator('.call')).toHaveClass(/picked/);
  await tap(1);
  await expect(board).toBeHidden();
  // Plus opens Settings from the yard.
  await tap(9);
  await expect(page.getByRole('region', { name: 'Settings' })).toBeVisible();
});

test('up and down go between the rows on the setup screen, and left and right along one', async ({
  page,
}) => {
  await openMain(page);
  await page.getByRole('button', { name: 'Arcade' }).tap();
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  const cards = storms.locator('.card');
  const houses = storms.locator('.which button');
  const ice = storms.getByRole('switch');
  await expect(cards.nth(0)).toHaveClass(/picked/);
  // The arrow keys take the same steps the D-pad does.
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  await expect(cards.nth(2)).toHaveClass(/picked/);
  await page.keyboard.press('ArrowDown');
  await expect(houses.nth(0)).toHaveClass(/picked/);
  await page.keyboard.press('ArrowRight');
  await expect(houses.nth(1)).toHaveClass(/picked/);
  await expect(houses.nth(1)).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(ice).toHaveClass(/picked/);
  await page.keyboard.press('ArrowLeft');
  await expect(ice).toHaveAttribute('aria-checked', 'false');
  await page.keyboard.press('ArrowRight');
  await expect(ice).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(storms.getByRole('button', { name: 'Back' })).toHaveClass(/picked/);
  // All the way back up, to the house that's chosen and the card they were on.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(houses.nth(1)).toHaveClass(/picked/);
  await page.keyboard.press('ArrowUp');
  await expect(cards.nth(2)).toHaveClass(/picked/);
  await page.keyboard.press('Enter');
  await expect(storms).toBeHidden();
});
