import * as THREE from 'three';
import { along } from '../../core/carShape';
import { Bumps } from '../../core/ground';
import type { Vehicle } from '../../data';
import { BODY, CABIN, METAL, TRIM } from '../car/body';
import { wheel } from '../car/parts';
import { softBox } from '../propKit';
import { AMBER, type Corner, LENS, Panels, PLAIN, RED, RUSTY, SNOW } from './panels';

// An old square-shouldered pickup, one panel at a time with a real gap between each, the way it was bolted
// together. Measured from its middle on the ground: x to its left, z toward its nose. All its sizes come from
// the data's, and what's written here is how each part is shaped.

const BLACK = 0x0b0c0d;
const CHROME = 0xb9bec2;
/** Half the gap between two panels (m). */
const GAP = 0.004;
/** How far the edge of a panel turns in, and over what width (m). */
const FOLD = 0.014;

const smooth = (from: number, to: number, v: number): number => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const steps = (from: number, to: number, n: number): number[] =>
  Array.from({ length: n + 1 }, (_, i) => mix(from, to, i / n));

type Size = Vehicle['size'];
type Shape = Vehicle['body'];

/** Where everything on it is, worked out once from the data. */
interface Plan extends Shape {
  hw: number;
  hd: number;
  axles: readonly [number, number];
  /** The front of the bonnet, and the plane of the grille. */
  face: number;
  /** Where the windscreen meets the roof, and the back window does. */
  roofZ: readonly [number, number];
  /** How high the pillars go before the roof starts to round over. */
  railM: number;
  hoodW: number;
}

function planOf({ w, d }: Size, body: Shape, frontM: number, rearM: number): Plan {
  return {
    ...body,
    hw: w / 2,
    hd: d / 2,
    axles: [frontM, -rearM],
    face: d / 2 - 0.13,
    roofZ: [body.cowlZ - 0.6, body.cabZ + 0.085],
    railM: body.roofM - 0.055,
    hoodW: w / 2 - 0.19,
  };
}

/** The highest a side goes there: level along the cab and the box, and down along the wing to the nose. */
const topAt = (s: Plan, z: number): number =>
  z < s.cowlZ ? s.beltM : mix(s.beltM, s.noseM, smooth(s.cowlZ - 0.4, s.face + 0.3, z));

/** How far out its side stands at a height, tucked under at the bottom with a crease along the waist. */
function sideX(s: Plan, y: number, top: number): number {
  const { hw, sillM, waistM } = s;
  if (y > waistM) {
    const u = (y - waistM) / (top - waistM);
    return (
      hw -
      along(
        [
          [0, 0.002],
          [0.08, 0.013],
          [0.5, 0.02],
          [0.85, 0.034],
          [1, 0.072],
        ],
        u,
      )
    );
  }
  return (
    hw -
    along(
      [
        [sillM, 0.085],
        [sillM + 0.03, 0.045],
        [sillM + 0.12, 0.016],
        [mix(sillM, waistM, 0.65), 0.004],
        [waistM, 0],
      ],
      y,
    )
  );
}

/** How high the bottom edge is there: the sill, or up over a wheel. */
function lowAt(s: Plan, z: number): number {
  let low = s.sillM;
  for (const a of s.axles) {
    const d = Math.abs(z - a);
    // Squared off a little, the way they were.
    if (d < s.archM)
      low = Math.max(low, s.tyre.r + s.archM * (1 - (d / s.archM) ** 2.7) ** (1 / 2.7) * 0.98);
  }
  return low;
}

interface SideOf {
  from: number;
  to: number;
  kind?: number;
  colour?: number;
  /** What the top edge does: turns in under the glass, runs in to the bonnet, or makes the rail of the box. */
  top: 'glass' | 'wing' | 'rail';
  /** Somebody backed into something. How far in a spot is (m). */
  dent?: (z: number, y: number) => number;
}

