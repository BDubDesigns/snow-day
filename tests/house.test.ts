import { describe, expect, it } from 'vitest';
import { walkLegs } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import { game as data, Script } from './play';
import { stormOf } from '../src/core/storm';
import { newGame, restart } from '../src/core/state';
import { clearLegs, clearWalk, pushLegs } from './walker';

const next = atHouse(data, 'steps');
const { steps } = next.yard;
if (!steps) throw new Error('no steps');
/** The middle of a step, counting from the bottom. */
const midOf = (n: number): number =>
  steps.z - n * steps.treadM - (n === steps.rises - 1 ? steps.topM : steps.treadM) / 2;

describe('houses', () => {
  it('leaves the first one just as it was', () => {
    expect(atHouse(data)).toBe(data);
    expect(atHouse(data, 'gone')).toBe(data);
  });

  it('has a longer walk at the second', () => {
    const long = (at: typeof data): number =>
      walkLegs(at.yard).reduce((sum, l) => sum + Math.max(l.w, l.d), 0);
    expect(long(next)).toBeGreaterThan(long(data) * 1.4);
  });
});

it('every mailbox stands out by the street, where a person walking the yard never bumps it', () => {
  for (const { id } of data.houses) {
    const { posts, walk } = atHouse(data, id).yard;
    const boxes = posts.filter((p) => p.kind === 'mailbox');
    // Two of them have a letter box by the door, the farm's mail is held for the winter, and nobody lives at the Grange or the bar.
    expect(boxes).toHaveLength(['hall', 'brick', 'barn', 'grange', 'bar'].includes(id) ? 0 : 1);
    for (const b of boxes) expect(b.z).toBeGreaterThan(walk.maxZ + b.r + data.player.radiusM);
  }
});

it('there is room to walk in behind the car and shovel there, wherever it is up by a garage', () => {
  for (const { id } of data.houses) {
    const here = atHouse(data, id);
    const { car, garage } = here.yard.boxes;
    if (here.yard.noCar || !garage) continue;
    const [door, tail] = [garage.z + garage.d / 2, car.z - car.d / 2];
    expect(tail - door, id).toBeGreaterThan(1.6);
    const s = new Script('test', here);
    const { player: p } = s.state;
    const mid = (door + tail) / 2;
    s.put(car.x - car.w / 2 - 0.8, mid, Math.PI / 2).run(1.6, { moveZ: 1 });
    expect(p.x, id).toBeGreaterThan(car.x + 0.4);
    expect(Math.abs(p.z - mid), id).toBeLessThan(0.1);
    // The driveway goes all the way in, so what's behind the car is part of the job.
    const { driveway } = here.yard;
    expect(driveway.z - driveway.d / 2 - door, id).toBeLessThan(0.25);
  }
});

