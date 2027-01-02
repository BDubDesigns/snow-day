import { describe, expect, it } from 'vitest';
import { fencesOf, walkLegs } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import { distToBox } from '../src/core/snowField';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import type { GameData } from '../src/data';
import { game as data, must, Script } from './play';

const houses = data.houses.map((h) => h.id);
/** The four ways out of a yard: which way they face, and the line a body stops at. */
const WAYS = {
  north: { yaw: 0, x: 0, z: -1 },
  east: { yaw: Math.PI / 2, x: 1, z: 0 },
  south: { yaw: Math.PI, x: 0, z: 1 },
  west: { yaw: -Math.PI / 2, x: -1, z: 0 },
} as const;
type Way = (typeof WAYS)[keyof typeof WAYS];

/** Shoves a lot of snow out one side of the yard with the wide pusher, all at one spot along it. */
function shoveOut(at: GameData, way: Way, along: number): Script {
  const s = new Script('edges', at);
  s.tap('tool');
  const { walk } = at.yard;
  const p = s.state.player;
  for (let n = 0; n < 5; n++) {
    const off = along + ((n % 3) - 1) * 0.5;
    const x = way.x ? (way.x > 0 ? walk.maxX : walk.minX) - way.x * 2.4 : off;
    const z = way.z ? (way.z > 0 ? walk.maxZ : walk.minZ) - way.z * 2.4 : off;
    s.put(x, z, way.yaw, -0.6).run(0.3, { main: true });
    for (let i = 0; i < 240 && !p.shove.stuck && !p.shove.refused; i++) s.run(1 / 60, { moveZ: 1 });
    s.run(0.6, { main: false, moveZ: 0 });
  }
  return s;
}

describe.each(houses)('the edges of the yard at %s', (id) => {
  const at = atHouse(data, id);

  it.each(Object.keys(WAYS) as (keyof typeof WAYS)[])(
    'have no invisible wall for snow to pile up against, going %s',
    (name) => {
      const { snow: fresh } = new Script('edges', at).state;
      // Nobody gets past a shut gate to push anything out the far side of it.
      const shut = (x: number): boolean =>
        name === 'north' &&
        at.yard.blocks.some((b) => b.is === 'gate' && Math.abs(x - b.x) < b.w / 2);
      for (const along of WAYS[name].x ? [2.5] : [at.yard.path.x, at.yard.driveway.x]) {
        if (shut(along)) continue;
        const { snow } = shoveOut(at, WAYS[name], along).state;
        const { cols, rows } = snow;
        for (let k = 0; k < cols * rows; k++) {
          const [i, j] = [k % cols, Math.floor(k / cols)];
          if (i > 0 && j > 0 && i < cols - 1 && j < rows - 1) continue;
          expect(snow.depth(k) - fresh.depth(k)).toBeLessThan(0.06);
        }
      }
    },
    20_000,
  );

  it('are fenced, and nothing gets pushed or thrown through a fence', () => {
    const { snow: fresh } = new Script('edges', at).state;
    for (const way of [WAYS.east, WAYS.west]) {
      const s = shoveOut(at, way, 2.5);
      // And a few loads tossed at the foot of it.
      s.put(way.x * 10.4, 2.5, way.yaw, -0.5).give('red');
      for (let n = 0; n < 3; n++) {
        s.state.player.load = 0.04;
        s.run(0.05, { main: false }).run(1.2);
      }
      const { snow } = s.state;
      const fence = way.x > 0 ? at.yard.boxes.fenceEast : at.yard.boxes.fenceWest;
      // Town hall's yard is open at the sides, and so's one with its fence up close to the house.
      if (!fence || Math.abs(fence.x) < 11) continue;
      const { x } = fence;
      let most = 0;
      for (let z = 1; z < 4; z += 0.05) {
        most = Math.max(most, snow.depthAt(x - way.x * 0.15, z));
        const past = x + way.x * 0.15;
        expect(snow.depthAt(past, z)).toBeCloseTo(fresh.depthAt(past, z), 2);
        // The line itself is one square thick, just west of the middle.
        expect(snow.blocked(x - 0.02, z)).toBe(true);
      }
      expect(most).toBeGreaterThan(0.35);
    }
  });

  it('let you walk no further than there is snow to dig', () => {
    const { walk, apron } = at.yard;
    const { snow } = new Script('edges', at).state;
    const { push, strokeM, bladeW } = data.tools.shovels.pusher;
    const reach = (push?.nearM ?? 0) + strokeM;
    expect(walk.minZ - reach).toBeGreaterThan(snow.zOf(0));
    expect((apron?.toZ ?? walk.maxZ) + reach).toBeLessThan(snow.zOf(snow.rows - 1));
    expect(walk.maxX + reach).toBeLessThan(snow.xOf(snow.cols - 1));
    expect(bladeW).toBeGreaterThan(0);
  });
});

