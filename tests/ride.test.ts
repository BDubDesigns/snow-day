import { describe, expect, it } from 'vitest';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import { CARRY_M, Ride } from '../src/view/ride';
import { data, Script } from './play';

const { bladeW } = data.tools.shovels.pusher;

/** Plays on a tick at a time, with the picture keeping up. */
const go = (s: Script, ride: Ride, seconds: number, change = {}): number => {
  let went = 0;
  for (let t = 0; t < seconds; t += 1 / 60) {
    s.run(1 / 60, change);
    went += ride.update(s.state, bladeW);
  }
  return went;
};

const pushed = (seconds: number): { s: Script; ride: Ride; went: number } => {
  const s = new Script();
  restart(s.state, data, 'test', stormOf(data, 'fresh'));
  s.put(data.yard.path.x, 7.45).tap('tool');
  const ride = new Ride(s.state.snow);
  const start = go(s, ride, 0.4, { yaw: 0, main: true });
  return { s, ride, went: start + go(s, ride, seconds, { moveZ: 1 }) };
};

/** Where the clods in the pile are, square by square. */
const clods = ({ s, ride }: { s: Script; ride: Ride }): Map<number, [number, number]> => {
  const { digAt, yaw } = s.state.player;
  return new Map(s.state.snow.pile(digAt, yaw, bladeW, 0.25).map((k) => [k, ride.carried(k)]));
};

describe('the clods in a pile', () => {
  it('go as far as the blade does, all of them together', () => {
    const push = pushed(1.2);
    expect(push.went).toBeGreaterThan(0.4);
    const all = [...clods(push).values()];
    expect(all.length).toBeGreaterThan(40);
    const north = (CARRY_M - (push.went % CARRY_M)) % CARRY_M;
    for (const [x, z] of all) {
      expect(Math.min(x, CARRY_M - x)).toBeLessThan(0.01);
      expect(Math.abs(z - north)).toBeLessThan(0.01);
    }
  });

  it('stay put when they let go, and go on from there with the next push', () => {
    const push = pushed(1.2);
    const before = clods(push);
    go(push.s, push.ride, 0.8, { main: false, moveZ: 0 });
    for (const [k, at] of before) expect(push.ride.carried(k)).toEqual(at);
    go(push.s, push.ride, 0.3, { main: true });
    for (const [k, at] of before) expect(push.ride.carried(k)).toEqual(at);
    // The blade comes down a little way behind it, and nothing on it moves until the blade gets there.
    const [, was] = [...before.values()][0] as [number, number];
    const went = go(push.s, push.ride, 0.4, { moveZ: 1 });
    const moved = [...clods(push).values()].map(([, now]) => (was - now + CARRY_M) % CARRY_M);
    expect(Math.min(...moved)).toBeGreaterThan(0.05);
    expect(Math.max(...moved)).toBeLessThan(went);
    expect(Math.max(...moved) - Math.min(...moved)).toBeLessThan(0.01);
  });

  it('stay where they are in a stuck pile, however often they push at it', () => {
    const s = new Script();
    restart(s.state, data, 'test', stormOf(data, 'fresh'));
    s.tap('tool').put(-9, 6, Math.PI / 2);
    const { snow, player: p } = s.state;
    const ride = new Ride(snow);
    go(s, ride, 0.4, { main: true });
    for (let n = 0; n < 200 && !p.shove.stuck; n++) go(s, ride, 0.1, { moveZ: 1 });
    expect(p.shove.stuck).toBe(true);
    const before = clods({ s, ride });
    expect(before.size).toBeGreaterThan(40);
    const still = (): void => {
      for (const [k, at] of before) if (snow.stuckAt(k)) expect(ride.carried(k)).toEqual(at);
    };
    for (let n = 0; n < 4; n++) {
      go(s, ride, 0.5, { main: false, moveZ: 0 });
      expect(go(s, ride, 1, { main: true, moveZ: 1 })).toBe(0);
      still();
    }
    // Backing off and running at it shoves the loose snow at its foot, and still not the pile.
    go(s, ride, 0.6, { main: false, moveZ: -1 });
    go(s, ride, 1.5, { main: true, moveZ: 1, run: true });
    still();
  });

  it('leave none in the walls either side once the blade has gone by, or they show as rows of dents', () => {
    const { s, ride } = pushed(1.6);
    const { snow, player: p } = s.state;
    let beside = 0;
    for (let k = 0; k < snow.amount.length; k++) {
      const x = Math.abs(snow.xOf(k % snow.cols) - p.digAt.x);
      const back = snow.zOf(Math.floor(k / snow.cols)) - p.digAt.z;
      if (x > bladeW / 2 + 0.15 || back < 0.1 || back > 0.7) continue;
      expect(ride.left(k) || ride.carried(k).every((m) => m === 0)).toBe(true);
      if (ride.left(k)) beside++;
    }
    expect(beside).toBeGreaterThan(100);
    // What's in front of it keeps its own.
    for (const k of clods({ s, ride }).keys()) expect(ride.left(k)).toBe(false);
  });

  it('are left alone by a shovel digging into them', () => {
    const push = pushed(1.6);
    const { s, ride } = push;
    go(s, ride, 0.8, { main: false, moveZ: 0 });
    s.give('red');
    const before = clods(push);
    go(s, ride, 1, { main: true, pitch: -0.75 });
    for (const [k, at] of before) expect(ride.carried(k)).toEqual(at);
  });
});
