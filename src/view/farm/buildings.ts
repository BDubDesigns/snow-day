import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { barn, barnDoor, WAY } from '../leaving/barn';
import { type Glow, Pieces, PLANKS, SEAMS, SIDING, TRIM, WHITE } from '../propKit';
import { type HouseLook, windowAt } from '../yardProps';
import { longRoof, slab, quilt, type Slope } from '../houseKit';

// What stands about on a farm, each facing +z round the middle of its own ground: the barn, silos, the shed that's open down the
// front, an old tractor nobody's moved since it snowed, and the tall house they all go with.

interface Size {
  w: number;
  d: number;
  h: number;
}

const CONCRETE = 0xb9b6ad;
const STEEL = 0x8f989f;
const GREEN = 0x3f6b3c;
const TYRE = 0x23252a;
const YELLOW = 0xd0a93a;

export function building(is: string, p: Pieces, lit: Pieces, size: Size, glows: Glow[]): void {
  if (is === 'barn') shutBarn(p, lit, size, glows);
  else if (is === 'silo') silo(p, size);
  else if (is === 'shed') shed(p, size);
  else tractor(p);
}

/** The same barn as the one with the camper in it, with its doors shut. */
function shutBarn(p: Pieces, lit: Pieces, size: Size, glows: Glow[]): void {
  barn(p, lit, { ...size, x: 0, z: 0 }, glows);
  const { frame } = p;
  for (const s of [1, -1] as const) {
    const hinge = new THREE.Matrix4().makeTranslation((-s * WAY.w) / 2, 0, size.d / 2 - 0.02);
    p.frame = frame.clone().multiply(hinge);
    barnDoor(p, s);
  }
  p.frame = frame;
}

/** Poured concrete with iron hoops round it, a steel dome on top, and a chute for the ladder up the side. */
function silo(p: Pieces, { w, h }: Size): void {
  const r = w / 2;
  const wall = h - r * 0.75;
  p.add(new THREE.CylinderGeometry(r, r, wall, 18, 1, true), {
    ...{ colour: CONCRETE, pattern: SIDING, at: [0, wall / 2, 0] },
  });
  for (let y = 0.9; y < wall; y += 1.25)
    p.add(new THREE.CylinderGeometry(r + 0.025, r + 0.025, 0.07, 18, 1, true), {
      ...{ colour: 0x6d6a66, at: [0, y, 0], keep: true },
    });
  const dome = new THREE.SphereGeometry(r + 0.06, 18, 6, 0, Math.PI * 2, 0, Math.PI / 2);
  p.add(dome, { colour: STEEL, at: [0, wall, 0], scale: [1, 0.75, 1] });
  // Snow on it, slid round to one side where the sun doesn't get at it.
  p.add(dome, { colour: WHITE, at: [-0.06, wall + 0.14, -0.1], scale: [0.9, 0.78, 0.9] });
  p.box(0.85, wall - 0.6, 0.6, {
    ...{ colour: 0xa3a098, pattern: SIDING, at: [0, wall / 2 + 0.2, r + 0.14] },
  });
  p.soft(0.95, 0.2, 0.7, 0.09, { colour: WHITE, at: [0, wall - 0.02, r + 0.14] }, 3);
}

