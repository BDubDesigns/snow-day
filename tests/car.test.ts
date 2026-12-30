import { belt, inHand, nextTool } from '../src/core/belt';
import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { CarSnow } from '../src/core/carSnow';
import { atHouse } from '../src/core/house';
import { Rng } from '../src/core/rng';
import { REACH_M } from '../src/view/gear/arm';
import { Held } from '../src/view/held';
import { newGame } from '../src/core/state';
import { bodySkin, Shell } from '../src/view/car/body';
import { game as data, Script } from './play';
import { brushCar } from './walker';

/** Everything they're holding that would show if it went into the paint. */
const solidParts = (held: Held): THREE.Mesh[] => {
  const out: THREE.Mesh[] = [];
  held.group.traverse((o) => {
    if (o instanceof THREE.Mesh && !(o instanceof THREE.SkinnedMesh) && o.name && o.visible)
      out.push(o as THREE.Mesh);
  });
  return out;
};

describe('what you hold stays out of the car', () => {
  it.each(['shovel', 'brush', 'hands'] as const)(
    'with the %s, from every side of it',
    (tool) => {
      const s = new Script('clip');
      const { shape } = s.state.car;
      if (tool === 'brush') s.tap('toolBack');
      if (tool === 'hands') s.give(null);
      const held = new Held(data, new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial());
      const rng = new Rng(tool);
      const v = new THREE.Vector3();
      let worst = 0;
      let where = '';
      let checked = 0;
      for (let spot = 0; spot < 26; spot++) {
        const a = rng.range(0, Math.PI * 2);
        s.put(shape.x + Math.sin(a) * 1.5, shape.z + Math.cos(a) * 2.8);
        const yaw = Math.atan2(shape.x - s.state.player.x, s.state.player.z - shape.z);
        for (let i = 0; i < 90; i++) {
          if (i % 30 === 0)
            s.input = {
              ...s.input,
              main: rng.next() < 0.6,
              yaw: yaw + rng.range(-1.3, 1.3),
              moveZ: rng.range(-0.3, 1),
              moveX: rng.range(-1, 1),
            };
          s.run(1 / 60, { pitch: -0.5 + 0.7 * Math.sin((i + spot * 90) / 25) });
          held.update(s.state, 1 / 60, false);
          if (i % 3) continue;
          held.group.updateMatrixWorld(true);
          const { r, l } = held.poses;
          if (tool === 'hands')
            for (const hand of [r, l]) {
              for (const along of [0, -0.09]) {
                v.set(0, 0, along)
                  .applyQuaternion(hand.q)
                  .add(hand.p)
                  .applyMatrix4(held.group.matrixWorld);
                const at = [v.x - shape.x, v.y, v.z - shape.z] as const;
                expect(shape.inside(...at, -0.03), `${s.state.player.act.kind} ${at.join()}`).toBe(
                  false,
                );
              }
            }
          for (const m of solidParts(held)) {
            const p = m.geometry.getAttribute('position');
            for (let k = 0; k < p.count; k += 3) {
              v.fromBufferAttribute(p, k).applyMatrix4(m.matrixWorld);
              checked++;
              const x = v.x - shape.x;
              const z = v.z - shape.z;
              if (!shape.inside(x, v.y, z, -0.01)) continue;
              let deep = 0.01;
              while (shape.inside(x, v.y, z, -deep) && deep < 0.3) deep += 0.005;
              if (deep > worst) {
                worst = deep;
                where = `${m.name} ${s.state.player.act.kind} at ${x.toFixed(2)}, ${v.y.toFixed(2)}, ${z.toFixed(2)}`;
              }
            }
          }
        }
      }
      expect(checked).toBeGreaterThan(5000);
      expect(worst, where).toBeLessThan(0.03);
    },
    20000,
  );
});

/** All the snow there is: on the ground, on the car, and in the air between them. */
const allSnow = (s: Script): number => {
  const { snow, car, bodies } = s.state;
  let sum = 0;
  for (const h of snow.amount) sum += h;
  const falling = bodies.reduce((v, b) => v + (b.kind === 'clump' ? b.volume : 0), 0);
  return sum * snow.cell * snow.cell + car.total() + falling;
};

