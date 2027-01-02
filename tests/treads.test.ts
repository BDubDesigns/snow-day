import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { decksOf, deepOf, walkLegs } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import { restart } from '../src/core/state';
import { stormOf } from '../src/core/storm';
import type { ShovelId, StormId } from '../src/data';
import { game, Script } from './play';

const DOWN = Math.PI;
const flights = game.houses.flatMap(({ id }) => (atHouse(game, id).yard.steps ? [id] : []));

/** At some steps, with the walk below them done already, and how much of them is clear. */
function atSteps(house: string, storm: StormId = 'fresh', tool: ShovelId | null = 'red') {
  const here = atHouse(game, house);
  const s = new Script('steps', here);
  restart(s.state, here, 'steps', stormOf(here, storm));
  const { steps } = here.yard;
  const legs = walkLegs(here.yard);
  const flight = legs.at(-1);
  if (!steps || !flight) throw new Error(`No steps at ${house}`);
  for (const leg of legs.slice(0, -1)) s.state.snow.wipe(leg);
  s.give(tool);
  const back = steps.z - deepOf(steps);
  /** Where each step ends, going down. */
  const fronts = Array.from(
    { length: steps.rises },
    (_, i) => steps.z - (steps.rises - 1 - i) * steps.treadM,
  );
  // From up on the floor they lead to, or the last of them where that's as far as anybody gets.
  const top = back + (decksOf(here.yard).length ? -0.3 : 0.3);
  const box = { x: flight.x, z: flight.z, w: flight.w - 0.1, d: flight.d - 0.1 };
  const clear = (): number => s.state.snow.measure([box], 0.03).clear;
  /** The snow on one of them (m³), from the top. */
  const on = (i: number): number => {
    const { snow } = s.state;
    let sum = 0;
    snow.amount.forEach((h, k) => {
      const [x, z] = [snow.xOf(k % snow.cols), snow.zOf(Math.floor(k / snow.cols))];
      if (
        Math.abs(x - steps.x) < steps.w / 2 &&
        z > (fronts[i - 1] ?? back) &&
        z < (fronts[i] ?? 0)
      )
        sum += h * snow.cell ** 2;
    });
    return sum;
  };
  return { s, here, steps, fronts, top, clear, on };
}

describe('clearing steps from the top', () => {
  it('pushes the nearest one clear with one tap, and it all lands further down', () => {
    for (const house of flights) {
      const { s, here, steps, top, on } = atSteps(house);
      s.put(steps.x, top, DOWN, -0.8).run(0.2);
      expect(buttonsFor(s.state, here).main, house).toMatchObject({ label: 'Push', icon: 'push' });
      const before = { all: s.state.snow.total(), first: on(0) };
      // One of them has a landing a metre long, and that's one push too.
      s.tap('main').run(house === 'steps' ? 2.6 : 1.6);
      expect(s.saw('dropped'), house).toBe(1);
      expect(s.saw('spill'), house).toBeGreaterThan(0);
      expect(before.first - on(0), house).toBeGreaterThan(0.01);
      // Nothing to throw, and not a flake of it gone.
      expect(s.state.player.load).toBe(0);
      expect(s.saw('toss') + s.saw('lift')).toBe(0);
      expect(s.state.snow.total(), house).toBeCloseTo(before.all, 4);
    }
  });

  it('goes on down with the button held, one step after another', () => {
    for (const tool of ['red', 'steel'] as const) {
      const { s, steps, top } = atSteps('grange', 'fresh', tool);
      s.put(steps.x, top, DOWN, -0.8).run(0.2);
      for (let i = 0; i < 20 && s.state.player.z < steps.z + 0.2; i++)
        s.run(0.5, { main: true, moveZ: 1 });
      expect(s.state.player.z).toBeGreaterThan(steps.z);
      expect(s.saw('dropped'), tool).toBe(steps.rises);
      expect(s.state.player.load).toBe(0);
    }
  });

  // The town hall's columns are in the way of some of the lanes.
  for (const house of flights.filter((id) => id !== 'hall'))
    it(`leaves them clear, whatever fell, in a trip or two straight down each lane: ${house}`, () => {
      for (const storm of ['fresh', 'powder', 'wet', 'deep'] as const) {
        const { s, here, steps, top, clear } = atSteps(house, storm);
        const { snow, player } = s.state;
        const before = snow.total();
        const blade = here.tools.shovels.red.bladeW;
        const lanes = Math.ceil(steps.w / (blade * 0.9));
        const inside = steps.w / 2 - 0.38;
        for (let trip = 0; trip < 3 && clear() < 0.97; trip++)
          for (let lane = 0; lane < lanes; lane++) {
            const u = (steps.w / 2 - blade / 2) * ((2 * lane) / (lanes - 1) - 1);
            const stand = Math.max(-inside, Math.min(inside, u));
            s.put(steps.x + stand, top, DOWN - Math.atan(u - stand), -0.8);
            for (let i = 0; i < 24 && player.z < steps.z + 0.1; i++)
              s.run(0.5, { main: true, moveZ: 1 });
            s.run(0.4, { main: false, moveZ: 0 });
          }
        expect(clear(), `${house} ${storm}`).toBeGreaterThan(0.95);
        // None of it's lost. Only a throw ever loses any, as powder in the air.
        if (!s.saw('toss')) expect(snow.total(), `${house} ${storm}`).toBeCloseTo(before, 2);
      }
    });

  it('never leaves a pile on the steps higher than the one it came off', () => {
    const { s, steps, top, fronts } = atSteps('steps');
    const { snow } = s.state;
    for (const u of [-0.5, 0, 0.5]) {
      s.put(steps.x + u, top, DOWN, -0.8)
        .tap('main')
        .run(1.6);
    }
    const lip = snow.footing(steps.x, (fronts[0] ?? 0) - 0.1, 0, 0);
    for (const z of fronts.slice(1))
      for (let u = -0.6; u <= 0.6; u += 0.1)
        expect(snow.heightAt(steps.x + u, z - 0.15)).toBeLessThan(lip + 0.1);
  });

  it('puts the ring on the step it would push', () => {
    const { s, steps, top, fronts } = atSteps('steps');
    s.put(steps.x, top, DOWN, -0.8).run(0.2);
    s.tap('main').run(1.6);
    // The landing's done here, so now it's the one below.
    s.tap('main').run(0.3);
    const { digAt } = s.state.player;
    expect(digAt.z).toBeGreaterThan((fronts[0] ?? 0) - 0.02);
    expect(digAt.z).toBeLessThan(fronts[1] ?? 0);
  });

  it('stops if they turn right round, and the next press starts afresh', () => {
    const { s, steps, top } = atSteps('steps');
    s.put(steps.x, top, DOWN, -0.8).run(0.35, { main: true });
    expect(s.state.player.scoop.drop).toBeTruthy();
    s.run(0.1, { yaw: 0 });
    expect(s.state.player.scoop.drop).toBeNull();
    expect(s.saw('dropped')).toBe(0);
    s.run(0.2, { main: false, yaw: DOWN }).tap('main').run(2.6);
    expect(s.saw('dropped')).toBe(1);
  });
});

