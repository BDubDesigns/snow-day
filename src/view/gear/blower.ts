import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import type { Blow } from '../../core/state';
import type { GameData } from '../../data';
import { softBox } from '../propKit';
import { asGear, joinGear, METAL, NYLON, PLASTIC } from './material';
import { tube } from './shovel';

const BODY = 0xb23c0a;
const BLACK = 0x16181b;
const STEEL = 0x9aa3ab;

/** Where the auger turns, and how big it is (m). The mouth is at the front, at the origin, and it all runs back from there. */
const AUGER = { y: 0.25, z: 0.19, r: 0.2 };
const WHEEL = { y: 0.195, z: 0.72, r: 0.195, x: 0.235 };
/** The bar across the end of the handles. */
export const BAR = { y: 1.0, z: 0.94, x: 0.17 };

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
export const pipe = (points: THREE.Vector3[], r: number, round = 10): THREE.BufferGeometry =>
  tube(
    points,
    points.map(() => r),
    round,
  );

/** A flat outline, back from the front and up from the ground, given some width from `x` on. */
export function slab(outline: [number, number][], x: number, wide: number): THREE.BufferGeometry {
  const shape = new THREE.Shape(outline.map(([z, y]) => new THREE.Vector2(z, y)));
  const g = new THREE.ExtrudeGeometry(shape, { depth: wide, bevelEnabled: false });
  // Its own x is back and its own depth is across.
  g.applyMatrix4(
    new THREE.Matrix4().makeBasis(v(0, 0, 1), v(0, 1, 0), v(-1, 0, 0)).setPosition(x + wide, 0, 0),
  );
  return toCreasedNormals(g, 0.6);
}

/** Round the back of the housing, from the top lip to the bottom one. `out` is how far outside the auger. */
function round(out: number, lip: number): [number, number][] {
  const r = AUGER.r + out;
  const n = 14;
  const arc = Array.from({ length: n + 1 }, (_, i): [number, number] => {
    const a = Math.PI / 2 - (i / n) * Math.PI;
    return [AUGER.z + Math.cos(a) * r, AUGER.y + Math.sin(a) * r];
  });
  return [[lip, AUGER.y + r + 0.012], ...arc, [0.004, Math.max(0.006, AUGER.y - r)]];
}