/** Beside the driver's side of the car with the brush out, `z` along it from the middle. */
const brushOut = (z = 0): Script => {
  const s = new Script();
  const { shape } = s.state.car;
  s.tap('toolBack').put(
    shape.x - shape.halfW - data.car.standoffM - 0.03,
    shape.z + z,
    Math.PI / 2,
  );
  return s;
};

describe('what you see while brushing', () => {
  it('the brush never jumps, and the arms on it keep their length', () => {
    const s = brushOut();
    const held = new Held(data, new THREE.MeshBasicMaterial(), new THREE.MeshBasicMaterial());
    const last = held.brush.p.clone();
    const play = s.run.bind(s);
    let frames = 0;
    s.run = (seconds, change) => {
      play(seconds, change);
      held.update(s.state, seconds, false);
      const at = `${s.state.player.act.kind} on the ${s.state.player.sweep.face}`;
      if (frames++ > 30) expect(held.brush.p.distanceTo(last), at).toBeLessThan(0.36);
      last.copy(held.brush.p);
      for (const { wrist, shoulder } of held.arms)
        expect(wrist.distanceTo(shoulder) / REACH_M, at).toBeLessThan(1.15);
      return s;
    };
    brushCar(s, 25);
    expect(frames).toBeGreaterThan(1000);
  }, 20000);
});

describe('changing tools', () => {
  it('swaps the shovel for the brush and back, with any of the buttons, and the shovel is never lost', () => {
    const s = new Script();
    const mine = s.state.player.shovel;
    s.tap('swap').tap('grab').tap('tool');
    expect(inHand(s.state)).toBe('hands');
    s.tap('tool');
    expect(s.state.player).toMatchObject({ brush: true, shovel: null });
    expect(buttonsFor(s.state, data)).toMatchObject({
      main: { label: 'Brush' },
      tool: { label: 'Shovel' },
    });
    s.tap('tool');
    expect(s.state.player).toMatchObject({ brush: false, shovel: mine });
    expect(buttonsFor(s.state, data).tool?.label).toBe('Pusher');
    s.tap('toolBack');
    expect(s.state.player.brush).toBe(true);
  });

  it('holding the button down changes once, and a load goes back on the snow first', () => {
    const s = new Script();
    s.run(0.6, { main: true }).run(0.5, { tool: true });
    expect(s.state.player.act.kind).not.toBe('sweep');
    s.run(1, { main: false }).run(1, { tool: false });
    const next = nextTool(s.state);
    s.run(1, { tool: true });
    expect(inHand(s.state)).toBe(next);
    expect(s.state.player.load).toBe(0);
  });

  it('never puts a tool down, whatever they press', () => {
    const s = new Script();
    const { x, z } = s.state.player;
    const seen = new Set<string>();
    for (let i = 0; i < 12; i++) {
      s.tap(i % 3 ? 'grab' : 'swap');
      seen.add(inHand(s.state));
    }
    expect([...seen].sort()).toEqual(['blower', 'brush', 'hands', 'pusher', 'red']);
    expect(s.state.shovels.every((v) => v.held)).toBe(true);
    expect([s.saw('putDown'), s.saw('grab')]).toEqual([0, 0]);
    // Even beside one that's lying there.
    s.state.shovels.push({ id: 'steel', x, z: z - 0.6, y: 0, yaw: 0, held: false });
    expect(buttonsFor(s.state, data).grab).toBeNull();
    s.tap('grab');
    expect(s.saw('grab')).toBe(0);
  });

  // For when there's a truck to load: the one switch in the data that brings it back.
  const loading = { ...data, tools: { ...data.tools, putsDown: true } };

  it('with putting down switched back on, picking up another shovel adds it to what they carry', () => {
    const s = new Script('test', loading);
    const p = s.state.player;
    const first = p.shovel;
    s.state.shovels.push({ id: 'steel', x: p.x, z: p.z - 0.6, y: 0, yaw: 0, held: false });
    s.tap('toolBack').tap('grab');
    expect(p).toMatchObject({ brush: false, shovel: 'steel' });
    expect(s.state.shovels.find((x) => x.id === first)?.held).toBe(true);
    expect(belt(s.state)).toEqual(['red', 'pusher', 'blower', 'steel', 'hands', 'brush']);
    // Putting one down leaves their hands empty, and it's not in the round any more.
    expect(buttonsFor(s.state, loading).grab).toBe('Put shovel down');
    s.tap('grab');
    expect(inHand(s.state)).toBe('hands');
    expect(belt(s.state)).toEqual(['red', 'pusher', 'blower', 'hands', 'brush']);
  });

  it('with bare hands, its own button picks where snow comes from, and only then', () => {
    const s = new Script();
    s.tap('source');
    expect(s.state.player.source).toBe('near');
    s.give(null).tap('source');
    expect(s.state.player).toMatchObject({ brush: false, source: 'carried' });
    s.tap('toolBack');
    expect(s.state.player.brush).toBe(true);
  });
});

