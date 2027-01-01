import * as THREE from 'three';
import type { Box } from '../../data';
import { type Glow, type Pieces, PLANKS, SEAMS, WHITE } from '../propKit';

// An old red barn with a big way in at the front, where the camper is. Its doors are something else, since they open (leavingView.ts).

const RED = 0x8f3a31;
const TRIM = 0xe6e3da;
const DARK = 0x2b211b;
/** How wide and high the way in is, and how thick the walls are (m). */
export const WAY = { w: 3.5, h: 3.25 };
const THICK = 0.14;
/** The outline of its end: half the width and how high, from the eave up. */
const ends = (w: number, h: number): [number, number][] => [
  [w / 2, 0],
  [w / 2, h * 0.52],
  [w * 0.3, h * 0.81],
  [0, h],
  [-w * 0.3, h * 0.81],
  [-w / 2, h * 0.52],
  [-w / 2, 0],
];

function wall(w: number, h: number, open: boolean): THREE.BufferGeometry {
  const shape = new THREE.Shape(ends(w, h).map(([x, y]) => new THREE.Vector2(x, y)));
  if (open)
    shape.holes.push(
      new THREE.Path(
        (
          [
            [-WAY.w / 2, 0.001],
            [-WAY.w / 2, WAY.h],
            [WAY.w / 2, WAY.h],
            [WAY.w / 2, 0.001],
          ] as const
        ).map(([x, y]) => new THREE.Vector2(x, y)),
      ),
    );
  return new THREE.ExtrudeGeometry(shape, { depth: THICK, bevelEnabled: false });
}

