// Keeps the latest copy of the game on the device, so an installed one opens with no signal.
// With a connection the newest page always wins, so nobody gets stuck on an old build.
const BOX = 'snow-day-1';
const HOME = self.registration.scope;
const BUILT = `${HOME}assets/`;
const FONTS = ['https://fonts.googleapis.com', 'https://fonts.gstatic.com'];

/** Stores a page with the files it was built with, and drops the ones from older builds. */
async function keep(page) {
  if (!page.ok || !page.headers.get('content-type')?.includes('text/html')) return;
  const box = await caches.open(BOX);
  const html = await page.clone().text();
  const files = [...html.matchAll(/(?:src|href)="(\.\/assets\/[^"]+)"/g)].map(
    ([, path]) => new URL(path, HOME).href,
  );
  if (files.length === 0) return;
  const need = async (file) => (await box.match(file)) ?? (await box.add(file), box.match(file));
  // The scripts name the pictures they use.
  for (const file of [...files]) {
    const kept = await need(file);
    if (!file.endsWith('.js')) continue;
    for (const [, name] of (await kept.text()).matchAll(/[`"']([\w-]+\.webp)/g))
      files.push(BUILT + name);
  }
  await Promise.all(files.map(need));
  await box.put(HOME, page);
  for (const { url } of await box.keys())
    if (url.startsWith(BUILT) && !files.includes(url)) await box.delete(url);
}

async function open(event) {
  try {
    const page = await fetch(event.request);
    event.waitUntil(keep(page.clone()).catch(() => undefined));
    return page;
  } catch (error) {
    const kept = await caches.match(HOME);
    if (kept) return kept;
    throw error;
  }
}

/** For files whose name changes whenever they do, and the font. */
async function fromBox(request) {
  const box = await caches.open(BOX);
  const kept = await box.match(request);
  if (kept) return kept;
  const file = await fetch(request);
  if (file.ok || file.type === 'opaque') await box.put(request, file.clone());
  return file;
}

self.addEventListener('install', (event) => {
  void self.skipWaiting();
  event.waitUntil(fetch(HOME).then(keep));
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return;
  if (request.mode === 'navigate') event.respondWith(open(event));
  else if (request.url.startsWith(BUILT) || FONTS.includes(new URL(request.url).origin))
    event.respondWith(fromBox(request));
});