/** Three walls and a low roof on poles, with hay in one end of it and a wagon in the other. */
function shed(p: Pieces, { w, d, h }: Size): void {
  const [front, back] = [h * 0.86, h * 0.62];
  const wood = { colour: 0x8a7a69, pattern: PLANKS, keep: true };
  p.box(w, back, 0.1, { ...wood, at: [0, back / 2, -d / 2 + 0.05] });
  for (const s of [-1, 1]) {
    p.box(0.1, back, d - 0.2, { ...wood, at: [s * (w / 2 - 0.05), back / 2, 0] });
    p.box(0.1, front - back, d * 0.5, {
      ...{ ...wood, at: [s * (w / 2 - 0.05), (front + back) / 2 - 0.06, d * 0.22] },
    });
  }
  const bays = Math.max(2, Math.round(w / 4));
  for (let i = 0; i <= bays; i++)
    p.box(0.18, front, 0.18, {
      ...{ colour: 0x6b5b4b, at: [(i / bays - 0.5) * (w - 0.2), front / 2, d / 2 - 0.1] },
      keep: true,
    });
  p.box(w, 0.24, 0.1, { ...wood, at: [0, front - 0.1, d / 2] });
  // It's dark in there.
  p.box(w - 0.3, back - 0.1, 0.02, { colour: 0x2d2721, at: [0, back / 2, -d / 2 + 0.13] });
  p.box(w - 0.24, 0.03, d - 0.3, { colour: 0x4d4238, at: [0, 0.16, -0.05], keep: true });
  const over = 0.45;
  const fall = (front - back) / d;
  const slope: Slope = [
    [-w / 2 - over, front + fall * over, d / 2 + over],
    [w / 2 + over, front + fall * over, d / 2 + over],
    [-w / 2 - over, back - fall * over, -d / 2 - over],
    [w / 2 + over, back - fall * over, -d / 2 - over],
  ];
  slab(p, slope, 0.1, 0x59615f, SEAMS);
  quilt(p, slope, { deep: 0.28, bare: 0.1, seed: w, ragged: 0.08, over: 0.05 });
  const rng = new Rng(`shed ${String(w)}`);
  for (let i = 0; i < 5; i++)
    for (let j = 0; j < (i < 3 ? 2 : 1); j++)
      p.add(new THREE.CylinderGeometry(0.72, 0.72, 1.2, 10), {
        ...{ colour: 0xa98a4a, pattern: PLANKS, turn: [Math.PI / 2, 0, 0] },
        at: [-w / 2 + 1.05 + i * 1.5, 0.85 + j * 1.28, -d / 2 + 1 + rng.range(0, 0.25)],
      });
  // A hay wagon, backed in.
  const x = w / 2 - 2.2;
  p.box(2.1, 0.12, 4, { colour: 0x7a5a3c, pattern: PLANKS, at: [x, 0.98, -0.3], keep: true });
  p.box(2.1, 1, 0.08, { colour: 0x7a5a3c, pattern: PLANKS, at: [x, 1.5, -2.2], keep: true });
  for (const [sx, z] of [
    [-1, 1],
    [1, 1],
    [-1, -1.6],
    [1, -1.6],
  ] as const)
    wheel(p, x + sx * 0.95, z, 0.42, 0.18, 0xa23b2e);
}

function wheel(p: Pieces, x: number, z: number, r: number, wide: number, hub: number): void {
  const turn: [number, number, number] = [0, 0, Math.PI / 2];
  p.add(new THREE.CylinderGeometry(r, r, wide, 16), { colour: TYRE, snow: 0.5, at: [x, r, z], turn, keep: true }); // prettier-ignore
  p.add(new THREE.CylinderGeometry(r * 0.52, r * 0.52, wide + 0.03, 12), { colour: hub, at: [x, r, z], turn, keep: true }); // prettier-ignore
}

/** An old green one, with its seat and its hood under a foot of snow. */
function tractor(p: Pieces): void {
  const o = { colour: GREEN, keep: true };
  for (const s of [-1, 1]) {
    wheel(p, s * 0.78, -0.85, 0.72, 0.36, YELLOW);
    wheel(p, s * 0.55, 1.15, 0.38, 0.2, YELLOW);
    // A mudguard over each of the big ones, and what's on it.
    p.box(0.42, 0.05, 1.15, { ...o, at: [s * 0.78, 1.5, -0.85] });
    p.soft(0.46, 0.17, 1.2, 0.08, { colour: WHITE, at: [s * 0.78, 1.58, -0.85] }, 3);
  }
  p.box(0.62, 0.72, 1.9, { ...o, at: [0, 1.06, 0.75] });
  p.soft(0.72, 0.24, 1.96, 0.11, { colour: WHITE, at: [0, 1.5, 0.75] }, 4);
  p.box(0.56, 0.6, 0.05, { colour: 0x2b2e2c, at: [0, 1.04, 1.72], keep: true });
  p.box(0.6, 0.55, 1.1, { colour: 0x31402f, at: [0, 0.78, -0.6], keep: true });
  p.post(0.035, 0.035, 0.75, { colour: 0x2b2e2c, at: [0.16, 1.85, 0.95], keep: true }, 7);
  p.soft(0.5, 0.34, 0.46, 0.14, { colour: WHITE, at: [0, 1.28, -0.95] }, 3);
  p.box(0.48, 0.42, 0.07, { colour: 0x2b2e2c, at: [0, 1.42, -1.18], keep: true });
  // The wheel, on its long stalk.
  p.add(new THREE.CylinderGeometry(0.025, 0.025, 0.7, 6), { colour: 0x2b2e2c, at: [0, 1.52, -0.32], turn: [-0.9, 0, 0], keep: true }); // prettier-ignore
  p.add(new THREE.TorusGeometry(0.22, 0.022, 6, 16), { colour: 0x2b2e2c, at: [0, 1.74, -0.6], turn: [-0.55, 0, 0], keep: true }); // prettier-ignore
}

