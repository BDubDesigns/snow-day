import { expect, type Locator, type Page, test } from '@playwright/test';
import { garage as home } from '../src/data/garage';
import { controls } from '../src/data/look';
import { apart, everywhere, logPicture, nextFrame, openMain, skipDrive } from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

const garageOf = (page: Page) => page.getByRole('region', { name: 'Garage' });
const boardOf = (page: Page) => page.getByRole('region', { name: 'Job board' });

/** Holds some keys until something's so. */
async function hold(page: Page, keys: readonly string[], till: () => Promise<void>): Promise<void> {
  for (const key of keys) await page.keyboard.down(key);
  await till();
  for (const key of keys) await page.keyboard.up(key);
}

test('a job that needs something off the wall is packed for in the garage, and home is there halfway through', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // Somebody with one of everything there's a peg for, and an icy morning.
  await page.addInitScript(
    (text) => {
      if (!localStorage.getItem('snow-day-career')) localStorage.setItem('snow-day-career', text);
    },
    JSON.stringify({
      ...{ version: 1, day: 3, money: 40, worked: [], storm: 'wet', night: 3 },
      tools: ['red', 'pusher', 'brush', 'steel', 'salt'],
      load: ['pusher', 'brush', 'steel'],
      ...{
        done: ['alder', 'hall', 'rink'],
        calls: ['birch', 'hawthorn', 'pruitt', 'juniper', 'grange'],
      },
      ...{ everybody: 2, taught: ['few', 'mission', 'everybody', 'store', 'trunk', 'wet'] },
      been: everywhere,
    }),
  );
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = boardOf(page);
  await expect(board.locator('.call').first()).toContainText('Bring: Steel');
  await expect(board.locator('.call').first()).toContainText('Extra: ice melt');
  await picture(page, 'what-to-bring');
  await board.locator('.call').first().tap();
  const garage = garageOf(page);
  await expect(garage).toBeVisible();
  await expect(garage.locator('.purse')).toContainText('3 of 3');
  await expect(garage.locator('.news')).toContainText(
    'bring the steel shovel. The ice melt shaker would help',
  );
  await picture(page, 'packing');
  // Picking the job leaves them facing their tools, the way they were.
  await hold(page, ['KeyW'], async () => {
    await expect(garage).toHaveAttribute('data-at', /red|pusher|steel|brush|salt/);
  });
  // Up close it's all about that one tool, so back to where they were.
  await hold(page, ['KeyS'], async () => {
    await expect(garage).toHaveAttribute('data-at', '');
  });
  // There's no room for another till something comes out, and a shovel always comes along.
  const peg = (name: string) => garage.locator('.tools').getByRole('button', { name });
  const drawer = garage.locator('.purse');
  await expect(garage.locator('.tools')).toBeHidden();
  await drawer.tap();
  await expect(peg('Little red shovel')).toContainText('Load');
  // Both of those look switched off, and still say why. (`force`, or it'd wait for them to look switched on.)
  await expect(peg('Ice melt shaker')).toBeDisabled();
  await peg('Ice melt shaker').tap({ force: true });
  await expect(garage.locator('.news')).toContainText('The trunk is full');
  await expect(peg('Steel shovel')).toBeDisabled();
  await expect(peg('Steel shovel')).toContainText('Take out');
  await peg('Steel shovel').tap({ force: true });
  await expect(garage.locator('.news')).toContainText(
    'One shovel always comes along. To swap it, grab the little red shovel',
  );
  await picture(page, 'why-not');
  // It slides away again, by the same tab or by going back to looking round.
  await drawer.tap();
  await expect(garage.locator('.tools')).toBeHidden();
  await drawer.tap();
  await expect(garage.locator('.tools')).toBeVisible();
  await page.touchscreen.tap(560, 200);
  await expect(garage.locator('.tools')).toBeHidden();
  // One press does all of it.
  await garage.getByRole('button', { name: 'Load what would help' }).tap();
  await expect(garage).toHaveAttribute('data-load', /steel.*salt/);
  await page.waitForTimeout(1500);
  await picture(page, 'packed');
  await garage.getByRole('button', { name: 'Head out' }).tap();
  await expect(garage).toBeHidden();
  // They've been there before, so they can drive or skip it.
  await picture(page, 'how-to-get-there');
  await skipDrive(page);
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  await picture(page, 'at-the-job');
  // Home for something else, and back to the same spot.
  const at = await body.getAttribute('data-at');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await page.getByRole('button', { name: 'Go home for a tool' }).tap();
  await expect(garage).toBeVisible();
  await drawer.tap();
  await peg('Ice melt shaker').tap();
  await peg('Snow brush').tap();
  await expect(garage).toHaveAttribute('data-load', /brush/);
  await garage.locator('.out').tap();
  await expect(garage).toBeHidden();
  await skipDrive(page);
  await expect(body).toHaveAttribute('data-at', at ?? '');
  await expect(body).toHaveAttribute('data-main', 'Shovel');
  // It's kept.
  const saved = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  expect((JSON.parse(saved ?? '{}') as { load: string[] }).load).toContain('brush');
  expect(errors).toEqual([]);
});

