import { describe, expect, it } from 'vitest';
import { friendStart } from '../src/coop/beside';
import { type Pipe, type Plan, Together, type Why } from '../src/coop/together';
import { atHouse } from '../src/core/house';
import { Rng } from '../src/core/rng';
import { SnowField, TOSSED } from '../src/core/snowField';
import { type GameState, type Input, newGame } from '../src/core/state';
import { tick } from '../src/core/step';
import { stormOf } from '../src/core/storm';
import type { GameData } from '../src/data';
import { data } from './play';

const DT = data.timing.tickS;

/** A line between two games that takes its time. Quick messages can get lost or overtake each other. */
class Line {
  now = 0;
  readonly rng = new Rng('line');
  #going: { at: number; to: Side; bytes: Uint8Array; sure: boolean }[] = [];
  bytes = 0;

  constructor(
    readonly delayS = 0.05,
    readonly lost = 0,
  ) {}

  /** One end of it. */
  end(to: () => Side): Pipe {
    let last = 0;
    return {
      send: (sure, bytes) => {
        this.bytes += bytes.length;
        if (!sure && this.rng.next() < this.lost) return;
        let at = this.now + this.delayS * (0.7 + 0.6 * this.rng.next());
        if (sure) at = last = Math.max(last, at);
        this.#going.push({ at, to: to(), bytes: bytes.slice(), sure });
      },
      waiting: 0,
      close: () => undefined,
    };
  }

  cut(): void {
    this.#going = [];
  }

  deliver(): void {
    const due = this.#going.filter((m) => m.at <= this.now).sort((a, b) => a.at - b.at);
    this.#going = this.#going.filter((m) => m.at > this.now);
    for (const m of due) m.to.game.got(m.bytes, this.now);
  }
}

class Side {
  readonly game: Together;
  state!: GameState;
  data!: GameData;
  input!: Input;
  met = 0;
  readonly parted: Why[] = [];

  constructor(host: boolean) {
    this.game = new Together(host, 'one', data, {
      lay: (plan) => {
        this.lay(plan);
        return { state: this.state, data: this.data };
      },
      met: () => this.met++,
      parted: (why) => this.parted.push(why),
      deeds: () => undefined,
    });
  }

  lay({ house, storm, icy }: Plan): void {
    this.data = atHouse(data, house);
    const snow = new SnowField(this.data, stormOf(data, storm), true);
    snow.fall(stormOf(data, storm), icy);
    this.state = newGame(this.data, 'snow-day', snow);
    this.input = { ...this.state.last };
  }

  put(x: number, z: number): void {
    Object.assign(this.state.player, { x, z, y: this.state.snow.heightAt(x, z, true) });
  }
}

class Two {
  readonly host = new Side(true);
  readonly friend = new Side(false);

  constructor(
    readonly line: Line,
    readonly plan: Plan = { house: 'short', storm: 'fresh', icy: false },
  ) {
    this.host.lay(plan);
    this.host.game.begin(this.host.state, this.host.data, plan);
  }

  connect(): void {
    this.host.game.join(
      this.line.end(() => this.friend),
      this.line.now,
    );
    this.friend.game.join(
      this.line.end(() => this.host),
      this.line.now,
    );
  }

  run(seconds: number, act?: (t: number) => void): this {
    const n = Math.round(seconds / DT);
    for (let i = 0; i < n; i++) {
      this.line.now += DT;
      this.line.deliver();
      act?.(i * DT);
      for (const side of [this.host, this.friend]) {
        if (!side.game.playing && side === this.friend) {
          side.game.before(this.line.now);
          continue;
        }
        side.game.before(this.line.now);
        tick(side.state, side.input, side.data);
        side.game.after(side.state.events.splice(0));
      }
    }
    return this;
  }

  /** Hands off everything, till all that's under way has settled and got across. */
  rest(): this {
    for (const s of [this.host, this.friend])
      Object.assign(s.input, { main: false, second: false, moveX: 0, moveZ: 0 });
    return this.run(6);
  }

  /** How differently the snow lies in the two games: the most in any square (m), and in all (m³). */
  apart(): { mostM: number; allM3: number; squares: number } {
    const [a, b] = [this.host.state.snow, this.friend.state.snow];
    let [mostM, all, squares] = [0, 0, 0];
    a.amount.forEach((v, k) => {
      const d = Math.abs(v - (b.amount[k] as number));
      if (d > 0.0002) squares++;
      mostM = Math.max(mostM, d);
      all += d;
    });
    return { mostM, allM3: all * a.cell ** 2, squares };
  }
}

