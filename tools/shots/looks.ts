// What you see of yourself at every pitch, on each shape of screen.
// node looks.mjs <still|dig|toss|hands>:<wide|thin|pc|tall>
import { Rig } from './rig';

const [what = 'still', size = 'wide'] = (process.argv[2] ?? 'still:wide').split(':');
const [w, h, tier] = (
  {
    wide: [560, 258, 'phone'],
    thin: [640, 200, 'phone'],
    pc: [560, 315, 'pc'],
    tall: [240, 480, 'phone'],
  } as const
)[size as 'wide' | 'thin' | 'pc' | 'tall'];
let n = 0;
const said: string[] = [];
const shot = (r: Rig, note: string): void => {
  const id = `looks-${what}-${size}-${String(n++).padStart(2, '0')}`;
  r.save(id);
  said.push(`${id} ${note}`);
};
if (what === 'still') {
  for (const loaded of [false, true]) {
    const r = new Rig(w, h, tier);
    r.look(-15, -46).run(0.3);
    if (loaded) r.run(1.8, { main: true });
    for (const pitch of [-86, -60, -30, 0, 30, 60, 86])
      shot(r.look(-15, pitch).run(0.6), `${loaded ? 'full' : 'empty'} ${pitch}`);
  }
} else if (what === 'hands') {
  const r = new Rig(w, h, tier);
  r.state.player.shovel = null;
  r.put(2.2, 4.6);
  for (const pitch of [-60, 0, 60]) shot(r.look(-15, pitch).run(0.6), `empty ${pitch}`);
  r.look(-15, -40).run(1.2, { second: true }).run(0.6, { second: false });
  for (const pitch of [-60, 0, 60]) shot(r.look(-15, pitch).run(0.6), `ball ${pitch}`);
  for (const pitch of [0, 40]) {
    r.look(-15, pitch).run(0.7, { main: true });
    shot(r, `wound up ${pitch}`);
    r.run(0.1, { main: false });
    shot(r, `throw ${pitch}`);
    shot(r.run(0.12), `through ${pitch}`);
    r.look(-15, -40).run(0.6).run(1.2, { second: true }).run(0.6, { second: false });
  }
} else if (what === 'dig') {
  for (const pitch of [-70, -46, -25]) {
    const r = new Rig(w, h, tier);
    r.look(-15, pitch).run(0.3);
    r.run(1 / 60, { main: true });
    for (let i = 0; i < 6; i++) shot(r.run(0.2), `dig ${pitch} at ${((i + 1) * 0.2).toFixed(1)}`);
  }
} else {
  for (const pitch of [-15, 20, 60]) {
    const r = new Rig(w, h, tier);
    r.look(-15, -46).run(0.3).run(1.8, { main: true }).look(-70, pitch).run(0.5);
    r.run(1 / 60, { main: false });
    for (let i = 0; i < 6; i++) shot(r.run(0.1), `toss ${pitch} at ${((i + 1) * 0.1).toFixed(1)}`);
  }
}
console.log(said.join('\n'));
