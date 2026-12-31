import { describe, expect, it } from 'vitest';
import { CarSnow } from '../src/core/carSnow';
import { atHouse } from '../src/core/house';
import { cross, crossing, letOut, ready, townOf, yardsNear } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { type GameState, IDLE, type Input, newGame } from '../src/core/state';
import { step } from '../src/core/step';
import { stormOf } from '../src/core/storm';
import { placeOf, toTown, toYard } from '../src/core/town';
import type { GameData, StormId } from '../src/data';
import { game as data } from './play';

const town = townOf(data);

/** Somebody out for a walk, in the town's own metres. */
class Walker {
  data: GameData;
  readonly state: GameState;
  /** Whose yards they've been in. */
  readonly been: string[] = [];

  constructor(house: string, storm: StormId = 'fresh') {
    this.data = atHouse(data, house);
    this.state = newGame(this.data, 'walk', new SnowField(this.data, stormOf(data, storm)));
    letOut(this.state, this.data, town);
  }

  get at(): { x: number; z: number } {
    return toTown(placeOf(data, this.state.town?.house ?? ''), this.state.player);
  }

  ready(house: string, everyYard = true): this {
    const there = atHouse(data, house);
    const { storm } = this.state.snow;
    ready(this.state, there, new SnowField(there, storm), new CarSnow(there, storm), everyYard);
    return this;
  }

  run(seconds: number, input: Partial<Input> = {}): this {
    for (let t = 0; t < seconds; t += 1 / 60) {
      const { yaw, pitch } = this.state.player;
      step(this.state, { ...IDLE, yaw, pitch, ...input }, 1 / 60 + 1e-6, this.data);
      const to = crossing(this.state, this.data);
      const over = to === null ? null : cross(this.state, to);
      if (!over) continue;
      this.data = over.data;
      this.been.push(over.to);
    }
    return this;
  }

  /** Walks straight there, and gives up after a while. Says how long it took. */
  to(x: number, z: number, most = 60): number {
    let t = 0;
    for (; t < most; t += 1 / 30) {
      const place = placeOf(data, this.state.town?.house ?? '');
      const p = this.state.player;
      const goal = toYard(place, { x, z });
      const [dx, dz] = [goal.x - p.x, goal.z - p.z];
      if (Math.hypot(dx, dz) < 0.25) break;
      this.run(1 / 30, { yaw: Math.atan2(dx, -dz), moveZ: 1 });
    }
    return t;
  }
}

/** Looking east in the town, whichever yard they're in. */
const east = (w: Walker): Partial<Input> => {
  const place = placeOf(data, w.state.town?.house ?? '');
  const [a, b] = [0, 1].map((x) => toYard(place, { x, z: 0 })) as [
    { x: number; z: number },
    { x: number; z: number },
  ];
  return { yaw: Math.atan2(b.x - a.x, a.z - b.z), pitch: -0.6 };
};

