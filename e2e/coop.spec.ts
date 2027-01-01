import { type BrowserContext, expect, type Locator, type Page, test } from '@playwright/test';
import { Site } from '../tests/meetingSite';
import { apart, openMain, scoopAndThrow } from './yard';

// Two real pages, joined up by real WebRTC on one machine. The site between them is the real endpoint on
// a database of its own. What this can't tell is how two phones fare on two networks.

test.use({
  launchOptions: {
    // Pages usually hide their address behind a name that only the local network can look up, and a
    // build machine has nothing to look it up with.
    args: ['--disable-features=WebRtcHideLocalIpsWithMdns'],
  },
  // The same goes for a page that may use the camera. The game never asks to.
  permissions: ['camera', 'microphone'],
});

type InPage = Window & { lines: RTCPeerConnection[]; drawing: boolean };

/** The yard's drawn only for this (see `beforeEach`). */
const picture = async (page: Page, name: string): Promise<void> => {
  const draw = (on: boolean): Promise<void> =>
    page.evaluate(async (on) => {
      (window as unknown as InPage).drawing = on;
      for (let i = 0; i < 2; i++) await new Promise((next) => requestAnimationFrame(next));
    }, on);
  await draw(true);
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
  await draw(false);
};

/** It's all on the screen, with nothing to scroll to and nothing running off the side. */
async function fits(page: Page, what: Locator): Promise<void> {
  const [box, view] = [await what.boundingBox(), page.viewportSize()];
  if (!box || !view) throw new Error('Nothing to measure');
  expect(box.x).toBeGreaterThanOrEqual(0);
  expect(box.y).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width).toBeLessThanOrEqual(view.width);
  expect(box.y + box.height).toBeLessThanOrEqual(view.height);
  const over = await what.evaluate((el) => [
    el.scrollWidth - el.clientWidth,
    el.scrollHeight - el.clientHeight,
  ]);
  expect(Math.max(...over)).toBeLessThanOrEqual(1);
}

/** The ways in that the pages have told each other about, in case it goes wrong. */
let ways: string[] = [];

test.beforeEach(async ({ context }) => {
  ways = [];
  // Keeps hold of every line a page lays, to see how it's doing, or to cut it.
  await context.addInitScript(() => {
    const lines: RTCPeerConnection[] = [];
    Object.assign(window, { lines });
    const Real = RTCPeerConnection;
    window.RTCPeerConnection = class extends Real {
      constructor(c?: RTCConfiguration) {
        super(c);
        lines.push(this);
      }
    };
    // Two yards drawn in software on one machine take seconds a frame each, and nothing gets a word in. What
    // they look like is for the other tests, so here the 3D is left out but for the pictures.
    const gl = WebGL2RenderingContext.prototype as unknown as Record<
      string,
      (this: unknown, ...a: unknown[]) => void
    >;
    for (const name of ['', 'Instanced'].flatMap((n) => [`drawArrays${n}`, `drawElements${n}`])) {
      const real = gl[name] as (this: unknown, ...a: unknown[]) => void;
      gl[name] = function (...a) {
        if ((window as unknown as InPage).drawing) real.apply(this, a);
      };
    }
  });
});

test.afterEach(async ({ context }, { status, expectedStatus }) => {
  if (status === expectedStatus) return;
  const lines = await Promise.all(
    context
      .pages()
      .map((page) =>
        page.evaluate(() =>
          (window as unknown as InPage).lines.map(
            (l) => `${l.signalingState}, ${l.iceConnectionState}, ${l.connectionState}`,
          ),
        ),
      ),
  );
  console.log(JSON.stringify({ lines, ways }, null, 1));
});

/** Every page in here finds the same site. */
async function meetAt(context: BrowserContext, errors: string[]): Promise<Site> {
  const site = new Site();
  await context.route('**/api/coop', async (route) => {
    const said = route.request().postData() ?? '';
    ways.push(...(said.match(/candidate:.*?(?=\\r)/g) ?? []));
    const answer = await site.ask(said);
    await route.fulfill({
      status: answer.status,
      contentType: 'application/json',
      body: await answer.text(),
    });
  });
  context.on('page', (page) => {
    page.on('pageerror', (error) => errors.push(error.message));
  });
  return site;
}

/** Holds back everything one page says to the other, as a poor signal would, and loses some of what may be lost. */
async function slow(context: BrowserContext, ms: number, loses: number): Promise<void> {
  await context.addInitScript(
    ([ms, loses]) => {
      const line = RTCDataChannel.prototype as {
        send: (this: RTCDataChannel, data: never) => void;
      };
      const { send } = line;
      let free = 0;
      line.send = function (data) {
        if (!this.ordered && Math.random() < loses) return;
        // What's in order stays in order.
        const at = Math.max(
          performance.now() + ms * (0.5 + Math.random()),
          this.ordered ? free : 0,
        );
        if (this.ordered) free = at;
        setTimeout(() => {
          if (this.readyState === 'open') send.call(this, data);
        }, at - performance.now());
      };
    },
    [ms, loses] as const,
  );
}

