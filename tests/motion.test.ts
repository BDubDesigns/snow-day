import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { releasePoint } from '../src/core/aim';
import { Rng } from '../src/core/rng';
import { Held } from '../src/view/held';
import { data, Script } from './play';

const held = (): Held =>
  new Held(data, new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial());

describe('what you see your arms do', () => {
  it('never jumps: every move starts where the last one left off', () => {
    const s = new Script();
    const arms = held();
    const rng = new Rng('arms');
    s.put(1, 4);
    const last = { r: new THREE.Vector3(), l: new THREE.Vector3(), s: new THREE.Vector3() };
    let shovel = '';
    let most = 0;
    let when = '';
    for (let i = 0; i < 2500; i++) {
      const before = s.state.player.act.kind;
      // Long and short presses of everything, in any order, while walking about.
      if (i % 12 === 0) {
        s.input = {
          ...s.input,
          main: rng.next() < 0.6,
          second: rng.next() < 0.25,
          grab: rng.next() < 0.06,
          moveZ: rng.next() < 0.3 ? 1 : 0,
        };
      }
      // The view wanders up and down smoothly, as a hand would move it.
      s.run(data.timing.tickS, { pitch: -0.55 + 0.5 * Math.sin(i / 23) });
      arms.update(s.state, data.timing.tickS, false);
      const { poses } = arms;
      const { player } = s.state;
      if (i > 0 && (player.shovel ?? '') === shovel) {
        for (const k of ['r', 'l', 's'] as const) {
          if (k === 's' && !player.shovel) continue;
          const d = poses[k].p.distanceTo(last[k]);
          if (d > most) {
            most = d;
            when = `${k} ${before} to ${player.act.kind} at ${player.act.s.toFixed(2)}`;
          }
        }
      }
      shovel = player.shovel ?? '';
      for (const k of ['r', 'l', 's'] as const) last[k].copy(poses[k].p);
    }
    // The fastest thing here is the throwing hand, at about 9 m/s. A pop would be far more.
    expect(most, when).toBeLessThan(0.16);
  });

  it.each([false, true])('the ball leaves from the open hand (upright phone: %s)', (upright) => {
    const s = new Script().give(null).put(1.5, 3, 0, -0.05);
    const arms = held();
    s.input.main = true;
    for (let i = 0; i < 200; i++) {
      if (i === 95) s.input.main = false;
      s.run(data.timing.tickS);
      arms.update(s.state, data.timing.tickS, upright);
      if (s.saw('throw') === 0) continue;
      const from = releasePoint(s.state, data);
      expect(arms.palm().distanceTo(new THREE.Vector3(from.x, from.y, from.z))).toBeLessThan(0.1);
      return;
    }
    throw new Error('never threw');
  });
});
