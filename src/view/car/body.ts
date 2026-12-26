import * as THREE from 'three';
import type { CarShape } from '../../core/carShape';

/** What each part of the car is made of. The shader gives each its own surface. */
export const BODY = 0;
export const TRIM = 1;
export const METAL = 2;
export const CABIN = 3;
export const TYRE = 4;

interface Ring {
  /** On the outline, the way out from it, and whether it's along a side (so an arch may cut it). */
  x: number;
  z: number;
  nx: number;
  nz: number;
  side: boolean;
}

/** Collects shapes for the car: where they are, which way they face, and what they're made of. */
export class Shell {
  readonly pos: number[] = [];
  readonly normal: number[] = [];
  readonly kind: number[] = [];
  readonly colour: number[] = [];
  readonly index: number[] = [];

  add(
    geo: THREE.BufferGeometry,
    kind: number,
    colour: number,
    at: readonly [number, number, number] = [0, 0, 0],
    turn: readonly [number, number, number] = [0, 0, 0],
  ): this {
    const m = new THREE.Matrix4()
      .makeRotationFromEuler(new THREE.Euler(...turn, 'YXZ'))
      .setPosition(...at);
    const nm = new THREE.Matrix3().getNormalMatrix(m);
    const p = geo.getAttribute('position');
    const n = geo.getAttribute('normal');
    const c = new THREE.Color(colour);
    const v = new THREE.Vector3();
    const base = this.pos.length / 3;
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(m);
      this.pos.push(v.x, v.y, v.z);
      v.fromBufferAttribute(n, i).applyMatrix3(nm).normalize();
      this.normal.push(v.x, v.y, v.z);
      this.colour.push(c.r, c.g, c.b);
      this.kind.push(kind);
    }
    const count = geo.index ? geo.index.count : p.count;
    for (let i = 0; i < count; i++) this.index.push(base + (geo.index ? geo.index.getX(i) : i));
    return this;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.normal, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.colour, 3));
    g.setAttribute('aKind', new THREE.Float32BufferAttribute(this.kind, 1));
    g.setIndex(this.index);
    return g;
  }
}

/** Sorts numbers and drops any that crowd the one before. */
const spaced = (all: number[], least: number): number[] => {
  const out: number[] = [];
  for (const v of all.sort((a, b) => a - b)) {
    const last = out[out.length - 1];
    if (last === undefined || v - last > least) out.push(v);
  }
  return out;
};

/** How far in from the outline the metal sits at a height: a side tucks under, a bumper sticks out. */
function tuckedIn(shape: CarShape, y: number, nz: number): number {
  const lerp = (rows: readonly (readonly [number, number])[]): number => {
    for (let i = 1; i < rows.length; i++) {
      const [y1, v1] = rows[i] as readonly [number, number];
      const [y0, v0] = rows[i - 1] as readonly [number, number];
      if (y <= y1) return v0 + (v1 - v0) * Math.max(0, (y - y0) / (y1 - y0));
    }
    return (rows[rows.length - 1] as readonly [number, number])[1];
  };
  const back = shape.setBack(nz);
  const end = (back - 0.01) / (nz > 0 ? shape.data.bumper.noseM : shape.data.bumper.tailM);
  const top = shape.data.bumper.y;
  const side = lerp([
    [0.2, 0.06],
    [0.25, 0.03],
    [0.36, 0.014],
    [0.56, 0.004],
    [0.7, 0.002],
    [0.84, 0.01],
  ]);
  const nose = lerp([
    [0.2, 0.075],
    [0.25, 0.03],
    [0.31, 0.008],
    [0.38, 0.002],
    [top - 0.03, 0.003],
    [top - 0.006, 0.012],
    [top + 0.004, back - 0.006],
    [top + 0.1, back],
  ]);
  return side + (nose - side) * end;
}

/** Heights the metal is cut at, bottom to top, before it rounds over. */
const CUTS = [0.2, 0.225, 0.25, 0.31, 0.38, 0.45, 0.5, 0.524, 0.534, 0.58, 0.64, 0.7];

/**
 * The painted body, glass included, as one skin: a band round the outside, cut away for the wheels,
 * and a sheet over the top that meets it edge to edge.
 */