test('a morning at home: up to the tools, out by the big door, and back in again', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
  });
  await page.goto('/?home&with=steel');
  await expect(page.locator('body')).toHaveAttribute('data-view', 'ready');
  const garage = garageOf(page);
  await expect(garage).toBeVisible();
  await expect(garage).toContainText('Good morning!');
  // With nothing in front of them and no job, there's nothing to press but the way to the calls.
  await expect(garage.locator('.out')).toContainText('Job board');
  await expect(garage.locator('.go')).toBeHidden();
  await picture(page, 'morning');
  // Up to the wall. What's on the way there depends on how fast this machine is, but it's one of the tools.
  await hold(page, ['KeyW'], async () => {
    await expect(garage).toHaveAttribute('data-at', /red|pusher|steel|brush|salt/);
  });
  await picture(page, 'at-the-wall');
  // Left and on together goes straight out by the door from where they started, so back there first.
  await page.reload();
  await expect(garage).toBeVisible();
  await hold(page, ['KeyW', 'KeyA'], async () => {
    await expect(garage).toBeHidden();
  });
  await expect(page.getByRole('button', { name: 'Job board' })).toBeVisible();
  await picture(page, 'driveway');
  // The door's still open behind them.
  await hold(page, ['KeyS'], async () => {
    await expect(garage).toBeVisible();
  });
  await picture(page, 'back-in');
  // And out again by the key, which has them gone partway through a frame.
  await hold(page, ['KeyE'], async () => {
    await expect(garage).toBeHidden();
  });
  await expect(boardOf(page)).toBeHidden();
  expect(errors).toEqual([]);
});

/** Into the garage with the truck and the car to pick from, the truck to begin with. */
async function withBoth(page: Page): Promise<(name: string) => Locator> {
  await page.addInitScript(
    (text) => {
      if (!localStorage.getItem('snow-day-career')) localStorage.setItem('snow-day-career', text);
    },
    JSON.stringify({
      ...{ version: 1, day: 8, money: 40, worked: [], plow: true, thrower: true, opened: true },
      ...{ tools: ['red', 'pusher', 'brush', 'steel', 'salt'], rides: ['truck'], been: everywhere },
    }),
  );
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  const garage = garageOf(page);
  await boardOf(page).getByRole('button', { name: 'Garage' }).tap();
  const take = (name: string) => garage.locator('.rides').getByRole('button', { name });
  await expect(take('Truck')).toHaveAttribute('aria-pressed', 'true');
  await expect(garage.locator('.purse')).toContainText('4 of 8');
  return take;
}

test('the drawer with their tools in it is off everything else on a small phone', async ({
  page,
}) => {
  await withBoth(page);
  const garage = garageOf(page);
  // It's all there on a small phone, with nothing on top of anything else.
  for (const [width, height] of [
    [844, 390],
    [667, 375],
  ] as const) {
    await page.setViewportSize({ width, height });
    await nextFrame(page);
    const tops = [garage.locator('.out'), garage.locator('.rides'), garage.locator('.purse')];
    for (const [i, a] of tops.entries()) {
      await expect(a).toBeInViewport({ ratio: 1 });
      for (const b of tops.slice(i + 1)) await apart(a, b);
    }
    // The drawer's out over the room, and not over anything there is to press or read.
    await garage.locator('.purse').tap();
    const tools = garage.locator('.tools');
    await expect(tools.getByRole('button').first()).toBeInViewport({ ratio: 1 });
    await expect(tools.getByRole('button', { name: 'Little red shovel' })).toContainText('Load');
    await expect(tools.getByRole('button', { name: 'Steel shovel' })).toContainText('Take out');
    await nextFrame(page);
    for (const sel of ['.out', '.rides', '.purse', '.news', '.go'])
      await apart(garage.locator(sel), tools);
    await expect(tools).toBeInViewport({ ratio: 0.99 });
    await logPicture(page, `drawer ${String(width)}`);
    await garage.locator('.purse').tap();
    await expect(tools).toBeHidden();
    await logPicture(page, `garage ${String(width)}`);
  }
});

