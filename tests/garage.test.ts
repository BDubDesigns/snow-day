import { describe, expect, it } from 'vitest';
import { inHand } from '../src/core/belt';
import {
  asLoaded,
  buy,
  buyAndLoad,
  buyRide,
  type Career,
  careerJob,
  fromSave,
  justBought,
  newCareer,
  type Offer,
  offers,
  questOn,
  rideFor,
  sleep,
  takeRide,
  toSave,
} from '../src/core/career';
import {
  backOf,
  backUp,
  callsFor,
  extrasFor,
  comeBackWith,
  drives,
  leftHome,
  loadFor,
  needsFor,
  packs,
  repack,
  ridesOf,
  stepGarage,
  stow,
  toStow,
  wakeUp,
} from '../src/core/garage';
import { buttonsFor } from '../src/core/buttons';
import { rideOf, standing } from '../src/core/drive';
import type { GameEvent } from '../src/core/events';
import { atHouse } from '../src/core/house';
import { stopAt } from '../src/core/places';
import { letOut, townOf } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { type GameState, IDLE, type Input, newGame } from '../src/core/state';
import { tick } from '../src/core/step';
import { comeOut, isUp, rollHome, shutDoor, type StoreDoor } from '../src/core/storeDoor';
import { lotAt, toTown, toYard } from '../src/core/town';
import type { GameData, ToolId } from '../src/data';
import { greet } from '../src/view/garage/greet';
import { game as data, morning } from './play';

const start = newCareer(data);
const { car, truck } = data.garage.holds;
const all: ToolId[] = ['red', 'pusher', 'steel', 'brush', 'salt'];
const owner = morning(start, { day: 3, tools: all, load: ['pusher', 'steel', 'brush'] });
const trucker: Career = { ...owner, rides: ['truck'] };
const from = (c: Career, id: string): Offer => {
  const found = offers(data, c).find((o) => o.neighbor.id === id);
  if (!found) throw new Error(`${id} isn't calling`);
  return found;
};
const loaded = (c: Career, tool: ToolId): readonly ToolId[] | string => {
  const next = stow(data, c, tool);
  return typeof next === 'string' ? next : next.load;
};

