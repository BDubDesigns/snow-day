// What the main screen shows, place by place, from the start, the middle and the end of each one's way.
// node tour.mjs [place ids, with commas, or all] [phone | pc] [storm] [shares along, with commas]
import { SnowField } from '../../src/core/snowField';
import { atHouse } from '../../src/core/house';
import { CarSnow } from '../../src/core/carSnow';
import { newGame } from '../../src/core/state';
import { stormOf } from '../../src/core/storm';
import { vistaOf } from '../../src/view/vista';
import { data, Rig } from './rig';

// The trampoline's mat is painted on a canvas, and there are none here.
Object.assign(globalThis, {
  document: {
    createElement: () => ({
      ...{ width: 1, height: 1, data: new Uint8Array(4 * 512 * 512).fill(70) },
      getContext: () => null,
    }),
  },
});

const [which = 'all', screen = 'phone', storm = 'fresh', shares = '0,0.5,1'] =
  process.argv.slice(2);
const pc = screen === 'pc';
const [w, h] = pc ? [1280, 720] : [912, 411];
const r = new Rig(w, h, pc ? 'ultra' : 'medium', storm);
const { menu, places } = data.tour;
const all = (g: Generator): void => {
  while (!g.next().done);
};
const laid = new Set(['short']);
for (const place of places) {
  if (which !== 'all' && !which.split(',').includes(place.id)) continue;
  for (const id of place.near) {
    if (laid.has(id)) continue;
    laid.add(id);
    const at = atHouse(data, id);
    const it = stormOf(data, storm);
    const lies = newGame(at, id, new SnowField(at, it), new CarSnow(at, it));
    const g = r.view.raise(at, lies);
    // What draws it is made ready out of step with this, so there's no waiting for it here.
    for (let s = g.next(); !s.done && s.value !== 'wait'; s = g.next());
    all(r.view.spread(at, lies));
  }
  for (const s of shares.split(',')) {
    r.view.from = vistaOf(data, place, Number(s), Math.min(menu.most, menu.px / w));
    r.view.render(r.state, 0.05, false);
    for (let i = 0; i < 60; i++) r.view.render(r.state, 0.05, false);
    r.view.render(r.state, 0);
    r.grab(`tour-${place.id}-${screen}-${s}`);
    console.log(place.id, s, JSON.stringify(r.view.cost));
  }
}