test('once there is a truck they pick what to take, and a road to plow says it has to be that', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  const take = await withBoth(page);
  const [garage, board] = [garageOf(page), boardOf(page)];
  await take('Car').tap();
  await expect(take('Car')).toHaveAttribute('aria-pressed', 'true');
  await expect(garage.locator('.purse')).toContainText('3 of 3');
  await expect(garage.locator('.news')).toContainText('The trunk holds 3');
  await page.waitForTimeout(1000);
  await picture(page, 'the car it is');
  // It's kept, and the road to plow says what it needs.
  const saved = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  expect(JSON.parse(saved ?? '{}')).toMatchObject({ takes: 'car', rides: ['truck'] });
  await garage.getByRole('button', { name: 'Job board' }).tap();
  const road = board.locator('.call').filter({ hasText: 'Rosewater Ln' });
  await expect(road).toContainText('Only the truck can do it');
  await road.tap();
  await expect(garage.locator('.news')).toContainText('Rosewater Ln needs the truck');
  await picture(page, 'needs the truck');
  await garage.getByRole('button', { name: 'Take the truck' }).tap();
  await expect(take('Truck')).toHaveAttribute('aria-pressed', 'true');
  await expect(garage.getByRole('button', { name: 'Head out' })).toBeVisible();
  // And by a key.
  await garage.getByRole('button', { name: 'Job board' }).tap();
  await board.getByRole('button', { name: 'Garage' }).tap();
  await page.keyboard.press('KeyC', { delay: 100 });
  await expect(take('Car')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test("the room stays where it is, whoever's job they pick from in there", async ({ page }) => {
  await openMain(page, '/?with=salt');
  await page.getByRole('button', { name: 'Career' }).tap();
  const [garage, board] = [garageOf(page), boardOf(page)];
  await board.getByRole('button', { name: 'Garage' }).tap();
  await expect(board).toBeHidden();
  // A slide of the thumb turns them round to the big door.
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const { radPerPx, perShortSidePx } = controls.touch;
  const turn = ((-180 - home.start.yawDeg) * Math.PI) / 180;
  const turnPx = (turn * Math.max(280, height)) / (radPerPx * perShortSidePx);
  const thumb = await page.context().newCDPSession(page);
  const touch = (type: 'touchStart' | 'touchMove', x: number): Promise<unknown> =>
    thumb.send('Input.dispatchTouchEvent', { type, touchPoints: [{ x, y: height / 2 }] });
  await touch('touchStart', width * 0.75);
  for (let i = 1; i <= 8; i++) await touch('touchMove', width * 0.75 + (turnPx * i) / 8);
  await thumb.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await nextFrame(page);
  const first = await floor(page);
  const calls = board.locator('.call', { hasText: 'Bring:' });
  for (let i = 0; i < 3; i++) {
    await garage.getByRole('button', { name: 'Job board' }).tap();
    await calls.nth(i).tap();
    await expect(board).toBeHidden();
    await nextFrame(page);
    // The concrete's still there, with nothing of the town's come up through it.
    const now = await floor(page);
    const changed = now.filter((v, at) => Math.abs(v - (first[at] ?? 0)) > 30).length / now.length;
    expect(changed).toBeLessThan(0.02);
  }
});

/** A piece of the garage's floor, just in from the big door, as it is on the screen: red, green, blue, and round again. */
async function floor(page: Page): Promise<number[]> {
  await page.waitForTimeout(500);
  const { width, height } = page.viewportSize() ?? { width: 0, height: 0 };
  const clip = { x: width * 0.3, y: height * 0.86, width: width * 0.25, height: height * 0.12 };
  const shot = await page.screenshot({ clip });
  await picture(page, 'to-the-door');
  return page.evaluate(async (png) => {
    const image = await createImageBitmap(
      await (await fetch(`data:image/png;base64,${png}`)).blob(),
    );
    const flat = new OffscreenCanvas(image.width, image.height).getContext('2d');
    if (!flat) throw new Error('No canvas');
    flat.drawImage(image, 0, 0);
    return [...flat.getImageData(0, 0, image.width, image.height).data].filter((_, i) => i % 4 < 3);
  }, shot.toString('base64'));
}
