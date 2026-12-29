import { cpSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { mergeConfig } from 'vite';

// The same page as the web's, built for the desktop app into desktop/page. It's the demo unless EDITION says full.
// What differs is only what a page needs the internet for: its letters come along with it, and it isn't installable.

// The demo unless told otherwise, and the web's own config reads this as it loads.
process.env.EDITION ??= 'demo';
const { default: web } = await import('../vite.config.ts');

const here = (path) => fileURLToPath(new URL(path, import.meta.url));

/** What the web page has in its head that means nothing here. */
const WEB_ONLY = [
  /\s*<meta\s+name="(claude:search|mobile-web-app-capable|apple-mobile-[a-z-]+)"[^>]*>/g,
  /\s*<link rel="(manifest|apple-touch-icon)"[^>]*>/g,
];
const FONT = /<link\s+rel="stylesheet"\s+href="https:\/\/fonts\.googleapis\.com[^>]*>/;

const letters = [500, 600]
  .map(
    (weight) =>
      `@font-face{font-family:Fredoka;font-weight:${weight};font-display:block;src:url(./letters/fredoka-latin-${weight}-normal.woff2) format('woff2')}`,
  )
  .join('');

// A computer's own grey scroll bars and hand would give the browser away.
const looks =
  '*{scrollbar-width:thin;scrollbar-color:rgb(23 51 92 / 35%) transparent}button,label{cursor:default}';

let out = '';

/** @returns {import('vite').Plugin} */
const desktop = () => ({
  name: 'desktop-page',
  configResolved({ build }) {
    out = build.outDir;
  },
  transformIndexHtml(html) {
    if (!FONT.test(html)) throw new Error('The page gets its letters some other way now');
    return WEB_ONLY.reduce((page, bit) => page.replace(bit, ''), html)
      .replace(FONT, `<style>${letters}</style>`)
      .replace('</head>', `<style>${looks}</style></head>`)
      .replace(/<title>[^<]*/, "<title>It's Sticking!");
  },
  closeBundle() {
    const from = here('node_modules/@fontsource/fredoka');
    for (const weight of [500, 600]) {
      const file = `fredoka-latin-${weight}-normal.woff2`;
      cpSync(`${from}/files/${file}`, `${out}/letters/${file}`);
    }
    cpSync(`${from}/LICENSE`, `${out}/letters/OFL.txt`);
  },
});

export default mergeConfig(web, {
  root: here('..'),
  build: { outDir: here('page'), emptyOutDir: true },
  plugins: [desktop()],
});
