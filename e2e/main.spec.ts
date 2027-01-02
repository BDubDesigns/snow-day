import { expect, type Locator, type Page, test } from '@playwright/test';
import { beenAround, getUp, logPicture, openMain, scoopAndThrow, takeFirstJob } from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

test('Career starts with only the red shovel, and Settings leads back to the main screen', async ({
  page,
}) => {
  await beenAround(page);
  await openMain(page);
  const main = page.getByRole('region', { name: 'Main screen' });
  const stay = main.getByRole('button', { name: 'Keep shoveling' });
  await expect(stay).toBeHidden();
  await picture(page, 'main-screen');
  await getUp(page);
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
  // They've had the lessons, and haven't been anywhere yet, so there's nothing to ask about the way there.
  await beenAround(page, []);
  await openMain(page);
  const main = page.getByRole('region', { name: 'Main screen' });
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  await main.getByRole('button', { name: 'Arcade' }).tap();
  await expect(storms).toBeVisible();
  await picture(page, 'arcade');
  await storms.getByRole('button', { name: 'Back' }).tap();
  await expect(main).toBeVisible();
  await expect(storms).toBeHidden();

  // The same with a keyboard: 2 is Career, Space shuts its alarm off, and Escape's the button for the board. 1's the first
  // job on that, R goes back to it, and Escape leaves it.
  const board = page.getByRole('region', { name: 'Job board' });
  const alarm = page.getByRole('region', { name: 'Alarm' });
  await page.keyboard.press('2');
  await expect(alarm).toBeVisible();
  // The look round town makes way for it.
  await expect(page.locator('body')).not.toHaveAttribute('data-tour');
  await page.keyboard.press('Space');
  await expect(page.getByRole('region', { name: 'Garage' })).toBeVisible();
  await page.keyboard.press('Escape');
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

/** Plugs in a pretend controller. What comes back presses one of its buttons. */
async function holdPad(page: Page): Promise<(button: number) => Promise<void>> {
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { id: 'Pro Controller', mapping: '', index: 0, connected: true, buttons };
    Object.assign(window, { pad: { ...pad, axes: [0, 0, 0, 0] } });
    navigator.getGamepads = () => [(window as unknown as { pad: Gamepad }).pad];
  });
  // Down for two frames, and then up for two, so each has been looked at. All in the page, since on a slow
  // one the wait for word from here can be long enough to count as holding it down.
  return (button) =>
    page.evaluate(async (b) => {
      const { pad } = window as unknown as {
        pad: { buttons: { pressed: boolean; value: number }[] };
      };
      for (const value of [1, 0]) {
        pad.buttons[b] = { pressed: value === 1, value };
        for (let i = 0; i < 2; i++) await new Promise((next) => requestAnimationFrame(next));
      }
    }, button);
}

test('a controller turns off the morning weather, and it says with what', async ({ page }) => {
  const tap = await holdPad(page);
  await page.goto('/?day=freeze');
  const tv = page.getByRole('region', { name: 'The morning weather' });
  await expect(tv).toBeVisible();
  // Any of its buttons shows it's a controller they're on. Down does nothing else here.
  await tap(13);
  await expect(tv.locator('kbd')).toHaveText('A');
  await tap(1);
  await expect(page.getByRole('region', { name: 'Garage' })).toBeVisible();
  await expect(tv).toBeHidden();
});

test('a controller works the main screen', async ({ page }) => {
  const tap = await holdPad(page);
  await beenAround(page, []);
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
  // The alarm says which of its buttons to press, and then they're up.
  const garage = page.getByRole('region', { name: 'Garage' });
  await expect(page.getByRole('region', { name: 'Alarm' }).locator('kbd')).toHaveText('A');
  await tap(1);
  await expect(garage.locator('.out')).toHaveText('Job boardB');
  await tap(0);
  // The first neighbor is ready to take.
  const board = page.getByRole('region', { name: 'Job board' });
  await expect(board.locator('.call')).toHaveClass(/picked/);
  await tap(1);
  await expect(board).toBeHidden();
  // Plus opens Settings from the yard.
  await tap(9);
  await expect(page.getByRole('region', { name: 'Settings' })).toBeVisible();
});

test('with a controller, the list of what is in the trunk stays put while they go down it', async ({
  page,
}) => {
  const tap = await holdPad(page);
  await page.setViewportSize({ width: 986, height: 443 });
  await page.goto('/?home&with=salt');
  const garage = page.getByRole('region', { name: 'Garage' });
  await expect(garage).toBeVisible();
  // The first press only says that there's a controller, and then it's drawn and not written out.
  await tap(13);
  await expect(garage.locator('.purse kbd')).toHaveText('X');
  await tap(3);
  const rows = garage.locator('.tools.on button');
  await expect(rows.first()).toHaveClass(/picked/);
  const names = (): Promise<number[][]> =>
    rows.locator('span').evaluateAll((all) =>
      all.map((el) => {
        const { left, top, width, height } = el.getBoundingClientRect();
        return [left, top, width, height].map(Math.round);
      }),
    );
  await page.waitForTimeout(400);
  const was = await names();
  // Every name fits on the one line.
  expect(Math.max(...was.map(([, , , h]) => h ?? 0))).toBeLessThan(26);
  await picture(page, 'the trunk with a controller');
  await tap(13);
  await expect(rows.nth(1)).toHaveClass(/picked/);
  expect(await names()).toEqual(was);
});

