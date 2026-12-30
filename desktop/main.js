import { readFileSync, writeFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import { dirname, extname, join, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { app, BrowserWindow, ipcMain, Menu, net, protocol, session } from 'electron';
import { Saves } from './saves.js';
import { FOLDER, NAMES, PAGE_TALL, SITE, STEAM } from './settings.js';
import { Steam } from './steam.js';

const HERE = dirname(fileURLToPath(import.meta.url));
const PAGE = join(HERE, 'page');
const HOME = 'game://game/';

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript',
  '.css': 'text/css',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};
// The page is all in the app, and this keeps it that way: nothing from anywhere else ever runs in it.
const RULES =
  "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'";

/** Which edition package.js built. Run from the source, it's the demo, or whatever EDITION says. */
const edition = (() => {
  try {
    return JSON.parse(readFileSync(join(HERE, 'edition.json'), 'utf8')).edition;
  } catch {
    return process.env.EDITION === 'full' ? 'full' : 'demo';
  }
})();

app.setName(NAMES[edition]);
const folder = join(process.env.SNOW_DAY_FOLDER ?? app.getPath('appData'), FOLDER);
// What the browser inside keeps for itself is no use to anybody else, so it's apart from the saves.
app.setPath('userData', join(folder, edition));

// The better graphics card, in a laptop with two, and never a list of cards somebody once had trouble with.
app.commandLine.appendSwitch('force_high_performance_gpu');
app.commandLine.appendSwitch('ignore-gpu-blocklist');
// Sound from the start, with a controller as well: a browser would wait for a click.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required');
// The browser inside would otherwise look for updates to parts of itself that a game has no use for.
app.commandLine.appendSwitch('disable-component-update');

protocol.registerSchemesAsPrivileged([
  { scheme: 'game', privileges: { standard: true, secure: true, supportFetchAPI: true } },
]);

/** What the page asks for: a file of its own, or a report on its way to the site. */
async function answer(request) {
  const { host, pathname } = new URL(request.url);
  if (host !== 'game') return new Response(null, { status: 404 });
  if (pathname === '/api/logs' && request.method === 'POST') {
    const headers = { 'content-type': 'application/json' };
    const about = request.headers.get('x-report');
    if (about) headers['x-report'] = about;
    // No connection throws here, and the page then keeps the report and tries again.
    return net.fetch(`${SITE}/api/logs`, {
      method: 'POST',
      headers,
      body: await request.arrayBuffer(),
    });
  }
  const file = normalize(
    join(PAGE, pathname === '/' ? 'index.html' : decodeURIComponent(pathname)),
  );
  if (request.method !== 'GET' || !file.startsWith(PAGE + sep))
    return new Response(null, { status: 404 });
  try {
    return new Response(await readFile(file), {
      headers: {
        'content-type': TYPES[extname(file)] ?? 'application/octet-stream',
        'content-security-policy': RULES,
      },
    });
  } catch {
    return new Response(null, { status: 404 });
  }
}

/** Whether they had it filling the screen. The page keeps that with the rest of its settings. */
function wantsFull(saves) {
  try {
    return JSON.parse(saves['snow-day-settings']).full !== false;
  } catch {
    return true;
  }
}

function open() {
  const saves = new Saves(join(folder, 'saves'));
  const steam = new Steam(STEAM[edition], edition === 'demo' ? STEAM.full : null);
  const win = new BrowserWindow({
    title: NAMES[edition],
    width: 1280,
    height: 720,
    minWidth: 960,
    minHeight: 540,
    useContentSize: true,
    show: false,
    fullscreen: wantsFull(saves.all()),
    backgroundColor: '#9cc6ea',
    icon: join(PAGE, 'icon-512.png'),
    webPreferences: {
      preload: join(HERE, 'preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
      spellcheck: false,
    },
  });
  const { webContents: page } = win;

  // Its words stay as big on a 4K television as on a laptop. The 3D is drawn at the screen's own size either way.
  const scale = () => {
    const tall = win.getContentSize()[1] ?? PAGE_TALL;
    page.setZoomFactor(Math.min(5, Math.max(0.75, tall / PAGE_TALL)));
  };
  win.on('resize', scale);
  page.on('did-finish-load', scale);
  win.once('ready-to-show', () => {
    scale();
    win.show();
    win.focus();
  });

  for (const [event, on] of [
    ['enter-full-screen', true],
    ['leave-full-screen', false],
  ])
    win.on(event, () => page.send('filled', on));
  page.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || input.isAutoRepeat) return;
    if (input.key !== 'F11' && !(input.alt && input.key === 'Enter')) return;
    event.preventDefault();
    win.setFullScreen(!win.isFullScreen());
  });

  // Nowhere to go and nothing to open: whatever asked, it wasn't the game.
  page.setWindowOpenHandler(() => ({ action: 'deny' }));
  page.on('will-navigate', (event) => event.preventDefault());
  // The drawing falling over takes the page with it. Starting it over beats a blank window.
  page.on('render-process-gone', (_, { reason }) => {
    if (reason !== 'clean-exit') page.reload();
  });

  const ours = (event) => event.sender === page;
  const on = (name, does) =>
    ipcMain.on(name, (event, ...args) => {
      if (ours(event)) does(...args);
    });
  ipcMain.on('start', (event) => {
    event.returnValue = ours(event) ? { saves: saves.all(), hasStore: steam.hasStore } : {};
  });
  on('keep', (name, text) => {
    saves.keep(name, text);
  });
  on('quit', () => app.quit());
  on('fill', (full) => win.setFullScreen(full === true));
  on('restart', () => page.reload());
  on('store', () => steam.store());
  on('earn', (id) => steam.earn(id));

  void win.loadURL(HOME);
  if (process.env.SNOW_DAY_TRY) void tryOut(page, process.env.SNOW_DAY_TRY);
  return win;
}

/** For GitHub's machine, to see that a build really starts: waits for the yard to show, takes a picture, and leaves. */
async function tryOut(page, picture) {
  const until = Date.now() + 240_000;
  const shows = () =>
    page
      .executeJavaScript(
        "document.body?.dataset.view === 'ready' && getComputedStyle(document.querySelector('#app canvas')).opacity === '1'",
      )
      .catch(() => false);
  while (Date.now() < until && !(await shows())) await new Promise((next) => setTimeout(next, 500));
  const good = await shows();
  await new Promise((next) => setTimeout(next, 1000));
  writeFileSync(picture, (await page.capturePage()).toPNG());
  app.exit(good ? 0 : 1);
}

// A second copy would write over the first one's saves, so it brings that one up instead.
if (!app.requestSingleInstanceLock()) app.quit();
else {
  // With no menu there are no browser shortcuts either: Ctrl and W doesn't close it halfway through a job.
  Menu.setApplicationMenu(null);
  let win = null;
  app.on('second-instance', () => {
    if (win?.isMinimized()) win.restore();
    win?.focus();
  });
  app.on('window-all-closed', () => app.quit());
  // Never `await` this out here: Electron isn't ready until this file has finished.
  void app.whenReady().then(() => {
    // The same goes for the dictionaries it would fetch.
    session.defaultSession.setSpellCheckerEnabled(false);
    protocol.handle('game', answer);
    // The mouse is all it ever needs to ask for.
    session.defaultSession.setPermissionRequestHandler((_, what, say) => {
      say(what === 'pointerLock');
    });
    session.defaultSession.setPermissionCheckHandler((_, what) => what === 'pointerLock');
    win = open();
  });
}