describe('brushing the car off', () => {
  it('clears the glass where they look, and nowhere else', () => {
    const s = brushOut(-0.4);
    const { car } = s.state;
    const near = (z: number): number => car.clingAt('right', z, 1.08);
    const [here, far] = [near(-0.5), near(0.4)];
    for (let i = 0; i < 72; i++) {
      const z = car.shape.z - 0.5 + 0.08 * Math.sin(i / 6);
      s.face(car.shape.x - 0.7, 1.08, z).run(1 / 60, { main: true });
    }
    expect(here).toBeGreaterThan(0.4);
    expect(near(-0.5)).toBeLessThan(0.08);
    expect(near(0.4)).toBeCloseTo(far, 1);
    expect(s.saw('sweep')).toBeGreaterThan(10);
  });

  it('snow off the roof lands beside the car, to be shoveled, and none of it vanishes', () => {
    const s = brushOut(-0.4);
    const { car, snow } = s.state;
    const beside = (): number =>
      snow.heightAt(car.shape.x - car.shape.halfW - 0.2, car.shape.z - 0.4);
    const [all, was] = [allSnow(s), beside()];
    for (let i = 0; i < 4; i++) {
      s.run(0.05, { main: false });
      for (let t = 0; t < 80; t++) s.run(1 / 60, { pitch: 0.2 - t * 0.012, main: true });
    }
    s.run(3, { main: false });
    expect(s.saw('shed')).toBeGreaterThan(5);
    expect(beside()).toBeGreaterThan(was + 0.03);
    expect(Math.abs(allSnow(s) - all)).toBeLessThan(0.004);
  });

  it("turns the head at a wrist's pace, however they swing it", () => {
    const s = brushOut(1.45);
    const { sweep } = s.state.player;
    const { yaw } = s.input;
    let was = { ...sweep.head };
    let turned = 0;
    for (let i = 0; i < 240; i++) {
      const t = i / 60;
      s.run(1 / 60, {
        main: true,
        yaw: yaw + 0.3 * Math.sin(t * 7),
        pitch: -0.7 + 0.2 * Math.cos(t * 7),
      });
      const now = { ...sweep.head };
      const angle = Math.acos(Math.min(1, now.x * was.x + now.y * was.y + now.z * was.z));
      // The hood's own curve tips it a little on top of the turn.
      if (i > 0) expect(angle).toBeLessThan((data.tools.brush.turnPerS / 60) * 1.5);
      turned += angle;
      was = now;
    }
    expect(turned).toBeGreaterThan(1);
  });

  it('snow gives before it slides: nothing on it changes all at once, and the far side waits', () => {
    const s = brushOut(1.45);
    const { car } = s.state;
    const { shape } = car;
    const deep = Math.max(...car.amount);
    let was = car.amount.slice();
    let most = 0;
    let first = 0;
    for (let i = 1; i <= 90; i++) {
      s.run(1 / 60, { main: true, yaw: s.input.yaw + 0.008, pitch: -0.62 });
      car.amount.forEach((a, k) => (most = Math.max(most, (was[k] as number) - a)));
      was = car.amount.slice();
      if (!first && s.state.bodies.some((b) => b.kind === 'clump' && b.x > shape.x)) first = i;
    }
    expect(most).toBeGreaterThan(0.01);
    expect(most).toBeLessThan(deep * 0.75);
    expect(first === 0 || first > 20, `far side fell after ${first} ticks`).toBe(true);
  });

  it('rests where it is while they hold it still', () => {
    const s = brushOut(1.5);
    const { car, events, player } = s.state;
    s.face(car.shape.x - 0.4, car.shape.top(-0.4, 1.5), car.shape.z + 1.5).run(1, { main: true });
    const { x, y, z } = player.sweep;
    const [snow, before] = [car.total(), events.length];
    s.run(2);
    expect(player.sweep).toMatchObject({ on: true, x, y, z });
    expect(player.sweep.speed).toBeLessThan(0.001);
    expect(car.total()).toBe(snow);
    expect(events.slice(before).filter((e) => e.type === 'sweep')).toEqual([]);
  });

  it.each(data.storms.map((storm) => storm.id))(
    'strokes that turn round on the hood leave no streaks behind (%s)',
    (id) => {
      const { state } = new Script();
      const { car } = state;
      car.fall(data.storms.find((storm) => storm.id === id));
      const all = car.total();
      let shed = 0;
      let last = { x: -0.8, z: 1.3 };
      const go = (x: number, z: number): void => {
        car.sweep(last, { x, z }, data.tools.brush.headW, data.tools.brush.headM, () =>
          state.rng.range(-1, 1),
        );
        last = { x, z };
        car.settle();
        for (const lump of car.takeShed()) shed += lump.volume;
      };
      // Back and forth from the near edge, turning short of the far one, and drifting along the car.
      const turns = 14;
      for (let i = 0; i <= turns * 32; i++) {
        const out = 0.5 - 0.5 * Math.cos((i / 32) * Math.PI);
        const wobble = 0.03 * Math.sin(i / 9);
        go(
          -0.84 + out * (0.95 + wobble),
          1.55 - 0.3 * Math.cos((i / 32 / 7) * Math.PI * 2) + wobble,
        );
      }
      let dirty = 0;
      let squares = 0;
      for (let z = 1.3; z <= 1.8; z += car.cell)
        for (let x = -0.76; x <= 0; x += car.cell) {
          squares++;
          if (car.depthAt(x, z) >= data.car.snow.clearM) dirty++;
        }
      expect(dirty / squares).toBeLessThan(0.02);
      expect(Math.abs(car.total() + shed - all)).toBeLessThan(1e-3);
    },
  );

  /** A cup or two of snow on a bare hood, and a brush to push it across with. */
  const scraps = (storm?: string) => {
    const { car } = new Script().state;
    car.fall(data.storms.find(({ id }) => id === storm));
    car.amount.fill(0);
    car.add(0, 1.5, 0.06, 0.0012);
    const push = (from: number, to: number): void => {
      const n = Math.ceil(Math.abs(to - from) / 0.02);
      const x = (i: number): number => from + ((to - from) * i) / n;
      for (let i = 0; i < n; i++) {
        car.sweep({ x: x(i), z: 1.5 }, { x: x(i + 1), z: 1.5 }, 0.36, 0.075, () => 0);
        car.settle();
        car.takeShed();
      }
    };
    return { car, push };
  };

  it.each(data.storms.map(({ id }) => id))(
    'the last of it comes along when the brush turns round, and goes off the edge (%s)',
    (storm) => {
      const { car, push } = scraps(storm);
      push(-0.3, 0.2);
      expect(car.total()).toBeCloseTo(0.0012, 5);
      push(0.2, -0.95);
      for (let i = 0; i < 60; i++) car.takeShed();
      expect(car.total()).toBeLessThan(0.00005);
    },
  );

  it('sets down what it was pushing when they let go, and picks it up again', () => {
    const { car, push } = scraps();
    push(-0.3, 0.2);
    car.letGo();
    for (let i = 0; i < 60; i++) car.settle();
    expect(car.total()).toBeCloseTo(0.0012, 5);
    push(0.45, -0.95);
    for (let i = 0; i < 60; i++) car.takeShed();
    expect(car.total()).toBeLessThan(0.00005);
  });

  /** Pushes the brush straight across, and says how far along the first snow went over the far edge. */
  const stroke = (from: [number, number], to: [number, number]) => {
    const { state } = new Script();
    const { car } = state;
    const long = Math.hypot(to[0] - from[0], to[1] - from[1]);
    const n = Math.round(long * 60);
    let last = { x: from[0], z: from[1] };
    let first = Infinity;
    let over = 0;
    let heap = 0;
    const all = car.total();
    for (let i = 1; i <= n; i++) {
      const t = i / n;
      const at = { x: from[0] + (to[0] - from[0]) * t, z: from[1] + (to[1] - from[1]) * t };
      car.sweep(last, at, data.tools.brush.headW, data.tools.brush.headM, () =>
        state.rng.range(-1, 1),
      );
      last = at;
      car.settle();
      for (const s of car.takeShed()) {
        over += s.volume;
        const ahead = ((s.x - at.x) * (to[0] - from[0]) + (s.z - at.z) * (to[1] - from[1])) / long;
        if (ahead > 0.2) first = Math.min(first, t);
      }
      heap = Math.max(heap, ...car.amount);
    }
    return { first, over, heap, kept: car.total() + over - all, share: car.share() };
  };

  it.each([
    ['across the roof', [-0.56, -0.3], [0.56, -0.3]],
    ['back across the roof', [0.56, -0.3], [-0.56, -0.3]],
    ['across the hood', [-0.8, 1.5], [0.8, 1.5]],
    ['down the hood', [0.3, 0.95], [0.3, 2.1]],
    ['across the trunk', [-0.8, -1.8], [0.8, -1.8]],
    ['across the windshield', [-0.6, 0.6], [0.6, 0.6]],
  ] as [string, [number, number], [number, number]][])(
    'pushed %s, snow falls off the far side long before the brush gets there',
    (_, from, to) => {
      const { first, over, heap, kept, share } = stroke(from, to);
      expect(first).toBeGreaterThan(0.1);
      expect(first).toBeLessThan(0.5);
      expect(over).toBeGreaterThan(0.02);
      // It slides rather than stacking up, and one stroke clears one lane.
      expect(heap).toBeLessThan(data.car.snow.depthM * 1.8);
      expect(share).toBeLessThan(0.3);
      expect(Math.abs(kept)).toBeLessThan(1e-3);
    },
  );

  it('a short dab only packs what is ahead of it', () => {
    const { first, over } = stroke([-0.4, -0.3], [-0.28, -0.3]);
    expect(first).toBe(Infinity);
    expect(over).toBeLessThan(0.002);
  });

  it('does nothing away from the car but say so, once a press', () => {
    const s = new Script();
    s.tap('toolBack').run(1, { main: true });
    expect(s.saw('noCar')).toBe(1);
    expect(s.saw('sweep')).toBe(0);
  });

  it('a person can clear the lot, and then the last scraps slide off', () => {
    const s = brushOut();
    const { seconds, share } = brushCar(s);
    expect(share, `after ${Math.round(seconds)} s`).toBeGreaterThanOrEqual(data.car.snow.doneShare);
    s.run(4, { main: false });
    expect(s.saw('carClear')).toBe(1);
    expect(s.state.carShare).toBeGreaterThan(0.995);
    expect(s.state.car.total()).toBeLessThan(0.001);
    expect(s.state.job.share).toBe(0);
  }, 30000);
});

