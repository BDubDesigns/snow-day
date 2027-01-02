import { releasePoint } from '../src/core/aim';
import { jobAreas } from '../src/core/job';
import { Rng } from '../src/core/rng';
import { openWay } from '../src/core/world';
import { data, type Script } from './play';

/** How somebody goes about it with nothing but firecrackers. */
export interface Thrower {
  /** How far off each one comes down (m, at the most, either way). */
  slopM: number;
  /** Looking for the next place to put one, after the last has gone off (s). */
  thinkS: number;
}

/** How near they stand to where they want it, and how far off at the most (m). Any nearer and it knocks them about. */
const [NEAR, FAR] = [2.3, 4.2];

/**
 * Clears everything a job measures with firecrackers and nothing else, the way a person would: picks the spot with the
 * most snow still lying round it, a little nearer before a little further, goes and stands a few steps short of it, lobs
 * one there with a short press, and looks for the next while it burns. Returns when every line's checked, or time runs out.
 */
export function blowClear(
  s: Script,
  { slopM, thinkS }: Thrower,
  maxS = 900,
  who = 'thrower',
): { thrown: number; seconds: number } {
  const { state } = s;
  const { job, player: p, snow } = state;
  const rng = new Rng(who);
  const { gravity, liftDeg } = data.throwing;
  const { slowMps, lightS, blast } = data.toys.firecracker;
  // Bits of broken ice show up however thin they lie.
  const clearM = snow.icy ? s.data.ice.clearM : s.data.jobs[0].clearM;
  const areas = jobAreas(state, s.data);
  const lie = (x: number, z: number): number =>
    snow.holds(x, z) && !snow.blocked(x, z) ? snow.depthAt(x, z) : 0;

  /** Every bit of it that isn't clear yet, and how much is on it. */
  const left = (): { x: number; z: number; m: number }[] => {
    const all: { x: number; z: number; m: number }[] = [];
    for (const a of areas)
      for (let x = a.x - a.w / 2 + 0.05; x <= a.x + a.w / 2; x += 0.1)
        for (let z = a.z - a.d / 2 + 0.05; z <= a.z + a.d / 2; z += 0.1) {
          const m = lie(x, z);
          if (m > clearM) all.push({ x, z, m });
        }
    return all;
  };
  const next = (): { x: number; z: number } | null => {
    const all = left();
    let best: { x: number; z: number } | null = null;
    let most = 0;
    for (const at of all) {
      let sum = 0;
      for (const o of all)
        if (Math.hypot(o.x - at.x, o.z - at.z) < blast.r * 0.75) sum += 1 + Math.min(o.m, 0.3) * 4;
      const score = sum / (1 + 0.12 * Math.max(0, Math.hypot(at.x - p.x, at.z - p.z) - FAR));
      if (score > most) [best, most] = [at, score];
    }
    return best;
  };
  const go = (x: number, z: number): void => {
    for (let i = 0; i < 500; i++) {
      const [dx, dz] = [x - p.x, z - p.z];
      const far = Math.hypot(dx, dz);
      if (far < 0.12) break;
      const { yaw } = s.input;
      const push = Math.min(1, far * 3);
      s.run(1 / 60, {
        moveX: ((dx * Math.cos(yaw) + dz * Math.sin(yaw)) / far) * push,
        moveZ: ((dx * Math.sin(yaw) - dz * Math.cos(yaw)) / far) * push,
      });
    }
    s.run(1 / 60, { moveX: 0, moveZ: 0 });
  };
  /** How far up to look for a short press to come down this far off. */
  const pitchFor = (far: number): number => {
    let [best, off] = [0, Infinity];
    const from = releasePoint(state, s.data);
    const ahead = Math.hypot(from.x - p.x, from.z - p.z);
    for (let pitch = -1.2; pitch < 0.6; pitch += 0.01) {
      const up = pitch + (liftDeg * Math.PI) / 180;
      const [vy, vx] = [slowMps * Math.sin(up), slowMps * Math.cos(up)];
      const high = from.y - p.y;
      const t = (vy + Math.sqrt(vy * vy + 2 * gravity * high)) / gravity;
      const miss = Math.abs(ahead + vx * t - far);
      if (miss < off) [best, off] = [pitch, miss];
    }
    return best;
  };
  const seen = (x: number, z: number, at: { x: number; z: number }): boolean =>
    snow.holds(x, z) && !snow.blocked(x, z) && openWay(s.data, { x, z }, at) === 1;

  let thrown = 0;
  /** Where the last one was meant to go. If it's still the worst of it, something's in the way, so they try from another side. */
  let last = { x: Infinity, z: 0 };
  const began = state.elapsedS;
  while (!job.ready && state.elapsedS - began < maxS) {
    const at = next();
    if (!at) {
      // All of it looks clear. The clipboard's a moment behind.
      s.run(0.2);
      break;
    }
    s.run(thinkS);
    const d = Math.hypot(at.x - p.x, at.z - p.z);
    const again = Math.hypot(at.x - last.x, at.z - last.z) < 0.25;
    last = at;
    const from = { x: p.x, z: p.z };
    if (d < NEAR || d > FAR || again || !seen(p.x, p.z, at)) {
      // The nearest spot to where they are that's a few steps off it, with nothing in the way.
      let spot: { x: number; z: number } | null = null;
      let least = Infinity;
      for (let a = 0; a < 24; a++) {
        const way = (a / 24) * Math.PI * 2;
        const to = { x: at.x + Math.cos(way) * 2.8, z: at.z + Math.sin(way) * 2.8 };
        const walk = Math.hypot(to.x - p.x, to.z - p.z);
        if (again && Math.hypot(to.x - from.x, to.z - from.z) < 1.5) continue;
        if (walk < least && seen(to.x, to.z, at)) [spot, least] = [to, walk];
      }
      if (spot) go(spot.x, spot.z);
    }
    const aim = {
      x: at.x + rng.range(-1, 1) * slopM,
      z: at.z + rng.range(-1, 1) * slopM,
    };
    const yaw = Math.atan2(aim.x - p.x, -(aim.z - p.z));
    s.run(0.2, { yaw });
    s.run(0.02, { pitch: pitchFor(Math.hypot(aim.x - p.x, aim.z - p.z)) });
    const bangs = s.saw('bang');
    s.run(lightS + 0.04, { main: true }).run(0.1, { main: false });
    thrown++;
    for (let i = 0; i < 60 * 6 && s.saw('bang') === bangs; i++) s.run(1 / 60);
    // And what it threw up comes down.
    s.run(0.8);
    state.events.length = 0;
  }
  return { thrown, seconds: state.elapsedS - began };
}
