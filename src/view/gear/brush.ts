import * as THREE from 'three';
import { Rng } from '../../core/rng';
import type { GameData } from '../../data';
import { softBox } from '../propKit';
import { asGear, joinGear, METAL, NYLON, PLASTIC } from './material';

const BLUE = 0x1c5fb0;
const DARK = 0x17191d;
/** How long the bristles are, and how far off the car the handle's joint rides. */
export const BRISTLE_M = 0.062;
export const JOINT_M = 0.108;

const moved = (g: THREE.BufferGeometry, x: number, y: number, z: number): THREE.BufferGeometry =>
  g.translate(x, y, z);

/** The head: a block with a swivel joint on its back. Its bristles meet the car at y = 0, and it runs along x. */
export function headGeometry(data: GameData): THREE.BufferGeometry {
  const { headW: w, headM: d } = data.tools.brush;
  const parts = [
    asGear(
      moved(softBox(w, 0.03, d * 0.82, 0.012, 7), 0, BRISTLE_M + 0.012, 0),
      PLASTIC,
      BLUE,
      0.15,
    ),
    asGear(
      moved(softBox(w * 0.52, 0.018, d * 0.5, 0.008, 5), 0, BRISTLE_M + 0.032, 0),
      PLASTIC,
      BLUE,
      0.1,
    ),
  ];
  for (const s of [-1, 1]) {
    parts.push(
      asGear(
        moved(softBox(0.012, 0.034, 0.04, 0.005, 4), s * 0.021, JOINT_M - 0.011, 0),
        PLASTIC,
        DARK,
      ),
    );
  }
  const pin = new THREE.CylinderGeometry(0.0075, 0.0075, 0.066, 10).rotateZ(Math.PI / 2);
  parts.push(asGear(moved(pin, 0, JOINT_M, 0), METAL, 0xb8bec4));
  return joinGear(parts);
}

/** Rows of tufts, each fanning out a little toward its tip. */
export function bristleGeometry(data: GameData): THREE.BufferGeometry {
  const { headW: w, headM: d } = data.tools.brush;
  const rng = new Rng('bristles');
  const across = 30;
  const deep = 4;
  const parts: THREE.BufferGeometry[] = [];
  for (let j = 0; j < deep; j++) {
    for (let i = 0; i < across; i++) {
      const u = (i + (j % 2 ? 0.75 : 0.25)) / across - 0.5;
      const v = (j + 0.5) / deep - 0.5;
      const long = BRISTLE_M * rng.range(0.93, 1.04);
      const g = new THREE.CylinderGeometry(0.0034, 0.0066, long, 5, 1, true);
      const p = g.getAttribute('position');
      const fan = {
        x: u * 0.022 + rng.range(-0.003, 0.003),
        z: v * 0.026 + rng.range(-0.003, 0.003),
      };
      for (let k = 0; k < p.count; k++) {
        const down = 0.5 - p.getY(k) / long;
        p.setX(k, p.getX(k) + fan.x * down);
        p.setZ(k, p.getZ(k) + fan.z * down);
      }
      moved(g, u * w * 0.95, BRISTLE_M + 0.002 - long / 2, v * d * 0.72);
      const shade = rng.range(0.6, 1);
      const c = new THREE.Color(j % 2 ? 0x31485f : 0x222b36).multiplyScalar(shade);
      parts.push(asGear(g, NYLON, c.getHex(), 0.12, 0.1));
    }
  }
  return joinGear(parts);
}

/** The handle: joint at the origin, running back along +z to an ice scraper at its far end. */
export function handleGeometry(data: GameData): THREE.BufferGeometry {
  const { longM } = data.tools.brush;
  const rod = (r: number, from: number, to: number, sides = 14): THREE.BufferGeometry =>
    moved(
      new THREE.CylinderGeometry(r, r, to - from, sides, 1).rotateX(Math.PI / 2),
      0,
      0,
      (from + to) / 2,
    );
  const parts = [
    asGear(moved(softBox(0.026, 0.024, 0.07, 0.01, 5), 0, 0, 0.025), PLASTIC, DARK),
    asGear(rod(0.0125, 0.05, longM - 0.05), METAL, 0x3f86d8),
    asGear(rod(0.016, 0.05, 0.085), PLASTIC, DARK),
  ];
  // Two foam grips, a little fatter in the middle.
  for (const [from, to] of [
    [0.24, 0.43],
    [longM - 0.33, longM - 0.1],
  ] as const) {
    const rows: THREE.Vector2[] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      const end = Math.min(1, Math.min(t, 1 - t) / 0.06);
      rows.push(
        new THREE.Vector2(
          0.0125 + 0.0055 * Math.sqrt(end) + 0.0012 * Math.sin(t * 40),
          t * (to - from),
        ),
      );
    }
    parts.push(
      asGear(
        moved(new THREE.LatheGeometry(rows, 14).rotateX(Math.PI / 2), 0, 0, from),
        NYLON,
        0x1d1f23,
        0.1,
      ),
    );
  }
  // The scraper: a clear, ribbed blade, flat to the same side as the bristles.
  const blade = new THREE.BoxGeometry(0.1, 0.009, 0.115, 12, 1, 6);
  const p = blade.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const t = p.getZ(i) / 0.115 + 0.5;
    p.setX(i, p.getX(i) * (0.42 + 0.58 * Math.min(1, t * 1.5)));
    p.setY(i, p.getY(i) * (1 - 0.75 * t) - 0.012 * t * t);
  }
  blade.computeVertexNormals();
  parts.push(asGear(moved(blade, 0, 0, longM + 0.02), PLASTIC, 0x9fd0ee));
  return joinGear(parts);
}

/** All of it in one piece, standing on its head with the handle leaning back, the way a shovel stands. */
export function brushGeometry(data: GameData): THREE.BufferGeometry {
  return joinGear([
    headGeometry(data),
    bristleGeometry(data),
    handleGeometry(data).translate(0, JOINT_M, 0),
  ]);
}
