import * as THREE from 'three';
import { Rng } from '../core/rng';
import type { Yard } from '../data';
import { words } from './lettering';
import {
  board,
  cut,
  longRoof,
  PAINTED,
  quilt,
  SHADY,
  slab,
  type Slope,
  type Spot,
  stand,
} from './houseKit';
import { BOARDS, BULBS, type Glow, type Pieces, PLANKS, WHITE } from './propKit';
import { sash } from './townHall';

// The Grange hall: a long white hall with its end to the street, a red roof, and a bell in a little tower over the
// door. It stands up high on its footing, which is what all the steps are for.

const WALL = 0xe6e8e4;
const ROOF = 0x8a3a30;
const DOOR = 0x2f4a3b;
const FOOTING = 0x8b8d8c;
const BOX = 0x8d867b;
const BRASS = 0xb98d3c;
const LETTERS = 0x2b3a34;

/** How high the side walls go, and how far the roof hangs over them, and over the front (m). */
const EAVE = 4.35;
const OVER = 0.45;
/** The tower: how wide, how far back from the front, and where its deck, its openings' top and its point are (m). */
const TOWER = { w: 1.75, inM: 1.25, deck: 7.35, sill: 7.6, head: 8.75, top: 10.35 };
/** The little roof over the door: how wide it is, how far out it comes, its beam, and its point (m). */
const HOOD = { half: 2.2, beam: 3.25, top: 4.2 };

/** The whole of it, but for the steps. Returns the top of the stovepipe. */
export function* grange(
  p: Pieces,
  lit: Pieces,
  yard: Yard,
  glows: Glow[],
): Generator<void, THREE.Vector3> {
  const { house: hall, porch } = yard.boxes;
  const front = hall.z + hall.d / 2;
  const floor = porch?.h ?? 0.8;
  const half = hall.w / 2;
  const home = new THREE.Matrix4();
  p.frame = lit.frame = home;

  p.box(hall.w, EAVE, hall.d, { colour: WALL, pattern: BOARDS, at: [hall.x, EAVE / 2, hall.z] });
  p.box(hall.w + 0.08, floor - 0.12, hall.d + 0.08, {
    colour: FOOTING,
    at: [hall.x, (floor - 0.12) / 2, hall.z],
  });
  p.box(hall.w + 0.14, 0.12, hall.d + 0.14, {
    colour: PAINTED,
    at: [hall.x, floor - 0.08, hall.z],
  });
  // Both ends, up into the point.
  const point: Spot[] = [
    [-half, EAVE],
    [half, EAVE],
    [0, hall.h],
  ];
  const pitch = (hall.h - EAVE) / half;
  for (const s of [1, -1]) {
    stand(p, lit, hall.x, hall.z + (s * hall.d) / 2, s > 0 ? 0 : Math.PI);
    p.add(cut(point, 0), { colour: WALL, pattern: BOARDS });
    for (const x of [-1, 1])
      p.box(0.18, EAVE - floor, 0.05, {
        colour: PAINTED,
        at: [x * (half - 0.08), (EAVE + floor) / 2, 0.02],
      });
  }
  p.frame = new THREE.Matrix4().makeTranslation(hall.x, 0, hall.z);
  longRoof(p, {
    w: hall.w,
    d: hall.d + OVER * 2,
    eave: EAVE,
    top: hall.h,
    over: OVER,
    colour: ROOF,
  });
  // White boards up under the edge of the roof.
  stand(p, lit, hall.x, front + OVER, 0);
  for (const s of [-1, 1])
    board(p, [0, hall.h - 0.1], [s * (half + OVER), EAVE - pitch * OVER - 0.1], 0.2, 0.05, -0.03);
  yield;

  // The front: a tall window either side of the door, a small one up in the point, and its name.
  stand(p, lit, hall.x, front, 0);
  for (const s of [-1, 1])
    sash(p, lit, { x: s * 3.62, y: floor + 1.6, w: 0.98, h: 1.95, panes: true });
  sash(p, lit, { x: 0, y: 5.75, w: 0.72, h: 0.92, panes: true, dim: true });
  p.box(4.3, 0.5, 0.05, { colour: PAINTED, at: [0, 4.78, 0.03] });
  p.box(4.42, 0.06, 0.09, { colour: LETTERS, at: [0, 5.05, 0.045] });
  p.box(4.42, 0.06, 0.09, { colour: LETTERS, at: [0, 4.51, 0.045] });
  words(p, 'GRANGE HALL', [0, 4.78], 0.3, 0.06, LETTERS);
  doors(p, lit, floor);
  const glow = (x: number, y: number, z: number, size: number): void => {
    glows.push({ x: hall.x + x, y, z: front + z, colour: 0xffb765, size });
  };
  for (const s of [-1, 1]) glow(s * 3.62, floor + 1.5, 0.3, 2.6);
  // Down each side, four of the same.
  for (const s of [-1, 1]) {
    stand(p, lit, hall.x + s * half, hall.z, (s * Math.PI) / 2);
    for (const x of [-3.3, -1.1, 1.1, 3.3])
      sash(p, lit, { x, y: floor + 1.6, w: 0.9, h: 1.95, panes: true, dim: x > 0 === s > 0 });
  }
  p.frame = lit.frame = home;
  yield;

  if (porch) {
    const { x, z, w, d } = porch;
    // The footing, and boards on it. The roof over them keeps most of the snow off.
    p.box(w, floor - 0.06, d, { colour: FOOTING, at: [x, (floor - 0.06) / 2, z] });
    p.box(w + 0.06, 0.06, d + 0.03, {
      colour: BOX,
      pattern: PLANKS,
      at: [x, floor - 0.03, z + 0.015],
    });
    for (const s of [-1, 1])
      p.soft(
        0.6,
        0.09,
        d * 0.4,
        0.04,
        { colour: WHITE, at: [x + s * (w / 2 - 0.34), floor + 0.02, z + d * 0.27] },
        6,
      );
    hood(p, lit, x, z, d, floor, glows);
  }
  tower(p, hall.x, front - TOWER.inM);
  // A stovepipe near the back, with a hat on.
  const pipe = new THREE.Vector3(hall.x + 2.6, 7.35, hall.z - 2.4);
  p.post(0.11, 0.11, 2, { colour: 0x4c5157, at: [pipe.x, pipe.y - 1, pipe.z] }, 12);
  p.add(new THREE.ConeGeometry(0.24, 0.16, 12), {
    colour: 0x3f4449,
    at: [pipe.x, pipe.y + 0.16, pipe.z],
  });
  p.ball(0.2, { colour: WHITE, at: [pipe.x, pipe.y + 0.22, pipe.z], scale: [1, 0.45, 1] }, 10);
  return pipe.add(new THREE.Vector3(0, 0.25, 0));
}

