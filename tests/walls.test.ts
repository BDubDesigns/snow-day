import { describe, expect, it } from 'vitest';
import { bladeOf } from '../src/core/aim';
import { atHouse } from '../src/core/house';
import { facing } from '../src/core/pusher';
import { Rng } from '../src/core/rng';
import { SnowField } from '../src/core/snowField';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { between, grazes } from '../src/core/walls';
import { solidBoxes } from '../src/core/world';
import { game, Script } from './play';

const at = atHouse(game, 'short');
const { house, fenceWest } = at.yard.boxes;
const hedge = at.yard.blocks.find((b) => b.is === 'hedge');
if (!hedge || !fenceWest) throw new Error('This yard has a hedge down the walk, and a fence');
const hedgeX = hedge.x + hedge.w / 2;
const houseZ = house.z + house.d / 2;
/** Just room enough to stand beside a wall (m). */
const BESIDE = 0.29;
const TOOLS = ['red', 'steel', 'pusher', 'blower'] as const;
/** The same, and the pusher turned to each side as well. */
const HELD = [...TOOLS.map((t) => [t, 0] as const), ['pusher', -1], ['pusher', 1]] as const;

const began = (tool: (typeof TOOLS)[number], way: -1 | 0 | 1 = 0): Script => {
  const s = new Script('walls', at);
  restart(s.state, at, 'walls', stormOf(at, 'powder'));
  s.state.player.shove.way = way;
  return s.give(tool);
};

/** How far a blade is into anything that stands in the yard (m). */
function deepIn(s: Script): number {
  const { player: p } = s.state;
  const { bladeW, bladeL } = bladeOf(s.state, at);
  const yaw = p.shovel === 'blower' ? p.blow.yaw : facing(p);
  const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
  let deep = 0;
  for (let u = -1; u <= 1; u += 0.125)
    for (const back of [0, bladeL]) {
      const x = p.digAt.x + (cos * u * bladeW) / 2 - sin * back;
      const z = p.digAt.z + (sin * u * bladeW) / 2 + cos * back;
      for (const b of solidBoxes(at)) {
        // Along a fence it goes as far as the middle of the boards.
        const [w, d] = [b.w, b.d].map((v) => (v < 0.2 ? 0.02 : v)) as [number, number];
        deep = Math.max(deep, Math.min(w / 2 - Math.abs(x - b.x), d / 2 - Math.abs(z - b.z)));
      }
    }
  return deep;
}

