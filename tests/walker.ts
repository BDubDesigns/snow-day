import { Rng } from '../src/core/rng';
import { deepOf, walkLegs } from '../src/core/ground';
import { openWay } from '../src/core/world';
import { data, type Script } from './play';

/** How quickly a person does things between scoops. */
export interface Pace {
  /** Turning to aim, and turning back (s). */
  turnS: number;
  /** Looking for the next spot (s). */
  thinkS: number;
  /** How far off each scoop is (m; nobody is spot on), and how often they let go too soon (0 to 1). */
  slopM?: number;
  early?: number;
  /** Tips each load out beside them, instead of turning to throw it. */
  dump?: boolean;
}

/** Whether a load thrown this way from here gets clear, with no wall or hedge close by to stop it. */
function clearThrow(s: Script, yaw: number, metres: number): boolean {
  const { x, z } = s.state.player;
  const to = { x: x + Math.sin(yaw) * metres, z: z - Math.cos(yaw) * metres };
  return openWay(s.data, s.state.player, to) === 1;
}

/**
 * Clears the front walk the way a person would: works up it in strips, throws each load onto the
 * nearer lawn, then goes back for whatever's left. `who` is whose luck they have with where each scoop lands.
 * Returns when the job's done or time runs out.
 */
export function clearWalk(
  s: Script,
  pace: Pace,
  maxS = 900,
  who = 'walker',
): { scoops: number; seconds: number } {
  const { path } = s.data.yard;
  const { state } = s;
  const { job, player: p } = state;
  const under = data.jobs[0].clearM;
  let scoops = 0;
  const rng = new Rng(who);
  const off = (): number => rng.range(-1, 1) * (pace.slopM ?? 0.04);
  const turnTo = (yaw: number, pitch: number, seconds: number): void => {
    const n = Math.max(1, Math.round(seconds * 60));
    const from = { yaw: s.input.yaw, pitch: s.input.pitch };
    const d = Math.atan2(Math.sin(yaw - from.yaw), Math.cos(yaw - from.yaw));
    for (let i = 1; i <= n; i++) {
      const t = (i / n) ** 2 * (3 - (2 * i) / n);
      s.run(1 / 60, { yaw: from.yaw + d * t, pitch: from.pitch + (pitch - from.pitch) * t });
    }
  };
  const walkTo = (x: number, z: number): void => {
    for (let i = 0; i < 400; i++) {
      const dx = x - p.x;
      const dz = z - p.z;
      const far = Math.hypot(dx, dz);
      if (far < 0.08) break;
      // Walking is relative to the view, as it is for a player.
      const { yaw } = s.input;
      const push = Math.min(1, far * 3);
      s.run(1 / 60, {
        moveX: ((dx * Math.cos(yaw) + dz * Math.sin(yaw)) / far) * push,
        moveZ: ((dx * Math.sin(yaw) - dz * Math.cos(yaw)) / far) * push,
      });
    }
    s.run(1 / 60, { moveX: 0, moveZ: 0 });
  };
  /** The best place to push next: the spot of walk with the most snow in front of a shovel's width. */
  const next = (): { x: number; z: number } | null => {
    let best: { x: number; z: number } | null = null;
    let most = 0;
    const blade = data.tools.shovels[p.shovel ?? 'red'];
    for (let z = path.z + path.d / 2 - 0.1; z > path.z - path.d / 2 + 0.05; z -= 0.12) {
      for (let c = -1; c <= 1; c++) {
        const x = path.x + c * (path.w / 2 - blade.bladeW / 2 - 0.02);
        let sum = 0;
        for (let u = -2; u <= 2; u++) {
          for (let v = 0; v < 4; v++) {
            // What's on the steps is for later, from up at the top of them.
            if (z - v * 0.12 < path.z - path.d / 2) continue;
            const h = state.snow.depthAt(x + (u / 5) * blade.bladeW, z - v * 0.12);
            if (h > under * 0.8) sum += Math.min(h, 0.15) + 0.02;
          }
        }
        // Nearer first, and work up the walk rather than hopping about.
        const score = sum - 0.35 * Math.hypot(x - p.x, z + 0.95 - p.z);
        if (sum > 0.05 && (best === null || score > most)) {
          most = score;
          best = { x, z };
        }
      }
    }
    return best;
  };
  const { steps } = s.data.yard;
  let trips = 0;
  /** Up onto the porch, and the steps pushed down from there, a shovel's width at a time. */
  const pushDown = (): void => {
    if (!steps) return;
    const back = steps.z - deepOf(steps);
    const { bladeW } = data.tools.shovels[p.shovel ?? 'red'];
    const lanes = Math.ceil(steps.w / (bladeW * 0.9));
    for (let lane = 0; lane < lanes; lane++) {
      const x = steps.x + (steps.w / 2 - bladeW / 2) * ((2 * lane) / (lanes - 1) - 1);
      walkTo(steps.x, steps.z + 0.5);
      walkTo(x, back - 0.3);
      turnTo(Math.PI, -0.8, pace.turnS);
      for (let i = 0; i < 24 && p.z < steps.z + 0.1; i++) s.run(0.5, { main: true, moveZ: 1 });
      s.run(0.4, { main: false, moveZ: 0 });
    }
  };
  // From the top down: the steps first, so the heap at the foot of them goes along with the walk.
  pushDown();
  while (!job.ready && state.elapsedS < maxS) {
    const at = next();
    if (!at && steps && trips++ < 3) {
      pushDown();
      continue;
    }
    if (!at) break;
    s.run(pace.thinkS);
    const down = -0.86;
    turnTo(0, down, pace.turnS * 0.6);
    walkTo(at.x + off(), at.z + 1.0 + off());
    turnTo(off() * 0.8, down + off() * 0.5, 0.05);
    s.run(1 / 60, { main: true });
    const stop = rng.next() < (pace.early ?? 0) ? 34 : 150;
    // Keep holding, and walk on if the arms run out before the blade's full.
    for (let i = 0; i < stop && p.act.kind === 'dig'; i++) {
      s.run(1 / 60, { moveZ: p.scoop.arm > 0.55 && at.z > path.z - path.d / 2 + 1 ? 0.8 : 0 });
    }
    s.run(1 / 60, { moveZ: 0 });
    scoops++;
    if (p.load > 0) {
      const near = p.x < path.x ? -1 : 1;
      const side = clearThrow(s, near * 1.25, 3) ? near : -near;
      if (pace.dump) {
        // A moment to find the button, then the load slides off.
        s.run(pace.turnS * 0.3);
        s.run(0.1, side < 0 ? { dumpLeft: true } : { dumpRight: true });
        s.run(0.3, { dumpLeft: false, dumpRight: false });
      } else turnTo(side * 1.25, -0.36, pace.turnS);
    }
    s.run(1 / 60, { main: false });
    s.run(0.42);
  }
  return { scoops, seconds: job.workedS };
}

