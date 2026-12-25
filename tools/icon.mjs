// Draws public/icon.svg at the sizes phones ask for. Needs @resvg/resvg-js, not installed by default.
// node tools/icon.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { Resvg } from '@resvg/resvg-js';
const out = 'public';
const svg = readFileSync(`${out}/icon.svg`, 'utf8');
const square = svg.replace(' rx="108"', '');
// Android may cut this one to a circle, so the shovel keeps clear of the corners.
const inset = square.replace('rotate(20', 'translate(36 46) scale(0.86) rotate(20');
for (const [name, art, size] of [
  ['icon-192', svg, 192],
  ['icon-512', svg, 512],
  ['icon-maskable-512', inset, 512],
  ['icon-apple', square, 180],
])
  writeFileSync(
    `${out}/${name}.png`,
    new Resvg(art, { fitTo: { mode: 'width', value: size } }).render().asPng(),
  );
