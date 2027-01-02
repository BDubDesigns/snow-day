import * as THREE from 'three';
import { atOnce } from '../core/atOnce';
import { atHouse } from '../core/house';
import { buildingsOf, type Fences } from '../core/farms';
import { lotAt, type Place, placeOf, type Spot } from '../core/town';
import { plant } from '../core/woods';
import type { GameData, House, Tier } from '../data';
import { building, farmhouse } from './farm/buildings';
import { FarmView } from './farm/farmView';
import { Flags } from './flag';
import { risen } from './haze';
import { HomeShell } from './homeFront';
import type { Motor } from '../core/drive';
import type { Inside } from '../core/storeDoor';
import { ClosedBoard, type Lies } from './closedBoard';
import { alongTheRoad, boardAt, landmark } from './mainStreet';
import { glowPoints } from './particles';
import { grandHouse } from './grandHouse';
import { groundsRound } from './groundsView';
import { type Glow, Pieces, type Walls } from './propKit';
import { StoreShell } from './storeShell';
import { TreesView } from './treesView';
import { buildYard, house } from './yardProps';
import { wireMaterial } from './wireFence';

/** Plain houses this close together (m) are one mesh. */
const BLOCK_M = 70;

/** They have to go this far (m) before the nearest trees are picked again. */
const STEP_M = 8;

/** Something standing in the town. */
interface Standing {
  /** The house it is, if it's one of the ones with a yard. */
  id?: House['id'];
  x: number;
  z: number;
  /** How far round its middle it goes (m), if it's more than one house. */
  r: number;
  group: THREE.Group;
  glows: THREE.Points;
  flags: Flags | null;
}

/** Some of the plain buildings, all in one mesh. */
interface Block {
  key: string;
  solid: Pieces;
  lit: Pieces;
  glows: Glow[];
}