/** One panel down its side. */
function side(p: Panels, s: Plan, way: number, o: SideOf): void {
  const [from, to] = [o.from + GAP, o.to - GAP];
  const at = [from, from + 0.003, from + FOLD, to - FOLD, to - 0.003, to];
  const n = Math.max(2, Math.round((to - from) / 0.13));
  at.push(...steps(from + 0.05, to - 0.05, n));
  for (const a of s.axles)
    for (let i = 0; i <= 20; i++) at.push(a - s.archM * Math.cos((i / 20) * Math.PI));
  const zs = at
    .filter((z) => z >= from && z <= to)
    .sort((a, b) => a - b)
    .filter((z, i, all) => i === 0 || z - (all[i - 1] as number) > 0.0015);
  const nose = o.top === 'wing' ? 0.075 : 0;
  const rows = zs.map((z): Corner[] => {
    const top = topAt(s, z);
    const low = lowAt(s, z);
    const over = low > s.sillM + 0.01;
    const end = Math.min(z - from, to - z);
    // It folds in at both ends, and rounds right into the front of a wing.
    const fold = FOLD * (1 - Math.sqrt(1 - (1 - Math.min(1, end / FOLD)) ** 2));
    const r = Math.max(0, z - (to - nose));
    const round = nose ? nose - Math.sqrt(Math.max(0, nose * nose - r * r)) : 0;
    const edge = Math.max(0, 1 - end / 0.05) * 0.5;
    const cut = (y: number, inset = 0): Corner => {
      const h = Math.max(low, y);
      const lip = over ? 0.016 * Math.max(0, 1 - (h - low) / 0.045) : 0;
      const x = sideX(s, h, top) + lip - fold - round - inset - (o.dent?.(z, h) ?? 0);
      const under = Math.max(0, 1 - (h - low) / 0.07);
      return [way * x, h, z, Math.min(1, edge + under * (over ? 0.95 : 0.8))];
    };
    const { sillM, waistM } = s;
    const list = [
      cut(low, 0.03),
      cut(low),
      ...[0.012, 0.03, 0.06, 0.12, 0.2].map((h) => cut(sillM + h)),
      ...steps(sillM + 0.27, waistM - 0.03, 3).map((y) => cut(y)),
      ...[-0.01, 0, 0.008, 0.02].map((h) => cut(waistM + h)),
      ...[0.3, 0.55, 0.75, 0.88, 0.96, 1].map((u) => cut(mix(waistM, top, u))),
    ];
    const out = sideX(s, top, top) - fold - round;
    const inTo = (x: number, y: number, worn = 0): Corner => [
      way * (Math.min(x, out) - (x < out ? 0 : 0.001)),
      y - fold * 0.7,
      z,
      worn,
    ];
    if (o.top === 'wing') {
      const w = s.hoodW + 0.006;
      list.push(
        inTo(out - 0.02, top + 0.009),
        inTo(mix(out, w, 0.55), top + 0.014),
        inTo(w + 0.006, top + 0.012, 0.3),
        inTo(w, top + 0.004, 0.5),
        inTo(w, top - 0.03, 0.6),
      );
    } else if (o.top === 'rail') {
      const w = s.bed.w / 2;
      list.push(
        inTo(out - 0.012, top + 0.008, 0.2),
        inTo(w + 0.012, top + 0.01, 0.4),
        inTo(w, top + 0.002, 0.6),
        inTo(w, top - 0.05, 0.4),
      );
    } else list.push(inTo(out - 0.012, top + 0.006), inTo(out - 0.05, top + 0.004));
    return list;
  });
  p.sheet(rows, o.kind ?? BODY, o.colour ?? s.paint, [way, 0.2, 0]);
}

/** A flat frame with a hole in it, cut from a sheet and laid on whatever plane `m` says. */
function frame(
  p: Panels,
  outline: readonly (readonly [number, number])[],
  hole: readonly (readonly [number, number])[] | null,
  m: THREE.Matrix4,
  thick: number,
  kind: number,
  colour: number,
  worn = 0.12,
): void {
  const path = (pts: readonly (readonly [number, number])[], r: number): THREE.Vector2[] => {
    // Each corner is rounded off a little.
    const out: THREE.Vector2[] = [];
    pts.forEach((c, i) => {
      const [a, b] = [pts[(i + pts.length - 1) % pts.length], pts[(i + 1) % pts.length]] as [
        readonly [number, number],
        readonly [number, number],
      ];
      const v = new THREE.Vector2(...c);
      const near = (to: readonly [number, number]): THREE.Vector2 => {
        const d = new THREE.Vector2(...to).sub(v);
        return v.clone().addScaledVector(d, Math.min(0.45, r / d.length()));
      };
      const [p0, p1] = [near(a), near(b)];
      for (const t of [0, 0.25, 0.5, 0.75, 1])
        out.push(
          p0
            .clone()
            .multiplyScalar((1 - t) ** 2)
            .addScaledVector(v, 2 * t * (1 - t))
            .addScaledVector(p1, t * t),
        );
    });
    return out;
  };
  const shape = new THREE.Shape(path(outline, 0.035));
  if (hole) shape.holes.push(new THREE.Path(path(hole, 0.045)));
  const bevel = 0.007;
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: thick - bevel * 2,
    bevelThickness: bevel,
    bevelSize: bevel,
    bevelOffset: -bevel,
    bevelSegments: 2,
  });
  p.place(geo, m, kind, colour, worn);
}

/** A pane, filling a hole in a frame. It's drawn after everything you can see through it. */
function pane(
  glass: Panels,
  hole: readonly (readonly [number, number])[],
  m: THREE.Matrix4,
  at: number,
): void {
  const geo = new THREE.ShapeGeometry(
    new THREE.Shape(hole.map(([a, b]) => new THREE.Vector2(a, b))),
  );
  geo.translate(0, 0, at);
  glass.place(geo, m, 0, 0xffffff);
}

