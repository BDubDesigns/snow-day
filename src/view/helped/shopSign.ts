import * as THREE from 'three';
import type { GameData } from '../../data';
import { words } from '../lettering';
import { type Glow, Pieces, PLANKS } from '../propKit';

// What Mr. Pruitt puts out once people can get round to the fix-it shop: a folding sign by the road, and the light on over
// the gate at the end of the walk.

const CREAM = 0xd9cfb2;
const INK = 0x24313f;
const RED = 0x9c2f24;
const WOOD = 0x6b5138;
/** One side of it (m), and how far it leans. */
const [W, H] = [0.86, 1.14];
const LEAN = 0.24;

/** Out on the strip between the sidewalk and the road, on the far side of the walk from the mailbox. */
export const signAt = ({ yard }: GameData): { x: number; z: number } => ({
  x: yard.path.x - 1.75,
  z: (yard.sidewalk?.z ?? 8.6) + 1.12,
});

/** The sign, standing on the ground at the origin. */
export function shopSign(): Pieces {
  const p = new Pieces();
  const half = Math.sin(LEAN) * H;
  for (const s of [1, -1]) {
    // Each side's built flat and facing out, then leaned in on the other.
    p.frame = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(-LEAN, s > 0 ? 0 : Math.PI, 0, 'YXZ'))
      .setPosition(0, 0, s * half * 0.98);
    p.box(W, H - 0.1, 0.022, { colour: CREAM, at: [0, H / 2 + 0.03, 0] });
    for (const x of [-1, 1])
      p.box(0.055, H + 0.02, 0.04, {
        colour: WOOD,
        pattern: PLANKS,
        at: [x * (W / 2 - 0.02), H / 2, 0],
      });
    for (const y of [H - 0.03, 0.11])
      p.box(W, 0.05, 0.036, { colour: WOOD, pattern: PLANKS, at: [0, y, 0] });
    words(p, 'FIX IT SHOP', [0, H - 0.2], 0.08, 0.013, INK, 1);
    words(p, 'OPEN', [0, H - 0.42], 0.185, 0.013, RED, 1);
    words(p, 'ROUND THE', [0, H - 0.65], 0.072, 0.013, INK, 1);
    words(p, 'BACK', [0, H - 0.78], 0.072, 0.013, INK, 1);
  }
  p.frame = new THREE.Matrix4();
  return p;
}

/** A lamp with a tin shade, on a bracket at the top of the gate. */
export function gateLamp({ yard }: GameData): { solid: Pieces; lit: Pieces; glow: Glow } | null {
  const gate = yard.blocks.find((b) => b.is === 'gate');
  if (!gate) return null;
  const solid = new Pieces();
  const lit = new Pieces();
  const [x, z] = [gate.x + gate.w / 2 - 0.12, gate.z + gate.d / 2];
  const y = gate.h + 0.16;
  const iron = 0x23272b;
  solid.box(0.07, 0.62, 0.07, { colour: WOOD, pattern: PLANKS, at: [x, gate.h - 0.05, z + 0.02] });
  solid.box(0.022, 0.022, 0.34, { colour: iron, at: [x, y + 0.07, z + 0.17] });
  solid.add(new THREE.ConeGeometry(0.13, 0.09, 14, 1, true), {
    colour: iron,
    at: [x, y + 0.015, z + 0.33],
  });
  lit.ball(0.042, { colour: 0xffe3b0, at: [x, y - 0.03, z + 0.33] }, 10);
  return { solid, lit, glow: { x, y: y - 0.04, z: z + 0.38, colour: 0xffb765, size: 2.1 } };
}