describe('what goes along', () => {
  it('starts out with the shovel in the trunk of the little car', () => {
    expect(drives(data, start)).toBe('car');
    expect(start.load).toEqual(['red']);
    expect(backOf(data, start)).toBe(car);
  });

  it('is whatever they load, for as long as there is room', () => {
    expect(owner.load).toHaveLength(car.room);
    expect(loaded(owner, 'salt')).toBe('full');
    const less = { ...owner, load: ['pusher', 'steel'] as ToolId[] };
    expect(loaded(owner, 'brush')).toEqual(['pusher', 'steel']);
    expect(loaded(less, 'salt')).toEqual(['pusher', 'steel', 'salt']);
  });

  it('always has a shovel in it that lifts', () => {
    expect(loaded(start, 'red')).toBe('onlyShovel');
    expect(loaded(owner, 'steel')).toBe('onlyShovel');
  });

  it('has only ever the one: loading the other hangs that one up, in the car or the truck', () => {
    expect(loaded(owner, 'red')).toEqual(['red', 'pusher', 'brush']);
    const lone: Career = { ...trucker, load: ['steel'] };
    expect(loaded(lone, 'red')).toEqual(['red']);
    expect(loaded({ ...lone, load: ['red'] }, 'steel')).toEqual(['steel']);
    for (const c of [owner, trucker])
      for (const had of ['red', 'steel'] as const) {
        // Whichever they've picked, it's that one that's called for, and nothing packs them both.
        const picked: Career = { ...c, load: [had] };
        const load = loadFor(data, picked, null);
        expect(load.filter((t) => data.garage.lifts.includes(t))).toEqual([had]);
        for (const o of offers(data, picked))
          if (!o.neighbor.route) expect(needsFor(data, picked, o)[0]).toBe(had);
      }
    expect(packs(data, trucker, ['red', 'steel'])).toBe(false);
  });

  it('is everything they own, once they have the truck', () => {
    expect(truck.room).toBeGreaterThanOrEqual(Object.keys(data.tools.shovels).length + 2);
    const bought = buyRide(data, { ...owner, money: 5000 }, 'truck') as Career;
    // But for the red shovel, since only the one that lifts ever comes along.
    expect(bought.load).toEqual(all.filter((t) => t !== 'red'));
    for (const o of offers(data, trucker))
      expect(leftHome(data, bought, o), o.neighbor.id).toEqual([]);
  });

  it('makes room for something new from the store, or leaves it on the wall', () => {
    let c: Career = { ...start, money: 1000 };
    for (const tool of ['pusher', 'brush', 'steel'] as const)
      c = buyAndLoad(data, c, tool) as Career;
    // The steel shovel goes in where the red one was.
    expect(c.load).toEqual(['pusher', 'brush', 'steel']);
    c = buy(data, c, 'salt') as Career;
    expect(c.load).not.toContain('salt');
    expect(c.tools).toContain('salt');
  });

  it('has the first thing they ever buy up on the wall, for them to load the once', () => {
    const rich: Career = { ...start, money: 1000 };
    const c = buy(data, rich, 'pusher') as Career;
    expect(c.load).toEqual(['red']);
    expect(toStow(data, c)).toBe('pusher');
    // It's still to do tomorrow, and after they've closed the page.
    expect(toStow(data, fromSave(data, toSave(sleep(data, c))) as Career)).toBe('pusher');
    const next = stow(data, c, 'pusher') as Career;
    const done = repack(c, next.load);
    expect(done.load).toEqual(['red', 'pusher']);
    expect(done).not.toHaveProperty('toLoad');
    // Taken out again it's only a tool on the wall, and nothing they buy after that waits.
    expect(toStow(data, repack(done, ['red']))).toBeUndefined();
    expect((buy(data, done, 'brush') as Career).load).toContain('brush');
  });

  it('never leaves anybody stuck without that, nor sends an old save back for it', () => {
    const done = ['alder', 'hall', 'juniper', 'pruitt'];
    const c = buy(data, { ...start, done, money: 2000, everybody: 0, day: 3 }, 'pusher') as Career;
    const walk = offers(data, c).find((o) => o.neighbor.needs === 'pusher') as Offer;
    // Whoever needs it has them load it, and then that's done as well.
    expect(leftHome(data, c, walk)).toEqual(['pusher']);
    expect(repack(c, loadFor(data, c, walk))).toMatchObject({ load: ['red', 'pusher'] });
    expect(toStow(data, repack(c, loadFor(data, c, walk)))).toBeUndefined();
    // The truck takes it along by itself, and then that's done too.
    const trucker = buyRide(data, c, 'truck') as Career;
    expect([trucker.load.includes('pusher'), toStow(data, trucker)]).toEqual([true, undefined]);
    // With no room for it there's nothing to send them for.
    expect(toStow(data, { ...c, tools: all, load: ['red', 'brush', 'salt'] })).toBeUndefined();
    const old = JSON.parse(toSave(c)) as Record<string, unknown>;
    delete old['toLoad'];
    expect(toStow(data, fromSave(data, JSON.stringify(old)) as Career)).toBeUndefined();
    for (const toLoad of ['red', 'brush', 7, null])
      expect(fromSave(data, JSON.stringify({ ...old, toLoad }))).not.toHaveProperty('toLoad');
  });

  it('has nothing left to ask for, whichever way round they bought and loaded the pusher', () => {
    const open = (c: Career): Career => fromSave(data, toSave(c)) as Career;
    const asks = (c: Career): unknown[] => [questOn(data, c)?.tool, toStow(data, c)];
    const rich: Career = { ...start, money: 1000, worked: start.worked };
    // Bought before a word's been said about it: on the first morning, with nobody shoveled for yet.
    const early = buy(data, rich, 'pusher') as Career;
    expect(asks(early)).toEqual([undefined, 'pusher']);
    // Loaded there and then, before the board's ever shown it. So it never does, that day or any other.
    let c = repack(early, ['red', 'pusher']);
    for (let day = 0; day < 6; day++) {
      expect(asks(c), `day ${String(day)}`).toEqual([undefined, undefined]);
      expect(buy(data, c, 'pusher')).toBeNull();
      c = open(sleep(data, day % 2 ? repack(c, ['red']) : c));
    }
    // Left on the wall for days it's still only the one thing to do, and it's in nobody's way: the same people call.
    let late = early;
    for (let day = 0; day < 4; day++) {
      late = open(sleep(data, late));
      expect(asks(late), `day ${String(day)}`).toEqual([undefined, 'pusher']);
      expect(offers(data, late).length).toBeGreaterThan(0);
    }
    expect(asks(repack(late, ['red', 'pusher']))).toEqual([undefined, undefined]);
    // Something else first, and then the pusher: that's still the one they load for themselves.
    const other = buy(data, rich, 'brush') as Career;
    const both = buy(data, other, 'pusher') as Career;
    expect([other, both].map((k) => toStow(data, k))).toEqual([undefined, 'pusher']);
    expect(asks(repack(both, ['red', 'pusher']))).toEqual([undefined, undefined]);
    // With the trunk full by then it's up on the wall like anything else, and nothing asks for what can't be done.
    const full = buy(
      data,
      { ...other, tools: ['red', 'brush', 'salt'], load: ['red', 'brush', 'salt'] },
      'pusher',
    );
    expect(asks(full as Career)).toEqual([undefined, undefined]);
    // Saves from before there was any loading to do: it's theirs, and in the back or up on the wall.
    for (const load of [['red'], ['red', 'pusher'], undefined]) {
      const old = JSON.parse(toSave(early)) as Record<string, unknown>;
      delete old['toLoad'];
      const back = fromSave(data, JSON.stringify({ ...old, load })) as Career;
      expect(asks(back)).toEqual([undefined, undefined]);
      expect(back.tools).toContain('pusher');
    }
  });

  it('is kept from day to day, and an old save is packed for them', () => {
    expect(fromSave(data, toSave(owner))).toEqual({ ...owner, load: owner.load });
    expect(sleep(data, owner).load).toEqual(owner.load);
    const old = JSON.parse(toSave(owner)) as Record<string, unknown>;
    for (const load of [undefined, 'red', [], ['pusher'], ['red', 'red'], all, ['blower', 'red']]) {
      const back = fromSave(data, JSON.stringify({ ...old, load })) as Career;
      expect(back.tools).toEqual(all);
      expect(packs(data, back, back.load), String(load)).toBe(true);
      expect(back.load).toHaveLength(car.room);
      expect(back.load).toContain('steel');
    }
  });

  it('can always be packed for whoever calls, with one press', () => {
    for (const { tool } of data.career.shop.filter((w) => !w.each)) {
      let c = justBought(data, tool) as Career;
      for (let day = 0; day < 7; day++, c = sleep(data, c))
        for (const o of offers(data, c)) {
          const load = loadFor(data, c, o);
          expect(packs(data, c, load), o.neighbor.id).toBe(true);
          // What a road needs goes on the front of the truck, and not in the back of it.
          const { needs, route } = o.neighbor;
          if (needs && !route) expect(load).toContain(needs);
          // Three's enough for any job that's going, whatever's called for.
          if (callsFor(data, c, o).length <= car.room)
            expect(leftHome(data, { ...c, load }, o)).toEqual([]);
        }
    }
  });

  it('knows what a job needs from what would only help, and all of that is worth packing', () => {
    let both = 0;
    // With a snowblower at home too, there are cars to clear.
    const done = ['alder', 'hall', 'rink', 'linden'];
    const c0 = morning(owner, { tools: [...all, 'blower'], rides: ['truck'], done });
    for (let c = c0, day = 0; day < 7; day++, c = sleep(data, c))
      for (const o of offers(data, c)) {
        const [needs, extras] = [needsFor(data, c, o), extrasFor(c, o)];
        expect(callsFor(data, c, o)).toEqual([...needs, ...extras]);
        expect(needs).not.toContain('brush');
        expect(needs).not.toContain('salt');
        if (!o.neighbor.route) expect(needs).toContain('steel');
        expect(extras.includes('brush')).toBe(o.car);
        expect(extras.includes('salt')).toBe(o.icy);
        if (extras.length === 2) both++;
      }
    expect(both).toBeGreaterThan(0);
    // Nobody without a brush or a shaker's told they'd help.
    const [first] = offers(data, start) as [Offer];
    expect(extrasFor(start, { ...first, car: true, icy: true })).toEqual([]);
  });

  it('is what they have on the job, with no salt when there is no ice', () => {
    const icy: Career = { ...owner, done: [...owner.done, 'rink'], load: ['steel', 'salt'] };
    const [offer] = offers(data, icy) as [Offer];
    expect(offer.icy).toBe(true);
    expect(careerJob(data, icy, offer.neighbor).tools).toEqual(['salt', 'steel']);
    expect(careerJob(data, sleep(data, icy), offer.neighbor).tools).toEqual(['steel']);
  });

  it('pays for the car only if the brush is there to clear it with', () => {
    const blows = morning(trucker, {
      tools: [...all, 'blower'],
      load: ['steel', 'brush', 'blower'],
      done: data.career.missions.list.filter((id) => id !== 'linden'),
    });
    const linden = from(blows, 'linden');
    expect(linden.car).toBe(true);
    expect(asLoaded(data, blows, linden)).toEqual(linden);
    const without = { ...blows, load: ['steel', 'blower'] as ToolId[] };
    const less = asLoaded(data, without, linden);
    expect(less.pays).toBe(linden.pays - data.career.carPays);
    expect(less.usual).toBe(linden.usual - data.career.carPays);
  });
});

