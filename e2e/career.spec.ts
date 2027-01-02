import { expect, type Page, test } from '@playwright/test';
import {
  apart,
  beenAround,
  everyLesson,
  everywhere,
  getUp,
  logPicture,
  newsOf,
  nextFrame,
  openMain,
  putAway,
  readCards,
  scoopAndThrow,
  skipDrive,
  takeFirstJob,
  seeCalls,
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
  await expect(board.locator('.call')).toContainText('Double pay: first time');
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
  await expect(ask).toContainText('Finish and it pays $30, double for your first time');
  await expect(ask).toContainText('the mission comes back tomorrow');
  await picture(page, 'quit');
  // Backing out leaves the job as it was.
  await ask.getByRole('button', { name: 'Keep shoveling' }).tap();
  await expect(ask).toBeHidden();
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Shovel');
  await page.keyboard.press('r');
  await ask.getByRole('button', { name: /^Quit for/ }).tap();
  await expect(board.locator('[aria-current]')).toHaveText('Midday');
  // Only a couple of them so far. Everybody else waits till they've met the town hall.
  await expect(board.locator('.call')).toHaveCount(2);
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
  await expect(board.locator('.calls .call')).toHaveCount(0);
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
  await seeCalls(page);
  await expect(board.getByRole('heading')).toHaveText('Day 2');
  // Every yard's snowed under again. Anybody they haven't been to yet pays double, and there's no hurry to any of it.
  await expect(board.locator('.call')).toHaveCount(5);
  await expect(board.locator('.call').first()).toContainText('Town hall');
  await expect(board.locator('.call').first()).toContainText('Mission');
  await expect(board.locator('.call').first()).toContainText('Double pay');
  await expect(board).not.toContainText('Due by');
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

/**
 * From in front of the pusher on up to the rack, then along it to the left till they're looking at something, and stood
 * still. It's all done in the page, a frame at a time: from out here each press and each look waits its turn behind a
 * frame, and when those take a second they'd be right by what hangs there before anybody knew.
 */
async function stepAlongTo(page: Page, tool: string): Promise<void> {
  const went = await page.evaluate(async (tool) => {
    const store = document.querySelector<HTMLElement>('section[aria-label="Store"]');
    const key = (type: 'keydown' | 'keyup', code: string): boolean =>
      window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
    const from = performance.now();
    let frames = 0;
    const frame = async (n = 1): Promise<void> => {
      for (let i = 0; i < n; i++) {
        await new Promise((drawn) => requestAnimationFrame(drawn));
        frames++;
      }
    };
    const there = (): boolean => store?.dataset['at'] === tool;
    /** Holds a key till they're looking at it, or for as long as it could take to go from one end to the other. */
    const along = async (code: string, mostS: number): Promise<void> => {
      const began = performance.now();
      const was = frames;
      key('keydown', code);
      do await frame();
      while (!there() && (performance.now() - began < mostS * 1000 || frames - was < mostS * 12));
      key('keyup', code);
      // They glide on a little.
      const up = performance.now();
      do await frame();
      while (performance.now() - up < 600 || frames - was < 8);
    };
    key('keydown', 'KeyW');
    do await frame();
    while (performance.now() - from < 1500 || frames < 25);
    key('keyup', 'KeyW');
    const seen: string[] = [];
    for (let i = 0; i < 12 && !there(); i++) {
      await along(i % 2 ? 'KeyD' : 'KeyA', 3);
      seen.push(store?.dataset['at'] || 'nothing');
    }
    const s = (performance.now() - from) / 1000;
    return `${seen.join(', ')}: ${String(frames)} frames in ${s.toFixed(1)} s`;
  }, tool);
  // How fast the frames came is the first thing to know if this ever fails.
  console.log(`Along the rack to ${tool}: ${went}`);
  await expect(page.getByRole('region', { name: 'Store' })).toHaveAttribute('data-at', tool);
}

test('two jobs buy the wide pusher, and it is still theirs after closing the page', async ({
  page,
}) => {
  const worked = [
    { neighbor: 'alder', percent: 100, paid: 30 },
    { neighbor: 'birch', percent: 100, paid: 15 },
  ];
  await saved(page, {
    ...{ version: 1, day: 1, money: 45, tools: ['red'], worked, done: ['alder', 'birch'] },
    ...{ calls: ['alder', 'birch', 'hawthorn'], everybody: null, storm: 'powder', night: 1 },
  });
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
  // It's the next thing to do, so it's over the neighbors, and goes there as well. Up to the pusher this time, straight
  // ahead on the back wall.
  const quest = board.getByRole('button', { name: 'Get the wide pusher' });
  await expect(quest).toContainText(
    "It's your next step: $45, and you need it for Mr. Pruitt's mission",
  );
  await quest.tap();
  await walkUpTo(page, 'pusher');
  await expect(store).toContainText('Wide pusher');
  await picture(page, 'store-pusher');
  await store.getByRole('button', { name: 'Buy it' }).tap();
  await expect(store).toContainText('The wide pusher is yours');
  await expect(store.locator('.purse')).toContainText('$0');
  // Its peg's empty, so what's in front of them now is the firecrackers on the next one over.
  await expect(store).toHaveAttribute('data-at', 'firecracker');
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
  // The long walk that wants it calls in the morning. There's time for one more walk today.
  await expect(board.locator('.call')).toHaveCount(1);
  await expect(board.locator('.purse')).toContainText('$0');
  // It's at home now, and the next thing to do is to put it in the car.
  await expect(board.locator('.quest:not([hidden])')).toContainText('Load the wide pusher');
  await picture(page, 'bought');
  await page.reload();
  await page.getByRole('button', { name: 'Career' }).tap();
  await logPicture(page, 'load quest');
  await board.getByRole('button', { name: 'Load the wide pusher' }).tap();
  const garage = page.getByRole('region', { name: 'Garage' });
  await expect(garage.locator('.news')).toContainText('Load it in the trunk');
  await expect(garage).toHaveAttribute('data-load', 'red');
  await garage.locator('.purse').tap();
  await logPicture(page, 'load it');
  await garage.locator('.tools').getByRole('button', { name: 'Wide pusher' }).tap();
  await expect(garage.locator('.news')).toContainText('In it goes!');
  await expect(garage).toHaveAttribute('data-load', 'red pusher');
  await seeCalls(page);
  await expect(board.locator('.quest:not([hidden])')).toHaveCount(1);
  await takeFirstJob(page);
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Push');
  await expect(page.locator('#hud .tool')).toContainText('Shovel');
  await picture(page, 'third-job');
});

test('the gold place is never empty, and fits over a full board on any phone without reading as a job', async ({
  page,
}) => {
  const five = ['birch', 'hawthorn', 'juniper', 'halloran', 'alder'];
  for (const [calls, money, says] of [
    [five, 60, 'Get the wide pusher'],
    [five.slice(0, 2), 60, 'Get the wide pusher'],
    [five, 20, 'Saving for the wide pusher'],
    [five.slice(0, 2), 20, 'Saving for the wide pusher'],
  ] as const) {
    await page.addInitScript(
      (text) => {
        localStorage.setItem('snow-day-career', text);
      },
      JSON.stringify({
        ...{ version: 1, day: 4, money, tools: ['red'], load: ['red'], worked: [], calls },
        ...{ done: ['alder', 'hall', 'juniper'], everybody: 2, storm: 'fresh', night: 4 },
        been: everywhere,
        taught: everyLesson,
      }),
    );
    await openMain(page);
    await page.getByRole('button', { name: 'Career' }).tap();
    const board = boardOf(page);
    const quest = board.locator('.quest:not([hidden])');
    await expect(quest).toHaveCount(1);
    await expect(quest).toContainText(says);
    await expect(quest).toContainText(money < 45 ? '$20 of $45' : 'your next step: $45');
    await expect(quest).not.toContainText('ouble');
    // There's nothing to press till they can pay for it.
    await expect(board.getByRole('button', { name: 'the wide pusher' })).toHaveCount(
      money < 45 ? 0 : 1,
    );
    await expect(board.locator('.story')).toHaveCount(0);
    for (const [width, height] of [
      [986, 443],
      [844, 390],
      [740, 360],
      [667, 375],
    ] as const) {
      await page.setViewportSize({ width, height });
      const size = `${says}, ${String(calls.length)} callers, ${String(width)} by ${String(height)}`;
      await logPicture(page, `quest ${size}`);
      const boxes = await board
        .locator('.call, .quest:not([hidden]), footer button:not([hidden])')
        .evaluateAll((all) =>
          all.map((el) => {
            const { top, bottom, left, right } = el.getBoundingClientRect();
            const cut = [...el.children].some((c) => c.scrollWidth > c.clientWidth + 1);
            return { top, bottom, left, right, cut };
          }),
        );
      for (const [i, b] of boxes.entries()) {
        expect.soft(b.cut, `words cut off, ${size}`).toBe(false);
        expect.soft(b.bottom, `below the screen, ${size}`).toBeLessThanOrEqual(height);
        expect.soft(b.left, size).toBeGreaterThanOrEqual(0);
        expect.soft(b.right, size).toBeLessThanOrEqual(width);
        for (const o of boxes.slice(i + 1)) {
          const over = b.left < o.right && o.left < b.right && b.top < o.bottom && o.top < b.bottom;
          expect.soft(over, `one over another, ${size}`).toBe(false);
        }
      }
    }
  }
});

test('a playtest can start with the pusher just bought, and the first long walk says what it is for', async ({
  page,
}) => {
  await openMain(page, '/?with=pusher', true);
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = boardOf(page);
  const news = newsOf(page);
  // The town hall's new to them as well.
  await expect(news).toContainText('The town hall needs you');
  await putAway(page);
  await board.locator('.call').filter({ hasText: 'Town hall' }).tap();
  await skipDrive(page);
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Push');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await page.getByRole('button', { name: 'Pick another job' }).tap();
  const long = board.locator('.call').filter({ hasText: 'Mr. Pruitt' });
  await expect(long).toContainText('$50');
  await long.tap();
  await expect(board).toBeHidden();
  await skipDrive(page);
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Push');
});

test('something new comes up on a card that has to be read before it can be put away', async ({
  page,
}) => {
  // Drawn in software, three seconds can be gone before the first key's down, so here they last till they're let go.
  await page.addInitScript(() => {
    const held: (() => void)[] = [];
    const real = window.setTimeout.bind(window);
    window.setTimeout = ((does: () => void, ms = 0) => {
      if (![1000, 2000, 3000].includes(ms)) return real(does, ms);
      held.push(does);
      return -1;
    }) as typeof setTimeout;
    Object.assign(window, {
      letGo: () => {
        for (const does of held.splice(0).reverse()) does();
      },
    });
  });
  await saved(page, {
    ...{ version: 1, day: 2, money: 20, tools: ['red'], load: ['red'], worked: [] },
    ...{ storm: 'fresh', night: 2, done: ['alder', 'birch'], calls: ['hall', 'birch', 'grange'] },
    ...{ everybody: null, taught: ['few'] },
  });
  await openMain(page, '/', true);
  await page.getByRole('button', { name: 'Career' }).tap();
  const [board, news] = [boardOf(page), newsOf(page)];
  await expect(news).toBeVisible();
  const ok = news.getByRole('button', { name: 'Hold to close' });
  // Whatever they press meanwhile, and wherever, it stays put, and so does what's behind it.
  await expect(ok).toBeDisabled();
  for (const key of ['Enter', 'Escape', 'Space', 'KeyE', 'KeyR', 'KeyM', 'Digit1'])
    await page.keyboard.press(key);
  await page.touchscreen.tap(8, 8);
  await expect(news).toBeVisible();
  await expect(news).toContainText('The town hall needs you');
  await expect(news).toContainText('Green marks a mission');
  await picture(page, 'card-waits');
  await page.evaluate(() => {
    (window as unknown as { letGo: () => void }).letGo();
  });
  await expect(ok).toBeEnabled();
  // Its picture is there, and it all fits on any phone.
  await expect
    .poll(() => news.locator('img').evaluate((el: HTMLImageElement) => el.naturalWidth))
    .toBeGreaterThan(0);
  for (const [width, height] of [
    [960, 432],
    [740, 360],
    [568, 320],
  ] as const) {
    await page.setViewportSize({ width, height });
    const size = `${String(width)} by ${String(height)}`;
    const box = await news.locator('article').boundingBox();
    if (!box) throw new Error('No card');
    expect.soft(box.y, size).toBeGreaterThanOrEqual(0);
    expect.soft(box.y + box.height, size).toBeLessThanOrEqual(height);
    expect.soft(box.x + box.width, size).toBeLessThanOrEqual(width);
    expect.soft((await ok.boundingBox())?.height, size).toBeGreaterThanOrEqual(44);
    await picture(page, `card, ${size}`);
    if (width === 740) await logPicture(page, 'card');
  }
  // A stray tap on it, or a key only pressed, is no reason for it to go.
  await ok.tap();
  await page.keyboard.press('Enter');
  await nextFrame(page);
  await expect(news).toBeVisible();
  await putAway(page);
  // The board's as it was, with the town hall on it all by itself, and nobody's told twice.
  await expect(board.locator('.call')).toHaveCount(1);
  await expect(board.locator('.call')).toContainText('Town hall');
  await picture(page, 'by-itself');
  await board.getByRole('button', { name: 'Main screen' }).tap();
  await page.getByRole('button', { name: 'Career' }).tap();
  await expect(board).toBeVisible();
  await expect(news).toBeHidden();
});

test('the yard waits behind a card about the snow, which comes once they have looked round', async ({
  page,
}) => {
  await saved(page, {
    ...{ version: 1, day: 3, money: 20, tools: ['red'], load: ['red'], worked: [] },
    ...{ storm: 'wet', night: 3, done: ['alder', 'hall'], calls: ['birch', 'hawthorn', 'grange'] },
    ...{ everybody: 2, taught: ['few', 'mission', 'everybody'] },
  });
  await openMain(page, '/', true);
  await page.getByRole('button', { name: 'Career' }).tap();
  const news = newsOf(page);
  await takeFirstJob(page);
  await expect(news).toContainText('Wet snow is heavy');
  await picture(page, 'card-in-yard');
  await expect(news.getByRole('button', { name: 'Hold to close' })).toBeEnabled();
  // A key does as well as a finger. The card said it, so nobody has to say it again.
  await page.keyboard.down('Enter');
  await expect(news).toBeHidden();
  await page.keyboard.up('Enter');
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Shovel');
  await expect(page.locator('.toast')).not.toContainText('heavy stuff');
  const kept = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  const { taught } = JSON.parse(kept ?? '{}') as { taught: string[] };
  expect(taught).toEqual(expect.arrayContaining(['few', 'mission', 'everybody', 'wet']));
});

test("Mr. Linden's driveway waits for the snowblower, says what that's for, and gas is paid for as it burns", async ({
  page,
}) => {
  const tools = ['red', 'pusher', 'brush', 'blower'];
  await saved(page, {
    ...{ version: 1, day: 7, money: 20, tools, load: tools, rides: ['truck'], worked: [] },
    ...{ storm: 'fresh', night: 7, calls: ['linden', 'birch', 'grange'] },
    done: ['alder', 'hall', 'juniper', 'pruitt', 'rink', 'grange', 'tamarack', 'mill', 'laurel'],
    ...{
      everybody: 2,
      taught: ['few', 'mission', 'everybody', 'store', 'longWalk', 'wet', 'deep'],
    },
  });
  await openMain(page, '/', true);
  await page.getByRole('button', { name: 'Career' }).tap();
  const first = boardOf(page).locator('.call').first();
  await expect(first).toContainText('Double pay: first time');
  await expect(first).toContainText('His whole driveway! Bring the snowblower');
  await picture(page, 'driveway-mission');
  await takeFirstJob(page);
  const news = newsOf(page);
  await expect(news).toContainText('Time for the snowblower');
  await picture(page, 'card-snowblower');
  await putAway(page);
  // It's what they start with here, and it starts costing them once it's at work.
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-main', 'Blow');
  const clipboard = page.getByRole('button', { name: /^Clipboard/ });
  await expect(clipboard).not.toHaveAttribute('aria-label', /Gas/);
  // What they have, and what it'll cost them, is there before they start.
  const cost = page.locator('.cost');
  await expect(cost).toContainText('$20Gas, $5 a minute');
  const button = await page.locator('#hud .main').boundingBox();
  if (!button) throw new Error('The big button is not on the screen');
  const touchPoints = [{ x: button.x + button.width / 2, y: button.y + button.height / 2 }];
  const thumb = await page.context().newCDPSession(page);
  await thumb.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints });
  await expect(clipboard).toHaveAttribute('aria-label', /Gas -\$\d/);
  await expect(cost.locator('b')).toHaveText(/^\$1\d$/);
  await thumb.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
  await picture(page, 'gas-on-the-bill');
});