/** A pair of doors with glass in the top of them, a light over, and a wreath on each. */
function doors(p: Pieces, lit: Pieces, floor: number): void {
  const [w, h] = [0.86, 2.1];
  for (const s of [-1, 1])
    p.box(0.16, h + 0.56, 0.08, {
      colour: PAINTED,
      at: [s * (w + 0.1), floor + h / 2 + 0.28, 0.03],
    });
  p.box(w * 2 + 0.56, 0.16, 0.12, { colour: PAINTED, at: [0, floor + h + 0.6, 0.05] });
  p.box(w * 2 + 0.06, 0.09, 0.09, { colour: PAINTED, at: [0, floor + h + 0.05, 0.03] });
  lit.box(w * 2, 0.38, 0.01, { colour: 0xf3c27d, at: [0, floor + h + 0.3, 0.02] });
  for (const x of [-0.5, 0, 0.5])
    p.box(0.03, 0.38, 0.02, { colour: PAINTED, at: [x * w * 1.35, floor + h + 0.3, 0.03] });
  const rng = new Rng('grange-doors');
  for (const s of [-1, 1]) {
    const x = s * (w / 2 + 0.01);
    p.box(w, h, 0.05, { colour: DOOR, at: [x, floor + h / 2, 0.03] });
    p.box(w - 0.24, 0.92, 0.015, { colour: SHADY, at: [x, floor + 1.45, 0.058] });
    lit.box(w - 0.3, 0.86, 0.006, { colour: 0xf4c27c, at: [x, floor + 1.45, 0.069] });
    for (const dy of [-0.14, 0.14])
      p.box(w - 0.3, 0.025, 0.015, { colour: DOOR, at: [x, floor + 1.45 + dy, 0.074] });
    p.box(w - 0.26, 0.56, 0.015, { colour: 0x263d31, at: [x, floor + 0.55, 0.058] });
    // A long brass bar to pull it by.
    p.post(0.016, 0.016, 0.36, { colour: BRASS, at: [s * 0.1, floor + 1.08, 0.11] }, 8);
    const [wx, wy] = [x, floor + 1.52];
    p.add(new THREE.TorusGeometry(0.2, 0.07, 7, 20), {
      colour: 0x26502f,
      snow: 0.35,
      at: [wx, wy, 0.13],
    });
    for (let i = 0; i < 26; i++) {
      const a = rng.range(0, Math.PI * 2);
      const r = 0.2 + rng.range(-0.07, 0.08);
      p.add(new THREE.ConeGeometry(0.014, 0.1, 4), {
        colour: [0x2f6238, 0x3a7443, 0x214a2b][i % 3] as number,
        at: [wx + Math.cos(a) * r, wy + Math.sin(a) * r, 0.16 + rng.range(0, 0.04)],
        turn: [rng.range(0.4, 1.4), 0, a - Math.PI / 2 + rng.range(-0.8, 0.8)],
      });
    }
    p.ball(0.06, { colour: 0xb3262a, at: [wx, wy - 0.2, 0.2] }, 8);
  }
}

