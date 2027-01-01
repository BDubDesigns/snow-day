import * as THREE from 'three';
import type { GameData, ShovelId } from '../../data';
import { asGear, joinGear, METAL, PLASTIC, WOOD } from './material';

const RAD = Math.PI / 180;

interface Build {
  /** How steeply the handle rises from the flat of the blade (degrees). */
  rise: number;
  /** A pusher's blade stands up this high instead of lying flat. */
  tall?: number;
  blade: number;
  kind: number;
  shaft: number;
  shaftKind: number;
  grip: number;
  shaftM: number;
  shaftR: number;
  wall: number;
  ribs: number;
}

/** Everything with a handle to carry it by. */
export type Handheld = Exclude<ShovelId, 'blower'>;

const BUILDS: Record<Handheld, Build> = {
  red: {
    rise: 23,
    blade: 0xb5231c,
    kind: PLASTIC,
    shaft: 0x8f979f,
    shaftKind: METAL,
    grip: 0x17181b,
    shaftM: 0.7,
    shaftR: 0.0135,
    wall: 0.075,
    ribs: 3,
  },
  steel: {
    rise: 23,
    blade: 0xa9b2ba,
    kind: METAL,
    shaft: 0xb98d5b,
    shaftKind: WOOD,
    grip: 0x1b1d20,
    shaftM: 0.84,
    shaftR: 0.0155,
    wall: 0.1,
    ribs: 5,
  },
  pusher: {
    rise: 41,
    tall: 0.3,
    blade: 0x1c5fb0,
    kind: PLASTIC,
    shaft: 0xb98d5b,
    shaftKind: WOOD,
    grip: 0x17181b,
    shaftM: 1.06,
    shaftR: 0.0155,
    wall: 0.085,
    ribs: 6,
  },
};

/** Where things sit on a shovel, in its own space: front edge at the origin, flat blade along +z. */
export interface ShovelShape {
  w: number;
  l: number;
  /** Where the shaft leaves the blade, and which way it runs. */
  neck: THREE.Vector3;
  along: THREE.Vector3;
  /** From the neck to the bar of the grip. */
  shaftM: number;
  /** Where the handle swings round on the blade. */
  hinge: THREE.Vector3;
  /** How high the blade stands, across (−1 to 1) and back from the edge (0 to 1). */
  floor: (u: number, v: number) => number;
}

export function shovelShape(id: Handheld, data: GameData): ShovelShape {
  const { bladeW, bladeL } = data.tools.shovels[id];
  const b = BUILDS[id];
  const along = new THREE.Vector3(0, Math.sin(b.rise * RAD), Math.cos(b.rise * RAD));
  const hinge = (neck: THREE.Vector3): THREE.Vector3 =>
    neck.clone().addScaledVector(along, HINGE_M);
  if (b.tall) {
    const { tall } = b;
    const neck = new THREE.Vector3(0, tall * 0.42, b.wall + 0.012);
    return {
      w: bladeW,
      l: bladeL,
      ...{ neck, hinge: hinge(neck) },
      along,
      shaftM: b.shaftM,
      floor: (_, v) => tall * v,
    };
  }
  const neck = new THREE.Vector3(0, 0.035, bladeL * 0.86);
  return {
    w: bladeW,
    l: bladeL,
    ...{ neck, hinge: hinge(neck) },
    along,
    shaftM: b.shaftM,
    floor: (u, v) => bladeY(b, Math.min(1, Math.abs(u)), Math.min(1, v * 1.08)),
  };
}

/** How high the blade stands at (u across, v back from the edge), each -1..1 and 0..1. */
function bladeY(b: Build, u: number, v: number): number {
  const back = Math.max(0, (v - 0.5) / 0.5);
  const side = Math.abs(u) ** 7 * 0.03 * Math.min(1, v * 1.6);
  const rib = Math.cos(u * Math.PI * b.ribs) * 0.0022 * Math.min(1, v * 5) * (1 - back * 0.5);
  return b.wall * back ** 2.2 + side + rib;
}

/** A pusher's blade: a tall sheet that curls back and over, ribbed so it can't buckle. */
function pusherAt(
  b: Build,
  tall: number,
  w: number,
  u: number,
  v: number,
): [number, number, number] {
  const rib =
    Math.cos(u * Math.PI * b.ribs) * 0.0028 * Math.min(1, v * 6) * Math.min(1, (1 - v) * 8);
  const corner = Math.max(0, v - 0.84) / 0.16;
  // The ends come forward a little, to keep the snow in front of it.
  const wings = u ** 6 * 0.018;
  const z = b.wall * Math.sin(Math.min(1, v * 1.25) * Math.PI * 0.5) - 0.045 * Math.max(0, v - 0.6);
  return [(u * w * (1 - 0.035 * corner * corner)) / 2, tall * v, z + rib - wings];
}