test('an icy job pays more, and what they shake out is paid for as it goes', async ({ page }) => {
  // The shaker's just been bought, and it froze overnight.
  await openMain(page, '/?with=salt');
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = boardOf(page);
  await expect(board.locator('.news')).toContainText('it froze hard underneath');
  const first = board.locator('.call').first();
  await expect(first).toContainText('Icy');
  await expect(first).toContainText('$45');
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
  // A step at a time, each one seen before the next. Drawn in software a frame can take over a second, and two steps in
  // one of those are all the way round and back to the shovel.
  for (let i = 0; i < 4; i++) {
    const was = (await body.getAttribute('data-main')) ?? '';
    if (was === 'Salt') break;
    await page.keyboard.press('KeyB');
    await expect(body).not.toHaveAttribute('data-main', was);
  }
  await expect(body).toHaveAttribute('data-main', 'Salt');
  const clip = page.locator('.clip em');
  await expect(clip).toBeEmpty();
  await page.keyboard.down('KeyV');
  await expect(clip).toHaveText(/^Ice melt -\$\d/);
  await page.keyboard.up('KeyV');
  await picture(page, 'ice-melt');
});

test('the shaker can be bought before the steel shovel', async ({ page }) => {
  await saved(page, { version: 1, day: 2, money: 20, tools: ['red'], worked: [] });
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  await boardOf(page).getByRole('button', { name: 'Visit the store' }).tap();
  const store = page.getByRole('region', { name: 'Store' });
  await walkUpTo(page, 'pusher');
  // It hangs furthest to the left.
  await stepAlongTo(page, 'salt');
  await picture(page, 'store-shaker');
  await store.getByRole('button', { name: 'Buy it' }).tap();
  await expect(store.locator('.purse')).toContainText('$5');
  const text = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  expect(JSON.parse(text ?? '')).toMatchObject({ tools: ['red', 'salt'] });
});

