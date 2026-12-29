import { type BrowserContext, expect, type Page, test } from '@playwright/test';
import { Site } from '../tests/meetingSite';
import { openMain, scoopAndThrow } from './yard';

// Two real pages, joined up by real WebRTC on one machine. The site between them is the real endpoint on
// a database of its own. What this can't tell is how two phones fare on two networks.

test.use({
  launchOptions: {
    // Pages usually hide their address behind a name that only the local network can look up, and a
    // build machine has nothing to look it up with.
    args: ['--disable-features=WebRtcHideLocalIpsWithMdns'],
  },
});

const picture = async (page: Page, name: string): Promise<void> => {
  await test.info().attach(name, { body: await page.screenshot(), contentType: 'image/png' });
};

/** Every page in here finds the same site. */
async function meetAt(context: BrowserContext, errors: string[]): Promise<Site> {
  const site = new Site();
  await context.route('**/api/coop', async (route) => {
    const answer = await site.ask(route.request().postData() ?? '');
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
      const lines: RTCPeerConnection[] = [];
      Object.assign(window, { lines });
      const Real = RTCPeerConnection;
      window.RTCPeerConnection = class extends Real {
        constructor(c?: RTCConfiguration) {
          super(c);
          lines.push(this);
        }
      };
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
const coop = (page: Page, how: string) =>
  expect(page.locator('body')).toHaveAttribute('data-coop', how);

/** Starts a yard for two, and returns its code. */
async function host(page: Page): Promise<string> {
  await openMain(page);
  await page.getByRole('button', { name: 'Two players' }).tap();
  await picture(page, 'two players');
  await panel(page).getByRole('button', { name: 'Start a yard' }).tap();
  await page.getByRole('region', { name: 'Pick your storm' }).locator('.card').first().tap();
  await coop(page, 'waiting');
  const code = (await panel(page).locator('.code b').textContent()) ?? '';
  expect(code).toMatch(/^[A-Z2-9]{3} [A-Z2-9]{3}$/);
  await picture(page, 'the code');
  await panel(page).getByRole('button', { name: 'Start shoveling' }).tap();
  await expect(panel(page)).toBeHidden();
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
  await picture(page, 'both in the yard');
  await panel(page).getByRole('button', { name: 'Close the yard' }).tap();
  await expect(panel(friend).getByRole('alert')).toHaveText(/closed their yard/);
  await picture(friend, 'the host has gone');
  await coop(page, 'off');
  expect(site.count('coop_rooms')).toBe(0);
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
    for (const line of (window as unknown as { lines: RTCPeerConnection[] }).lines) line.close();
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
