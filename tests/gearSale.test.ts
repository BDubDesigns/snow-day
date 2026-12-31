import { describe, expect, it } from 'vitest';
import { buttonsFor } from '../src/core/buttons';
import { offBox, parkedOut, standing } from '../src/core/drive';
import { stopAt } from '../src/core/places';
import { newPlow } from '../src/core/plow';
import { atGear, gearSize, gearStand } from '../src/core/gearSale';
import type { Fitted } from '../src/data';
import { letOut, townOf } from '../src/core/roam';
import { toTown, toYard } from '../src/core/town';
import { data, Script } from './play';

/** On foot in the town, so far out in front of whatever's for sale and looking at it. */
function nearIt(awayM: number, what: Fitted = 'plow'): Script {
  const s = new Script('sale');
  letOut(s.state, s.data, townOf(data));
  const { state } = s;
  state.sale = gearStand(data, what);
  const { x, z, yaw } = state.sale;
  const { place } = state.town as NonNullable<typeof state.town>;
  const at = { x: x + Math.sin(yaw) * awayM, z: z - Math.cos(yaw) * awayM };
  Object.assign(state.player, toYard(place, at), { y: 0 });
  const [me, it_] = [toYard(place, at), toYard(place, { x, z })];
  s.input = { ...s.input, yaw: Math.atan2(it_.x - me.x, -(it_.z - me.z)), pitch: -0.2 };
  return s;
}
const asked = (s: Script): number => s.state.events.filter((e) => e.type === 'gearForSale').length;

describe.each([
  ['plow', 'snowplow'],
  ['thrower', 'truck blower'],
] as const)('the %s for sale', (what, name) => {
  const size = gearSize(data, what);
  it('can be asked about once for each press, up close and on foot', () => {
    const far = nearIt(6, what);
    expect(atGear(far.state, data)).toBeNull();
    expect(buttonsFor(far.state, data).grab ?? '').not.toContain(name);
    far.run(0.2, { grab: true });
    expect(asked(far)).toBe(0);

    const s = nearIt(1.8, what);
    s.run(0.1);
    expect(buttonsFor(s.state, data).grab).toBe(`For sale: ${name}`);
    s.run(0.6, { grab: true });
    expect(asked(s)).toBe(1);
    s.run(0.1, { grab: false }).run(0.1, { grab: true });
    expect(asked(s)).toBe(2);
    // Whatever's in their hands, it's still there.
    expect(s.state.sale).not.toBeNull();
  });

  it("is solid, and there's nothing there once it's sold", () => {
    const s = nearIt(3, what);
    const off = (): number => {
      const { town, player } = s.state;
      return offBox(
        gearStand(data, what),
        size,
        toTown((town as NonNullable<typeof town>).place, player),
      );
    };
    s.run(4, { moveZ: 1 });
    expect(off()).toBeGreaterThan(data.player.radiusM - 0.02);
    expect(off()).toBeLessThan(data.player.radiusM + 0.1);
    s.state.sale = null;
    s.run(0.6, { moveZ: 1 });
    expect(off()).toBeLessThan(0.1);
    expect(buttonsFor(s.state, data).grab ?? '').not.toContain(name);
  });

  it('stands to one side of the lot, with room for two cars to come in past it', () => {
    const lot = data.town.pads.find((p) => p.heapM > 0);
    if (!lot) throw new Error('No lot');
    // The road's to the east of it, so the way in is as wide as the lot goes north to south.
    const { z } = gearStand(data, what);
    const out = Math.hypot(size.w, size.d) / 2;
    const room = Math.max(z - out - (lot.z - lot.d / 2), lot.z + lot.d / 2 - z - out);
    expect(room).toBeGreaterThan(5.5);
  });

  it("stands clear of where they pull in, and a truck can't be driven through it", () => {
    const { x, z, yaw } = gearStand(data, what);
    expect(offBox(gearStand(data, what), size, stopAt(data, 'bar'))).toBeGreaterThan(5);
    const s = nearIt(3, what);
    const back = { x: x + Math.sin(yaw) * 12, z: z - Math.cos(yaw) * 12 };
    s.state.motor = { ...standing(back, yaw + Math.PI, 'truck'), on: true };
    s.run(4, { gas: 1 });
    expect(offBox(gearStand(data, what), size, s.state.motor)).toBeGreaterThan(1.5);
  });
});

describe('the plow on the truck, on any other day', () => {
  it('still goes up and down, and shoves snow about, with the roads all plowed', () => {
    const s = new Script('sold');
    letOut(s.state, s.data, townOf(data));
    s.state.motor = parkedOut(data, 'short', ['truck'], true)[0] ?? null;
    if (!s.state.motor) throw new Error('No truck');
    s.state.motor.on = true;
    s.state.plow = newPlow(data, 'truck');
    s.run(0.1).run(0.1, { blade: true }).run(0.6, { blade: false });
    expect(s.state.plow.up).toBe(0);
    s.run(3, { gas: 1 });
    expect(Math.hypot(s.state.motor.vx, s.state.motor.vz)).toBeGreaterThan(3);
    expect(s.state.plow.stuck).toBe(false);
  });
});
