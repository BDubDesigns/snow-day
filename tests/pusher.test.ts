import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import type { SnowField } from '../src/core/snowField';
import { atHouse } from '../src/core/house';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import type { StormId } from '../src/data';
import { data, game, must, Script } from './play';
import { pushWalk } from './walker';

const pushing = (id: StormId = 'fresh'): Script => {
  const s = new Script();
  restart(s.state, data, 'test', stormOf(data, id));
  return s.tap('tool');
};
const storms: readonly StormId[] = ['fresh', 'powder', 'wet', 'deep'];
/** Where the snow is along the walk, as one number (kg·m): it goes up as snow is pushed on ahead. */
const carried = (f: SnowField): number =>
  f.amount.reduce((sum, h, k) => sum - h * f.zOf(Math.floor(k / f.cols)), 0) *
  f.cell ** 2 *
  f.storm.kgPerM3;
const all = (f: SnowField): number => f.amount.reduce((sum, h) => sum + h, 0);

/** Pushes straight up the walk for a while, from where they start. */
const upTheWalk = (s: Script, seconds: number): Script =>
  s.run(0.4, { yaw: 0, main: true }).run(seconds, { moveZ: 1 });

describe('the wide pusher', () => {
  it('comes along with the red shovel, one press away', () => {
    const s = new Script();
    expect(s.state.player.shovel).toBe('red');
    s.tap('tool');
    expect(s.state.player.shovel).toBe('pusher');
    expect(buttonsFor(s.state, data)).toMatchObject({
      main: { label: 'Push' },
      grab: null,
      tool: { label: 'Blower' },
    });
  });

  it('is no trouble to carry in from the road, over the bank along the curb', () => {
    for (const id of storms) {
      const s = new Script('test', atHouse(game, 'hall'));
      restart(s.state, atHouse(game, 'hall'), 'test', stormOf(game, id));
      s.tap('tool');
      expect(s.state.player.shovel).toBe('pusher');
      Object.assign(s.state.player, { x: -5, z: 12.6 });
      s.run(6, { yaw: 0, moveZ: 1 });
      expect(s.state.player.z, id).toBeLessThan(9.2);
    }
  });

  it('clears a lane as wide as itself, and every bit of the snow is still there', () => {
    const s = pushing();
    const { state } = s;
    const before = all(state.snow);
    const z = state.player.z;
    upTheWalk(s, 3).run(0.6, { main: false, moveZ: 0 });
    expect(state.player.act.kind).toBe('none');
    expect(state.player.load).toBe(0);
    expect(z - state.player.z).toBeGreaterThan(1.5);
    // A boot print squashes snow without taking any away.
    expect(all(state.snow)).toBeCloseTo(before, 1);
    for (const dx of [-0.2, 0, 0.2])
      expect(state.snow.heightAt(state.player.x + dx, z - 1.6)).toBeLessThan(0.02);
    // It's piled up at the end of the lane.
    const { x, z: end } = state.player.digAt;
    expect(state.snow.heightAt(x, end - 0.25)).toBeGreaterThan(0.25);
  });

  it('gets heavier as the pile grows, and bogs down in deep or wet snow', () => {
    const far = (id: StormId): number => {
      const s = pushing(id);
      const z = s.state.player.z;
      upTheWalk(s, 3);
      return z - s.state.player.z;
    };
    const [powder, fresh, deep, wet] = [far('powder'), far('fresh'), far('deep'), far('wet')];
    expect(powder).toBeGreaterThan(fresh);
    expect(fresh).toBeGreaterThan(deep * 1.2);
    expect(fresh).toBeGreaterThan(wet * 1.4);
  });

  it.each(storms)('leaves the pile where it is when they let go and walk on, in %s snow', (id) => {
    for (const run of [false, true]) {
      const s = pushing(id);
      const { snow, player: p } = s.state;
      upTheWalk(s, 2.5).run(0.5, { run });
      const { kg } = p.shove;
      const at = carried(snow);
      s.run(3, { main: false });
      // Its back slope slides a few centimetres, and nothing carries it on.
      expect((carried(snow) - at) / kg).toBeLessThan(0.03);
    }
  });

  it.each([
    [0.3, 0.46],
    [0.6, 0.4],
    [1.5, 0.5],
  ])('pushes nothing on between taps (%f s down, %f s up)', (press, up) => {
    for (const id of storms) {
      const s = pushing(id);
      const { snow, player: p } = s.state;
      s.run(0.4, { yaw: 0, main: true }).run(0, { moveZ: 1, run: true });
      let free = 0;
      for (let t = 0; t < 8; t += press + up) {
        const z = s.run(press, { main: true }).state.player.digAt.z;
        const at = carried(snow);
        s.run(up, { main: false });
        expect(z - p.digAt.z).toBeLessThan(0.001);
        free += carried(snow) - at;
      }
      expect(free).toBeLessThan(6);
    }
  });

  /** One straight push along the lawn: where all the snow it moved has got to, and how packed that is. */
  const pushAlong = (id: StormId, metres: number) => {
    const s = pushing(id);
    const { snow, player: p } = s.state;
    s.put(-9, 6, Math.PI / 2);
    const before = Float32Array.from(snow.amount);
    s.run(0.4, { main: true });
    const { x } = p.digAt;
    for (let i = 0; i < 900 && !p.shove.stuck && p.digAt.x - x < metres; i++)
      s.run(1 / 60, { moveZ: 1 });
    let [front, sides, packed] = [0, 0, 0];
    snow.amount.forEach((h, k) => {
      const more = h - (before[k] as number);
      if (more <= 0) return;
      const at = { x: snow.xOf(k % snow.cols), z: snow.zOf(Math.floor(k / snow.cols)) };
      const { bladeW } = data.tools.shovels.pusher;
      if (at.x < p.digAt.x || Math.abs(at.z - 6) > bladeW / 2) sides += more;
      else {
        front += more;
        packed += more * (snow.pack[k] as number);
      }
    });
    /** How high the snow beside the lane stands over what fell there, on average (m). */
    const fell = pushing(id).state.snow;
    let ridge = 0;
    let n = 0;
    for (let at = x + 0.5; at < p.digAt.x - 0.3; at += 0.05, n++)
      for (const way of [-1, 1]) {
        const up = [0.42, 0.47, 0.52, 0.57, 0.62, 0.67, 0.72].map(
          (d) => snow.heightAt(at, 6 + way * d) - fell.heightAt(at, 6 + way * d),
        );
        ridge += Math.max(...up) / 2;
      }
    return { s, before, front: front / (front + sides), packed: packed / front, ridge: ridge / n };
  };

  it.each(storms)('packs what it pushes, and keeps most of it in front, in %s snow', (id) => {
    const { s, before, front, packed, ridge } = pushAlong(id, 8);
    expect(front).toBeGreaterThan(0.7);
    expect(packed).toBeGreaterThan(0.45);
    // A thin line of it still gets past each end of the blade.
    expect(ridge).toBeGreaterThan(0.015);
    expect(ridge).toBeLessThan(0.12);
    // Packing makes it denser, and never makes or loses any.
    const was = before.reduce((sum, h) => sum + h, 0);
    expect(Math.abs(all(s.state.snow) - was) / was).toBeLessThan(1e-5);
  });

  it.each(storms)('lays no film over the walk ahead of the pile, in %s snow', (id) => {
    for (const yaw of [0, Math.PI / 2, Math.PI]) {
      const s = pushing(id);
      const { snow, player: p } = s.state;
      const way = { x: Math.sin(yaw), z: -Math.cos(yaw) };
      const from = { x: -6.5 - way.x * 2.5, z: 5.5 - way.z * 2.5 };
      s.put(from.x, from.z, yaw);
      // Somebody has been up it already, and left ridges down both sides and a crumb here and there.
      const lane: { k: number; along: number; was: number }[] = [];
      snow.amount.forEach((_, k) => {
        const x = snow.xOf(k % snow.cols) - from.x;
        const z = snow.zOf(Math.floor(k / snow.cols)) - from.z;
        const along = x * way.x + z * way.z;
        const side = Math.abs(x * way.z - z * way.x);
        if (along < 1.6 || along > 8 || side > 0.75) return;
        const lumpy = Math.sin(along * 9) * Math.sin(side * 14 + along * 3);
        const was = 0.05 * Math.max(0, lumpy + (side > 0.3 ? 0.4 : -0.55));
        snow.amount[k] = was;
        snow.churn[k] = 0.8;
        snow.pack[k] = 0;
        if (side < 0.38) lane.push({ k, along, was });
      });
      s.run(0.4, { main: true }).run(0, { moveZ: 1, run: true });
      for (let i = 0; i < 12 && !p.shove.stuck; i++) {
        s.run(1 / 6);
        const blade = (p.digAt.x - from.x) * way.x + (p.digAt.z - from.z) * way.z;
        const seen = lane.filter(({ along }) => along > blade + 1.4 && along < blade + 2.5);
        const covered = seen.filter(
          ({ k, was }) => was < 0.001 && (snow.amount[k] as number) > 0.004,
        );
        // It used to cover well over a third of it.
        if (p.shove.wentM > 0.4) expect(covered.length / seen.length).toBeLessThan(0.15);
      }
      expect(p.shove.wentM).toBeGreaterThan(1.5);
    }
  });

  it('gets heavier and slower the further it goes, in powder too, and never sticks there', () => {
    const at = [1.5, 4, 8].map((m) => {
      const { player: p } = pushAlong('powder', m).s.state;
      expect(p.shove.stuck).toBe(false);
      return { kg: p.shove.kg, mps: p.vx };
    });
    const [near, mid, far] = at as [(typeof at)[0], (typeof at)[0], (typeof at)[0]];
    expect(mid.kg).toBeGreaterThan(near.kg * 1.5);
    expect(far.kg).toBeGreaterThan(mid.kg * 1.4);
    expect(far.mps).toBeLessThan(near.mps * 0.85);
  });

  it('a packed pile is still a scoop at a time with the red shovel, and no fuller a load', () => {
    const { s } = pushAlong('fresh', 8);
    const { player: p } = s.state;
    const scoop = (x: number, z: number): { load: number; seconds: number } => {
      s.put(x, z, Math.PI / 2, -0.75).run(1 / 60, { main: true });
      let seconds = 0;
      for (; p.act.kind === 'dig' && seconds < 3; seconds += 1 / 60) s.run(1 / 60);
      const { load } = p;
      s.run(1, { main: false });
      return { load, seconds };
    };
    const pile = p.digAt.x - 0.9;
    s.run(0.6, { main: false, moveZ: 0 }).give('red');
    const packed = scoop(pile, 6);
    const fell = scoop(-6, 3);
    expect(packed.load).toBeGreaterThan(fell.load * 0.9);
    expect(packed.load).toBeLessThan(fell.load * 1.05);
    // Any pile fills it quicker than snow that fell, but it's still a scoop's worth of work.
    expect(packed.seconds).toBeGreaterThan(0.6);
  });

  it.each(storms)('digging into a packed pile brings its rim down after it, in %s snow', (id) => {
    const { s } = pushAlong(id, 8);
    const { snow, player: p } = s.state;
    const at = { x: p.digAt.x + 0.35, z: p.digAt.z };
    s.run(0.6, { main: false, moveZ: 0 }).give('red');
    // Everything round the edge of where the blade is about to cut.
    const rim: number[] = [];
    for (let k = 0; k < snow.amount.length; k++) {
      const x = snow.xOf(k % snow.cols) - at.x;
      const z = Math.abs(snow.zOf(Math.floor(k / snow.cols)) - at.z);
      if (Math.abs(x) < 0.25 && z > 0.26 && z < 0.36) rim.push(k);
    }
    const heights = (): number[] => rim.map((k) => snow.surface(k));
    const before = heights();
    const all = (): number => snow.amount.reduce((sum, h) => sum + h, 0) * snow.cell ** 2 + p.load;
    const was = all();
    s.put(at.x - 1.15, at.z, Math.PI / 2, -0.75).run(1.2, { main: true, moveZ: 0.5 });
    s.run(1, { moveZ: 0 });
    const fell = heights().map((h, n) => (before[n] as number) - h);
    // Bits of it, and not all of it alike, so it's left ragged.
    expect(s.saw('rim')).toBeGreaterThan(1);
    expect(Math.max(...fell)).toBeGreaterThan(0.025);
    expect(fell.filter((m) => m < 0.02).length).toBeGreaterThan(3);
    expect(all()).toBeCloseTo(was, 2);
  });

  it('snow that fell there is cut clean, and nothing round it comes down', () => {
    const s = pushing('deep')
      .give('red')
      .put(-6, 6, Math.PI / 2, -0.75);
    s.run(1.2, { main: true, moveZ: 0.5 }).run(1, { moveZ: 0 });
    expect(s.state.player.load).toBeGreaterThan(0.01);
    expect(s.saw('rim')).toBe(0);
  });

  /** How far one held push goes before it sticks (m), with a thumb that wavers by `sway` radians. */
  const until = (id: StormId, run: boolean, sway: number): number => {
    const s = pushing(id);
    const { player: p } = s.state;
    // Along the lawn, where there's room for a long one.
    const yaw = Math.PI / 2;
    s.put(-9, 6, yaw).run(0.4, { main: true });
    const { x } = p.digAt;
    for (let t = 0; t < 20 && !p.shove.stuck && p.digAt.x - x < 13; t += 0.05)
      s.run(0.05, { moveZ: 1, run, yaw: yaw + sway * Math.sin(1.7 * t) });
    return p.shove.stuck ? p.digAt.x - x : Infinity;
  };

  // Nobody pushes dead straight on a phone, and zigzagging to shed the pile must not go any further.
  it.each([0, 0.06, 0.12, 0.3, 0.5])(
    'sticks about as soon however much they sway (%f), so the red shovel has work to do',
    (sway) => {
      const metres: readonly [StormId, number, number][] = [
        ['wet', 1.1, 2.4],
        ['deep', 1.6, 3],
        ['fresh', 2.6, 5],
      ];
      for (const [id, least, most] of metres)
        for (const run of [false, true]) {
          const m = until(id, run, sway);
          expect(m).toBeGreaterThan(least);
          expect(m).toBeLessThan(most);
        }
      expect(until('powder', true, sway)).toBe(Infinity);
    },
    20000,
  );

  it('takes a drift for snow that fell, and not for a pile', () => {
    // The wind has laid it deeper along the front of the house.
    const s = pushing('fresh');
    const { player: p } = s.state;
    const { path } = data.yard;
    s.put(path.x - 2.2, path.z - path.d / 2 + 0.5, Math.PI / 2);
    s.run(0.4, { main: true }).run(4, { moveZ: 1 });
    // Deeper snow is heavier, but none of it counts until the blade gets there.
    expect(p.shove.wentM).toBeGreaterThan(1.1);
  });

  const sticky = ['wet', 'deep', 'fresh'] as const;
  /** Pushed along the lawn until it sticks, then let go. */
  const stick = (id: StormId): Script => {
    const s = pushing(id);
    const { player: p } = s.state;
    s.put(-9, 6, Math.PI / 2).run(0.4, { main: true });
    for (let i = 0; i < 900 && !p.shove.stuck; i++) s.run(1 / 60, { moveZ: 1 });
    expect(p.shove.stuck).toBe(true);
    return s.run(0.3, { main: false, moveZ: 0 });
  };
  /** Where the snow sits along the way they were pushing (m, by weight), near the pile. */
  const middle = (f: SnowField, x: number): number => {
    let sum = 0;
    let all = 0;
    for (let at = x - 0.4; at < x + 2.5; at += 0.05)
      for (let z = 5.5; z < 6.5; z += 0.05) {
        const h = Math.max(0, f.heightAt(at, z) - f.heightAt(x + 4, z));
        sum += h * at;
        all += h;
      }
    return sum / all;
  };

  it.each(sticky)('a stuck pile stays stuck however often they push again, in %s snow', (id) => {
    const s = stick(id);
    const { snow, player: p } = s.state;
    const { x } = p.digAt;
    const was = middle(snow, x);
    for (let n = 0; n < 12; n++) {
      s.run(0.5, { main: false, moveZ: n % 2 ? 1 : 0 });
      s.run(1, { main: true, moveZ: 1, run: n % 3 === 0 });
      expect(p.shove.refused).toBe(true);
      expect(buttonsFor(s.state, data).main.label).toBe('Too heavy');
    }
    expect(Math.abs(middle(snow, x) - was)).toBeLessThan(0.06);
    expect(p.digAt.x - x).toBeLessThan(0.4);
    expect(s.saw('refused')).toBe(12);
    // Said once each push, and it's never called stuck all over again.
    expect(s.saw('stuck')).toBe(1);
  });

  it.each(sticky)('stops them where they stand when they press into it again, in %s snow', (id) => {
    const s = stick(id);
    const { player: p, snow } = s.state;
    s.run(0.6, { main: false, moveZ: 0 });
    for (const run of [false, true])
      for (let n = 0; n < 3; n++) {
        const { x } = p;
        const was = Float32Array.from(snow.amount);
        s.run(1.2, { main: true, moveZ: 1, run });
        expect(p.shove.refused).toBe(true);
        expect(p.x - x).toBeLessThan(0.01);
        expect(p.shove.shoved).toEqual({ x: 0, z: 0 });
        expect(
          snow.amount.reduce((most, h, k) => Math.max(most, Math.abs(h - (was[k] as number))), 0),
        ).toBeLessThan(0.001);
        s.run(0.5, { main: false, moveZ: 0 });
      }
  });

  /** A stuck pile with a trench dug right across it, `keep` past where the blade stopped (m). */
  const cutOff = (id: StormId, keep: number): Script => {
    const s = stick(id);
    const { snow, player: p } = s.state;
    for (let k = 0; k < snow.amount.length; k++) {
      const x = snow.xOf(k % snow.cols) - p.digAt.x;
      const z = Math.abs(snow.zOf(Math.floor(k / snow.cols)) - p.digAt.z);
      if (x > keep && x < keep + 0.2 && z < 0.8) snow.amount[k] = 0.02;
    }
    return s.run(0.5);
  };

  it.each(['fresh', 'deep'] as const)(
    'still pushes a small bit that has been cut off from a stuck pile, in %s snow',
    (id) => {
      const s = cutOff(id, 0.2);
      const { player: p, stuckPiles } = s.state;
      s.run(0.3, { main: true, moveZ: 1 }).run(1.2);
      expect(p.shove.shoved.x).toBeGreaterThan(0.15);
      // It goes up against the rest, and that's still too heavy.
      expect(stuckPiles.list.size).toBe(1);
      expect(p.shove.refused).toBe(true);
      s.run(0.5, { main: false, moveZ: 0 }).run(1.2, { main: true, moveZ: 1 });
      expect(p.shove.shoved.x).toBe(0);
    },
  );

  it.each(sticky)('gives nothing for free at the corner of a stuck pile, in %s snow', (id) => {
    for (const [off, turn] of [
      [0.45, 0],
      [-0.35, 0],
      [0, -0.5],
      [0.3, -0.5],
      [-0.3, 0.8],
    ] as const) {
      const s = stick(id);
      const { player: p, snow } = s.state;
      const { x, z } = p.digAt;
      const was = middle(snow, x);
      for (let n = 0; n < 4; n++) {
        s.put(x + 0.1 - 1.25 * Math.cos(turn), z + off - 1.25 * Math.sin(turn), Math.PI / 2 + turn);
        s.run(1.5, { main: true, moveZ: 1, run: n % 2 === 0 });
        expect(p.shove.refused).toBe(true);
        s.run(0.5, { main: false, moveZ: 0 });
      }
      expect(Math.abs(middle(snow, x) - was)).toBeLessThan(0.03);
    }
  });

  it.each(sticky)('never traps them behind a stuck pile, in %s snow', (id) => {
    const away: readonly [number, number][] = [
      [0, -1],
      [1, 0],
      [-1, 0],
    ];
    for (const [moveX, moveZ] of away) {
      const s = stick(id);
      const { player: p } = s.state;
      const from = { x: p.x, z: p.z };
      s.run(4, { moveX, moveZ });
      expect(Math.hypot(p.x - from.x, p.z - from.z)).toBeGreaterThan(1);
    }
    // Even still leaning on it, they can back away or change tools.
    const s = stick(id).run(1, { main: true, moveZ: 1 });
    const { x } = s.state.player;
    s.run(2, { moveZ: -1 });
    expect(x - s.state.player.x).toBeGreaterThan(0.5);
    s.run(0.4, { main: false, moveZ: 0 }).tap('tool');
    expect(s.state.player.shovel).not.toBe('pusher');
  });

  it.each(sticky)(
    'red or steel takes a stuck pile down, then it pushes again, in %s snow',
    (id) => {
      const scoops = (tool: 'red' | 'steel'): number => {
        const s = stick(id);
        const { player: p, stuckPiles } = s.state;
        const pile = { x: p.digAt.x + 0.25, z: p.digAt.z };
        const { made } = stuckPiles;
        expect(stuckPiles.list.size).toBe(1);
        s.give(tool);
        let n = 0;
        while (stuckPiles.list.size && n < 14) {
          // From where they stood, working across it and a little further in each time.
          const over = [0, -0.25, 0.25][n % 3] as number;
          s.put(pile.x - 1.15 + 0.1 * Math.floor(n / 3), pile.z + over, Math.PI / 2, -0.75);
          s.run(1.2, { main: true, moveZ: 0.5 }).run(0.6, { moveZ: 0 });
          s.run(0.1, { yaw: Math.PI, pitch: -0.2 }).run(1.2, { main: false });
          s.run(0.1, { yaw: Math.PI / 2 });
          n++;
        }
        expect(stuckPiles.list.size).toBe(0);
        expect(s.saw('unstuck')).toBe(1);
        expect(stuckPiles.made).toBe(made);
        s.give('pusher').put(pile.x - 1.4, pile.z, Math.PI / 2);
        s.run(0.4, { main: true, moveZ: 0 }).run(1.5, { moveZ: 1 });
        expect(p.shove.refused).toBe(false);
        expect(p.shove.wentM).toBeGreaterThan(0.4);
        return n;
      };
      const red = scoops('red');
      expect(red).toBeGreaterThan(1);
      expect(red).toBeLessThan(14);
      expect(scoops('steel')).toBeLessThanOrEqual(red);
    },
  );

  it.each(storms)('leaves bare ground right behind the blade, pushing hard in %s snow', (id) => {
    const s = pushing(id);
    const { snow, player: p } = s.state;
    upTheWalk(s, 0.8).run(0, { run: true });
    for (let i = 0; i < 40; i++) {
      s.run(1 / 60);
      for (const dx of [-0.2, 0, 0.2])
        for (const back of [0.06, 0.15, 0.25])
          expect(snow.heightAt(p.digAt.x + dx, p.digAt.z + back)).toBeLessThan(0.03);
    }
  });

  it('is a slow, heavy walk from the first step, but only forward and only with the blade down', () => {
    const pace = (main: boolean, moveZ: number, run: boolean): number => {
      const s = pushing('powder').run(0.4, { yaw: 0, main });
      s.run(1, { moveZ, run });
      return Math.abs(s.state.player.vz);
    };
    expect(pace(true, 1, false)).toBeGreaterThan(1.1);
    expect(pace(true, 1, false)).toBeLessThan(1.5);
    expect(pace(true, 1, true)).toBeGreaterThan(1.8);
    expect(pace(true, 1, true)).toBeLessThan(2.4);
    // Backing off with it is no slower than with it up.
    expect(pace(true, -1, false)).toBeGreaterThan(pace(false, -1, false) * 0.95);
  });

  it.each(['wet', 'deep', 'fresh'] as const)(
    'goes in short shoves before it sticks in %s snow, while the body keeps walking smoothly',
    (id) => {
      for (const run of [false, true]) {
        const s = pushing(id);
        s.put(-9, 6);
        s.run(0.4, { yaw: Math.PI / 2, main: true });
        const { player } = s.state;
        let [vx, blade, still, quick, jerk] = [player.vx, player.digAt.x, 0, 0, 0];
        for (let i = 0; i < 700 && !player.shove.stuck; i++) {
          s.run(1 / 60, { moveZ: 1, run });
          const heavy = player.shove.strain > 0.55;
          const mps = (player.digAt.x - blade) * 60;
          if (heavy && mps < player.vx * 0.3) still++;
          if (heavy && mps > player.vx * 1.6) quick++;
          if (i > 30) jerk = Math.max(jerk, Math.abs(player.vx - vx) * 60);
          vx = player.vx;
          blade = player.digAt.x;
        }
        expect(player.shove.stuck).toBe(true);
        expect(s.saw('heft')).toBeGreaterThanOrEqual(2);
        expect(still).toBeGreaterThan(20);
        expect(quick).toBeGreaterThan(15);
        // Nobody's view lurches (m/s²).
        expect(jerk).toBeLessThan(3);
      }
    },
    20000,
  );

  it('never goes in shoves behind light powder', () => {
    const s = upTheWalk(pushing('powder'), 5);
    expect(s.saw('heft')).toBe(0);
  });

  it('gives no free shove to somebody tapping the button at a pile that sticks', () => {
    for (const id of ['wet', 'deep', 'fresh'] as const) {
      const s = pushing(id);
      s.put(-9, 6);
      s.run(0.4, { yaw: Math.PI / 2, main: true });
      const { player } = s.state;
      for (let i = 0; i < 700 && !player.shove.stuck; i++) s.run(1 / 60, { moveZ: 1 });
      const from = player.digAt.x;
      for (let n = 0; n < 12; n++)
        s.run(0.5, { main: false, moveZ: 1 }).run(1, { main: true, moveZ: 1 });
      // A metre of leaning on it at the very most, over 18 seconds.
      expect(player.digAt.x - from).toBeLessThan(1);
    }
  }, 20000);

  it('loses no snow up against the house', () => {
    const s = pushing('wet');
    const { snow } = s.state;
    const before = all(snow);
    s.put(data.yard.path.x, data.yard.path.z - data.yard.path.d / 2 + 2);
    upTheWalk(s, 5);
    expect(all(snow)).toBeCloseTo(before, 1);
  });

  it('never stands snow up like a curtain in a corner', () => {
    const at = atHouse(game, 'steps');
    const s = new Script('corner', at);
    restart(s.state, at, 'corner', stormOf(at, 'deep'));
    const { snow } = s.give('pusher').state;
    const yaw = Math.atan2(-1, 1);
    s.put(-2.1, -5.7, yaw, -0.7);
    let top = 0;
    for (let i = 0; i < 120; i++) {
      s.run(1 / 60, { main: true, moveZ: 1, yaw: yaw + 0.5 * Math.sin(i / 12) });
      for (let k = 0; k < snow.amount.length; k++) top = Math.max(top, snow.depth(k));
    }
    expect(top).toBeLessThan(1.5);
  });

  it('stops against the house, the snowman and the car without going into any of them', () => {
    const s = pushing();
    const snowman = must(data.yard.snowman);
    s.put(snowman.x, snowman.z + 1.9);
    upTheWalk(s, 2);
    const { digAt } = s.state.player;
    expect(s.state.snow.blocked(digAt.x, digAt.z)).toBe(false);
  });

  it('clears the whole walk in fresh snow, with a red shovel for the piles that stick', () => {
    const s = pushing();
    const { seconds, share, scoops } = pushWalk(s, 440, 'red');
    expect(scoops).toBeGreaterThan(5);
    expect(s.sign().state.job.done).toBe(true);
    expect(share).toBeGreaterThan(0.95);
    expect(seconds).toBeGreaterThan(110);
    expect(seconds).toBeLessThan(420);
    expect(s.state.job.liftedM3).toBeGreaterThan(1);
  }, 20000);
});

