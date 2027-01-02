import * as THREE from 'three';
import { WIDE_M } from '../core/snowField';
import { NOWHERE, placeOf, toTown } from '../core/town';
import { HEAP, pileReach, TownSnow, type Unplowed } from '../core/townSnow';
import type { GameData, House, Look } from '../data';
import { type Hole, RoadView } from './roadView';
import { asLane, dressSnow, snowMaterial, snowUniforms, type Uniforms } from './snowMesh';

/** The ground is drawn a square of the town at a time (m), so what's behind them costs nothing. */
const SQUARE_M = 80;
/** How far apart its corners are where there's nothing but lawn, and along the side of a road (m). */
const LAWN_M = 8;
const ALONG_M = 1.6;
/** It lies this much lower than the snow in a yard, and runs this far in under the edge of it (m). */
const UNDER_M = 0.03;
const LAP_M = 0.15;
/** This close in front of a blade, only the pile on it is drawn (m). */
const BY_BLADE_M = 0.45;

/** Some of the ground's pieces, all in one of the squares a blade's snow is kept in. */
interface Cut {
  index: THREE.BufferAttribute;
  from: number;
  was: Uint16Array | Uint32Array;
}

interface Rect {
  x0: number;
  x1: number;
  z0: number;
  z1: number;
}

/**
 * The snow all over town that nobody can dig: streets, the banks along them, sidewalks and lawns, out to
 * the haze. There's a hole in it for each yard with snow of its own, and a patch over the hole until then.
 */
export class GroundView {
  readonly group = new THREE.Group();
  readonly #uniforms: Uniforms;
  /** Where each square is, and all there is of it. */
  readonly #squares: { x: number; z: number; group: THREE.Group }[] = [];
  readonly #patches = new Map<string, THREE.Object3D[]>();
  /** How deep the snow was when it was built (m). */
  readonly #builtM: number;
  /** What a blade has been through, in place of the ground there. Null unless the roads are snowed in. */
  readonly roads: RoadView | null = null;
  /** The pieces that make way for it, by which square they're in, and which have. */
  readonly #cuts = new Map<number, Cut[]>();
  readonly #gone: Cut[] = [];
  readonly #keyAt: ((x: number, z: number) => number) | null = null;
  readonly #lying = new THREE.Group();

  /** Where roads are `unplowed`, last night's snow is still on them, and it takes `clods` for the banks. */
  constructor(
    data: GameData,
    noise: THREE.Texture,
    unplowed: Unplowed = false,
    clods: THREE.Data3DTexture | null = null,
    shade = false,
  ) {
    const snowedIn = unplowed === true;
    const lies = new TownSnow(data, unplowed);
    this.group.add(this.#lying);
    const { town, street, snow } = data;
    this.#builtM = snow.depthM;
    const legs = lies.swept.map((l) => new THREE.Vector4(l.x, l.z, l.w / 2, l.d / 2));
    const roads = lies.lanes.map(asLane);
    this.#uniforms = {
      ...snowUniforms(data, noise),
      uPathAt: { value: legs },
      // Under fresh snow, there's no telling what's road.
      uLanes: { value: snowedIn ? roads.map(() => new THREE.Vector4(1e4, 0, 0, 0)) : roads },
      uSnowedIn: { value: snowedIn ? 1 : 0 },
      // Nobody's driveway, and nobody's car.
      uDriveAt: { value: new THREE.Vector4(1e4, 0, 0, 0) },
      uCarAt: { value: new THREE.Vector4(1e4, 0, 0, 0) },
    };
    const corn = town.farms?.fields.filter((f) => f.grows === 'corn') ?? [];
    Object.assign(this.#uniforms, {
      uCorn: { value: corn.map((f) => new THREE.Vector4(f.x, f.z, f.w / 2, f.d / 2)) },
      uCornRowM: { value: town.farms?.corn.rowM ?? 1 },
    });
    const made = (hilly: boolean, rows = 0): THREE.Material =>
      snowMaterial(
        this.#uniforms,
        false,
        legs.length,
        roads.length,
        false,
        0,
        0,
        lies.tarred,
        hilly,
        false,
        rows,
      );
    const [plain, hilly] = [made(false), made(true)];
    const rows = corn.length ? made(false, corn.length) : plain;
    const yards: Hole[] = town.homes.map(({ house }) => ({ house, ...yardIn(data, house) }));
    const holes = [...yards, ...yards.flatMap((h) => yards.flatMap((o) => upTo(data, h, o)))];
    const { roads: kept } = lies;
    if (kept) {
      this.#keyAt = (x, z) => kept.keyOf(Math.floor(x / kept.sizeM), Math.floor(z / kept.sizeM));
      const all = [...roads, ...lies.buried.map(asLane)];
      const own = {
        ...this.#uniforms,
        uLanes: { value: all },
        uSnowedIn: { value: snowedIn ? 1 : roads.length + 1 },
        uClods: { value: clods },
      };
      const { blade } = data.plow;
      const at = new THREE.Vector4(1e4, 0, 0, 1);
      const by = { uBlade: { value: at }, uBladeTo: { value: [blade.w / 2, BY_BLADE_M] } };
      const made = (what: 'road' | 'pile'): THREE.Material =>
        snowMaterial(
          { ...own, ...by },
          false,
          legs.length,
          all.length,
          false,
          0,
          0,
          lies.tarred,
          false,
          what,
        );
      this.roads = new RoadView(
        made('road'),
        made('pile'),
        at,
        holes,
        (key) => {
          this.#makeWay(key);
        },
        shade,
      );
      this.group.add(this.roads.group);
    }
    const profile = [0, street.shoulderM];
    for (const n of [-0.45, 0, 0.45, 1, 1.6]) profile.push(street.bank.offM + n);