/** The top half of the cab: pillars, doors, glass and roof. */
function cab(p: Panels, glass: Panels, s: Plan): void {
  const { beltM, railM, cowlZ, cabZ, roofZ } = s;
  const foot = s.hw - 0.1;
  const lean = 0.135 / (railM - beltM);
  const [front, back] = roofZ;
  /** Along the side of it, z and height, leaning in toward the roof. */
  const flank = (way: number): THREE.Matrix4 =>
    new THREE.Matrix4()
      .makeBasis(
        new THREE.Vector3(0, 0, 1),
        new THREE.Vector3(-way * lean, 1, 0),
        new THREE.Vector3(way, 0, 0),
      )
      .setPosition(way * (foot + lean * beltM - 0.036), 0, 0);
  const slope = (cowlZ - 0.02 - front) / (railM - beltM);
  const screen = (y: number): number => cowlZ - 0.02 - slope * (y - beltM);
  const doorBack = -0.285;
  const [lo, hi] = [beltM + 0.002, railM];
  // The cab's own metal, with a hole for the door and its window in one.
  const inner = [
    [screen(lo) - 0.062, lo - 0.05],
    [screen(hi - 0.035) - 0.052, hi - 0.035],
    [doorBack, hi - 0.035],
    [doorBack, lo - 0.05],
  ] as const;
  const outer = [
    [screen(lo - 0.05), lo - 0.05],
    [screen(hi), hi],
    [back, hi],
    [cabZ + 0.004, lo - 0.05],
  ] as const;
  const g = 0.008;
  const door = [
    [screen(lo) - 0.062 - g * 1.4, lo],
    [screen(hi - 0.035) - 0.052 - g, hi - 0.035 - g],
    [doorBack + g, hi - 0.035 - g],
    [doorBack + g, lo],
  ] as const;
  const [w0, w1] = [lo + 0.028, hi - 0.035 - 0.05];
  const light = [
    [screen(w0) - 0.13, w0],
    [screen(w1) - 0.105, w1],
    [doorBack + 0.05, w1],
    [doorBack + 0.05, w0],
  ] as const;
  for (const way of [1, -1]) {
    const m = flank(way);
    // One door came off some other truck.
    const colour = way < 0 ? s.odd : s.paint;
    frame(p, outer, inner, m, 0.036, PLAIN, s.paint);
    frame(p, door, light, m, 0.034, PLAIN, colour);
    pane(glass, light, m, 0.014);
    // The black rubber behind the gap, and the little window that swings out.
    const seal = m.clone().multiply(new THREE.Matrix4().makeTranslation(0, 0, -0.012));
    frame(p, inner, light, seal, 0.02, TRIM, BLACK);
    const post = 0.52;
    const [y0, y1] = [w0, w1 - 0.02];
    const bar = new THREE.BoxGeometry(0.018, y1 - y0, 0.02);
    p.place(bar.translate(post, (y0 + y1) / 2, 0.018), m, METAL, 0x55595d);
    // A gutter over the doors.
    p.box(
      [0.022, 0.016, front - back - 0.02],
      [way * (foot - lean * (railM - beltM) + 0.008), railM + 0.004, (front + back) / 2],
      PLAIN,
      s.paint,
      { worn: 0.5 },
    );
  }
  /** Across it: x, and how far up a leaning plane. */
  const across = (z0: number, z1: number, ahead: number): THREE.Matrix4 => {
    const up = new THREE.Vector3(0, railM - beltM, z1 - z0);
    const x = new THREE.Vector3(ahead, 0, 0);
    const v = up.clone().normalize();
    return new THREE.Matrix4().makeBasis(x, v, x.clone().cross(v)).setPosition(0, beltM, z0);
  };
  for (const [z0, z1, ahead] of [
    [cowlZ - 0.05, front - 0.03, 1],
    [cabZ + 0.034, back + 0.03, -1],
  ] as const) {
    const m = across(z0, z1, ahead);
    const long = Math.hypot(railM - beltM, z1 - z0);
    const [wide, narrow] = [foot - 0.012, foot - 0.135 - 0.012];
    const at = (v: number, inset: number): number => mix(wide, narrow, v / long) - inset;
    const edge = ahead > 0 ? 0.04 : 0.16;
    const [v0, v1] = [ahead > 0 ? 0.035 : 0.09, long - (ahead > 0 ? 0.04 : 0.09)];
    const hole = [
      [-at(v0, edge), v0],
      [at(v0, edge), v0],
      [at(v1, edge), v1],
      [-at(v1, edge), v1],
    ] as const;
    const rim = [
      [-at(-0.02, 0), -0.02],
      [at(-0.02, 0), -0.02],
      [at(long, 0), long],
      [-at(long, 0), long],
    ] as const;
    frame(p, rim, hole, m, 0.03, PLAIN, s.paint);
    // Its rubber, a finger wide all round.
    const small = (by: number): [number, number][] => [
      [-at(v0, edge + by), v0 + by],
      [at(v0, edge + by), v0 + by],
      [at(v1, edge + by), v1 - by],
      [-at(v1, edge + by), v1 - by],
    ];
    frame(p, small(-0.006), small(0.016), m, 0.036, TRIM, BLACK);
    pane(glass, small(0.006), m, 0.022);
  }
  roof(p, s, foot - 0.135);
}

