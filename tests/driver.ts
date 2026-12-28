import { tossReach } from '../src/core/aim';
import { type Left, leftAreas } from '../src/core/job';
import { Rng } from '../src/core/rng';
import { solidBoxes } from '../src/core/world';
import { data, type Script } from './play';

const WAYS = [0, 0.5, 1, -0.5].map((t) => t * Math.PI);
/** Just onto the road (z). */
const CURB = 11.9;
/** Heights get looked over on a grid this fine (m). */
const FINE = 0.1;

interface Plan {
  tool: 'red' | 'pusher';
  /** Where to stand, and which way to face. */
  x: number;
  z: number;
  yaw: number;
  /** How far they push (m), and which spot to dig. */
  long: number;
  at: { x: number; z: number };
  rate: number;
  key: string;
}

/**
 * Clears a driveway the way somebody who's got the hang of it would: looks it over, and does whatever
 * shifts the most snow for the time it takes. With a pusher they shove what they can right off the
 * nearest edge, and get the red shovel out for the rest and for the piles it gets stuck in.
 */
export function clearDrive(
  s: Script,
  how: {
    pusher: boolean;
    toRoad?: boolean;
    turnS?: number;
    thinkS?: number;
    slopM?: number;
    seed?: string;
  },
  maxS = 1500,
): { seconds: number; pushes: number; scoops: number; stuck: number; redS: number } {
  const { turnS = 0.35, thinkS = 0.2, slopM = 0.08 } = how;
  const { state } = s;
  const { job, player: p, snow } = state;
  const { shape } = state.car;
  const [drive, ...rest] = leftAreas(state, s.data) as [Left, ...Left[]];
  const [x0, x1] = [drive.x - drive.w / 2, drive.x + drive.w / 2];
  const [z0, z1] = [drive.z - drive.d / 2, drive.z + drive.d / 2];
  const { apron, walk, onRoad } = s.data.yard;
  /** Whether they can stand there: in the yard, down the mouth of the driveway, or out on the road. */
  const roam = (x: number, z: number): boolean => {
    if (x > walk.minX && x < walk.maxX && z > walk.minZ && z < walk.maxZ) return true;
    if (!apron || z < walk.maxZ || z > apron.toZ) return false;
    if (Math.abs(x - apron.x) < apron.w / 2) return true;
    const { z: road, halfM, shoulderM } = s.data.street;
    return !!onRoad && z > road - halfM - shoulderM && x > onRoad.minX && x < onRoad.maxX;
  };
  /** As far out as they have to clear for the car (z). */
  const last = Math.max(...rest.map((a) => a.z + a.d / 2), walk.maxZ);
  const { clearM } = s.data.jobs[0];
  const { bladeW } = data.tools.shovels.pusher;
  const rng = new Rng(how.seed ?? 'driver');
  const off = (): number => rng.range(-1, 1) * slopM;
  const boxes = solidBoxes(s.data);
  /** Where a body fits, or a blade (which can go on past where they can stand, out on the road). */
  const free = (x: number, z: number, r: number): boolean =>
    (roam(x, z) || (r < 0.2 && z > walk.maxZ && roam(x, Math.max(walk.maxZ, z - 1.2)))) &&
    shape.outside(x - shape.x, z - shape.z) > (r > 0.2 ? data.car.standoffM : 0) &&
    boxes.every((b) => Math.abs(x - b.x) > b.w / 2 + r || Math.abs(z - b.z) > b.d / 2 + r);
  // The car's way out over the sidewalk only wants doing once the driveway's clear and it's still shut in.
  const shut = (): boolean => job.lines.some((l) => l.shut);
  const wayOut = (x: number, z: number): boolean =>
    rest.some((a) => Math.abs(x - a.x) < a.w / 2 && Math.abs(z - a.z) <= a.d / 2);
  const onIt = (x: number, z: number): boolean =>
    (x > x0 && x < x1 && z > z0 && z < z1) || (shut() && wayOut(x, z));

  // What lies where, looked over again before each go.
  const n = {
    x: Math.round((walk.maxX - walk.minX) / FINE),
    z: Math.round((last + 0.5 - walk.minZ) / FINE),
  };
  /** What's still to go from the driveway, and everything a blade would meet. */
  const deep = new Float32Array(n.x * n.z);
  const all = new Float32Array(n.x * n.z);
  const look = (): void => {
    for (let j = 0; j < n.z; j++)
      for (let i = 0; i < n.x; i++) {
        const x = walk.minX + i * FINE;
        const z = walk.minZ + j * FINE;
        const h = shape.outside(x - shape.x, z - shape.z) > 0 ? snow.heightAt(x, z) : 0;
        all[j * n.x + i] = h;
        deep[j * n.x + i] = onIt(x, z) && h > clearM * 0.8 ? h + 0.01 : 0;
      }
  };
  const lies = (x: number, z: number, what = deep): number => {
    const i = Math.round((x - walk.minX) / FINE);
    const j = Math.round((z - walk.minZ) / FINE);
    return i < 0 || j < 0 || i >= n.x || j >= n.z ? 0 : (what[j * n.x + i] as number);
  };
  /** Snow on one row across a blade (m³ for each metre it goes). */
  const row = (x: number, z: number, yaw: number, w: number, what = deep): number => {
    let sum = 0;
    const c = Math.round(w / 2 / FINE);
    for (let u = -c; u <= c; u++)
      sum += lies(x + Math.cos(yaw) * u * FINE, z + Math.sin(yaw) * u * FINE, what);
    return (sum / (2 * c + 1)) * w;
  };
  const tried = new Map<string, number>();
  const plan = (): Plan | null => {
    look();
    let best: Plan | null = null;
    const offer = (one: Plan): void => {
      one.rate /= 1 + 0.5 * (tried.get(one.key) ?? 0);
      if (one.rate > 0 && (!best || one.rate > best.rate)) best = one;
    };
    const walkS = (x: number, z: number): number => Math.hypot(x - p.x, z - p.z) / 1.9;
    const swap = (tool: string): number => (p.shovel === tool ? 0 : 0.8);
    const { kgPerM3, stickKg } = snow.storm;
    // The last of the way out gets done however little's left, or there's no finishing.
    const bother = shut() ? 0.1 : 1;
    const zEnd = shut() ? last : z1 + 0.6;
    for (const yaw of WAYS) {
      const f = { x: Math.sin(yaw), z: -Math.cos(yaw) };
      for (let x = x0 - 1; x <= x1 + 1; x += 0.25)
        for (let z = z0 - 0.8; z <= zEnd; z += 0.25) {
          const go = { x: x - f.x * 0.95, z: z - f.z * 0.95 };
          if (!free(go.x, go.z, 0.3)) continue;
          const key = `${yaw.toFixed(1)},${(x * 1.5).toFixed(0)},${(z * 1.5).toFixed(0)}`;
          const worth = (at: { x: number; z: number }): number =>
            !onIt(at.x, at.z) ? 0 : at.z < shape.z + shape.halfD ? 1 : 0.35;
          // Some push the whole lot out to the road first, and only then think about where it's lying.
          const outward = how.toRoad && !shut();
          if (how.pusher && onIt(x, z) && (!outward || yaw === Math.PI)) {
            // On till it's off the edge, or out in the open where the next push can get at it, as long as
            // nothing's in the way and it won't get too heavy.
            let [m3, good] = [0, 0];
            const r = { x: Math.cos(yaw) * bladeW * 0.5, z: Math.sin(yaw) * bladeW * 0.5 };
            const open = (at: { x: number; z: number }): boolean =>
              [-1, 0, 1].every((u) => free(at.x + r.x * u, at.z + r.z * u, 0.02));
            for (let i = 0; i < 120; i++) {
              const far = i * FINE;
              const at = { x: x + f.x * far, z: z + f.z * far };
              if (!open(at)) break;
              const here = worth(at);
              // It sheds as it goes, a little off each end: over bare ground, half of it in four metres.
              const shed = (m3 / 5.8) * FINE;
              m3 += row(at.x, at.z, yaw, bladeW, all) * FINE - shed;
              good += (row(at.x, at.z, yaw, bladeW) * FINE - shed) * here;
              if (m3 * kgPerM3 > stickKg * 0.8) break;
              const out = outward ? at.z >= (apron ? CURB : z1) : here === 0;
              if (!out && (outward || i % 5 || i < 5)) continue;
              // There has to be somewhere for it to go.
              if (!open({ x: at.x + f.x * 0.7, z: at.z + f.z * 0.7 })) break;
              const long = far + (out && !outward ? 0.35 : 0);
              const pace = 1.2 - 0.5 * Math.min(1, (m3 * kgPerM3) / stickKg);
              const s = walkS(go.x, go.z) + thinkS + turnS + 0.8 + long / pace + swap('pusher');
              const rate = (good - (out ? 0 : m3 * here)) / s;
              if (rate > 0.0003 * bother)
                offer({ tool: 'pusher', ...go, yaw, long, at: { x, z }, rate, key: `p${key}` });
              if (out) break;
            }
          }
          const most = data.tools.shovels.red.liftM3 * snow.storm.dig.lift;
          // The lawn has to be near enough to throw to.
          const edge = Math.min(go.x - x0, x1 - go.x);
          const before = walkS(go.x, go.z) + thinkS + turnS * 2 + 1.6;
          let [m3, good] = [0, 0];
          for (let i = 1; i <= 40; i++) {
            const far = i * FINE;
            const at = { x: x + f.x * far, z: z + f.z * far };
            if (
              !free(at.x, at.z, 0.1) ||
              !free(go.x + f.x * (far - 0.5), go.z + f.z * (far - 0.5), 0.3)
            )
              break;
            const bite = (what: typeof deep): number =>
              Math.min(0.17, row(at.x, at.z, yaw, 0.42, what) / 0.42) * 0.42 * FINE;
            m3 += bite(all);
            good += bite(deep) * worth(at);
            if (i < 5 || i % 3) continue;
            const s =
              before + far / 0.65 + (edge + 0.8 > tossReach(state, data) ? 3 : 0) + swap('red');
            const rate = (good * Math.min(1, most / m3)) / s;
            if (rate > 0.0001 * bother)
              offer({ tool: 'red', ...go, yaw, long: far, at: { x, z }, rate, key: `r${key}` });
            if (m3 > most) break;
          }
        }
    }
    return best;
  };

  const turnTo = (yaw: number, pitch: number, seconds: number): void => {
    const ticks = Math.max(1, Math.round(seconds * 60));
    const from = { yaw: s.input.yaw, pitch: s.input.pitch };
    const d = Math.atan2(Math.sin(yaw - from.yaw), Math.cos(yaw - from.yaw));
    for (let i = 1; i <= ticks; i++) {
      const t = (i / ticks) ** 2 * (3 - (2 * i) / ticks);
      s.run(1 / 60, { yaw: from.yaw + d * t, pitch: from.pitch + (pitch - from.pitch) * t });
    }
  };
  const lookAt = (x: number, y: number, z: number, seconds: number): void => {
    const flat = Math.hypot(x - p.x, z - p.z);
    turnTo(Math.atan2(x - p.x, p.z - z), Math.atan2(y - p.y - data.player.eyeM, flat), seconds);
  };
  const straight = (x: number, z: number): void => {
    let was = Infinity;
    for (let i = 0; i < 700; i++) {
      const dx = x - p.x;
      const dz = z - p.z;
      const far = Math.hypot(dx, dz);
      if (far < 0.08) break;
      if (i % 60 === 59) {
        if (was - far < 0.05) break;
        was = far;
      }
      const { yaw } = s.input;
      const go = Math.min(1, far * 3);
      s.run(1 / 60, {
        moveX: ((dx * Math.cos(yaw) + dz * Math.sin(yaw)) / far) * go,
        moveZ: ((dx * Math.sin(yaw) - dz * Math.cos(yaw)) / far) * go,
      });
    }
    s.run(1 / 60, { moveX: 0, moveZ: 0 });
  };
  /** There, round the car if it's in the way. */
  const goTo = (x: number, z: number): void => {
    for (let i = 0; i <= 20; i++) {
      const [mx, mz] = [p.x + ((x - p.x) * i) / 20, p.z + ((z - p.z) * i) / 20];
      if (shape.outside(mx - shape.x, mz - shape.z) > 0.3) continue;
      const [w, d] = [shape.halfW + 0.6, shape.halfD + 0.6];
      const corners = [
        [-w, -d],
        [-w, d],
        [w, -d],
        [w, d],
      ].map(([a = 0, b = 0]) => ({ x: shape.x + a, z: shape.z + b }));
      const len = (c: { x: number; z: number }): number =>
        Math.hypot(c.x - p.x, c.z - p.z) + Math.hypot(c.x - x, c.z - z);
      const [c] = corners.sort((a, b) => len(a) - len(b));
      if (c) straight(c.x, c.z);
      break;
    }
    straight(x, z);
  };
  const take = (id: string): void => {
    for (let i = 0; i < 9 && p.shovel !== id; i++) s.tap('tool').run(0.25);
  };

  let [pushes, scoops, stuck, redS] = [0, 0, 0, 0];
  const dig = (yaw: number, x: number, z: number, long = 0.6): void => {
    turnTo(yaw, -0.8, turnS);
    goTo(p.x, p.z);
    s.face(x + Math.sin(yaw) * 0.12 + off(), 0.02, z - Math.cos(yaw) * 0.12 + off());
    s.run(1 / 60, { main: true });
    const from = { ...p };
    const gone = (): number => Math.hypot(p.digAt.x - from.x, p.digAt.z - from.z) - 0.95;
    for (let i = 0; i < 400 && p.act.kind === 'dig' && gone() < long; i++)
      s.run(1 / 60, { moveZ: p.scoop.arm > 0.55 ? 0.8 : 0 });
    s.run(1 / 60, { moveZ: 0 });
    scoops++;
    // Over the nearer side, well out onto the lawn, or down at the street end.
    if (p.load > 0) {
      const west = p.x - x0 < x1 - p.x;
      lookAt(west ? x0 - 2.3 : x1 + 1.7, 0.3, p.z - 0.4 + off() * 4, turnS);
    }
    s.run(1 / 60, { main: false });
    s.run(0.42);
  };
  /** Takes the top off the piles that stuck, till they'll push again. */
  const digDown = (): void => {
    take('red');
    const { list } = state.stuckPiles;
    for (let i = 0; i < 40 && !job.ready; i++) {
      // The nearest one. If it's all but off the edge already, it can stay where it is.
      const middles = [...list.values()].map(({ cells, overM }) => {
        let [m, x, z] = [0, 0, 0];
        for (const k of cells) {
          const h = Math.max(0, (snow.amount[k] as number) - overM);
          m += h;
          x += h * snow.xOf(k % snow.cols);
          z += h * snow.zOf(Math.floor(k / snow.cols));
        }
        // One that shuts the car in has to go, wherever the middle of it is.
        const lid =
          shut() &&
          cells.some((k) => wayOut(snow.xOf(k % snow.cols), snow.zOf(Math.floor(k / snow.cols))));
        return { x: x / m, z: z / m, lid };
      });
      const away = (a: { x: number; z: number }): number => Math.hypot(a.x - p.x, a.z - p.z);
      const [pile] = middles
        .filter((a) => a.lid || onIt(a.x, a.z))
        .sort((a, b) => away(a) - away(b));
      if (!pile) break;
      const { x, z } = pile;
      const far = Math.hypot(x - p.x, z - p.z);
      if (far > 1.25) goTo(x - ((x - p.x) / far) * 1.15, z - ((z - p.z) / far) * 1.15);
      dig(Math.atan2(x - p.x, p.z - z), x, z);
    }
  };

  let before: { key: string; had: number } | null = null;
  // All that's still to go, the car's way out over the sidewalk included, which the share leaves out.
  const toGo = (): number => {
    look();
    return deep.reduce((sum, h) => sum + h, 0);
  };
  const began = toGo();
  while (!job.ready && state.elapsedS < maxS) {
    // If that did next to nothing, not there again in a hurry.
    if (before && before.had - toGo() < began * 0.0008)
      tried.set(before.key, (tried.get(before.key) ?? 0) + 4);
    const one = plan();
    if (!one) break;
    tried.set(one.key, (tried.get(one.key) ?? 0) + 1);
    const from = job.workedS;
    before = { key: one.key, had: toGo() };
    s.run(thinkS);
    take(one.tool);
    turnTo(one.yaw, -0.6, turnS);
    goTo(one.x + off(), one.z + off());
    if (one.tool === 'red') {
      dig(one.yaw, one.at.x, one.at.z, one.long);
      redS += job.workedS - from;
      continue;
    }
    s.run(0.25, { yaw: one.yaw + off() * 0.4, main: true });
    const gone = (): number =>
      (p.digAt.x - one.at.x) * Math.sin(one.yaw) - (p.digAt.z - one.at.z) * Math.cos(one.yaw);
    for (let i = 0; i < 1200 && !p.shove.stuck && !p.shove.refused && gone() < one.long; i++)
      s.run(1 / 60, { moveZ: 1 });
    s.run(0.4, { main: false, moveZ: 0 });
    pushes++;
    if (p.shove.stuck) stuck++;
    if (p.shove.stuck || p.shove.refused) {
      const was = job.workedS;
      digDown();
      redS += job.workedS - was;
    }
  }
  return { seconds: job.workedS, pushes, scoops, stuck, redS };
}