test("the first freeze is on TV in the morning, and it's off as soon as they say", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  // The link opens right on that morning.
  await readCards(page);
  await page.goto('/?day=freeze');
  const tv = page.getByRole('region', { name: 'The morning weather' });
  await expect(tv).toBeVisible();
  await expect(tv.locator('.says')).not.toBeEmpty();
  await picture(page, 'morning-weather');
  await tv.getByRole('button', { name: 'Turn it off' }).tap();
  // Then it's the garage, and what's next is what he told them to get.
  const garage = page.getByRole('region', { name: 'Garage' });
  await expect(garage).toBeVisible();
  await expect(tv).toBeHidden();
  await expect(page.locator('#hud > .next-up')).toContainText('ice melt shaker');
  await expect(page.locator('#hud > .next-up')).toContainText('It freezes tonight');
  expect(errors).toEqual([]);
});

test('the TV goes off with a key too', async ({ page }) => {
  await page.goto('/?day=freeze');
  const tv = page.getByRole('region', { name: 'The morning weather' });
  await expect(tv.locator('.says')).not.toBeEmpty();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('region', { name: 'Garage' })).toBeVisible();
  await expect(tv).toBeHidden();
});

test('chapter two opens with a text from Mr. Linden, and then the snowblower is what comes next', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await readCards(page);
  await page.goto('/?day=chapter2');
  const alarm = page.getByRole('region', { name: 'Alarm' });
  await expect(alarm.locator('.text')).toContainText('Mr. Linden');
  await expect(alarm.locator('.text')).toContainText('Put a snowblower in the back');
  await picture(page, 'chapter-two-text');
  await alarm.getByRole('button', { name: 'Shut it off' }).tap();
  // Its name's up over the garage as the door rises, with nothing on top of it, and then that's all theirs again.
  const title = page.locator('.chapter');
  await expect(title.locator('h2')).toHaveText('Chapter two');
  await expect(title).toBeVisible();
  const garage = page.getByRole('region', { name: 'Garage' });
  await expect(garage).toBeHidden();
  await picture(page, 'chapter-two');
  await expect(title).toBeHidden({ timeout: 60_000 });
  await expect(garage).toBeVisible();
  await expect(page.locator('#hud > .next-up')).toContainText('Get the snowblower');
  expect(errors).toEqual([]);
});

