import { MemorySink } from '@qcfailed/kit/logs';
import { describe, expect, it } from 'vitest';
import { standing } from '../src/core/drive';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { DriveLog } from '../src/view/driveLog';
import { PlayLog, type Scene } from '../src/view/playLog';
import { data, Script } from './play';
import { clearWalk } from './walker';

const DT = 1 / 60;
const touch: Scene = { using: 'touch', screen: 'yard' };

/** A script whose play is logged a tick at a time, as the page does it a frame at a time. */
class Logged extends Script {
  readonly lines: { type: string; data: Record<string, unknown> }[] = [];
  scene = touch;
  readonly #play = new PlayLog(
    {
      log: (type, line = {}) => {
        this.lines.push({ type, data: { ...line } });
      },
    },
    data,
  );

  override run(seconds: number, change = {}): this {
    super.run(0, change);
    for (let i = 0; i < Math.round(seconds / DT); i++) {
      super.run(DT);
      this.#play.frame(this.state, this.state.events.splice(0), this.scene, DT);
    }
    return this;
  }

  of(type: string): Record<string, unknown>[] {
    return this.lines.filter((l) => l.type === type).map((l) => l.data);
  }
}

describe('the playtest log', () => {
  it('follows a whole walk: every scoop, how it went over time, and the finish', () => {
    const s = new Logged();
    const { scoops, seconds } = clearWalk(s, { turnS: 0.35, thinkS: 0.15 });
    s.sign();
    expect(s.of('job.start')).toEqual([
      { name: data.jobs[0].name, storm: 'fresh', icy: false, using: 'touch' },
    ]);

    // The clipboard's part in it: when each check came, and when they looked.
    expect(s.of('clip.checked')).toEqual([{ line: 'path' }]);
    expect([s.of('clip.up'), s.of('clip.ready')].map((l) => l.length)).toEqual([1, 1]);
    const [end, ...more] = s.of('job.cleared');
    expect(more).toEqual([]);
    expect(end?.['percent']).toBeGreaterThanOrEqual(data.jobs[0].doneShare * 100);
    expect(end?.['workedS']).toBeCloseTo(seconds, 0);
    // The walk can finish with the blade still down, and that last load comes up after.
    const before = s.lines.slice(
      0,
      s.lines.findIndex((l) => l.type === 'job.cleared'),
    );
    expect(end?.['scoops']).toBe(before.filter((l) => l.type === 'snow.scoop').length);
    expect(end?.['throws']).toBe(before.filter((l) => l.type === 'snow.throw').length);
    expect(end?.['scoops']).toBeGreaterThan(scoops * 0.8);

    const along = s.of('job.progress').map((l) => Number(l['percent']));
    expect(along.length).toBe(Math.floor(seconds / data.logs.progressS));
    expect(along.at(-1)).toBeGreaterThan(along[0] ?? 100);
  });

  it('says how far along they are once in a while, and not over and over after coming back to a job', () => {
    const s = new Logged();
    restart(s.state, data, 'test', stormOf(data));
    s.state.job.workedS = data.logs.progressS * 10.5;
    s.put(0, 5, 0, -0.9).run(1.5, { main: true });
    expect(s.of('job.progress')).toEqual([]);
  });

  it('writes down chops, slabs, salt, and running into solid ice', () => {
    const s = new Logged();
    restart(s.state, data, 'test', stormOf(data), true);
    const { snow } = s.state;
    const { patch } = data.ice;
    const ice = snow.ice.slice();
    snow.wipe({ x: patch.x, z: patch.z, w: 3, d: 6 });
    snow.ice.set(ice);
    s.put(patch.x, patch.z + 1.9, 0, -0.95)
      .run(2, { main: true })
      .run(0.2, { main: false });
    expect(s.of('cant.pry')).toHaveLength(1);
    snow.crack(patch.x, patch.z + 0.6, 0.21);
    s.put(patch.x, patch.z + 1.5).face(patch.x, 0, patch.z + 0.4);
    for (let i = 0; i < 500 && !s.of('ice.pry').length; i++)
      s.run(1 / 60, { main: true, moveZ: 0.6 });
    s.run(0.8, { main: false, moveZ: 0 }).face(patch.x, 0, patch.z - 0.3);
    s.run(0.6, { second: true }).run(0.1, { second: false });
    while (!s.state.player.salting) s.tap('tool');
    s.run(2.5, { main: true }).run(0.1, { main: false });
    expect(s.of('ice.pry')[0]).toMatchObject({ tool: 'red' });
    expect(s.of('ice.chop')).toHaveLength(1);
    const [salt] = s.of('ice.salt');
    expect(Number(salt?.['onIce'])).toBeGreaterThan(20);
    expect(salt?.['lb']).toBeCloseTo(data.ice.salt.lbPerS, 1);
  });

  it('says which storm and house, and follows the car being brushed off', () => {
    const s = new Logged();
    s.scene = { ...touch, house: 'steps' };
    s.tap('toolBack');
    expect(s.of('tool.switch')).toEqual([{ to: 'brush', by: 'step' }]);
    const { shape } = s.state.car;
    s.put(shape.x - shape.halfW - 0.5, shape.z, Math.PI / 2, 0.1);
    s.run(0.3, { main: true });
    for (let i = 0; i < 24; i++) s.run(0.5, { pitch: i % 2 ? 0.1 : -0.7 });
    expect(s.of('car.start')).toEqual([{ storm: 'fresh', icy: false, house: 'steps' }]);
    const [first, ...more] = s.of('car.progress');
    expect(more).toEqual([]);
    expect(first?.['percent']).toBeGreaterThan(0);
    expect(first?.['fellLitres']).toBeGreaterThan(0);
  });

  it('says how each push of the wide pusher went', () => {
    const s = new Logged();
    restart(s.state, data, 'test', stormOf(data, 'wet'));
    s.tap('tool');
    s.run(0.4, { yaw: 0, main: true }).run(8, { moveZ: 1, run: true });
    s.run(0.5, { main: false, moveZ: 0 });
    const [push, ...more] = s.of('snow.push');
    expect(more).toEqual([]);
    expect(push).toMatchObject({ ran: true, stuck: true });
    expect(push?.['s']).toBeCloseTo(8.2, 0);
    expect(push?.['maxKg']).toBeGreaterThan(60);
    expect(push?.['stuckAtM']).toBeGreaterThan(1);
    expect(push?.['metres']).toBeGreaterThanOrEqual(Number(push?.['stuckAtM']));
  });

  it('says when a load is tipped out to a side, and when a stuck pile is pushed again', () => {
    const s = new Logged();
    s.put(1.5, 3, 0, -0.8).run(2, { main: true }).run(0.1, { dumpLeft: true });
    s.run(1, { dumpLeft: false }).run(0.3, { main: false });
    const [tip] = s.of('snow.dump');
    expect(tip).toMatchObject({ tool: 'red', side: 'left' });
    expect(tip?.['litres']).toBeGreaterThan(5);

    restart(s.state, data, 'test', stormOf(data, 'wet'));
    s.tap('tool');
    s.put(-9, 6)
      .run(0.4, { yaw: Math.PI / 2, main: true })
      .run(8, { moveZ: 1 });
    s.run(0.5, { main: false, moveZ: 0 }).run(1, { main: true, moveZ: 1 });
    s.run(0.5, { main: false, moveZ: 0 });
    expect(s.of('cant.push')).toHaveLength(1);
    expect(s.of('cant.pushAgain')).toHaveLength(1);
    const [first, again] = s.of('snow.push');
    expect(first?.['refused']).toBeUndefined();
    expect(again).toMatchObject({ refused: true });
  });

  it('says when they pick up something else, or a menu comes up, and only then', () => {
    const s = new Logged();
    s.run(0.5);
    s.scene = { using: 'pad', brand: 'nintendo', screen: 'yard' };
    s.run(0.5);
    s.scene = { ...s.scene, screen: 'menu' };
    s.run(0.5);
    expect(s.of('controls.using')).toEqual([
      { using: 'touch' },
      { using: 'pad', brand: 'nintendo' },
    ]);
    expect(s.of('screen.show')).toEqual([{ screen: 'yard' }, { screen: 'menu' }]);
  });

  it('says how far a job got when they start over, and counts the next one from nothing', () => {
    const s = new Logged();
    const scoop = (): Logged => s.run(1.5, { main: true, pitch: -0.86 }).run(1, { main: false });
    scoop();
    scoop();
    restart(s.state, data, 'again');
    s.run(DT);
    expect(s.of('job.left')).toMatchObject([{ scoops: 2, throws: 2 }]);
    scoop();
    restart(s.state, data, 'again');
    s.run(DT);
    expect(s.of('job.left')[1]).toMatchObject({ scoops: 1, throws: 1 });
  });

  it('says which way they are playing, once they have picked', () => {
    const s = new Logged();
    s.run(DT);
    expect(s.of('mode.play')).toEqual([]);
    s.scene = { ...touch, mode: 'career', house: 'short' };
    s.run(1.5, { main: true, pitch: -0.86 }).run(1, { main: false });
    expect(s.of('mode.play')).toEqual([{ mode: 'career' }]);
    expect(s.of('job.start')).toMatchObject([{ mode: 'career', storm: 'fresh', house: 'short' }]);
  });

  it('holds only plain values, so every line survives being kept and saved', async () => {
    const s = new Logged();
    s.run(1.5, { main: true, pitch: -0.86 }).run(1, { main: false });
    const sink = new MemorySink();
    for (const [seq, l] of s.lines.entries()) await sink.append({ seq, t: 0, session: 'x', ...l });
    const kept = await sink.readAll();
    expect(JSON.parse(JSON.stringify(kept))).toEqual(kept);
  });
});

