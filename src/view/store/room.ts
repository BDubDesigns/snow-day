import * as THREE from 'three';
import { Rng } from '../../core/rng';
import type { GameData } from '../../data';
import { Pieces } from '../propKit';
import { BOARDS, CLOTH, FLOOR, IRON, LABEL, PAINT, RUG, WOOD_X, WOOD_Y, WOOD_Z } from './surface';

const PINE = 0xa98a62;
const DARK = 0x54402d;
const OAK = 0x866544;
const CREAM = 0xd9cfb8;
const SAGE = 0x53685a;
const BLACK = 0x1b1c1e;
const BRASS = 0xb08a45;
/** What tins, boxes and jars come in. No names on any of them. */
const GOODS = [0xa33a2c, 0x2f5d7c, 0xc98f35, 0x3f6b4a, 0xd8cdb4, 0x7b4a6b, 0x35424f, 0xb8622f];

export interface Room {
  /** Everything the light falls on, in one draw. */
  solid: THREE.BufferGeometry;
  /** The lamps' shades. The light on the tools shines past them, so they throw no shadow. */
  shades: THREE.BufferGeometry;
  /** Bulbs, the fire and the daylight outside, which make their own. */
  bright: THREE.BufferGeometry;
  /** Where the lamps hang. */
  lamps: THREE.Vector3[];
  /** The middle of the stove's window. */
  fire: THREE.Vector3;
  /** The middle of the window by the bench. */
  window: THREE.Vector3;
}

/** The hole a window or a door goes in: along the wall, and up. */
interface Hole {
  from: number;
  to: number;
  low: number;
  high: number;
}