test('with a controller, minus brings up the map, and nothing on the screen is there to touch', async ({
  page,
}) => {
  const tap = await holdPad(page);
  await openMain(page);
  await expect(page.getByRole('button', { name: 'Arcade' })).toHaveClass(/picked/);
  // The first press only says that there's a controller. It's the next one that does something.
  await tap(1);
  await tap(1);
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  await expect(storms.locator('.card').first()).toHaveClass(/picked/);
  await tap(1);
  await expect(storms).toBeHidden();
  await expect(page.getByRole('button', { name: 'Settings' })).toBeHidden();
  await expect(page.locator('.clip')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Map', exact: true })).toBeHidden();
  await picture(page, 'with a controller');
  const map = page.getByRole('region', { name: 'Map' });
  await tap(8);
  await expect(map).toBeVisible();
  await tap(8);
  await expect(map).toBeHidden();
});

test('up and down go between the rows on the setup screen, and left and right along one', async ({
  page,
}) => {
  await openMain(page);
  await page.getByRole('button', { name: 'Arcade' }).tap();
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  const cards = storms.locator('.card');
  const houses = storms.locator('.which button');
  const [ice, plow] = [0, 1].map((i) => storms.getByRole('switch').nth(i)) as [Locator, Locator];
  const noRoad = storms.getByRole('button', { name: 'None' });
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
  // Each switch goes by itself, whichever way the other one is.
  await page.keyboard.press('ArrowDown');
  await expect(plow).toHaveClass(/picked/);
  await page.keyboard.press('ArrowRight');
  await expect(plow).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowLeft');
  await expect(plow).toHaveAttribute('aria-checked', 'false');
  await expect(ice).toHaveAttribute('aria-checked', 'true');
  await page.keyboard.press('ArrowDown');
  await expect(noRoad).toHaveClass(/picked/);
  await page.keyboard.press('ArrowDown');
  await expect(storms.getByRole('button', { name: 'Back' })).toHaveClass(/picked/);
  // All the way back up, to the house that's chosen and the card they were on.
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('ArrowUp');
  await expect(houses.nth(1)).toHaveClass(/picked/);
  await page.keyboard.press('ArrowUp');
  await expect(cards.nth(2)).toHaveClass(/picked/);
  await page.keyboard.press('Enter');
  await expect(storms).toBeHidden();
});

test('a full job board and every yard there is still fit on a small phone', async ({ page }) => {
  // They own everything, it's an icy morning, and six people have called.
  await page.addInitScript(
    (text) => {
      if (!localStorage.getItem('snow-day-career')) localStorage.setItem('snow-day-career', text);
    },
    JSON.stringify({
      version: 1,
      day: 12,
      money: 1240,
      tools: ['red', 'pusher', 'brush', 'steel', 'blower', 'salt'],
      rides: ['truck'],
      plow: true,
      thrower: true,
      opened: true,
      worked: [],
      // One of them's a mission that pays double, and another's in a rush.
      ...{ storm: 'wet', night: 11 },
      rush: { id: 'hall', by: 'morning', day: 12 },
      done: ['alder', 'hall', 'juniper', 'pruitt', 'rink', 'grange', 'tamarack', 'mill', 'laurel'],
      calls: ['linden', 'hall', 'birch', 'hawthorn', 'loop', 'manor'],
    }),
  );
  const sizes = [
    [960, 432],
    [844, 390],
    [740, 360],
    [667, 375],
  ] as const;
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  const calls = page.getByRole('region', { name: 'Job board' }).locator('.call');
  await expect(calls).toHaveCount(6);
  await expect(calls.first()).toContainText('Mission');
  await expect(calls.nth(1)).toContainText('Due by 9 AM');
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const size = `${String(width)} by ${String(height)}`;
    const boxes = await calls.evaluateAll((all) =>
      all.map((el) => {
        const { top, bottom, left, right } = el.getBoundingClientRect();
        const cut = [...el.children].some((c) => c.scrollWidth > c.clientWidth + 1);
        // What's gold or due is written on the picture, and so is the pay.
        const [tags, pays] = ['em', 'i'].map((t) => el.querySelector(t)?.getBoundingClientRect());
        const over = tags && pays ? tags.top < pays.bottom - 6 && tags.right > pays.left : false;
        return { top: Math.round(top), bottom, left, right, cut, over };
      }),
    );
    await picture(page, `six callers, ${size}`);
    if (height < 370) await logPicture(page, `callers ${String(width)}`);
    expect.soft(new Set(boxes.map((b) => b.top)).size, `one row, ${size}`).toBe(1);
    for (const b of boxes) {
      expect.soft(b.cut, `words cut off, ${size}`).toBe(false);
      expect.soft(b.over, `one over the other, ${size}`).toBe(false);
      expect.soft(b.bottom, `below the screen, ${size}`).toBeLessThanOrEqual(height);
      expect.soft(b.left).toBeGreaterThanOrEqual(0);
      expect.soft(b.right).toBeLessThanOrEqual(width);
    }
  }
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'ready');
  await page.getByRole('button', { name: 'Arcade' }).tap();
  const houses = page.getByRole('region', { name: 'Pick your storm' }).locator('.which button');
  await expect(houses).toHaveCount(17);
  for (const [width, height] of sizes) {
    await page.setViewportSize({ width, height });
    const size = `${String(width)} by ${String(height)}`;
    await picture(page, `every yard, ${size}`);
    const boxes = await houses.evaluateAll((all) =>
      all.map((el) => el.getBoundingClientRect().toJSON() as DOMRect),
    );
    for (const b of boxes) {
      expect.soft(b.bottom, `below the screen, ${size}`).toBeLessThanOrEqual(height);
      expect.soft(b.left).toBeGreaterThanOrEqual(0);
      expect.soft(b.right).toBeLessThanOrEqual(width);
    }
  }
});
