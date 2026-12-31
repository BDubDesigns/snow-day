import { describe, expect, it } from 'vitest';
import { readRow, rowOf } from '../src/coop/moves';
import type { GameEvent } from '../src/core/events';
import { stepUp } from '../src/core/hop';
import { atHouse } from '../src/core/house';
import { letOut, townOf } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { Solids } from '../src/core/solids';
import { type GameState, IDLE, type Input, newGame } from '../src/core/state';
import { step } from '../src/core/step';
import { onTheFloor } from '../src/core/store';
import { stormOf } from '../src/core/storm';
import { placeOf, toTown, toYard } from '../src/core/town';
import { standIn, walkAbout } from '../src/core/walkabout';
import { pushOut, solidBoxes } from '../src/core/world';
import { game, Script } from './play';

const DT = game.timing.tickS;
const { hop, bounce, climbM, radiusM } = game.player;
const manor = atHouse(game, 'manor');
const found = manor.yard.trampoline;
if (!found) throw new Error('Nobody has a trampoline');
const mat = found;

/** Everything that happens in a while, a tick at a time. */
function watch(s: Script, seconds: number, change: Partial<Input>, each?: () => void): GameEvent[] {
  const all: GameEvent[] = [];
  s.input = { ...s.input, ...change };
  for (let t = 0; t < seconds; t += DT) {
    s.run(DT);
    all.push(...s.state.events.splice(0));
    each?.();
  }
  return all;
}

const count = (events: GameEvent[], type: string): number =>
  events.filter((e) => e.type === type).length;

const within = (
  p: { x: number; z: number },
  b: { x: number; z: number; w: number; d: number },
): boolean => Math.abs(p.x - b.x) < b.w / 2 && Math.abs(p.z - b.z) < b.d / 2;