const panel = (page: Page) => page.getByRole('region', { name: 'Two players' });
// A page that draws in software takes its time over everything, so it's given plenty.
const coop = (page: Page, how: string) =>
  expect(page.locator('body')).toHaveAttribute('data-coop', how, { timeout: 90_000 });

/** Starts a yard for two, and returns its code. */
async function host(page: Page): Promise<string> {
  await openMain(page);
  await page.getByRole('button', { name: 'Two players' }).tap();
  await fits(page, panel(page));
  await picture(page, 'two players');
  await panel(page).getByRole('button', { name: 'Start a yard' }).tap();
  await page.getByRole('region', { name: 'Pick your storm' }).locator('.card').first().tap();
  await coop(page, 'waiting');
  const code = (await panel(page).locator('.code b').textContent()) ?? '';
  expect(code).toMatch(/^[A-Z2-9]{3} [A-Z2-9]{3}$/);
  await fits(page, panel(page));
  await picture(page, 'the code');
  await panel(page).getByRole('button', { name: 'Start shoveling' }).tap();
  await expect(panel(page)).toBeHidden();
  const sign = page.locator('.coop-sign');
  await fits(page, sign);
  await apart(sign, page.getByRole('button', { name: 'Settings' }));
  await apart(sign, page.locator('.clip'));
  await apart(sign, page.locator('.ring'));
  return code.replace(' ', '');
}

interface Seen {
  snow: number[];
  friend: string;
  at: string;
}
const look = (page: Page): Promise<Seen> =>
  page.evaluate(() => {
    document.body.dispatchEvent(new Event('coop-look'));
    const { snow = '', friend = '', at = '' } = document.body.dataset;
    return { snow: snow.split(' ').map(Number), friend, at };
  });

/** Waits for the snow to lie the same in both, to a tenth of a litre in every part of the yard. */
async function same(a: Page, b: Page): Promise<number[]> {
  let snow: number[] = [];
  await expect(async () => {
    const [one, two] = await Promise.all([look(a), look(b)]);
    snow = one.snow;
    expect(Math.max(...snow.map((l, i) => Math.abs(l - (two.snow[i] as number))))).toBeLessThan(
      0.1,
    );
  }).toPass({ timeout: 60_000 });
  return snow;
}

const changed = (was: number[], now: number[]): number =>
  Math.max(...was.map((l, i) => Math.abs(l - (now[i] as number))));

test('a friend follows a link into the yard, and the snow one of them digs is dug for both', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  const site = await meetAt(context, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  const code = await host(page);

  // The friend's page asks nobody anything until they press Join.
  const asked = site.asked;
  const friend = await context.newPage();
  await friend.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
  });
  await friend.goto(`/#join=${code}`);
  await expect(friend.locator('body')).toHaveAttribute('data-view', 'ready');
  await expect(panel(friend).getByLabel('Their code')).toHaveValue(
    `${code.slice(0, 3)} ${code.slice(3)}`,
  );
  await picture(friend, 'a link opened');
  expect(site.asked - asked).toBeLessThan(40);
  expect(site.count('coop_knocks')).toBe(0);
  await panel(friend).getByRole('button', { name: 'Join' }).tap();
  await coop(friend, 'together');
  await coop(page, 'together');
  await expect(panel(friend)).toBeHidden();
  const before = await same(page, friend);

  // Each sees where the other is.
  await expect(async () => {
    const [a, b] = [await look(page), await look(friend)];
    const near = (one: string, two: string): number => {
      const [x, z] = one.split(' ').map(Number) as [number, number];
      const [u, v] = two.split(' ').map(Number) as [number, number];
      return Math.hypot(x - u, z - v);
    };
    expect(near(a.friend, b.at)).toBeLessThan(1);
    expect(near(b.friend, a.at)).toBeLessThan(1);
  }).toPass({ timeout: 30_000 });

  await scoopAndThrow(friend, -60);
  const dug = await same(page, friend);
  expect(changed(before, dug)).toBeGreaterThan(1);
  await scoopAndThrow(page);
  expect(changed(dug, await same(page, friend))).toBeGreaterThan(1);
  await picture(page, 'what the host sees');
  await picture(friend, 'what the friend sees');

  // The friend goes, and the yard carries on without them. Then they're back, by typing the code.
  await friend.locator('.coop-sign').tap();
  await panel(friend).getByRole('button', { name: 'Leave the yard' }).tap();
  await expect(friend.getByRole('region', { name: 'Main screen' })).toBeVisible();
  await coop(page, 'waiting');
  await scoopAndThrow(page, 40);
  await friend.getByRole('button', { name: 'Two players' }).tap();
  await panel(friend).getByLabel('Their code').fill(code.toLowerCase());
  await panel(friend).getByRole('button', { name: 'Join' }).tap();
  await coop(friend, 'together');
  expect(changed(dug, await same(page, friend))).toBeGreaterThan(1);

  // The host closes it, and the friend's told why it's over.
  await page.locator('.coop-sign').tap();
  await fits(page, panel(page));
  await picture(page, 'both in the yard');
  await panel(page).getByRole('button', { name: 'Close the yard' }).tap();
  await expect(panel(friend).getByRole('alert')).toHaveText(/closed their yard/);
  await fits(friend, panel(friend));
  await picture(friend, 'the host has gone');
  await coop(page, 'off');
  expect(site.count('coop_rooms')).toBe(0);
  // The code's no good any more, and it says so.
  await panel(friend).getByLabel('Their code').fill(code);
  await panel(friend).getByRole('button', { name: 'Join' }).tap();
  await expect(panel(friend).getByRole('alert')).toHaveText(/no yard with that code/);
  await fits(friend, panel(friend));
  expect(errors).toEqual([]);
});

