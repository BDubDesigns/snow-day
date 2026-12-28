import * as THREE from 'three';
import { atHouse } from '../core/house';
import { Bumps } from '../core/ground';
import { Rng } from '../core/rng';
import { lotAt, type Place, placeOf } from '../core/town';
import type { GameData, House, Tier } from '../data';
import { Flags } from './flag';
import { glowPoints } from './particles';
import { type Glow, Pieces, type Walls } from './propKit';
import { buildYard, house, pine } from './yardProps';

/** Plain houses this close together (m) are one mesh. */
const BLOCK_M = 70;

/** Something standing in the town. */
interface Standing {
  /** The house it is, if it's one of the ones with a yard. */
  id?: House['id'];
  x: number;
  z: number;
  group: THREE.Group;
  glows: THREE.Points;
  flags: Flags | null;
}

/** Turns and moves something from its own yard to where that is in the town. */
export function townFrame({ x, z, faces: f }: Place): THREE.Matrix4 {
  return new THREE.Matrix4()
    .makeBasis(
      new THREE.Vector3(f.z, 0, -f.x),
      new THREE.Vector3(0, 1, 0),
      new THREE.Vector3(f.x, 0, f.z),
    )
    .setPosition(x, 0, z);
}

/**
 * The whole town, as it looks from any yard in it. It's built once, in the town's own metres, and then
 * turned and moved so the yard they're in is where that yard always is. The house there steps aside for
 * the real one.
 */
export class TownView {
  readonly group = new THREE.Group();
  readonly #data: GameData;
  readonly #tier: Tier;
  readonly #all: Standing[] = [];
  readonly #trees: { x: number; z: number; h: number; turn: number }[];
  readonly #pines: THREE.InstancedMesh;

  constructor(data: GameData, tier: Tier, material: (walls?: Walls) => THREE.Material) {
    this.#data = data;
    this.#tier = tier;
    const { town } = data;
    this.group.matrixAutoUpdate = false;
    for (const home of town.homes) {
      const { solid, lit, glows, flags, walls } = buildYard(atHouse(data, home.house), true);
      const place = lotAt(town, home);
      const stood = this.#stand(place, solid, lit, glows, material(walls));
      stood.id = home.house;
      stood.group.applyMatrix4(townFrame(place));
      if (flags.length) {
        const hoists = flags.map(({ x, y, z, r }) => {
          const at = new THREE.Vector3(x, y, z).applyMatrix4(stood.group.matrix);
          return { x: at.x, y: at.y, z: at.z, r };
        });
        stood.flags = new Flags(hoists, data.look.wind);
        this.group.add(stood.flags.mesh);
      }
    }
    const blocks = new Map<string, { solid: Pieces; lit: Pieces; glows: Glow[] }>();
    for (const other of town.others) {
      const place = lotAt(town, other);
      const key = `${Math.floor(place.x / BLOCK_M)},${Math.floor(place.z / BLOCK_M)}`;
      const block = blocks.get(key) ?? {
        solid: new Pieces(true),
        lit: new Pieces(true),
        glows: [],
      };
      blocks.set(key, block);
      const { solid, lit, glows } = block;
      solid.frame = lit.frame = townFrame(place);
      const { w, d, h, wall, door, roof, at } = other;
      house(solid, lit, { w, d, h }, { wall, door, roof, seed: `${key}${at}`, detail: false }, []);
      const v = new THREE.Vector3(0.05 * w, 1.75, d / 2 + 0.3).applyMatrix4(solid.frame);
      glows.push({ x: v.x, y: v.y, z: v.z, colour: 0xffb765, size: 2.4 });
    }
    for (const { solid, lit, glows } of blocks.values()) {
      const all = solid.geometry();
      all.computeBoundingSphere();
      const { center } = all.boundingSphere as THREE.Sphere;
      this.#stand({ x: center.x, z: center.z }, all, lit.geometry(), glows, material());
    }
    this.#trees = plant(data);
    this.#pines = new THREE.InstancedMesh(farPine(), material(), tier.farPines);
    this.#pines.frustumCulled = false;
    this.group.add(this.#pines);
  }

  #stand(
    { x, z }: { x: number; z: number },
    solid: THREE.BufferGeometry,
    lit: THREE.BufferGeometry,
    lights: Glow[],
    material: THREE.Material,
  ): Standing {
    const group = new THREE.Group();
    const glows = glowPoints(lights);
    group.add(new THREE.Mesh(solid, material), new THREE.Mesh(lit, SHINE), glows);
    this.group.add(group);
    const stood: Standing = { x, z, group, glows, flags: null };
    this.#all.push(stood);
    return stood;
  }

  /** Every halo, which has to know the screen's size. */
  get glows(): THREE.Points[] {
    return this.#all.map((s) => s.glows);
  }

