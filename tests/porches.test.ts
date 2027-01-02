import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { decksOf, deepOf, walkLegs } from '../src/core/ground';
import { atHouse } from '../src/core/house';
import type { ShovelId } from '../src/data';
import { game, Script } from './play';

const DOWN = Math.PI;
const homes = game.houses.map(({ id }) => id);
const open = homes.filter((id) => atHouse(game, id).yard.boxes.porch?.open);

const at = (id: string) => {
  const here = atHouse(game, id);
  const { steps, boxes } = here.yard;
  if (!steps || !boxes.porch) throw new Error(`No porch at ${id}`);
  return {
    here,
    steps,
    porch: boxes.porch,
    back: steps.z - deepOf(steps),
    s: new Script(id, here),
  };
};

describe('the front walks', () => {
  it('all go right up to the sidewalk, with no strip of grass in between', () => {
    for (const id of homes) {
      const { path, legs, sidewalk, trail } = atHouse(game, id).yard;
      if (!sidewalk) continue;
      const ends = [path, ...legs].map((l) => l.z + l.d / 2);
      expect(Math.max(...ends), `${id} ${String(trail?.x)}`).toBeGreaterThanOrEqual(
        sidewalk.z - sidewalk.d / 2 - 0.011,
      );
    }
  });
});

describe('a porch with steps up to it', () => {
  it('is what every house with a railed porch has', () => {
    expect(open).toEqual(['short', 'steps', 'ring', 'hens', 'drive', 'double', 'shed']);
  });

  it('can be walked up onto, along to either end behind the railing, and back down', () => {
    for (const id of open) {
      const { s, steps, porch, back } = at(id);
      const { player: p } = s.state;
      for (const n of s.state.neighbors) n.here = true;
      s.put(steps.x, steps.z + 1).run(4, { moveZ: 1 });
      expect(p.z, id).toBeLessThan(back - 0.4);
      expect(p.y, id).toBeCloseTo(porch.h, 1);
      const who = game.people.onPorch.find((n) => n.house === id);
      for (const way of [-1, 1]) {
        s.put(steps.x, porch.z - 0.1).run(0.1);
        // The ends are open, and it's a small step down onto the lawn. Nobody standing out there is walked through.
        for (let i = 0; i < 240; i++) {
          s.run(1 / 60, { moveZ: 1, yaw: (way * Math.PI) / 2 });
          if (who) expect(Math.hypot(p.x - who.x, p.z - who.z), id).toBeGreaterThan(0.45);
        }
        expect(Math.abs(p.x - porch.x), id).toBeGreaterThan(porch.w / 2 - 0.4);
      }
      // Into the railing from behind.
      s.put(porch.x - porch.w / 2 + 0.5, porch.z).run(2, { yaw: DOWN, moveZ: 1 });
      expect(p.z, id).toBeLessThan(porch.z + porch.d / 2);
      s.put(steps.x, back - 0.4).run(3, { yaw: DOWN, moveZ: 1 });
      expect(p.z, id).toBeGreaterThan(steps.z);
      expect(p.y, id).toBeLessThan(0.2);
    }
  });

  it('has nothing to shovel on it, and snow off the steps goes down and not up', () => {
    for (const id of open) {
      const { s, here, porch } = at(id);
      const { snow } = s.state;
      expect(snow.measure([{ ...porch, w: porch.w - 0.2, d: porch.d - 0.2 }], 0.01).clear, id).toBe(
        1,
      );
      expect(decksOf(here.yard)).toContain(porch);
    }
  });

  it('stops a blade coming up at it from the walk, one step at a time', () => {
    for (const id of open)
      for (const tool of ['red', 'steel', 'pusher'] as const satisfies ShovelId[]) {
        const { s, steps } = at(id);
        const { player: p, snow } = s.state;
        s.give(tool)
          .put(steps.x, steps.z + 1.05)
          .face(steps.x, 0, steps.z + 0.15)
          .run(0.1);
        s.run(0.05, { main: true });
        for (let i = 0; i < 90; i++) {
          s.run(1 / 60, { moveZ: 0.6 });
          if (p.act.kind === 'none') continue;
          // The front of the blade's never in under the stone it's up against.
          const into = steps.z - p.digAt.z;
          if (into > 0.11) expect(p.digAt.y, `${id} ${tool}`).toBeGreaterThan(steps.riseM - 0.03);
        }
        expect(
          snow.depthAt(steps.x, steps.z - steps.treadM * 1.5),
          `${id} ${tool}`,
        ).toBeGreaterThan(0.02);
      }
  });

  it('is somewhere to push the steps down from', () => {
    for (const id of open) {
      const { s, here, steps, back } = at(id);
      s.give('red')
        .put(steps.x, back - 0.3, DOWN, -0.8)
        .run(0.2);
      expect(buttonsFor(s.state, here).main, id).toMatchObject({ label: 'Push' });
    }
  });

  it('comes off the same walk, for the same pay', () => {
    for (const id of open) expect(walkLegs(at(id).here.yard).at(-1)?.x).toBe(at(id).steps.x);
  });
});