test("a hint waits till Mr. Linden's finished, and the gas keeps clear of what's next", async ({
  page,
}) => {
  await readCards(page);
  await page.goto('/?day=driveway');
  await takeFirstJob(page);
  await expect(page.locator('.toast.said.on')).toContainText('mailbox');
  await expect(page.locator('#hud > .hint')).toHaveCSS('opacity', '0');
  const [cost, next] = [page.locator('.cost.on'), page.locator('#hud > .next-up')];
  await expect(cost).toContainText('of gas in the tank');
  const [a, b] = [await cost.boundingBox(), await next.boundingBox()];
  if (!a || !b) throw new Error('One of them is not on the screen');
  expect(a.y).toBeGreaterThanOrEqual(b.y + b.height);
  await picture(page, 'driveway-asks');
});

test('snowshoes go on their feet, and not in the trunk', async ({ page }) => {
  await saved(page, {
    ...{ version: 1, day: 2, money: 50, tools: ['red', 'pusher'], load: ['red', 'pusher'] },
    worked: [],
  });
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  await boardOf(page).getByRole('button', { name: 'Visit the store' }).tap();
  const store = page.getByRole('region', { name: 'Store' });
  await expect(store).toBeVisible();
  // They hang to the left of the brush.
  await stepAlongTo(page, 'snowshoes');
  await picture(page, 'store-snowshoes');
  await store.getByRole('button', { name: 'Buy it' }).tap();
  await expect(store).toContainText("The snowshoes are yours, and they're on your feet");
  await expect(store.locator('.purse')).toContainText('$0');
  const text = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  expect(JSON.parse(text ?? '')).toMatchObject({ snowshoes: true, load: ['red', 'pusher'] });
});

