import { expect, type Page, test } from '@playwright/test';
import { openMain, scoopAndThrow, takeFirstJob } from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

const boardOf = (page: Page) => page.getByRole('region', { name: 'Job board' });

test('quitting a job early says what it pays, pays it, and saves it', async ({ page }) => {
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = boardOf(page);
  await expect(board.locator('.call')).toHaveCount(1);
  await expect(board.locator('.purse')).toContainText('$0');
  // Its picture is there, and not a broken link.
  await expect
    .poll(() => board.locator('.call img').evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  await picture(page, 'first-morning');
  await takeFirstJob(page);
  await scoopAndThrow(page, -150);
  await page.getByRole('button', { name: 'Settings' }).tap();
  await page.getByRole('button', { name: 'Quit this job' }).tap();
  const ask = page.getByRole('region', { name: 'Are you sure?' });
  await expect(ask).toContainText('$15 job');
  await picture(page, 'quit');
  // Backing out leaves the job as it was.
  await ask.getByRole('button', { name: 'Keep shoveling' }).tap();
  await expect(ask).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Shovel');
  await page.keyboard.press('r');
  await ask.getByRole('button', { name: /^Quit for/ }).tap();
  await expect(board.locator('[aria-current]')).toHaveText('Midday');
  await expect(board.locator('.call')).toContainText('$30');
  // Saved the moment they're paid, so closing the page loses nothing. The next test opens a save.
  const saved = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  expect(JSON.parse(saved ?? '{}')).toMatchObject({ day: 1, worked: [{ neighbor: 'alder' }] });
});

/** A career as the game would have saved it. */
async function saved(page: Page, career: object): Promise<void> {
  await page.addInitScript((text) => {
    if (!localStorage.getItem('snow-day-career')) localStorage.setItem('snow-day-career', text);
  }, JSON.stringify(career));
}

test('evening leads to bed, and the next morning brings every job back', async ({ page }) => {
  const worked = [
    { neighbor: 'alder', percent: 100, paid: 15 },
    { neighbor: 'birch', percent: 50, paid: 11 },
    { neighbor: 'rowan', percent: 100, paid: 45 },
  ];
  await saved(page, { version: 1, day: 1, money: 71, tools: ['red'], worked });
  await openMain(page);
  await expect(page.getByRole('button', { name: 'Career' })).toContainText('Day 1, $71 saved');
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = boardOf(page);
  await expect(board.locator('[aria-current]')).toHaveText('Evening');
  await expect(board.locator('.call')).toHaveCount(0);
  await picture(page, 'evening');
  await board.getByRole('button', { name: 'Go to sleep' }).tap();
  const night = page.getByRole('region', { name: 'Good night' });
  await expect(night).toContainText('50% done');
  await picture(page, 'night');
  await night.getByRole('button', { name: 'Wake up' }).tap();
  await expect(board.getByRole('heading')).toHaveText('Day 2');
  await expect(board.locator('.call')).toHaveCount(3);
  await expect(board.locator('.purse')).toContainText('$71');
  await picture(page, 'second-morning');
});

test('sleeping through a day and starting over are both asked about first', async ({ page }) => {
  await saved(page, { version: 1, day: 2, money: 71, tools: ['red'], worked: [] });
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = boardOf(page);
  const ask = page.getByRole('region', { name: 'Are you sure?' });
  await board.getByRole('button', { name: 'Go to sleep' }).tap();
  await ask.getByRole('button', { name: 'Stay up' }).tap();
  await expect(board.getByRole('heading')).toHaveText('Day 2');
  await board.getByRole('button', { name: 'Start over' }).tap();
  await ask.getByRole('button', { name: 'Start over' }).tap();
  await expect(board.getByRole('heading')).toHaveText('Day 1');
  await expect(board.locator('.purse')).toContainText('$0');
  await expect(board.locator('.call')).toHaveCount(1);
});