/**
 * Brushes off the whole car the way a person would: round it from spot to spot, roof first at each,
 * drawing the snow toward them. Returns how long it took.
 */
export function brushCar(s: Script, maxS = 400): { seconds: number; share: number } {
  const { state } = s;
  const { shape } = state.car;
  const p = state.player;
  const from = state.elapsedS;
  const gap = data.car.standoffM + 0.03;
  const spent = (): number => state.elapsedS - from;
  const goTo = (x: number, z: number): void => {
    for (let i = 0; i < 600; i++) {
      const dx = x + shape.x - p.x;
      const dz = z + shape.z - p.z;
      const far = Math.hypot(dx, dz);
      if (far < 0.06) break;
      const { yaw } = s.input;
      const push = Math.min(1, far * 3);
      s.run(1 / 60, {
        moveX: ((dx * Math.cos(yaw) + dz * Math.sin(yaw)) / far) * push,
        moveZ: ((dx * Math.sin(yaw) - dz * Math.cos(yaw)) / far) * push,
      });
    }
    s.run(1 / 60, { moveX: 0, moveZ: 0 });
  };
  /** Sweeps the view from one tilt to another, a little to each side as it goes. */
  const pull = (yaw: number, top: number, low: number, seconds: number): void => {
    const n = Math.round(seconds * 60);
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      s.run(1 / 60, { yaw, pitch: top + (low - top) * t, main: true });
    }
  };
  // Along each side first, roof and glass in one pull. Then whatever's left, wherever they see some.
  for (const [side, yaw] of [
    [-1, Math.PI / 2],
    [1, -Math.PI / 2],
  ] as const) {
    const x = side * (shape.halfW + gap);
    for (let i = 0; i <= 15; i++) {
      const z = side * (-1.9 + (3.8 * i) / 15);
      s.run(1 / 60, { main: false });
      goTo(x, z);
      const cabin = z > -1.4 && z < 0.9;
      pull(yaw + (i % 2 ? 0.1 : -0.1), cabin ? 0.22 : -0.2, cabin ? -0.75 : -1.0, 1.4);
    }
    if (side > 0) break;
    s.run(1 / 60, { main: false });
    for (const [cx, cz] of [
      [-1, 1],
      [1, 1],
    ] as const)
      goTo(cx * (shape.halfW + gap + 0.2), cz * (shape.halfD + gap + 0.2));
  }
  const { car } = state;
  const { clearM, clearFilm, doneShare } = data.car.snow;
  const left = (x: number, z: number): boolean => {
    const i = Math.round(x / car.cell) + (car.cols - 1) / 2;
    const j = Math.round(z / car.cell) + (car.rows - 1) / 2;
    const k = j * car.cols + i;
    if (!car.holds[k]) return false;
    return (
      (car.amount[k] as number) >= clearM || (car.cling[j * car.wide + i] as number) >= clearFilm
    );
  };
  const tried = new Map<string, number>();
  while (state.carShare < doneShare && spent() < maxS) {
    // The worst patch within reach of where they stand, or anywhere if there's none.
    let best = { x: 0, z: 0, score: 0 };
    for (let z = -2; z <= 2; z += 0.16) {
      for (let x = -0.76; x <= 0.77; x += 0.16) {
        let n = 0;
        for (let i = -2; i <= 2; i++)
          for (let j = -2; j <= 2; j++) if (left(x + i * 0.08, z + j * 0.08)) n++;
        const far =
          Math.abs(z + shape.z - p.z) + (Math.sign(x) === Math.sign(p.x - shape.x) ? 0 : 5);
        // A patch that won't come clean from here gets left for the other side.
        const tries = tried.get(`${Math.sign(p.x - shape.x)},${x.toFixed(1)},${z.toFixed(1)}`) ?? 0;
        const score = n / (1.5 + far) / 4 ** tries;
        if (score > best.score) best = { x, z, score };
      }
    }
    if (!best.score) break;
    const side = Math.sign(best.x) || 1;
    s.run(1 / 60, { main: false });
    if (side !== Math.sign(p.x - shape.x)) {
      goTo(-side * (shape.halfW + gap + 0.2), shape.halfD + gap + 0.2);
      goTo(side * (shape.halfW + gap + 0.2), shape.halfD + gap + 0.2);
    }
    goTo(side * (shape.halfW + gap), best.z);
    // Aims at it, and pulls it toward them.
    const patch = `${side},${best.x.toFixed(1)},${best.z.toFixed(1)}`;
    tried.set(patch, (tried.get(patch) ?? 0) + 1);
    if (best.z > shape.cabin.from && best.z < shape.cabin.to) {
      pull(-side * (Math.PI / 2), 0.22, -0.75, 1.4);
      continue;
    }
    const aim = (x: number): number =>
      Math.atan2(shape.top(x, best.z) - p.y - data.player.eyeM, Math.abs(x + shape.x - p.x));
    pull(-side * (Math.PI / 2), aim(best.x - side * 0.15), aim(side * 0.8) - 0.25, 1.1);
  }
  s.run(1 / 60, { main: false });
  return { seconds: spent(), share: state.carShare };
}

