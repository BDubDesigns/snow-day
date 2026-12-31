import { expect, type Page, test } from '@playwright/test';
import {
  beenAround,
  everywhere,
  getUp,
  openMain,
  scoopAndThrow,
  skipDrive,
  takeFirstJob,
} from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

const boardOf = (page: Page) => page.getByRole('region', { name: 'Job board' });

test('quitting a job early says what it pays, pays it, and saves it', async ({ page }) => {
  await beenAround(page);
  await openMain(page);
  await getUp(page);
  const board = boardOf(page);
  await expect(board.locator('.call')).toHaveCount(1);
  await expect(board.locator('.purse')).toContainText('$0');
  await expect(board.locator('.call')).toContainText('$30');
  await expect(board.locator('.call')).toContainText('Pays double');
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
  await expect(board.locator('.call')).toHaveCount(4);
  // Saved the moment they're paid, so closing the page loses nothing. The next test opens a save.
  const saved = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  expect(JSON.parse(saved ?? '{}')).toMatchObject({ day: 1, worked: [{ neighbor: 'alder' }] });
});

/** A career as the game would have saved it, for somebody who's driven everywhere already. */
async function saved(page: Page, career: object): Promise<void> {
  await page.addInitScript(
    (text) => {
      if (!localStorage.getItem('snow-day-career')) localStorage.setItem('snow-day-career', text);
    },
    JSON.stringify({ been: everywhere, ...career }),
  );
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
  // They wake up at home, and the calls are a press away.
  await night.getByRole('button', { name: 'Wake up' }).tap();
  const garage = page.getByRole('region', { name: 'Garage' });
  await expect(garage).toContainText('Good morning!');
  await expect(board).toBeHidden();
  await picture(page, 'waking-up');
  await garage.getByRole('button', { name: 'See who called' }).tap();
  await expect(board.getByRole('heading')).toHaveText('Day 2');
  // Every yard's snowed under again, and one of them has to be done this morning.
  await expect(board.locator('.call')).toHaveCount(5);
  await expect(board.locator('.call').first()).toContainText('Town hall');
  await expect(board.locator('.call').first()).toContainText('Due by 9 AM');
  await expect(board.locator('.purse')).toContainText('$71');
  await picture(page, 'second-morning');
});

/** Walks forward in the store till they're close enough to be looking at something. */
async function walkUpTo(page: Page, tool: string): Promise<void> {
  const store = page.getByRole('region', { name: 'Store' });
  await expect(store).toBeVisible();
  await page.keyboard.down('KeyW');
  await expect(store).toHaveAttribute('data-at', tool);
  await page.keyboard.up('KeyW');
}

/** From in front of the pusher on up to the rack, and along it to the left a step at a time, till they're looking at something. */
async function stepAlongTo(page: Page, tool: string): Promise<void> {
  const store = page.getByRole('region', { name: 'Store' });
  await page.keyboard.down('KeyW');
  await expect(async () => {
    await page.keyboard.press('KeyA', { delay: 100 });
    await expect(store).toHaveAttribute('data-at', tool, { timeout: 500 });
  }).toPass();
  await page.keyboard.up('KeyW');
}

test('two jobs buy the wide pusher, and it is still theirs after closing the page', async ({
  page,
}) => {
  const worked = [
    { neighbor: 'alder', percent: 100, paid: 15 },
    { neighbor: 'birch', percent: 100, paid: 30 },
  ];
  await saved(page, { version: 1, day: 1, money: 45, tools: ['red'], worked });
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = boardOf(page);
  const store = page.getByRole('region', { name: 'Store' });
  // There and back without buying changes nothing.
  await board.getByRole('button', { name: 'Visit the store' }).tap();
  await expect(store).toContainText('Walk up to a tool');
  await expect(board).toBeHidden();
  await picture(page, 'store');
  await store.getByRole('button', { name: 'Leave' }).tap();
  await expect(board.locator('.purse')).toContainText('$45');
  // Up to the pusher this time, straight ahead on the back wall.
  await board.getByRole('button', { name: 'Visit the store' }).tap();
  await walkUpTo(page, 'pusher');
  await expect(store).toContainText('Wide pusher');
  await picture(page, 'store-pusher');
  await store.getByRole('button', { name: 'Buy it' }).tap();
  await expect(store).toContainText('The wide pusher is yours');
  await expect(store.locator('.purse')).toContainText('$0');
  // Its peg's empty, so there's nothing there to look at any more.
  await expect(store).toHaveAttribute('data-at', '');
  await picture(page, 'store-bought');
  // Out by the door, which is behind them, and into the lot. The next job's a press away.
  await page.keyboard.down('KeyS');
  await expect(store).toBeHidden();
  await page.keyboard.up('KeyS');
  await expect(page.locator('.toast')).toContainText('The wide pusher is yours');
  await expect(board).toBeHidden();
  await picture(page, 'lot');
  await page.getByRole('button', { name: 'Go home', exact: true }).tap();
  await expect(board).toBeVisible();
  // The driveway that wants it calls in the morning. There's time for one more walk today.
  await expect(board.locator('.call')).toHaveCount(2);
  await expect(board.locator('.purse')).toContainText('$0');
  await picture(page, 'bought');
  await page.reload();
  await page.getByRole('button', { name: 'Career' }).tap();
  await takeFirstJob(page);
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Push');
  await expect(page.locator('#hud .tool')).toContainText('Shovel');
  await picture(page, 'third-job');
});

