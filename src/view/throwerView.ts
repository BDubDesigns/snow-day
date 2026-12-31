import * as THREE from 'three';
import type { Motor } from '../core/drive';
import { rideOf } from '../core/drive';
import type { Thrower } from '../core/thrower';
import type { GameData } from '../data';
import { duct, pipe, slab } from './gear/blower';
import { asGear, joinGear, METAL, PLASTIC } from './gear/material';
import { softBox } from './propKit';
import { seen } from './rideView';
import { softShade } from './softShade';

const BODY = 0xb5361a;
const DARK = 0x1c1e21;
const STEEL = 0x8b939a;
const RUST = 0x6d4a35;
const LENS = 0xf3ead2;
const FLAG = 0xe8551c;

/** Where the auger turns, back from its mouth and up from the road, and how big it is (m). */
const AUGER = { y: 0.4, z: 0.4, r: 0.33 };
/** Where the chute turns, back from the mouth, and how high it starts (m). */
const NECK_Y = 1.02;
/** How far back from its mouth it all goes, engine and all (m). */
const DEEP_M = 1.28;

const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
const box = (
  w: number,
  h: number,
  d: number,
  at: [number, number, number],
  r = 0.012,
): THREE.BufferGeometry => softBox(w, h, d, r, 3).translate(...at);
const drum = (r: number, r2: number, h: number, round = 22): THREE.CylinderGeometry =>
  new THREE.CylinderGeometry(r, r2, h, round);

