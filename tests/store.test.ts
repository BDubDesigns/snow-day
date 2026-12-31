import { describe, expect, it } from 'vitest';
import { enterStore, onTheFloor, type Shopper, slotOf, stands, stepStore } from '../src/core/store';
import { IDLE, type Input } from '../src/core/state';
import { GameDataError, loadGameData, parseGameData, rawGameData, type WareId } from '../src/data';

const data = loadGameData();
const { store, career, player } = data;
const all: readonly WareId[] = career.shop.map((w) => w.tool);

/** Plays on for a while, facing the way they already were unless told otherwise. */
const go = (s: Shopper, seconds: number, change: Partial<Input> = {}, left = all): Shopper => {
  for (let i = 0; i < seconds * 60; i++)
    stepStore(s, { ...IDLE, yaw: s.yaw, pitch: s.pitch, ...change }, 1 / 60, data, left);
  return s;
};

describe('the store', () => {
  it('looks at nothing from the door, and at the first thing it sells on walking up', () => {
    const s = go(enterStore(data), 0.1);
    expect(s.at).toBeNull();
    expect(go(s, 2, { moveZ: 1 }).at).toBe(all[0]);
    // Never so close that a blade's in their face.
    expect(s.z - store.rack.z).toBeGreaterThan(1.1);
    expect(s.out).toBe(false);
  });

  it('can look at each thing it sells, from right in front of it', () => {
    for (const id of all.filter((w) => !stands(data, w))) {
      const s = enterStore(data);
      Object.assign(s, { x: slotOf(data, id).x, z: store.rack.z + 1.9 });
      expect(go(s, 0.1).at).toBe(id);
      // Not with their back to it, and not once it's been bought.
      expect(go(s, 0.1, { yaw: Math.PI }).at).not.toBe(id);
      const others = all.filter((other) => other !== id);
      expect(go(s, 0.1, { yaw: 0 }, others).at).not.toBe(id);
    }
  });

  it('has the snowblower standing on the floor, to look at and to walk round', () => {
    const { x, z } = store.floor.blower;
    const s = Object.assign(enterStore(data), { x, z: z - 1.6, yaw: Math.PI });
    expect(go(s, 0.1, { yaw: Math.PI }).at).toBe('blower');
    go(s, 3, { moveZ: 1, yaw: Math.PI });
    expect(z - s.z).toBeGreaterThan(0.4);
    // And there's still room between it and everything else there.
    for (const b of onTheFloor(data).slice(0, -1))
      expect(Math.abs(b.x - x) > b.w / 2 + 0.7 || Math.abs(b.z - z) > b.d / 2 + 0.3).toBe(true);
  });

  it('lets them out by the door, walking backward or forward', () => {
    expect(go(enterStore(data), 1, { moveZ: -1 }).out).toBe(true);
    expect(go(enterStore(data), 1, { moveZ: 1, yaw: Math.PI }).out).toBe(true);
    // Beside it is just a wall.
    const s = enterStore(data);
    s.x = store.door.x - 1.6;
    expect(go(s, 2, { moveZ: -1 }).out).toBe(false);
  });

  it('keeps them out of everything on the floor, whichever way they walk', () => {
    for (let deg = 0; deg < 360; deg += 7) {
      const s = go(enterStore(data), 4, { moveZ: 1, run: true, yaw: (deg * Math.PI) / 180 });
      expect(Math.abs(s.x)).toBeLessThanOrEqual(store.room.w / 2 - player.radiusM);
      expect(Math.abs(s.z)).toBeLessThanOrEqual(store.room.d / 2 - player.radiusM);
      for (const b of onTheFloor(data)) {
        const inside = Math.abs(s.x - b.x) < b.w / 2 && Math.abs(s.z - b.z) < b.d / 2;
        expect(inside, `${String(deg)} degrees`).toBe(false);
      }
    }
  });

  it('has room to walk every aisle, and nothing to look at from behind the rack', () => {
    const [first, ...rest] = store.runs;
    let from = first as (typeof store.runs)[number];
    for (const run of rest.filter((r) => r.x === from.x)) {
      expect(from.z - from.d / 2 - (run.z + run.d / 2)).toBeGreaterThan(player.radiusM * 4);
      const s = enterStore(data);
      Object.assign(s, { x: run.x + run.w / 2, z: (from.z + run.z) / 2, yaw: -Math.PI / 2 });
      expect(go(s, 6, { moveZ: 1, run: true }).x).toBeLessThan(run.x - run.w / 2);
      from = run;
    }
    const s = enterStore(data);
    Object.assign(s, { x: slotOf(data, 'pusher').x, z: store.rack.z - 1.4, yaw: Math.PI });
    expect(go(s, 0.1).at).toBeNull();
  });

  it('is laid out like its owner knows it: tills all down the right, coffee by itself on the left', () => {
    const { coffee, counter, freezer, dry, produce } = store.solids;
    // Both tills are along the one bar, on the right as they walk in, and the coffee's on the left.
    expect(counter.x).toBeGreaterThan(store.door.x + 1);
    expect(coffee.x).toBeLessThan(store.door.x - 1);
    for (const z of store.tills) expect(Math.abs(z - counter.z)).toBeLessThan(counter.d / 2);
    // The ice cream's in front of the bar, at the end furthest from the doors.
    expect(freezer.x).toBeLessThan(counter.x);
    expect(freezer.z).toBeLessThan(Math.min(...store.tills));
    // What doesn't need to be cold is between the coffee and the cooler for what does.
    expect(dry.x).toBeLessThan(coffee.x);
    expect(dry.x).toBeGreaterThan(produce.x);
    // Room to walk all the way round the coffee.
    const around = player.radiusM * 2 + 0.1;
    const s = go(enterStore(data), 0.1);
    const [w, d] = [coffee.w / 2 + around / 2, coffee.d / 2 + around / 2];
    for (const [x, z] of [
      [w, d],
      [-w, d],
      [-w, -d],
      [w, -d],
      [w, d],
    ] as const) {
      const to = { x: coffee.x + x, z: coffee.z + z };
      for (let i = 0; i < 600 && Math.hypot(to.x - s.x, to.z - s.z) > 0.1; i++)
        go(s, 1 / 60, { moveZ: 1, yaw: Math.atan2(to.x - s.x, s.z - to.z) });
      expect(Math.hypot(to.x - s.x, to.z - s.z), `${String(x)} ${String(z)}`).toBeLessThan(0.1);
    }
  });

  it('puts a boot down every stride', () => {
    const s = enterStore(data);
    let steps = 0;
    for (let i = 0; i < 60; i++) {
      stepStore(s, { ...IDLE, moveZ: 1 }, 1 / 60, data, all);
      if (s.trod) steps++;
    }
    expect(steps).toBeGreaterThan(2);
    expect(steps).toBeLessThan(8);
  });

  it('needs a peg for everything the shop sells', () => {
    const slots = [store.slots[0]];
    expect(() => parseGameData({ ...rawGameData, store: { ...rawGameData.store, slots } })).toThrow(
      GameDataError,
    );
  });
});