/**
 * Pushes the front walk clear with the wide pusher: across it from lawn to lawn, a lane at a time, and
 * then back over whatever's left. With a `shovel` to switch to, they take down each pile it gets stuck
 * in, and pick up what's left with that. Returns how long it took and how much of it came clean.
 */
export function pushWalk(
  s: Script,
  maxS = 400,
  shovel?: 'red' | 'steel',
  dump = true,
): { seconds: number; share: number; pushes: number; scoops: number } {
  const { path } = s.data.yard;
  const { state } = s;
  const { job, player: p } = state;
  const { push, bladeW } = data.tools.shovels.pusher;
  if (!push) throw new Error('no pusher');
  while (p.shovel !== 'pusher') s.tap('tool');
  const under = data.jobs[0].clearM;
  let pushes = 0;
  let scoops = 0;
  const goTo = (x: number, z: number): void => {
    for (let i = 0; i < 400; i++) {
      const dx = x - p.x;
      const dz = z - p.z;
      const far = Math.hypot(dx, dz);
      if (far < 0.06) break;
      const { yaw } = s.input;
      const go = Math.min(1, far * 3);
      s.run(1 / 60, {
        moveX: ((dx * Math.cos(yaw) + dz * Math.sin(yaw)) / far) * go,
        moveZ: ((dx * Math.sin(yaw) - dz * Math.cos(yaw)) / far) * go,
      });
    }
    s.run(1 / 60, { moveX: 0, moveZ: 0 });
  };
  const left = path.x - path.w / 2;
  /** How much of a lane still has snow on it. */
  const dirty = (z: number): number => {
    let n = 0;
    for (let i = 0; i <= 16; i++)
      for (let j = -5; j <= 5; j++)
        if (state.snow.heightAt(left + (path.w * i) / 16, z + (bladeW * j) / 11) > under) n++;
    return n / 187;
  };
  const take = (id: string): void => {
    for (let i = 0; i < 9 && p.shovel !== id; i++) s.tap('tool').run(0.25);
  };
  /** Digs away whatever's highest in the piles that are stuck, till they'll push again. */
  const digDown = (id: string): void => {
    const { snow, stuckPiles } = state;
    take(id);
    for (let n = 0; n < 40 && stuckPiles.list.size > 0; n++) {
      let [m, x, z] = [0, 0, 0];
      for (const { cells, overM } of stuckPiles.list.values())
        for (const k of cells) {
          const h = Math.max(0, (snow.amount[k] as number) - overM);
          m += h;
          x += h * snow.xOf(k % snow.cols);
          z += h * snow.zOf(Math.floor(k / snow.cols));
        }
      [x, z] = [x / m, z / m];
      const far = Math.hypot(x - p.x, z - p.z);
      if (far > 1.2) goTo(x - ((x - p.x) / far) * 1.15, z - ((z - p.z) / far) * 1.15);
      s.face(x, snow.heightAt(x, z) * 0.5, z).run(0.2);
      s.run(1 / 60, { main: true });
      for (let i = 0; i < 200 && p.act.kind !== 'none'; i++) s.run(1 / 60);
      scoops++;
      // On over the pile, further out onto the lawn.
      s.run(0.3, { yaw: Math.PI / 2, pitch: -0.25 }).run(0.5, { main: false });
    }
    take('pusher');
  };
  while (!job.ready && state.elapsedS < maxS) {
    let best = { z: 0, score: 0 };
    for (let z = path.z - path.d / 2 + 0.35; z <= path.z + path.d / 2 - 0.3; z += 0.08) {
      const score = dirty(z) - 0.12 * Math.abs(z - p.z);
      if (dirty(z) > 0.005 && (!best.score || score > best.score)) best = { z, score };
    }
    if (!best.score && !shovel) break;
    if (shovel && dirty(best.z) < 0.5) {
      take(shovel);
      scoops += clearWalk(s, { turnS: 0.55, thinkS: 0.5, slopM: 0.12, dump }, maxS).scoops;
      break;
    }
    // Always from the left, off onto the lawn, so nothing already piled there gets pushed back.
    const side = 1;
    const n = 18;
    const from = s.input.yaw;
    for (let i = 1; i <= n; i++)
      s.run(1 / 60, { yaw: from + ((side * Math.PI) / 2 - from) * (i / n), pitch: -0.7 });
    goTo(path.x - side * (path.w / 2 + push.nearM + 0.12), best.z);
    s.run(0.3, { main: true });
    for (
      let i = 0;
      i < 420 &&
      !p.shove.stuck &&
      !p.shove.refused &&
      (p.digAt.x - path.x) * side < path.w / 2 + 0.4;
      i++
    )
      s.run(1 / 60, { moveZ: 1 });
    s.run(0.5, { main: false, moveZ: 0 });
    pushes++;
    if (shovel && state.stuckPiles.list.size > 0) digDown(shovel);
  }
  return { seconds: job.workedS, share: job.share, pushes, scoops };
}