describe('going home for a tool', () => {
  const here = atHouse(data, 'drive');
  const play = (tools: ToolId[]): ReturnType<typeof newGame> => {
    const state = newGame(here, 'garage', new SnowField(here), undefined, tools);
    letOut(state, here, townOf(data));
    return state;
  };
  const lines = (s: ReturnType<typeof newGame>): string[] => s.job.lines.map((l) => l.id);

  it('brings back what they went for, and puts the car on the clipboard with the brush', () => {
    const state = play(['steel', 'pusher']);
    const before = lines(state);
    expect(before).not.toContain('car');
    comeBackWith(state, here, ['brush', 'steel']);
    expect(state.tools).toEqual(['brush', 'steel']);
    expect(inHand(state)).toBe('steel');
    expect(lines(state)).toEqual(['car', ...before]);
    expect(state.shovels.map((s) => s.id)).toEqual(['steel']);
    // And takes it off again without.
    comeBackWith(state, here, ['red']);
    expect(lines(state)).toEqual(before);
    expect(inHand(state)).toBe('red');
  });

  it('starts a job with what it needs, but leaves their hands alone halfway through one', () => {
    const state = play(['steel', 'pusher']);
    comeBackWith(state, here, ['pusher', 'steel']);
    expect(inHand(state)).toBe('pusher');
    tick(state, IDLE, here);
    comeBackWith(state, here, ['steel', 'pusher']);
    expect(inHand(state)).toBe('pusher');
  });

  it('carries on just the same afterwards', () => {
    const state = play(['steel']);
    for (let i = 0; i < 30; i++) tick(state, IDLE, here);
    comeBackWith(state, here, ['pusher', 'steel']);
    for (let i = 0; i < 60; i++) tick(state, { ...IDLE, moveZ: 1 }, here);
    expect(state.tools).toEqual(['pusher', 'steel']);
  });

  it('has the car backed up to the door, and remembers where it was', () => {
    const state = play(['steel']);
    expect(backUp(state, data)).toBeNull();
    const was = (state.motor = stopAt(data, 'store', 'truck'));
    expect(backUp(state, data)).toBe(was);
    const mark = data.town.landmarks.find((m) => m.id === 'home');
    if (!mark?.stop) throw new Error('No home');
    const at = toYard(lotAt(data.town, mark), state.motor);
    expect(at.x).toBeCloseTo(mark.stop.x);
    expect(at.z).toBeCloseTo(mark.stop.z);
    expect(state.motor.is).toBe('truck');
  });
});

