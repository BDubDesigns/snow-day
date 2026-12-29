import { describe, expect, it } from 'vitest';
import { atHouse } from '../src/core/house';
import { letOut, townOf } from '../src/core/roam';
import { SnowField } from '../src/core/snowField';
import { IDLE, newGame } from '../src/core/state';
import { tick } from '../src/core/step';
import { enterStore, stepStore } from '../src/core/store';
import { leaveStore, storeAway, storeIn } from '../src/core/storeDoor';
import { walkedIn, walkedOut, walkIn, walkOut } from '../src/core/threshold';
import { toTown, toYard } from '../src/core/town';
import { data } from './play';

const { way, door } = data.store;
const store = ((at = storeIn(data)) => {
  if (!at) throw new Error('No store');
  return at;
})();

/** Somebody out in front of the store, in its own metres: `x` along the front and `out` from it. */
function caller(x: number, out: number) {
  const at = atHouse(data, 'hall');
  const state = newGame(at, 'threshold', new SnowField(at));
  letOut(state, at, townOf(data));
  const { town, player } = state;
  if (!town) throw new Error('No town');
  Object.assign(player, toYard(town.place, toTown(store.place, { x, z: store.frontM + out })));
  const spot = (): { x: number; out: number } => {
    const here = toYard(store.place, toTown(town.place, player));
    return { x: here.x - way.x, out: here.z - store.frontM };
  };
  // Which way they'd face to look straight at the front.
  const [a, b] = [0, -1].map((z) => toYard(town.place, toTown(store.place, { x: 0, z }))) as [
    { x: number; z: number },
    { x: number; z: number },
  ];
  const yaw = Math.atan2(b.x - a.x, a.z - b.z);
  const walk = (seconds: number, turn: number, pitch = 0): void => {
    for (let i = 0; i < seconds / data.timing.tickS && !town.door.inside; i++)
      tick(state, { ...IDLE, yaw: yaw + turn, pitch, moveZ: 1 }, at);
  };
  return { state, town, player, spot, yaw, walk };
}

const speed = (v: { vx: number; vz: number }): number => Math.hypot(v.vx, v.vz);

describe("walking through the store's doors", () => {
  it('carries them straight on, in and out, without turning them or stopping them', () => {
    const { state, town, player, spot, yaw, walk } = caller(way.x + 0.4, 3);
    const [slant, pitch] = [-0.12, 0.05];
    walk(4, slant, pitch);
    expect(town.door.inside).toBe(true);
    const s = enterStore(data);
    const came = walkedIn(state, data);
    if (!came) throw new Error('Not in');
    walkIn(s, data, came);
    expect(speed(s)).toBeCloseTo(speed(player), 5);
    expect(speed(s)).toBeGreaterThan(1);
    expect(s.yaw).toBeCloseTo(slant, 5);
    expect(s.pitch).toBeCloseTo(pitch, 5);
    expect(s.x - door.x).toBeCloseTo(spot().x, 5);
    // One more step in doesn't count as leaving.
    const keys = { ...IDLE, yaw: s.yaw, pitch, moveZ: 1 };
    stepStore(s, keys, 1 / 60, data, []);
    expect(s.out).toBe(false);
    expect(walkedOut(state, data, s)).toBeNull();
    // Round they turn, and out again, a little to one side.
    const about = Math.PI + 0.2;
    for (let i = 0; i < 400 && !s.out; i++) stepStore(s, { ...keys, yaw: about }, 1 / 60, data, []);
    const went = walkedOut(state, data, s);
    if (!went) throw new Error('Not out');
    leaveStore(state, data);
    walkOut(state, data, went);
    expect(speed(player)).toBeCloseTo(speed(s), 5);
    expect(Math.cos(player.yaw - yaw - about)).toBeCloseTo(1, 5);
    expect(spot().x).toBeCloseTo(s.x - door.x, 5);
    expect(spot().out).toBeCloseTo(way.throughM, 5);
    // And on they go, out across the lot and not back in.
    walk(1, about);
    expect(town.door.inside).toBe(false);
    expect(spot().out).toBeGreaterThan(way.throughM + 1);
  });

  it('is only for whoever walked in from the lot', () => {
    const { state, town } = caller(way.x, 3);
    const s = { ...enterStore(data), out: true };
    expect(walkedIn(state, data)).toBeNull();
    expect(walkedOut(state, data, s)).toBeNull();
    town.door.inside = true;
    expect(walkedOut(state, data, s)).not.toBeNull();
    expect(walkedOut(state, data, { ...s, out: false })).toBeNull();
  });

  it('knows how far off the store is, for having it ready in time', () => {
    const { state } = caller(0, 20);
    expect(storeAway(state, data)).toBeCloseTo(20 + store.frontM, 3);
  });
});