  /** Puts a yard at the middle of things, with the rest of the town round it. */
  move(id: House['id']): void {
    const here = placeOf(this.#data, id);
    this.group.matrix.copy(townFrame(here)).invert();
    this.group.matrixWorldNeedsUpdate = true;
    const { seenM } = this.#data.town;
    for (const s of this.#all) {
      const on = s.id !== id && Math.hypot(s.x - here.x, s.z - here.z) < seenM;
      s.group.visible = on;
      if (s.flags) s.flags.mesh.visible = on;
    }
    const near = this.#trees
      .map((t) => ({ ...t, off: Math.hypot(t.x - here.x, t.z - here.z) }))
      .sort((a, b) => a.off - b.off)
      .slice(0, this.#tier.farPines);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    near.forEach(({ x, z, h, turn }, i) => {
      m.compose(
        new THREE.Vector3(x, 0, z),
        q.setFromAxisAngle(up, turn),
        new THREE.Vector3(h * 0.95, h, h * 0.95),
      );
      this.#pines.setMatrixAt(i, m);
    });
    this.#pines.count = near.length;
    this.#pines.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    for (const { flags } of this.#all) if (flags?.mesh.visible) flags.update(dt);
  }
}

const SHINE = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

/** One pine a metre tall, for all of them. */
function farPine(): THREE.BufferGeometry {
  const p = new Pieces();
  pine(p, 1, 'far', 5, 6);
  return p.geometry();
}

/** Where the trees are: scattered through the town, clear of every road and yard, and thick along the river. */
function plant({ town }: GameData): { x: number; z: number; h: number; turn: number }[] {
  const { seed, perHa, beltPerHa, clearM, lawns } = town.woods;
  const { streets, others, homes, seenM } = town;
  const south = streets.filter((s) => s.runs === 'south');
  const east = streets.filter((s) => s.runs === 'east');
  const ends = (all: typeof streets): [number, number] => [
    Math.min(...all.map((s) => s.at)),
    Math.max(...all.map((s) => s.at)),
  ];
  const [x0, x1] = ends(south);
  const [z0, z1] = ends(east);
  // As far past the last street on every side as anybody can see.
  const [w, d] = [x1 - x0 + seenM * 2, z1 - z0 + seenM * 2];
  const rng = new Rng(seed);
  const kept = [
    ...homes.map((h) => ({ ...lotAt(town, h), r: 19 })),
    ...others.map((o) => ({ ...lotAt(town, o), r: 9.5 })),
  ];
  const trees: { x: number; z: number; h: number; turn: number }[] = [];
  const n = Math.round((w * d * beltPerHa) / 10_000);
  for (let i = 0; i < n; i++) {
    const x = x0 - seenM + rng.next() * w;
    const z = z0 - seenM + rng.next() * d;
    const [h, turn, luck] = [rng.range(5.5, 11), rng.range(0, 6), rng.next()];
    const belt = z > z1 + clearM * 2;
    if (!belt && luck > perHa / beltPerHa) continue;
    const onRoad = streets.some(({ runs, at, from, to }) => {
      const [along, off] = runs === 'east' ? [x, z - at] : [z, x - at];
      return Math.abs(off) < clearM && along > from - clearM && along < to + clearM;
    });
    if (onRoad || kept.some((k) => Math.hypot(x - k.x, z - k.z) < k.r)) continue;
    if (lawns.some((l) => Math.abs(x - l.x) < l.w / 2 && Math.abs(z - l.z) < l.d / 2)) continue;
    trees.push({ x, z, h, turn });
  }
  return trees;
}

/** The mountains all round the town, a long way off. They stay as far away wherever they go. */
export function buildHills(
  data: GameData,
): THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> {
  // A ring of mountains, with one big white one, as you'd see from Bellingham.
  const bumps = new Bumps('mountains');
  const around = 220;
  const pos: number[] = [];
  const col: number[] = [];
  const index: number[] = [];
  const haze = new THREE.Color(data.look.fog.colour);
  const blue = new THREE.Color(0x7f9fc6);
  const white = new THREE.Color(0xf3f7ff);
  const c = new THREE.Color();
  const dist = 150;
  for (let i = 0; i <= around; i++) {
    const t = i / around;
    const a = t * Math.PI * 2;
    const loop = (f: number, s: number): number =>
      bumps.at(Math.cos(a) * f + s, Math.sin(a) * f + s);
    let top = 10 + loop(3, 5) * 5 + loop(9, 9) * 3 + loop(24, 3) * 1.6;
    const big = Math.abs(((a - 5.35 + Math.PI * 3) % (Math.PI * 2)) - Math.PI);
    top += 27 * Math.max(0, 1 - big / 0.3) ** 1.25;
    for (const [share, tint] of [
      [0, 0],
      [0.45, 0.35],
      [1, 1],
    ] as const) {
      pos.push(Math.cos(a) * dist, top * share - 2, Math.sin(a) * dist);
      c.copy(haze)
        .lerp(blue, 0.55 * share + 0.12)
        .lerp(white, tint * THREE.MathUtils.clamp((top - 9) / 13, 0, 0.92));
      col.push(c.r, c.g, c.b);
    }
    if (i < around) {
      for (let k = 0; k < 2; k++) {
        const b = i * 3 + k;
        index.push(b, b + 3, b + 1, b + 1, b + 3, b + 4);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(index);
  const hills = new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.DoubleSide, fog: false }),
  );
  hills.frustumCulled = false;
  hills.renderOrder = -9;
  return hills;
}
