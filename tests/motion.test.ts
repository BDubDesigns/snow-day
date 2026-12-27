import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { releasePoint } from '../src/core/aim';
import { Rng } from '../src/core/rng';
import { fovFor } from '../src/view/gameView';
import { REACH_M } from '../src/view/gear/arm';
import { Held } from '../src/view/held';
import { data, Script } from './play';

const held = (): Held =>
  new Held(data, new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial());

/** A phone held sideways, full screen and then with the browser's bars, and a computer. */
const SCREENS = [
  [800, 360],
  [800, 250],
  [1280, 720],
] as const;

/** Where a point in the player's own space lands on the screen: 0 is the middle, 1 the top edge. */
const upScreen = (v: THREE.Vector3, pitch: number, half: number, { lean }: Held): number => {
  const from = new THREE.Vector3(lean.x, lean.y, lean.z);
  const seen = v
    .clone()
    .sub(from)
    .applyAxisAngle(new THREE.Vector3(1, 0, 0), -pitch);
  return seen.z > -0.05 ? -Infinity : seen.y / -seen.z / Math.tan(half);
};

describe('what you see your arms do', () => {
  const tools = SCREENS.flatMap(([w, h]) => [[w, h, 'shovel'] as const, [w, h, 'pusher'] as const]);
  it.each(tools)(
    'arms keep their length, and never show where they end (%i by %i, %s)',
    { timeout: 20_000 },
    (w, h, tool) => {
      const half = (fovFor(w, h, data) * Math.PI) / 360;
      const s = new Script();
      const arms = held();
      const rng = new Rng('reach');
      s.put(1, 4);
      if (tool === 'pusher') s.tap('tool');
      for (let i = 0; i < 2500; i++) {
        if (i % 14 === 0) {
          s.input = {
            ...s.input,
            main: rng.next() < 0.6,
            second: rng.next() < 0.2,
            // The pusher stays in hand, since it's the one being looked at.
            grab: rng.next() < 0.04 && tool === 'shovel',
          };
        }
        s.run(data.timing.tickS, { pitch: 1.5 * Math.sin(i / 60) });
        arms.update(s.state, data.timing.tickS, false, half);
        const { pitch, act } = s.state.player;
        const at = `${act.kind} at ${act.s.toFixed(2)}, looking ${pitch.toFixed(2)}`;
        for (const { wrist, shoulder } of arms.arms) {
          // Staring down at your boots mid-push is the one place an upper arm may run long.
          const most = pitch > -0.7 ? 1.03 : 2.2;
          expect(wrist.distanceTo(shoulder) / REACH_M, at).toBeLessThan(most);
          expect(upScreen(shoulder, pitch, half, arms), at).toBeLessThan(-0.99);
        }
      }
    },
  );

  it.each(SCREENS)(
    'the shovel and a hand stay in view wherever you look (%i by %i)',
    (w, h) => {
      const half = (fovFor(w, h, data) * Math.PI) / 360;
      for (const full of [false, true]) {
        const s = new Script().put(1, 4, 0, -0.8);
        const arms = held();
        const wait = (n: number): void => {
          for (let i = 0; i < n; i++) {
            s.run(data.timing.tickS);
            arms.update(s.state, data.timing.tickS, false, half);
          }
        };
        s.input.main = full;
        wait(120);
        expect(s.state.player.load > 0).toBe(full);
        for (const look of [-1.5, -0.8, 0, 0.8, 1.5]) {
          s.input.pitch = look;
          wait(40);
          const { pitch } = s.state.player;
          const { poses } = arms;
          const blade = upScreen(poses.s.p, pitch, half, arms);
          expect(blade, `blade, looking ${look}`).toBeGreaterThan(-0.85);
          // Not so high that it's in the way.
          expect(blade, `blade, looking ${look}`).toBeLessThan(-0.15);
          expect(upScreen(poses.l.p, pitch, half, arms), `hand, looking ${look}`).toBeGreaterThan(
            -1.1,
          );
        }
      }
    },
    20000,
  );

  it('a very thin window never sees further round than a full screen phone', () => {
    const across = (w: number, h: number): number =>
      2 * Math.atan(Math.tan((fovFor(w, h, data) * Math.PI) / 360) * (w / h));
    expect(across(800, 200)).toBeCloseTo((data.look.fov.acrossDeg * Math.PI) / 180, 5);
    expect(fovFor(800, 360, data)).toBe(data.look.fov.sidewaysDeg);
    expect(fovFor(1920, 1080, data)).toBe(data.look.fov.wideDeg);
  });

  it('never jumps: every move starts where the last one left off', () => {
    // With putting down on, so the shovel and the bare hands both get a long turn.
    const s = new Script('test', { ...data, tools: { ...data.tools, putsDown: true } });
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
