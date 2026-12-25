import { Rng } from '../src/core/rng';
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
}

/**
 * Clears the front walk the way a person would: works up it in strips, throws each load onto the
 * nearer lawn, then goes back for whatever's left. Returns when the job's done or time runs out.
 */
export function clearWalk(s: Script, pace: Pace, maxS = 900): { scoops: number; seconds: number } {
  const { path } = data.yard;
  const { state } = s;
  const { job, player: p } = state;
  const under = data.jobs[0].clearM;
  let scoops = 0;
  const rng = new Rng('walker');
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
            const h = state.snow.heightAt(x + (u / 5) * blade.bladeW, z - v * 0.12);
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
  while (!job.done && state.elapsedS < maxS) {
    const at = next();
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
      const side = p.x < path.x ? -1 : 1;
      turnTo(side * 1.25, -0.36, pace.turnS);
    }
    s.run(1 / 60, { main: false });
    s.run(0.42);
  }
  return { scoops, seconds: job.workedS };
}