function roof(p: Panels, s: Plan, half: number): void {
  const { railM, roofM, roofZ } = s;
  const [front, back] = [roofZ[0] + 0.012, roofZ[1] - 0.012];
  const spread = [-1, -0.985, -0.95, -0.88, -0.7, -0.4, 0, 0.4, 0.7, 0.88, 0.95, 0.985, 1];
  const rows = spread.map((v) =>
    spread.map((u): Corner => {
      const off = Math.max(Math.abs(u), Math.abs(v));
      // Nearly flat, and over at the edges.
      const y =
        mix(roofM, railM + 0.028, (u * u * 0.55 + v * v * 0.45) ** 1.3) -
        0.024 * smooth(0.86, 1, off) ** 2;
      const round = 0.05 * Math.max(0, Math.abs(u) + Math.abs(v) - 1.55);
      return [
        u * (half + 0.012 - round),
        y,
        mix(back, front, (v + 1) / 2) - Math.sign(v) * round,
        smooth(0.9, 1, off) * 0.55,
      ];
    }),
  );
  p.sheet(rows, PLAIN, s.paint, [0, 1, 0]);
}

/** The bonnet: a flat top with a wide, shallow step along the middle. */
function hood(p: Panels, s: Plan): void {
  const { cowlZ, face, hoodW: w } = s;
  const [from, to] = [cowlZ + 0.02, face + 0.012];
  const zs = [from, from + 0.004, from + 0.02, ...steps(from + 0.09, to - 0.1, 7)];
  zs.push(to - 0.05, to - 0.025, to - 0.01, to - 0.002, to, to);
  const xs = [1, 0.994, 0.97, 0.9, 0.75, 0.62, 0.585, 0.55, 0.52, 0.3, 0];
  const line = [
    ...xs,
    ...xs
      .slice(0, -1)
      .reverse()
      .map((x) => -x),
  ];
  const rows = zs.map((z, j) =>
    line.map((u): Corner => {
      const top = topAt(s, z);
      const nose = Math.max(0, (z - (to - 0.05)) / 0.05);
      const drop = 0.05 * (1 - Math.sqrt(Math.max(0, 1 - nose * nose)));
      const a = Math.abs(u);
      const y =
        top +
        0.016 +
        0.02 * (1 - a * a) +
        0.013 * (1 - smooth(0.54, 0.6, a)) -
        0.012 * smooth(0.97, 1, a) -
        (j === 0 ? 0.014 : 0) -
        drop -
        (j === zs.length - 1 ? 0.05 : 0);
      const edge = Math.max(smooth(0.93, 1, a), smooth(to - 0.13, to, z), j < 2 ? 0.6 : 0);
      return [u * (w - GAP), y, z, edge * 0.75];
    }),
  );
  p.sheet(rows, PLAIN, s.paint, [0, 1, 0.1]);
  // The vents in front of the windscreen.
  p.box([w * 2, 0.02, 0.07], [0, s.beltM - 0.004, cowlZ - 0.008], TRIM, 0x17191a);
}

/** Its face: a bright surround, a grille of bars, and square lamps. */
function nose(p: Panels, s: Plan): void {
  const { face, noseM, hw } = s;
  const [lo, hi] = [0.735, noseM - 0.062];
  const mid = (lo + hi) / 2;
  const wide = hw - 0.1;
  const flat = new THREE.Matrix4().makeTranslation(0, 0, face - 0.03);
  const rect = (x: number, y0: number, y1: number): [number, number][] => [
    [-x, y0],
    [x, y0],
    [x, y1],
    [-x, y1],
  ];
  frame(
    p,
    rect(wide + 0.028, 0.6, noseM + 0.004),
    rect(wide - 0.018, lo, hi),
    flat,
    0.03,
    PLAIN,
    s.paint,
  );
  p.box([wide * 2, hi - lo + 0.02, 0.02], [0, mid, face - 0.075], TRIM, 0x050506);
  // The surround, one strip a side, and it isn't all there any more.
  p.box([wide * 2 - 0.02, 0.018, 0.03], [0, hi - 0.004, face + 0.002], METAL, CHROME, {
    worn: 0.3,
  });
  p.box([wide * 2 - 0.02, 0.018, 0.03], [0, lo + 0.004, face + 0.002], METAL, CHROME, {
    worn: 0.45,
  });
  const lamp = wide - 0.155;
  const bars = lamp - 0.15;
  for (const way of [1, -1])
    p.box([0.016, hi - lo, 0.03], [way * (wide - 0.012), mid, face + 0.002], METAL, CHROME, {
      worn: 0.3,
    });
  for (let i = 1; i <= 5; i++)
    p.box(
      [bars * 2, 0.014, 0.022],
      [0, mix(lo, hi, i / 6), face - 0.016 - (i === 4 ? 0.012 : 0)],
      METAL,
      0x8f9598,
      // Something's had a go at one of them.
      { worn: 0.3, turn: [0, 0, i === 4 ? 0.02 : 0] },
    );
  for (const x of [-0.24, 0, 0.24])
    p.box([0.012, hi - lo - 0.02, 0.016], [x, mid, face - 0.026], METAL, 0x6e7477);
  for (const way of [1, -1]) {
    const at = way * lamp;
    p.box([0.262, hi - lo - 0.03, 0.05], [at, mid, face - 0.03], METAL, 0x9aa0a4, { worn: 0.35 });
    p.add(softBox(0.216, 0.158, 0.03, 0.014, 5), LENS, 0xe8edf0, [at, mid + 0.022, face - 0.004]);
    p.add(softBox(0.216, 0.036, 0.024, 0.01, 3), AMBER, 0xd9761a, [at, mid - 0.088, face - 0.004]);
  }
}