describe('a hop', () => {
  it('goes up a foot or so and comes down again in about half a second', () => {
    const s = new Script('hop').give(null);
    s.state.snow.wipe({ x: 0, z: 8, w: 6, d: 6 });
    s.put(0, 8);
    let [top, air] = [0, 0];
    const did = watch(s, 1, { jump: true }, () => {
      const { up, hop: h } = s.state.player;
      top = Math.max(top, up);
      if (h.at === 'air') air += DT;
    });
    expect(top).toBeGreaterThan(0.3);
    expect(top).toBeLessThan(0.48);
    expect(air).toBeGreaterThan(0.45);
    expect(air).toBeLessThan(0.7);
    // Held down, it's still only the one.
    expect(count(did, 'hop')).toBe(1);
    expect(count(did, 'landed')).toBe(1);
    s.run(1, { jump: false });
    expect(Math.abs(s.state.player.up)).toBeLessThan(0.001);
  });

  it('does nothing with whatever is in their hands till they are down', () => {
    for (const tool of ['red', 'steel', 'pusher'] as const) {
      const s = new Script('hands').give(tool);
      s.put(0, 8, 0, -0.6);
      const total = s.state.snow.total();
      s.run(0.05, { jump: true });
      const busy: string[] = [];
      const air = (): boolean => s.state.player.hop.at === 'air';
      while (air()) {
        s.run(DT, { main: true });
        if (air() && s.state.player.act.kind !== 'none') busy.push(s.state.player.act.kind);
      }
      expect(busy).toEqual([]);
      expect(s.state.snow.total()).toBeCloseTo(total, 6);
      // And the press is still good once they are.
      s.run(0.6);
      expect(s.state.player.act.kind).not.toBe('none');
    }
  });

  it('waits for a scoop to finish, and never spills or throws what is on the shovel', () => {
    const s = new Script('load').give('red');
    s.put(0, 8, 0, -0.7).run(0.4, { main: true });
    expect(s.state.player.act.kind).toBe('dig');
    s.run(0.2, { jump: true });
    expect(s.state.player.hop.at).toBe('ground');
    s.run(1.6, { jump: false });
    const { load } = s.state.player;
    expect(load).toBeGreaterThan(0.005);
    s.run(0.1, { jump: true });
    expect(s.state.player.hop.at).toBe('air');
    // Let go of up there, it's thrown when they land.
    s.run(0.2, { main: false });
    expect(s.state.player.load).toBe(load);
    s.run(1.2, { jump: false });
    expect(s.state.player.load).toBe(0);
  });

  it('is not for somebody pushing a snowblower about', () => {
    const s = new Script('blower').give('blower');
    s.put(0, 8);
    expect(count(watch(s, 0.5, { jump: true }), 'hop')).toBe(0);
  });

  it('leaves the snow as fair as walking does', () => {
    const go = (jump: boolean): { share: number; total: number } => {
      const s = new Script('fair').give('red');
      const { path } = s.data.yard;
      s.put(path.x, path.z + path.d / 2 - 0.4);
      for (let i = 0; i < 12; i++) {
        s.run(0.3, { moveZ: 1, jump });
        s.run(0.3, { jump: false });
      }
      return { share: s.state.job.share, total: s.state.snow.total() };
    };
    const [walked, hopped] = [go(false), go(true)];
    expect(hopped.total).toBeCloseTo(walked.total, 4);
    expect(hopped.share).toBeLessThanOrEqual(walked.share + 0.002);
  });

  it('gets nobody into or on top of anything solid, in any yard', () => {
    for (const { id } of game.houses) {
      const at = atHouse(game, id);
      const s = new Script(id, at).give('red');
      for (const b of solidBoxes(at))
        for (const [x, z, yaw] of [
          [b.x, b.z + b.d / 2 + 0.9, 0],
          [b.x, b.z - b.d / 2 - 0.9, Math.PI],
          [b.x - b.w / 2 - 0.9, b.z, Math.PI / 2],
          [b.x + b.w / 2 + 0.9, b.z, -Math.PI / 2],
        ] as const) {
          const p = s.state.player;
          const start = pushOut(s.state, at, x, z, radiusM);
          // A garage's own back wall is up against the house, so there's no standing there.
          if (solidBoxes(at).some((o) => within(start, o))) continue;
          s.put(start.x, start.z, yaw);
          for (let i = 0; i < 4; i++) {
            s.run(0.25, { moveZ: 1, run: true, jump: true }).run(0.25, { jump: false });
            const kept = pushOut(s.state, at, p.x, p.z, radiusM);
            expect(Math.hypot(kept.x - p.x, kept.z - p.z), `${id} ${b.on}`).toBeLessThan(0.02);
            expect(within(p, b), `${id} ${b.on}`).toBe(false);
          }
        }
    }
  }, 60_000);

  it('gets nobody up a wall of snow that is too tall to walk up', () => {
    const s = new Script('wall').give('red');
    s.put(0, 8);
    const z = 6.6;
    for (let x = -2.4; x <= 2.4; x += 0.1) s.state.snow.add(x, z, 0.14, 0.16);
    s.run(1);
    const walked = new Script('wall').give('red');
    walked.put(0, 8);
    for (let x = -2.4; x <= 2.4; x += 0.1) walked.state.snow.add(x, z, 0.14, 0.16);
    walked.run(1);
    walked.run(4, { moveZ: 1 });
    for (let i = 0; i < 8; i++) s.run(0.25, { moveZ: 1, jump: true }).run(0.25, { jump: false });
    // Whatever they could do on foot, and no more.
    expect(s.state.player.z).toBeGreaterThan(walked.state.player.z - 0.35);
  });
});

/** Out in the town on foot, with the drift still across the way in to the loop. */
class Outside {
  readonly state: GameState;
  readonly at = atHouse(game, 'drive');

  constructor(solids: Solids) {
    this.state = newGame(this.at, 'gate', new SnowField(this.at, stormOf(this.at)));
    letOut(this.state, this.at, townOf(game, 'loop', solids));
  }

  put(x: number, z: number): void {
    const to = toYard(placeOf(game, 'drive'), { x, z });
    const y = this.state.snow.heightAt(to.x, to.z, true);
    Object.assign(this.state.player, { ...to, y, vx: 0, vz: 0 });
  }

  get spot(): { x: number; z: number } {
    return toTown(placeOf(game, 'drive'), this.state.player);
  }

  /** Runs at somewhere, hopping all the way. */
  hopTo(x: number, z: number, seconds: number): void {
    for (let t = 0; t < seconds; t += DT) {
      const goal = toYard(placeOf(game, 'drive'), { x, z });
      const { x: px, z: pz } = this.state.player;
      const yaw = Math.atan2(goal.x - px, pz - goal.z);
      const jump = Math.floor(t / 0.1) % 2 === 0;
      step(this.state, { ...IDLE, yaw, moveZ: 1, run: true, jump }, DT + 1e-6, this.at);
    }
  }
}

