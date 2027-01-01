import { expect, type Page, test } from '@playwright/test';
import { logPicture, openMain, openYard, turnTo } from './yard';

/** One each: a picture of the yard drawn in software takes the best part of a minute. */
const picture = (page: Page, name: string): Promise<void> => logPicture(page, `settings ${name}`);

const pageNow = '.settings .page.now';

/** A finger dragged along by this much (px) from the middle of the page, at a finger's pace. It's still down after. */
async function drag(page: Page, from: { x: number; y: number }, by: number) {
  const finger = await page.context().newCDPSession(page);
  const send = async (type: 'touchStart' | 'touchMove' | 'touchEnd', x?: number): Promise<void> => {
    const touchPoints = x === undefined ? [] : [{ x, y: from.y }];
    await finger.send('Input.dispatchTouchEvent', { type, touchPoints });
  };
  await send('touchStart', from.x);
  for (let i = 1; i <= 8; i++) {
    await send('touchMove', from.x + (by * i) / 8);
    await page.waitForTimeout(30);
  }
  return () => send('touchEnd');
}

/** Settings, open over the yard on a big phone held sideways. */
async function openSettings(page: Page) {
  await page.setViewportSize({ width: 986, height: 443 });
  await openYard(page);
  await page.getByRole('button', { name: 'Settings' }).tap();
  const settings = page.getByRole('region', { name: 'Settings' });
  const now = page.locator(pageNow);
  await expect(now).toHaveAttribute('data-page', 'game');
  return { settings, now, back: settings.getByRole('button', { name: 'Back to the yard' }) };
}

