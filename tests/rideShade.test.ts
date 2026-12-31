import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { type Motor, standing } from '../src/core/drive';
import { newPlow } from '../src/core/plow';
import { newThrower } from '../src/core/thrower';
import { parseGameData, rawGameData } from '../src/data';
import { PlowView } from '../src/view/plowView';
import { RideShade } from '../src/view/rideShade';
import { ThrowerView } from '../src/view/throwerView';

const data = parseGameData(rawGameData);
const truckAt = (z: number): Motor => standing({ x: 0, z }, 0, 'truck');
const gear = new THREE.MeshBasicMaterial();
const views = () => {
  const thrower = { ...newThrower(data, 'truck'), up: 0.4 };
  const plow = { ...newPlow(data, 'truck'), up: 0.4 };
  const blower = new ThrowerView(data, gear, thrower);
  const blade = new PlowView(data, gear, null, plow);
  return [
    {
      what: 'blower',
      view: blower,
      put: (z: number) => {
        blower.update(thrower, truckAt(z), 0, 0);
      },
    },
    {
      what: 'blade',
      view: blade,
      put: (z: number) => {
        blade.update(plow, truckAt(z), () => 0, 0, 0);
      },
    },
  ];
};
const shown = (group: THREE.Group): THREE.Mesh[] =>
  group.children.filter((o): o is THREE.Mesh => o instanceof THREE.Mesh && o.visible);
const soft = (group: THREE.Group): THREE.Mesh | undefined =>
  shown(group).find(({ geometry }) => geometry instanceof THREE.PlaneGeometry);

describe('the shadow under what they drive', () => {
  it("is the sun's own on the levels a computer has, and a soft one on a phone's", () => {
    expect(data.look.tiers.pc.rideShade).toBe(true);
    expect(data.look.tiers.phone.rideShade).toBe(false);
  });

  it("goes along with it every frame where the sun's isn't drawn", () => {
    for (const { what, view, put } of views()) {
      view.casts = false;
      expect(
        shown(view.group).some((o) => o.castShadow),
        what,
      ).toBe(false);
      for (const z of [0, -3, -3.2]) {
        put(z);
        view.group.updateMatrixWorld(true);
        const under = soft(view.group);
        const spot = new THREE.Vector3().setFromMatrixPosition((under as THREE.Mesh).matrixWorld);
        // On the snow, and out in front of the middle of the truck by as much every time.
        expect(spot.y, what).toBeCloseTo(0.03, 1);
        expect(z - spot.z, what).toBeGreaterThan(2);
        expect(z - spot.z, what).toBeLessThan(5);
      }
    }
  });

  it('is never both at once', () => {
    for (const { what, view, put } of views()) {
      view.casts = false;
      view.casts = true;
      put(0);
      expect(soft(view.group), what).toBeUndefined();
      expect(
        shown(view.group).every((o) => o.castShadow),
        what,
      ).toBe(true);
    }
  });

  it('is drawn again on every frame it moves in, on a screen twice as quick as the rules too', () => {
    const shade = new RideShade();
    const m = truckAt(0);
    const thrower = newThrower(data, 'truck');
    const state = { motor: m, plow: null, thrower, spareS: 0 };
    expect(shade.moved(state)).toBe(true);
    expect(shade.moved(state)).toBe(false);
    m.vz = -6;
    state.spareS = 1 / 120;
    expect(shade.moved(state)).toBe(true);
    // Stood still, with only the chute going round.
    m.vz = state.spareS = 0;
    shade.moved(state);
    expect(shade.moved(state)).toBe(false);
    thrower.chute += 0.02;
    expect(shade.moved(state)).toBe(true);
    // Creeping, too little to see from one frame to the next.
    const drawn = Array.from({ length: 40 }, () => {
      m.x += 0.0004;
      return shade.moved(state);
    });
    expect(drawn.filter(Boolean).length).toBeGreaterThan(10);
  });
});