describe('a wall', () => {
  // Brandon, Dec 31: half the pusher went into the hedge, and came out with snow from in there.
  it.each(HELD)('has no blade in it, however they lean on it with the %s (%i)', (tool, way) => {
    const spots = [
      { x: hedgeX + BESIDE, z: 4, yaw: 0, to: -1 },
      { x: -9, z: houseZ + BESIDE, yaw: Math.PI / 2, to: -1 },
      { x: fenceWest.x + 0.55, z: 2, yaw: 0, to: -1 },
      // Round the end of the hedge.
      { x: hedge.x + 0.5, z: hedge.z + hedge.d / 2 + 0.5, yaw: 0, to: -1 },
    ];
    for (const { x, z, yaw, to } of spots)
      for (const turn of [0.25, 0.8, 1.4]) {
        const s = began(tool, way);
        s.put(x, z, yaw + to * turn, -0.8).run(1);
        for (let i = 0; i < 70; i++) {
          s.run(1 / 60, { main: true, moveZ: i > 20 ? 1 : 0 });
          const { kind } = s.state.player.act;
          if (kind === 'dig' || kind === 'shove' || kind === 'blow')
            expect(deepIn(s), `${x}, ${z} turned ${turn}`).toBeLessThan(0.045);
        }
      }
  });

  it.each(HELD)('keeps the snow on the far side of a fence from the %s (%i)', (tool, way) => {
    for (const turn of [0.3, 1, Math.PI / 2]) {
      const s = began(tool, way);
      const { snow } = s.state;
      const was = Float32Array.from(snow.amount);
      s.put(fenceWest.x + 0.45, 3, -turn, -0.8).run(1);
      s.run(2, { main: true, moveZ: 1 });
      let gone = 0;
      for (let k = 0; k < was.length; k++)
        if (snow.xOf(k % snow.cols) < fenceWest.x - 0.05)
          gone = Math.max(gone, Math.abs((snow.amount[k] as number) - (was[k] as number)));
      expect(gone).toBeLessThan(0.002);
    }
  });

  it.each([0, -1, 1] as const)(
    'can be slid along at a slant, where the pile used to jam at once (%i)',
    (way) => {
      for (const [x, z, yaw] of [
        [hedgeX + BESIDE, 7, -0.3],
        [-10.9, houseZ + BESIDE, Math.PI / 2 - 0.3],
      ] as const) {
        const s = began('pusher', way);
        const p = s.put(x, z, yaw, -0.8).run(0.4, { main: true }).state.player;
        s.run(2, { moveZ: 1 });
        expect(p.shove.stuck).toBe(false);
        expect(Math.hypot(p.x - x, p.z - z)).toBeGreaterThan(1.5);
      }
    },
  );

  it.each([0, -1, 1] as const)(
    'holds them off too, with the pusher (%i) up against it, so they can see what it did',
    (way) => {
      const s = began('pusher', way);
      const p = s.put(hedgeX + 1.8, 4, -Math.PI / 2, -0.8).run(0.4, { main: true }).state.player;
      s.run(5, { moveZ: 1 });
      // The pile's in between.
      expect(p.digAt.x - hedgeX).toBeLessThan(0.4);
      expect(p.x - hedgeX).toBeGreaterThan(0.5);
      // And lets them straight back out.
      s.run(0.5, { moveZ: -1 });
      expect(p.x - hedgeX).toBeGreaterThan(0.9);
    },
  );

  it.each([0, 1] as const)('can have the snow cleared from right up against it (%i)', (way) => {
    for (const [x, z, yaw] of [
      [hedgeX, 7, 0],
      [-10.9, houseZ, Math.PI / 2],
    ] as const) {
      const s = began('pusher', way);
      const { snow } = s.state;
      const [out, on] = [
        yaw ? { x: 0, z: 1 } : { x: 1, z: 0 },
        yaw ? { x: 1, z: 0 } : { x: 0, z: -1 },
      ];
      // Turned away from it, what rolls off goes the way they're working.
      for (const off of way ? [BESIDE, 0.6, 0.95] : [0.9, 0.5, BESIDE])
        s.run(0.7, { main: false, moveZ: 0 })
          .put(x + out.x * off, z + out.z * off, yaw, -0.8)
          .run(4, { main: true, moveZ: 1 });
      for (let far = 1.5; far < 2.8; far += 0.1)
        for (let off = 0.03; off < 0.5; off += 0.05)
          expect(
            snow.depthAt(x + out.x * off + on.x * far, z + out.z * off + on.z * far),
          ).toBeLessThan(0.02);
    }
  });

  it('has no snow stored under it, in any yard, from one morning to the next', () => {
    for (const { id } of game.houses) {
      const snow = new SnowField(atHouse(game, id));
      const under = (): number =>
        snow.amount.reduce((sum, h, k) => sum + (snow.solid[k] ? h : 0), 0);
      expect(under(), id).toBe(0);
      for (let x = -10; x < 11; x += 1.5) snow.add(x, snow.zOf(40), 0.5, 0.2);
      for (let i = 0; i < 20; i++) snow.settle();
      snow.fall();
      expect(under(), id).toBe(0);
    }
  });

  it('is between the snow either side of it, and not along it', () => {
    const { snow } = began('red').state;
    expect(snow.sees(hedge.x - 0.6, 3, hedge.x + 0.6, 3)).toBe(false);
    expect(snow.sees(hedgeX + 0.02, 1, hedgeX + 0.02, 5)).toBe(true);
    expect(snow.sees(fenceWest.x - 0.2, 3, fenceWest.x + 0.2, 3)).toBe(false);
    expect(snow.sees(0, 3, 0.5, 4)).toBe(true);
  });
});

describe('what stands between two spots', () => {
  const walls = [
    { x: 0, z: 0, w: 0.8, d: 3 },
    { x: 2, z: 1, w: 1.5, d: 0.4 },
    { x: -2, z: 0, r: 0.3 },
  ];
  const rng = new Rng('between');
  const spot = (): number => rng.range(-3.5, 3.5);

  it('is the boxes a straight line goes through, and nothing round', () => {
    for (let i = 0; i < 3000; i++) {
      const [x0, z0, x1, z1] = [spot(), spot(), spot(), spot()];
      const inOne = (shy: number): boolean =>
        Array.from({ length: 401 }, (_, n) => n / 400).some((t) =>
          walls.some(
            (b) =>
              'w' in b &&
              Math.abs(x0 + (x1 - x0) * t - b.x) < b.w / 2 - shy &&
              Math.abs(z0 + (z1 - z0) * t - b.z) < (b.d ?? 0) / 2 - shy,
          ),
        );
      // The line's only looked at every so often here, so one that just clips a corner can go either way.
      if (inOne(0.03)) expect(between(walls, x0, z0, x1, z1)).toBe(true);
      if (!inOne(0)) expect(between(walls, x0, z0, x1, z1)).toBe(false);
    }
  });

  it('is never anything that was left out for not coming near enough', () => {
    let left = 0;
    for (let i = 0; i < 3000; i++) {
      const [x, z, w, d] = [spot(), spot(), rng.range(0, 1.2), rng.range(0, 1.2)];
      const some = walls.filter((wall) => grazes(wall, x, z, w, d));
      left += walls.length - some.length;
      const within = (): [number, number] => [x + rng.range(-w, w), z + rng.range(-d, d)];
      const [from, to] = [within(), within()];
      expect(between(some, ...from, ...to)).toBe(between(walls, ...from, ...to));
    }
    expect(left).toBeGreaterThan(3000);
  });
});