test('a playtest can start with the pusher just bought, on the driveway', async ({ page }) => {
  await openMain(page, '/?with=pusher');
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = boardOf(page);
  const drive = board.locator('.call').filter({ hasText: 'Mr. Linden' });
  await expect(drive).toContainText('$60');
  await drive.tap();
  await expect(board).toBeHidden();
  await skipDrive(page);
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Push');
  await expect(page.getByLabel(/^Driveway cleared/)).toBeAttached();
  await picture(page, 'driveway');
});

test('with the brush, a driveway comes with a car to clear, and pays more', async ({ page }) => {
  await openMain(page, '/?with=brush');
  await page.getByRole('button', { name: 'Career' }).tap();
  const drive = boardOf(page).locator('.call').filter({ hasText: 'Mr. Linden' });
  await expect(drive).toContainText('$75');
  await expect(drive).toContainText('Clear the car too');
  await drive.tap();
  await skipDrive(page);
  await expect(page.getByRole('button', { name: 'Clipboard: Car 0%, Driveway 0%' })).toBeVisible();
  await picture(page, 'car-job');
});

test('an icy job pays more, and what they shake out comes off it', async ({ page }) => {
  // The shaker's just been bought, and it froze overnight.
  await openMain(page, '/?with=salt');
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = boardOf(page);
  await expect(board.locator('.news')).toContainText('it froze hard underneath');
  const first = board.locator('.call').first();
  await expect(first).toContainText('Icy');
  await expect(first).toContainText('$30');
  await picture(page, 'icy-morning');
  // The trunk was full when they bought it, so it's still on the wall.
  await expect(first).toContainText('Bring: Steel');
  await first.tap();
  const garage = page.getByRole('region', { name: 'Garage' });
  await garage.getByRole('button', { name: 'Load what would help' }).tap();
  await garage.getByRole('button', { name: 'Head out' }).tap();
  await expect(garage).toBeHidden();
  await skipDrive(page);
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  await expect(async () => {
    await page.keyboard.press('KeyB');
    await expect(body).toHaveAttribute('data-main', 'Salt', { timeout: 1000 });
  }).toPass();
  const clip = page.locator('.clip em');
  await expect(clip).toBeEmpty();
  await page.keyboard.down('KeyV');
  await expect(clip).toHaveText(/^Ice melt -\$\d/);
  await page.keyboard.up('KeyV');
  await picture(page, 'ice-melt');
});

test('the shaker waits for the steel shovel', async ({ page }) => {
  await saved(page, { version: 1, day: 2, money: 200, tools: ['red'], worked: [] });
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  await boardOf(page).getByRole('button', { name: 'Visit the store' }).tap();
  const store = page.getByRole('region', { name: 'Store' });
  await walkUpTo(page, 'pusher');
  // It hangs furthest to the left.
  await stepAlongTo(page, 'salt');
  await expect(store.getByRole('button', { name: 'Get the steel shovel first' })).toBeDisabled();
  await picture(page, 'store-shaker');
});

test('the store says how much more to save', async ({ page }) => {
  await beenAround(page);
  await openMain(page);
  await getUp(page);
  await boardOf(page).getByRole('button', { name: 'Visit the store' }).tap();
  const store = page.getByRole('region', { name: 'Store' });
  await walkUpTo(page, 'pusher');
  await expect(store.getByRole('button', { name: '$45 more to go' })).toBeDisabled();
  // Pressing the key for it anyway changes nothing.
  await page.keyboard.press('KeyE');
  // The brush hangs to the left of it. It says what it's for, and that it opens up better paid jobs.
  await stepAlongTo(page, 'brush');
  await expect(store).toContainText('Jobs with a car pay $15 more');
  await expect(store.locator('.purse')).toContainText('$0');
  await picture(page, 'store-brush');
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
  // Right back to the alarm, and no answering it by accident on the way.
  await page.getByRole('button', { name: 'Shut it off' }).tap();
  await page.getByRole('button', { name: 'See who called' }).tap();
  await expect(board.getByRole('heading')).toHaveText('Day 1');
  await expect(board.locator('.purse')).toContainText('$0');
  await expect(board.locator('.call')).toHaveCount(1);
});