describe('the ground under the car', () => {
  const underneath = (s: Script, inM: number): number[] => {
    const { snow, car } = s.state;
    const out: number[] = [];
    for (let k = 0; k < snow.amount.length; k++) {
      const x = snow.xOf(k % snow.cols) - car.shape.x;
      const z = snow.zOf(Math.floor(k / snow.cols)) - car.shape.z;
      if (car.shape.outside(x, z) < -inM) out.push(snow.amount[k] as number);
    }
    return out;
  };

  it('is bare, since it was parked there while it snowed, with snow lying up to its edges', () => {
    const s = new Script();
    const { snow, car } = s.state;
    const inside = underneath(s, 0.27);
    expect(inside.length).toBeGreaterThan(1000);
    expect(Math.max(...inside)).toBe(0);
    const beside = snow.heightAt(car.shape.x - car.shape.halfW - 0.05, car.shape.z);
    expect(beside).toBeGreaterThan(0.1);
    // Low enough to see in under the sills.
    expect(beside).toBeLessThan(car.shape.data.clearM);
  });

  it('lets a pile beside it slump in a little way, and none of it vanishes', () => {
    const s = new Script();
    const { snow, car } = s.state;
    const sum = (): number => underneath(s, 0.02).reduce((a, b) => a + b, 0);
    const [was, all] = [sum(), snow.total()];
    snow.add(car.shape.x - car.shape.halfW - 0.1, car.shape.z, 0.12, 0.03);
    s.run(3);
    expect(sum()).toBeGreaterThan(was);
    expect(snow.total()).toBeCloseTo(all + 0.03, 3);
  });
});