/** Somebody who shovels without much of a plan: a scoop here, a push there, a throw off to the side. */
function busy(side: Side, seed: string, box: { x: [number, number]; z: [number, number] }) {
  const rng = new Rng(seed);
  let next = 0;
  return (t: number): void => {
    if (t < next) return;
    const { input, state } = side;
    const p = state.player;
    if (input.main) {
      // Let go looking off to one side.
      input.yaw += rng.range(-1.5, 1.5);
      input.pitch = rng.range(-0.4, 0);
      input.main = false;
      input.moveZ = 0;
      next = t + 0.7;
      return;
    }
    if (rng.next() < 0.25) side.put(rng.range(...box.x), rng.range(...box.z));
    input.yaw = rng.range(-Math.PI, Math.PI);
    input.pitch = rng.range(-0.9, -0.5);
    if (rng.next() < 0.1) input.tool = true;
    else input.tool = false;
    input.main = !input.tool;
    input.moveZ = p.shovel === 'pusher' ? 1 : rng.range(0, 0.5);
    next = t + (input.tool ? 0.1 : rng.range(0.8, 2.2));
  };
}
/** By the front walk, where there's room for both of them. */
const BY_WALK = { x: [-3, 1] as [number, number], z: [1, 7] as [number, number] };

describe('two players in one yard', () => {
  it('lays the same yard, and shows each of them the other', () => {
    const two = new Two(new Line());
    two.connect();
    two.run(2);
    expect([two.host.met, two.friend.met]).toEqual([1, 1]);
    two.friend.put(1.5, 6);
    two.friend.input.yaw = 1;
    two.run(1);
    const seen = two.host.game.friend?.player;
    expect(seen?.x).toBeCloseTo(two.friend.state.player.x, 1);
    expect(seen?.z).toBeCloseTo(two.friend.state.player.z, 1);
    expect(seen?.yaw).toBeCloseTo(1, 1);
    expect(seen?.shovel).toBe('red');
    expect(two.apart().mostM).toBeLessThan(0.0002);
  });

  it('shows both of them the same bang, and the same hole after it', () => {
    const plan: Plan = { house: 'short', storm: 'fresh', icy: false, toys: true };
    const two = new Two(new Line(0.08), plan);
    two.connect();
    two.run(2);
    const { host, friend } = two;
    host.put(-3, 6);
    friend.put(-3, 1);
    host.state.tools = [...host.state.tools, 'firecracker'];
    Object.assign(host.input, { yaw: 0, pitch: -0.2, pick: 'firecracker' });
    const bangs: string[] = [];
    const hear = (): void => {
      for (const [who, side] of Object.entries({ host, friend }))
        for (const e of side.state.events)
          if (e.type === 'bang') bangs.push(`${who} ${String(e.theirs)}`);
    };
    // Listening in between the rules and what's sent, since that empties them.
    for (const side of [host, friend]) {
      const { game } = side;
      const after = game.after.bind(game);
      game.after = (events) => {
        side.state.events = events;
        hear();
        side.state.events = [];
        after(events);
      };
    }
    two.run(0.1);
    host.input.pick = null;
    two.run(0.8, () => (host.input.main = true));
    expect(friend.game.friend?.player).toMatchObject({ toy: 'firecracker' });
    expect(friend.game.friend?.player.lit).toBeGreaterThan(2);
    host.input.main = false;
    two.run(1);
    expect(friend.state.bodies).toMatchObject([{ toy: 'firecracker', theirs: true }]);
    two.rest();
    expect(bangs.sort()).toEqual(['friend true', 'host false']);
    expect(host.state.snow.churn.some((v) => v > 0)).toBe(true);
    expect(two.apart().mostM).toBeLessThan(0.003);
  });

  for (const [name, line] of [
    ['a good line', () => new Line(0.04)],
    ['a slow one that loses a third of the quick messages', () => new Line(0.4, 0.33)],
  ] as const)
    it(`keeps the snow the same while both of them dig in one spot, over ${name}`, () => {
      const two = new Two(line(), { house: 'short', storm: 'wet', icy: false });
      two.connect();
      two.run(3);
      const before = two.host.state.snow.total();
      const [a, b] = [busy(two.host, 'a', BY_WALK), busy(two.friend, 'b', BY_WALK)];
      two.run(60, (t) => {
        a(t);
        b(t);
      });
      two.rest();
      const { snow, player } = two.host.state;
      expect(two.apart().mostM).toBeLessThan(0.0002);
      for (const what of ['pack', 'churn', 'lumpy', 'pressed'] as const) {
        const [x, y] = [snow.squares[what], two.friend.state.snow.squares[what]];
        let most = 0;
        x.forEach((v, k) => (most = Math.max(most, Math.abs(v - (y[k] as number)))));
        expect(most, what).toBeLessThan(0.021);
      }
      // Whatever isn't on the ground is on a shovel, or has blown away: none of it has come from nowhere.
      expect(player.load).toBeGreaterThanOrEqual(0);
      expect(snow.total()).toBeLessThan(before * 1.002);
      expect(snow.total()).toBeGreaterThan(before * 0.9);
    });

  it('keeps a heap of packed snow the same, whichever of them tossed it there', () => {
    const two = new Two(new Line());
    two.connect();
    two.run(2);
    for (const side of [two.host, two.friend]) {
      const x = side === two.host ? -3 : 2;
      for (let i = 0; i < 4; i++) side.state.snow.add(x, 5, 0.2, 0.02, 0, 1);
      two.run(1);
    }
    two.rest();
    const [a, b] = [two.host.state.snow, two.friend.state.snow];
    // It's lumps that were thrown there, which don't hold together the way a pushed pile does.
    expect(a.squares.pressed).toContain(TOSSED);
    expect(b.squares.pressed).toEqual(a.squares.pressed);
    expect(two.apart().mostM).toBeLessThan(0.0002);
    expect([two.host.parted, two.friend.parted]).toEqual([[], []]);
  });

  /** Both of them at it for a while, then hands off. */
  const both = (two: Two, seconds: number, box = BY_WALK, seed = 'x'): void => {
    const [a, b] = [busy(two.host, `${seed}a`, box), busy(two.friend, `${seed}b`, box)];
    two.run(seconds, (t) => {
      a(t);
      b(t);
    });
    two.rest();
  };

  it('starts a friend where there is snow in reach, whichever yard it is', () => {
    /** The most they get on the shovel from where they start, without taking a step. */
    const scoops = (house: string, friend: boolean): number => {
      const side = new Side(!friend);
      side.lay({ house, storm: 'fresh', icy: false });
      const { state } = side;
      if (friend) {
        const { x, z } = state.player;
        const at = friendStart(state, side.data);
        expect(Math.hypot(at.x - x, at.z - z), house).toBeLessThan(2);
        side.put(at.x, at.z);
      }
      let most = 0;
      side.input.main = true;
      for (let i = 0; i < 2 / DT; i++) {
        tick(state, side.input, side.data);
        most = Math.max(most, state.player.load);
      }
      return most;
    };
    for (const { id } of data.houses)
      expect(scoops(id, true), id).toBeGreaterThan(scoops(id, false) / 2);
  });

  it('lets a friend go and come back, to the yard as it is by then', () => {
    const two = new Two(new Line());
    two.connect();
    two.run(2);
    both(two, 15);
    // The line goes dead in the middle of a scoop. The host plays on.
    two.friend.input.main = true;
    two.run(1);
    two.line.cut();
    two.friend.game.part('lost');
    two.host.game.part('lost');
    expect(two.host.state.friend).toBeNull();
    const alone = busy(two.host, 'alone', BY_WALK);
    two.run(15, alone);
    const lifted = two.host.state.job.helpedM3;
    expect(lifted).toBeGreaterThan(0);
    two.connect();
    two.run(3);
    expect(two.friend.met).toBe(2);
    two.rest();
    expect(two.apart().mostM).toBeLessThan(0.0002);
    expect(two.friend.state.job.workedS).toBeCloseTo(two.host.state.job.workedS, 0);
    both(two, 8, BY_WALK, 'y');
    expect(two.apart().mostM).toBeLessThan(0.0002);
    // What they did before they dropped out still counts.
    expect(two.host.state.job.helpedM3).toBeGreaterThanOrEqual(lifted);
  });

  it('sends the whole yard to a friend whose own came out differently', () => {
    const two = new Two(new Line());
    const lay = two.friend.lay.bind(two.friend);
    two.friend.lay = (plan) => {
      lay(plan);
      const { amount } = two.friend.state.snow;
      for (let k = 0; k < amount.length; k += 7) amount[k] = (amount[k] as number) * 1.1;
    };
    two.connect();
    two.run(3);
    expect(two.friend.met).toBe(1);
    expect(two.apart().mostM).toBeLessThan(0.0002);
  });

  it('keeps ice, salt and slush the same, and only melts it once', () => {
    const plan: Plan = { house: 'short', storm: 'fresh', icy: true };
    const two = new Two(new Line(), plan);
    const only = new Two(new Line(), plan);
    const { patch } = data.ice;
    const salting = (t: Two, side: Side, other: Side): void => {
      for (const s of [side, other]) {
        // The snow's off it already.
        s.state.snow.wipe({ x: patch.x, z: patch.z, w: patch.w + 1, d: patch.d + 1 });
        s.put(patch.x, patch.z + 1.4);
        Object.assign(s.input, { yaw: 0, pitch: -0.7 });
      }
      const p = side.state.player;
      Object.assign(p, { shovel: null, salting: true });
      side.input.main = true;
      t.run(4);
      side.input.main = false;
      t.run(12);
    };
    two.connect();
    two.run(3);
    salting(two, two.friend, two.host);
    two.rest();
    expect(two.apart().mostM).toBeLessThan(0.0002);
    expect(two.host.state.ice.left).toBeLessThan(0.95);
    expect(two.friend.state.ice.left).toBeCloseTo(two.host.state.ice.left, 2);
    // Alone, the same salt does the same.
    only.friend.lay(plan);
    salting(only, only.host, only.friend);
    only.rest();
    expect(two.host.state.ice.left).toBeCloseTo(only.host.state.ice.left, 1);
    // Now one of them chops at it, with the other watching.
    const { player } = two.host.state;
    Object.assign(player, { shovel: 'steel', salting: false });
    for (let i = 0; i < 6; i++) {
      two.host.input.second = true;
      two.run(1.2);
      two.host.input.second = false;
      two.run(0.2);
    }
    two.rest();
    const { ice } = two.host.state.snow;
    const theirs = two.friend.state.snow.ice;
    let most = 0;
    ice.forEach((v, k) => (most = Math.max(most, Math.abs(v - (theirs[k] as number)))));
    expect(most).toBeLessThan(0.0002);
    expect(two.apart().mostM).toBeLessThan(0.0002);
  });

  it('clears the car in both games when one of them brushes it', () => {
    const two = new Two(new Line(), { house: 'drive', storm: 'fresh', icy: false });
    two.connect();
    two.run(3);
    const { state, input } = two.friend;
    const { shape } = state.car;
    two.friend.put(shape.x + shape.halfW + 0.6, shape.z);
    Object.assign(state.player, { shovel: null, brush: true });
    const was = two.host.state.car.total();
    two.run(12, (t) => {
      input.main = true;
      input.yaw = -Math.PI / 2 + Math.sin(t * 3) * 0.7;
      input.pitch = -0.3 + Math.sin(t * 1.3) * 0.25;
    });
    two.rest();
    const [a, b] = [two.host.state.car, state.car];
    expect(a.total()).toBeLessThan(was * 0.95);
    let most = 0;
    a.amount.forEach((v, k) => (most = Math.max(most, Math.abs(v - (b.amount[k] as number)))));
    a.cling.forEach((v, k) => (most = Math.max(most, Math.abs(v - (b.cling[k] as number)) / 100)));
    expect(most).toBeLessThan(0.0002);
    expect(two.host.state.carShare).toBeCloseTo(state.carShare, 2);
    // What fell off it lies by the same car in both.
    expect(two.apart().mostM).toBeLessThan(0.0002);
  });

  it('finishes the job for both when either of them signs', () => {
    const two = new Two(new Line());
    two.connect();
    two.run(2);
    const { yard } = two.host.data;
    // Somebody's cleared nearly all of it.
    two.friend.state.snow.wipe({ ...yard.path, w: yard.path.w + 1, d: yard.path.d + 1 });
    two.friend.state.job.started = true;
    two.run(2);
    expect(two.host.state.job.ready).toBe(true);
    two.friend.input.sign = true;
    two.run(0.1);
    two.friend.input.sign = false;
    two.run(3);
    expect(two.friend.state.job.done).toBe(true);
    expect(two.host.state.job.done).toBe(true);
    two.rest();
    expect(two.apart().mostM).toBeLessThan(0.0002);
    // Somebody who comes later finds it finished, with nothing to celebrate.
    two.friend.game.part('lost');
    two.host.game.part('lost');
    two.connect();
    two.run(3);
    expect(two.friend.state.job.done).toBe(true);
    expect(two.friend.state.job.sweptS).toBeGreaterThan(0);
  });

  it('keeps the line up however long somebody stands about', () => {
    const two = new Two(new Line());
    two.connect();
    two.run(1);
    // A quarter of an hour without touching a tool.
    two.host.state.player.act.s = 2000;
    two.run(5);
    expect(two.friend.parted).toEqual([]);
    expect(two.friend.game.friend).not.toBeNull();
  });

  it("leaves salt working in a yard that they've gone on from", () => {
    const two = new Two(new Line());
    two.connect();
    two.run(1);
    const { snow } = two.friend.state;
    expect(snow.melts).toBe(false);
    const next: Plan = { house: 'steps', storm: 'fresh', icy: false };
    two.host.lay(next);
    two.host.game.begin(two.host.state, two.host.data, next);
    two.run(1);
    expect(two.friend.state.snow).not.toBe(snow);
    expect(snow).toMatchObject({ melts: true, heard: null });
  });

  it('goes on together to the next yard', () => {
    const two = new Two(new Line());
    two.connect();
    two.run(2);
    both(two, 6);
    const next: Plan = { house: 'single', storm: 'powder', icy: false };
    two.host.lay(next);
    two.host.game.begin(two.host.state, two.host.data, next);
    two.run(3);
    expect(two.friend.met).toBe(2);
    expect(two.friend.state.snow.storm.id).toBe('powder');
    const { path } = two.host.data.yard;
    both(two, 10, { x: [path.x - 1.5, path.x + 1.5], z: [path.z - 1, path.z + 1] });
    expect(two.apart().mostM).toBeLessThan(0.0002);
  });

  it('shows a throw in the other game, and drops the snow only once', () => {
    const two = new Two(new Line());
    two.connect();
    two.run(2);
    two.friend.input.pitch = -0.7;
    two.friend.input.main = true;
    two.run(1.6);
    expect(two.friend.state.player.load).toBeGreaterThan(0.001);
    expect(two.host.game.friend?.player.act.kind).toMatch(/dig|lift|none/);
    two.friend.input.pitch = -0.2;
    two.friend.input.main = false;
    let seen = 0;
    two.run(1.5, () => {
      seen = Math.max(seen, two.host.state.bodies.filter((b) => b.theirs).length);
    });
    expect(seen).toBeGreaterThan(0);
    two.rest();
    expect(two.host.state.bodies).toHaveLength(0);
    expect(two.apart().mostM).toBeLessThan(0.0002);
  });

  it('says so when the host goes, or when nothing has been heard for a while', () => {
    const two = new Two(new Line());
    two.connect();
    two.run(2);
    two.host.game.leave('ended');
    two.run(0.5);
    expect(two.friend.parted).toEqual(['ended']);
    two.connect();
    two.run(2);
    two.line.cut();
    const { coop } = data;
    // Whatever the friend says from here on goes nowhere.
    two.friend.game.got = () => undefined;
    two.host.game.got = () => undefined;
    two.run(coop.quietS + 1);
    expect(two.friend.game.quiet).toBe('quiet');
    two.run(coop.goneS);
    expect(two.friend.parted).toEqual(['ended', 'lost']);
    expect(two.host.parted.at(-1)).toBe('lost');
  });

  it('keeps out another build, and throws away what makes no sense', () => {
    const two = new Two(new Line());
    const other = new Together(false, 'two', data, {
      lay: () => {
        throw new Error('Never gets that far');
      },
      met: () => undefined,
      parted: (why) => gone.push(why),
      deeds: () => undefined,
    });
    const gone: Why[] = [];
    (two.friend as { game: Together }).game = other;
    two.connect();
    two.run(1);
    expect(gone).toEqual(['old']);

    const safe = new Two(new Line());
    safe.connect();
    safe.run(2);
    const was = safe.host.state.snow.total();
    const rng = new Rng('junk');
    const text = new TextEncoder();
    const junk = [
      new Uint8Array(0),
      Uint8Array.of(1),
      Uint8Array.of(1, 1, 0, 200, 200, 200, 200, 200, 200),
      Uint8Array.of(1, 1, 1, 1, 1, 0, 0),
      Uint8Array.of(2, 1, 2, 3),
      Uint8Array.of(3, ...text.encode('{"t":"job","epoch":1,"workedS":"x"}')),
      Uint8Array.of(4, 1, 0, 0, 192, 127),
      Uint8Array.of(5, ...text.encode('[{"type":"cleared"}]')),
      ...Array.from({ length: 10 }, () =>
        Uint8Array.from({ length: 40 }, () => Math.floor(rng.range(0, 256))),
      ),
    ];
    for (const j of junk)
      expect(() => {
        safe.host.game.got(j, safe.line.now);
      }).not.toThrow();
    expect(safe.host.state.job.done).toBe(false);
    expect(safe.host.state.snow.total()).toBeCloseTo(was, 6);
    // Enough of it, and that's not the game on the other end.
    for (let i = 0; i < 10; i++) for (const j of junk) safe.host.game.got(j, safe.line.now);
    expect(safe.host.parted).toEqual(['lost']);
  });
});