describe('the wide pusher, turned to one side', () => {
  const { angle } = data.tools.shovels.pusher.push ?? { angle: { deg: 0 } };
  const FULL = (angle.deg * Math.PI) / 180;
  /** What the arrows on a controller do: round to that side, and on to the next tool. Both last about as long as they really do. */
  const arrow = (s: Script, way: 'left' | 'right'): Script => {
    const on = way === 'left' ? 'Left' : 'Right';
    const tool = way === 'left' ? 'toolBack' : 'tool';
    const { tapS, bladeTapS } = data.controls;
    return s
      .run(bladeTapS, { [`chute${on}`]: true, [`blade${on}`]: true, [tool]: true })
      .run(tapS - bladeTapS, { [`chute${on}`]: false, [`blade${on}`]: false })
      .run(0.05, { [tool]: false });
  };
  /** One push along the lawn, looking straight ahead with the stick all the way up. */
  const along = (id: StormId, way: -1 | 0 | 1, metres = 8) => {
    const s = pushing(id);
    const { snow, player: p } = s.state;
    p.shove.way = way;
    s.put(-9, 6, Math.PI / 2);
    const before = Float32Array.from(snow.amount);
    s.run(0.4, { main: true });
    const { x } = p.digAt;
    for (let i = 0; i < 1500 && !p.shove.stuck && p.digAt.x - x < metres; i++)
      s.run(1 / 60, { moveZ: 1 });
    const beside = [0, 0];
    snow.amount.forEach((h, k) => {
      const more = h - (before[k] as number);
      const off = snow.zOf(Math.floor(k / snow.cols)) - 6;
      if (more > 0 && snow.xOf(k % snow.cols) < p.digAt.x - 0.2)
        beside[off > 0 ? 1 : 0] = (beside[off > 0 ? 1 : 0] as number) + more;
    });
    return { s, before, far: p.digAt.x - x, beside: beside as [number, number] };
  };

  it('goes round with the arrows while they push, and those change tools the rest of the time', () => {
    const s = pushing();
    const { player: p } = s.state;
    s.run(0.6, { yaw: 0, main: true, moveZ: 1 });
    arrow(s, 'right').run(0.3);
    expect(p.shove).toMatchObject({ way: 1 });
    expect(p.shove.angle).toBeCloseTo(FULL);
    arrow(s, 'left').run(0.3);
    expect(p.shove.angle).toBeCloseTo(0);
    arrow(s, 'left').run(0.3);
    expect(p.shove.angle).toBeCloseTo(-FULL);
    expect(p.shovel).toBe('pusher');
    // It stays that way for the next push.
    s.run(0.6, { main: false, moveZ: 0 }).run(0.5, { main: true });
    expect(p.shove.way).toBe(-1);
    s.run(0.6, { main: false });
    arrow(s, 'right');
    expect(p.shovel).toBe('blower');
    expect(p.shove.way).toBe(-1);
  });

  it('never changes tools with a press that turned it, however soon they let go', () => {
    const s = pushing();
    s.run(0.6, { yaw: 0, main: true, moveZ: 1 });
    s.run(0.05, { chuteRight: true, bladeRight: true, tool: true });
    s.run(0.4, { main: false }).run(0.05, { chuteRight: false, bladeRight: false, tool: false });
    expect(s.run(0.3).state.player.shovel).toBe('pusher');
    expect(s.state.player.shove.way).toBe(1);
  });

  it('can be turned before a push with keys or on glass, and says which ways are left', () => {
    const s = pushing();
    const press = (on: boolean) => s.run(0.05, { chuteLeft: on, bladeLeft: on });
    expect(buttonsFor(s.state, data).sides).toEqual({ left: true, right: true });
    press(true);
    press(false);
    expect(s.state.player.shove.way).toBe(-1);
    expect(buttonsFor(s.state, data).sides).toEqual({ left: false, right: true });
  });

  it.each(storms)('rolls what it cannot carry off the side they picked, in %s snow', (id) => {
    const straight = along(id, 0);
    for (const way of [-1, 1] as const) {
      const { s, before, beside } = along(id, way);
      const [off, other] = way > 0 ? [beside[1], beside[0]] : beside;
      expect(off).toBeGreaterThan(other * 2);
      expect(off).toBeGreaterThan(way > 0 ? straight.beside[1] : straight.beside[0]);
      const was = before.reduce((sum, h) => sum + h, 0);
      expect(Math.abs(all(s.state.snow) - was) / was).toBeLessThan(1e-5);
    }
  });

  // Brandon, Dec 25: "There's not a reason to use any other shovel right now." So turning it must never be a way round that.
  it.each(['fresh', 'deep', 'wet'] as const)(
    'gets further than straight, and still sticks, in %s snow',
    (id) => {
      const straight = along(id, 0, 12).far;
      for (const way of [-1, 1] as const) {
        const { s, far } = along(id, way, 12);
        expect(s.state.player.shove.stuck).toBe(true);
        expect(far).toBeGreaterThan(straight * 1.1);
        expect(far).toBeLessThan(straight * 2);
      }
    },
  );

  it('swinging it from side to side gets them no further than leaving it alone', () => {
    const s = pushing('fresh');
    const { player: p } = s.state;
    s.put(-9, 6, Math.PI / 2).run(0.4, { main: true });
    const { x } = p.digAt;
    for (let t = 0; t < 30 && !p.shove.stuck; t += 1 / 60) {
      // Two quick taps to one side, and then two back.
      const [n, into] = [Math.floor(t / 0.8), t % 0.8];
      const on = into < 0.1 || (into > 0.2 && into < 0.3);
      s.run(1 / 60, { moveZ: 1, chuteRight: on && n % 2 === 0, chuteLeft: on && n % 2 === 1 });
    }
    expect(p.shove.stuck).toBe(true);
    expect(p.digAt.x - x).toBeLessThan(along('fresh', 0, 12).far);
  });

  it('cannot be turned to get a pile going again once it is stuck', () => {
    for (const way of [-1, 1] as const) {
      const { s } = along('wet', 0);
      const { player: p } = s.state;
      const at = p.digAt.x;
      const on = way < 0 ? 'chuteLeft' : 'chuteRight';
      s.run(0.1, { [on]: true }).run(1.5, { [on]: false });
      expect(p.shove.angle).toBe(0);
      // Nor by letting go and coming down on it turned.
      s.run(0.6, { main: false, moveZ: 0 }).run(3, { main: true, moveZ: 1 });
      expect(p.shove.refused).toBe(true);
      expect(p.digAt.x - at).toBeLessThan(0.15);
    }
  });
});
