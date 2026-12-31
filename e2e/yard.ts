import { expect, type Locator, type Page } from '@playwright/test';

/** The card about something new in Career, whichever it is. */
export const newsOf = (page: Page): Locator => page.getByRole('region', { name: 'Something new' });

/** Reads and puts away any of those that comes up, whenever it does, for a test that's about something else. */
export async function readCards(page: Page): Promise<void> {
  await page.addLocatorHandler(newsOf(page), async (card) => {
    await card.getByRole('button', { name: 'Got it' }).tap();
  });
}

/** Opens the page as a fresh player, and waits for the main screen. */
export async function openMain(page: Page, url = '/', cards = false): Promise<void> {
  if (!cards) await readCards(page);
  // Without going full screen on the first touch, so the page keeps its size.
  await page.addInitScript(() => {
    if (!localStorage.getItem('snow-day-settings'))
      localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
  });
  await page.goto(url);
  await expect(page.locator('body')).toHaveAttribute('data-view', 'ready');
  await expect(page.getByRole('region', { name: 'Main screen' })).toBeVisible();
}

/** Waits till the game's drawn again. Drawn in software, a key can be down and up before it's seen a menu close. */
export async function nextFrame(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((done) => {
        // The first is asked for in the middle of a frame, so only the second is sure to come after a whole one.
        requestAnimationFrame(() =>
          requestAnimationFrame(() => {
            done();
          }),
        );
      }),
  );
}

/** Into Arcade's yard, by the first card: ordinary fresh snow. */
export async function openYard(page: Page): Promise<void> {
  await openMain(page);
  await page.getByRole('button', { name: 'Arcade' }).tap();
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  await storms.locator('.card').first().tap();
  await expect(storms).toBeHidden();
}

/** The very first morning of Career: the alarm, and then what's waiting on the board. */
export async function getUp(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Career' }).tap();
  await page
    .getByRole('region', { name: 'Alarm' })
    .getByRole('button', { name: 'Shut it off' })
    .tap();
  const garage = page.getByRole('region', { name: 'Garage' });
  await expect(garage).toContainText('a plastic red shovel and a dream');
  await garage.getByRole('button', { name: 'See who called' }).tap();
}

/** Into Career's yard, by the first neighbor on the board. */
export async function takeFirstJob(page: Page): Promise<void> {
  const board = page.getByRole('region', { name: 'Job board' });
  await expect(board).toBeVisible();
  await board.locator('.call').first().tap();
  await expect(board).toBeHidden();
}

/**
 * A thumb on the big button: holds it until the shovel is up with snow on it, then lets go. Sliding it
 * `aside` first (px) aims off the walk.
 */
export async function scoopAndThrow(page: Page, aside = 0): Promise<void> {
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  const button = await page.locator('#hud .main').boundingBox();
  if (!button) throw new Error('The big button is not on the screen');
  const at = { x: button.x + button.width / 2, y: button.y + button.height / 2 };
  const thumb = await page.context().newCDPSession(page);
  await thumb.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  // "Let go" only shows once snow is off the ground.
  await expect(body).toHaveAttribute('data-main', 'Let go');
  for (let i = 1; i <= 8 && aside; i++) {
    const touchPoints = [{ x: at.x + (aside * i) / 8, y: at.y }];
    await thumb.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints });
    await page.waitForTimeout(30);
  }
  await thumb.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await expect(body).toHaveAttribute('data-main', 'Shovel');
}

/** Neither of two things on the screen covers any of the other. */
export async function apart(a: Locator, b: Locator): Promise<void> {
  const [one, two] = [await a.boundingBox(), await b.boundingBox()];
  if (!one || !two) throw new Error('Nothing to measure');
  const clear =
    one.x + one.width <= two.x ||
    two.x + two.width <= one.x ||
    one.y + one.height <= two.y ||
    two.y + two.height <= one.y;
  expect(clear).toBe(true);
}