test('firecrackers are a dollar each, by the bunch, and never more than there is money for', async ({
  page,
}) => {
  await saved(page, { version: 1, day: 2, money: 14, tools: ['red'], load: ['red'], worked: [] });
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  await boardOf(page).getByRole('button', { name: 'Visit the store' }).tap();
  const store = page.getByRole('region', { name: 'Store' });
  await expect(store).toBeVisible();
  // They hang just to the left of the pusher.
  await stepAlongTo(page, 'firecracker');
  await expect(store.locator('.ware')).toContainText('$1 each');
  await expect(store.locator('.ware')).toContainText('You have none');
  // One, ten, or as many as they have the money for, and it says what that comes to.
  const many = store.getByRole('group', { name: 'How many' }).getByRole('button');
  await expect(many).toHaveText(['1', '10', '14']);
  await expect(store.getByRole('button', { name: 'Buy 10 for $10' })).toBeVisible();
  await many.nth(2).tap();
  await expect(store.getByRole('button', { name: 'Buy 14 for $14' })).toBeVisible();
  await many.nth(1).tap();
  await picture(page, 'store-firecrackers');
  await store.getByRole('button', { name: 'Buy 10 for $10' }).tap();
  await expect(store.locator('.ware')).toContainText('You have 10');
  await expect(store.locator('.purse')).toContainText('$4');
  await expect(many).toHaveText(['1', '4']);
  // By key as well: one press goes round them, and there's nothing left to buy after that.
  const buy = store.locator('.buy');
  const four = (await buy.innerText()).includes('4');
  if (!four) await page.keyboard.press('KeyQ');
  await expect(buy).toContainText('Buy 4 for $4');
  await page.keyboard.press('KeyE');
  await expect(store.locator('.purse')).toContainText('$0');
  await expect(store.getByRole('button', { name: '$1 more to go' })).toBeDisabled();
  const text = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  expect(JSON.parse(text ?? '')).toMatchObject({ money: 0, stash: { firecracker: 14 } });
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
  // The steel shovel hangs to the left of it. It says what it's for, and that it opens up better paid jobs.
  await stepAlongTo(page, 'steel');
  await expect(store).toContainText('Icy jobs pay $10 more');
  await expect(store.locator('.purse')).toContainText('$0');
  await picture(page, 'store-steel');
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
  await seeCalls(page);
  await expect(board.getByRole('heading')).toHaveText('Day 1');
  await expect(board.locator('.purse')).toContainText('$0');
  await expect(board.locator('.call')).toHaveCount(1);
});

