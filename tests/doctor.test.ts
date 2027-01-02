import { describe, expect, it } from 'vitest';
import { atHouse } from '../src/core/house';
import { type Leaving, leaversOn, leftFrom, there } from '../src/core/leaving';
import { letOut, townOf } from '../src/core/roam';
import { newGame } from '../src/core/state';
import { SnowField } from '../src/core/snowField';
import { stormOf } from '../src/core/storm';
import type { ToolId } from '../src/data';
import { game, must, Script } from './play';
import { clearLegs } from './walker';

// Chapter two's second mission: the town plow has walled the doctor's car in, and the clinic opens at nine.

const at = atHouse(game, 'steps');
const errand = must(at.jobs[1]);
const [door, wall] = must(errand.areas) as [
  NonNullable<typeof errand.areas>[0],
  NonNullable<typeof errand.areas>[0],
];

/** Out at the doctor's on the morning they've called about it, or on any other. */
const out = (storm = 'fresh', calls = ['clinic'], tools: ToolId[] = ['red']): Script => {
  const s = new Script('doctor', at);
  const leavers = leaversOn(game, [], null, calls);
  const snow = new SnowField(at, stormOf(at, storm), true);
  snow.left = leftFrom(leavers, 'steps');
  snow.fall(stormOf(at, storm), false);
  Object.assign(s.state, newGame(at, 'doctor', snow, undefined, tools, 1));
  letOut(s.state, at, townOf(game), leavers);
  return s;
};
const car = (s: Script): Leaving => must(s.state.town?.leavers.find((l) => l.who.id === 'doctor'));
const clean = (s: Script, area: typeof door): void => {
  for (let i = 0; i < 6; i++) {
    s.state.snow.wipe(area);
    s.run(0.3);
  }
};

/** By hand, a strip at a time, as the walks are done. */
const byHand = (s: Script): ReturnType<typeof clearLegs> => {
  const { steps, ...yard } = at.yard;
  expect(steps).toBeDefined();
  const plain = { ...at, yard: { ...yard, path: wall, legs: [door] } };
  const as = new Proxy(s, {
    get: (to, key) => {
      if (key === 'data') return plain;
      const is: unknown = Reflect.get(to, key, to);
      return typeof is === 'function' ? (is as (...a: unknown[]) => unknown).bind(to) : is;
    },
  });
  return clearLegs(as, 900);
};