/** Builds the store from the data's sizes. Everything lines up with what they bump into (core/store.ts). */
export function buildRoom({ store, career }: GameData): Room {
  const { room, door, solids, slots } = store;
  const solid = new Pieces();
  const bright = new Pieces();
  const shades = new Pieces();
  const rng = new Rng('store');
  const X = room.w / 2;
  const Z = room.d / 2;
  const H = room.h;
  const T = 0.14;

  // Floor and ceiling.
  solid.box(room.w, 0.04, room.d, { colour: 0x86684a, pattern: FLOOR, at: [0, -0.02, 0] });
  solid.box(room.w + 0.4, 0.04, room.d + 0.4, {
    colour: 0x9a8160,
    pattern: BOARDS,
    at: [0, H + 0.02, 0],
  });
  for (const z of [-2.1, -0.5, 1.1, 2.6])
    solid.box(room.w, 0.17, 0.15, { colour: DARK, pattern: WOOD_X, at: [0, H - 0.085, z] });

  /** A wall with holes in it, built up from the strips between them. `put` sets each strip in place. */
  const wall = (
    from: number,
    to: number,
    holes: Hole[],
    put: (along: number, y: number, long: number, tall: number) => void,
  ): void => {
    let at = from;
    for (const h of holes) {
      put((at + h.from) / 2, H / 2, h.from - at, H);
      if (h.low > 0) put((h.from + h.to) / 2, h.low / 2, h.to - h.from, h.low);
      put((h.from + h.to) / 2, (h.high + H) / 2, h.to - h.from, H - h.high);
      at = h.to;
    }
    put((at + to) / 2, H / 2, to - at, H);
  };

  // The back wall: bare pine boards, with the tools on it.
  solid.box(room.w, H, T, { colour: PINE, pattern: BOARDS, at: [0, H / 2, -Z - T / 2] });

  // The side and front walls: painted boards to waist height, and plaster over them.
  const RAIL = 1.02;
  const side = (x: number, holes: Hole[]): void => {
    const s = Math.sign(x);
    wall(-Z, Z, holes, (z, y, long, tall) => {
      solid.box(T, tall, long, { colour: CREAM, at: [x + (s * T) / 2, y, z] });
    });
    solid.box(0.022, RAIL, room.d, {
      colour: SAGE,
      pattern: BOARDS,
      at: [x - s * 0.011, RAIL / 2, 0],
    });
    solid.box(0.05, 0.05, room.d, { colour: 0x46584c, at: [x - s * 0.025, RAIL, 0] });
    solid.box(0.035, 0.13, room.d, { colour: 0x46584c, at: [x - s * 0.018, 0.065, 0] });
  };
  const WIN: Hole = { from: -1.35, to: -0.15, low: 1.12, high: 2.2 };
  side(-X, [WIN]);
  side(X, []);

  const DOOR: Hole = { from: door.x - door.w / 2, to: door.x + door.w / 2, low: 0, high: 2.1 };
  const FRONT: Hole = { from: -2.6, to: -1.1, low: 0.85, high: 2.15 };
  const OTHER: Hole = { from: 1.1, to: 2.6, low: 0.85, high: 2.15 };
  wall(-X, X, [FRONT, DOOR, OTHER], (x, y, long, tall) => {
    solid.box(long, tall, T, { colour: CREAM, at: [x, y, Z + T / 2] });
  });

  /** Snowy daylight, a frame and its bars. `across` turns it to face along the wall it's in. */
  const window = (h: Hole, wallAt: number, onSide: boolean): void => {
    const w = h.to - h.from;
    const tall = h.high - h.low;
    const mid = (h.from + h.to) / 2;
    const y = (h.low + h.high) / 2;
    const out = Math.sign(wallAt);
    const place = (a: number, up: number, deep: number): [number, number, number] =>
      onSide ? [wallAt + out * deep, up, a] : [a, up, wallAt + out * deep];
    const bar = (a: number, up: number, long: number, high: number, deep = 0.05): void => {
      const size: [number, number, number] = onSide ? [deep, high, long] : [long, high, deep];
      solid.box(...size, { colour: 0xe9e4d6, at: place(a, up, 0.02) });
    };
    // Sky, far trees and a bank of snow, all paler toward the bottom.
    const sky = 7;
    for (let i = 0; i < sky; i++) {
      const c = new THREE.Color(0xa9c3e2).lerp(new THREE.Color(0xe8eff8), i / (sky - 1));
      const size: [number, number, number] = onSide
        ? [0.01, (tall * 1.5) / sky, w * 2.2]
        : [w * 2.2, (tall * 1.5) / sky, 0.01];
      bright.box(...size, {
        colour: c.getHex(),
        at: place(mid, h.high + tall * 0.25 - ((i + 0.5) / sky) * tall * 1.5, 0.75),
      });
    }
    for (let i = 0; i < 9; i++) {
      const high = rng.range(0.35, 0.8) * tall;
      const a = mid + (i / 8 - 0.5) * w * 1.9 + rng.range(-0.06, 0.06);
      const g = new THREE.ConeGeometry(high * 0.26, high, 7);
      bright.add(g, {
        colour: new THREE.Color(0x4d6272).lerp(new THREE.Color(0x8aa0b4), rng.next()).getHex(),
        at: place(a, h.low + tall * 0.16 + high / 2, 0.66),
      });
    }
    bright.add(new THREE.SphereGeometry(1, 20, 10), {
      colour: 0xf4f8ff,
      at: place(mid, h.low - 0.08, 0.55),
      scale: onSide ? [0.1, tall * 0.34, w * 1.2] : [w * 1.2, tall * 0.34, 0.1],
    });
    bar(mid, h.low + 0.03, w, 0.06);
    bar(mid, h.high - 0.03, w, 0.06);
    bar(h.from + 0.03, y, 0.06, tall);
    bar(h.to - 0.03, y, 0.06, tall);
    bar(mid, y, 0.035, tall, 0.035);
    bar(mid, y + tall * 0.12, w, 0.035, 0.035);
    // The trim round it, and a sill to put things on.
    const trim = (a: number, up: number, long: number, high: number): void => {
      const size: [number, number, number] = onSide ? [0.03, high, long] : [long, high, 0.03];
      solid.box(...size, { colour: 0xe9e4d6, at: place(a, up, -0.015) });
    };
    trim(mid, h.high + 0.05, w + 0.24, 0.1);
    trim(h.from - 0.05, y, 0.1, tall);
    trim(h.to + 0.05, y, 0.1, tall);
    const sill: [number, number, number] = onSide
      ? [0.16, 0.035, w + 0.24]
      : [w + 0.24, 0.035, 0.16];
    solid.box(...sill, { colour: 0xe9e4d6, at: place(mid, h.low - 0.018, -0.03) });
  };
  window(WIN, -X, true);
  window(FRONT, Z, false);
  window(OTHER, Z, false);

  // The door: glass above, panels below, and the way back out to the snow.
  {
    const y = 2.1;
    const z = Z + 0.05;
    const w = door.w;
    bright.box(w - 0.3, 1, 0.01, { colour: 0xdfe9f6, at: [door.x, 1.42, z + 0.02] });
    for (const s of [-1, 1])
      solid.box(0.15, y, 0.05, {
        colour: 0x7a2f27,
        pattern: WOOD_Y,
        at: [door.x + s * (w / 2 - 0.075), y / 2, z],
      });
    solid.box(w - 0.2, 0.92, 0.045, { colour: 0x7a2f27, pattern: WOOD_Y, at: [door.x, 0.46, z] });
    solid.box(w - 0.5, 0.5, 0.06, { colour: 0x6a2720, pattern: WOOD_Y, at: [door.x, 0.48, z] });
    solid.box(w - 0.2, 0.18, 0.05, { colour: 0x7a2f27, pattern: WOOD_X, at: [door.x, 2.01, z] });
    solid.box(0.03, 1, 0.04, { colour: 0x7a2f27, pattern: WOOD_Y, at: [door.x, 1.42, z] });
    for (const s of [-1, 1])
      solid.box(0.12, y + 0.12, 0.035, {
        colour: 0xe9e4d6,
        at: [door.x + s * (w / 2 + 0.06), y / 2 + 0.06, Z - 0.017],
      });
    solid.box(w + 0.32, 0.14, 0.04, { colour: 0xe9e4d6, at: [door.x, y + 0.07, Z - 0.02] });
    solid.ball(0.032, { colour: BRASS, pattern: IRON, at: [door.x + w / 2 - 0.09, 1, z - 0.07] });
    solid.post(0.012, 0.012, 0.06, {
      colour: BRASS,
      pattern: IRON,
      at: [door.x + w / 2 - 0.09, 1, z - 0.04],
      turn: [Math.PI / 2, 0, 0],
    });
    // The bell on its spring.
    solid.post(0.034, 0.012, 0.045, {
      colour: BRASS,
      pattern: IRON,
      at: [door.x + 0.3, y - 0.1, Z - 0.07],
    });
    solid.box(0.012, 0.1, 0.012, {
      colour: BLACK,
      pattern: IRON,
      at: [door.x + 0.3, y - 0.03, Z - 0.05],
    });
    solid.box(1, 0.018, 0.62, { colour: 0x2c2a28, pattern: CLOTH, at: [door.x, 0.009, Z - 0.42] });
  }

  // The rug on the way to the tools.
  solid.box(1.5, 0.014, 2.5, { colour: 0x7c2a24, pattern: RUG, at: [0, 0.007, -0.55] });

  // A rail of dark wood the tools hang from, with a pair of pegs for each.
  const back = -Z;
  solid.box(room.w - 2.6, 1.66, 0.02, {
    colour: 0x44564f,
    pattern: BOARDS,
    at: [0, 1.25, back + 0.01],
  });
  for (const y of [2.1, 0.42])
    solid.box(room.w - 2.5, 0.1, 0.035, {
      colour: DARK,
      pattern: WOOD_X,
      at: [0, y, back + 0.022],
    });
  for (const { x, y } of slots.slice(0, career.shop.length)) {
    solid.post(0.013, 0.013, 0.1, {
      colour: BLACK,
      pattern: IRON,
      at: [x - 0.045, y, back + 0.05],
      turn: [Math.PI / 2, 0, 0],
    });
    solid.post(0.013, 0.013, 0.1, {
      colour: BLACK,
      pattern: IRON,
      at: [x + 0.045, y, back + 0.05],
      turn: [Math.PI / 2, 0, 0],
    });
  }

  const lamps: THREE.Vector3[] = [];
  for (const [x, z] of [
    [-1.15, -1.55],
    [1.15, -1.55],
    [0, 1.2],
  ] as const) {
    const y = 2.42;
    shades.post(0.006, 0.006, H - y, { colour: BLACK, at: [x, (H + y) / 2, z] }, 6);
    // Enamel shades: green outside, white in.
    const shade = new THREE.LatheGeometry(
      [
        [0.035, 0.1],
        [0.05, 0.07],
        [0.11, 0.03],
        [0.19, -0.035],
        [0.2, -0.05],
      ].map(([r, h]) => new THREE.Vector2(r, h)),
      28,
    );
    shades.add(shade, { colour: 0x2d4a3e, at: [x, y, z] });
    const inside = shade.clone();
    const n = inside.getAttribute('normal');
    for (let i = 0; i < n.count; i++) n.setXYZ(i, -n.getX(i), -n.getY(i), -n.getZ(i));
    const flip = inside.index as THREE.BufferAttribute;
    for (let i = 0; i < flip.count; i += 3) {
      const a = flip.getX(i);
      flip.setX(i, flip.getX(i + 1));
      flip.setX(i + 1, a);
    }
    bright.add(inside, { colour: 0xffe2b0, at: [x, y - 0.004, z], scale: 0.985 });
    bright.ball(0.045, { colour: 0xfff4da, at: [x, y - 0.02, z] }, 14);
    lamps.push(new THREE.Vector3(x, y - 0.06, z));
  }

  /** A row of things for sale on a shelf: tins, boxes and jars. */
  const row = (
    from: number,
    to: number,
    y: number,
    x: number,
    face: number,
    deep: number,
  ): void => {
    let z = from;
    while (z < to - 0.05) {
      const kind = rng.next();
      const colour = GOODS[Math.floor(rng.next() * GOODS.length)] as number;
      const many = 1 + Math.floor(rng.range(1, 4));
      const w = kind < 0.45 ? 0.095 : kind < 0.8 ? rng.range(0.11, 0.19) : 0.12;
      for (let i = 0; i < many && z + w < to; i++) {
        const at = z + w / 2;
        const jig = rng.range(-0.012, 0.012);
        if (kind < 0.45) {
          const tall = 0.125;
          solid.post(
            0.041,
            0.041,
            tall,
            { colour, pattern: LABEL, at: [x + jig, y + tall / 2, at] },
            16,
          );
          solid.post(
            0.043,
            0.043,
            0.006,
            { colour: 0xb9bcbd, pattern: IRON, at: [x + jig, y + tall, at] },
            16,
          );
          solid.post(
            0.0418,
            0.0418,
            0.055,
            { colour: 0xe6dcc4, pattern: LABEL, at: [x + jig, y + 0.06, at] },
            16,
          );
        } else if (kind < 0.8) {
          const tall = 0.16 + 0.07 * hashOf(colour);
          solid.box(deep * 0.6, tall, w - 0.012, {
            colour,
            pattern: LABEL,
            at: [x + jig, y + tall / 2, at],
          });
          solid.box(0.002, tall * 0.4, w * 0.62, {
            colour: 0xe6dcc4,
            pattern: LABEL,
            at: [x + jig + face * (deep * 0.3 + 0.001), y + tall * 0.55, at],
          });
        } else {
          solid.post(
            0.046,
            0.046,
            0.13,
            { colour: 0x8f5a2b, pattern: LABEL, at: [x + jig, y + 0.065, at] },
            16,
          );
          solid.post(
            0.048,
            0.048,
            0.028,
            { colour: BRASS, pattern: IRON, at: [x + jig, y + 0.14, at] },
            16,
          );
        }
        z += w + 0.012;
      }
      z += rng.range(0.03, 0.09);
    }
  };

  // The counter, with shelves up the wall behind it.
  {
    const { x, z, w, d } = solids.counter;
    solid.box(w - 0.08, 0.9, d - 0.08, { colour: 0x4a5e51, pattern: BOARDS, at: [x, 0.45, z] });
    solid.box(w - 0.04, 0.1, d - 0.04, { colour: 0x34443a, at: [x, 0.05, z] });
    solid.soft(w + 0.06, 0.05, d + 0.06, 0.012, {
      colour: OAK,
      pattern: WOOD_Z,
      at: [x, 0.925, z],
    });
    const top = 0.95;
    // The till: a painted steel body, a sloping row of keys, and a little window on top.
    const tz = z - 0.55;
    solid.soft(0.36, 0.14, 0.4, 0.02, {
      colour: 0x27556b,
      pattern: PAINT,
      at: [x + 0.04, top + 0.07, tz],
    });
    solid.soft(0.25, 0.2, 0.36, 0.03, {
      colour: 0x2f647d,
      pattern: PAINT,
      at: [x - 0.03, top + 0.22, tz],
      turn: [0, 0, -0.5],
    });
    solid.soft(0.09, 0.13, 0.3, 0.02, {
      colour: 0x27556b,
      pattern: PAINT,
      at: [x - 0.09, top + 0.37, tz],
    });
    bright.box(0.004, 0.06, 0.2, { colour: 0xf0e2bd, at: [x - 0.137, top + 0.385, tz] });
    for (let i = 0; i < 4; i++)
      for (let j = 0; j < 5; j++)
        solid.post(0.013, 0.013, 0.03, {
          colour: j === 4 ? 0xa33a2c : 0xe9e2cf,
          at: [x + 0.03 + i * 0.038, top + 0.325 - i * 0.021, tz - 0.12 + j * 0.06],
          turn: [0, 0, -0.5],
        });
    solid.box(0.012, 0.012, 0.09, {
      colour: BRASS,
      pattern: IRON,
      at: [x - 0.145, top + 0.07, tz],
    });
    // A brass bell to ring, a jar of sticks of candy, and a stack of paper bags.
    solid.post(0.05, 0.052, 0.012, { colour: BLACK, at: [x - 0.16, top + 0.006, z - 0.1] }, 20);
    solid.add(new THREE.SphereGeometry(0.044, 20, 10, 0, Math.PI * 2, 0, Math.PI / 2), {
      colour: 0xd0a650,
      pattern: IRON,
      at: [x - 0.16, top + 0.016, z - 0.1],
    });
    solid.post(0.006, 0.006, 0.02, {
      colour: 0xd0a650,
      pattern: IRON,
      at: [x - 0.16, top + 0.068, z - 0.1],
    });
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      solid.post(0.007, 0.007, 0.2, {
        colour: [0xb8382d, 0xe8e2d2, 0x3f7a55][i % 3] as number,
        pattern: LABEL,
        at: [x + Math.cos(a) * 0.022, top + 0.15, z + 0.3 + Math.sin(a) * 0.022],
        turn: [Math.sin(a) * 0.16, 0, -Math.cos(a) * 0.16],
      });
    }
    solid.post(
      0.052,
      0.056,
      0.12,
      { colour: 0xb7c3c6, pattern: LABEL, at: [x, top + 0.06, z + 0.3] },
      20,
    );
    for (let i = 0; i < 7; i++)
      solid.box(0.2, 0.012, 0.28, {
        colour: 0xb79468,
        pattern: CLOTH,
        at: [x + rng.range(-0.008, 0.008), top + 0.006 + i * 0.012, z + 0.72],
        turn: [0, rng.range(-0.06, 0.06), 0],
      });

    const wallX = X;
    for (const y of [1.22, 1.62, 2.02, 2.42]) {
      solid.box(0.24, 0.028, d + 0.3, { colour: OAK, pattern: WOOD_Z, at: [wallX - 0.12, y, z] });
      if (y < 2.4) row(z - d / 2 - 0.08, z + d / 2 + 0.08, y + 0.014, wallX - 0.13, -1, 0.2);
    }
    for (const s of [-1, 0, 1])
      solid.box(0.22, 1.32, 0.026, {
        colour: OAK,
        pattern: WOOD_Y,
        at: [wallX - 0.12, 1.8, z + s * (d / 2 + 0.14)],
      });
    // Baskets along the top.
    for (let i = 0; i < 4; i++)
      solid.post(
        0.09,
        0.12,
        0.16,
        { colour: 0xa57a45, pattern: CLOTH, at: [wallX - 0.13, 2.515, z - 0.9 + i * 0.6] },
        16,
      );
  }

  // Shelves by the door, with more of the same.
  {
    const { x, z, d } = solids.shelves;
    for (const s of [-1, 1])
      solid.box(0.36, 2, 0.03, { colour: OAK, pattern: WOOD_Y, at: [x, 1, z + (s * d) / 2] });
    for (const y of [0.16, 0.6, 1.04, 1.48, 1.92]) {
      solid.box(0.36, 0.028, d, { colour: OAK, pattern: WOOD_Z, at: [x, y, z] });
      if (y < 1.9) row(z - d / 2 + 0.05, z + d / 2 - 0.04, y + 0.014, x + 0.02, 1, 0.26);
    }
  }

  // A bench under the window: folded blankets, a lantern, and boots on the floor under it.
  {
    const { x, z, w, d } = solids.bench;
    solid.soft(w, 0.045, d, 0.01, { colour: OAK, pattern: WOOD_Z, at: [x, 0.5, z] });
    for (const sx of [-1, 1])
      for (const sz of [-1, 1])
        solid.box(0.06, 0.48, 0.06, {
          colour: DARK,
          pattern: WOOD_Y,
          at: [x + sx * (w / 2 - 0.05), 0.24, z + sz * (d / 2 - 0.08)],
        });
    [0x8c2f28, 0xd0c4a8, 0x34506a, 0x4d6a4f].forEach((colour, i) => {
      solid.soft(
        0.4,
        0.072,
        0.46,
        0.03,
        {
          colour,
          pattern: CLOTH,
          at: [x, 0.56 + i * 0.07, z + 0.42],
          turn: [0, rng.range(-0.05, 0.05), 0],
        },
        6,
      );
    });
    const lz = z - 0.35;
    solid.post(0.075, 0.07, 0.07, { colour: 0x8a2b23, pattern: PAINT, at: [x, 0.557, lz] }, 20);
    solid.post(0.05, 0.045, 0.045, { colour: 0x8a2b23, pattern: PAINT, at: [x, 0.77, lz] }, 20);
    bright.post(0.045, 0.045, 0.16, { colour: 0xffd9a0, at: [x, 0.67, lz] }, 16);
    for (const s of [-1, 1])
      solid.box(0.008, 0.24, 0.012, { colour: 0x8a2b23, at: [x, 0.68, lz + s * 0.075] });
    solid.add(new THREE.TorusGeometry(0.085, 0.004, 6, 24, Math.PI), {
      colour: BLACK,
      at: [x, 0.79, lz],
      turn: [0, Math.PI / 2, 0],
    });
    for (const s of [-0.62, -0.46, 0.1, 0.27]) {
      const bz = z + s;
      solid.soft(0.3, 0.09, 0.11, 0.04, {
        colour: 0x4c3727,
        pattern: CLOTH,
        at: [x + 0.06, 0.055, bz],
      });
      solid.soft(0.13, 0.26, 0.105, 0.045, {
        colour: 0x5d4430,
        pattern: CLOTH,
        at: [x - 0.03, 0.18, bz],
      });
      solid.soft(0.145, 0.05, 0.12, 0.024, {
        colour: 0xd9ccb0,
        pattern: CLOTH,
        at: [x - 0.03, 0.31, bz],
      });
    }
  }

  // The stove in the corner, on its stone, with the pipe going up through the ceiling.
  const s = solids.stove;
  {
    solid.box(s.w + 0.3, 0.05, s.d + 0.3, {
      colour: 0x6d6a66,
      pattern: PAINT,
      at: [s.x, 0.025, s.z],
    });
    solid.soft(s.w - 0.1, 0.5, s.d - 0.12, 0.05, {
      colour: BLACK,
      pattern: IRON,
      at: [s.x, 0.47, s.z],
    });
    solid.soft(s.w, 0.045, s.d, 0.018, { colour: 0x232427, pattern: IRON, at: [s.x, 0.745, s.z] });
    for (const a of [-1, 1])
      for (const b of [-1, 1])
        solid.post(0.02, 0.035, 0.2, {
          colour: BLACK,
          pattern: IRON,
          at: [s.x + a * (s.w / 2 - 0.12), 0.14, s.z + b * (s.d / 2 - 0.12)],
        });
    solid.post(
      0.075,
      0.075,
      H - 0.76,
      { colour: 0x26272a, pattern: IRON, at: [s.x, (H + 0.76) / 2, s.z - 0.08] },
      20,
    );
    for (const y of [0.8, 1.7, 2.75])
      solid.post(
        0.084,
        0.084,
        0.04,
        { colour: 0x303236, pattern: IRON, at: [s.x, y, s.z - 0.08] },
        20,
      );
    // Its door and the fire behind the glass.
    const fz = s.z + (s.d - 0.12) / 2;
    solid.soft(0.44, 0.34, 0.03, 0.012, {
      colour: 0x2b2c30,
      pattern: IRON,
      at: [s.x, 0.48, fz + 0.012],
    });
    bright.box(0.32, 0.2, 0.01, { colour: 0xff7a22, at: [s.x, 0.49, fz + 0.026] });
    for (let i = 0; i < 5; i++)
      bright.add(new THREE.ConeGeometry(0.03, rng.range(0.09, 0.16), 6), {
        colour: 0xffd06a,
        at: [s.x - 0.12 + i * 0.06, 0.45, fz + 0.03],
        scale: [1, 1, 0.12],
      });
    solid.box(0.018, 0.2, 0.012, { colour: BLACK, pattern: IRON, at: [s.x, 0.49, fz + 0.036] });
    solid.post(0.01, 0.01, 0.09, {
      colour: BRASS,
      pattern: IRON,
      at: [s.x + 0.18, 0.48, fz + 0.045],
      turn: [0, 0, Math.PI / 2],
    });
    // A kettle on top.
    solid.post(
      0.1,
      0.075,
      0.13,
      { colour: 0x2f5d7c, pattern: PAINT, at: [s.x + 0.17, 0.83, s.z + 0.12] },
      24,
    );
    solid.post(0.028, 0.014, 0.12, {
      colour: 0x2f5d7c,
      pattern: PAINT,
      at: [s.x + 0.29, 0.86, s.z + 0.12],
      turn: [0, 0, -0.8],
    });
    solid.add(new THREE.TorusGeometry(0.075, 0.007, 8, 24, Math.PI), {
      colour: BLACK,
      at: [s.x + 0.17, 0.88, s.z + 0.12],
    });
    // Firewood stacked beside it.
    for (let r = 0; r < 4; r++)
      for (let i = 0; i < 4 - (r % 2); i++) {
        const lx = s.x + 0.62 + (i + (r % 2) / 2) * 0.115;
        solid.post(
          0.054,
          0.056,
          0.4,
          {
            colour: 0x8a6843,
            pattern: WOOD_Z,
            at: [lx, 0.056 + r * 0.098, back + 0.27],
            turn: [Math.PI / 2, 0, 0],
          },
          9,
        );
      }
  }

  // Sacks of salt stacked in the other corner. Plain ones.
  {
    const { x, z } = solids.sacks;
    solid.box(1.02, 0.11, 0.7, { colour: 0x8d7350, pattern: WOOD_X, at: [x, 0.055, z] });
    for (let r = 0; r < 4; r++)
      for (let i = 0; i < 2; i++) {
        const at: [number, number, number] = [
          x - 0.25 + i * 0.5 + rng.range(-0.02, 0.02),
          0.18 + r * 0.135,
          z + rng.range(-0.03, 0.03),
        ];
        const turn: [number, number, number] = [0, rng.range(-0.07, 0.07), rng.range(-0.03, 0.03)];
        solid.soft(0.47, 0.15, 0.62, 0.07, { colour: 0xcfc6b2, pattern: CLOTH, at, turn }, 8);
        solid.soft(0.474, 0.152, 0.2, 0.07, { colour: 0x2f5d7c, pattern: CLOTH, at, turn }, 8);
      }
  }

  // A barrel by the door, with walking sticks and a broom in it.
  {
    const { x, z, w } = solids.barrel;
    const r = w / 2;
    solid.add(
      new THREE.LatheGeometry(
        [
          [r * 0.8, 0],
          [r * 0.95, 0.18],
          [r, 0.35],
          [r * 0.95, 0.52],
          [r * 0.82, 0.7],
          [r * 0.74, 0.7],
          [r * 0.74, 0.6],
          [0, 0.6],
        ].map(([a, y]) => new THREE.Vector2(a, y)),
        24,
      ),
      { colour: OAK, pattern: WOOD_Y, at: [x, 0, z] },
    );
    for (const y of [0.1, 0.24, 0.47, 0.61])
      solid.add(new THREE.TorusGeometry(r * (0.9 + 0.1 * Math.sin(y * 4.6)), 0.012, 6, 28), {
        colour: BLACK,
        pattern: IRON,
        at: [x, y, z],
        turn: [Math.PI / 2, 0, 0],
      });
    for (let i = 0; i < 5; i++) {
      const a = i * 1.3;
      solid.post(0.013, 0.015, 1.15, {
        colour: [0x7a5230, 0xa97c4b, 0x5d3f26][i % 3] as number,
        pattern: WOOD_Y,
        at: [x + Math.cos(a) * 0.1, 0.95, z + Math.sin(a) * 0.1],
        turn: [Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12],
      });
    }
  }

  // A sled on the wall over the salt, and snowshoes over the firewood.
  {
    const sx = 2.42;
    for (let i = -2; i <= 2; i++)
      solid.box(0.066, 1.1, 0.016, {
        colour: 0xa8443a,
        pattern: WOOD_Y,
        at: [sx + i * 0.095, 1.62, back + 0.06],
      });
    for (const y of [1.25, 1.6, 1.95])
      solid.box(0.46, 0.05, 0.03, { colour: 0xc79a5f, pattern: WOOD_X, at: [sx, y, back + 0.035] });
    for (const a of [-1, 1])
      solid.add(new THREE.TorusGeometry(0.1, 0.011, 8, 16, Math.PI), {
        colour: 0xc79a5f,
        pattern: WOOD_Y,
        at: [sx + a * 0.2, 2.14, back + 0.08],
        turn: [0, Math.PI / 2, 0],
      });
  }

  // Snowshoes over the firewood: a bent wood frame, two bars, and lacing.
  for (const a of [-1, 1]) {
    const m = new THREE.Matrix4().makeRotationZ(a * 0.24);
    solid.frame = m.setPosition(-1.35 + a * 0.13, 1.3, back + 0.05 + (a + 1) * 0.012);
    solid.add(new THREE.TorusGeometry(0.17, 0.011, 8, 32), {
      colour: 0xc79a5f,
      pattern: WOOD_Y,
      scale: [0.72, 1.75, 1],
    });
    solid.box(0.022, 0.36, 0.018, { colour: 0xc79a5f, pattern: WOOD_Y, at: [0, -0.44, 0] });
    for (const y of [-0.1, 0.12])
      solid.box(0.225, 0.02, 0.014, { colour: 0xc79a5f, pattern: WOOD_X, at: [0, y, 0] });
    for (let i = -6; i <= 6; i++)
      for (const lean of [-0.7, 0.7]) {
        const y = i * 0.042;
        const half = 0.12 * Math.sqrt(Math.max(0, 1 - (y / 0.29) ** 2));
        if (half > 0.03)
          solid.box((half * 2) / Math.cos(lean) - 0.03, 0.004, 0.004, {
            colour: 0xd8c8a2,
            at: [0, y, 0],
            turn: [0, 0, lean],
          });
      }
  }
  solid.frame = new THREE.Matrix4();

  return {
    solid: solid.geometry(),
    shades: shades.geometry(),
    bright: bright.geometry(),
    lamps,
    fire: new THREE.Vector3(s.x, 0.5, s.z + s.d / 2 + 0.15),
    window: new THREE.Vector3(-X + 0.15, 1.65, (WIN.from + WIN.to) / 2),
  };
}

/** A steady number from 0 to 1 for a colour, so every box in a row is the same height. */
const hashOf = (n: number): number => Math.abs(Math.sin(n) * 43758.5453) % 1;
