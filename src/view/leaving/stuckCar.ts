import * as THREE from 'three';
import { Bumps } from '../../core/ground';
import type { CarShape } from '../../core/carShape';
import { type Pieces, WHITE } from '../propKit';

// The cars out front of the bar as they look from down the street, and the snow that's still on them close up.

/** The snow's lower on the side by the sidewalk, which is its -x. */
const side = -1;

/** One of them, with a bit of snow on its roof. It faces +z. */
export function hulk(p: Pieces, paint: number, tag?: number): void {
  const at = (x: number, y: number, z: number): [number, number, number] => [x, y, z];
  p.box(1.5, 0.3, 3.3, { colour: 0x1d2024, at: at(0, 0.18, 0), keep: true });
  p.box(1.62, 0.5, 3.9, { colour: paint, at: at(0, 0.55, 0) });
  // The cabin leans in toward the roof, with glass all round it.
  p.add(new THREE.CylinderGeometry(0.82, 1.08, 0.46, 4, 1).rotateY(Math.PI / 4), {
    colour: 0x2b333c,
    at: at(0, 1.1, -0.2),
    scale: [1, 1, 1.55],
  });
  p.soft(1.2, 0.1, 1.85, 0.05, { colour: paint, at: at(0, 1.36, -0.2) }, 3);
  p.soft(1.16, 0.26, 1.72, 0.12, { colour: WHITE, at: at(side * -0.05, 1.5, -0.24) }, 4);
  p.box(0.2, 0.14, 0.09, { colour: paint, at: at(side * 0.95, 1, 0.62) });
  p.soft(0.2, 0.1, 0.13, 0.04, { colour: WHITE, at: at(side * 0.95, 1.1, 0.62) }, 2);
  const mast = { colour: 0x2a2d31, turn: [-0.12, 0, side * 0.05] as [number, number, number] };
  p.twig(0.014, 0.009, 1.05, { ...mast, at: at(side * -0.6, 1.5, 0.95) }, 4);
  if (tag) p.ball(0.07, { colour: tag, at: at(side * -0.625, 2.02, 0.89), keep: true }, 6);
}

/** What the plow left up against it when it went by on its +x side: a long mound, with a bit of roof showing. */
export function mound(p: Pieces, id: string): void {
  const [across, long] = [13, 23];
  const bumps = new Bumps(`stuck${id}`);
  const [pos, index]: [number[], number[]] = [[], []];
  for (let b = 0; b < long; b++)
    for (let a = 0; a < across; a++) {
      const [u, v] = [(a / (across - 1)) * 2 - 1, (b / (long - 1)) * 2 - 1];
      const [mx, mz] = [u * 1.3 - 0.35, v * 3.1];
      const swell = (1 - Math.abs(u) ** 2.6) * (1 - v ** 4);
      // The wind has scooped it out along one side, down to the glass and the mirror.
      const bare = Math.exp(-(((mx - side * 0.95) / 0.5) ** 2) - ((mz - 0.2) / 1.05) ** 2);
      // And a little of the windscreen shows from the street.
      const glass = Math.exp(-((mx / 0.62) ** 2) - ((mz - 1.05) / 0.6) ** 2);
      const y = swell * (1.22 + 0.16 * bumps.at(mx * 0.9, mz * 0.8) - 0.5 * bare - 0.4 * glass);
      pos.push(mx, Math.max(0, y), mz);
      if (a === across - 1 || b === long - 1) continue;
      const k = b * across + a;
      index.push(k, k + across, k + 1, k + 1, k + across, k + across + 1);
    }
  const mound = new THREE.BufferGeometry();
  mound.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  mound.setIndex(index);
  mound.computeVertexNormals();
  p.add(mound, { colour: WHITE, at: [0, 0, 0] });
}

/** How thick it lies on top, and how far in from the edge it's that thick (m). */
const LIES = { roof: 0.24, deck: 0.17, edgeM: 0.2 };

/** What's lying on one of them, from its bonnet to its boot. They never brush that off, and it all goes to work with them. */
export function blanket(p: Pieces, shape: CarShape, id: string): void {
  const [across, long] = [17, 41];
  const bumps = new Bumps(`on${id}`);
  const [pos, deep, index]: [number[], number[], number[]] = [[], [], []];
  /** Out past its corners, which are round. */
  const low: boolean[] = [];
  for (let b = 0; b < long; b++)
    for (let a = 0; a < across; a++) {
      const [x, z] = [
        ((a / (across - 1)) * 2 - 1) * (shape.halfW - 0.07),
        ((b / (long - 1)) * 2 - 1) * (shape.halfD - 0.24),
      ];
      const top = shape.top(x, z);
      const inside = Math.min(1, Math.max(0, -shape.outside(x, z) - 0.04) / LIES.edgeM);
      // It slides off the glass, and there's none down the sides of the cabin.
      const e = 0.07;
      const steep = Math.hypot(
        shape.top(x + e, z) - shape.top(x - e, z),
        shape.top(x, z + e) - shape.top(x, z - e),
      );
      const holds = Math.max(0, 1 - steep * 5.5);
      const lies = top > 1.1 ? LIES.roof : LIES.deck;
      const d = lies * Math.sqrt(inside) * holds * (1 + 0.3 * bumps.at(x * 1.7, z * 1.5));
      deep.push(d);
      low.push(top < 0.3);
      pos.push(x, top + d - 0.012, z);
    }
  for (let b = 0; b < long - 1; b++)
    for (let a = 0; a < across - 1; a++) {
      const k = b * across + a;
      const all = [k, k + 1, k + across, k + across + 1];
      const highs = all.map((n) => pos[n * 3 + 1] as number);
      // It hangs a little over the glass, and nothing hangs down over the bumpers.
      const over = Math.max(...highs) - Math.min(...highs) > 0.2 && Math.min(...highs) < 0.8;
      if (over || all.every((n) => (deep[n] as number) < 0.02) || all.some((n) => low[n])) continue;
      index.push(k, k + across, k + 1, k + 1, k + across, k + across + 1);
    }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(index);
  geo.computeVertexNormals();
  p.add(geo, { colour: WHITE });
}

/** The thing on its aerial that they find it by. */
export function aerial(p: Pieces, colour?: number): void {
  p.twig(0.011, 0.006, 1, { colour: 0x2a2d31, at: [0.6, 1.42, 0.92], turn: [-0.12, 0, -0.04] }, 5);
  if (colour !== undefined) p.ball(0.06, { colour, at: [0.62, 1.93, 0.86] }, 12);
}