describe('a driveway that has been opened up', () => {
  const at = atHouse(data, 'drive');
  const { apron, driveway } = at.yard;
  if (!apron) throw new Error('no way out');

  it('has a gap in the plough bank, as wide as itself, and the bank either side', () => {
    const { snow } = new Script('edges', at).state;
    const { street } = at;
    const top = street.z - street.halfM - street.bank.offM;
    for (let x = driveway.x - driveway.w / 2 + 0.1; x < driveway.x + driveway.w / 2; x += 0.1)
      for (let z = driveway.z + driveway.d / 2; z < street.z - street.halfM; z += 0.1)
        expect(snow.depthAt(x, z)).toBeLessThan(0.09);
    for (const side of [-1, 1])
      expect(snow.depthAt(driveway.x + side * (driveway.w / 2 + 1.2), top)).toBeGreaterThan(0.4);
  });

  it('can be walked out onto the road, and there along it both ways, but not over the bank', () => {
    const { onRoad } = at.yard;
    if (!onRoad) throw new Error('no room on the road');
    const { street } = at;
    const s = new Script('edges', at).put(apron.x, 8, Math.PI);
    const p = s.state.player;
    // Between the banks, no wider than the driveway.
    s.run(0.8, { moveZ: 1 }).run(1.5, { moveZ: 0, moveX: 1 });
    expect(p.z).toBeLessThan(street.z - street.halfM - street.bank.offM);
    expect(Math.abs(p.x - apron.x)).toBeLessThan(apron.w / 2 + 0.01);
    s.put(apron.x, 10, Math.PI).run(4, { moveX: 0, moveZ: 1 });
    expect(p.z).toBeCloseTo(apron.toZ, 2);
    const curb = street.z - street.halfM - street.shoulderM;
    for (const [moveX, x] of [
      [1, onRoad.minX],
      [-1, onRoad.maxX],
    ] as const) {
      s.run(8, { moveZ: 0, moveX });
      expect(p.x).toBeCloseTo(x, 2);
      // Back toward the yard from here, the bank's in the way, and nothing jumps.
      let was = p.z;
      for (let i = 0; i < 240; i++) {
        s.run(1 / 60, { moveX: 0, moveZ: -1 });
        expect(Math.abs(p.z - was)).toBeLessThan(0.1);
        was = p.z;
      }
      expect(p.z).toBeCloseTo(curb, 2);
    }
    s.put(apron.x, curb + 1, Math.PI).run(4, { moveZ: -1 });
    expect(p.z).toBeLessThan(8);
  });
});