test('what is next in Career is on the screen wherever they are, and says the same everywhere', async ({
  page,
}) => {
  await saved(page, {
    ...{ version: 1, day: 4, money: 30, tools: ['red'], load: ['red'], worked: [] },
    ...{ storm: 'fresh', night: 4, calls: ['alder', 'birch'], everybody: 2 },
    ...{ done: ['alder', 'hall', 'juniper'], taught: everyLesson },
  });
  await openMain(page);
  const next = page.locator('#hud > .next-up');
  await expect(next).toBeHidden();
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = boardOf(page);
  await expect(board.locator('.ahead')).toContainText('Next: Saving for the wide pusher');
  // The board has the gold place for it.
  await expect(next).toBeHidden();
  const says = /Get the wide pusher\s*\$45, you have \$30\. Then Mr\. Pruitt's mission/;
  await board.getByRole('button', { name: 'Garage' }).tap();
  await expect(next).toContainText(says);
  await picture(page, 'next-garage');
  await seeCalls(page);
  await board.getByRole('button', { name: 'Visit the store' }).tap();
  await expect(page.getByRole('region', { name: 'Store' })).toBeVisible();
  await expect(next).toContainText(says);
  await picture(page, 'next-store');
  await page.getByRole('button', { name: 'Leave' }).tap();
  await takeFirstJob(page);
  await expect(next).toContainText(says);
  // Clear of everything else up there, on the smallest phone as well.
  for (const [width, height] of [
    [844, 390],
    [667, 375],
  ] as const) {
    await page.setViewportSize({ width, height });
    for (const other of ['.gear', '.problem', '.to-map', '.clip'])
      await apart(next, page.locator(`#hud > ${other}`));
  }
  await picture(page, 'next-yard');
  await page.getByRole('button', { name: 'Settings' }).tap();
  const settings = page.getByRole('region', { name: 'Settings' });
  await expect(settings.locator('.next-up')).toBeVisible();
  await expect(settings.locator('.next-up')).toContainText(says);
  await picture(page, 'next-settings');
});