    const { walk, seenM } = town;
    const from = (v: number): number => Math.floor((v - seenM) / SQUARE_M);
    const to = (v: number): number => Math.ceil((v + seenM) / SQUARE_M);
    for (let a = from(walk.minX); a < to(walk.maxX); a++)
      for (let b = from(walk.minZ); b < to(walk.maxZ); b++) {
        const at = { x0: a * SQUARE_M, x1: (a + 1) * SQUARE_M };
        const square = { ...at, z0: b * SQUARE_M, z1: (b + 1) * SQUARE_M };
        const inIt = holes.filter((h) => meet(h, square));
        /** Lines across the square where something rises or falls, on x or on z. */
        const lines = (alongX: boolean): number[] => {
          const [lo, hi] = alongX ? [square.z0, square.z1] : [square.x0, square.x1];
          const [near, far] = alongX ? [square.x0, square.x1] : [square.z0, square.z1];
          const out: number[] = [];
          let busy = false;
          for (const l of lies.lanes) {
            const reach = l.halfM + street.bank.offM + 1.6;
            if (l.alongX === alongX) {
              if (l.from - reach > far || l.to + reach < near) continue;
              for (const o of profile) out.push(l.at - l.halfM - o, l.at + l.halfM + o);
              for (const r of l.round)
                if (r.from < far && r.to > near)
                  for (const o of profile) out.push(l.at + r.side * (l.halfM - r.roundM + o));
            } else if (l.at + reach > near && l.at - reach < far)
              // It runs the other way, so its bank wants a corner every so often.
              busy ||= l.from - reach < hi && l.to + reach > lo;
          }
          for (const w of lies.swept) {
            if (w.w > w.d !== alongX && Math.max(w.w, w.d) >= 12) continue;
            const [mid, half] = alongX ? [w.z, w.d / 2] : [w.x, w.w / 2];
            const [on, long] = alongX ? [w.x, w.w / 2] : [w.z, w.d / 2];
            if (on + long < near || on - long > far) continue;
            for (const o of [-half - 0.2, -half, half, half + 0.2]) out.push(mid + o);
          }
          // What came off a pad, heaped along its edges.
          for (const p of town.pads) {
            if (!p.heapM || !meet(square, spread(p, 3))) continue;
            const [mid, half] = alongX ? [p.z, p.d / 2] : [p.x, p.w / 2];
            for (const n of [-1, -0.4, 0, 0.5, 1.2]) {
              const o = half + HEAP.offM + n * HEAP.wideM;
              out.push(mid - o, mid + o);
            }
            for (let o = -half; o < half; o += ALONG_M) out.push(mid + o);
          }
          // The piles that shut a road off are too steep for big squares.
          for (const p of town.closed) {
            if (!meet(square, spread(p, 5))) continue;
            const [mid, half] = alongX ? [p.z, pileReach(p).z + 0.4] : [p.x, pileReach(p).x + 0.4];
            for (let o = -half; o <= half; o += 0.7) out.push(mid + o);
          }
          const edges = inIt.flatMap((h) => (alongX ? [h.z0, h.z1] : [h.x0, h.x1]));
          const every = busy ? ALONG_M : LAWN_M;
          for (let v = lo; v < hi; v += every) out.push(v);
          // A blade's snow takes over a whole square at a time, so none of these runs over the edge of one.
          if (kept) for (let v = lo; v < hi; v += kept.sizeM) edges.push(v);
          return between(lo, hi, out, edges);
        };
        const level = corn.some((f) => meet(square, spread(f, 0))) ? rows : plain;
        const mat = town.hills.some((h) => meet(square, spread(h, 0))) ? hilly : level;
        this.#square(lines(false), lines(true), inIt, lies, snow, mat);
      }
  }

  #square(
    xs: number[],
    zs: number[],
    holes: (Rect & { house: House['id'] })[],
    lies: TownSnow,
    snow: GameData['snow'],
    mat: THREE.Material,
  ): void {
    const pos: number[] = [];
    const dug: number[] = [];
    for (const z of zs)
      for (const x of xs) {
        const { deep, road, swept } = lies.at(snow, x, z);
        pos.push(x, swept ? deep : deep - UNDER_M, z);
        dug.push(swept ? 1 : road);
      }
    const w = xs.length;
    const open: number[] = [];
    const over = new Map<string, number[]>();
    /** The pieces a yard's snow takes the place of are kept apart, and so is whatever hangs down from them. */
    const at = (x: number, z: number): number[] => {
      const hole = holes.find((h) => x > h.x0 && x < h.x1 && z > h.z0 && z < h.z1);
      if (!hole) return open;
      const index = over.get(hole.house) ?? [];
      over.set(hole.house, index);
      return index;
    };
    for (let j = 0; j < zs.length - 1; j++)
      for (let i = 0; i < w - 1; i++) {
        const x = ((xs[i] as number) + (xs[i + 1] as number)) / 2;
        const z = ((zs[j] as number) + (zs[j + 1] as number)) / 2;
        const k = j * w + i;
        at(x, z).push(k, k + w, k + 1, k + 1, k + w, k + w + 1);
      }
    const lying = new THREE.BufferGeometry();
    lying.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    lying.setIndex([...open, ...[...over.values()].flat()]);
    lying.computeVertexNormals();
    const ups = [...(lying.getAttribute('normal').array as Float32Array)];
    // The edges hang down a little, so there's no crack where the next square's corners are elsewhere.
    const skirt = (row: number[], inX: number, inZ: number): void => {
      const base = pos.length / 3;
      row.forEach((k, i) => {
        pos.push(pos[k * 3] as number, (pos[k * 3 + 1] as number) - 0.4, pos[k * 3 + 2] as number);
        dug.push(dug[k] as number);
        ups.push(ups[k * 3] as number, ups[k * 3 + 1] as number, ups[k * 3 + 2] as number);
        const next = row[i + 1];
        if (next === undefined) return;
        const n = base + i;
        const half = (axis: number): number =>
          ((pos[k * 3 + axis] as number) + (pos[next * 3 + axis] as number)) / 2;
        at(half(0) + inX, half(2) + inZ).push(
          k,
          n,
          next,
          next,
          n,
          n + 1,
          k,
          next,
          n,
          next,
          n + 1,
          n,
        );
      });
    };
    const last = zs.length - 1;
    const just = 0.01;
    skirt(
      xs.map((_, i) => i),
      0,
      just,
    );
    skirt(
      xs.map((_, i) => last * w + i),
      0,
      -just,
    );
    skirt(
      zs.map((_, j) => j * w),
      just,
      0,
    );
    skirt(
      zs.map((_, j) => j * w + w - 1),
      -just,
      0,
    );

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geo.setAttribute('aDug', new THREE.Float32BufferAttribute(dug, 1));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(ups, 3));
    const group = new THREE.Group();
    this.#lying.add(group);
    const mid = (all: number[]): number => ((all[0] as number) + (all.at(-1) as number)) / 2;
    this.#squares.push({ x: mid(xs), z: mid(zs), group });
    const mesh = (all: number[]): THREE.Mesh => {
      const own = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(geo.attributes)) own.setAttribute(name, a);
      const { index, parts } = this.#sorted(all, pos);
      own.setIndex(index);
      const made = own.getIndex() as THREE.BufferAttribute;
      for (const { key, from, n } of parts) {
        const was = (made.array as Uint16Array | Uint32Array).slice(from, from + n);
        this.#cuts.set(key, [...(this.#cuts.get(key) ?? []), { index: made, from, was }]);
      }
      own.computeBoundingSphere();
      const m = new THREE.Mesh(own, mat);
      m.receiveShadow = true;
      group.add(m);
      return m;
    };
    mesh(open);
    for (const [house, index] of over)
      this.#patches.set(house, [...(this.#patches.get(house) ?? []), mesh(index)]);
  }

  /** Puts pieces in the same square of a blade's snow next to each other, if there's going to be any. */
  #sorted(
    index: number[],
    pos: readonly number[],
  ): { index: number[]; parts: { key: number; from: number; n: number }[] } {
    const keyAt = this.#keyAt;
    if (!keyAt) return { index, parts: [] };
    const by = new Map<number, number[]>();
    for (let t = 0; t < index.length; t += 3) {
      const three = [index[t], index[t + 1], index[t + 2]] as [number, number, number];
      const mid = (axis: number): number =>
        three.reduce((sum, k) => sum + (pos[k * 3 + axis] as number), 0) / 3;
      const key = keyAt(mid(0), mid(2));
      const list = by.get(key) ?? [];
      by.set(key, list);
      list.push(...three);
    }
    const parts: { key: number; from: number; n: number }[] = [];
    const out: number[] = [];
    for (const [key, list] of by) {
      parts.push({ key, from: out.length, n: list.length });
      for (const k of list) out.push(k);
    }
    return { index: out, parts };
  }

  /** Takes the ground away from a square that's drawn from a blade's snow instead. */
  #makeWay(key: number): void {
    for (const cut of this.#cuts.get(key) ?? []) {
      cut.index.array.fill(0, cut.from, cut.from + cut.was.length);
      cut.index.addUpdateRange(cut.from, cut.was.length);
      cut.index.needsUpdate = true;
      this.#gone.push(cut);
    }
  }

  /** A new morning, with nothing plowed. */
  dawn(): void {
    this.roads?.clear();
    for (const { index, from, was } of this.#gone) {
      index.array.set(was, from);
      index.addUpdateRange(from, was.length);
      index.needsUpdate = true;
    }
    this.#gone.length = 0;
  }

  /** Whether a yard has snow of its own to show, or wants the patch over it. */
  uncover(house: House['id'], on: boolean): void {
    for (const p of this.#patches.get(house) ?? []) p.visible = !on;
    this.roads?.uncover(house, on);
  }

  /** Takes on the colours of a new storm, and comes up or down to its depth. */
  setLook(look: Look, { depthM, packSquash }: GameData['snow']): void {
    dressSnow(this.#uniforms, look, packSquash);
    const lift = depthM - this.#builtM;
    this.#lying.position.y = lift;
    (this.#uniforms['uLift'] as THREE.IUniform<number>).value = lift;
  }

  /** Where the eyes are, in the town's own metres. What's lost in the haze from there isn't drawn. */
  setEye(eye: THREE.Vector3, seenM: number): void {
    const far = seenM + SQUARE_M * 0.72;
    for (const { x, z, group } of this.#squares)
      group.visible = Math.hypot(x - eye.x, z - eye.z) < far;
    (this.#uniforms['uEye'] as THREE.IUniform<THREE.Vector3>).value.copy(eye);
  }
}

/** The ground a yard's own snow covers, in the town, less a little all round for the two to overlap. */
function yardIn(data: GameData, house: House['id']): Rect {
  const { cols, rows, cellM, midZM } = data.snow;
  const home = data.town.homes.find((h) => h.house === house);
  const { halfM = 0 } = data.town.streets.find((s) => s.id === home?.street) ?? {};
  const hx = ((cols - 1) * cellM) / 2;
  const hz = ((rows - 1) * cellM) / 2;
  const wide = halfM > WIDE_M && home;
  const z1 = wide ? Math.min(midZM + hz, home.frontM) : midZM + hz;
  const place = home ? placeOf(data, house) : NOWHERE;
  const [a, b] = [
    toTown(place, { x: LAP_M - hx, z: midZM - hz + LAP_M }),
    toTown(place, { x: hx - LAP_M, z: z1 - LAP_M }),
  ];
  return {
    x0: Math.min(a.x, b.x),
    x1: Math.max(a.x, b.x),
    z0: Math.min(a.z, b.z),
    z1: Math.max(a.z, b.z),
  };
}

/**
 * Two yards across a wide road from each other meet in the middle of it. There's no more to overlap with there, so
 * this one's hole goes on right up to the line, as far along as they both do.
 */
function upTo(data: GameData, yard: Hole, other: Hole): Hole[] {
  const [one, two] = [placeOf(data, yard.house).faces, placeOf(data, other.house).faces];
  if (one.x + two.x || one.z + two.z) return [];
  const meets: Hole = { ...yard };
  const near = (from: number, to: number): boolean => Math.abs(to - from - 2 * LAP_M) < 0.01;
  if (one.x) {
    if (one.x > 0 ? !near(yard.x1, other.x0) : !near(other.x1, yard.x0)) return [];
    const line = one.x > 0 ? yard.x1 : yard.x0 - LAP_M;
    Object.assign(meets, { x0: line, x1: line + LAP_M });
    Object.assign(meets, { z0: Math.max(yard.z0, other.z0), z1: Math.min(yard.z1, other.z1) });
  } else {
    if (one.z > 0 ? !near(yard.z1, other.z0) : !near(other.z1, yard.z0)) return [];
    const line = one.z > 0 ? yard.z1 : yard.z0 - LAP_M;
    Object.assign(meets, { z0: line, z1: line + LAP_M });
    Object.assign(meets, { x0: Math.max(yard.x0, other.x0), x1: Math.min(yard.x1, other.x1) });
  }
  return meets.x1 > meets.x0 && meets.z1 > meets.z0 ? [meets] : [];
}

/** All the ground a pile stands on, and this much more round it (m). */
const spread = (p: { x: number; z: number; w: number; d: number }, by: number): Rect => ({
  x0: p.x - p.w / 2 - by,
  x1: p.x + p.w / 2 + by,
  z0: p.z - p.d / 2 - by,
  z1: p.z + p.d / 2 + by,
});

const meet = (a: Rect, b: Rect): boolean =>
  a.x0 < b.x1 && a.x1 > b.x0 && a.z0 < b.z1 && a.z1 > b.z0;

/** Those lines in order, from one end to the other, with none so close together that it's wasted. `must` are always there. */
function between(lo: number, hi: number, lines: number[], must: number[]): number[] {
  const kept = [lo, hi, ...must.filter((v) => v > lo && v < hi)];
  for (const v of lines.filter((l) => l > lo && l < hi).sort((a, b) => a - b))
    if (kept.every((k) => Math.abs(k - v) > 0.04)) kept.push(v);
  return kept.sort((a, b) => a - b);
}