describe('the car and the truck', () => {
  const packed: Career = { ...trucker, load: all.filter((t) => t !== 'red') };
  const inCar = takeRide(data, packed, 'car') as Career;

  it('are both theirs once the truck is bought, and the truck is what they take till they say', () => {
    expect(ridesOf(data, start)).toEqual(['car']);
    expect(ridesOf(data, trucker)).toEqual(['truck', 'car']);
    expect(drives(data, trucker)).toBe('truck');
    const [first] = offers(data, trucker) as [Offer];
    // What stays at home is there too, so there's always the other one to get into.
    expect(careerJob(data, trucker, first.neighbor).rides).toEqual(['truck', 'car']);
    expect(careerJob(data, inCar, first.neighbor).rides).toEqual(['car', 'truck']);
    // A save with only the truck in it is from before there was a choice, and it has the car as well.
    const old = fromSave(data, toSave(trucker)) as Career;
    expect(ridesOf(data, old)).toEqual(['truck', 'car']);
  });

  it('keep what they picked, and never one that is not theirs', () => {
    expect(drives(data, inCar)).toBe('car');
    expect(fromSave(data, toSave(inCar))).toEqual(inCar);
    expect(drives(data, sleep(data, inCar))).toBe('car');
    expect(takeRide(data, owner, 'truck')).toBeNull();
    const text = (change: object): string =>
      JSON.stringify({ ...JSON.parse(toSave(owner)), ...change });
    for (const takes of ['truck', 'tank', 3, null])
      expect(drives(data, fromSave(data, text({ takes })) as Career)).toBe('car');
    // Something new is what they'll want to drive.
    const bought = buyRide(data, { ...owner, money: 2000, takes: 'car' }, 'truck') as Career;
    expect(drives(data, bought)).toBe('truck');
  });

  it('share out the tools by how much room there is, and lose none of them', () => {
    expect(inCar.load).toHaveLength(car.room);
    expect(inCar.tools).toEqual(packed.tools);
    // The better shovel goes, and only that one.
    expect(inCar.load).toEqual(['pusher', 'steel', 'brush']);
    const back = takeRide(data, inCar, 'truck') as Career;
    expect(back.takes).toBeUndefined();
    // All of it goes in the truck, but only ever the one shovel that lifts.
    expect([...back.load].sort()).toEqual(all.filter((t) => t !== 'red').sort());
    // With a job on, what that needs goes in the trunk first.
    const { list } = data.career.missions;
    const long = offers(data, { ...packed, calls: ['pruitt'], done: list }).find(
      (o) => o.neighbor.id === 'pruitt',
    );
    if (!long) throw new Error('Nobody wants a long walk cleared');
    const forJob = takeRide(data, packed, 'car', long) as Career;
    expect(
      leftHome(data, forJob, long).filter((t) => needsFor(data, forJob, long).includes(t)),
    ).toEqual([]);
  });

  it('leave the snowblower at home with the car, and bring it again with the truck', () => {
    const tools: ToolId[] = ['red', 'pusher', 'blower'];
    const trucker = { ...packed, tools, load: tools };
    const small = takeRide(data, trucker, 'car') as Career;
    expect(small.load).toEqual(['red', 'pusher']);
    expect(packs(data, small, small.load)).toBe(true);
    expect((takeRide(data, small, 'truck') as Career).load).toEqual(tools);
  });

  it('say which jobs only the truck can do', () => {
    const { neighbors } = data.career;
    for (const n of neighbors) {
      const big = n.needs === 'plow' || n.needs === 'thrower';
      expect(rideFor(data, n), n.id).toBe(big || n.needs === 'blower' ? 'truck' : undefined);
      if (big) expect(n.says).toContain('Bring the truck');
    }
    // The walk-behind one doesn't go in a trunk.
    expect(rideFor(data, { needs: 'blower' })).toBe('truck');
    expect(rideFor(data, { needs: 'pusher' })).toBeUndefined();
  });
});