/** And with the snowblower: the wall from the sidewalk out, a pass at a time, and then the strip by the door. What's left is for a shovel. */
const byBlower = (s: Script): number => {
  const { player: p, job } = s.state;
  while (p.shovel !== 'blower') s.tap('tool');
  const { bladeW } = game.tools.shovels.blower;
  const turnTo = (yaw: number): void => {
    const was = s.input.yaw;
    const by = Math.atan2(Math.sin(yaw - was), Math.cos(yaw - was));
    for (let i = 1; i <= 48; i++) s.run(1 / 60, { yaw: was + (by * i) / 48, pitch: -0.45 });
  };
  const goTo = (x: number, z: number): void => {
    for (let i = 0; i < 600; i++) {
      const [dx, dz] = [x - p.x, z - p.z];
      const far = Math.hypot(dx, dz);
      if (far < 0.06) break;
      const { yaw } = s.input;
      const go = Math.min(1, far * 3);
      s.run(1 / 60, {
        moveX: ((dx * Math.cos(yaw) + dz * Math.sin(yaw)) / far) * go,
        moveZ: ((dx * Math.sin(yaw) - dz * Math.cos(yaw)) / far) * go,
      });
    }
    s.run(1 / 60, { moveX: 0, moveZ: 0 });
  };
  const chute = (way: number): void => {
    while (p.blow.way !== way)
      s.run(0.05, way > p.blow.way ? { chuteRight: true } : { chuteLeft: true }).run(0.05, {
        chuteLeft: false,
        chuteRight: false,
      });
  };
  const pass = (x: number, from: number, to: number, side: number): void => {
    const down = to > from;
    goTo(p.x, 9.75);
    goTo(x, from);
    turnTo(down ? Math.PI : 0);
    chute(side);
    s.run(1 / 60, { main: true });
    for (let i = 0; i < 60 * 60 && p.act.kind === 'blow'; i++) {
      if (down ? p.digAt.z >= to : p.digAt.z <= to) break;
      s.run(1 / 60, {
        yaw: (down ? Math.PI : 0) + Math.atan((down ? -1 : 1) * (x - p.x)) * 0.8,
      });
    }
    s.run(0.2, { main: false });
  };
  const n = Math.ceil(wall.w / (bladeW - 0.06));
  for (let i = 0; i < n; i++) {
    const x = wall.x + ((i + 0.5) / n - 0.5) * wall.w;
    // Going out to the road, its left is the east side.
    pass(x, 9.6, 13.4, x > wall.x ? -1 : 1);
  }
  const m = Math.ceil(door.w / (bladeW - 0.06));
  for (let i = 0; i < m; i++)
    pass(door.x + ((i + 0.5) / m - 0.5) * (door.w - bladeW + 0.1), 9.3, 4.6, 1);
  return job.workedS;
};
describe('the doctor, walled in', () => {
  it('has a door to get to and a wall to get through, and nothing else on the clipboard', () => {
    const s = out();
    expect(s.state.job.lines.map((l) => l.id)).toEqual(['door', 'wall']);
    expect(s.state.job.name).toBe("The doctor's car");
    // The gap's in front of the car and wider than it is, and the strip runs along the driver's side.
    const { stands, size } = car(s).who;
    expect(wall.x).toBe(stands.x);
    expect(wall.w).toBeGreaterThan(size.w + 0.5);
    expect(door.x - door.w / 2).toBeGreaterThan(stands.x + size.w / 2);
    // And all there ever is on any other morning is the walk.
    expect(newGame(at, 'x').job.lines.map((l) => l.id)).toEqual(['path']);
  });

  // That's somebody slow and careful with the worst shovel there is, and it's still not ten minutes after an ordinary night.
  it.each([
    ['fresh', 480],
    ['wet', 630],
  ])('can be dug out with nothing but the red shovel after %s', (storm, most) => {
    const s = out(storm);
    const { seconds } = byHand(s);
    expect(s.state.job.ready).toBe(true);
    expect(seconds).toBeLessThan(most);
  });

  it.each(['fresh', 'deep'])(
    'is quick work with the snowblower they have by then after %s',
    (storm) => {
      const s = out(storm, ['clinic'], ['red', 'blower']);
      byBlower(s);
      expect(Math.min(...s.state.job.lines.map((l) => l.share))).toBeGreaterThan(0.8);
      while (s.state.player.shovel !== 'red') s.tap('tool');
      s.run(0.5);
      byHand(s);
      expect(s.state.job.ready).toBe(true);
      expect(s.state.job.workedS).toBeLessThan(270);
    },
  );

  it('starts up once there is room to open the door, and goes once it is signed for, clear of everything', () => {
    const s = out();
    s.run(1);
    expect(car(s).is).toBe('stuck');
    clean(s, door);
    expect(car(s).is).toBe('running');
    clean(s, wall);
    s.put(3, 9.7).sign();
    for (let t = 0; t < 60 && there(car(s)); t += 0.1) {
      s.run(0.1);
      const { m } = car(s);
      const kept = must(s.state.town).solids.keepOut(m.x, m.z, 0.95);
      expect(Math.hypot(kept.x - m.x, kept.z - m.z)).toBeLessThan(0.01);
    }
    expect(car(s).is).toBe('gone');
    expect(s.saw('pullsOut')).toBe(1);
    expect(s.saw('honk')).toBe(0);
    expect(s.state.snow.left).toBe(true);
  });

  it('waits, and leans on the horn, for somebody standing in the gap', () => {
    const s = out();
    clean(s, door);
    clean(s, wall);
    s.put(3, 9.7).sign().put(7.25, 10.2).run(9);
    expect(s.saw('honk')).toBeGreaterThan(0);
    expect(car(s).is).toBe('off');
    const was = car(s).m.x;
    s.put(3, 9.7).run(4);
    expect(car(s).m.x).toBeLessThan(was - 3);
  });

  it('is only ever there on a morning the doctor has called', () => {
    const is = (...on: Parameters<typeof leaversOn>): string =>
      must(leaversOn(...on).find((l) => l.who.id === 'doctor')).is;
    expect(is(game)).toBe('gone');
    expect(is(game, [], null, ['rowan'])).toBe('gone');
    expect(is(game, [], null, ['clinic'])).toBe('stuck');
    // Gone to work, and for good.
    expect(is(game, [], 'steps', ['clinic'])).toBe('gone');
    expect(is(game, ['steps'], null, [])).toBe('gone');
  });

  it('leaves nothing standing in the driveway on any other day, in any way of playing', () => {
    const plain = new SnowField(at, stormOf(at, 'fresh'));
    expect(plain.left).toBe(true);
    const { x, z } = must(at.yard.blocks.find((b) => b.is === 'stuck'));
    expect(plain.heightAt(x, z)).toBeGreaterThan(0.05);
    expect(out().state.snow.heightAt(x, z)).toBe(0);
    // The mill's cars are there till they've been dug out.
    const bar = atHouse(game, 'bar');
    expect(new SnowField(bar, stormOf(bar, 'fresh')).left).toBe(false);
  });
});