describe('snow out on the road', () => {
  const at = atHouse(data, 'drive');
  const { apron, driveway, onRoad } = at.yard;
  if (!apron || !onRoad) throw new Error('no way out');
  const { street } = at;
  const curb = street.z - street.halfM - street.shoulderM;
  /** All the snow from the near edge of the road on (m³). */
  const outThere = ({ snow }: Script['state']): number => {
    let sum = 0;
    snow.amount.forEach((h, k) => {
      if (snow.zOf(Math.floor(k / snow.cols)) > curb) sum += h;
    });
    return sum * snow.cell ** 2;
  };
  const push = (s: Script, x: number, z: number, yaw: number, seconds: number): void => {
    s.put(x, z, yaw, -0.6).run(0.3, { main: true });
    for (let i = 0; i < seconds * 60 && !s.state.player.shove.stuck; i++)
      s.run(1 / 60, { moveZ: 1 });
    s.run(0.6, { main: false, moveZ: 0 });
  };

  it('stays there, every bit of it, in a pile that can be pushed along and dug up again', () => {
    const s = new Script('edges', at);
    const { state } = s;
    restart(state, at, 'edges', stormOf(at, 'powder'));
    s.tap('tool');
    const before = state.snow.total();
    const was = outThere(state);
    for (const u of [-0.8, 0, 0.8]) push(s, driveway.x + u, 4.6, Math.PI, 6.2);
    expect(state.snow.total()).toBeCloseTo(before, 4);
    expect(outThere(state)).toBeGreaterThan(was + 0.2);
    const top = (): { h: number; x: number; z: number } => {
      const { snow } = state;
      let best = { h: 0, x: 0, z: 0 };
      snow.amount.forEach((_, k) => {
        const [x, z] = [snow.xOf(k % snow.cols), snow.zOf(Math.floor(k / snow.cols))];
        if (Math.abs(x - driveway.x) > 1.3 || z < curb || z > street.z + 2.4) return;
        if (snow.depth(k) > best.h) best = { h: snow.depth(k), x, z };
      });
      return best;
    };
    const pile = top();
    expect(pile.h).toBeGreaterThan(0.12);
    // Off along the curb with it.
    push(s, pile.x + 1.7, pile.z, -Math.PI / 2, 4);
    expect(state.snow.depthAt(pile.x, pile.z)).toBeLessThan(0.05);
    expect(state.snow.total()).toBeCloseTo(before, 4);
    s.give('red');
    s.put(driveway.x, 12, Math.PI / 2, -0.7).run(1.5, { main: true, moveZ: 0.3 });
    expect(state.player.load).toBeGreaterThan(0);
  });

  it('never goes off the far side or the ends, pushed or thrown', () => {
    const s = new Script('edges', at).tap('tool');
    const { state } = s;
    const before = state.snow.total();
    for (let n = 0; n < 4; n++) {
      push(s, 6.6 + n * 0.3, 8, Math.PI, 7);
      push(s, 6, 13 + n * 0.3, Math.PI / 2, 5);
      push(s, 4, 13 + n * 0.3, -Math.PI / 2, 5);
    }
    s.give('red');
    let thrown = 0;
    for (const x of [onRoad.minX, onRoad.maxX])
      for (const yaw of [0.5, 0.75, 1, 1.25, 1.5]) {
        s.put(x, apron.toZ, yaw * Math.PI, 0.2).run(0.1);
        const had = state.player.load;
        state.player.load = 0.04;
        thrown += 0.04 - had;
        s.run(0.05, { main: false }).run(2);
      }
    expect(state.snow.total() + state.player.load).toBeCloseTo(before + thrown, 3);
  });

  it.each(houses)('lands in sight when it comes from the front of the yard at %s', (id) => {
    const here = atHouse(data, id);
    const { walk } = here.yard;
    const s = new Script('edges', here).give('red');
    const before = s.state.snow.total();
    for (const x of [walk.minX, 0, walk.maxX]) {
      s.put(x, walk.maxZ, Math.PI, 0.2).run(0.1);
      s.state.player.load = 0.04;
      s.run(0.05, { main: false }).run(2);
    }
    expect(s.state.snow.total()).toBeCloseTo(before + 0.12, 3);
  });
});