describe('the garage', () => {
  const walk = (yawDeg: number, s: number, body = wakeUp(data)): ReturnType<typeof wakeUp> => {
    const input = { ...IDLE, yaw: (yawDeg * Math.PI) / 180, moveZ: s > 0 ? 1 : 0 };
    for (let t = 0; t < Math.max(s, 0.02); t += 1 / 60) stepGarage(body, input, 1 / 60, data);
    return body;
  };

  it('starts them off looking at nothing in particular, so a press is for the calls', () => {
    const { yawDeg } = data.garage.start;
    expect(walk(yawDeg, 0).at).toBeNull();
  });

  it('has every tool within reach on the wall, and the car and the calls too', () => {
    const { wall, slots, solids, calls, room } = data.garage;
    const seen = (x: number, z: number, at: { x: number; z: number }): string | null => {
      const body = Object.assign(wakeUp(data), at);
      const yaw = Math.atan2(x - at.x, -(z - at.z));
      stepGarage(body, { ...IDLE, yaw }, 1 / 60, data);
      return body.at;
    };
    for (const [id, { z }] of Object.entries(slots))
      expect(seen(wall.x, z, { x: wall.x + 1.6, z })).toBe(id);
    expect(seen(solids.bay.x, solids.bay.z, { x: solids.bay.x, z: 1.6 })).toBe('back');
    expect(seen(calls.x, -room.d / 2, { x: calls.x, z: -1.6 })).toBe('calls');
  });

  it('lets them out by the big door, and nowhere else', () => {
    const { door } = data.garage;
    const by = Object.assign(wakeUp(data), { x: door.x, z: 0 });
    expect(walk(180, 3, by).out).toBe(true);
    for (const yaw of [0, 90, -90]) expect(walk(yaw, 3).out).toBe(false);
  });

  /** Out in front of their own garage, so far from it, looking at it. */
  const outFront = (): {
    state: GameState;
    here: GameData;
    yaw: number;
    door: StoreDoor;
    put: (z: number) => void;
    run: (s: number, input?: Partial<Input>) => GameEvent[];
  } => {
    const here = atHouse(data, 'single');
    const state = newGame(here, 'home', new SnowField(here));
    letOut(state, here, townOf(data));
    const { town } = state;
    const mark = data.town.landmarks.find((m) => m.id === 'home');
    if (!town || !mark) throw new Error('No home');
    const door = (town.home = shutDoor());
    comeOut(state, data, 'home');
    Object.assign(door, shutDoor());
    const yaw = state.player.yaw + Math.PI;
    const lot = lotAt(data.town, mark);
    const put = (z: number): void => {
      Object.assign(state.player, toYard(town.place, toTown(lot, { x: data.garage.way.x, z })));
      state.player.yaw = yaw;
    };
    const run = (s: number, input: Partial<Input> = {}): GameEvent[] => {
      const all: GameEvent[] = [];
      for (let i = 0; i < s * 60; i++) {
        tick(state, { ...IDLE, yaw, ...input }, here);
        all.push(...state.events.splice(0));
      }
      return all;
    };
    return { state, here, yaw, door, put, run };
  };

  it('keeps its door shut till they press the button, and then lets them walk in', () => {
    const { state, door, put, run } = outFront();
    put(7);
    run(3);
    expect(door.open).toBe(0);
    expect(buttonsFor(state, data).grab).toBe('Open the garage');
    // Held, it's still only the one press, and nothing else comes of it.
    const shovel = state.player.shovel;
    const heard = run(data.garage.way.slideS + 0.2, { grab: true });
    expect(heard.filter((e) => e.type === 'garageDoor')).toEqual([
      { type: 'garageDoor', open: true },
    ]);
    expect(door.open).toBe(1);
    expect(state.player.shovel).toBe(shovel);
    expect(run(4, { moveZ: 1 })).toContainEqual({ type: 'wentIn', to: 'home' });
  });

  it('shuts at another press, or by itself once they have gone off', () => {
    const { door, put, run } = outFront();
    put(7);
    run(2.2, { grab: true });
    run(0.1);
    run(2.2, { grab: true });
    expect(door.open).toBe(0);
    run(0.1);
    run(2.2, { grab: true });
    expect(door.open).toBe(1);
    put(40);
    run(2.2);
    expect(door.open).toBe(0);
  });

  it('is only for whoever is facing it, close up, with their hands free', () => {
    const { state, yaw, put } = outFront();
    const says = (): string | null => buttonsFor(state, data).grab;
    put(7);
    expect(says()).toBe('Open the garage');
    state.player.yaw = yaw + Math.PI;
    expect(says()).not.toBe('Open the garage');
    put(7);
    state.player.load = 0.01;
    expect(says()).not.toBe('Open the garage');
    state.player.load = 0;
    put(12);
    expect(says()).not.toBe('Open the garage');
  });

  it('has an opener on the visor', () => {
    const { state, door, put, run } = outFront();
    state.motor = { ...stopAt(data, 'home'), on: true };
    put(12);
    expect(buttonsFor(state, data).opener).toBe('Open the garage');
    run(0.1);
    run(0.1, { grab: false, opener: true });
    expect(door.opening).toBe(true);
    expect(buttonsFor(state, data).opener).toBe('Shut the garage');
    put(60);
    expect(buttonsFor(state, data).opener).toBeUndefined();
  });

  it('rolls down behind them as they get in, and after them if they drive on', () => {
    const { state, door, put, run } = outFront();
    const car = stopAt(data, 'home');
    state.motor = car;
    put(7);
    run(2.2, { grab: true });
    expect(door.open).toBe(1);
    car.on = true;
    expect(run(data.garage.way.slideS + 0.2)).toContainEqual({ type: 'garageDoor', open: false });
    expect(door.open).toBe(0);
    // Stopped, they can open it from in there, and it stays up for them to get out.
    run(2.2, { opener: true });
    run(1);
    expect(door.open).toBe(1);
    expect(run(2, { gas: 1 })).toContainEqual({ type: 'garageDoor', open: false });
    // It's no use to them on the move.
    expect(buttonsFor(state, data).opener).toBeUndefined();
  });

  it("is as good as a wall to anything on wheels, open or not, and doesn't throw it about", () => {
    const { state, here, door } = outFront();
    const mark = data.town.landmarks.find((m) => m.id === 'home');
    if (!mark || !state.town) throw new Error('No home');
    const lot = lotAt(data.town, mark);
    const frontM = mark.d / 2;
    const { x } = data.garage.room;
    for (const is of ['car', 'truck'] as const)
      for (const [deg, mps] of [
        [0, 21],
        [0, 90],
        [30, 8],
        [-20, 14],
        [180, 8],
      ] as const) {
        const turn = (Math.abs(deg) === 180 ? 0 : deg * Math.PI) / 180;
        const from = toTown(lot, { x: x + Math.sin(turn) * 6, z: frontM + Math.cos(turn) * 6 });
        const to = toTown(lot, { x, z: frontM });
        const way = Math.atan2(to.x - from.x, -(to.z - from.z));
        const back = deg === 180;
        const m = standing(from, back ? way + Math.PI : way, is);
        Object.assign(m, { on: true, vx: Math.sin(way) * mps, vz: -Math.cos(way) * mps });
        state.motor = m;
        Object.assign(door, { open: 1, opening: true, drives: true });
        const { w, d } = rideOf(data, is);
        for (let i = 0; i < 90; i++) {
          tick(state, { ...IDLE, yaw: 0, gas: back ? -1 : 1 }, here);
          state.events.length = 0;
          const [s, c] = [Math.sin(m.yaw), Math.cos(m.yaw)];
          for (const [a, b] of [
            [1, 1],
            [1, -1],
            [-1, 1],
            [-1, -1],
          ] as const) {
            const [ahead, aside] = [(a * d) / 2, (b * w) / 2];
            const spot = { x: m.x + s * ahead + c * aside, z: m.z - c * ahead + s * aside };
            const at = toYard(lot, spot);
            // Off the end of the house it can go on by.
            if (Math.abs(at.x - x) < data.garage.room.w / 2)
              expect(at.z, is).toBeGreaterThan(frontM);
          }
          expect(Math.abs(m.spin)).toBeLessThan(2);
        }
        if (!turn) expect(Math.hypot(m.vx, m.vz)).toBeLessThan(1);
      }
  });

  it('rolls up on the morning with them in there, and nobody walks out under it till it is up', () => {
    const door = { ...shutDoor(), opening: true };
    const body = Object.assign(wakeUp(data), { x: data.garage.door.x, z: 0 });
    const walk = { ...IDLE, yaw: Math.PI, moveZ: 1, run: true };
    let s = 0;
    while (!body.out && s < 10) {
      rollHome(door, data, 1 / 60);
      stepGarage(body, walk, 1 / 60, data, !isUp(door, data));
      s += 1 / 60;
    }
    expect(body.out).toBe(true);
    expect(s).toBeGreaterThan(data.garage.way.slideS * data.garage.way.passAt);
  });
});