/** A roof over the door with a point to the street, on four posts, and a lamp hung under it. */
function hood(
  p: Pieces,
  lit: Pieces,
  x: number,
  z: number,
  d: number,
  floor: number,
  glows: Glow[],
): void {
  const back = z - d / 2;
  const out = z + d / 2 + 0.32;
  const { half, beam, top } = HOOD;
  const at = z + d / 2 - 0.13;
  for (const s of [-1, 1]) {
    p.box(0.17, beam - floor, 0.17, {
      colour: PAINTED,
      at: [x + s * (half - 0.08), (beam + floor) / 2, at],
    });
    p.box(0.25, 0.14, 0.25, { colour: PAINTED, at: [x + s * (half - 0.08), floor + 0.07, at] });
    p.box(0.25, 0.1, 0.25, { colour: PAINTED, at: [x + s * (half - 0.08), beam - 0.05, at] });
    p.box(0.1, beam - floor, 0.06, {
      colour: PAINTED,
      at: [x + s * (half - 0.08), (beam + floor) / 2, back + 0.03],
    });
    p.box(0.14, 0.24, d, { colour: PAINTED, at: [x + s * (half - 0.08), beam + 0.12, z] });
    // A brace from each post to the beam.
    p.frame = new THREE.Matrix4().makeTranslation(x, 0, at);
    board(p, [s * (half - 0.14), beam - 0.62], [s * (half - 0.72), beam - 0.02], 0.09, 0.07, 0);
    p.frame = new THREE.Matrix4();
  }
  p.box(half * 2 + 0.02, 0.26, 0.16, { colour: PAINTED, at: [x, beam + 0.12, at] });
  p.box(half * 2, 0.03, d, { colour: SHADY, pattern: PLANKS, at: [x, beam + 0.2, z] });
  const reach = half + 0.26;
  const low = beam + 0.2;
  for (const s of [-1, 1]) {
    const slope: Slope = [
      [x, top, out],
      [x, top, back],
      [x + s * reach, low, out],
      [x + s * reach, low, back],
    ];
    slab(p, slope, 0.07, ROOF);
    quilt(p, slope, { deep: 0.22, bare: 0.26, ragged: 0.16, seed: 11 + s });
  }
  p.frame = new THREE.Matrix4().makeTranslation(x, 0, at + 0.06);
  p.add(
    cut(
      [
        [-reach + 0.12, low],
        [reach - 0.12, low],
        [0, top - 0.04],
      ],
      0,
    ),
    { colour: WALL, pattern: BOARDS },
  );
  p.frame = new THREE.Matrix4().makeTranslation(x, 0, out);
  for (const s of [-1, 1]) board(p, [0, top - 0.06], [s * reach, low - 0.06], 0.16, 0.045, -0.02);
  p.frame = new THREE.Matrix4();
  // Bulbs along the front of it.
  const n = 15;
  for (let i = 0; i <= n; i++) {
    const t = (i / n) * 2 - 1;
    const spot = { x: x + t * reach, y: top - 0.2 - Math.abs(t) * (top - low), z: out + 0.03 };
    const colour = BULBS[i % BULBS.length] as number;
    if (lit.far)
      lit.add(new THREE.OctahedronGeometry(0.05), {
        colour,
        at: [spot.x, spot.y, spot.z],
        keep: true,
      });
    else lit.ball(0.042, { colour, at: [spot.x, spot.y, spot.z] }, 6);
    glows.push({ ...spot, z: spot.z + 0.03, colour, size: 0.42 });
  }
  p.post(0.012, 0.012, 0.4, { colour: 0x23272b, at: [x, beam - 0.02, z + 0.15] }, 5);
  p.add(new THREE.ConeGeometry(0.17, 0.12, 12), {
    colour: 0x23272b,
    at: [x, beam - 0.22, z + 0.15],
  });
  lit.ball(0.075, { colour: 0xffe3b0, at: [x, beam - 0.32, z + 0.15] }, 10);
  glows.push({ x, y: beam - 0.32, z: z + 0.3, colour: 0xffb765, size: 2.6 });
}

