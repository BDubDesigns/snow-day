import { expect, type Locator, type Page, test } from '@playwright/test';
import { lessons } from '../src/data/lessons';
import { routes } from '../src/data/routes';
import { town } from '../src/data/town';

/** Everywhere there is to drive to. */
export const everywhere = [
  ...town.homes.map((h) => h.house),
  ...town.landmarks.flatMap((m) => ('name' in m ? [m.id] : [])),
  ...routes.map((r) => r.id),
];

/** Every card and step that Career has to teach, for somebody who's had them all. */
export const everyLesson = [...lessons.cards, ...lessons.steps].map((l): string => l.id);

/**
 * Before the page opens: a career that hasn't begun, for somebody who's driven all over town already, and knows how it goes,
 * but for whatever's `fresh`.
 */
export async function beenAround(
  page: Page,
  been = everywhere,
  fresh: readonly string[] = [],
): Promise<void> {
  const taught = everyLesson.filter((id) => !fresh.includes(id));
  await page.addInitScript(
    (text) => {
      if (!localStorage.getItem('snow-day-career')) localStorage.setItem('snow-day-career', text);
    },
    JSON.stringify({
      ...{ version: 1, day: 1, money: 0, worked: [] },
      ...{ tools: ['red'], been, everybody: null, taught },
    }),
  );
}

/** One of the places on the map, by its name, or by what kind of a house it is under whose. */
export const placeOn = (map: Locator, name: string): Locator =>
  map.getByRole('button', { name: new RegExp(`^\\d+\\s*(The |M|Dr).*${name}|^\\d+\\s*${name}`) });

/** The map's up with a job they've just taken on it, and they skip the drive there. */
export async function skipDrive(page: Page): Promise<void> {
  const map = page.getByRole('region', { name: 'Map' });
  await map.getByRole('button', { name: 'Fast travel' }).tap();
  await expect(map).toBeHidden();
}

/** The card about something new in Career, whichever it is. */
export const newsOf = (page: Page): Locator => page.getByRole('region', { name: 'Something new' });

/** A finger on something, down until whatever's so. */
export async function holdDown(page: Page, on: Locator, till: () => Promise<void>): Promise<void> {
  const box = await on.boundingBox();
  if (!box) throw new Error('Nothing there to hold');
  const at = { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const finger = await page.context().newCDPSession(page);
  await finger.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [at] });
  await till();
  await finger.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
}

/** Puts one of those away, once it can be: that takes a hold. */
export async function putAway(page: Page, button = lessons.ok): Promise<void> {
  const press = newsOf(page).getByRole('button', { name: button });
  await expect(press).toBeEnabled();
  await holdDown(page, press, () => expect(newsOf(page)).toBeHidden());
}

/** Reads and puts away any of those that comes up, whenever it does, for a test that's about something else. */
export async function readCards(page: Page): Promise<void> {
  await page.addLocatorHandler(newsOf(page), () => putAway(page));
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

/** Turns Settings to one of its pages, by its edge, and waits till it's slid over. */
export async function turnTo(
  page: Page,
  name: 'Game' | 'Graphics' | 'Controls' | 'Help',
): Promise<Locator> {
  const settings = page.getByRole('region', { name: 'Settings' });
  await settings.getByRole('button', { name, exact: true }).tap();
  const there = settings.getByRole('region', { name, exact: true });
  await expect(there).toBeVisible();
  return there;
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
  await seeCalls(page);
}

/** Over to the calls from the garage, by the button for that, wherever they're looking. */
export async function seeCalls(page: Page): Promise<void> {
  await page.getByRole('region', { name: 'Garage' }).locator('.out').tap();
}

/** Into Career's yard, by the first neighbor on the board. It's somewhere they've been, so they can skip the drive. */
export async function takeFirstJob(page: Page): Promise<void> {
  const board = page.getByRole('region', { name: 'Job board' });
  await expect(board).toBeVisible();
  await board.locator('.call').first().tap();
  await expect(board).toBeHidden();
  await skipDrive(page);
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

/**
 * A small picture of the page for the report, and on GitHub for the log too, as text, for whoever can only read that. It's a
 * line for each: its name, and then the picture itself (JPEG, base64).
 */
export async function logPicture(page: Page, name: string): Promise<void> {
  const small = await page.screenshot({ type: 'jpeg', quality: 45, scale: 'css' });
  await test.info().attach(name, { body: small, contentType: 'image/jpeg' });
  if (process.env['CI'])
    console.log(`PICTURE ${name.replace(/\W+/g, '-')} ${small.toString('base64')}`);
}