/**
 * Clears a walk with corners and steps in it: up each leg from the street, then each step from the one
 * two below, throwing every load off to the nearer side. Returns when the job's done or time runs out.
 */
export function clearLegs(
  s: Script,
  maxS = 1200,
  more: ReturnType<typeof walkLegs> = [],
): { scoops: number; seconds: number } {
  const { state } = s;
  const { job, player: p, snow } = state;
  const { yard, jobs } = s.data;
  const { steps } = yard;
  const under = jobs[0].clearM;
  const w = data.tools.shovels[p.shovel ?? 'red'].bladeW;
  // And any way of their own across the lawn.
  const ways = [...walkLegs(yard), ...more];
  const flight = steps ? walkLegs(yard).length - 1 : -1;
  const legs = ways.map((leg, i, all) => {
    // Steps always go up toward the house, however wide they are.
    const across = i !== flight && leg.w > leg.d;
    const west = across && leg.x < (all[i - 1]?.x ?? 0);
    return { ...leg, yaw: across ? (west ? -1 : 1) * (Math.PI / 2) : 0 };
  });
  const turnTo = (yaw: number, pitch: number, seconds: number): void => {
    const n = Math.max(1, Math.round(seconds * 60));
    const from = { yaw: s.input.yaw, pitch: s.input.pitch };
    const d = Math.atan2(Math.sin(yaw - from.yaw), Math.cos(yaw - from.yaw));
    for (let i = 1; i <= n; i++) {
      const t = (i / n) ** 2 * (3 - (2 * i) / n);
      s.run(1 / 60, { yaw: from.yaw + d * t, pitch: from.pitch + (pitch - from.pitch) * t });
    }
  };
  const walkTo = (x: number, z: number): void => {
    for (let i = 0; i < 500; i++) {
      const dx = x - p.x;
      const dz = z - p.z;
      const far = Math.hypot(dx, dz);
      if (far < 0.08) break;
      const { yaw } = s.input;
      const push = Math.min(1, far * 3);
      s.run(1 / 60, {
        moveX: ((dx * Math.cos(yaw) + dz * Math.sin(yaw)) / far) * push,
        moveZ: ((dx * Math.sin(yaw) - dz * Math.cos(yaw)) / far) * push,
      });
    }
    s.run(1 / 60, { moveX: 0, moveZ: 0 });
  };
  interface Spot {
    x: number;
    z: number;
    yaw: number;
    /** Where to stand, how far short of it. */
    back: number;
    side: number;
    key: string;
    leg: number;
  }
  const tried = new Map<string, number>();
  /** How much there is to take from a blade's width of ground, going forward from a spot. */
  const lying = (x: number, z: number, yaw: number, long: number): number => {
    let sum = 0;
    for (let u = -2; u <= 2; u++)
      for (let v = 0.05; v < long; v += 0.1) {
        const h = snow.depthAt(
          x + Math.cos(yaw) * (u / 5) * w + Math.sin(yaw) * v,
          z + Math.sin(yaw) * (u / 5) * w - Math.cos(yaw) * v,
        );
        if (h > under * 0.8) sum += Math.min(h, 0.15) + 0.02;
      }
    return sum;
  };
  const next = (): Spot | null => {
    let best: Spot | null = null;
    let most = 0;
    legs.forEach((leg, n) => {
      const { yaw } = leg;
      const f = { x: Math.sin(yaw), z: -Math.cos(yaw) };
      const r = { x: Math.cos(yaw), z: Math.sin(yaw) };
      const long = yaw ? leg.w : leg.d;
      const wide = yaw ? leg.d : leg.w;
      // Side by side, close enough together that nothing's left standing in between.
      const lanes = Math.max(n === flight ? 7 : 3, Math.ceil(wide / (w * 0.92)));
      const rows: { at: number; long: number; back: number }[] = [];
      if (n === flight && steps)
        for (let a = 0, i = 0; a < leg.d - 0.3; i++) {
          rows.push({ at: a + 0.02, long: steps.treadM, back: 0.72 });
          // The landing is deep enough to take in two goes.
          a += i < steps.rises - 1 ? steps.treadM : 0.32;
        }
      else
        for (let a = 0.1; a < long - 0.05; a += 0.12) rows.push({ at: a, long: 0.45, back: 0.95 });
      for (const row of rows)
        for (let c = 0; c < lanes; c++) {
          const side = ((c * 2) / (lanes - 1) - 1) * (wide / 2 - w / 2 - 0.02);
          const x = leg.x + f.x * (row.at - long / 2) + r.x * side;
          const z = leg.z + f.z * (row.at - long / 2) + r.z * side;
          const sum = lying(x, z, yaw, row.long);
          const key = `${n},${row.at.toFixed(2)},${c}`;
          if (sum < 0.05) continue;
          const stand = { x: x - f.x * row.back, z: z - f.z * row.back };
          const score =
            sum -
            0.35 * Math.hypot(stand.x - p.x, stand.z - p.z) -
            n * 0.5 -
            0.5 * (tried.get(key) ?? 0);
          if (best && score <= most) continue;
          most = score;
          best = { x, z, yaw, back: row.back, side, key, leg: n };
        }
    });
    return best;
  };
  let scoops = 0;
  while (!job.ready && state.elapsedS < maxS) {
    const at = next();
    if (!at) break;
    tried.set(at.key, (tried.get(at.key) ?? 0) + 1);
    s.run(0.2);
    turnTo(at.yaw, -0.86, 0.2);
    walkTo(at.x - Math.sin(at.yaw) * at.back, at.z + Math.cos(at.yaw) * at.back);
    // Looks a little past the near edge of it, and pushes on from there.
    const into = { x: at.x + Math.sin(at.yaw) * 0.18, z: at.z - Math.cos(at.yaw) * 0.18 };
    s.face(into.x, snow.heightAt(into.x, into.z), into.z);
    s.run(1 / 60, { main: true });
    for (let i = 0; i < 150 && p.act.kind === 'dig'; i++)
      s.run(1 / 60, { moveZ: p.scoop.arm > 0.55 && at.back > 0.8 ? 0.8 : 0 });
    s.run(1 / 60, { moveZ: 0 });
    scoops++;
    if (p.load > 0) {
      const near = at.side < 0 ? -1.25 : 1.25;
      const ways = [near, -near].filter((off) => clearThrow(s, at.yaw + off, 2));
      // Nobody throws it from one track onto the one beside it.
      const beside = (off: number): boolean => {
        const way = { x: Math.sin(at.yaw + off), z: -Math.cos(at.yaw + off) };
        const [x, z] = [at.x + way.x * 1.76, at.z + way.z * 1.76];
        return legs.some(
          (l, n) =>
            n !== at.leg &&
            l.yaw === at.yaw &&
            l.line !== undefined &&
            Math.abs(x - l.x) < l.w / 2 &&
            Math.abs(z - l.z) < l.d / 2,
        );
      };
      const way = ways.find((off) => !beside(off)) ?? ways[0];
      if (way !== undefined) turnTo(at.yaw + way, -0.36, 0.35);
      else {
        // Walls both sides: round they go, and out with it till they can throw it off to one side.
        const out = Math.PI - 0.42;
        while (!clearThrow(s, out, 5.6) && p.z < 8) walkTo(p.x, p.z + 0.6);
        turnTo(out, 0.02, 0.55);
      }
    }
    s.run(1 / 60, { main: false });
    s.run(0.42);
  }
  return { scoops, seconds: job.workedS };
}

