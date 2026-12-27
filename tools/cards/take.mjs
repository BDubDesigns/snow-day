// Takes the pictures on Career's job cards, from the game itself: npm run cards
// Every neighbor's yard, under every snowfall, at each part of the day. Run it again whenever a house,
// the snow or the light changes, or name the houses to redo just those: npm run cards -- drive
// Needs Playwright's Chromium, or CHROMIUM=<path to one>.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const SIZE = { w: 600, h: 320, quality: 0.6 };
const only = process.argv.slice(2);
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = `${root}src/view/cards/`;

const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
const browser = await chromium.launch({
  ...(process.env.CHROMIUM && { executablePath: process.env.CHROMIUM }),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const url = `http://localhost:${server.httpServer.address().port}/tools/cards/index.html`;
  const open = async () => {
    const page = await browser.newPage();
    await page.goto(url);
    await page.waitForFunction(() => globalThis.cards);
    return page;
  };
  const first = await open();
  const all = await first.evaluate(() => globalThis.cards.jobs);
  const jobs = all.filter((job) => !only.length || only.includes(job.house));
  await first.close();
  const made = new Map();
  for (const job of jobs) {
    // A page each, since a browser only keeps so many 3D scenes.
    const page = await open();
    const shots = await page.evaluate(([j, s]) => globalThis.cards.take(j, s), [job, SIZE]);
    for (const [name, data] of shots)
      made.set(`${name}.webp`, Buffer.from(data.split(',')[1], 'base64'));
    await page.close();
    console.log(`${job.house}, ${job.storm}`);
  }
  mkdirSync(out, { recursive: true });
  for (const [name, file] of made) writeFileSync(out + name, file);
  if (!only.length) for (const name of readdirSync(out)) if (!made.has(name)) rmSync(out + name);
  const kb = [...made.values()].reduce((sum, f) => sum + f.length, 0) / 1024;
  console.log(`${made.size} pictures, ${Math.round(kb)} KB together`);
} finally {
  await browser.close();
  await server.close();
}