describe('what the garage says to somebody with no job on', () => {
  const one = { ...start, load: ['red' as const] };
  const more = { ...owner };
  const done = (c: Career, jobs: number): Career => ({
    ...c,
    worked: Array.from({ length: jobs }, () => ({ neighbor: 'nobody', percent: 100, paid: 20 })),
  });

  it('is good morning in the morning, and never after that', () => {
    for (const c of [one, more]) {
      expect(greet(data, c, 2)).toMatch(/^Good morning! /);
      for (let jobs = 1; jobs <= data.career.parts.length; jobs++)
        for (const waiting of [0, 1, 4])
          expect(
            greet(data, done(c, jobs), waiting),
            `${String(jobs)} ${String(waiting)}`,
          ).not.toMatch(/morning/i);
    }
    expect(greet(data, done(one, 1), 2)).toBe('Your shovel is loaded');
    expect(greet(data, done(more, 1), 2)).toBe("What's in the trunk comes with you");
  });

  it('is that the day is done once nobody is left, and the button there is bed', () => {
    for (const jobs of [1, data.career.parts.length]) {
      expect(greet(data, done(one, jobs), 0)).toBe('Done for the day. Time for bed');
      expect(greet(data, done(more, jobs), 0)).toBe(
        'Done for the day. Load up for tomorrow, or go to bed',
      );
    }
  });
});