describe('shoveling by the car', () => {
  it('the blade stops against the tire, once with a knock, and never goes into the car', () => {
    const s = new Script();
    const { shape } = s.state.car;
    const { bladeW } = data.tools.shovels.red;
    let bumps = 0;
    for (const z of [1.3, 0.2, -1.24, -1.9]) {
      s.put(shape.x - shape.halfW - 1.1, shape.z + z, Math.PI / 2, -0.7);
      const before = s.saw('bump');
      for (let t = 0; t < 70; t++) {
        s.run(1 / 60, { main: true, moveZ: 0.6 });
        if (s.state.player.act.kind !== 'dig') continue;
        const { x, z: at } = s.state.player.digAt;
        for (const side of [-0.5, 0, 0.5])
          expect(shape.outsideLow(x - shape.x, at + side * bladeW - shape.z)).toBeGreaterThan(
            -0.01,
          );
      }
      s.run(0.6, { main: false, moveZ: 0 });
      const knocks = s.saw('bump') - before;
      expect(knocks).toBeLessThanOrEqual(2);
      bumps += knocks;
    }
    expect(bumps).toBeGreaterThan(1);
  });
});

describe('one car goes from yard to yard', () => {
  const empty = data.houses.filter(({ id }) => atHouse(data, id).yard.noCar);

  it('is whole when they get to it, though the first yard they opened had none', () => {
    expect(empty.length).toBeGreaterThan(0);
    for (const { id } of empty) {
      const first = newGame(atHouse(data, id), 'test');
      expect(first.car.shape.gone).toBe(true);
      const here = atHouse(data);
      const there = newGame(here, 'test', undefined, first.car).car;
      const fresh = new CarSnow(here);
      expect(there.shape).toEqual(fresh.shape);
      expect(there.base).toEqual(fresh.base);
      expect(there.holds).toEqual(fresh.holds);
      // Snow on the bonnet, the roof and the boot.
      for (const z of [1.5, 0, -1.8]) expect(there.depthAt(0, z)).toBeGreaterThan(0.03);
      expect(there.shape.top(0, 0)).toBeGreaterThan(1.2);
    }
  });

  it('is built the same where it is parked and where it is not', () => {
    const skin = (id?: string): number[] => {
      const { shape } = new CarSnow(atHouse(data, id));
      const shell = new Shell();
      shape.parked(() => {
        bodySkin(shape, shell);
      });
      return shell.pos;
    };
    for (const { id } of empty) expect(skin(id)).toEqual(skin());
  });

  it('comes clear with the brush after that, too', () => {
    const { car } = newGame(atHouse(data, empty[0]?.id), 'test');
    const s = new Script();
    Object.assign(s.state, newGame(data, 'test', s.state.snow, car));
    s.tap('toolBack');
    expect(brushCar(s).share).toBeGreaterThan(0.95);
  });
});