describe('a drive in the log', () => {
  const MPS = 0.44704;
  /** A car that does what it's told, and what the log made of it. */
  const drive = (
    legs: { s: number; mph: number; slipDeg?: number; road?: number; deep?: number }[],
  ): Map<string, Record<string, unknown>[]> => {
    const lines = new Map<string, Record<string, unknown>[]>();
    const log = new DriveLog(
      { log: (type, line = {}) => lines.set(type, [...(lines.get(type) ?? []), { ...line }]) },
      data.logs.drive,
    );
    const m = standing({ x: 0, z: 0 }, 0);
    log.frame(m, DT);
    m.on = true;
    for (const { s, mph, slipDeg = 0, road = 1, deep = 0 } of legs)
      for (let i = 0; i < Math.round(s / DT); i++) {
        const slip = (slipDeg * Math.PI) / 180;
        m.vz = -mph * MPS * Math.cos(slip);
        m.vx = m.aside = mph * MPS * Math.sin(slip);
        Object.assign(m, { road, deep });
        log.frame(m, DT);
        // Nothing counts while it's paused.
        log.frame(m, 0);
      }
    m.on = false;
    log.frame(m, DT);
    log.frame(m, DT);
    return lines;
  };

  it('has one line for a long time away from the page, not one for each it missed', () => {
    const lines = new Map<string, number>();
    const log = new DriveLog(
      { log: (type) => lines.set(type, (lines.get(type) ?? 0) + 1) },
      data.logs.drive,
    );
    const m = Object.assign(standing({ x: 0, z: 0 }, 0), { on: true });
    log.frame(m, DT);
    log.frame(m, data.logs.drive.everyS * 40);
    for (let i = 0; i < 100; i++) log.frame(m, DT);
    expect(lines.get('drive.progress')).toBe(1);
  });

  it('says how fast, how far, where, and how many slides', () => {
    const lines = drive([
      { s: 5, mph: 0 },
      { s: 10, mph: 30 },
      { s: 2, mph: 25, slipDeg: 35 },
      // A moment straight in the middle of it is still the one slide.
      { s: 0.2, mph: 25 },
      { s: 1, mph: 25, slipDeg: -30 },
      { s: 4, mph: 25 },
      { s: 0.2, mph: 25, slipDeg: 30 },
      { s: 4, mph: 25 },
      { s: 0.8, mph: 20, slipDeg: 20 },
      { s: 10, mph: 12, road: 0, deep: 0.1 },
    ]);
    expect(lines.get('drive.in')).toHaveLength(1);
    expect(lines.get('drive.progress')).toHaveLength(1);
    const [out, ...more] = lines.get('drive.out') ?? [];
    expect(more).toEqual([]);
    expect(out).toMatchObject({ s: 37, topMph: 30, roadS: 22, snowS: 10, slides: 2, mostDeg: 35 });
    expect(out?.['longestSlideS']).toBeCloseTo(3.2, 1);
    expect(out?.['slidS']).toBeCloseTo(4, 1);
    expect(out?.['averageMph']).toBeGreaterThan(20);
    expect(out?.['averageMph']).toBeLessThan(25);
  });
});