/**
 * Clears a walk with corners and steps in it with the wide pusher and the red shovel: pushes each leg
 * off to one side a lane at a time, takes down any pile that sticks with the red one, then goes up the
 * steps and round the scraps with it, since a pusher can't climb.
 */
export function pushLegs(
  s: Script,
  maxS = 1200,
): { seconds: number; pushes: number; scoops: number; stuck: number; pushedS: number } {
  const { state } = s;
  const { job, player: p, snow, stuckPiles } = state;
  const { push, bladeW } = data.tools.shovels.pusher;
  if (!push) throw new Error('no pusher');
  const [first, ...rest] = [s.data.yard.path, ...s.data.yard.legs];
  const counts = { pushes: 0, scoops: 0, stuck: 0 };
  const take = (id: string): void => {
    for (let i = 0; i < 9 && p.shovel !== id; i++) s.tap('tool').run(0.25);
  };
  const turnTo = (yaw: number, pitch: number, seconds: number): void => {
    const n = Math.max(1, Math.round(seconds * 60));
    const from = { yaw: s.input.yaw, pitch: s.input.pitch };
    const d = Math.atan2(Math.sin(yaw - from.yaw), Math.cos(yaw - from.yaw));
    for (let i = 1; i <= n; i++)
      s.run(1 / 60, {
        yaw: from.yaw + (d * i) / n,
        pitch: from.pitch + ((pitch - from.pitch) * i) / n,
      });
  };
  const goTo = (x: number, z: number): void => {
    for (let i = 0; i < 400; i++) {
      const dx = x - p.x;
      const dz = z - p.z;
      const far = Math.hypot(dx, dz);
      if (far < 0.08) break;
      const { yaw } = s.input;
      const go = Math.min(1, far * 3) / far;
      s.run(1 / 60, {
        moveX: (dx * Math.cos(yaw) + dz * Math.sin(yaw)) * go,
        moveZ: (dx * Math.sin(yaw) - dz * Math.cos(yaw)) * go,
      });
    }
    s.run(1 / 60, { moveX: 0, moveZ: 0 });
  };
  /** Digs away whatever's highest in the nearest stuck pile that's in their way, till they'll push again. */
  const digDown = (yaw: number): void => {
    take('red');
    for (let n = 0; n < 40; n++) {
      const piles = [...stuckPiles.list.values()].map(({ cells, overM }) => {
        let [m, x, z] = [0, 0, 0];
        for (const k of cells) {
          const h = Math.max(0, (snow.amount[k] as number) - overM);
          m += h;
          x += h * snow.xOf(k % snow.cols);
          z += h * snow.zOf(Math.floor(k / snow.cols));
        }
        return { x: x / m, z: z / m };
      });
      const away = (a: { x: number; z: number }): number => Math.hypot(a.x - p.x, a.z - p.z);
      const [pile] = piles.filter((a) => away(a) < 3).sort((a, b) => away(a) - away(b));
      if (!pile) break;
      const { x, z } = pile;
      const far = away(pile);
      if (far > 1.2) goTo(x - ((x - p.x) / far) * 1.15, z - ((z - p.z) / far) * 1.15);
      s.face(x, snow.heightAt(x, z) * 0.5, z).run(0.2);
      s.run(1 / 60, { main: true });
      for (let i = 0; i < 200 && p.act.kind !== 'none'; i++) s.run(1 / 60);
      counts.scoops++;
      turnTo(yaw, -0.25, 0.3);
      s.run(0.42, { main: false });
    }
    take('pusher');
  };
  take('pusher');
  const { clearM } = data.jobs[0];
  // How far off the edge a push goes (m), and the share of a lane that has to be dirty to be worth one.
  const [past, worth] = [0.25, 0.12];
  for (const leg of [first, ...rest]) {
    const along = leg.w > leg.d;
    // With a wall just past where it would end up, they shovel that bit instead.
    const off = { x: leg.x + (along ? 0 : leg.w / 2), z: leg.z + (along ? leg.d / 2 : 0) };
    if (openWay(s.data, leg, { x: off.x + (along ? 0 : 2), z: off.z + (along ? 2 : 0) }) < 1)
      continue;
    // North and south legs go off to the right, or to the left where that would bury the start of another one. One that
    // crosses the lawn goes toward the street, stopping short of the leg it came from.
    const buries = (at: number): boolean =>
      rest.some(
        (o) =>
          o !== leg && o.w > o.d && o.x > leg.x && Math.abs(at - o.z) < (o.d + bladeW) / 2 + 0.4,
      );
    const wide = Math.min(leg.w, leg.d);
    const right = leg.x > first.x;
    const [near, far] = [first.x - first.w / 2, first.x + first.w / 2];
    const from = !along
      ? leg.z - leg.d / 2
      : right
        ? Math.max(leg.x - leg.w / 2, far)
        : leg.x - leg.w / 2;
    const to = !along
      ? leg.z + leg.d / 2
      : right
        ? leg.x + leg.w / 2
        : Math.min(leg.x + leg.w / 2, near);
    /** How much of a lane across it still has snow on it. */
    const dirty = (at: number): number => {
      let n = 0;
      for (let i = 0; i < 12; i++)
        for (let j = -5; j <= 5; j++) {
          const f = ((i + 0.5) / 12 - 0.5) * wide;
          const r = at + (bladeW * 0.96 * j) / 10;
          if (snow.depthAt(along ? r : leg.x + f, along ? leg.z + f : r) > clearM) n++;
        }
      return n / 132;
    };
    /** How often it has pushed at one spot. A person soon takes the red shovel to what won't come. */
    const tries = new Map<string, number>();
    // Down it a lane at a time, and then back wherever enough was left to be worth a push.
    for (let n = 0; n < 60 && !job.ready; n++) {
      let best = { at: 0, score: 0 };
      for (let at = to - bladeW / 2 + 0.04; at > from + bladeW / 2 - 0.08; at -= 0.06) {
        if ((tries.get(at.toFixed(2)) ?? 0) > 2) continue;
        const left = dirty(at);
        const near = Math.abs(at - (along ? p.x : p.z));
        const score = left - 0.1 * near;
        if (left > worth && (!best.score || score > best.score)) best = { at, score };
      }
      if (!best.score) break;
      const { at } = best;
      const left = !along && buries(at);
      const yaw = along ? Math.PI : (left ? -1 : 1) * (Math.PI / 2);
      const [fx, fz] = along ? [0, 1] : [left ? -1 : 1, 0];
      tries.set(at.toFixed(2), (tries.get(at.toFixed(2)) ?? 0) + 1);
      s.run(0.2);
      turnTo(yaw, -0.7, 0.3);
      const back = wide / 2 + push.nearM + 0.1;
      goTo((along ? at : leg.x) - fx * back, (along ? leg.z : at) - fz * back);
      s.run(0.3, { main: true });
      const gone = (): number => (p.digAt.x - leg.x) * fx + (p.digAt.z - leg.z) * fz;
      for (
        let i = 0;
        i < 420 && !p.shove.stuck && !p.shove.refused && gone() < wide / 2 + past;
        i++
      )
        s.run(1 / 60, { moveZ: 1 });
      s.run(0.4, { main: false, moveZ: 0 });
      counts.pushes++;
      if (stuckPiles.list.size > 0) {
        counts.stuck++;
        digDown(yaw);
      }
    }
  }
  const pushedS = job.workedS;
  take('red');
  counts.scoops += clearLegs(s, maxS).scoops;
  return { seconds: job.workedS, ...counts, pushedS };
}

