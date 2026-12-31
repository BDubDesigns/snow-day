import { describe, expect, it } from 'vitest';
import { inHand } from '../src/core/belt';
import {
  buy,
  buyRide,
  type Career,
  careerJob,
  fromSave,
  justBought,
  newCareer,
  type Offer,
  offers,
  paysFor,
  sleep,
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
  stepGarage,
  stow,
  wakeUp,
} from '../src/core/garage';
import { atHouse } from '../src/core/house';
import { stopAt } from '../src/core/places';
import { letOut, townOf } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { IDLE, newGame } from '../src/core/state';
import { tick } from '../src/core/step';
import { comeOut, shutDoor } from '../src/core/storeDoor';
import { lotAt, toTown, toYard } from '../src/core/town';
import type { ToolId } from '../src/data';
import { game as data } from './play';

const start = newCareer(data);
const { car, truck } = data.garage.holds;
const all: ToolId[] = ['red', 'pusher', 'steel', 'brush', 'salt'];
const owner: Career = { ...start, day: 3, tools: all, load: ['pusher', 'steel', 'brush'] };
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
    // The other one takes its place, though, even with the trunk full.
    expect(loaded(owner, 'red')).toEqual(['red', 'pusher', 'brush']);
  });

  it('is everything they own, once they have the truck', () => {
    expect(truck.room).toBeGreaterThanOrEqual(Object.keys(data.tools.shovels).length + 2);
    const bought = buyRide(data, { ...owner, money: 5000 }, 'truck') as Career;
    expect([...bought.load].sort()).toEqual([...all].sort());
    for (const o of offers(data, trucker))
      expect(leftHome(data, bought, o), o.neighbor.id).toEqual([]);
  });

  it('makes room for something new from the store, or leaves it on the wall', () => {
    let c: Career = { ...start, money: 1000 };
    for (const tool of ['pusher', 'brush', 'steel'] as const) c = buy(data, c, tool) as Career;
    // The steel shovel goes in where the red one was.
    expect(c.load).toEqual(['pusher', 'brush', 'steel']);
    c = buy(data, c, 'salt') as Career;
    expect(c.load).not.toContain('salt');
    expect(c.tools).toContain('salt');
  });

  it('is kept from day to day, and an old save is packed for them', () => {
    expect(fromSave(data, toSave(owner))).toEqual({ ...owner, load: owner.load });
    expect(sleep(owner).load).toEqual(owner.load);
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
    for (const tool of data.career.shop.map((w) => w.tool)) {
      let c = justBought(data, tool) as Career;
      for (let day = 0; day < 7; day++, c = sleep(c))
        for (const o of offers(data, c)) {
          const load = loadFor(data, c, o);
          expect(packs(data, c, load), o.neighbor.id).toBe(true);
          const { needs } = o.neighbor;
          if (needs) expect(load).toContain(needs);
          // Three's enough for any job that's going, whatever's called for.
          if (callsFor(data, c, o).length <= car.room)
            expect(leftHome(data, { ...c, load }, o)).toEqual([]);
        }
    }
  });

  it('knows what a job needs from what would only help, and all of that is worth packing', () => {
    let both = 0;
    for (let c = owner, day = 0; day < 7; day++, c = sleep(c))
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
    const icy: Career = { ...owner, load: ['steel', 'salt'] };
    const [offer] = offers(data, icy) as [Offer];
    expect(offer.icy).toBe(true);
    expect(careerJob(data, icy, offer.neighbor).tools).toEqual(['salt', 'steel']);
    expect(careerJob(data, sleep(icy), offer.neighbor).tools).toEqual(['steel']);
  });

  it('pays for the car only if the brush is there to clear it with', () => {
    const linden = from(owner, 'linden');
    expect(linden.car).toBe(true);
    expect(paysFor(data, owner, linden)).toBe(linden.pays);
    const without = { ...owner, load: ['steel', 'pusher'] as ToolId[] };
    expect(paysFor(data, without, linden)).toBe(linden.pays - data.career.carPays);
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

  it('opens its door for whoever comes home, and lets them walk in', () => {
    const here = atHouse(data, 'single');
    const state = newGame(here, 'home', new SnowField(here));
    letOut(state, here, townOf(data));
    const { town } = state;
    if (!town) throw new Error('No town');
    town.home = shutDoor();
    comeOut(state, data, 'home');
    const yaw = state.player.yaw + Math.PI;
    expect(state.town?.home?.open).toBe(1);
    const mark = data.town.landmarks.find((m) => m.id === 'home');
    if (!mark) throw new Error('No home');
    const lot = lotAt(data.town, mark);
    const put = (z: number): void => {
      Object.assign(state.player, toYard(town.place, toTown(lot, { x: data.garage.way.x, z })));
    };
    // A good way off it shuts itself.
    put(24);
    for (let i = 0; i < 300; i++) tick(state, IDLE, here);
    expect(town.home.open).toBe(0);
    put(9);
    let went = false;
    for (let i = 0; i < 400 && !went; i++) {
      tick(state, { ...IDLE, yaw, moveZ: 1 }, here);
      went = state.events.splice(0).some((e) => e.type === 'wentIn' && e.to === 'home');
    }
    expect(went).toBe(true);
  });
});