describe('hopping at the way in to the loop', () => {
  it('gets nobody past the drift, or over the hedge and the fence beside it', () => {
    const drift = game.town.closed.find((p) => p.gives);
    const [grounds] = game.town.grounds;
    if (!drift || !grounds) throw new Error('Nothing is shut off');
    const on = new Outside(new Solids(game));
    const inside = grounds.z - grounds.d / 2 + 2;
    const before = drift.z - drift.d / 2 - 4;
    for (const x of [drift.x, drift.x - 2.5, drift.x + 2.5, grounds.x - 30, grounds.x + 25]) {
      on.put(x, before);
      on.hopTo(x, inside + 20, 7);
      expect(on.spot.z, String(x)).toBeLessThan(inside);
    }
  });
});

describe('hopping indoors', () => {
  it('stays inside the walls and out of the shelves, and only the door lets them out', () => {
    const { store } = game;
    const s = standIn(store.start);
    let top = 0;
    const floor = { room: store.room, door: store.door, solids: onTheFloor(game) };
    for (let i = 0; i < 60 * 40; i++) {
      const jump = Math.floor(i / 5) % 2 === 0;
      const yaw = Math.PI * 2 * ((i / 60 / 4.7) % 1);
      const turn = s.z > store.room.d / 2 - 1.5 ? 0 : yaw;
      walkAbout(s, { ...IDLE, yaw: turn, moveZ: 1, run: true, jump }, DT, game, floor);
      top = Math.max(top, s.up);
      expect(Math.abs(s.x)).toBeLessThan(store.room.w / 2);
      expect(Math.abs(s.z)).toBeLessThan(store.room.d / 2);
      for (const b of floor.solids) expect(within(s, b)).toBe(false);
    }
    expect(s.out).toBe(false);
    expect(top).toBeCloseTo(hop.upMps ** 2 / (2 * hop.gravity), 1);
  });
});

/** Somebody at the manor, with the trampoline as it was left. */
const visitor = (tool: 'red' | 'steel' | null = 'red', storm = 'fresh'): Script => {
  const s = new Script('mat', manor).give(tool);
  s.state.snow = new SnowField(manor, stormOf(manor, storm));
  return s;
};
const swept = (s: Script): Script => {
  s.state.snow.liftRound(mat.x, mat.z, mat.r, 1);
  return s;
};
const clear = (s: Script): number => s.state.snow.clearRound(mat.x, mat.z, mat.matR, bounce.thinM);

/**
 * Digs it out the way somebody would who's up on it: whatever's deepest, thrown off over the nearest side. Says how
 * many goes that took, and how long.
 */
function digOut(s: Script, most = 80): { goes: number; seconds: number } {
  const { snow, player: p } = s.state;
  let [goes, seconds] = [0, 0];
  const run = (t: number, change: Partial<Input>): void => {
    s.run(t, change);
    seconds += t;
  };
  while (clear(s) < bounce.clearShare && goes < most) {
    let [bx, bz, deepest] = [0, 0, 0];
    for (let x = -1.05; x <= 1.05; x += 0.15)
      for (let z = -1.05; z <= 1.05; z += 0.15) {
        if (Math.hypot(x, z) > 1.05) continue;
        const deep = [0, 0.1, -0.1].reduce((n, o) => n + snow.depthAt(mat.x + x + o, mat.z + z), 0);
        if (deep > deepest) [bx, bz, deepest] = [x, z, deep];
      }
    const out = Math.atan2(bx, bz) + (goes % 7 === 6 ? 0.6 : 0);
    const stand = {
      x: mat.x + bx - Math.sin(out) * 1.05,
      z: mat.z + bz - Math.cos(out) * 1.05,
    };
    for (let i = 0; i < 120; i++) {
      const [dx, dz] = [stand.x - p.x, stand.z - p.z];
      const far = Math.hypot(dx, dz);
      if (far < 0.1) break;
      const yaw = Math.atan2(dx, -dz);
      run(DT, { yaw, pitch: -0.6, moveZ: Math.min(1, far * 3), main: false });
    }
    run(0.1, { moveZ: 0 });
    s.face(mat.x + bx, snow.heightAt(mat.x + bx, mat.z + bz), mat.z + bz);
    run(1, { main: true });
    s.face(mat.x + Math.sin(out) * 3.6, 0.4, mat.z + Math.cos(out) * 3.6);
    run(0.25, {});
    run(0.45, { main: false });
    goes++;
  }
  return { goes, seconds };
}

