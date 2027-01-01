import { expect, type Page, test } from '@playwright/test';
import {
  beenAround,
  everyLesson,
  everywhere,
  getUp,
  holdDown,
  logPicture,
  newsOf,
  nextFrame,
  openMain,
  putAway,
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

/**
 * A key down for a tenth of a second, and at least one whole frame, and then up till that's been drawn too. It's all done in
 * the page. From out here each press and letting go waits its turn behind a frame, and when those take a second, a step is
 * none at all or so many that it goes right by what hangs there.
 */
async function oneStep(page: Page, code: string): Promise<void> {
  await page.evaluate(async (code) => {
    const frame = (): Promise<number> => new Promise((drawn) => requestAnimationFrame(drawn));
    const press = (type: 'keydown' | 'keyup'): boolean =>
      window.dispatchEvent(new KeyboardEvent(type, { code, bubbles: true }));
    const from = performance.now();
    press('keydown');
    do await frame();
    while (performance.now() - from < 100);
    press('keyup');
    await frame();
    await frame();
  }, code);
}

/**
 * From in front of the pusher on up to the rack, then along it to the left a step at a time, till they're looking at
 * something. How far a step goes depends on how slow the machine is, so nobody counts them: once there's nothing in front of
 * them any more they've gone off the end of the rack, and turn back.
 */
async function stepAlongTo(page: Page, tool: string): Promise<void> {
  const store = page.getByRole('region', { name: 'Store' });
  await page.keyboard.down('KeyW');
  await page.waitForTimeout(1500);
  // However slow it is they only go so far in a frame, and short of the rack the coffee bar's in their way.
  for (let i = 0; i < 20; i++) await nextFrame(page);
  await page.keyboard.up('KeyW');
  let way = 'KeyA';
  // The peg they start in front of can be empty already.
  let saw = false;
  await expect(async () => {
    const sees = Boolean(await store.getAttribute('data-at'));
    if (saw && !sees) way = way === 'KeyA' ? 'KeyD' : 'KeyA';
    saw = sees;
    await oneStep(page, way);
    await expect(store).toHaveAttribute('data-at', tool, { timeout: 500 });
    // They glide on a little once the key's up, which can take them past it, so it has to be there once they've stopped as well.
    await page.waitForTimeout(400);
    for (let i = 0; i < 3; i++) await nextFrame(page);
    await expect(store).toHaveAttribute('data-at', tool, { timeout: 500 });
  }).toPass({ intervals: [100] });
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
  // It's the next thing to do, so it's over the neighbors, and goes there as well. Up to the pusher this time, straight
  // ahead on the back wall.
  const quest = board.getByRole('button', { name: 'Get the wide pusher' });
  await expect(quest).toContainText("It's $45");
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
  await expect(board.locator('.call')).toHaveCount(2);
  await expect(board.locator('.purse')).toContainText('$0');
  await expect(quest).toBeHidden();
  await picture(page, 'bought');
  await page.reload();
  await page.getByRole('button', { name: 'Career' }).tap();
  await takeFirstJob(page);
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Push');
  await expect(page.locator('#hud .tool')).toContainText('Shovel');
  await picture(page, 'third-job');
});

test('buying the pusher fits over a full board on any phone, and never reads as a job', async ({
  page,
}) => {
  const five = ['birch', 'hawthorn', 'juniper', 'grange', 'pruitt'];
  for (const calls of [five, five.slice(0, 2)]) {
    await page.addInitScript(
      (text) => {
        localStorage.setItem('snow-day-career', text);
      },
      JSON.stringify({
        ...{ version: 1, day: 3, money: 60, tools: ['red'], load: ['red'], worked: [], calls },
        ...{ done: ['alder', 'hall'], everybody: 2, storm: 'fresh', night: 3, been: everywhere },
        taught: everyLesson,
      }),
    );
    await openMain(page);
    await page.getByRole('button', { name: 'Career' }).tap();
    const board = boardOf(page);
    const quest = board.locator('.quest');
    await expect(quest).toContainText('Get the wide pusher');
    await expect(quest).not.toContainText('ouble');
    await expect(board.locator('.gold')).toHaveCount(0);
    for (const [width, height] of [
      [986, 443],
      [844, 390],
      [740, 360],
      [667, 375],
    ] as const) {
      await page.setViewportSize({ width, height });
      const size = `${String(calls.length)} callers, ${String(width)} by ${String(height)}`;
      await logPicture(page, `quest ${size}`);
      const boxes = await board
        .locator('.call, .quest, footer button:not([hidden])')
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
  await expect(news).toContainText('Gold jobs pay double');
  await expect(news).toContainText('due by 9 AM');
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
    ...{ everybody: 2, taught: ['few', 'gold', 'everybody'] },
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
  expect(taught).toEqual(expect.arrayContaining(['few', 'gold', 'everybody', 'wet']));
});

test("Mr. Linden's driveway waits for the snowblower, says what that's for, and gas is paid for as it burns", async ({
  page,
}) => {
  const tools = ['red', 'pusher', 'brush', 'blower'];
  await saved(page, {
    ...{ version: 1, day: 7, money: 20, tools, load: tools, rides: ['truck'], worked: [] },
    ...{ storm: 'fresh', night: 7, done: ['alder', 'hall'], calls: ['linden', 'birch', 'grange'] },
    ...{ everybody: 2, taught: ['few', 'gold', 'everybody', 'store', 'longWalk', 'wet', 'deep'] },
  });
  await openMain(page, '/', true);
  await page.getByRole('button', { name: 'Career' }).tap();
  const first = boardOf(page).locator('.call').first();
  await expect(first).toContainText('Pays double');
  await expect(first).toContainText('The driveway. Bring the snowblower');
  await picture(page, 'driveway-gold');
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

test('firecrackers are a dollar each, and holding the button buys a pocketful', async ({
  page,
}) => {
  await saved(page, { version: 1, day: 2, money: 4, tools: ['red'], load: ['red'], worked: [] });
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  await boardOf(page).getByRole('button', { name: 'Visit the store' }).tap();
  const store = page.getByRole('region', { name: 'Store' });
  await expect(store).toBeVisible();
  // They hang just to the left of the pusher.
  await stepAlongTo(page, 'firecracker');
  await expect(store.locator('.ware')).toContainText('$1 each');
  await store.getByRole('button', { name: 'Buy one. You have 0' }).tap();
  await expect(store.getByRole('button', { name: 'You have 1' })).toBeVisible();
  await expect(store).toContainText('1 firecracker in your coat pocket');
  // All the rest of it goes on more of them, and then it's no use holding on.
  await holdDown(page, store.locator('.buy'), () =>
    expect(store.locator('.purse')).toContainText('$0'),
  );
  await expect(store.getByRole('button', { name: '$1 more to go' })).toBeDisabled();
  await picture(page, 'store-firecrackers');
  const text = await page.evaluate(() => localStorage.getItem('snow-day-career'));
  expect(JSON.parse(text ?? '')).toMatchObject({ money: 0, stash: { firecracker: 4 } });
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
  await expect(store).toContainText('icy jobs start calling, for $10 more');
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
  await page.getByRole('button', { name: 'See who called' }).tap();
  await expect(board.getByRole('heading')).toHaveText('Day 1');
  await expect(board.locator('.purse')).toContainText('$0');
  await expect(board.locator('.call')).toHaveCount(1);
});