/** Everything that doesn't move: the housing, engine, frame and handles. */
function bodyGeometry(w: number): THREE.BufferGeometry {
  const half = w / 2;
  const outer = round(0.036, 0.03);
  const inner = round(0.028, 0.03).reverse();
  const plate = round(0.05, 0.035);
  const parts = [
    asGear(slab([...outer, ...inner], -half, w), PLASTIC, BODY, 0.42, 0.1),
    asGear(slab(plate, -half - 0.006, 0.01), PLASTIC, BODY, 0.3),
    asGear(slab(plate, half - 0.004, 0.01), PLASTIC, BODY, 0.3),
    // The scraper along the bottom lip, and a skid shoe on each side.
    asGear(softBox(w, 0.02, 0.03, 0.004, 3).translate(0, 0.014, 0.02), METAL, STEEL),
  ];
  for (const s of [-1, 1])
    parts.push(
      asGear(
        softBox(0.012, 0.09, 0.2, 0.005, 3).translate(s * (half + 0.012), 0.06, 0.26),
        METAL,
        BLACK,
        0.2,
      ),
    );
  // Behind the auger: the drum the fan turns in, and the collar the chute sits on.
  parts.push(
    asGear(
      new THREE.CylinderGeometry(0.155, 0.155, 0.2, 26)
        .rotateX(Math.PI / 2)
        .translate(0, 0.27, 0.46),
      PLASTIC,
      BODY,
      0.2,
    ),
    asGear(
      new THREE.CylinderGeometry(0.09, 0.1, 0.07, 22).translate(0, 0.45, 0.42),
      METAL,
      BLACK,
      0.1,
    ),
    asGear(softBox(0.25, 0.2, 0.34, 0.02, 4).translate(0, 0.29, 0.68), PLASTIC, BODY, 0.12, 0.1),
  );
  // The engine: a block with fins, a shroud on top, the tank and its cap, a muffler and an air filter.
  parts.push(
    asGear(
      softBox(0.27, 0.15, 0.24, 0.02, 5).translate(0, 0.45, 0.68),
      METAL,
      0x2a2d31,
      0.05,
      0.15,
    ),
  );
  for (let i = 0; i < 5; i++)
    parts.push(
      asGear(
        softBox(0.05, 0.008, 0.2, 0.002, 2).translate(0.15, 0.4 + i * 0.022, 0.67),
        METAL,
        0x5a6066,
      ),
    );
  parts.push(
    asGear(
      new THREE.CylinderGeometry(0.115, 0.13, 0.075, 24).translate(-0.005, 0.555, 0.67),
      PLASTIC,
      BLACK,
      0.16,
    ),
    asGear(
      new THREE.CylinderGeometry(0.05, 0.085, 0.02, 20).translate(-0.005, 0.6, 0.67),
      PLASTIC,
      0x2b2e33,
      0.22,
    ),
    asGear(softBox(0.13, 0.1, 0.17, 0.035, 6).translate(-0.17, 0.53, 0.7), PLASTIC, BODY, 0.2),
    asGear(
      new THREE.CylinderGeometry(0.026, 0.026, 0.024, 14).translate(-0.18, 0.592, 0.67),
      PLASTIC,
      BLACK,
    ),
    asGear(
      softBox(0.085, 0.085, 0.14, 0.018, 5).translate(0.175, 0.545, 0.66),
      METAL,
      STEEL,
      0.02,
      0.1,
    ),
    asGear(
      pipe([v(0.2, 0.55, 0.6), v(0.225, 0.56, 0.57), v(0.24, 0.56, 0.54)], 0.013, 8),
      METAL,
      0x6b5a4c,
    ),
  );
  // Handles up and back to the bar, with a panel between them and the levers that make it go.
  for (const s of [-1, 1]) {
    parts.push(
      asGear(
        pipe(
          [
            v(s * 0.135, 0.33, 0.72),
            v(s * 0.15, 0.55, 0.83),
            v(s * 0.2, 0.83, 0.895),
            v(s * 0.235, 0.965, 0.925),
            v(s * 0.225, BAR.y, BAR.z),
            v(s * 0.2, BAR.y, BAR.z),
          ],
          0.0135,
        ),
        METAL,
        BLACK,
        0.05,
      ),
      asGear(
        new THREE.CylinderGeometry(0.0185, 0.0185, 0.13, 14)
          .rotateZ(Math.PI / 2)
          .translate(s * BAR.x, BAR.y, BAR.z),
        PLASTIC,
        0x23262a,
      ),
      asGear(
        softBox(0.1, 0.008, 0.014, 0.003, 2).translate(s * BAR.x, BAR.y - 0.012, BAR.z - 0.05),
        METAL,
        BLACK,
      ),
    );
  }
  parts.push(
    asGear(
      pipe([v(-0.2, BAR.y, BAR.z), v(0, BAR.y, BAR.z), v(0.2, BAR.y, BAR.z)], 0.0135),
      METAL,
      BLACK,
    ),
  );
  const panel = softBox(0.34, 0.03, 0.13, 0.012, 5).rotateX(0.5).translate(0, 0.9, 0.86);
  parts.push(asGear(panel, NYLON, BLACK, 0.12));
  for (const [x, tall] of [
    [-0.08, 0.07],
    [0, 0.095],
    [0.09, 0.06],
  ] as const) {
    const foot = v(x, 0.91, 0.86);
    const top = v(x + 0.004, 0.91 + tall, 0.84);
    parts.push(
      asGear(pipe([foot, top], 0.005, 6), METAL, STEEL),
      asGear(
        new THREE.SphereGeometry(0.015, 12, 8).translate(top.x, top.y, top.z),
        PLASTIC,
        x ? BLACK : BODY,
      ),
    );
  }
  // The lamp on the front of the panel, and the rod that turns the chute.
  parts.push(
    asGear(softBox(0.13, 0.055, 0.05, 0.016, 5).translate(0, 0.85, 0.79), PLASTIC, BLACK),
    asGear(softBox(0.105, 0.036, 0.012, 0.004, 3).translate(0, 0.85, 0.763), PLASTIC, 0xf4efe0),
    asGear(
      pipe([v(0.02, 0.89, 0.84), v(0.05, 0.66, 0.66), v(0.075, 0.485, 0.45)], 0.006, 7),
      METAL,
      STEEL,
    ),
  );
  return joinGear(parts);
}

