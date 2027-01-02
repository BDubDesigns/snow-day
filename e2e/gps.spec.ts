import { expect, type Page, test } from '@playwright/test';
import { apart, everyLesson, getUp, logPicture, nextFrame, openMain, placeOn } from './yard';

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

const mapOf = (page: Page) => page.getByRole('region', { name: 'Map' });

test('the first job is a drive from home, with the way there on a small map and on the road', async ({
  page,
}) => {
  const errors: string[] = [];
  page.on('pageerror', (error) => errors.push(error.message));
  await openMain(page);
  await getUp(page);
  const board = page.getByRole('region', { name: 'Job board' });
  await board.locator('.call').first().tap();
  await expect(board).toBeHidden();
  // Straight to the wheel in their own driveway. Nobody's been there yet, so there's nothing to choose.
  await expect(mapOf(page)).toBeHidden();
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-main', 'Drift');
  const nav = page.locator('#hud .nav');
  const [small, says] = [nav.locator('canvas'), nav.locator('p')];
  await expect(says).toHaveText(/^\S \d+ ft$/);
  await picture(page, 'first drive');
  // It's off to the side, and clear of everything else on a small phone too.
  for (const [width, height] of [
    [740, 360],
    [667, 375],
  ] as const) {
    await page.setViewportSize({ width, height });
    await nextFrame(page);
    for (const other of ['.gear', '.problem', '.to-map', '.main', '.second', '.grab', '.opener']) {
      const there = page.locator(`#hud ${other}`).first();
      if (await there.isVisible()) for (const of of [small, says]) await apart(of, there);
    }
    await logPicture(page, `wheel ${String(width)}`);
  }
  expect(errors).toEqual([]);
});

test('the GPS shows a small map, the road, both or neither, and stays that way', async ({
  page,
}) => {
  await openMain(page);
  await getUp(page);
  await page.getByRole('region', { name: 'Job board' }).locator('.call').first().tap();
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Drift');
  const small = page.locator('#hud .nav canvas');
  await expect(small).toBeVisible();
  // One press after another goes through what it shows, by thumb and by key.
  const toast = page.locator('#hud .toast');
  await page.getByRole('button', { name: 'GPS', exact: true }).tap();
  await expect(toast).toHaveText('GPS: small map only');
  await expect(small).toBeVisible();
  await page.keyboard.press('KeyN');
  await expect(toast).toHaveText('GPS: on the road only');
  await expect(small).toBeHidden();
  await picture(page, 'on the road only');
  await page.keyboard.press('KeyN');
  await expect(toast).toHaveText('GPS off');
  await expect(small).toBeHidden();
  // It stays the way they left it.
  const gps = await page.evaluate(
    () => (JSON.parse(localStorage.getItem('snow-day-settings') ?? '{}') as { gps?: string }).gps,
  );
  expect(gps).toBe('off');
  await page.keyboard.press('KeyN');
  await expect(toast).toHaveText('GPS: map and road');
  await expect(small).toBeVisible();
});

test("what's next, the GPS button and a hint never cover one another, whatever the GPS shows", async ({
  page,
}) => {
  await page.addInitScript(
    (text) => {
      if (!localStorage.getItem('snow-day-career')) localStorage.setItem('snow-day-career', text);
    },
    JSON.stringify({
      ...{
        version: 1,
        day: 4,
        night: 4,
        money: 30,
        worked: [],
        done: ['alder', 'hall', 'juniper'],
      },
      ...{
        calls: ['birch', 'hawthorn'],
        everybody: 2,
        storm: 'fresh',
        tools: ['red'],
        load: ['red'],
      },
      // All they haven't heard yet is to follow the line, which is a hint with nothing on the screen to point at.
      taught: everyLesson.filter((id) => id !== 'line'),
    }),
  );
  await openMain(page);
  await page.addStyleTag({ content: '.next-up, .nav { transition: none !important; }' });
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = page.getByRole('region', { name: 'Job board' });
  await board.locator('.call').first().tap();
  await expect(page.locator('body')).toHaveAttribute('data-main', 'Drift');
  await expect(page.locator('#hud > .next-up')).toContainText('Get the wide pusher');
  const hint = page.locator('#hud > .coach');
  const gps = page.getByRole('button', { name: 'GPS', exact: true });
  for (const shows of ['map and road', 'small map only', 'on the road only', 'off']) {
    const small = shows === 'map and road' || shows === 'small map only';
    await expect(page.locator('#hud .nav canvas')).toBeVisible({ visible: small });
    // The button's there on glass with the map put away, since it's how to get that back.
    await expect(gps).toBeVisible();
    for (const [width, height] of [
      [844, 390],
      [667, 375],
      [568, 320],
    ] as const) {
      await page.setViewportSize({ width, height });
      await nextFrame(page);
      await nextFrame(page);
      const size = `${shows}, ${String(width)} by ${String(height)}`;
      if (shows !== 'off') {
        await expect(hint).toContainText('Follow the');
        // It looks for where there's room every so often, so it can take a moment.
        await expect
          .poll(async () => {
            const [next, line] = await Promise.all(
              [page.locator('#hud > .next-up'), hint].map((l) => l.boundingBox()),
            );
            return !!next && !!line && line.y >= next.y + next.height;
          }, `the hint is under what's next, ${size}`)
          .toBe(true);
      }
      // With the ring up as well, which has that corner while there's a street to plow.
      const over = await page.evaluate(() => {
        const ring = document.querySelector('#hud .ring') as HTMLElement;
        const was = ring.classList.contains('on');
        const all = [
          '.next-up',
          '.to-gps',
          '.nav canvas',
          '.nav p',
          '.ring',
          '.to-map',
          '.problem',
        ];
        return [false, true].flatMap((on) => {
          ring.classList.toggle('on', on);
          const boxes = all.flatMap((name) => {
            const el = document.querySelector(`#hud ${name}`);
            if (!el?.checkVisibility() || (name === '.ring' && !on)) return [];
            return [{ name, r: el.getBoundingClientRect() }];
          });
          ring.classList.toggle('on', was);
          return boxes.flatMap((a, i) =>
            boxes
              .slice(i + 1)
              .filter(
                // How far it is hangs off the foot of the map.
                ({ name, r }) =>
                  !(name.startsWith('.nav') && a.name.startsWith('.nav')) &&
                  a.r.left < r.right &&
                  r.left < a.r.right &&
                  a.r.top < r.bottom &&
                  r.top < a.r.bottom,
              )
              .map((b) => `${a.name} over ${b.name}${on ? ' with the ring' : ''}`),
          );
        });
      });
      expect.soft(over, size).toEqual([]);
      await logPicture(page, `gps ${size}`);
    }
    await gps.tap();
  }
});

