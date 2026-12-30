// Films the real game for the store page: node tools/steam/take.mjs [shots] [--level ultra] [--out folder] [--fps 30]
// Pictures come out as PNGs, and clips as .mkv (every frame kept) with their own sound. See README, "Store page".
// Needs Playwright's Chromium, or CHROMIUM=<path to one>.
import { spawn } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium } from '@playwright/test';
import { createServer } from 'vite';

const { values: o, positionals: only } = parseArgs({
  allowPositionals: true,
  options: {
    level: { type: 'string', default: 'ultra' },
    out: { type: 'string', default: '/tmp/steam' },
    fps: { type: 'string', default: '30' },
    size: { type: 'string', default: '1920x1080' },
    ratio: { type: 'string' },
    kind: { type: 'string' },
    ready: { type: 'string', default: '60' },
  },
});
const root = fileURLToPath(new URL('../../', import.meta.url));
const [w, h] = o.size.split('x').map(Number);
const fps = Number(o.fps);
mkdirSync(o.out, { recursive: true });

const body = (req) =>
  new Promise((done, fail) => {
    const parts = [];
    req.on('data', (d) => parts.push(d));
    req.on('end', () => done(Buffer.concat(parts)));
    req.on('error', fail);
  });
const ffmpeg = (args) => {
  const p = spawn('ffmpeg', ['-y', '-loglevel', 'error', ...args], {
    stdio: ['pipe', 'inherit', 'inherit'],
  });
  return Object.assign(p, { over: new Promise((done) => p.on('close', done)) });
};
const raw = (u, more = []) => [
  ...['-f', 'rawvideo', '-pix_fmt', 'rgba', ...more],
  ...['-s', `${u.searchParams.get('w')}x${u.searchParams.get('h')}`, '-i', '-'],
];
/** The right way up, and shrunk to the size it's for. */
const sized = (u) => ['-vf', `vflip,scale=${u.searchParams.get('to')}:flags=lanczos`];
const reels = new Map();

const camera = {
  name: 'camera',
  configureServer: (server) => {
    server.middlewares.use('/film', async (req, res) => {
      const u = new URL(req.url, 'http://x');
      const [, what, name] = u.pathname.split('/');
      const data = await body(req);
      if (what === 'frame') {
        if (!reels.has(name))
          reels.set(
            name,
            ffmpeg([
              ...raw(u, ['-r', String(fps)]),
              ...[...sized(u), '-c:v', 'libx264', '-preset', 'veryfast', '-qp', '6'],
              ...['-pix_fmt', 'yuv444p', `${o.out}/${name}.mkv`],
            ]),
          );
        const { stdin } = reels.get(name);
        if (!stdin.write(data)) await new Promise((go) => stdin.once('drain', go));
      } else if (what === 'picture') {
        const p = ffmpeg([...raw(u), ...sized(u), '-frames:v', '1', `${o.out}/${name}.png`]);
        p.stdin.end(data);
        await p.over;
      } else if (what === 'sound') {
        const args = ['-f', 'f32le', '-ar', u.searchParams.get('rate'), '-ac', '1', '-i', '-'];
        const p = ffmpeg([...args, `${o.out}/${name}.wav`]);
        p.stdin.end(data);
        await p.over;
      }
      res.end('ok');
    });
  },
};

const server = await createServer({
  root,
  logLevel: 'error',
  server: { port: 0, watch: null, hmr: false },
  plugins: [camera],
});
await server.listen();
const gl = process.env.ANGLE ?? 'swiftshader';
const browser = await chromium.launch({
  ...(process.env.CHROMIUM && { executablePath: process.env.CHROMIUM }),
  args: [
    '--no-sandbox',
    `--use-angle=${gl}`,
    '--enable-unsafe-swiftshader',
    '--ignore-gpu-blocklist',
  ],
});
try {
  const url = `http://localhost:${server.httpServer.address().port}/tools/steam/index.html`;
  const open = async () => {
    const page = await browser.newPage();
    page.on('console', (m) => ['error', 'warning'].includes(m.type()) && console.log(m.text()));
    page.on('pageerror', (e) => console.log(String(e)));
    await page.goto(url);
    await page.waitForFunction(() => globalThis.film, null, { timeout: 120_000 });
    return page;
  };
  const first = await open();
  const all = await first.evaluate(() => globalThis.film.shots);
  console.log(
    await first.evaluate(() => {
      const g = document.createElement('canvas').getContext('webgl2');
      const e = g?.getExtension('WEBGL_debug_renderer_info');
      return e ? g.getParameter(e.UNMASKED_RENDERER_WEBGL) : 'no 3D';
    }),
  );
  await first.close();
  const wanted = all.filter((s) =>
    only.length ? only.includes(s.id) : !o.kind || s.kind === o.kind,
  );
  for (const { id, kind } of wanted) {
    // A page each, since a browser only keeps so many 3D scenes.
    const page = await open();
    page.setDefaultTimeout(0);
    // Pictures are drawn at twice the size and shrunk, which is what a 4K screen would show.
    const ratio = Number(o.ratio ?? (kind === 'picture' ? 2 : 1));
    const said = await page.evaluate(
      ([shot, screen]) => globalThis.film.take(shot, screen),
      [id, { w, h, ratio, fps, level: o.level, readyS: Number(o.ready) }],
    );
    const reel = reels.get(id);
    if (reel) {
      reel.stdin.end();
      await reel.over;
      reels.delete(id);
    }
    await page.close();
    console.log(`${id}: ${said}`);
  }
  writeFileSync(`${o.out}/taken.json`, JSON.stringify({ ...o, at: new Date().toISOString() }));
} finally {
  await browser.close();
  await server.close();
}