export function bodySkin(shape: CarShape, shell: Shell): void {
  const { halfW: hw, halfD: hd } = shape;
  const { cornerM: r, axles, archM, tyre, shoulderM, cabin, deck } = shape.data;
  const arch = (z: number): number => {
    for (const a of axles) {
      const d = Math.abs(z - a);
      if (d < archM) return tyre.r + Math.sqrt(archM * archM - d * d) * 0.97;
    }
    return 0;
  };

  // Stations round one half, from the middle of the tail to the middle of the nose.
  const flat = hw - r;
  const along: number[] = [];
  for (let z = -hd + r; z <= hd - r + 1e-6; z += (hd - r) / 14) along.push(z);
  for (const a of axles)
    for (let i = 0; i <= 18; i++) along.push(a - archM * Math.cos((i / 18) * Math.PI));
  for (const [z] of [...cabin, ...deck]) along.push(z, z - 0.03, z + 0.03);
  const inSide = spaced(
    along.filter((z) => Math.abs(z) < hd - r - 0.01),
    0.016,
  );
  const ends = COLUMNS.filter((c) => c.at < 1).length;
  const half: Ring[] = [];
  const across = Array.from({ length: ends }, (_, i) => i / ends);
  for (const u of across) half.push({ x: u * flat, z: -hd, nx: 0, nz: -1, side: false });
  const turn = 9;
  for (let i = 0; i <= turn; i++) {
    const a = (i / turn) * (Math.PI / 2);
    const nx = Math.sin(a);
    const nz = -Math.cos(a);
    half.push({ x: flat + r * nx, z: -hd + r + r * nz, nx, nz, side: i === turn });
  }
  for (const z of inSide) half.push({ x: hw, z, nx: 1, nz: 0, side: true });
  for (let i = turn; i >= 0; i--) {
    const a = (i / turn) * (Math.PI / 2);
    const nx = Math.sin(a);
    const nz = Math.cos(a);
    half.push({ x: flat + r * nx, z: hd - r + r * nz, nx, nz, side: i === turn });
  }
  for (const u of [...across].reverse())
    half.push({ x: u * flat, z: hd, nx: 0, nz: 1, side: false });

  const base = shell.pos.length / 3;
  const put = (x: number, y: number, z: number): number => {
    shell.pos.push(x, y, z);
    shell.normal.push(0, 1, 0);
    shell.colour.push(1, 1, 1);
    shell.kind.push(BODY);
    return shell.pos.length / 3 - 1;
  };
  const start = shell.index.length;
  const tri = (a: number, b: number, c: number): void => {
    shell.index.push(a, b, c);
  };
  const ROUND = 6;
  for (const s of [1, -1]) {
    const rows: number[][] = [];
    const lips: { edge: number; ring: Ring }[] = [];
    for (const p of half) {
      const back = shape.setBack(p.nz);
      const inner = back + shoulderM;
      const top = shape.deck(p.x - p.nx * inner, p.z - p.nz * inner);
      const brow = top - shoulderM;
      const low = p.side ? arch(p.z) : 0;
      const ids: number[] = [];
      const at = (y: number, inset: number): void => {
        ids.push(put(s * (p.x - p.nx * inset), y, p.z - p.nz * inset));
      };
      const cuts = [...CUTS, brow];
      for (const c of cuts) {
        const y = Math.min(brow, Math.max(low, c));
        // The metal turns out a little round a wheel.
        const flare = low > 0 ? 0.008 * Math.max(0, 1 - (y - low) / 0.05) : 0;
        at(y, Math.max(0, tuckedIn(shape, y, p.nz) - flare));
      }
      for (let i = 1; i <= ROUND; i++) {
        const a = (i / ROUND) * (Math.PI / 2);
        at(brow + shoulderM * Math.sin(a), back + shoulderM * (1 - Math.cos(a)));
      }
      rows.push(ids);
      lips.push({ edge: ids[0] as number, ring: p });
    }
    for (let i = 0; i < rows.length - 1; i++) {
      const a = rows[i] as number[];
      const b = rows[i + 1] as number[];
      for (let k = 0; k < a.length - 1; k++) {
        const [p, q, u, v] = [a[k], b[k], a[k + 1], b[k + 1]] as [number, number, number, number];
        if (s > 0) {
          tri(p, u, q);
          tri(q, u, v);
        } else {
          tri(p, q, u);
          tri(q, v, u);
        }
      }
    }
    // The sheet over the top, a row for every station down the side.
    const sheet: number[][] = [];
    rows.forEach((ids, i) => {
      const p = (lips[i] as { ring: Ring }).ring;
      if (p.nx <= 0 && Math.abs(p.x) < flat - 1e-6) return;
      const edge = ids[ids.length - 1] as number;
      const xe = Math.abs(shell.pos[edge * 3] as number);
      const z = shell.pos[edge * 3 + 2] as number;
      const row = COLUMNS.filter((c) => c.at < 1).map((c) => {
        const { x, y } = section(shape, z, xe, c);
        return put(s * x, y, z);
      });
      row.push(edge);
      sheet.push(row);
    });
    // The ends of the sheet use the band's own corners, so there's no seam to see through.
    const stitch = (row: number[], at: number[]): void => {
      at.forEach((id, i) => {
        row[i] = id;
      });
    };
    const last = (ids: number[]): number => ids[ids.length - 1] as number;
    stitch(sheet[0] as number[], rows.slice(0, ends).map(last));
    stitch(sheet[sheet.length - 1] as number[], rows.slice(-ends).map(last).reverse());
    for (let j = 0; j < sheet.length - 1; j++) {
      const a = sheet[j] as number[];
      const b = sheet[j + 1] as number[];
      for (let i = 0; i < a.length - 1; i++) {
        const [p, q, u, v] = [a[i], a[i + 1], b[i], b[i + 1]] as [number, number, number, number];
        if (s > 0) {
          tri(p, u, q);
          tri(q, u, v);
        } else {
          tri(p, q, u);
          tri(q, v, u);
        }
      }
    }
    // The metal folds in round each wheel and along the sills.
    for (let i = 0; i < lips.length - 1; i++) {
      const a = lips[i] as { edge: number; ring: Ring };
      const b = lips[i + 1] as { edge: number; ring: Ring };
      const inward = ({ edge, ring }: { edge: number; ring: Ring }): THREE.Vector3 =>
        new THREE.Vector3(
          (shell.pos[edge * 3] as number) - s * ring.nx * 0.05,
          (shell.pos[edge * 3 + 1] as number) + (ring.side && arch(ring.z) ? -0.002 : 0.01),
          (shell.pos[edge * 3 + 2] as number) - ring.nz * 0.05,
        );
      const g = new THREE.BufferGeometry();
      const v = (k: number): THREE.Vector3 =>
        new THREE.Vector3(...(shell.pos.slice(k * 3, k * 3 + 3) as [number, number, number]));
      const [p, q, u, w] = [v(a.edge), v(b.edge), inward(a), inward(b)];
      g.setFromPoints(s > 0 ? [p, q, u, q, w, u] : [p, u, q, q, u, w]);
      g.computeVertexNormals();
      shell.add(g, TRIM, 0x0d0e10);
    }
  }
  smoothNormals(shell, base, start);
}