/** A pressed steel bumper, pulled round at the ends. `way` is 1 at the front. */
function frontBumper(p: Panels, s: Plan): void {
  const rows: readonly (readonly [number, number])[] = [
    [0.655, -0.075],
    [0.668, -0.02],
    [0.66, -0.004],
    [0.64, 0],
    [0.585, 0.004],
    [0.53, 0],
    [0.505, -0.008],
    [0.492, -0.03],
    [0.495, -0.075],
  ];
  const list = steps(-1, 1, 28).map((u) =>
    rows.map(([y, z]): Corner => {
      const x = u * (s.hw + 0.004);
      const back = 0.035 * u * u + 0.09 * smooth(0.86, 1, Math.abs(u)) ** 2;
      // It has met a post at some point, and it hangs a little low on that side.
      const dent = 0.045 * Math.exp(-(((x + 0.52) / 0.13) ** 2));
      return [x, y + x * 0.014, s.hd - 0.006 - back - dent + z, 0.35 + 0.4 * (z < -0.02 ? 1 : 0)];
    }),
  );
  p.sheet(list, METAL, CHROME, [0, 0, 1]);
  p.box([0.32, 0.15, 0.01], [0.02, 0.585, s.hd + 0.004], PLAIN, 0xd8dbd8, { turn: [0, 0, 0.03] });
  for (const way of [1, -1])
    p.box([0.07, 0.07, 0.2], [way * 0.42, 0.56, s.hd - 0.16], RUSTY, 0x2c2623);
}

/** The box on the back, inside and out, with last night's snow still in it. */
function bed(p: Panels, s: Plan): void {
  const { bed: b, beltM, axles, archM } = s;
  const half = b.w / 2;
  const [mid, long] = [(b.from + b.to) / 2, b.to - b.from];
  const floor = b.floorM;
  p.box([b.w, 0.03, long - 0.02], [0, floor - 0.015, mid], RUSTY, 0x4d5a4f, { worn: 0.4 });
  for (let i = -4; i <= 4; i++)
    p.box([0.05, 0.014, long - 0.06], [i * 0.17, floor + 0.006, mid], RUSTY, 0x55625a);
  const wall = beltM - floor;
  for (const way of [1, -1]) {
    p.box([0.012, wall, long - 0.02], [way * half, floor + wall / 2 - 0.02, mid], PLAIN, s.paint, {
      worn: 0.35,
    });
    // Over the wheel.
    p.add(softBox(0.24, 0.24, archM * 2 + 0.06, 0.05, 4), PLAIN, s.paint, [
      way * (half - 0.11),
      floor + 0.09,
      axles[1],
    ]);
  }
  p.box(
    [half * 2 + 0.2, wall + 0.12, 0.024],
    [0, floor + wall / 2 - 0.05, b.to - 0.016],
    PLAIN,
    s.paint,
    {
      worn: 0.4,
    },
  );
  p.box([half * 2 + 0.02, 0.028, 0.045], [0, beltM + 0.002, b.to - 0.026], PLAIN, s.paint, {
    worn: 0.7,
  });
  tailgate(p, s);
  // A spare that's lived there for years, half under the snow.
  const spare = new Panels();
  wheel(spare, 0.35, 0.21, [0, 0, 0], 1);
  p.place(
    spare.geometry(),
    new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(0.09, 0.6, Math.PI / 2 - 0.05))
      .setPosition(0.36, floor + 0.12, b.to - 0.46),
    TRIM,
    0x1a1b1d,
  );
  const bumps = new Bumps('pickup-bed');
  const drift = steps(-1, 1, 16).map((u) =>
    steps(0, 1, 18).map((v): Corner => {
      const [x, z] = [u * (half - 0.008), mix(b.from + 0.03, b.to - 0.03, v)];
      const banked = 0.11 * smooth(0.45, 1, Math.abs(u)) + 0.13 * smooth(0.5, 1, v);
      const lies = 0.075 + banked + 0.045 * bumps.at(x * 2.2, z * 1.7);
      // Slumped away round the spare.
      const off = Math.hypot(x - 0.36, z - (b.to - 0.46));
      const dip = 0.12 * Math.exp(-((off / 0.3) ** 4));
      return [x, floor + Math.max(0.02, lies - dip), z];
    }),
  );
  p.sheet(drift, SNOW, 0xffffff, [0, 1, 0]);
}