/** Two ribbons that wind in toward the middle from each end, on a shaft along the origin. */
function augerGeometry(w: number): THREE.BufferGeometry {
  const parts = [
    asGear(
      new THREE.CylinderGeometry(0.017, 0.017, w - 0.02, 12).rotateZ(Math.PI / 2),
      METAL,
      BLACK,
    ),
    asGear(new THREE.SphereGeometry(0.052, 14, 10).scale(1, 1, 1.25), METAL, 0x4a4f55),
  ];
  const n = 40;
  for (const side of [-1, 1])
    for (const face of [-1, 1]) {
      const pos: number[] = [];
      const index: number[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const a = t * Math.PI * 2 * 1.35 * side + (side > 0 ? 0 : 1);
        const x = side * (0.045 + t * (w / 2 - 0.065));
        const teeth = i % 4 < 2 ? 0 : 0.014;
        for (const r of [AUGER.r * 0.66, AUGER.r - teeth])
          pos.push(x + face * 0.003, Math.cos(a) * r, Math.sin(a) * r);
        if (i === n) continue;
        const k = i * 2;
        const q = [k, k + 1, k + 2, k + 1, k + 3, k + 2];
        index.push(...(face > 0 ? q : q.reverse()));
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      parts.push(asGear(g, METAL, 0x8c2f0a, 0.35, 0.15));
    }
  return joinGear(parts);
}

/** A duct through some sections, each with its middle, which way it leans (radians) and half its width and depth. */
export function duct(
  sections: { y: number; z: number; lean: number; w: number; d: number }[],
  out: 1 | -1,
): THREE.BufferGeometry {
  const n = 28;
  const pos: number[] = [];
  const index: number[] = [];
  sections.forEach(({ y, z, lean, w, d }, j) => {
    for (let i = 0; i <= n; i++) {
      const a = (i / n) * Math.PI * 2;
      // A rectangle with well rounded corners.
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const k = (Math.abs(c) ** 5 + Math.abs(s) ** 5) ** -0.2;
      const [x, back] = [c * k * w, s * k * d];
      pos.push(x, y + back * Math.sin(lean), z + back * Math.cos(lean));
      if (i === n || j === sections.length - 1) continue;
      const q = j * (n + 1) + i;
      const up = q + n + 1;
      if (out > 0) index.push(q, up, q + 1, q + 1, up, up + 1);
      else index.push(q, q + 1, up, q + 1, up + 1, up);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** The chute, standing on its collar, with a hinged hood at the top that leans over to throw straight ahead (-z). */
function chuteGeometry(upM: number): THREE.BufferGeometry {
  const from = 0.47;
  const tall = upM - from;
  const parts: THREE.BufferGeometry[] = [];
  const add = (
    way: [up: number, z: number, lean: number, w: number, d: number][],
    colour: number,
  ): void => {
    // Smoothed out between the sections, so it bends and doesn't kink.
    const path = [0, 1, 2, 3, 4].map(
      (k) =>
        new THREE.CatmullRomCurve3(
          way.map((s) => v(s[k as 0], 0, 0)),
          false,
          'catmullrom',
          0.5,
        ),
    );
    const at = Array.from({ length: 19 }, (_, i) => {
      const [up = 0, z = 0, lean = 0, w = 0, d = 0] = path.map((c) => c.getPoint(i / 18).x);
      return { y: from + up * tall, z, lean, w, d };
    });
    parts.push(asGear(duct(at, 1), NYLON, colour, colour === BLACK ? -0.2 : 0.16));
    const inner = at.map((a) => ({ ...a, w: a.w - 0.005, d: a.d - 0.005 }));
    parts.push(asGear(duct(inner, -1), PLASTIC, colour, 0.55, 0.45));
  };
  add(
    [
      [0, 0, 0, 0.072, 0.072],
      [0.12, 0, 0, 0.078, 0.068],
      [0.45, 0.006, 0, 0.082, 0.062],
      [0.74, 0.004, 0.1, 0.086, 0.06],
      [0.8, 0, 0.14, 0.087, 0.06],
    ],
    BODY,
  );
  add(
    [
      [0.7, 0.004, 0.08, 0.093, 0.067],
      [0.82, -0.004, 0.24, 0.094, 0.067],
      [0.94, -0.03, 0.55, 0.095, 0.064],
      [1.03, -0.075, 0.9, 0.096, 0.06],
      [1.07, -0.135, 1.2, 0.097, 0.055],
      [1.07, -0.19, 1.38, 0.098, 0.05],
    ],
    BLACK,
  );
  // The hinge it tips on, a rib round the middle, and the ring it all turns on.
  const rib = (up: number, z: number): THREE.BufferGeometry =>
    softBox(0.174, 0.014, 0.134, 0.006, 3).translate(0, from + up * tall, z);
  parts.push(
    asGear(rib(0.4, 0.005), PLASTIC, BODY, 0.2),
    asGear(
      new THREE.CylinderGeometry(0.009, 0.009, 0.21, 10)
        .rotateZ(Math.PI / 2)
        .translate(0, from + 0.76 * tall, 0.062),
      METAL,
      STEEL,
    ),
    asGear(
      new THREE.TorusGeometry(0.088, 0.012, 8, 28)
        .rotateX(Math.PI / 2)
        .translate(0, from + 0.02, 0),
      METAL,
      BLACK,
    ),
  );
  return joinGear(parts);
}

/** A pair of wheels on their axle, with tread that bites. */
function wheelsGeometry(): THREE.BufferGeometry {
  const parts = [
    asGear(
      new THREE.CylinderGeometry(0.014, 0.014, WHEEL.x * 2, 10).rotateZ(Math.PI / 2),
      METAL,
      STEEL,
    ),
  ];
  for (const s of [-1, 1]) {
    const tyre = new THREE.TorusGeometry(WHEEL.r - 0.05, 0.05, 10, 30)
      .rotateY(Math.PI / 2)
      .scale(1.15, 1, 1)
      .translate(s * WHEEL.x, 0, 0);
    parts.push(asGear(tyre, PLASTIC, 0x101113, 0.3));
    parts.push(
      asGear(
        new THREE.CylinderGeometry(0.1, 0.1, 0.05, 20)
          .rotateZ(Math.PI / 2)
          .translate(s * WHEEL.x, 0, 0),
        METAL,
        0xb9bfc5,
        0.1,
      ),
    );
    const lugs = 16;
    for (let i = 0; i < lugs; i++)
      for (const half of [-1, 1]) {
        const lug = softBox(0.05, 0.014, 0.022, 0.004, 1)
          .rotateY(half * 0.5)
          .translate(s * WHEEL.x + half * 0.024, WHEEL.r - 0.004, 0)
          .rotateX(((i + (half > 0 ? 0.5 : 0)) / lugs) * Math.PI * 2);
        parts.push(asGear(lug, PLASTIC, 0x141517, 0.35));
      }
  }
  return joinGear(parts);
}

/** All of it in one piece, standing still, for wherever it's kept. */
export function blowerGeometry(data: GameData): THREE.BufferGeometry {
  const { bladeW, blow } = data.tools.shovels.blower;
  return joinGear([
    bodyGeometry(bladeW),
    augerGeometry(bladeW).translate(0, AUGER.y, AUGER.z),
    chuteGeometry(blow?.chute.upM ?? 1).translate(0, 0, blow?.chute.backM ?? 0.4),
    wheelsGeometry().translate(0, WHEEL.y, WHEEL.z),
  ]);
}

/** The snowblower they walk behind. It's placed by its mouth, with the handles toward them. */
export class BlowerView {
  readonly group = new THREE.Group();
  readonly #auger: THREE.Mesh;
  readonly #chute: THREE.Mesh;
  readonly #wheels: THREE.Mesh;
  #shake = 0;

  constructor(data: GameData, gear: THREE.Material) {
    const { bladeW, blow } = data.tools.shovels.blower;
    const part = (g: THREE.BufferGeometry, name: string): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, gear);
      mesh.castShadow = mesh.receiveShadow = true;
      mesh.name = name;
      this.group.add(mesh);
      return mesh;
    };
    part(bodyGeometry(bladeW), 'snowblower');
    this.#auger = part(augerGeometry(bladeW), 'auger');
    this.#auger.position.set(0, AUGER.y, AUGER.z);
    this.#chute = part(chuteGeometry(blow?.chute.upM ?? 1), 'chute');
    this.#chute.position.z = blow?.chute.backM ?? 0.4;
    this.#wheels = part(wheelsGeometry(), 'wheels');
    this.#wheels.position.set(0, WHEEL.y, WHEEL.z);
    this.group.visible = false;
  }

  /** `went` is how far it has rolled since the last frame (m), and `working` whether its mouth is turning. */
  update(blow: Blow, went: number, working: boolean, dt: number): void {
    this.#chute.rotation.y = -blow.chute;
    this.#wheels.rotation.x -= went / WHEEL.r;
    if (working) this.#auger.rotation.x -= dt * (11 - 5 * blow.strain);
    // An engine that's running is never quite still, and it shudders when it's got its mouth full.
    this.#shake += dt * (working ? 92 - 30 * blow.strain : 58);
    const much = working ? 0.0014 + 0.0026 * blow.strain : 0.0006;
    for (const part of this.group.children)
      part.position.x = part === this.#wheels ? 0 : Math.sin(this.#shake) * much;
  }
}