test('somewhere they have been before is theirs to drive to or skip to', async ({ page }) => {
  await page.addInitScript(
    (text) => {
      if (!localStorage.getItem('snow-day-career')) localStorage.setItem('snow-day-career', text);
    },
    JSON.stringify({
      ...{ version: 1, day: 6, money: 90, worked: [], done: ['alder', 'hall', 'linden'] },
      ...{ calls: ['birch', 'hawthorn', 'grange'], storm: 'fresh', night: 6 },
      ...{ tools: ['red', 'pusher'], load: ['red', 'pusher'], been: ['home', 'single', 'short'] },
    }),
  );
  await openMain(page);
  await page.getByRole('button', { name: 'Career' }).tap();
  const board = page.getByRole('region', { name: 'Job board' });
  await board.locator('.call').filter({ hasText: 'The Birches' }).tap();
  const map = mapOf(page);
  const drive = map.getByRole('button', { name: 'Drive there' });
  await expect(drive).toBeVisible();
  for (const [width, height] of [
    [844, 390],
    [667, 375],
  ] as const) {
    await page.setViewportSize({ width, height });
    await expect(drive).toBeInViewport({ ratio: 1 });
    await expect(map.getByRole('button', { name: 'Fast travel' })).toBeInViewport({ ratio: 1 });
    // And neither's on top of the name, or what it says under that.
    for (const words of ['h2', 'p'])
      for (const name of ['Drive there', 'Fast travel'])
        await apart(map.locator(words), map.getByRole('button', { name }));
    await logPicture(page, `skip ${String(width)}`);
  }
  await drive.tap();
  await expect(map).toBeHidden();
  const body = page.locator('body');
  await expect(body).toHaveAttribute('data-main', 'Drift');
  await expect(page.locator('#hud .nav p')).toHaveText(/ft$/);
  // From the map they can skip to home as well. Somewhere they haven't been, it's the GPS that takes them.
  await page.keyboard.press('KeyM');
  await placeOn(map, 'Home').tap();
  await expect(map.getByRole('button', { name: 'Fast travel' })).toBeVisible();
  await map.getByRole('button', { name: 'Close' }).tap();
  await page.keyboard.press('KeyM');
  await picture(page, 'the map');
  await placeOn(map, 'Old maple').tap();
  await expect(map).toBeHidden();
  await expect(page.locator('#hud .toast')).toHaveText("GPS set: The Hallorans'");
  // The job's still marked, by who's waiting, whatever else they pick and wherever they skip to.
  const marked = async (): Promise<void> => {
    await expect(map.locator('.above i.job')).toHaveCount(1);
    await expect(map.locator('.waits')).toHaveText(/^The Birches.*Double pay$/);
  };
  await page.keyboard.press('KeyM');
  await marked();
  await expect(map.locator('.above i.own')).toHaveCount(1);
  for (const [width, height] of [
    [844, 390],
    [740, 360],
    [667, 375],
  ] as const) {
    await page.setViewportSize({ width, height });
    await nextFrame(page);
    await logPicture(page, `both ways ${String(width)}`);
  }
  await placeOn(map, 'Home').tap();
  await map.getByRole('button', { name: 'Fast travel' }).tap();
  await expect(map).toBeHidden();
  await page.keyboard.press('KeyM');
  await marked();
  await map.getByRole('button', { name: 'Close' }).tap();
  // Thinking better of it, the job's still theirs.
  await page.getByRole('button', { name: 'Settings' }).tap();
  await page.getByRole('button', { name: 'Go home for a tool' }).tap();
  await page.getByRole('region', { name: 'Garage' }).locator('.out').tap();
  await map.getByRole('button', { name: 'Fast travel' }).tap();
  await expect(body).toHaveAttribute('data-yard', 'short');
  await expect(body).toHaveAttribute('data-main', /Shovel|Push/);
  await expect(page.getByRole('button', { name: 'Clipboard: Walkway 0%' })).toBeVisible();
  await picture(page, 'there');
});
