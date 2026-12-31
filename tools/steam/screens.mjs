// Pictures of the game with its own words and buttons on, from the real page as the desktop app shows it:
// node tools/steam/screens.mjs [names] [--level ultra] [--out folder] [--font Fredoka .ttf]
// The rest of the pictures come from take.mjs, which leaves the lettering off.
import { mkdirSync, readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';

process.env.EDITION = 'full';
const { createServer } = await import('vite');
const { values: o, positionals: only } = parseArgs({
  allowPositionals: true,
  options: {
    level: { type: 'string', default: 'ultra' },
    out: { type: 'string', default: '/tmp/steam' },
    // For a machine that can't reach Google's fonts.
    font: { type: 'string' },
  },
});
mkdirSync(o.out, { recursive: true });
const root = fileURLToPath(new URL('../../', import.meta.url));

const did = (neighbor, paid) => ({ neighbor, percent: 100, paid });
const career = (more) => ({ version: 1, day: 1, money: 0, tools: ['red'], worked: [], ...more });

/** Opens Career from its main screen, and gives back the job board. */
const toBoard = async (page) => {
  await page.getByRole('button', { name: 'Career' }).click();
  const board = page.getByRole('region', { name: 'Job board' });
  await board.waitFor();
  return board;
};

const SCREENS = {
  // The third morning, with a pusher and some money, and everybody's called.
  'u1-board': {
    save: career({
      day: 4,
      money: 185,
      tools: ['red', 'pusher', 'brush'],
      worked: [did('alder', 15)],
    }),
    go: async (page) => {
      await toBoard(page);
    },
  },
  'u2-store': {
    save: career({ day: 2, money: 65, tools: ['red'], worked: [did('alder', 15)] }),
    go: async (page) => {
      const board = await toBoard(page);
      await board.getByRole('button', { name: 'Visit the store' }).click();
      const store = page.getByRole('region', { name: 'Store' });
      await store.waitFor();
      await page.keyboard.down('KeyW');
      await page.waitForSelector('.store[data-at="pusher"]');
      await page.keyboard.up('KeyW');
    },
  },
  'u3-first-job': {
    save: career({}),
    go: async (page) => {
      const board = await toBoard(page);
      await board.locator('.call').first().click();
      await board.waitFor({ state: 'hidden' });
      await page.waitForFunction(() => document.body.dataset.main === 'Shovel');
      await page.keyboard.down('Space');
      await page.waitForFunction(() => document.body.dataset.main === 'Let go');
    },
    after: (page) => page.keyboard.up('Space'),
  },
};

const server = await createServer({
  root,
  logLevel: 'error',
  server: { port: 0, watch: null, hmr: false },
});
await server.listen();
const browser = await chromium.launch({
  ...(process.env.CHROMIUM && { executablePath: process.env.CHROMIUM }),
  args: [
    '--no-sandbox',
    '--use-angle=swiftshader',
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});
try {
  for (const [name, { save, go, after }] of Object.entries(SCREENS)) {
    if (only.length && !only.includes(name)) continue;
    // It's played small, where every frame's quick, and grown for the picture to what a 1080p screen shows: the app
    // lays its page out 720 px tall.
    const page = await browser.newPage({
      viewport: { width: 640, height: 360 },
      deviceScaleFactor: 1.5,
    });
    page.setDefaultTimeout(240_000);
    page.on('pageerror', (e) => console.log(name, String(e)));
    if (o.font) {
      const css = `@font-face{font-family:Fredoka;font-weight:500 600;src:url(https://font.local/f.ttf)}`;
      await page.route('https://fonts.googleapis.com/**', (r) =>
        r.fulfill({ contentType: 'text/css', body: css }),
      );
      await page.route('https://font.local/**', (r) =>
        r.fulfill({
          ...{ contentType: 'font/ttf', body: readFileSync(o.font) },
          headers: { 'access-control-allow-origin': '*' },
        }),
      );
    }
    // Nothing leaves this machine.
    await page.route('**/api/**', (r) => r.fulfill({ status: 503, body: '' }));
    // What the desktop app hands the page (src/view/app.ts).
    await page.addInitScript((text) => {
      const none = () => {};
      globalThis.desktopApp = {
        saves: {
          'snow-day-career': text,
          'snow-day-settings': JSON.stringify({ full: false, mode: 'career' }),
        },
        ...{ keep: none, quit: none, fill: none, onFill: none, restart: none },
        ...{ hasStore: false, store: none, earn: none },
      };
    }, JSON.stringify(save));
    await page.goto(`http://localhost:${server.httpServer.address().port}/?graphics=${o.level}`);
    await page.waitForFunction(() => document.body.dataset.view === 'ready');
    await go(page);
    await page.setViewportSize({ width: 1280, height: 720 });
    await page.waitForTimeout(9000);
    await page.screenshot({ path: `${o.out}/${name}.png`, timeout: 240_000 });
    await after?.(page);
    await page.close();
    console.log(name);
  }
} finally {
  await browser.close();
  await server.close();
}
