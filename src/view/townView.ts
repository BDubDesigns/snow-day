import * as THREE from 'three';
import { atHouse } from '../core/house';
import { lotAt, type Place, placeOf, type Spot } from '../core/town';
import { type Pine, plant } from '../core/woods';
import type { GameData, House, Tier } from '../data';
import { Flags } from './flag';
import { alongTheRoad, landmark } from './mainStreet';
import { glowPoints } from './particles';
import { type Glow, Pieces, type Walls } from './propKit';
import { buildYard, house, pine } from './yardProps';

/** Plain houses this close together (m) are one mesh. */
const BLOCK_M = 70;

/** They have to go this far (m) before what's in sight is worked out again. */
const STEP_M = 8;
/** Trees are counted in rings this wide round them, out to where the haze has them (m). */
const RING_M = 2;
const RINGS = 110;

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
 * turned and moved so the yard they're in is where that yard always is. A house steps aside for the real
 * one (view/yardView.ts) while they're near it.
 */
export class TownView {
  readonly group = new THREE.Group();
  readonly #data: GameData;
  readonly #tier: Tier;
  readonly #all: Standing[] = [];
  readonly #trees: Pine[];
  readonly #pines: THREE.InstancedMesh;
  /** Where what's in sight was last worked out for. */
  #from: Spot | null = null;
  readonly #close = new Set<House['id']>();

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
    for (const mark of town.landmarks) {
      const place = lotAt(town, mark);
      const [solid, lit, glows] = [new Pieces(true), new Pieces(true), [] as Glow[]];
      landmark(solid, lit, glows, mark);
      const stood = this.#stand(place, solid.geometry(), lit.geometry(), glows, material());
      stood.group.applyMatrix4(townFrame(place));
    }
    const [solid, lit] = [new Pieces(), new Pieces()];
    const wires = new THREE.LineSegments(alongTheRoad(town, solid, lit, townFrame), WIRE);
    this.group.add(new THREE.Mesh(solid.geometry(), material()));
    this.group.add(new THREE.Mesh(lit.geometry(), SHINE), wires);
    this.#trees = plant(town);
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
    this.group.matrix.copy(townFrame(placeOf(this.#data, id))).invert();
    this.group.matrixWorldNeedsUpdate = true;
  }

  /** Whether a yard's being drawn close up, so the house that stands for it from further off isn't wanted. */
  closeUp(id: House['id'], on: boolean): void {
    if (on === this.#close.has(id)) return;
    if (on) this.#close.add(id);
    else this.#close.delete(id);
    this.#sort();
  }

  #sort(): void {
    const { seenM } = this.#data.town;
    const from = this.#from;
    if (!from) return;
    for (const s of this.#all) {
      const on = !(s.id && this.#close.has(s.id)) && Math.hypot(s.x - from.x, s.z - from.z) < seenM;
      s.group.visible = on;
      if (s.flags) s.flags.mesh.visible = on;
    }
  }

  /**
   * About as many of the nearest trees as may be drawn. They're counted into rings instead of sorted, since
   * there are thousands, and from the car this comes round a few times a second.
   */
  #nearest(at: Spot): Pine[] {
    const most = this.#tier.farPines;
    const rings = new Uint16Array(RINGS);
    const ring = (t: Pine): number => Math.floor(Math.hypot(t.x - at.x, t.z - at.z) / RING_M);
    for (const t of this.#trees) {
      const r = ring(t);
      if (r < RINGS) (rings[r] as number)++;
    }
    let far = 0;
    for (let n = rings[0] as number; far < RINGS - 1; n += rings[far] as number) {
      if (n + (rings[far + 1] as number) > most) break;
      far++;
    }
    return this.#trees.filter((t) => ring(t) <= far).slice(0, most);
  }

  /** Picks what's near enough to be seen from a spot in the town. */
  seenFrom(at: Spot): void {
    if (this.#from && Math.hypot(at.x - this.#from.x, at.z - this.#from.z) < STEP_M) return;
    this.#from = { x: at.x, z: at.z };
    this.#sort();
    const near = this.#nearest(at);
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

const WIRE = new THREE.LineBasicMaterial({ color: 0x33383f, transparent: true, opacity: 0.8 });

/** One pine a metre tall, for all of them. */
function farPine(): THREE.BufferGeometry {
  const p = new Pieces();
  pine(p, 1, 'far', 5, 6);
  return p.geometry();
}