test('each page fits on a phone, with the way out always there', async ({ page }) => {
  const { settings, back } = await openSettings(page);
  for (const name of ['Game', 'Graphics', 'Controls', 'Help'] as const) {
    const there = await turnTo(page, name);
    // The way out is there whichever page it is, and nothing runs off the side.
    await expect(back).toBeInViewport({ ratio: 1 });
    // It's small, up in the corner, and clear of the pages' edges.
    const arrow = await back.boundingBox();
    const deck = await settings.locator('.deck').boundingBox();
    expect(arrow?.width).toBeLessThanOrEqual(56);
    expect(arrow?.y).toBeLessThanOrEqual(20);
    expect((arrow?.x ?? 0) + (arrow?.width ?? 0)).toBeLessThanOrEqual(deck?.x ?? 0);
    expect(await there.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(1);
    for (const edge of await settings.locator('.edge').all())
      await expect(edge).toBeInViewport({ ratio: 0.95 });
    await picture(page, `${name}, phone`);
  }
});

test('a swipe turns the page, and a slider keeps its own', async ({ page }) => {
  const { settings, now, back } = await openSettings(page);
  // Halfway over, with the next page following the finger.
  const letGo = await drag(page, { x: 640, y: 330 }, -400);
  await picture(page, 'halfway, phone');
  await letGo();
  await expect(now).toHaveAttribute('data-page', 'graphics');
  await (
    await drag(page, { x: 300, y: 330 }, 400)
  )();
  await expect(now).toHaveAttribute('data-page', 'game');

  const speed = settings.getByRole('slider', { name: 'Look speed' });
  const was = await speed.inputValue();
  const box = await speed.boundingBox();
  if (!box) throw new Error('No slider');
  await (
    await drag(page, { x: box.x + 60, y: box.y + box.height / 2 }, 380)
  )();
  expect(Number(await speed.inputValue())).toBeGreaterThan(Number(was));
  await expect(now).toHaveAttribute('data-page', 'game');
  // What they'd picked is still picked the next time.
  const kept = await speed.inputValue();
  await back.tap();
  await expect(settings).toBeHidden();
  await page.reload();
  await expect(page.locator('body')).toHaveAttribute('data-view', 'ready');
  await page.getByRole('button', { name: 'Settings' }).tap();
  await expect(speed).toHaveValue(kept);
});

for (const [width, height, size] of [
  [667, 375, 'small phone'],
  [1280, 720, 'computer'],
] as const)
  test(`everything can be reached on a ${size}, with the keys`, async ({ page }) => {
    await openYard(page);
    const settings = page.getByRole('region', { name: 'Settings' });
    const now = page.locator(pageNow);
    await page.getByRole('button', { name: 'Settings' }).tap();
    await page.setViewportSize({ width, height });
    for (const name of ['game', 'graphics', 'controls', 'help']) {
      if (name !== 'game') await page.keyboard.press('e');
      await expect(now).toHaveAttribute('data-page', name);
      const over = await now.locator('.in').evaluate((el) => el.scrollWidth - el.clientWidth);
      expect(over, `${name}, ${size}`).toBeLessThanOrEqual(1);
      const cut = await settings
        .locator('.ways button:visible')
        .evaluateAll((all) => all.some((b) => b.scrollWidth > b.clientWidth + 1));
      expect(cut, `words cut off along the bottom, ${size}`).toBe(false);
      await now.evaluate((el) =>
        Promise.all(el.getAnimations({ subtree: true }).map((a) => a.finished)),
      );
      // On every edge the drawing, the button that turns to it and the name each have their own bit of it.
      const tight = await settings.locator('.edge').evaluateAll((edges) =>
        edges.flatMap((edge) => {
          const parts = [...edge.querySelectorAll('svg, kbd:not([hidden]), span')]
            .map((el) => el.getBoundingClientRect())
            .sort((a, b) => a.top - b.top);
          return parts.slice(1).filter((b, i) => b.top - (parts[i]?.bottom ?? 0) < 10).length
            ? [edge.textContent]
            : [];
        }),
      );
      expect(tight, `on the edges, ${size}`).toEqual([]);
      await picture(page, `${name}, ${size}`);
    }
    await page.keyboard.press('q');
    await expect(now).toHaveAttribute('data-page', 'controls');
    if (size === 'small phone') {
      const letGo = await drag(page, { x: 200, y: 200 }, 230);
      await picture(page, 'halfway, small phone');
      await letGo();
    }
    await page.keyboard.press('Escape');
    await expect(settings).toBeHidden();
  });

test('a controller goes through the pages, and one of its buttons can be changed and put back', async ({
  page,
}) => {
  await page.setViewportSize({ width: 986, height: 443 });
  await page.addInitScript(() => {
    const buttons = Array.from({ length: 17 }, () => ({ pressed: false, value: 0 }));
    const pad = { id: 'Pro Controller', mapping: '', index: 0, connected: true, buttons };
    Object.assign(window, { pad: { ...pad, axes: [0, 0, 0, 0] } });
    navigator.getGamepads = () => [(window as unknown as { pad: Gamepad }).pad];
  });
  const tap = (button: number): Promise<void> =>
    page.evaluate(async (b) => {
      const { pad } = window as unknown as {
        pad: { buttons: { pressed: boolean; value: number }[] };
      };
      for (const value of [1, 0]) {
        pad.buttons[b] = { pressed: value === 1, value };
        for (let i = 0; i < 2; i++) await new Promise((next) => requestAnimationFrame(next));
      }
    }, button);
  await openMain(page);
  const settings = page.getByRole('region', { name: 'Settings' });
  const now = page.locator(pageNow);
  await expect(page.getByRole('button', { name: 'Arcade' })).toHaveClass(/picked/);
  // The first press says there's one here, and Plus opens Settings.
  await tap(10);
  await tap(9);
  await expect(settings).toBeVisible();
  await tap(5);
  await tap(5);
  await expect(now).toHaveAttribute('data-page', 'controls');
  const job = (name: string) => settings.locator('.job').filter({ hasText: name });
  await expect(job('Clipboard')).toContainText('Minus');
  await picture(page, 'controls with a controller, phone');

  const board = job('Clipboard');
  await board.tap();
  await expect(board).toContainText('Press one');
  // X has something to do already, so it says what before anything changes.
  await tap(3);
  const told = settings.locator('.told');
  await expect(told).toContainText('X is already');
  await expect(board).toContainText('Minus');
  // Both answers are inside their box.
  expect(await told.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
  await picture(page, 'that button is taken, phone');
  // A does it.
  await tap(1);
  await expect(board).toContainText('X');
  await expect(job('Last tool')).toContainText('Minus');
  const pads = await page.evaluate(
    () => (JSON.parse(localStorage.getItem('snow-day-settings') ?? '{}') as { pads: object }).pads,
  );
  expect(pads).toMatchObject({ 'Pro Controller': { board: [3], swap: [8] } });
  await settings.getByRole('button', { name: 'Back to normal' }).tap();
  await settings.getByRole('button', { name: 'Put them back' }).tap();
  await expect(board).toContainText('Minus');
  await tap(0);
  await expect(settings).toBeHidden();
});