describe('porch steps', () => {
  it('have snow lying on every one, and hold it there', () => {
    const { snow } = new Script('steps', next).state;
    for (let n = 0; n < steps.rises; n++) {
      const z = midOf(n);
      expect(snow.heightAt(steps.x, z)).toBeCloseTo(
        (n + 1) * steps.riseM + snow.depthAt(steps.x, z),
        1,
      );
      expect(snow.depthAt(steps.x, z)).toBeGreaterThan(0.1);
    }
  });

  it('can be walked up, and the rail stops you going off the side', () => {
    const s = new Script('steps', next).put(steps.x, steps.z + 1);
    while (s.state.player.z > steps.z - steps.treadM * 3 - 0.5) s.run(0.1, { moveZ: 1 });
    const top = steps.rises * steps.riseM;
    expect(s.state.player.y).toBeGreaterThan(top);
    s.run(3, { moveZ: 0, moveX: -1 });
    expect(s.state.player.x).toBeGreaterThan(steps.x - steps.w / 2);
    expect(s.state.player.y).toBeGreaterThan(top);
  });

  it('get scraped bare one at a time, and the next one up stops the blade', () => {
    const s = new Script('steps', next).put(steps.x, steps.z + 0.75);
    const { snow, player: p } = s.state;
    const all = snow.total();
    const up = snow.depthAt(steps.x, midOf(1));
    for (let i = 0; i < 2; i++) {
      s.face(steps.x, steps.riseM + 0.1, steps.z - 0.18).run(1.6, { main: true });
      expect(p.load).toBeLessThan(0.06);
      expect(p.digAt.z).toBeGreaterThan(steps.z - steps.treadM - 0.05);
      s.face(steps.x + 3, 0, steps.z + 1)
        .run(0.1, { main: false })
        .run(1.2);
    }
    expect(s.saw('bump')).toBeGreaterThan(0);
    expect(snow.depthAt(steps.x, midOf(0))).toBeLessThan(0.02);
    // What's on the next one is still there, but for what slid off its edge.
    expect(snow.depthAt(steps.x, midOf(1) - 0.08)).toBeGreaterThan(up * 0.6);
    // Nothing's lost: it's all out on the lawn.
    expect(snow.total()).toBeCloseTo(all, 2);
  });

  it('are no place for the pusher, which stops at the bottom one', () => {
    const s = new Script('steps', next).give('pusher');
    const { snow, player: p } = s.state;
    s.put(steps.x, steps.z + 1.3, 0, -0.7).run(1.2, { main: true, moveZ: 1 });
    expect(p.digAt.z).toBeGreaterThan(steps.z - 0.11);
    expect(p.y).toBeLessThan(steps.riseM);
    expect(snow.depthAt(steps.x, midOf(1))).toBeGreaterThan(0.1);
  });

  it('come clear along with the rest of the walk', { timeout: 60_000 }, () => {
    const s = new Script('steps', next);
    const { seconds } = clearLegs(s);
    expect(s.sign().state.job.done).toBe(true);
    expect(seconds).toBeLessThan(900);
    s.run(2);
    expect(s.state.job.share).toBeGreaterThan(0.98);
  });
});

describe('the single wide', () => {
  const single = atHouse(data, 'single');
  const { path, sidewalk } = single.yard;
  const { house, porch } = single.yard.boxes;
  if (!sidewalk || !porch) throw new Error('no sidewalk, or no steps');

  it('has one small walk, from the steps to the sidewalk', () => {
    expect(walkLegs(single.yard)).toEqual([path]);
    expect(path.w * path.d).toBeLessThan((data.yard.path.w * data.yard.path.d) / 2);
    expect(path.z - path.d / 2).toBeCloseTo(porch.z + porch.d / 2, 5);
    expect(path.z + path.d / 2).toBeCloseTo(sidewalk.z - sidewalk.d / 2, 5);
  });

  it('starts you on a sidewalk that is clear already, whatever fell, at 0 percent', () => {
    for (const storm of data.storms) {
      const s = new Script('single', single);
      restart(s.state, single, 'single', stormOf(single, storm.id));
      const { snow, player } = s.state;
      expect(Math.abs(player.z - sidewalk.z)).toBeLessThan(sidewalk.d / 2);
      for (let x = -12; x <= 12; x += 0.5) {
        expect(snow.heightAt(x, sidewalk.z)).toBeLessThan(0.03);
        // The plough's bank isn't here, so the driveway's end is no deeper than the lawn.
        expect(snow.heightAt(x, sidewalk.z - 1.2)).toBeGreaterThan(0.05);
      }
      s.run(0.5);
      expect(s.state.job.share).toBeLessThan(0.01);
    }
  });

  it('keeps you out of the house and the steps', () => {
    const s = new Script('single', single).put(path.x, 3);
    s.run(4, { moveZ: 1 });
    expect(s.state.player.z).toBeGreaterThan(porch.z + porch.d / 2);
    s.put(-5, 3).run(4, { moveZ: 1 });
    expect(s.state.player.z).toBeGreaterThan(house.z + house.d / 2);
  });

  it.each(data.storms.map((s) => s.id))('is a quick job with the red shovel after %s', (id) => {
    const s = new Script('single', single);
    restart(s.state, single, 'single', stormOf(single, id));
    expect(s.state.player.shovel).toBe('red');
    const { seconds } = clearWalk(s, { turnS: 0.55, thinkS: 0.5, slopM: 0.12, early: 0.15 }, 400);
    expect(s.sign().state.job.done).toBe(true);
    expect(seconds).toBeGreaterThan(60);
    expect(seconds).toBeLessThan(id === 'deep' ? 300 : 180);
  });

  it('can have a small icy patch of its own, all on the walk', () => {
    const { snow } = new Script('single', single).state;
    snow.fall(undefined, true);
    let icy = 0;
    snow.ice.forEach((m, k) => {
      if (!m) return;
      icy++;
      expect(Math.abs(snow.xOf(k % snow.cols) - path.x)).toBeLessThan(path.w / 2 + 0.02);
    });
    const usual = new Script().state.snow;
    usual.fall(undefined, true);
    expect(icy).toBeGreaterThan(100);
    expect(icy).toBeLessThan(usual.ice.filter((m) => m > 0).length * 0.7);
  });
});