const moved = ({ x, y, z }: Glow, by: THREE.Matrix4): Pick<Glow, 'x' | 'y' | 'z'> => {
  const at = new THREE.Vector3(x, y, z).applyMatrix4(by);
  return { x: at.x, y: at.y, z: at.z };
};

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
  readonly #all: Standing[] = [];
  readonly #trees: TreesView;
  readonly #farm: FarmView | null = null;
  /** Where the trees were last picked for. */
  #from: (Spot & { seenM: number }) | null = null;
  #storeShell: StoreShell | null = null;
  #homeShell: HomeShell | null = null;
  /** The whole house, which isn't there while they're looking out of its garage. */
  #house: THREE.Group | null = null;
  readonly #close = new Set<House['id']>();
  readonly #boards: ClosedBoard[];
  /** What stands about in it, and could throw a shadow. */
  readonly #solids: THREE.Mesh[] = [];

  constructor(
    data: GameData,
    tier: Tier,
    noise: THREE.Texture,
    material: (walls?: Walls) => THREE.MeshLambertMaterial,
  ) {
    this.#data = data;
    const { town } = data;
    this.group.matrixAutoUpdate = false;
    const woven = wireMaterial(noise);
    for (const home of town.homes) {
      const { solid, lit, glows, flags, walls, wire } = buildYard(atHouse(data, home.house), true);
      const place = lotAt(town, home);
      const stood = this.#stand(place, solid, lit, glows, material(walls));
      stood.id = home.house;
      if (wire) stood.group.add(new THREE.Mesh(wire, woven));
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
    const blocks = new Map<string, Block>();
    const blockAt = ({ x, z }: Spot): Block => {
      const key = `${Math.floor(x / BLOCK_M)},${Math.floor(z / BLOCK_M)}`;
      const block = blocks.get(key) ?? {
        ...{ key, glows: [] },
        ...{ solid: new Pieces(true), lit: new Pieces(true) },
      };
      blocks.set(key, block);
      return block;
    };
    for (const other of town.others) {
      const place = lotAt(town, other);
      const { key, solid, lit, glows } = blockAt(place);
      solid.frame = lit.frame = townFrame(place);
      const { w, d, h, wall, door, roof, at, grand, farm } = other;
      const look = { wall, door, roof, seed: `${key}${at}`, detail: false };
      if (grand) {
        const own: Glow[] = [];
        atOnce(grandHouse(solid, lit, { w, d, h }, look, own));
        for (const g of own) glows.push({ ...g, ...moved(g, solid.frame) });
        continue;
      }
      if (farm) farmhouse(solid, lit, { w, d, h }, look);
      else house(solid, lit, { w, d, h }, look, []);
      const v = new THREE.Vector3(0.05 * w, 1.75, d / 2 + 0.3).applyMatrix4(solid.frame);
      glows.push({ x: v.x, y: v.y, z: v.z, colour: 0xffb765, size: 2.4 });
    }
    for (const { place, is, ...size } of buildingsOf(town)) {
      const { solid, lit, glows } = blockAt(place);
      solid.frame = lit.frame = townFrame(place);
      const own: Glow[] = [];
      building(is, solid, lit, size, own);
      for (const g of own) glows.push({ ...g, ...moved(g, solid.frame) });
    }
    for (const { solid, lit, glows } of blocks.values()) {
      const all = solid.geometry();
      all.computeBoundingSphere();
      const { center, radius: r } = all.boundingSphere as THREE.Sphere;
      this.#stand({ x: center.x, z: center.z, r }, all, lit.geometry(), glows, material());
    }
    for (const grounds of town.grounds)
      for (const { solid, lit, glows } of groundsRound(town, grounds)) {
        const all = solid.geometry();
        all.computeBoundingSphere();
        const { center, radius: r } = all.boundingSphere as THREE.Sphere;
        this.#stand({ x: center.x, z: center.z, r }, all, lit.geometry(), glows, material());
      }
    for (const mark of town.landmarks) {
      const place = lotAt(town, mark);
      const [solid, lit, glows] = [new Pieces(true), new Pieces(true), [] as Glow[]];
      landmark(solid, lit, glows, mark, data);
      const stood = this.#stand(place, solid.geometry(), lit.geometry(), glows, material());
      this.#marked.set(mark.id, stood.group);
      if (mark.id === 'store') {
        this.#storeShell = new StoreShell(mark, data.store, material(), SHINE);
        stood.group.add(this.#storeShell.group);
      } else if (mark.id === 'home') {
        this.#homeShell = new HomeShell(mark, data.garage, material(), SHINE);
        // It's a group of its own, since what's in sight is worked out for the one it's in.
        this.#house = new THREE.Group();
        this.#house.add(...stood.group.children, this.#homeShell.group);
        stood.group.add(this.#house);
      }
      stood.group.applyMatrix4(townFrame(place));
    }
    const [solid, lit] = [new Pieces(), new Pieces()];
    const wires = new THREE.LineSegments(alongTheRoad(town, solid, lit, townFrame), WIRE);
    const poles = new THREE.Mesh(solid.geometry(), material());
    this.#solids.push(poles);
    this.group.add(poles);
    this.group.add(new THREE.Mesh(lit.geometry(), SHINE), wires);
    this.#boards = town.closed
      .filter((p) => p.gives)
      .map((p) => new ClosedBoard(boardAt(p), townFrame(boardAt(p)), material(), SHINE));
    for (const { group } of this.#boards) this.group.add(group);
    if (town.farms) {
      const { levels } = data.graphics;
      const ever = (of: (t: Tier['farm']) => number): number =>
        Math.max(...levels.map((l) => of(l.tier.farm)));
      const most = { stubbleM: ever((t) => t.stubbleM), bits: ever((t) => t.bits) };
      this.#farm = new FarmView(town, town.farms, material(), most);
      this.group.add(this.#farm.group);
    }
    this.#trees = new TreesView(plant(town), tier.farPines, () => material(), mostPines(data));
    this.group.add(this.#trees.group);
  }

  #stand(
    { x, z, r = 0 }: { x: number; z: number; r?: number },
    solid: THREE.BufferGeometry,
    lit: THREE.BufferGeometry,
    lights: Glow[],
    material: THREE.Material,
  ): Standing {
    const group = new THREE.Group();
    const glows = glowPoints(lights);
    const stands = new THREE.Mesh(solid, material);
    this.#solids.push(stands);
    group.add(stands, new THREE.Mesh(lit, SHINE), glows);
    this.group.add(group);
    const stood: Standing = { x, z, r, group, glows, flags: null };
    this.#all.push(stood);
    return stood;
  }

  /** What the house in a yard is made of, as it's drawn from further off, in the yard's own metres. */
  solidOf(id: House['id']): THREE.BufferGeometry | null {
    const mark = this.#data.town.homes.find((h) => h.house === id)?.before;
    const [stands] =
      (this.#marked.get(mark ?? '') ?? this.#all.find((s) => s.id === id)?.group)?.children ?? [];
    return stands instanceof THREE.Mesh ? (stands.geometry as THREE.BufferGeometry) : null;
  }
  /** Each of the landmarks, by what it's called. */
  readonly #marked = new Map<string, THREE.Group>();

  /** Another level: how many pines are cut properly, and whether everything in town throws a shadow. */
  set tier(tier: Tier) {
    const { farPines, farShade } = tier;
    if (this.#farm) this.#farm.tier = tier;
    this.#trees.most = farPines;
    this.#trees.shade = farShade !== null;
    for (const s of this.#solids) s.castShadow = farShade !== null;
    this.#from = null;
  }

  /** Every halo, which has to know the screen's size. */
  get glows(): THREE.Points[] {
    const shells = [this.#storeShell, this.#homeShell].flatMap((s) => (s ? [s.glows] : []));
    return [...this.#all.map((s) => s.glows), ...shells];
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
  }

  /** Shows what's near enough to be seen from a spot in the town, with the haze this thick (m). */
  seenFrom(at: Spot, seenM: number): void {
    for (const s of this.#all) {
      // The furthest rise up out of the haze, so nothing's suddenly there.
      const up = risen(Math.hypot(s.x - at.x, s.z - at.z) - s.r, seenM);
      const on = up > 0 && !(s.id && this.#close.has(s.id));
      s.group.visible = on;
      if (s.flags) s.flags.mesh.visible = on && up === 1;
      if (on) s.group.scale.y = up;
    }
    this.#trees.setEye(at, seenM);
    this.#farm?.seenFrom(at, seenM);
    const from = this.#from;
    if (from?.seenM === seenM && Math.hypot(at.x - from.x, at.z - from.z) < STEP_M) return;
    this.#from = { x: at.x, z: at.z, seenM };
    this.#trees.pick(at, seenM);
  }

  /** Slides the store's doors to where they are, 0 shut and 1 all the way open. */
  storeDoors(open: number): void {
    this.#storeShell?.slide(open);
  }

  /** The store's doors light up round their edge, for somebody who's looking for them. */
  storeGlow(on: boolean, dt: number): void {
    this.#storeShell?.glow(on, dt);
  }

  /** Rolls the garage door at home up to where it is, 0 shut and 1 all the way up. True if it moved. */
  garageDoor(open: number): boolean {
    return this.#homeShell?.slide(open) ?? false;
  }

  /** Takes the walls away of whichever they're inside, looking out from the real room. */
  hollow(inside: Inside | null): void {
    if (this.#storeShell) this.#storeShell.group.visible = inside !== 'store';
    if (this.#house) this.#house.visible = inside !== 'home';
  }

  /** The fences round the fields, as they stand by now. Returns whether any of it's moving. */
  farm(fences: Fences | null, lies: Lies, dt: number): boolean {
    return this.#farm?.update(fences, lies, dt) ?? false;
  }

  /** A new morning, with everything that was knocked over back up. */
  dawn(shut = true): void {
    for (const b of this.#boards) {
      b.dawn();
      b.group.visible = shut;
    }
  }

  /** Where something this wide is being driven. Returns how fast it's just run into a board, or null (m/s). */
  drivenAt(m: Motor, wideM: number, lies: Lies): number | null {
    return this.#boards
      .filter((b) => b.group.visible)
      .reduce<number | null>((hit, b) => b.drivenAt(m, wideM, lies) ?? hit, null);
  }

  update(dt: number): void {
    for (const b of this.#boards) b.update(dt);
    for (const { flags } of this.#all) if (flags?.mesh.visible) flags.update(dt);
  }
}

const mostPines = ({ graphics }: GameData): number =>
  Math.max(...graphics.levels.map((l) => l.tier.farPines));

const SHINE = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

const WIRE = new THREE.LineBasicMaterial({ color: 0x33383f, transparent: true, opacity: 0.8 });