test('a yard for two has no roads to plow, and the town opens again once it is closed', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  await meetAt(context, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  // Even for somebody who had the plow on the last time they played.
  await openMain(page, '/?plow');
  await page.getByRole('button', { name: 'Two players' }).tap();
  await panel(page).getByRole('button', { name: 'Start a yard' }).tap();
  const storms = page.getByRole('region', { name: 'Pick your storm' });
  await expect(storms.getByRole('switch', { name: 'Icy patch' })).toBeVisible();
  await expect(storms.getByRole('switch', { name: 'Plow the roads' })).toBeHidden();
  await storms.locator('.card').first().tap();
  await coop(page, 'waiting');
  await panel(page).getByRole('button', { name: 'Close the yard' }).tap();
  await coop(page, 'off');
  await panel(page).getByRole('button', { name: 'Back', exact: true }).tap();
  await expect(panel(page)).toBeHidden();

  // The car's out on the road again, off to the left of the gate. There's no blade on it.
  const body = page.locator('body');
  await page.keyboard.down('KeyS');
  await page.waitForFunction(() => Number(document.body.dataset['at']?.split(' ')[1]) >= 13);
  await page.keyboard.up('KeyS');
  await page.keyboard.down('KeyA');
  await page.waitForFunction(() => Number(document.body.dataset['at']?.split(' ')[0]) <= -6);
  await page.keyboard.up('KeyA');
  await page.keyboard.press('KeyE');
  await expect(body).toHaveAttribute('data-main', 'Drift');
  await page.touchscreen.tap(500, 120);
  await expect(page.locator('#hud .tool')).toBeHidden();
  await picture(page, 'in the car again');
  expect(errors).toEqual([]);
});

test('on a slow line that drops, they find their way back to the same snow', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  await meetAt(context, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  await slow(context, 400, 0.3);
  // The page this test came with was open before any of that.
  await page.goto('about:blank');
  const code = await host(page);
  const friend = await context.newPage();
  await friend.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
  });
  await friend.goto(`/#join=${code}`);
  await panel(friend).getByRole('button', { name: 'Join' }).tap();
  await coop(friend, 'together');
  await coop(page, 'together');
  await scoopAndThrow(friend, -60);
  const was = await same(page, friend);

  // The line goes dead with neither of them saying goodbye.
  await friend.evaluate(() => {
    for (const line of (window as unknown as InPage).lines) line.close();
  });
  await coop(page, 'waiting');
  await scoopAndThrow(page);
  await coop(friend, 'back');
  await picture(friend, 'getting back in');
  await coop(friend, 'together');
  await coop(page, 'together');
  expect(changed(was, await same(page, friend))).toBeGreaterThan(1);
  expect(errors).toEqual([]);
});

test('a friend of somebody with firecrackers has them too, and what one blows up is gone for both', async ({
  page,
  context,
}) => {
  const errors: string[] = [];
  await meetAt(context, errors);
  page.on('pageerror', (error) => errors.push(error.message));
  await page.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false, unlocked: true }));
  });
  const code = await host(page);
  const friend = await context.newPage();
  await friend.addInitScript(() => {
    localStorage.setItem('snow-day-settings', JSON.stringify({ full: false }));
  });
  await friend.goto(`/#join=${code}`);
  await expect(friend.locator('body')).toHaveAttribute('data-view', 'ready');
  await panel(friend).getByRole('button', { name: 'Join' }).tap();
  await coop(friend, 'together');
  await coop(page, 'together');
  const before = await same(page, friend);

  // The friend hasn't any of their own, but it's not their yard.
  const body = friend.locator('body');
  await friend.keyboard.down('KeyQ');
  await expect(body).toHaveAttribute('data-wheel', 'open');
  await friend.keyboard.down('ArrowDown');
  await expect(body).toHaveAttribute('data-wheel', 'firecracker');
  await friend.keyboard.up('KeyQ');
  await friend.keyboard.up('ArrowDown');
  await expect(body).toHaveAttribute('data-main', 'Light it');
  await friend.keyboard.down('KeyV');
  await expect(body).toHaveAttribute('data-main', 'Let go');
  await friend.keyboard.up('KeyV');
  await expect(body).toHaveAttribute('data-main', 'Wait for it');
  await expect(body).toHaveAttribute('data-main', 'Light it');
  // More goes up than comes down in the same part of the yard.
  expect(changed(before, await same(page, friend))).toBeGreaterThan(1);
  await picture(page, 'after the bang');
  expect(errors).toEqual([]);
});