describe('the town hall', () => {
  const hall = atHouse(data, 'hall');
  const { decks, posts, path, legs, steps: step, sidewalk } = hall.yard;
  const [patio, stoop] = decks;
  if (!patio || !stoop || !step || !sidewalk) throw new Error('no porches');
  const after = (storm: string): Script => {
    const s = new Script('hall', hall);
    restart(s.state, hall, 'hall', stormOf(hall, storm));
    return s;
  };

  it('has walks from the sidewalk to both its porches', () => {
    expect(path.z + path.d / 2).toBeCloseTo(sidewalk.z - sidewalk.d / 2, 5);
    expect(path.z - path.d / 2).toBeCloseTo(step.z, 5);
    expect(step.z - step.rises * step.treadM).toBeCloseTo(patio.z + patio.d / 2, 5);
    expect(legs.at(-1)?.z).toBeCloseTo(stoop.z + stoop.d / 2 + (legs.at(-1)?.d ?? 0) / 2, 5);
  });

  it.each(data.storms.map((s) => s.id))('keeps %s off the porches, and off the job', (storm) => {
    const s = after(storm);
    const { snow } = s.state;
    for (const d of decks)
      for (let u = -0.45; u <= 0.46; u += 0.05)
        for (const v of [-0.4, 0, 0.4]) {
          expect(snow.depthAt(d.x + u * d.w, d.z + v * d.d)).toBe(0);
        }
    // And it's lying right up to the bottom step.
    expect(snow.depthAt(step.x, step.z + 0.2)).toBeGreaterThan(0.04);
    s.run(0.5);
    expect(s.state.job.share).toBeLessThan(0.01);
  });

  it('can be walked up to and onto, and the bench and the walls stop you', () => {
    const s = after('fresh').put(path.x, 0.4);
    s.run(5, { moveZ: 1 });
    expect(s.state.player.y).toBeCloseTo(patio.h, 1);
    expect(s.state.player.z).toBeGreaterThan(-4.4);
    s.put(stoop.x + 1, -2.6).run(5, { moveZ: 1 });
    expect(s.state.player.y).toBeCloseTo(stoop.h, 1);
    expect(s.state.player.z).toBeGreaterThan(-6.2);
  });

  it('has nothing to walk through: not the columns, the flagpole, or the tree', () => {
    for (const { x, z, r, kind } of posts) {
      if (z > hall.yard.walk.maxZ - 0.5) continue;
      const s = after('powder').put(x, Math.min(z + 1.2, hall.yard.walk.maxZ));
      s.run(3, { moveZ: 1 });
      const { player } = s.state;
      expect(Math.hypot(player.x - x, player.z - z), kind).toBeGreaterThan(
        r + data.player.radiusM - 0.02,
      );
    }
  });

  it('never has snow thrown up inside a column, or lost in the walls', () => {
    const s = after('fresh').put(path.x, 1.2);
    const { snow } = s.state;
    const all = snow.total();
    const [column] = posts;
    if (!column) throw new Error('no columns');
    for (let i = 0; i < 3; i++) {
      s.face(path.x, 0, 0.1 - i * 0.3).run(1.6, { main: true });
      s.face(column.x, 0.6, column.z).run(0.1, { main: false }).run(1.4);
    }
    expect(snow.total()).toBeCloseTo(all, 2);
    expect(snow.depthAt(column.x, column.z)).toBeLessThan(0.005);
  });

  it('has no car, and nothing to bump into where one would be', () => {
    const { car } = hall.yard.boxes;
    const s = after('fresh').put(car.x, car.z + 4);
    s.run(6, { moveZ: 1 });
    expect(s.state.player.z).toBeLessThan(car.z + 1);
  });

  it('is done in a few minutes with the red shovel, and sooner with the pusher', () => {
    const s = after('fresh');
    const red = clearLegs(s);
    expect(s.state.job.ready).toBe(true);
    const both = after('fresh');
    const { snow, car } = both.state;
    Object.assign(both.state, newGame(hall, 'hall', snow, car, ['red', 'pusher']));
    both.input = { ...both.state.last };
    const pushed = pushLegs(both);
    expect(both.state.job.ready).toBe(true);
    expect(red.seconds).toBeGreaterThan(240);
    expect(red.seconds).toBeLessThan(660);
    expect(pushed.seconds).toBeLessThan(red.seconds * 0.8);
  }, 60_000);
});