/** The columns of the sheet, from the middle (0) out to its edge (1), by which part they're on. */
const COLUMNS: readonly { part: 'middle' | 'corner' | 'glass'; t: number; at: number }[] = [
  ...[0, 1, 2, 3, 4, 5, 6].map((i) => ({ part: 'middle' as const, t: i / 7, at: i / 20 })),
  ...[0, 1, 2, 3, 4].map((i) => ({ part: 'corner' as const, t: i / 4, at: (7 + i) / 20 })),
  ...[1, 2, 3, 4, 5].map((i) => ({ part: 'glass' as const, t: i / 6, at: (12 + i) / 20 })),
];

/** One spot on a slice across the car: roof, the bend into the side window, and down it to the door. */
function section(
  shape: CarShape,
  z: number,
  xe: number,
  c: (typeof COLUMNS)[number],
): { x: number; y: number } {
  const a = Math.min(shape.railX(z), xe * 0.9);
  const bend = 0.045;
  const { from, to } = shape.cabin;
  const foot = shape.deck(xe, z);
  const rail = z > from && z < to ? Math.max(foot, shape.railY(z)) : foot;
  const roof = (x: number): number => shape.top(Math.min(x, a - 1e-4), z);
  const side = (t: number): { x: number; y: number } => ({
    x: a + (xe - a) * t,
    y: rail + (foot - rail) * t,
  });
  const long = Math.hypot(xe - a, rail - foot);
  const from1 = Math.min(0.45, bend / long);
  if (c.part === 'middle') return { x: c.t * (a - bend), y: roof(c.t * (a - bend)) };
  if (c.part === 'glass') {
    const s = side(from1 + (1 - from1) * c.t);
    return { x: s.x, y: Math.max(s.y, shape.deck(s.x, z)) };
  }
  const p0 = { x: a - bend, y: roof(a - bend) };
  const p2 = side(from1);
  const u = 1 - c.t;
  const x = u * u * p0.x + 2 * u * c.t * a + c.t * c.t * p2.x;
  const y = u * u * p0.y + 2 * u * c.t * rail + c.t * c.t * p2.y;
  return { x, y: Math.max(y, shape.deck(x, z)) };
}

/** Works out which way the skin faces, joining the two halves down the middle. */
function smoothNormals(shell: Shell, base: number, start: number): void {
  const end = shell.pos.length / 3;
  const sum = new Map<string, THREE.Vector3>();
  const key = (i: number): string =>
    `${Math.round((shell.pos[i * 3] as number) * 5000)},${Math.round((shell.pos[i * 3 + 1] as number) * 5000)},${Math.round((shell.pos[i * 3 + 2] as number) * 5000)}`;
  const at = (i: number): THREE.Vector3 =>
    new THREE.Vector3(...(shell.pos.slice(i * 3, i * 3 + 3) as [number, number, number]));
  for (let t = start; t < shell.index.length; t += 3) {
    const [a, b, c] = shell.index.slice(t, t + 3) as [number, number, number];
    if (shell.kind[a] !== BODY || a < base) continue;
    const n = at(b)
      .sub(at(a))
      .cross(at(c).sub(at(a)));
    for (const i of [a, b, c]) {
      const k = key(i);
      sum.set(k, (sum.get(k) ?? new THREE.Vector3()).add(n));
    }
  }
  for (let i = base; i < end; i++) {
    if (shell.kind[i] !== BODY) continue;
    const n = sum.get(key(i));
    if (!n) continue;
    n.normalize();
    shell.normal[i * 3] = n.x;
    shell.normal[i * 3 + 1] = n.y;
    shell.normal[i * 3 + 2] = n.z;
  }
}