function tailgate(p: Panels, s: Plan): void {
  const { bed: b, beltM } = s;
  const half = b.w / 2 - 0.015;
  const z0 = b.from + 0.008;
  const [y0, y1] = [b.floorM - 0.085, beltM + 0.006];
  const list = [
    -1, -0.996, -0.98, -0.86, -0.84, -0.82, -0.4, 0, 0.4, 0.82, 0.84, 0.86, 0.98, 0.996, 1,
  ];
  const ups = [0, 0.01, 0.03, 0.2, 0.225, 0.25, 0.5, 0.75, 0.775, 0.8, 0.96, 0.985, 1, 1];
  const rows = ups.map((v, j) =>
    list.map((u): Corner => {
      const y = mix(y0, y1, v);
      const a = Math.abs(u);
      const pressed =
        (1 - smooth(0.82, 0.86, a)) * smooth(0.2, 0.25, v) * (1 - smooth(0.75, 0.8, v));
      const fold = 0.014 * Math.max(smooth(0.98, 1, a), 1 - smooth(0, 0.03, v), smooth(0.96, 1, v));
      const x = u * half;
      const dent = 0.02 * Math.exp(-(((x - 0.28) / 0.16) ** 2) - ((y - 0.92) / 0.12) ** 2);
      const z = z0 - 0.03 + pressed * 0.013 + fold + dent + (j === ups.length - 1 ? 0.04 : 0);
      const edge = Math.max(smooth(0.9, 1, a), smooth(0.9, 1, v), 1 - smooth(0, 0.14, v));
      return [x, y, z, edge * 0.8];
    }),
  );
  p.sheet(rows, PLAIN, s.paint, [0, 0, -1]);
  p.box([half * 2, y1 - y0 - 0.02, 0.012], [0, (y0 + y1) / 2, z0 + 0.03], PLAIN, s.paint, {
    worn: 0.5,
  });
  p.box([0.16, 0.05, 0.014], [0, y1 - 0.075, z0 - 0.032], TRIM, 0x121314);
  for (const way of [1, -1]) {
    // The corner posts, with the lamps in them.
    const [x, w] = [way * (s.hw + half) * 0.5 - way * 0.008, s.hw - half - 0.012];
    p.box([w, beltM - 0.62, 0.02], [x, (beltM + 0.62) / 2, b.from + 0.002], PLAIN, s.paint, {
      worn: 0.45,
    });
    p.box([0.102, 0.362, 0.02], [x, 0.93, b.from - 0.008], METAL, 0x7d8386, { worn: 0.4 });
    // One of them's been swapped for a plain one that never quite fitted.
    p.add(
      softBox(0.084, 0.235, 0.034, 0.012, 4),
      RED,
      way > 0 ? 0x9d1510 : 0x7f100e,
      [x, 0.985, b.from - 0.02],
      [0, 0, way > 0 ? 0 : 0.035],
    );
    p.add(softBox(0.084, 0.088, 0.03, 0.01, 3), LENS, 0xd7dbdc, [x, 0.808, b.from - 0.018]);
  }
  // A bumper to stand on, rusted right through its paint.
  const [bz, by] = [-s.hd + 0.075, 0.565];
  p.box([s.hw * 2 - 0.12, 0.165, 0.012], [0, by, bz - 0.07], RUSTY, 0xc4c6c2, { worn: 0.55 });
  p.box([s.hw * 2 - 0.12, 0.014, 0.15], [0, by + 0.082, bz], RUSTY, 0xb9bbb7, { worn: 0.6 });
  for (const way of [1, -1])
    p.box([0.012, 0.165, 0.15], [way * (s.hw - 0.062), by, bz], RUSTY, 0xc4c6c2, { worn: 0.6 });
  p.box([0.32, 0.15, 0.01], [-0.02, by + 0.004, bz - 0.079], PLAIN, 0xd8dbd8);
  p.place(
    new THREE.SphereGeometry(0.026, 12, 9),
    new THREE.Matrix4().makeTranslation(0, by + 0.13, bz - 0.02),
    METAL,
    0x9a9fa2,
    0.6,
  );
}