describe('the rest of it, on steps', () => {
  it('scoops from below the same as anywhere, and throws it', () => {
    for (const tool of ['red', 'steel'] as const) {
      const { s, here, steps, fronts } = atSteps('steps', 'fresh', tool);
      const front = fronts.at(-1) ?? 0;
      s.put(steps.x, front + 0.75)
        .face(steps.x, 0.16, front - 0.2)
        .run(0.2);
      expect(buttonsFor(s.state, here).main).toMatchObject({ label: 'Shovel' });
      s.run(1.2, { main: true });
      expect(s.state.player.load, tool).toBeGreaterThan(0.005);
      s.run(1, { yaw: -Math.PI / 2, pitch: 0, main: false });
      expect(s.saw('toss')).toBe(1);
    }
  });

  it('fills a hand from below and from above', () => {
    const { s, steps, top, fronts } = atSteps('steps', 'fresh', null);
    const front = fronts.at(-1) ?? 0;
    s.put(steps.x, front + 0.7).face(steps.x, 0.16, front - 0.2);
    s.run(1, { second: true });
    expect(s.state.player.load).toBeGreaterThan(0.004);
    const again = atSteps('steps', 'fresh', null).s;
    again.put(steps.x, top).face(steps.x, 0.5, (fronts[0] ?? 0) - 0.1);
    again.run(1, { second: true });
    expect(again.state.player.load).toBeGreaterThan(0.004);
  });

  it('comes down on the nearest step with the pusher, so the lot goes on ahead of it', () => {
    for (const house of flights) {
      const { s, steps, top, clear } = atSteps(house, 'fresh', 'pusher');
      const before = clear();
      s.put(steps.x, top, DOWN, -0.6).run(0.4, { main: true });
      s.run(4, { moveZ: 1 });
      expect(s.state.player.z, house).toBeGreaterThan(steps.z);
      expect(clear() - before, house).toBeGreaterThan(0.15);
    }
  });

  it('has the pusher straight on steps, whichever side it was turned to, and back round once they are past them', () => {
    for (const house of flights) {
      const { s, steps, top, clear } = atSteps(house, 'fresh', 'pusher');
      const { player: p } = s.state;
      p.shove.way = 1;
      const before = clear();
      s.put(steps.x, top, DOWN, -0.6).run(0.4, { main: true });
      expect(p.shove.angle, house).toBe(0);
      s.run(4, { moveZ: 1 });
      expect(clear() - before, house).toBeGreaterThan(0.15);
      s.run(0.6, { main: false, moveZ: 0 }).put(steps.x, steps.z + 2, DOWN);
      s.run(0.4, { main: true });
      expect(p.shove.angle, house).toBeGreaterThan(0.3);
    }
  });

  it('leaves the shovel be anywhere else: no step, no push', () => {
    const { s, here, steps } = atSteps('steps');
    for (const yaw of [0, Math.PI / 2, DOWN, -Math.PI / 2]) {
      s.put(steps.x, steps.z + 2, yaw, -0.7).run(0.1);
      expect(buttonsFor(s.state, here).main).toMatchObject({ label: 'Shovel' });
      s.run(0.6, { main: true });
      expect(s.state.player.scoop.drop ?? null).toBeNull();
      s.run(1.5, { main: false });
    }
  });
});
