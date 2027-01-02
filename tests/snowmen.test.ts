import { describe, expect, it } from 'vitest';
import { atHouse, houseIn } from '../src/core/house';
import { spawnBody } from '../src/core/bodies';
import { letOut, townOf } from '../src/core/roam';
import { newSnowman } from '../src/core/snowman';
import { CarSnow } from '../src/core/carSnow';
import { SnowField } from '../src/core/snowField';
import { placeOf, toTown, toYard } from '../src/core/town';
import type { GameData } from '../src/data';
import { game, must, Script } from './play';

const made = game.houses.map((h) => h.id).filter((id) => atHouse(game, id).yard.snowman);

/** Somebody with a firecracker in hand, this far off him, looking at a spot on him. */
function ready(at: GameData, far: number, y: number): Script {
  const s = new Script('bang', at);
  const man = must(s.state.snowman);
  s.give('red');
  s.state.tools = ['red', 'firecracker'];
  s.put(man.x, man.z + far)
    .tap('tool')
    .run(0.5);
  s.face(man.x, y, man.z);
  return s;
}

/** Lights one, winds up this long, and lets go of it. */
const toss = (s: Script, held: number): Script =>
  s.run(held, { main: true }).run(0.1, { main: false }).run(4);

/** The first throw that gets him, aimed a bit higher each time to allow for how it drops, as anybody would. */
function onTarget(at: GameData, far: number, y: number): Script {
  for (let up = -1.2; up < 1.4; up += 0.15) {
    const s = toss(ready(at, far, y + up), 1);
    expect(s.saw('bang')).toBe(1);
    if (s.state.snowman?.stump) return s;
  }
  throw new Error(`None of them got him from ${far} m`);
}

describe('who has a snowman', () => {
  it('is only a few of them, and no two are alike', () => {
    expect(made.length).toBeGreaterThanOrEqual(4);
    expect(made.length).toBeLessThanOrEqual(5);
    const kinds = made.map((id) => must(atHouse(game, id).yard.snowman).kind);
    expect(new Set(kinds).size).toBe(kinds.length);
    // And every one that's been thought up is out there somewhere.
    expect(new Set(kinds)).toEqual(new Set(Object.keys(game.snowman.kinds)));
  });

  it('leaves the other yards with nothing where one might have been', () => {
    const at = atHouse(game, 'single');
    const s = new Script('none', at);
    expect(s.state.snowman).toBeNull();
    s.run(3, { moveZ: 1, yaw: 1 });
  });
});

describe.each(made)('a firecracker at the one at %s', (id) => {
  const at = atHouse(game, id);
  const shape = at.snowman.kinds[must(at.yard.snowman).kind];

  it('blows him to bits when it goes off by his head', () => {
    for (const far of [2.5, 4, 6]) {
      const s = onTarget(at, far, shape.head.y);
      const man = must(s.state.snowman);
      expect(man.stump, `from ${far} m`).toBe(true);
      expect(s.saw('crumble')).toBe(1);
      // His hat and both his arms are lying about somewhere.
      const lying = s.state.bodies.map((b) => b.kind);
      expect(lying.filter((k) => k === 'hat')).toHaveLength(1);
      expect(lying.filter((k) => k === 'arm')).toHaveLength(2);
    }
  });

  it('stands there again, all of him, once he has had time to', () => {
    const s = onTarget(at, 4, shape.head.y);
    const man = must(s.state.snowman);
    s.run(at.snowman.blownS / 2);
    expect(man.stump).toBe(true);
    s.run(at.snowman.blownS / 2 + 1);
    expect(man).toMatchObject({ stump: false, hatOn: true, headHp: shape.head.hp });
    expect(s.state.bodies.filter((b) => b.kind === 'hat' || b.kind === 'arm')).toHaveLength(0);
  });

  it('can still have his head knocked off with one good snowball', () => {
    const heads = [-0.3, -0.15, 0, 0.15, 0.3].map((up) => {
      const s = new Script('ball', at);
      const man = must(s.state.snowman);
      s.give(null).put(man.x, man.z + 4);
      s.face(man.x, shape.head.y + up, man.z);
      s.run(1.5, { main: true }).run(1.2, { main: false });
      expect(man.stump).toBe(false);
      return man.headHp <= 0 && s.saw('headOff') === 1;
    });
    expect(heads).toContain(true);
  });
});

it('goes off in the air right by his head, too, without ever touching him', () => {
  const s = new Script('air', atHouse(game, 'short'));
  const man = must(s.state.snowman);
  // Going past his ear, with its fuse all but gone.
  const at = { x: man.x + 0.7, y: 1.9, z: man.z + 0.3 };
  const more = { r: 0.035, volume: 0, toy: 'firecracker', fuseS: 0.05 } as const;
  spawnBody(s.state, 'toy', at, { x: 0, y: 1, z: -3 }, more);
  s.run(0.2);
  expect(s.saw('bang')).toBe(1);
  expect(man.stump).toBe(true);
});

it('leaves him alone when it goes off well away from him', () => {
  const at = atHouse(game, 'short');
  const s = ready(at, 3, 1.8);
  const man = must(s.state.snowman);
  s.put(man.x, man.z + 4).face(man.x + 6, 0, man.z + 6);
  toss(s, 1.2);
  expect(s.saw('bang')).toBe(1);
  expect(man).toMatchObject({ stump: false, hatOn: true });
});

it('gets the one in a yard they never set foot in, thrown from out in the road', () => {
  const { state, data } = new Script('road', atHouse(game, 'single'));
  letOut(state, data, townOf(data));
  const town = must(state.town);
  const his = atHouse(game, 'hens');
  town.kept.set('hens', {
    ...{ data: his, visited: false, snow: new SnowField(his), car: new CarSnow(his) },
    ...{
      snowman: newSnowman(his),
      stuckPiles: { made: 0, list: new Map() },
      ice: state.ice,
      job: state.job,
    },
    ...{ carShare: 0, carDone: false, byCar: false },
  });
  const man = must(town.kept.get('hens')?.snowman);
  const s = new Script('road', data);
  Object.assign(s.state, state);
  const spot = toYard(town.place, toTown(placeOf(his, houseIn(his).id), man));
  // Coming over from the road, with most of its fuse left.
  const at = { x: spot.x + 3, y: 2, z: spot.z };
  const more = { r: 0.035, volume: 0, toy: 'firecracker', fuseS: 1 } as const;
  spawnBody(s.state, 'toy', at, { x: -9, y: 0.6, z: 0 }, more);
  s.run(3);
  expect(s.saw('bang')).toBe(1);
  expect(man.stump).toBe(true);
  expect(s.state.bodies.filter((b) => b.kind === 'hat')).toHaveLength(1);
});