/** Everything under it and inside the wings, so there's never daylight where there shouldn't be. */
function frameRails(p: Panels, s: Plan): void {
  const { hw, hd, axles, tyre, archM, cowlZ, cabZ, sillM } = s;
  for (const way of [1, -1]) {
    p.box([0.07, 0.13, hd * 2 - 0.3], [way * 0.43, 0.5, 0], TRIM, 0x14110f);
    // The dark behind the gaps between panels.
    p.box(
      [0.02, 0.62, cowlZ - cabZ + 0.05],
      [way * (hw - 0.075), 0.85, (cowlZ + cabZ) / 2],
      TRIM,
      BLACK,
    );
    p.box(
      [0.05, 0.09, cowlZ - cabZ - 0.08],
      [way * (hw - 0.11), sillM + 0.035, (cowlZ + cabZ) / 2],
      RUSTY,
      0x3b332c,
      {
        worn: 0.8,
      },
    );
    for (const z of axles) {
      const well = new THREE.CylinderGeometry(
        archM + 0.006,
        archM + 0.006,
        0.3,
        24,
        1,
        true,
        -0.25,
        Math.PI + 0.5,
      );
      well.rotateZ(Math.PI / 2);
      const at = new THREE.Matrix4().makeTranslation(way * (hw - 0.19), tyre.r, z);
      p.place(well, at, TRIM, BLACK);
      p.box([0.02, archM + 0.15, archM * 2], [way * (hw - 0.34), tyre.r + 0.24, z], TRIM, BLACK);
      // A flap behind each back wheel, and one of them's torn.
      if (z < 0)
        p.box(
          [0.22, way > 0 ? 0.27 : 0.17, 0.012],
          [way * (hw - 0.15), way > 0 ? 0.33 : 0.38, z - archM - 0.035],
          TRIM,
          0x151617,
          {
            turn: [0.08, 0, 0],
          },
        );
    }
  }
  // The engine's in here somewhere, and the floor of the cab.
  p.box(
    [hw * 2 - 0.72, 0.5, s.face - cowlZ - 0.12],
    [0, 0.8, (s.face + cowlZ) / 2 - 0.02],
    TRIM,
    BLACK,
  );
  p.box([hw * 2 - 0.2, 0.06, cowlZ - cabZ - 0.03], [0, 0.5, (cowlZ + cabZ) / 2], TRIM, BLACK);
  p.box(
    [hw * 2 - 0.2, s.beltM - 0.5, 0.03],
    [0, (s.beltM + 0.5) / 2, cabZ + 0.022],
    PLAIN,
    s.paint,
    {
      worn: 0.3,
    },
  );
  const across = new THREE.Matrix4().makeRotationZ(Math.PI / 2);
  for (const z of axles) {
    p.place(
      new THREE.CylinderGeometry(0.042, 0.042, hw * 2 - 0.4, 8),
      across.clone().setPosition(0, tyre.r, z),
      TRIM,
      0x17120f,
    );
    p.place(
      new THREE.SphereGeometry(0.13, 10, 8),
      new THREE.Matrix4().makeTranslation(z > 0 ? 0.18 : 0, tyre.r, z),
      TRIM,
      0x17120f,
    );
  }
  const pipe = new THREE.CylinderGeometry(0.032, 0.032, 0.5, 10, 1, true);
  p.place(
    pipe,
    new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition(-0.58, 0.39, -hd + 0.32),
    RUSTY,
    0x4a3a30,
    0.9,
  );
}

/** The bits that stick out: mirrors, handles, wipers and the aerial. */
function fittings(p: Panels, s: Plan): void {
  const { hw, beltM, cowlZ, waistM } = s;
  for (const way of [1, -1]) {
    const [mx, my, mz] = [way * (hw + 0.115), beltM + 0.13, cowlZ - 0.27];
    p.add(softBox(0.165, 0.225, 0.045, 0.016, 4), METAL, CHROME, [mx, my, mz], [0, way * 0.14, 0]);
    p.box([0.142, 0.2, 0.006], [mx - way * 0.003, my, mz - 0.025], METAL, 0x8ea2b2, {
      turn: [0, way * 0.14, 0],
    });
    for (const [y0, y1] of [
      [my + 0.075, beltM + 0.05],
      [my - 0.085, beltM - 0.075],
    ] as const) {
      const [a, b] = [
        new THREE.Vector3(mx, y0, mz),
        new THREE.Vector3(way * (hw - 0.05), y1, mz + 0.015),
      ];
      const d = b.clone().sub(a);
      const m = new THREE.Matrix4()
        .makeRotationFromQuaternion(
          new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            d.clone().normalize(),
          ),
        )
        .setPosition(a.add(b).multiplyScalar(0.5));
      p.place(new THREE.CylinderGeometry(0.008, 0.008, d.length(), 6), m, METAL, 0x8d9396, 0.5);
    }
    p.box([0.02, 0.026, 0.15], [way * (hw + 0.004), waistM + 0.085, -0.17], METAL, CHROME, {
      worn: 0.3,
    });
    p.box([0.008, 0.045, 0.17], [way * (hw - 0.014), waistM + 0.085, -0.17], TRIM, 0x1b1c1d);
  }
  // Where the fuel goes in, on the driver's side.
  p.add(softBox(0.012, 0.15, 0.15, 0.005, 3), PLAIN, s.paint, [hw - 0.004, 0.82, -0.86]);
  const slope = 0.6 / (s.railM - beltM);
  for (const x of [0.42, -0.24]) {
    const [y0, y1] = [beltM + 0.035, beltM + 0.075];
    const at = (u: number, y: number): THREE.Vector3 =>
      new THREE.Vector3(u, y, cowlZ - 0.03 - slope * (y - beltM) * 0.98);
    const [a, b] = [at(x, y0 - 0.02), at(x - 0.46, y1)];
    const d = b.clone().sub(a);
    p.place(
      new THREE.CylinderGeometry(0.007, 0.009, d.length(), 6),
      new THREE.Matrix4()
        .makeRotationFromQuaternion(
          new THREE.Quaternion().setFromUnitVectors(
            new THREE.Vector3(0, 1, 0),
            d.clone().normalize(),
          ),
        )
        .setPosition(a.add(b).multiplyScalar(0.5)),
      TRIM,
      0x0d0e0f,
    );
  }
  p.place(
    new THREE.CylinderGeometry(0.0025, 0.005, 0.82, 5),
    new THREE.Matrix4().makeRotationX(-0.22).setPosition(-(hw - 0.12), topAt(s, 1.3) + 0.4, 1.22),
    METAL,
    0x6b7073,
  );
}

