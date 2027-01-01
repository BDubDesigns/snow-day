import * as THREE from 'three';
import { softBox } from '../propKit';
import { asGear, joinGear, METAL, NYLON, WOOD } from './material';

const ASH = 0xc08a4e;
const LACE = 0xd9c69a;
const LEATHER = 0x3d2417;

/** How long one is from toe to tail, and how wide at its widest (m). */
const LONG_M = 0.84;
const WIDE_M = 0.225;
/** Where the widest part is, up from the tail, and where the two sides come together into it. */
const WIDEST = 0.66;
const TAIL = 0.24;

/** Half as wide as the frame is, this far up it (0 at the tail, 1 at the toe). */
function half(up: number): number {
  if (up <= TAIL) return 0.011;
  if (up >= 1) return 0;
  const most = WIDE_M / 2;
  // Out from the tail in one long curve, and round at the toe.
  if (up < WIDEST) {
    const k = (up - TAIL) / (WIDEST - TAIL);
    return 0.011 + (most - 0.011) * Math.sin((k * Math.PI) / 2) ** 1.15;
  }
  const k = (up - WIDEST) / (1 - WIDEST);
  return most * Math.sqrt(1 - k * k);
}

/** A straight piece from one spot to another, as thick as `r`. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number, sides = 5): THREE.BufferGeometry {
  const way = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r, r, way.length(), sides, 1, true);
  g.applyQuaternion(
    new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), way.normalize()),
  );
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}

/** One of them, standing on its tail with its top to the room: bent ash, laced with rawhide, and a leather binding. */
function one(): THREE.BufferGeometry {
  const at = (x: number, up: number, z = 0): THREE.Vector3 =>
    new THREE.Vector3(x, (up - 1) * LONG_M, z);
  const parts: THREE.BufferGeometry[] = [];
  // The frame's one long strip, up one side, round the toe, and down the other.
  const side: [number, number][] = [];
  for (let i = 0; i <= 26; i++) {
    const up = 1 - (1 - i / 26) ** 1.7;
    side.push([half(up), up]);
  }
  const path = [
    ...side.map(([x, up]) => at(-x, up)),
    ...side
      .slice(0, -1)
      .reverse()
      .map(([x, up]) => at(x, up)),
  ];
  const frame = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(path), 96, 0.0095, 8);
  parts.push(asGear(frame, WOOD, ASH));
  for (const s of [-1, 1])
    parts.push(
      asGear(new THREE.SphereGeometry(0.0095, 8, 6).translate(s * 0.011, -LONG_M, 0), WOOD, ASH),
    );
  // Two bars across, let into it.
  const bars = [0.47, 0.8];
  for (const up of bars)
    parts.push(
      asGear(
        softBox(half(up) * 2, 0.021, 0.012, 0.004, 4).translate(0, (up - 1) * LONG_M, 0),
        WOOD,
        ASH,
      ),
    );
  // The lacing: three ways across, so it makes little triangles, and coarser underfoot than at the ends.
  const inside = (x: number, up: number): boolean =>
    up > TAIL + 0.03 && up < 0.985 && Math.abs(x) < half(up) - 0.004;
  const weave = (gap: number, r: number, from: number, to: number): void => {
    for (const turn of [0, Math.PI / 3, -Math.PI / 3]) {
      const along = new THREE.Vector2(Math.cos(turn), Math.sin(turn));
      const over = new THREE.Vector2(-along.y, along.x);
      const z = turn === 0 ? 0 : Math.sign(turn) * r * 0.9;
      for (let n = -40; n <= 40; n++) {
        let start: THREE.Vector3 | null = null;
        let last: THREE.Vector3 | null = null;
        const done = (): void => {
          if (start && last && start.distanceTo(last) > 0.008)
            parts.push(asGear(rod(start, last, r), NYLON, LACE));
          start = last = null;
        };
        for (let t = -0.5; t <= 0.5; t += 0.003) {
          const x = along.x * t + over.x * n * gap;
          const up = (from + to) / 2 + (along.y * t + over.y * n * gap) / LONG_M;
          const spot = at(x, up, z);
          if (!inside(x, up) || up < from || up > to) done();
          else {
            start ??= spot;
            last = spot;
          }
        }
        done();
      }
    }
  };
  const [back, front] = bars as [number, number];
  weave(0.017, 0.0011, TAIL, back);
  weave(0.026, 0.0019, back, front - 0.075);
  weave(0.016, 0.0011, front, 1);
  // The hole their toes dip through, with the cord that carries the binding along the bottom of it.
  const cord = front - 0.075;
  parts.push(asGear(rod(at(-half(cord), cord), at(half(cord), cord), 0.0042, 8), NYLON, LACE));
  // The binding: a pad for the boot, a strap over the toes, and one round the heel.
  const y = (up: number): number => (up - 1) * LONG_M;
  parts.push(
    asGear(
      softBox(0.082, 0.15, 0.006, 0.003, 5).translate(0, y(cord) - 0.052, 0.006),
      NYLON,
      LEATHER,
    ),
  );
  const loop = (up: number, rise: number, w: number): void => {
    const arc = new THREE.CatmullRomCurve3(
      [-1, -0.82, 0, 0.82, 1].map(
        (k) => new THREE.Vector3((k * w) / 2, y(up), 0.006 + rise * (1 - Math.abs(k) ** 3)),
      ),
    );
    const strap = new THREE.TubeGeometry(arc, 22, 0.011, 7);
    const p = strap.getAttribute('position');
    // Flat, like a belt: thin one way and wide the other.
    for (let i = 0; i < p.count; i++) {
      const mid = arc.getPointAt(Math.floor(i / 8) / 22);
      p.setXYZ(
        i,
        mid.x + (p.getX(i) - mid.x) * 0.22,
        mid.y + (p.getY(i) - mid.y),
        mid.z + (p.getZ(i) - mid.z) * 0.22,
      );
    }
    strap.computeVertexNormals();
    parts.push(asGear(strap, NYLON, LEATHER));
  };
  loop(cord - 0.012, 0.036, 0.1);
  loop(cord - 0.112, 0.03, 0.084);
  parts.push(
    asGear(
      new THREE.TorusGeometry(0.0105, 0.002, 6, 16).translate(0.034, y(cord - 0.012), 0.033),
      METAL,
      0xb8bec4,
    ),
  );
  return joinGear(parts);
}

/** A pair of snowshoes as the store hangs them: by their toes off one peg, one a little over the other. */
export function snowshoesGeometry(): THREE.BufferGeometry {
  return joinGear(
    [-1, 1].map((s) =>
      one()
        .rotateZ(s * 0.1)
        .translate(s * 0.082, 0, s > 0 ? 0.026 : 0),
    ),
  );
}
