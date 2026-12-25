// Frame sequences of one move each, to judge motion rather than single stills.
// node moves.mjs <cycle|early|feet|strip|finish|hands|throw|soft|pack>:<pc|tall|wide>
import { data, Rig } from './rig';

const [what = 'cycle', size = 'pc'] = (process.argv[2] ?? 'cycle:pc').split(':');
const [w, h, tier] =
  size === 'pc'
    ? ([640, 360, 'pc'] as const)
    : size === 'tall'
      ? ([260, 520, 'phone'] as const)
      : ([560, 262, 'phone'] as const);
const r = new Rig(w, h, tier);
let n = 0;
/** Plays `s` seconds, saving a picture every `every` ticks. */
const film = (s: number, change: object, every: number): void => {
  const ticks = Math.round(s * 60);
  for (let i = 0; i < ticks; i++) {
    r.run(1 / 60, i === 0 ? change : {});
    if (i % every === every - 1) r.save(`${what}-${size}-${String(n++).padStart(2, '0')}`);
  }
};
/** Turns the view smoothly while filming, as a thumb or a mouse would. */
const turn = (s: number, yawDeg: number, pitchDeg: number, every: number): void => {
  const ticks = Math.round(s * 60);
  const from = { yaw: r.input.yaw, pitch: r.input.pitch };
  for (let i = 1; i <= ticks; i++) {
    const t = (i / ticks) ** 2 * (3 - (2 * i) / ticks);
    r.run(1 / 60, {
      yaw: from.yaw + ((yawDeg * Math.PI) / 180 - from.yaw) * t,
      pitch: from.pitch + ((pitchDeg * Math.PI) / 180 - from.pitch) * t,
    });
    if (i % every === 0) r.save(`${what}-${size}-${String(n++).padStart(2, '0')}`);
  }
};
if (what === 'throw' || what === 'soft' || what === 'hands' || what === 'pack')
  r.state.player.shovel = null;
if (what === 'cycle') {
  // Spawn, hold to fill, keep holding while turning to the lawn, let go.
  r.run(0.2).save(`${what}-${size}-${String(n++).padStart(2, '0')}`);
  r.look(-8, -46).run(0.3);
  film(1.5, { main: true }, 9);
  turn(0.5, -72, -20, 10);
  film(0.8, { main: false }, 6);
} else if (what === 'early') {
  r.look(-15, -46).run(0.3);
  film(0.5, { main: true }, 10);
  film(1.3, { main: false }, 6);
} else if (what === 'feet') {
  r.look(-15, -46).run(0.3).run(1.6, { main: true });
  turn(0.3, 0, -68, 9);
  film(0.9, { main: false }, 5);
} else if (what === 'strip') {
  r.put(-3, 6).look(0, -46);
  const { amount } = r.state.snow;
  amount.forEach((a, k) => (amount[k] = Math.min(a, 0.035)));
  r.state.snow.press(-3, 4, 0.01, 0);
  r.run(0.3).run(0.3, { main: true });
  film(2.4, { moveZ: 0.9 }, 12);
} else if (what === 'finish') {
  const { path } = data.yard;
  r.put(-3, 3.4).look(0, -22).run(0.3);
  r.state.job.started = true;
  r.state.snow.wipe({ ...path, d: path.d * 0.9, z: path.z - 0.3, w: path.w });
  r.state.snow.add(-3.2, 0.5, 0.1, 0.004);
  r.state.snow.add(-2.7, -1, 0.1, 0.004);
  r.run(0.2);
  r.state.snow.wipe({ ...path, d: path.d * 0.965, z: path.z - 0.2 });
  film(2, {}, 11);
} else if (what === 'throw' || what === 'soft') {
  r.put(1.2, 4).look(-20, -6).run(0.5);
  film(0.62, { main: true }, 5);
  film(what === 'soft' ? 0.15 : 0.7, {}, 7);
  film(0.3, { main: false }, 2);
} else if (what === 'hands') {
  r.put(2.2, 4.6).look(0, -34).run(0.5);
  film(1.2, { second: true }, 7);
  film(0.3, { second: false }, 8);
  film(0.08, { main: true }, 5);
  film(0.6, { main: false }, 5);
} else if (what === 'pack') {
  r.put(2.2, 4.6).look(0, -20).run(0.5).run(1.2, { second: true }).run(0.4, { second: false });
  film(0.05, { second: true }, 3);
  film(0.8, { second: false }, 5);
}