/** A bench seat, a dash and a big thin wheel. It's only ever seen through the glass. */
function inside(p: Panels, s: Plan): void {
  const [vinyl, dash] = [0x5a4332, 0x2a2724];
  const back = s.cabZ + 0.14;
  p.add(softBox(1.5, 0.17, 0.52, 0.06, 4), CABIN, vinyl, [0, 0.86, back + 0.27]);
  p.add(softBox(1.5, 0.58, 0.15, 0.06, 5), CABIN, vinyl, [0, 1.16, back + 0.03], [-0.16, 0, 0]);
  // Where the seat split, and what they did about it.
  p.box([0.05, 0.4, 0.01], [0.42, 1.18, back + 0.115], CABIN, 0x8f9496, { turn: [-0.16, 0, 0.12] });
  p.add(softBox(1.62, 0.2, 0.3, 0.06, 4), CABIN, dash, [0, 1.13, s.cowlZ - 0.22]);
  p.box([1.56, 0.02, 0.14], [0, 1.2, s.cowlZ - 0.09], CABIN, 0x1b1917);
  const rim = new THREE.TorusGeometry(0.205, 0.012, 7, 26);
  const m = new THREE.Matrix4().makeRotationX(0.62).setPosition(0.4, 1.2, s.cowlZ - 0.46);
  p.place(rim, m, CABIN, 0x0e0e0f);
  p.place(new THREE.BoxGeometry(0.38, 0.035, 0.014), m, CABIN, 0x141414);
  p.add(softBox(0.24, 0.06, 0.025, 0.01, 3), CABIN, 0x0f1011, [
    0,
    s.railM - 0.075,
    s.roofZ[0] + 0.02,
  ]);
  p.box([0.1, 0.13, 0.03], [0.06, 1.32, s.cowlZ - 0.13], CABIN, 0xc8bfa6, { turn: [0.5, 0.3, 0] });
}

export interface PickupShape {
  solid: THREE.BufferGeometry;
  glass: THREE.BufferGeometry;
  plan: { axles: readonly [number, number]; hw: number; hd: number };
}

/** All of it but the wheels, which turn, and so are made on their own. */
export function pickupBody({ size, body, drive }: Vehicle): PickupShape {
  const s = planOf(size, body, drive.frontM, drive.rearM);
  const [p, glass] = [new Panels(), new Panels()];
  const dent = (z: number, y: number): number =>
    0.026 * Math.exp(-(((z - 0.28) / 0.24) ** 2) - ((y - 0.68) / 0.1) ** 2);
  for (const way of [1, -1]) {
    side(p, s, way, { from: s.cowlZ, to: s.face, top: 'wing' });
    side(p, s, way, {
      ...{ from: -0.289, to: s.cowlZ, top: 'glass' as const },
      ...(way < 0 ? { kind: PLAIN, colour: s.odd } : { dent }),
    });
    side(p, s, way, { from: s.cabZ, to: -0.289, top: 'glass' });
    side(p, s, way, {
      ...{ from: s.bed.from, to: s.bed.to, top: 'rail' as const },
      dent: (z, y) => (way < 0 ? dent(z + 2.45, y + 0.02) * 0.8 : 0),
    });
  }
  cab(p, glass, s);
  hood(p, s);
  nose(p, s);
  frontBumper(p, s);
  bed(p, s);
  frameRails(p, s);
  fittings(p, s);
  inside(p, s);
  return {
    solid: p.geometry(),
    glass: glass.geometry(),
    plan: { axles: s.axles, hw: s.hw, hd: s.hd },
  };
}