// Three of the missions in the middle of chapter one. One's only part of its yard, and one's all ice.
for (const [id, name, line, asks, done] of [
  ['juniper', 'Miss Juniper', 'Path to hens', 'my hens are buried', 2],
  ['rink', 'Mrs. Alder', 'Walkway', 'skating rink', 4],
  ['grange', 'The Grange', 'Walkway', 'Dance tonight', 5],
] as const)
  test(`the mission for ${name} says what it is for, and is only that`, async ({ page }) => {
    await saved(page, {
      ...{ version: 1, day: 5, money: 5, tools: ['red'], load: ['red'], worked: [] },
      ...{ storm: 'fresh', night: 4, calls: [id, 'birch', 'alder'], everybody: 2 },
      ...{
        done: ['alder', 'hall', 'juniper', 'pruitt', 'rink'].slice(0, done),
        taught: everyLesson,
      },
    });
    await openMain(page);
    await page.getByRole('button', { name: 'Career' }).tap();
    const first = boardOf(page).locator('.call').first();
    await expect(first).toContainText(name);
    await expect(first).toContainText('Double pay');
    await takeFirstJob(page);
    await expect(page.locator('.toast.on')).toContainText(asks);
    await expect(page.locator('.clip')).toContainText(line);
    await expect(page.locator('.clip li')).toHaveCount(1);
    await picture(page, `mission-${id}`);
  });

// It's the one thing that's ever said about a save, and only when what they had really isn't there.
for (const [what, text, says] of [
  ['will not open', '{"version":1,"day":', "Your last save wouldn't open"],
  ['a newer game made', '{"version":99,"day":9,"money":400,"tools":["red"]}', 'Reload to play on'],
] as const)
  test(`a save that ${what} is never lost, and the main screen says so`, async ({ page }) => {
    await page.addInitScript((old) => {
      if (!localStorage.getItem('snow-day-career')) localStorage.setItem('snow-day-career', old);
    }, text);
    await openMain(page);
    const career = page.getByRole('button', { name: 'Career' });
    await expect(career).toContainText(says);
    for (const [width, height] of [
      [568, 320],
      [667, 375],
    ] as const) {
      await page.setViewportSize({ width, height });
      for (const each of ['h1', '.mode:last-of-type', '.friend'])
        await expect(page.locator(`.home ${each}`).first()).toBeInViewport({ ratio: 1 });
    }
    await picture(page, `save-${what.replaceAll(' ', '-')}`);
    await career.tap();
    await page.getByRole('button', { name: 'Shut it off' }).tap();
    const kept = await page.evaluate(() => Object.values(localStorage) as string[]);
    expect(kept.some((each) => each === text || each.includes(JSON.stringify(text)))).toBe(true);
  });