describe('the brick porch', () => {
  const brick = atHouse(data, 'brick');
  const { decks, posts, path, steps: flight, sidewalk, boxes } = brick.yard;
  const [porch] = decks;
  const { fenceSouthWest: before, fenceSouth: beyond } = boxes;
  if (!porch || !flight || !sidewalk || !before || !beyond) throw new Error('something is missing');
  const after = (storm: string): Script => {
    const s = new Script('brick', brick);
    restart(s.state, brick, 'brick', stormOf(brick, storm));
    return s;
  };

  it('has a short walk from the sidewalk, through the gate, to its steps and porch', () => {
    expect(walkLegs(brick.yard)).toHaveLength(2);
    expect(path.z + path.d / 2).toBeCloseTo(sidewalk.z - sidewalk.d / 2, 5);
    expect(path.z - path.d / 2).toBeCloseTo(flight.z, 5);
    const back = flight.z - (flight.rises - 1) * flight.treadM - flight.topM;
    expect(back).toBeCloseTo(porch.z + porch.d / 2, 5);
    // One more step up onto the porch, no taller than the others.
    expect(porch.h).toBeCloseTo((flight.rises + 1) * flight.riseM, 5);
    // The gate is over the walk, and a little wider than it.
    expect(before.x + before.w / 2).toBeLessThan(path.x - path.w / 2);
    expect(beyond.x - beyond.w / 2).toBeGreaterThan(path.x + path.w / 2);
  });

  it('lets you in at the gate, up the steps and to the door, and nowhere else along the fence', () => {
    const s = after('fresh').put(path.x, sidewalk.z);
    s.run(9, { moveZ: 1 });
    expect(s.state.player.y).toBeCloseTo(porch.h, 1);
    expect(s.state.player.z).toBeLessThan(porch.z);
    for (const x of [-9, -2, 6, 10]) {
      s.put(x, sidewalk.z).run(2, { moveZ: 1 });
      expect(s.state.player.z).toBeGreaterThan(before.z + data.player.radiusM - 0.02);
    }
  });

  it('has a rail up both sides of the steps', () => {
    const s = after('powder');
    for (const side of [-1, 1]) {
      s.put(flight.x, flight.z - 0.45).run(2, { moveZ: 0, moveX: side });
      expect(Math.abs(s.state.player.x - flight.x)).toBeLessThan(flight.w / 2);
    }
  });

  it.each(data.storms.map((s) => s.id))('keeps %s off the porch, and off the job', (storm) => {
    const s = after(storm);
    const { snow } = s.state;
    for (let u = -0.45; u <= 0.46; u += 0.05)
      for (const v of [-0.4, 0, 0.4])
        expect(snow.depthAt(porch.x + u * porch.w, porch.z + v * porch.d)).toBe(0);
    expect(snow.depthAt(flight.x, flight.z - 0.17)).toBeGreaterThan(0.04);
    s.run(0.5);
    expect(s.state.job.share).toBeLessThan(0.01);
  });

  it.each(data.storms.map((s) => s.id))(
    'is a quick job with the red shovel after %s',
    (storm) => {
      const s = after(storm);
      const { seconds } = clearLegs(s);
      expect(s.state.job.ready).toBe(true);
      expect(seconds).toBeGreaterThan(60);
      expect(seconds).toBeLessThan(storm === 'deep' ? 480 : 330);
    },
    60_000,
  );

  it('has nothing to walk through: not the posts, the barrels, or the maple', () => {
    for (const { x, z, r, kind } of posts) {
      const s = after('powder').put(x, z + 1.2);
      s.run(3, { moveZ: 1 });
      const { player } = s.state;
      expect(Math.hypot(player.x - x, player.z - z), kind).toBeGreaterThan(
        r + data.player.radiusM - 0.02,
      );
    }
  });
});