/** All of it but the doors, with its front facing +z. */
export function barn(p: Pieces, lit: Pieces, { w, d, h }: Box, glows: Glow[]): void {
  const wood = { colour: RED, pattern: PLANKS, keep: true };
  const [front, half] = [d / 2, w / 2];
  const eave = h * 0.52;
  p.add(wall(w, h, true), { ...wood, at: [0, 0, front - THICK] });
  p.add(wall(w, h, false), { ...wood, at: [0, 0, -front] });
  for (const s of [-1, 1])
    p.box(THICK, eave, d - 0.02, { ...wood, at: [s * (half - THICK / 2), eave / 2, 0] });
  // Inside it's bare boards, and hardly any light gets to the back.
  p.box(w - 0.3, 0.03, d - 0.3, { colour: 0x4a3c30, at: [0, 0.015, 0], keep: true });
  p.box(w - 0.3, h * 0.8, 0.02, { colour: DARK, at: [0, h * 0.4, -front + THICK + 0.02] });
  for (const s of [-1, 1]) {
    p.box(0.02, eave, d - 0.3, { colour: 0x3a2c24, at: [s * (half - THICK - 0.02), eave / 2, 0] });
    for (let i = 0; i < 4; i++)
      p.box(0.16, eave, 0.16, {
        colour: 0x5a4636,
        at: [s * (half - 0.3), eave / 2, -front + 1.1 + i * 2.2],
      });
  }
  p.box(w - 0.3, 0.05, d - 0.3, { colour: 0x2f251f, at: [0, eave + 0.02, 0] });
  // Hay in the corner, where there's room for it beside what's parked there.
  if (!p.far)
    for (const [x, y, z] of [
      [-2.75, 0.25, 2.9],
      [-2.75, 0.25, 1.85],
      [-2.75, 0.73, 2.4],
    ] as const)
      p.soft(0.72, 0.46, 1, 0.05, { colour: 0xb99a55, pattern: PLANKS, at: [x, y, z] }, 2);

  // The roof: two slopes a side, a little past the walls, with last night's snow on it.
  const at = ends(w, h);
  for (const s of [-1, 1])
    for (const [i, snowM] of [
      [1, 0.17],
      [2, 0.3],
    ] as const) {
      const [x0, y0] = at[i] as [number, number];
      const [x1, y1] = at[i + 1] as [number, number];
      const over = i === 1 ? 0.22 : 0.05;
      const long = Math.hypot(x1 - x0, y1 - y0);
      const [ux, uy] = [(x1 - x0) / long, (y1 - y0) / long];
      const [ax, ay] = [x0 - ux * over, y0 - uy * over];
      const [mx, my] = [(ax + x1) / 2, (ay + y1) / 2];
      const tilt = Math.atan2(y1 - y0, x0 - x1);
      const turn: [number, number, number] = [0, 0, -s * tilt];
      const up = (by: number): [number, number, number] => [s * (mx + uy * by), my - ux * by, 0];
      p.box(long + over, 0.07, d + 0.7, {
        ...{ colour: 0x565b60, pattern: SEAMS, at: up(0.04), turn, keep: true },
      });
      p.soft(
        ...([long + over + 0.03, snowM, d + 0.78, snowM * 0.45] as const),
        { colour: WHITE, at: up(0.07 + snowM / 2), turn, keep: true },
        4,
      );
    }
  p.soft(1, 0.3, d + 0.74, 0.14, { colour: WHITE, at: [0, h + 0.28, 0], keep: true }, 4);

  // White boards along every edge, and round the way in.
  const z = front + 0.03;
  const trim = { colour: TRIM, keep: true };
  for (const s of [-1, 1]) {
    p.box(0.17, eave, 0.07, { ...trim, at: [s * (half - 0.08), eave / 2, z] });
    p.box(0.17, WAY.h + 0.1, 0.08, { ...trim, at: [s * (WAY.w / 2 + 0.08), WAY.h / 2, z] });
    for (const i of [1, 2]) {
      const [x0, y0] = at[i] as [number, number];
      const [x1, y1] = at[i + 1] as [number, number];
      p.box(Math.hypot(x1 - x0, y1 - y0) + 0.06, 0.17, 0.07, {
        ...{ ...trim, at: [(s * (x0 + x1)) / 2, (y0 + y1) / 2 - 0.1, z] },
        turn: [0, 0, s * Math.atan2(y1 - y0, x1 - x0)],
      });
    }
  }
  p.box(WAY.w + 0.35, 0.2, 0.09, { ...trim, at: [0, WAY.h + 0.08, z] });
  // The door to the loft, with a cross on it, and the beam they hoist things up on.
  const loft = WAY.h + 1.18;
  p.box(1.25, 1.3, 0.05, { colour: 0x7c3029, pattern: PLANKS, at: [0, loft, z] });
  for (const s of [-1, 1]) {
    p.box(1.75, 0.1, 0.03, { ...trim, at: [0, loft, z + 0.035], turn: [0, 0, s * 0.82] });
    p.box(0.11, 1.4, 0.05, { ...trim, at: [s * 0.66, loft, z + 0.03] });
    p.box(1.4, 0.11, 0.05, { ...trim, at: [0, loft + s * 0.68, z + 0.03] });
  }
  p.box(0.16, 0.18, 1.1, { colour: 0x5a4636, at: [0, h - 0.52, front + 0.5] });
  p.soft(0.17, 0.1, 1.05, 0.04, { colour: WHITE, at: [0, h - 0.4, front + 0.5] }, 2);
  // A lamp over the way in.
  p.post(0.17, 0.05, 0.12, { colour: 0x2e3a34, at: [0, WAY.h + 0.42, front + 0.3] }, 10);
  p.box(0.04, 0.04, 0.3, { colour: 0x2e3a34, at: [0, WAY.h + 0.48, front + 0.15] });
  lit.ball(0.055, { colour: 0xffdba0, at: [0, WAY.h + 0.35, front + 0.3] }, 8);
  glows.push({ x: 0, y: WAY.h + 0.33, z: front + 0.32, colour: 0xffc98a, size: 1.5 });
}

/** One of its two doors, hung on its left edge, or its right with `s` -1. It faces +z when it's shut. */
export function barnDoor(p: Pieces, s: 1 | -1): void {
  const [w, h] = [WAY.w / 2 - 0.01, WAY.h - 0.06];
  const mid = (s * w) / 2;
  p.box(w, h, 0.06, { colour: RED, pattern: PLANKS, at: [mid, h / 2 + 0.05, 0] });
  const trim = { colour: TRIM, keep: true };
  for (const f of [-1, 1]) {
    const z = f * 0.045;
    for (const x of [0.07, w - 0.07])
      p.box(0.14, h, 0.04, { ...trim, at: [s * x, h / 2 + 0.05, z] });
    for (const y of [0.12, h / 2 + 0.05, h - 0.02])
      p.box(w, 0.14, 0.04, { ...trim, at: [mid, y, z] });
    for (const [y, lean] of [
      [h * 0.27 + 0.05, 1],
      [h * 0.75 + 0.03, -1],
    ] as const)
      p.box(Math.hypot(w, h / 2) - 0.3, 0.11, 0.03, {
        ...{ ...trim, at: [mid, y, z] },
        turn: [0, 0, lean * s * Math.atan2(h / 2, w)],
      });
  }
  p.box(0.05, 0.34, 0.07, { colour: 0x26292c, at: [s * (w - 0.17), 1.15, 0.09] });
}