describe('walking through the town', () => {
  it('goes from the town hall over the road and in at the gate across from it', () => {
    const w = new Walker('hall').ready('brick');
    const gate = toTown(placeOf(data, 'brick'), { x: 0, z: 8.6 });
    // Out over the bank, across the road, and over the one on the other side.
    const took = w.to(gate.x, gate.z);
    expect(Math.hypot(w.at.x - gate.x, w.at.z - gate.z)).toBeLessThan(0.3);
    expect(w.been).toEqual(['brick']);
    expect(took).toBeLessThan(25);
  });

  it('goes past every house on the main street, and all the way up to the bar', () => {
    const w = new Walker('brick').ready('hall').ready('short').ready('steps').ready('shed');
    w.to(-8.3, -14, 30);
    expect(w.to(-8.3, -100, 60)).toBeLessThan(45);
    expect(w.been).toEqual(['short', 'shed']);
    // Off the end of the last yard they're still in that one, and the next is a long way off.
    expect(w.state.town?.house).toBe('shed');
    expect(yardsNear(w.state, w.data)[0]?.m).toBeGreaterThan(40);
    w.to(0, -126, 40);
    expect(w.to(-8.6, -154.5, 60)).toBeLessThan(50);
    // And not in through the front of it.
    w.to(-20, -154.5, 5);
    expect(w.at.x).toBeGreaterThan(-9.5);
  });

  it('goes next door by walking sideways along the sidewalk', () => {
    const w = new Walker('short').ready('brick');
    // Back out of the gate, and along.
    w.run(0.8, { moveZ: -1 }).run(9, { moveX: -1 });
    expect(w.been).toEqual(['brick']);
  });

  it('comes in facing the way they were going, with everything in the air still going its own way', () => {
    const w = new Walker('hall').ready('brick');
    w.to(1.4, -21);
    const { state } = w;
    const { player: p } = state;
    p.vx = 0;
    p.vz = 2;
    const body = { id: 9, kind: 'ball' as const, x: 1, y: 3, z: 14, vx: 1, vy: 0, vz: 4, r: 0.1 };
    const rest = { volume: 0, power: 0, wet: 0, broken: 0, packed: 0, ageS: 0, resting: false };
    state.bodies = [{ ...body, ...rest, fromX: 0, fromZ: 10 }];
    const was = placeOf(data, 'hall');
    const now = placeOf(data, 'brick');
    const before = { p: toTown(was, p), b: toTown(was, body), yaw: p.yaw };
    const next = toTown(was, { x: body.x + body.vx, z: body.z + body.vz });
    const over = cross(state, 'brick');
    const [b] = state.bodies;
    if (!over || !b) throw new Error('nobody went anywhere');
    expect(toTown(now, p).x).toBeCloseTo(before.p.x, 6);
    expect(toTown(now, p).z).toBeCloseTo(before.p.z, 6);
    expect(toTown(now, b).x).toBeCloseTo(before.b.x, 6);
    expect(toTown(now, { x: b.x + b.vx, z: b.z + b.vz }).x).toBeCloseTo(next.x, 6);
    expect(toTown(now, { x: b.x + b.vx, z: b.z + b.vz }).z).toBeCloseTo(next.z, 6);
    // From out of one gate to in at the other is half way round.
    expect(Math.cos(over.turn)).toBeCloseTo(-1, 6);
    expect(p.yaw - before.yaw).toBeCloseTo(over.turn, 6);
    expect(p.vz).toBeCloseTo(-2, 6);
  });

  it('leaves a yard just as it was, and finds it that way again', () => {
    const w = new Walker('hall').ready('brick');
    const { snow, job } = w.state;
    snow.wipe({ x: 0, z: 2, w: 1, d: 3 });
    job.liftedM3 = 0.4;
    w.to(-14, -27);
    expect(w.state.town?.house).toBe('brick');
    expect(w.state.snow).not.toBe(snow);
    expect(w.state.job).not.toBe(job);
    expect(w.state.town?.kept.get('hall')?.visited).toBe(true);
    // From over there they'd still stand on what's left of it.
    const seen = toYard(placeOf(data, 'brick'), toTown(placeOf(data, 'hall'), { x: 0, z: 2 }));
    expect(w.state.snow.heightAt(seen.x, seen.z)).toBeLessThan(0.02);
    w.to(9, -21);
    expect(w.state.town?.house).toBe('hall');
    expect(w.state.snow).toBe(snow);
    expect(w.state.job).toBe(job);
    expect(w.state.job.liftedM3).toBe(0.4);
  });

  it('waits at the edge until the next yard is ready', () => {
    const w = new Walker('hall');
    w.to(-3, -27);
    expect(crossing(w.state, w.data)).toBe('brick');
    expect(w.state.town?.house).toBe('hall');
    // There's still something to stand on out there.
    expect(w.state.player.y).toBeGreaterThanOrEqual(0);
    w.ready('brick').run(0.1);
    expect(w.state.town?.house).toBe('brick');
  });

  it('digs in every yard, and nowhere in between', () => {
    const w = new Walker('short').ready('brick', false);
    const scoop = (): number => {
      w.run(0.2).run(1.2, { main: true, pitch: -0.7 }).run(1.5, { pitch: -0.2 });
      return w.state.job.liftedM3;
    };
    expect(scoop()).toBeGreaterThan(0);
    // The strip between the two fences, where the pole is.
    const gate = toTown(placeOf(data, 'short'), { x: -3, z: 9.7 });
    w.to(gate.x, gate.z);
    w.to(gate.x, -92);
    const { events } = w.state;
    events.length = 0;
    w.run(0.5, { main: true, pitch: -0.7 });
    expect(events.some((e) => e.type === 'noYard')).toBe(true);
    expect(w.state.player.load).toBe(0);
  });

  it('goes on pushing or blowing from one yard into the next, with the button held', () => {
    for (const tool of ['pusher', 'blower'] as const) {
      const w = new Walker('single', 'powder').ready('hens');
      const place = placeOf(data, 'single');
      Object.assign(w.state.player, { shovel: tool }, toYard(place, { x: 72, z: 84 }));
      // Along the lawns, from this one over the line into that one.
      w.run(0.3, { ...east(w) }).run(16, { ...east(w), main: true, moveZ: 1 });
      expect(w.been, tool).toEqual(['hens']);
      expect(w.state.player.act.kind, tool).toBe(tool === 'pusher' ? 'shove' : 'blow');
      const spot = toYard(placeOf(data, 'hens'), { x: 78.6, z: 84 });
      expect(w.state.snow.depthAt(spot.x, spot.z), tool).toBeLessThan(0.1);
    }
  });

  it('brings the snowblower round with them into a yard that faces the other way', () => {
    const w = new Walker('hall').ready('brick');
    const { player: p } = w.state;
    p.shovel = 'blower';
    w.to(1.4, -21);
    p.blow.yaw = p.yaw;
    cross(w.state, 'brick');
    expect(Math.cos(p.blow.yaw - p.yaw)).toBeCloseTo(1, 6);
  });

  it('has only one job to sign for in a career, wherever they dig', () => {
    const w = new Walker('hall').ready('brick', false);
    w.to(-9, -27);
    expect(w.state.town?.house).toBe('brick');
    const { job, events } = w.state;
    expect(job.off).toBe(true);
    w.state.snow.wipe({ x: 0, z: 0, w: 25, d: 25 });
    w.run(1);
    expect(job.ready).toBe(false);
    events.length = 0;
    w.run(0.2, { board: true });
    expect(events.map((e) => e.type)).toContain('notMine');
    expect(w.state.player.board).toBe(false);
  });

  it('has no step in the snow where a yard meets the town', () => {
    for (const { house } of data.town.homes) {
      const at = atHouse(data, house);
      const snow = new SnowField(at);
      const place = placeOf(data, house);
      const halfX = -snow.xOf(0);
      for (const x of [-halfX, halfX])
        for (let z = snow.zOf(0) + 0.1; z < snow.endZ; z += 0.1) {
          const out = toTown(place, { x, z });
          const { deep, swept } = town.snow.at(data.snow, out.x, out.z);
          // Somebody left a scrap or two on the sidewalks, and there may be a fence by there.
          expect(Math.abs(snow.heightAt(x, z) - deep)).toBeLessThan(swept ? 0.05 : 0.2);
        }
    }
  });

  it('keeps them out of the houses and inside the town', () => {
    const { solids } = town;
    for (const o of [...data.town.others, ...data.town.landmarks]) {
      const west = o.side === 'west' ? -1 : 1;
      const street = data.town.streets.find((s) => s.id === o.street);
      if (street?.runs !== 'south') continue;
      const [x, z] = [street.at + west * o.frontM, o.at];
      const out = solids.keepOut(x + 0.1, z + 0.2, 0.3);
      const far = Math.max(Math.abs(out.x - x) - o.d / 2, Math.abs(out.z - z) - o.w / 2);
      expect(far).toBeGreaterThan(0.29);
    }
    const w = new Walker('single');
    w.to(64, 200, 60);
    expect(w.at.z).toBeLessThanOrEqual(data.town.walk.maxZ);
  });
});