/** Everything that doesn't turn: the housing with its mouth at the origin, facing -z, the engine on its back, and the frame. */
function bodyShape(w: number, h: number): THREE.BufferGeometry {
  const half = w / 2;
  const paint = (g: THREE.BufferGeometry, worn = 0.22): THREE.BufferGeometry =>
    asGear(g, METAL, BODY, worn, 0.1);
  // Round the back of the auger, from the lip at the top to the scraper at the bottom.
  const n = 12;
  const back = (out: number): [number, number][] => {
    const r = AUGER.r + 0.05 + out;
    const arc = Array.from({ length: n + 1 }, (_, i): [number, number] => {
      const a = Math.PI / 2 - (i / n) * Math.PI * 0.94;
      return [AUGER.z + Math.cos(a) * r, AUGER.y + Math.sin(a) * r];
    });
    return [[0.06, h + out], ...arc, [0.02, 0.012 - Math.min(0, out)]];
  };
  const side: [number, number][] = [
    [0, 0.03],
    [0.05, h + 0.03],
    [0.44, h + 0.04],
    [0.8, 0.62],
    [0.84, 0.2],
    [0.62, 0.03],
  ];
  const parts = [
    paint(slab([...back(0.02), ...back(0).reverse()], -half, w), 0.45),
    // The bottom edge is worn bright, and there's an angle along the top to stiffen it.
    asGear(box(w, 0.03, 0.09, [0, 0.02, 0.04], 0.006), METAL, STEEL),
    paint(box(w + 0.02, 0.05, 0.07, [0, h + 0.03, 0.07])),
    paint(box(w * 0.72, 0.06, 0.06, [0, 0.55, 0.79])),
  ];
  for (const s of [-1, 1]) {
    const x = s * half;
    parts.push(
      paint(slab(side, x - 0.012, 0.024), 0.35),
      // A skid shoe, and a knife that stands up from the corner to cut down whatever's higher than it is.
      asGear(box(0.05, 0.09, 0.5, [x + s * 0.03, 0.055, 0.42], 0.01), METAL, STEEL, 0.1),
      asGear(box(0.022, 0.62, 0.1, [x, h + 0.3, 0.06], 0.004).rotateZ(0), METAL, STEEL, 0.15),
      asGear(
        drum(0.07, 0.07, 0.05, 14)
          .rotateZ(Math.PI / 2)
          .translate(x + s * 0.03, AUGER.y, AUGER.z),
        METAL,
        DARK,
      ),
      // A stick with a flag of tape, so they can see from the seat how wide it is.
      asGear(pipe([v(x, h, 0.3), v(x, h + 0.75, 0.34)], 0.009, 6), PLASTIC, FLAG),
      asGear(box(0.03, 0.09, 0.05, [x, h + 0.72, 0.34], 0.004), PLASTIC, FLAG),
    );
  }
  // The drum the fan turns in, behind the auger, and the collar the chute stands on.
  parts.push(
    paint(
      drum(0.36, 0.36, 0.26, 30)
        .rotateX(Math.PI / 2)
        .translate(0, 0.44, 0.86),
      0.2,
    ),
    asGear(
      drum(0.3, 0.3, 0.03, 26)
        .rotateX(Math.PI / 2)
        .translate(0, 0.44, 1.0),
      METAL,
      DARK,
    ),
    paint(box(0.42, 0.42, 0.34, [0, 0.8, 0.52], 0.03)),
    asGear(drum(0.2, 0.22, 0.09, 26).translate(0, NECK_Y - 0.02, 0.42), METAL, DARK),
  );
  // Its own engine, up on the back beside the chute: a cowl over it, a grille, an air filter and a stack.
  const e = { y: 1.0, z: 0.98 };
  parts.push(
    asGear(box(1.02, 0.05, 0.6, [0, 0.72, e.z], 0.008), METAL, DARK, 0.1),
    paint(box(0.74, 0.44, 0.52, [0.02, e.y, e.z], 0.05), 0.12),
    asGear(box(0.76, 0.05, 0.54, [0.02, e.y - 0.2, e.z], 0.01), METAL, DARK),
    asGear(box(0.2, 0.3, 0.4, [-0.44, e.y - 0.04, e.z], 0.03), PLASTIC, DARK),
    asGear(drum(0.03, 0.03, 0.03, 12).translate(-0.44, e.y + 0.125, e.z - 0.06), METAL, STEEL),
    asGear(
      drum(0.085, 0.085, 0.24, 18)
        .rotateX(Math.PI / 2)
        .translate(0.5, e.y + 0.02, e.z - 0.02),
      PLASTIC,
      DARK,
      0.1,
    ),
    asGear(
      drum(0.055, 0.055, 0.3, 14)
        .rotateZ(Math.PI / 2)
        .translate(0.2, e.y + 0.27, e.z + 0.12),
      METAL,
      RUST,
      0.3,
    ),
    asGear(
      pipe(
        [
          v(0.34, e.y + 0.27, e.z + 0.12),
          v(0.42, e.y + 0.29, e.z + 0.12),
          v(0.43, e.y + 0.52, e.z + 0.12),
        ],
        0.024,
        10,
      ),
      METAL,
      RUST,
      0.2,
    ),
  );
  for (let i = 0; i < 6; i++)
    parts.push(
      asGear(
        box(0.5, 0.014, 0.012, [0.02, e.y - 0.11 + i * 0.045, e.z + 0.262], 0.003),
        METAL,
        DARK,
      ),
    );
  // The belt that drives the fan, under a guard.
  parts.push(paint(box(0.16, 0.56, 0.1, [0.14, 0.72, 1.06], 0.03), 0.18));
  return joinGear(parts);
}