/** Two floors of narrow white boards, a steep roof with its point to the road, and a porch all along the front. */
export function farmhouse(p: Pieces, lit: Pieces, { w, d, h }: Size, look: HouseLook): void {
  const eave = h * 0.66;
  const front = d / 2;
  p.box(w, eave, d, { colour: look.wall, pattern: SIDING, at: [0, eave / 2, 0] });
  p.box(w + 0.06, 0.45, d + 0.06, { colour: 0x8d8f96, at: [0, 0.22, 0] });
  const gable = new THREE.Shape(
    [[-w / 2, eave], [w / 2, eave], [0, h]].map(([x, y]) => new THREE.Vector2(x, y)), // prettier-ignore
  );
  const end = new THREE.ExtrudeGeometry(gable, { depth: 0.1, bevelEnabled: false });
  p.add(end, { colour: look.wall, pattern: SIDING, at: [0, 0, front - 0.1] });
  p.add(end, { colour: look.wall, pattern: SIDING, at: [0, 0, -front] });
  longRoof(p, { w, d: d + 0.9, eave, top: h + 0.05, over: 0.4, colour: look.roof });
  for (const sx of [-1, 1])
    for (const sz of [-1, 1])
      p.box(0.18, eave, 0.18, { colour: TRIM, at: [(sx * w) / 2, eave / 2, (sz * d) / 2] });
  // Upstairs, up in the point, and either side of the door.
  for (const x of [-0.29, 0.29]) windowAt(p, lit, x * w, eave * 0.76, front, 0.9, 1.35, 0xffcf87);
  windowAt(p, lit, 0, h * 0.8, front, 0.7, 0.9, 0x8b99a8);
  for (const x of [-0.31, 0.31]) windowAt(p, lit, x * w, 1.75, front, 1.1, 1.4, 0xffcf87);
  p.box(1.16, 2.24, 0.08, { colour: TRIM, at: [0, 1.5, front] });
  p.box(0.96, 2.05, 0.08, { colour: look.door, at: [0, 1.42, front + 0.03] });
  for (const s of [-1, 1])
    for (const z of [-0.22, 0.24])
      for (const y of [1.75, eave * 0.76]) {
        const x = s * (w / 2 + 0.02);
        p.box(0.07, 1.5, 1.05, { colour: TRIM, at: [x, y, z * d] });
        lit.box(0.05, 1.3, 0.85, {
          colour: z > 0 ? 0xffcf87 : 0x8b99a8,
          at: [x * 1.005, y, z * d],
        });
      }
  // The porch: a floor, four posts and its own little roof, with last night's snow on that.
  const [deep, high] = [1.9, 2.85];
  p.box(w, 0.4, deep, { colour: 0x8e8678, pattern: PLANKS, at: [0, 0.2, front + deep / 2] });
  for (const x of [-0.47, -0.17, 0.17, 0.47])
    p.box(0.15, high - 0.4, 0.15, {
      colour: TRIM,
      at: [x * w, (high + 0.4) / 2, front + deep - 0.12],
    });
  p.box(w, 0.2, 0.12, { colour: TRIM, at: [0, high - 0.1, front + deep - 0.12] });
  const slope: Slope = [
    [-w / 2 - 0.25, high + 0.62, front],
    [w / 2 + 0.25, high + 0.62, front],
    [-w / 2 - 0.25, high - 0.02, front + deep + 0.25],
    [w / 2 + 0.25, high - 0.02, front + deep + 0.25],
  ];
  slab(p, slope, 0.09, look.roof);
  quilt(p, slope, { deep: 0.24, bare: 0.18, seed: 2.5, ragged: 0.14 });
  p.box(0.75, 2.2, 0.75, { colour: 0x8e5a48, at: [-w * 0.2, h - 0.2, -d * 0.22] });
  p.soft(0.88, 0.22, 0.88, 0.1, { colour: WHITE, at: [-w * 0.2, h + 0.95, -d * 0.22] }, 3);
}