/** A blade is a sheet with a rim: `at` places each point of it, across (−1 to 1) and back (0 to 1). */
function bladeGeometry(b: Build, w: number, l: number): THREE.BufferGeometry {
  const nu = 40;
  const nv = 18;
  const thick = b.tall ? 0.007 : 0.0042;
  const pos: number[] = [];
  const index: number[] = [];
  const at = (u: number, v: number): [number, number, number] => {
    if (b.tall) return pusherAt(b, b.tall, w, u, v);
    // Corners at the back are rounded off, and the front edge bows forward a touch.
    const corner = Math.max(0, v - 0.82) / 0.18;
    const x = (u * w * (1 - 0.06 * corner * corner)) / 2;
    const back = Math.max(0, (v - 0.5) / 0.5);
    const z = l * v - l * 0.1 * back * back - 0.008 * (1 - u * u) * (1 - v);
    return [x, bladeY(b, u, v), z];
  };
  const sheet = (down: boolean): void => {
    const base = pos.length / 3;
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const [x, y, z] = at((i / nu) * 2 - 1, j / nv);
        pos.push(x, y - (down && !b.tall ? thick : 0), z + (down && b.tall ? thick : 0));
        if (i === nu || j === nv) continue;
        const k = base + j * (nu + 1) + i;
        const n = k + nu + 1;
        if (down) index.push(k, k + 1, n, k + 1, n + 1, n);
        else index.push(k, n, k + 1, k + 1, n, n + 1);
      }
    }
  };
  sheet(false);
  sheet(true);
  // The rim, with its own corners so it catches the light as an edge.
  const rim: [number, number][] = [];
  for (let i = 0; i <= nu; i++) rim.push([(i / nu) * 2 - 1, 0]);
  for (let j = 1; j <= nv; j++) rim.push([1, j / nv]);
  for (let i = nu - 1; i >= 0; i--) rim.push([(i / nu) * 2 - 1, 1]);
  for (let j = nv - 1; j >= 0; j--) rim.push([-1, j / nv]);
  const base = pos.length / 3;
  rim.forEach(([u, v], i) => {
    const [x, y, z] = at(u, v);
    pos.push(x, y, z, x, y - (b.tall ? 0 : thick), z + (b.tall ? thick : 0));
    if (i === rim.length - 1) return;
    const k = base + i * 2;
    index.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A tube through some points, round, with its own radius at each. */
export function tube(points: THREE.Vector3[], radii: number[], round = 14): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  let side = new THREE.Vector3(1, 0, 0);
  points.forEach((p, j) => {
    const a = points[Math.max(0, j - 1)] as THREE.Vector3;
    const c = points[Math.min(points.length - 1, j + 1)] as THREE.Vector3;
    const dir = c.clone().sub(a).normalize();
    if (Math.abs(side.dot(dir)) > 0.95) side = new THREE.Vector3(0, 1, 0);
    side = side.addScaledVector(dir, -side.dot(dir)).normalize();
    const up = dir.clone().cross(side);
    for (let i = 0; i <= round; i++) {
      const t = (i / round) * Math.PI * 2;
      const v = p
        .clone()
        .addScaledVector(side, Math.cos(t) * (radii[j] as number))
        .addScaledVector(up, Math.sin(t) * (radii[j] as number));
      pos.push(v.x, v.y, v.z);
      if (i === round || j === points.length - 1) continue;
      const k = j * (round + 1) + i;
      const n = k + round + 1;
      index.push(k, k + 1, n, k + 1, n + 1, n);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** How far up the shaft from the blade the struts meet it (m). That's where a pusher's handle can swing round. */
const HINGE_M = 0.16;

/** All of one, or only its blade with what holds that on, or only the handle from there up. */
export function shovelGeometry(
  id: Handheld,
  data: GameData,
  only?: 'blade' | 'handle',
): THREE.BufferGeometry {
  const s = shovelShape(id, data);
  const b = BUILDS[id];
  const on = (d: number, off = 0): THREE.Vector3 =>
    s.neck
      .clone()
      .addScaledVector(s.along, d)
      .add(new THREE.Vector3(0, off, 0));
  const parts = [asGear(bladeGeometry(b, s.w, s.l), b.kind, b.blade, 0.32)];
  // The wear strip along the front edge.
  const strip = b.tall
    ? new THREE.BoxGeometry(s.w * 0.99, 0.03, 0.013, 24, 1, 1).translate(0, 0.012, 0)
    : new THREE.BoxGeometry(s.w * 0.985, 0.0055, 0.024, 24, 1, 1);
  const sp = strip.getAttribute('position');
  for (let i = 0; i < sp.count; i++) {
    const u = sp.getX(i) / (s.w / 2);
    sp.setZ(i, sp.getZ(i) + (b.tall ? 0.006 - 0.018 * u ** 6 : 0.007 - 0.008 * (1 - u * u)));
    sp.setY(i, sp.getY(i) + 0.0008);
  }
  strip.computeVertexNormals();
  parts.push(asGear(strip, b.tall ? PLASTIC : METAL, b.tall ? 0x15171b : 0xd5dade, 0.1));
  if (b.tall) {
    // A plate and two struts take the shove from the shaft out to the blade.
    const plate = new THREE.BoxGeometry(0.17, 0.13, 0.014).translate(
      0,
      s.neck.y - 0.005,
      s.neck.z - 0.004,
    );
    parts.push(asGear(plate, PLASTIC, 0x15171b, 0.2));
    for (const side of [-1, 1]) {
      const foot = new THREE.Vector3(side * 0.24, s.neck.y - 0.01, s.neck.z - 0.004);
      const mid = foot.clone().lerp(on(HINGE_M), 0.5);
      parts.push(
        asGear(tube([foot, mid, on(HINGE_M)], [0.0085, 0.0085, 0.0085], 8), METAL, 0x8f979f, 0.15),
      );
    }
  }
  // The socket: flat where it's riveted to the blade, round where it takes the shaft.
  const flare = [0.036, 0.034, 0.028, 0.0235, 0.021, 0.0205, 0.0205];
  parts.push(
    asGear(
      tube(
        flare.map((_, i) =>
          b.tall ? on(-0.01 + i * 0.03) : on(-0.1 + i * 0.043, i < 2 ? -0.012 + i * 0.006 : 0),
        ),
        flare.map((r) => r * (b.shaftR / 0.0155)),
      ),
      b.kind,
      b.tall ? 0x15171b : b.blade,
      0.28,
      0.12,
    ),
  );
  const head = parts.length;
  const long = s.shaftM - 0.075;
  const from = only === 'handle' ? HINGE_M - 0.02 : 0.03;
  const n = 12;
  parts.push(
    asGear(
      tube(
        Array.from({ length: n + 1 }, (_, i) => on(from + ((long - from) * i) / n)),
        Array.from({ length: n + 1 }, () => b.shaftR),
      ),
      b.shaftKind,
      b.shaft,
      0.08,
    ),
  );
  // The D grip: a collar, two arms that spread, and a bar across the end.
  const collar = [0.0, 0.05, 0.075];
  parts.push(
    asGear(
      tube(
        collar.map((d) => on(long - 0.05 + d)),
        [0.0205, 0.0205, 0.018],
      ),
      PLASTIC,
      b.grip,
    ),
  );
  for (const side of [-1, 1]) {
    const arm = [
      on(long + 0.012),
      on(long + 0.026).add(new THREE.Vector3(side * 0.032, 0, 0)),
      on(long + 0.045).add(new THREE.Vector3(side * 0.053, 0, 0)),
      on(long + 0.075).add(new THREE.Vector3(side * 0.058, 0, 0)),
      on(long + 0.088).add(new THREE.Vector3(side * 0.05, 0, 0)),
    ];
    parts.push(asGear(tube(arm, [0.013, 0.012, 0.0112, 0.0112, 0.012], 10), PLASTIC, b.grip));
  }
  const bar = [-0.056, -0.03, 0, 0.03, 0.056];
  parts.push(
    asGear(
      tube(
        bar.map((x) => on(long + 0.078).add(new THREE.Vector3(x, 0, 0))),
        [0.0125, 0.0142, 0.0148, 0.0142, 0.0125],
        12,
      ),
      PLASTIC,
      b.grip,
    ),
  );
  if (only) return joinGear(only === 'blade' ? parts.slice(0, head) : parts.slice(head));
  return joinGear(parts);
}
