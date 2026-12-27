import { describe, expect, it } from 'vitest';
import { fencesOf, walkLegs } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import { distToBox } from '../src/core/snowField';
import type { GameData } from '../src/data';
import { data, Script } from './play';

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
      for (const along of WAYS[name].x ? [2.5] : [at.yard.path.x, at.yard.driveway.x]) {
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
      // Town hall's yard is open at the sides.
      if (!fence) continue;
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
    const top = street.z - street.bank.outM;
    for (let x = driveway.x - driveway.w / 2 + 0.1; x < driveway.x + driveway.w / 2; x += 0.1)
      for (let z = driveway.z + driveway.d / 2; z < street.z - street.halfM; z += 0.1)
        expect(snow.depthAt(x, z)).toBeLessThan(0.09);
    for (const side of [-1, 1])
      expect(snow.depthAt(driveway.x + side * (driveway.w / 2 + 1.2), top)).toBeGreaterThan(0.4);
  });

  it('can be walked out as far as the road, and no wider than it is', () => {
    const s = new Script('edges', at).put(apron.x, 8, Math.PI);
    s.run(3, { moveZ: 1 });
    expect(s.state.player.z).toBeCloseTo(apron.toZ, 2);
    s.run(2, { moveZ: 0, moveX: 1 });
    expect(Math.abs(s.state.player.x - apron.x)).toBeLessThan(apron.w / 2 + 0.01);
    s.run(3, { moveX: 0, moveZ: -1 });
    expect(s.state.player.z).toBeLessThan(8);
  });

  it('snow shoved out onto the road is gone', () => {
    const s = new Script('edges', at).tap('tool');
    const before = s.state.snow.total();
    s.put(apron.x, 6.5, Math.PI, -0.6).run(0.3, { main: true }).run(5, { moveZ: 1 });
    expect(s.state.snow.total()).toBeLessThan(before - 0.03);
  });
});

describe.each(houses)('the snowman at %s', (id) => {
  const at = atHouse(data, id);
  const { snowman: man } = at.yard;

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