/** The bell tower: boarded up to a sill, open on four sides under a steep roof, with the bell in it. */
function tower(p: Pieces, x: number, z: number): void {
  const { w, deck, sill, head, top } = TOWER;
  const from = 5.9;
  p.frame = new THREE.Matrix4().makeTranslation(x, 0, z);
  p.box(w, deck - from, w, {
    colour: WALL,
    pattern: BOARDS,
    at: [0, (deck + from) / 2, 0],
    keep: true,
  });
  p.box(w + 0.18, 0.12, w + 0.18, { colour: PAINTED, at: [0, deck, 0], keep: true });
  p.box(w - 0.1, 0.04, w - 0.1, { colour: WHITE, at: [0, deck + 0.08, 0] });
  const at = w / 2 - 0.1;
  for (const a of [-1, 1])
    for (const b of [-1, 1])
      p.box(0.18, head - deck, 0.18, {
        colour: PAINTED,
        at: [a * at, (head + deck) / 2, b * at],
        keep: true,
      });
  for (const s of [-1, 1])
    for (const turn of [0, Math.PI / 2]) {
      const side = (y: number, tall: number, thick: number): void => {
        p.box(w - 0.3, tall, thick, {
          colour: PAINTED,
          at: turn ? [s * at, y, 0] : [0, y, s * at],
          turn: [0, turn, 0],
        });
      };
      side(sill + 0.1, 0.09, 0.09);
      side(sill - 0.08, 0.06, 0.06);
      side(head - 0.08, 0.2, 0.12);
    }
  p.box(w + 0.3, 0.12, w + 0.3, { colour: PAINTED, at: [0, head + 0.04, 0], keep: true });
  // Four sides to its roof, with the snow slid down off the point.
  const cone = (r: number, h: number): THREE.BufferGeometry =>
    new THREE.ConeGeometry(r * Math.SQRT2, h, 4, 1).rotateY(Math.PI / 4).toNonIndexed();
  const roof = cone(w / 2 + 0.28, top - head - 0.1);
  roof.computeVertexNormals();
  p.add(roof, { colour: ROOF, at: [0, (top + head + 0.1) / 2, 0], keep: true });
  const reach = w / 2 + 0.28;
  const [low, high] = [head + 0.1, top];
  const up = (t: number): number => low + (high - low) * t;
  const wide = (t: number): number => reach * (1 - t);
  for (const [i, turn] of [0, Math.PI / 2, Math.PI, -Math.PI / 2].entries()) {
    const was = p.frame.clone();
    p.frame = was.clone().multiply(new THREE.Matrix4().makeRotationY(turn));
    const [a, b] = [0.62, 0.02];
    quilt(
      p,
      [
        [-wide(a), up(a), wide(a)],
        [wide(a), up(a), wide(a)],
        [-wide(b), up(b), wide(b)],
        [wide(b), up(b), wide(b)],
      ],
      { deep: 0.13, bare: 0.12, ragged: 0.08, seed: 41 + i },
    );
    p.frame = was;
  }
  p.post(0.02, 0.012, 0.6, { colour: 0x2b2f35, at: [0, top + 0.24, 0] }, 6);
  p.ball(0.06, { colour: BRASS, at: [0, top + 0.12, 0] }, 10);
  // The bell, on a beam across, and its wheel.
  p.box(w - 0.3, 0.09, 0.09, { colour: 0x5a4a3c, at: [0, head - 0.24, 0] });
  const bell = new THREE.LatheGeometry(
    [
      [0, 0.42],
      [0.1, 0.41],
      [0.16, 0.34],
      [0.19, 0.18],
      [0.25, 0.05],
      [0.31, 0],
    ].map(([r, y]) => new THREE.Vector2(r, y)),
    18,
  );
  const both = bell.clone();
  p.add(bell, { colour: BRASS, at: [0, head - 0.72, 0], keep: true });
  // Its inside, for anybody looking up.
  p.add(both.scale(-0.97, 1, 0.97), { colour: 0x6b5227, at: [0, head - 0.73, 0] });
  p.ball(0.05, { colour: 0x3a3128, at: [0, head - 0.72, 0] }, 8);
  p.frame = new THREE.Matrix4();
}