/** Two bright ribbons that wind in toward the middle, on a shaft along the origin. */
function augerShape(w: number): THREE.BufferGeometry {
  const parts = [
    asGear(drum(0.045, 0.045, w - 0.03, 14).rotateZ(Math.PI / 2), METAL, DARK),
    asGear(new THREE.SphereGeometry(0.11, 16, 12).scale(1.1, 1, 1), METAL, 0x4a4f55),
  ];
  const turns = 1.6;
  const n = 46;
  for (const side of [-1, 1]) {
    for (const face of [-1, 1]) {
      const pos: number[] = [];
      const index: number[] = [];
      for (let i = 0; i <= n; i++) {
        const t = i / n;
        const a = t * Math.PI * 2 * turns * side + (side > 0 ? 0 : 1);
        const x = side * (0.1 + t * (w / 2 - 0.13));
        // Notched along its edge, to bite.
        const teeth = i % 4 < 2 ? 0 : 0.022;
        for (const r of [AUGER.r * 0.6, AUGER.r - teeth])
          pos.push(x + face * 0.006, Math.cos(a) * r, Math.sin(a) * r);
        if (i === n) continue;
        const k = i * 2;
        const q = [k, k + 1, k + 2, k + 1, k + 3, k + 2];
        index.push(...(face > 0 ? q : q.reverse()));
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setIndex(index);
      g.computeVertexNormals();
      parts.push(asGear(g, METAL, 0xc9862a, 0.4, 0.1));
    }
    // The arms that hold them out from the shaft.
    for (let i = 0; i <= 4; i++) {
      const t = 0.04 + (i / 4) * 0.92;
      const a = t * Math.PI * 2 * turns * side + (side > 0 ? 0 : 1);
      const x = side * (0.1 + t * (w / 2 - 0.13));
      const r = AUGER.r * 0.8;
      parts.push(
        asGear(pipe([v(x, 0, 0), v(x, Math.cos(a) * r, Math.sin(a) * r)], 0.014, 6), METAL, DARK),
      );
    }
  }
  return joinGear(parts);
}

/** The chute, standing at the origin, with a hood at the top that throws the way -z goes. */
function chuteShape(tall: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const path = (
    rows: readonly (readonly [up: number, z: number, lean: number, w: number, d: number])[],
  ): Parameters<typeof duct>[0] => {
    const curves = [0, 1, 2, 3, 4].map(
      (k) =>
        new THREE.CatmullRomCurve3(
          rows.map((s) => v(s[k as 0], 0, 0)),
          false,
          'catmullrom',
          0.5,
        ),
    );
    return Array.from({ length: 15 }, (_, i) => {
      const [up = 0, z = 0, lean = 0, w = 0, d = 0] = curves.map((c) => c.getPoint(i / 14).x);
      return { y: up * tall, z, lean, w, d };
    });
  };
  const add = (at: Parameters<typeof duct>[0], colour: number, worn: number): void => {
    parts.push(asGear(duct(at, 1), METAL, colour, worn, 0.1));
    const inner = at.map((a) => ({ ...a, w: a.w - 0.01, d: a.d - 0.01 }));
    parts.push(asGear(duct(inner, -1), METAL, STEEL, 0.4, 0.3));
  };
  add(
    path([
      [0, 0, 0, 0.17, 0.17],
      [0.2, 0, 0, 0.17, 0.16],
      [0.5, 0.01, 0.02, 0.165, 0.145],
      [0.8, 0.01, 0.12, 0.17, 0.135],
    ]),
    BODY,
    0.25,
  );
  add(
    path([
      [0.72, 0.012, 0.1, 0.182, 0.15],
      [0.86, -0.01, 0.35, 0.184, 0.148],
      [0.97, -0.07, 0.75, 0.186, 0.14],
      [1.03, -0.17, 1.1, 0.188, 0.13],
      [1.04, -0.3, 1.3, 0.19, 0.12],
    ]),
    BODY,
    0.2,
  );
  // Bands round it, the ring it turns on, and the little ram that tips the hood.
  for (const up of [0.3, 0.6])
    parts.push(asGear(box(0.36, 0.03, 0.33, [0, up * tall, 0.005], 0.008), METAL, BODY, 0.3));
  parts.push(
    asGear(drum(0.235, 0.235, 0.035, 28), METAL, STEEL, 0.1),
    asGear(pipe([v(0.02, 0.45 * tall, 0.17), v(0.02, 0.88 * tall, 0.15)], 0.02, 8), METAL, STEEL),
  );
  return joinGear(parts);
}

/** What it hangs off: a frame up the front of the truck, an arm back under each side of the bumper, and a pair of lights. */
function frameShape(long: number, high: number): THREE.BufferGeometry {
  const parts: THREE.BufferGeometry[] = [];
  const bar = (a: THREE.Vector3, b: THREE.Vector3, r = 0.038, colour = DARK): void => {
    parts.push(asGear(pipe([a, b], r, 8), METAL, colour, 0.08));
  };
  for (const s of [-1, 1]) {
    bar(v(s * 0.44, 0.34, 0), v(s * 0.42, 0.42, long + 0.4), 0.045);
    bar(v(s * 0.34, 0.4, long - 0.06), v(s * 0.34, high, long - 0.06), 0.03);
    bar(v(s * 0.3, 0.66, 0.02), v(s * 0.33, high * 0.92, long - 0.08), 0.024, STEEL);
    const lamp = (g: THREE.BufferGeometry, z: number): THREE.BufferGeometry =>
      g.rotateX(Math.PI / 2).translate(s * 0.66, high + 0.14, long - 0.06 + z);
    parts.push(
      asGear(lamp(drum(0.1, 0.07, 0.11, 16), 0), PLASTIC, DARK),
      asGear(lamp(drum(0.086, 0.086, 0.012, 16), -0.058), PLASTIC, LENS),
    );
  }
  bar(v(-0.7, high, long - 0.06), v(0.7, high, long - 0.06), 0.03);
  bar(v(-0.44, 0.37, long * 0.5), v(0.44, 0.37, long * 0.5), 0.03);
  return joinGear(parts);
}

/** How fast the auger turns ticking over, and flat out (radians a second). */
const SPINS = { idle: 2.4, works: 11 };

/** The big blower on the front of whatever they're driving. */
export class ThrowerView {
  /** In the town's own metres. */
  readonly group = new THREE.Group();
  readonly #body: THREE.Mesh;
  readonly #auger: THREE.Mesh;
  readonly #chute: THREE.Mesh;
  readonly #frame: THREE.Mesh;
  readonly #data: GameData;
  /** What it throws on the snow where the sun's own shadow of it isn't drawn. */
  readonly #under: THREE.Mesh;
  /** How far round the auger is, and how fast it's turning. */
  #round = 0;
  #spin = 0;
  #shakes = 0;

  constructor(
    data: GameData,
    gear: THREE.Material,
    { on, aheadM }: Pick<Thrower, 'on' | 'aheadM'>,
  ) {
    this.#data = data;
    const { w, h, chute, mounts } = data.thrower;
    this.#body = new THREE.Mesh(bodyShape(w, h), gear);
    this.#auger = new THREE.Mesh(augerShape(w - 0.06), gear);
    this.#chute = new THREE.Mesh(chuteShape(chute.upM - NECK_Y), gear);
    const long = aheadM - DEEP_M - rideOf(data, on).d / 2;
    this.#frame = new THREE.Mesh(frameShape(long, mounts[on]?.postM ?? 1), gear);
    this.#auger.position.set(0, AUGER.y, AUGER.z);
    this.#chute.position.set(0, NECK_Y, chute.backM);
    this.#frame.position.set(0, 0, DEEP_M);
    // As far back as the truck's own, and a little under that.
    const deep = DEEP_M + long + 0.5;
    this.#under = softShade(w + 0.5, deep + 0.3, 0.6, 0.55);
    this.#under.position.z = deep / 2;
    this.#under.visible = false;
    this.group.add(this.#body, this.#auger, this.#chute, this.#frame, this.#under);
  }

  /** Whether it throws the sun's own shadow, or a soft one that goes along with it. */
  set casts(on: boolean) {
    for (const mesh of [this.#body, this.#auger, this.#chute, this.#frame]) mesh.castShadow = on;
    this.#under.visible = !on;
  }

  /** Puts it where it is `ahead` seconds after the last tick. */
  update(t: Thrower, m: Motor, ahead: number, dt: number): void {
    const now = seen(m, ahead);
    const { liftsM } = this.#data.thrower;
    const up = t.up * t.up * (3 - 2 * t.up);
    const works = m.on && t.down;
    const want = !m.on ? 0 : works ? SPINS.works * (1 - 0.45 * t.strain) : SPINS.idle * 0;
    this.#spin += (want - this.#spin) * (1 - Math.exp(-3 * dt));
    this.#round = (this.#round + this.#spin * dt) % (Math.PI * 2);
    // It shudders when it's working hard.
    this.#shakes += dt * 47;
    const shake = works ? (0.002 + 0.006 * t.strain) * Math.sin(this.#shakes) : 0;
    this.group.position.set(
      now.x + Math.sin(now.yaw) * t.aheadM,
      up * (liftsM + m.y) + shake,
      now.z - Math.cos(now.yaw) * t.aheadM,
    );
    this.group.rotation.set(-0.05 * up, -now.yaw, shake * 0.4, 'YXZ');
    // On the snow, however high it's been lifted.
    this.#under.position.y = m.y + 0.03 - this.group.position.y;
    this.#auger.rotation.x = this.#round;
    this.#chute.rotation.y = -t.chute;
  }
}