/**
 * Gets rid of the ice on the walk once the snow's off it, working up from the street with whatever
 * shovel is in hand. Under `pry` they chop a way in, then keep the shovel going under what's left.
 * Otherwise they chop all of it up, as they had to once, and shovel off the pieces.
 */
export function clearIce(
  s: Script,
  how: 'pry' | 'chop',
  maxS = 600,
): { seconds: number; chops: number; scoops: number } {
  const { state } = s;
  const { job, player: p, snow } = state;
  const { patch } = s.data.ice;
  const { path } = s.data.yard;
  const from = state.elapsedS;
  const rng = new Rng('ice worker');
  const off = (m: number): number => rng.range(-1, 1) * m;
  const w = data.tools.shovels[p.shovel ?? 'red'].bladeW;
  let chops = 0;
  let scoops = 0;
  const goTo = (x: number, z: number): void => {
    for (let i = 0; i < 400; i++) {
      const dx = x - p.x;
      const dz = z - p.z;
      const far = Math.hypot(dx, dz);
      if (far < 0.08) break;
      const { yaw } = s.input;
      const push = Math.min(1, far * 3);
      s.run(1 / 60, {
        moveX: ((dx * Math.cos(yaw) + dz * Math.sin(yaw)) / far) * push,
        moveZ: ((dx * Math.sin(yaw) - dz * Math.cos(yaw)) / far) * push,
      });
    }
    s.run(1 / 60, { moveX: 0, moveZ: 0 });
  };
  const lookAt = (x: number, z: number, seconds: number): void => {
    const [yaw, pitch] = [s.input.yaw, s.input.pitch];
    const flat = Math.hypot(x - p.x, z - p.z);
    const to = { yaw: Math.atan2(x - p.x, p.z - z), pitch: -Math.atan2(p.y + 1.34, flat) };
    const n = Math.max(1, Math.round(seconds * 60));
    for (let i = 1; i <= n; i++) {
      const t = (i / n) ** 2 * (3 - (2 * i) / n);
      s.run(1 / 60, { yaw: yaw + (to.yaw - yaw) * t, pitch: pitch + (to.pitch - pitch) * t });
    }
  };
  /** The nearest thing to the street in a lane that still has to go, ice or its pieces. */
  const nearest = (x: number, pieces: boolean): number | null => {
    for (let z = patch.z + patch.d / 2 + 0.4; z > patch.z - patch.d / 2 - 0.4; z -= 0.05)
      for (let u = -0.4; u <= 0.4; u += 0.2) {
        const at = x + u * w;
        if (snow.iceNear(at, z, 0.04) || (pieces && snow.depthAt(at, z) > 0.012)) return z;
      }
    return null;
  };
  const scoop = (x: number, z: number): void => {
    goTo(x + off(0.05), z + 1.1);
    lookAt(p.x + off(0.03), z - 0.1, 0.3);
    s.run(1 / 60, { main: true });
    for (let i = 0; i < 900 && p.act.kind === 'dig'; i++) s.run(1 / 60, { moveZ: 0.6 });
    s.run(1 / 60, { moveZ: 0 });
    scoops++;
    if (p.load > 0) lookAt(p.x + (x < path.x ? -2 : 2), p.z - 0.8, 0.4);
    s.run(0.5, { main: false });
  };
  const chopAt = (x: number, z: number): void => {
    goTo(x + off(0.05), z + 1.15);
    lookAt(x + off(0.05), z + off(0.05), 0.25);
    s.run(data.ice.chop.doneS, { second: true });
    s.run(0.05, { second: false });
    chops++;
  };
  const lanes = [-1, 0, 1].map((c) => path.x + c * (path.w / 2 - w / 2));
  if (how === 'chop')
    for (let n = 0; n < 300 && state.elapsedS - from < maxS && !job.ready; n++) {
      let best: { x: number; z: number } | null = null;
      for (let z = patch.z + 1.6; z > patch.z - 1.6 && !best; z -= 0.2)
        for (let x = path.x - 0.55; x <= path.x + 0.56 && !best; x += 0.22)
          best = snow.iceNear(x, z, 0.13);
      if (!best) break;
      chopAt(best.x, best.z);
    }
  for (let n = 0; n < 300 && state.elapsedS - from < maxS && !job.ready; n++) {
    const spots = lanes.map((x) => ({ x, z: nearest(x, true) })).filter((l) => l.z !== null);
    spots.sort((a, b) => (b.z as number) - (a.z as number));
    const [at] = spots as { x: number; z: number }[];
    if (!at) break;
    s.run(0.2);
    const [had, was] = [state.job.share, state.events.length];
    scoop(at.x, at.z);
    const stopped = state.events.slice(was).some((e) => (e.type as string) === 'clunk');
    if (how === 'pry' && (stopped || state.job.share - had < 0.0005)) {
      const ice = nearest(at.x, false);
      if (ice !== null) for (let i = 0; i < 2; i++) chopAt(at.x, ice - 0.22);
    }
  }
  s.run(0.3, { main: false });
  return { seconds: state.elapsedS - from, chops, scoops };
}

