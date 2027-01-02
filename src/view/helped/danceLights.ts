import * as THREE from 'three';
import { Rng } from '../../core/rng';
import type { GameData } from '../../data';
import { type Glow, Pieces } from '../propKit';

// Dance night at the Grange: bulbs strung from the little roof over the door out to each corner of the hall, and back along under
// the edge of the roof.

const WARM = 0xffd79a;

type Point = readonly [number, number, number];

/** Strings them up. Returns what's solid, what shines, and the glow round every bulb. */
export function danceLights({ yard }: GameData): { solid: Pieces; lit: Pieces; glows: Glow[] } {
  const solid = new Pieces();
  const lit = new Pieces();
  const glows: Glow[] = [];
  const { house: hall, porch } = yard.boxes;
  if (!porch) return { solid, lit, glows };
  const rng = new Rng('bulbs');
  const front = hall.z + hall.d / 2;
  const hood = porch.z + porch.d / 2 + 0.2;
  const string = (from: Point, to: Point, sag: number, bulbs: number): void => {
    const on = (t: number): THREE.Vector3 =>
      new THREE.Vector3(...from)
        .lerp(new THREE.Vector3(...to), t)
        .add(new THREE.Vector3(0, -4 * sag * t * (1 - t), 0));
    const steps = bulbs * 2;
    for (let i = 0; i < steps; i++) {
      const [a, b] = [on(i / steps), on((i + 1) / steps)];
      const long = a.distanceTo(b);
      const way = new THREE.Quaternion().setFromUnitVectors(
        new THREE.Vector3(0, 1, 0),
        b.clone().sub(a).normalize(),
      );
      const wire = new THREE.CylinderGeometry(0.006, 0.006, long, 4).applyQuaternion(way);
      const mid = a.clone().lerp(b, 0.5);
      solid.add(wire, { colour: 0x1f2326, at: [mid.x, mid.y, mid.z] });
    }
    for (let i = 0; i < bulbs; i++) {
      const { x, y, z } = on((i + 0.5) / bulbs);
      solid.post(0.013, 0.016, 0.05, { colour: 0x1f2326, at: [x, y - 0.02, z] }, 6);
      lit.ball(0.034, { colour: WARM, at: [x, y - 0.07, z], scale: [1, 1.2, 1] }, 8);
      glows.push({ x, y: y - 0.07, z: z + 0.03, colour: 0xffb765, size: rng.range(0.55, 0.7) });
    }
  };
  for (const s of [-1, 1]) {
    string([s * 2.3, 3.5, hood], [s * (hall.w / 2 + 0.2), 3.95, front + 0.35], 0.55, 9);
    string([s * (hall.w / 2 + 0.2), 3.95, front + 0.35], [s * 0.75, 6.35, front + 0.5], 0.3, 10);
  }
  return { solid, lit, glows };
}
