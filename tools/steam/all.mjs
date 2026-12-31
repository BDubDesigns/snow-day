// The whole store page over again, after the game's look changes:
// npm run steam -- --font <Fredoka SemiBold .ttf> [--out folder] [--level ultra] [--only pictures,screens,art,clips,trailer]
// The finished things go in <out>/screenshots, <out>/art and <out>/trailer.mp4, and what they're made of in <out>/film.
// About an hour and a half without a graphics card. See README, "Store page".
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const { values: o } = parseArgs({
  options: {
    font: { type: 'string' },
    out: { type: 'string', default: '/tmp/steam' },
    level: { type: 'string', default: 'ultra' },
    only: { type: 'string', default: 'pictures,screens,art,clips,trailer' },
  },
});
if (!o.font) {
  console.error('--font wants Fredoka SemiBold as a .ttf, from fonts.google.com/specimen/Fredoka.');
  process.exit(1);
}
const font = resolve(o.font);
const out = resolve(o.out);
const film = `${out}/film`;
mkdirSync(film, { recursive: true });

/** The ones for the store page, in the order they go up. */
const PICKS = [
  ['p1-walk-a', '01-down-to-the-concrete'],
  ['p3-car-b', '02-dig-out-the-car'],
  ['p4-plow-a', '03-plow-the-road'],
  ['p6-sale-b', '04-truck-for-sale'],
  ['u1-board', '05-who-gets-cleared-next'],
  ['p2-pusher-b', '06-the-wide-pusher'],
  ['p5-drift-a', '07-through-the-big-drift'],
  ['p7-hall-b', '08-town-hall-at-night'],
  ['p10-ice', '09-break-up-the-ice'],
  ['u3-first-job', '10-the-first-job'],
];

const run = (what, args) => {
  const { status } = spawnSync(what, args, { stdio: 'inherit' });
  if (status) process.exit(status ?? 1);
};
const here = (file) => fileURLToPath(new URL(file, import.meta.url));
const node = (file, ...args) => run(process.execPath, [here(file), ...args]);
const look = ['--level', o.level, '--out', film];

const steps = {
  pictures: () => node('take.mjs', '--kind', 'picture', '--ready', '25', ...look),
  screens: () => node('screens.mjs', '--font', font, ...look),
  art: () => run('python3', [here('art/capsules.py'), film, font, `${out}/art`]),
  clips: () => node('take.mjs', '--kind', 'clip', ...look),
  trailer: () => node('cut.mjs', '--in', film, '--font', font, '--out', `${out}/trailer.mp4`),
};
const wanted = o.only.split(',');
for (const [name, go] of Object.entries(steps)) if (wanted.includes(name)) go();
if (wanted.includes('pictures') || wanted.includes('screens')) {
  mkdirSync(`${out}/screenshots`, { recursive: true });
  for (const [from, to] of PICKS)
    copyFileSync(`${film}/${from}.png`, `${out}/screenshots/${to}.png`);
}