/** Clears the walk with nothing but salt: shakes it on wherever the most snow is left, near them first. */
export function saltWalk(s: Script, maxS = 1500): { seconds: number; pounds: number } {
  const { state } = s;
  const { job, player: p, snow } = state;
  const { path } = s.data.yard;
  const { steps } = s.data.yard;
  const onSteps = steps ? deepOf(steps) : 0;
  while (!p.salting) s.tap('tool').run(0.1);
  const from = state.elapsedS;
  while (!job.ready && state.elapsedS - from < maxS) {
    let best = { x: path.x, z: path.z, score: -Infinity };
    for (let z = path.z - path.d / 2 - onSteps + 0.2; z < path.z + path.d / 2; z += 0.2)
      for (const x of z < path.z - path.d / 2 ? [-0.6, -0.3, 0, 0.3, 0.6] : [-0.4, 0, 0.4]) {
        let lies = 0;
        for (const [u, v] of [
          [0, 0],
          [0.15, 0],
          [-0.15, 0],
          [0, 0.15],
          [0, -0.15],
        ] as const)
          lies += snow.depthAt(path.x + x + u, z + v);
        const score = lies - 0.03 * Math.abs(z + 1.3 - p.z);
        if (lies > 0.01 && score > best.score) best = { x: path.x + x, z, score };
      }
    if (best.score === -Infinity) {
      s.run(0.5, { main: false, moveX: 0, moveZ: 0 });
      continue;
    }
    // Walks after it as they go, an arm's length off, and comes at the street end from the house side.
    // They keep an arm's length off, and do the street end from the house side.
    const side = best.z > path.z + path.d / 2 - 1.2 ? -1 : 1;
    const dx = path.x - p.x;
    const dz = best.z + side * 1.3 - p.z;
    const far = Math.max(0.01, Math.hypot(dx, dz));
    s.face(best.x, 0.05, best.z);
    const { yaw } = s.input;
    const go = Math.min(1, far * 2) / far;
    s.run(0.15, {
      main: Math.hypot(best.x - p.x, best.z - p.z) < 2.2,
      moveX: (dx * Math.cos(yaw) + dz * Math.sin(yaw)) * go,
      moveZ: (dx * Math.sin(yaw) - dz * Math.cos(yaw)) * go,
    });
  }
  s.run(0.1, { main: false, moveX: 0, moveZ: 0 });
  return { seconds: state.elapsedS - from, pounds: job.saltLb };
}
