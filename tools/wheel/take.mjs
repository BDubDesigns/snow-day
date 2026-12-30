// Takes the pictures on the wheel of tools, from the game itself: npm run wheel
// Run it again whenever a tool's look changes. Needs Playwright's Chromium, or CHROMIUM=<path to one>.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const SIZE = { px: 224, quality: 0.86 };
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = `${root}src/view/toolPictures/`;

const server = await createServer({ root, logLevel: 'error', server: { port: 0 } });
await server.listen();
const browser = await chromium.launch({
  ...(process.env.CHROMIUM && { executablePath: process.env.CHROMIUM }),
  args: ['--no-sandbox', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
try {
  const page = await browser.newPage();
  await page.goto(`http://localhost:${server.httpServer.address().port}/tools/wheel/index.html`);
  await page.waitForFunction(() => globalThis.wheel);
  const tools = await page.evaluate(() => globalThis.wheel.tools);
  mkdirSync(out, { recursive: true });
  for (const id of tools) {
    const url = await page.evaluate(([t, s]) => globalThis.wheel.take(t, s), [id, SIZE]);
    const file = Buffer.from(url.split(',')[1], 'base64');
    writeFileSync(`${out}${id}.webp`, file);
    console.log(`${id}, ${(file.length / 1024).toFixed(1)} KB`);
  }
  for (const name of readdirSync(out))
    if (!tools.includes(name.replace('.webp', ''))) rmSync(out + name);
} finally {
  await browser.close();
  await server.close();
}