describe('the trampoline', () => {
  it('starts out under the snow, whatever fell, with one side of it showing', () => {
    for (const storm of game.storms) {
      const { state } = visitor('red', storm.id);
      const { snow } = state;
      expect(snow.clearRound(mat.x, mat.z, mat.matR, bounce.thinM), storm.id).toBe(0);
      const at = (dx: number, dz: number): number => snow.heightAt(mat.x + dx, mat.z + dz);
      expect(at(0, 0)).toBeGreaterThan(mat.h + 0.08);
      expect(at(1.6, 0.2)).toBeGreaterThan(mat.h - 0.1);
      expect(at(-1.65, 0.3)).toBeLessThan(mat.h - 0.03);
    }
  });

  it('is on the lawn, clear of the drive and everything they have to clear', () => {
    const { path, legs, blocks, posts, walk } = manor.yard;
    const all = mat.r + mat.driftM;
    for (const b of [path, ...legs]) {
      const [dx, dz] = [Math.abs(mat.x - b.x) - b.w / 2, Math.abs(mat.z - b.z) - b.d / 2];
      expect(Math.hypot(Math.max(0, dx), Math.max(0, dz))).toBeGreaterThan(all);
    }
    for (const b of blocks) {
      const [dx, dz] = [Math.abs(mat.x - b.x) - b.w / 2, Math.abs(mat.z - b.z) - b.d / 2];
      // Room to walk all the way round it.
      expect(Math.hypot(Math.max(0, dx), Math.max(0, dz))).toBeGreaterThan(mat.r + radiusM * 2);
    }
    for (const p of posts)
      expect(Math.hypot(mat.x - p.x, mat.z - p.z)).toBeGreaterThan(mat.r + p.r + radiusM * 2);
    expect(mat.x + mat.r).toBeLessThan(walk.maxX);
    expect(mat.z + mat.r).toBeLessThan(walk.maxZ);
  });

  it('digs out with the first shovel in a minute or so, by the same rules as any other snow', () => {
    for (const [tool, storm] of [
      ['red', 'fresh'],
      ['steel', 'deep'],
    ] as const) {
      const s = visitor(tool, storm);
      s.put(mat.x - 1, mat.z);
      const total = s.state.snow.total();
      const { goes, seconds } = digOut(s);
      expect(clear(s)).toBeGreaterThanOrEqual(bounce.clearShare);
      expect(goes).toBeGreaterThan(8);
      expect(seconds).toBeLessThan(90);
      s.run(2, { main: false });
      // It's only been moved.
      expect(s.state.snow.total()).toBeCloseTo(total, 1);
      // None of that was the job.
      expect(s.state.job.share).toBeLessThan(0.01);
    }
  }, 30_000);

  it('only thuds with snow on it, and springs once it is clear', () => {
    const s = visitor();
    s.put(mat.x, mat.z).run(0.5);
    const thuds = watch(s, 3, { jump: true });
    const soft = thuds.filter((e) => e.type === 'bounce');
    expect(soft.length).toBeGreaterThan(0);
    expect(soft.every((e) => e.muffled)).toBe(true);
    swept(s).run(1, { jump: false });
    s.state.events.length = 0;
    const springy = watch(s, 6, { jump: true }).filter((e) => e.type === 'bounce');
    expect(springy.length).toBeGreaterThan(3);
    expect(springy.some((e) => e.muffled)).toBe(false);
  });

  it('goes higher for as long as the button is down, up to a height, and dies away without it', () => {
    const s = swept(visitor());
    s.put(mat.x, mat.z).run(0.5);
    const tops: number[] = [];
    let top = 0;
    let low = 0;
    const each = (): void => {
      const { up, hop: h } = s.state.player;
      top = Math.max(top, up);
      low = Math.min(low, up);
      if (h.at !== 'mat' || top === 0) return;
      tops.push(top);
      top = 0;
    };
    watch(s, 14, { jump: true }, each);
    for (let i = 1; i < 5; i++) expect(tops[i]).toBeGreaterThan((tops[i - 1] ?? 0) + 0.05);
    const most = bounce.mostMps ** 2 / (2 * hop.gravity);
    expect(Math.max(...tops)).toBeLessThan(most * 1.08);
    expect(Math.max(...tops)).toBeGreaterThan(most * 0.9);
    // The mat never gives as far as the ground.
    expect(low).toBeGreaterThan(-mat.h + 0.1);
    watch(s, 5, { jump: false }, each);
    expect(s.state.player.hop.at).toBe('ground');
    expect(s.state.player.up).toBeCloseTo(-bounce.standsM, 2);
  });

  it('never jolts: their eyes move smoothly the whole way, however it is played', () => {
    const s = swept(visitor());
    s.put(mat.x, mat.z).run(0.5);
    const eye = (): number => s.state.player.y + s.state.player.up;
    let [was, mps, worst, most] = [eye(), 0, 0, 0];
    const each = (): void => {
      const now = (eye() - was) / DT;
      worst = Math.max(worst, Math.abs(now - mps));
      most = Math.max(most, Math.abs(now));
      [was, mps] = [eye(), now];
    };
    for (let i = 0; i < 40; i++) {
      watch(s, 0.13 + (i % 5) * 0.09, { jump: true }, each);
      watch(s, 0.07 + (i % 7) * 0.06, { jump: false }, each);
    }
    expect(most).toBeLessThan(bounce.mostMps * 1.06);
    // Setting off is as sudden as it ever gets: coming down in the mat is gentler than that.
    expect(worst).toBeLessThan(bounce.firstMps + 0.2);
  });

  it('shakes the last of the snow off itself, and loses none of it', () => {
    const s = visitor();
    s.state.snow.liftRound(mat.x, mat.z, 1.08, 1);
    expect(clear(s)).toBeLessThan(0.9);
    const total = s.state.snow.total();
    s.put(mat.x, mat.z).run(0.3);
    watch(s, 8, { jump: true });
    expect(clear(s)).toBeGreaterThan(0.95);
    expect(s.state.snow.total()).toBeCloseTo(total, 2);
  });

  it('can be hopped up on once it is dug out, and walked round, but not walked in under', () => {
    const dugAway = (): Script => {
      const s = swept(visitor());
      s.state.snow.wipe({ x: mat.x, z: mat.z, w: 7, d: 7 });
      return s.put(mat.x - 2.6, mat.z);
    };
    const yaw = Math.PI / 2;
    const s = dugAway();
    s.run(3, { yaw, moveZ: 1, run: true });
    const { player: p } = s.state;
    expect(Math.hypot(p.x - mat.x, p.z - mat.z)).toBeGreaterThan(mat.r);
    expect(p.y).toBeLessThan(0.1);
    s.run(0.3, { jump: true }).run(0.5, { jump: false });
    expect(Math.hypot(p.x - mat.x, p.z - mat.z)).toBeLessThan(mat.r);
    expect(p.y).toBeCloseTo(mat.h, 1);
    // At a slant they slide round the side of it.
    const round = dugAway();
    round.put(mat.x - 2.6, mat.z - 0.6).run(3, { yaw, moveZ: 1 });
    expect(round.state.player.x).toBeGreaterThan(mat.x + 1);
    expect(round.state.player.y).toBeLessThan(0.1);
    // Straight up, there's nothing there to get up on.
    expect(stepUp(round.state, manor, { x: 0, z: 9 })).toBeNull();
    expect(mat.h).toBeGreaterThan(climbM);
  });

  it('is in the way of anything on wheels, and of nobody on foot', () => {
    const solids = new Solids(game);
    const at = toTown(placeOf(game, 'manor'), mat);
    const truck = solids.keepOut(at.x + 0.3, at.z, 0.5);
    expect(Math.hypot(truck.x - at.x, truck.z - at.z)).toBeGreaterThan(mat.r + 0.45);
    expect(solids.keepOut(at.x + 0.3, at.z, radiusM, undefined, false, true)).toEqual({
      x: at.x + 0.3,
      z: at.z,
    });
  });

  it('shows the other player how high they are, and what sort of landing it was', () => {
    const s = swept(visitor());
    s.put(mat.x, mat.z).run(0.3);
    s.run(0.3, { jump: true });
    const { player } = s.state;
    expect(player.up).toBeGreaterThan(0.2);
    const seen = readRow(new Uint8Array(rowOf(player).buffer));
    if (!seen) throw new Error('Nothing came across');
    expect(seen.some((v) => Math.abs(v - player.up) < 0.01)).toBe(true);
  });
});

describe('with everything they own', () => {
  it('signing off in a panel still counts with their feet off the ground', () => {
    const s = new Script('sign').give('red');
    s.put(0, 8).run(0.1, { jump: true });
    s.state.job.ready = true;
    s.run(DT, { sign: true });
    expect(s.state.player.hop.at).toBe('air');
    expect(s.state.job.done).toBe(true);
  });

  it('a tool picked in the air is in their hands when they land', () => {
    const s = new Script('pick').give('red');
    s.put(0, 8).run(0.1, { jump: true });
    s.run(0.05, { pick: 'brush' }).run(0.05, { pick: null });
    expect(s.state.player.brush).toBe(false);
    s.run(1, { jump: false });
    expect(s.state.player.brush).toBe(true);
  });
});