const made = houses.filter((id) => atHouse(data, id).yard.snowman);
describe.each(made)('the snowman at %s', (id) => {
  const at = atHouse(data, id);
  const man = must(at.yard.snowman);

  it('stands well clear of the walk and the driveway', () => {
    for (const area of [...walkLegs(at.yard), at.yard.driveway])
      expect(distToBox(area, man.x, man.z)).toBeGreaterThan(2);
    for (const f of fencesOf(at.yard)) expect(distToBox(f, man.x, man.z)).toBeGreaterThan(2);
  });

  it('holds snow back, and none gets inside him', () => {
    const s = new Script('man', at).tap('tool');
    const { snow, player: p } = s.state;
    const behind = snow.depthAt(man.x - 0.75, man.z);
    // Dead at him: a little to one side, and the pile goes round with the blade.
    for (let n = 0; n < 3; n++) {
      s.put(man.x + 2.2, man.z, -Math.PI / 2, -0.6).run(0.3, { main: true });
      for (let i = 0; i < 200 && !p.shove.stuck && !p.shove.refused; i++)
        s.run(1 / 60, { moveZ: 1 });
      s.run(0.6, { main: false, moveZ: 0 });
    }
    // A tiny one hasn't the width to hold up a blade's worth of it.
    const { r } = at.snowman.kinds[man.kind].base;
    if (r < 0.4) {
      expect(snow.blocked(man.x, man.z)).toBe(true);
      return;
    }
    const against = [0.35, 0.4, 0.45, 0.5].map((d) => snow.depthAt(man.x + d, man.z));
    expect(Math.max(...against)).toBeGreaterThan(behind * 1.35);
    expect(snow.depthAt(man.x - 0.75, man.z)).toBeCloseTo(behind, 1);
    expect(snow.blocked(man.x, man.z)).toBe(true);
  });

  it('a load thrown at him slides off and lies at his feet', () => {
    const s = new Script('man', at).put(man.x + 2.4, man.z).face(man.x, 1, man.z);
    const { snow, player } = s.state;
    const before = snow.total();
    player.load = 0.04;
    s.run(0.05, { main: false }).run(3);
    expect(snow.total() - before).toBeCloseTo(0.04, 3);
  });
});

describe('standing right up against something', () => {
  // The fence down the side of a yard, the tall hedge and the gate that's shut, each from a hand's breadth away.
  const places = [
    [
      'the side fence',
      'steps',
      (at: GameData) => ({ x: at.yard.walk.maxX - 0.05, z: 2.5 }),
      WAYS.east,
    ],
    ['the hedge', 'short', (at: GameData) => against(at, 'hedge', 'x'), WAYS.west],
    ['the gate', 'side', (at: GameData) => against(at, 'gate', 'z'), WAYS.north],
  ] as const;
  /** Just this side of a block: to the east of it, or the south. */
  const against = (at: GameData, is: string, axis: 'x' | 'z'): { x: number; z: number } => {
    const b = at.yard.blocks.find((it) => it.is === is);
    if (!b) throw new Error(`No ${is}`);
    const r = data.player.radiusM + 0.02;
    return axis === 'x' ? { x: b.x + b.w / 2 + r, z: b.z } : { x: b.x, z: b.z + b.d / 2 + r };
  };

  it.each(places)('takes nothing from the far side of %s, with any tool', (_, id, spot, way) => {
    const at = atHouse(data, id);
    const { x, z } = spot(at);
    for (const tool of ['red', 'steel', 'pusher', 'blower'] as const) {
      const s = new Script('against', at).give(tool).put(x, z, way.yaw, -0.6).run(0.3);
      const { snow } = s.state;
      const { player: p } = s.state;
      /** All the snow further that way than they are, but for what's right by their boots. */
      const beyond = (): number => {
        let sum = 0;
        snow.amount.forEach((m, k) => {
          const px = snow.xOf(k % snow.cols) - p.x;
          const pz = snow.zOf(Math.floor(k / snow.cols)) - p.z;
          if (px * way.x + pz * way.z > 0.5 && Math.abs(px * way.z + pz * way.x) < 0.8) sum += m;
        });
        return sum * snow.cell ** 2;
      };
      const was = beyond();
      s.run(1.5, { main: true }).run(1, { main: false });
      expect(was - beyond(), tool).toBeLessThan(0.002);
    }
  });
});

describe('a wooden porch', () => {
  it('sheds what gets thrown on it, and loses none', () => {
    for (const id of ['single', 'ring', 'hens', 'drive']) {
      const at = atHouse(data, id);
      const { porch } = at.yard.boxes;
      if (!porch) throw new Error(`No porch at ${id}`);
      const s = new Script('porch', at).give('red').put(porch.x, porch.z + porch.d / 2 + 1.8);
      s.face(porch.x, porch.h, porch.z + porch.d / 2 - 0.8);
      const { snow, player } = s.state;
      const was = snow.total();
      player.load = 0.04;
      s.run(0.05, { main: false }).run(2.5);
      expect(snow.total() - was, id).toBeCloseTo(0.04, 3);
    }
  });
});
