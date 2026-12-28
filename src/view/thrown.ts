import * as THREE from 'three';
import type { GameEvent } from '../core/events';
import { Rng } from '../core/rng';
import type { GameState } from '../core/state';
import type { Look } from '../data';
import { Clods } from './clods';
import { PLASTIC } from './gear/material';

/** Corners to a piece of ice, and how thick it is next to how wide. */
const CORNERS = 6;
const THICK = 0.2;

/**
 * What was heavy and got thrown, lying where it came down: lumps of packed snow, and broken ice. The snow
 * rules sink the ground under them, and these are the pieces you still see in the hole. Only for show.
 */
export class Thrown {
  readonly group = new THREE.Group();
  readonly #look: Look['thrown'];
  readonly #lumps: Clods;
  readonly #ice: Clods;

  constructor(look: Look, ice: THREE.Material) {
    this.#look = look.thrown;
    const pool = (max: number): Look['clods'] => ({ ...look.clods, max });
    this.#lumps = new Clods(chunk(), pool(look.thrown.packed.max));
    this.#ice = new Clods(shard(), pool(look.thrown.ice.max), ice);
    this.group.add(this.#lumps.mesh, this.#ice.mesh);
  }

  setLook(snow: Look['snow']): void {
    this.#lumps.setLook(snow);
  }

  land(e: Extract<GameEvent, { type: 'land' }>): void {
    const { packed, ice } = this.#look;
    const some = (share: number, perM3: number): number =>
      share < 0.15 ? 0 : Math.floor(e.volume * share * perM3 + Math.random());
    this.#lumps.fall(e, { ...packed, n: some(e.packed, packed.perM3) });
    this.#ice.fall(e, { ...ice, n: some(e.broken, ice.perM3) });
  }

  /** A blade `w` wide goes through where they lie. */
  cut(e: { x: number; z: number }, w: number): void {
    this.#lumps.take(e.x, e.z, w / 2);
    this.#ice.take(e.x, e.z, w / 2);
  }

  update(state: GameState, bladeW: number, dt: number): void {
    this.#lumps.update(state, 0, bladeW, 0, dt);
    this.#ice.update(state, 0, bladeW, 0, dt);
  }
}

/** A block of packed snow broken off a pile: more square than round, with flat faces and worn corners. */
function chunk(): THREE.BufferGeometry {
  const rng = new Rng('chunk');
  const g = new THREE.IcosahedronGeometry(1, 1);
  const p = g.getAttribute('position');
  const v = new THREE.Vector3();
  const moved = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    // The same corner turns up in every face that meets there.
    const key = [v.x, v.y, v.z].map((n) => n.toFixed(3)).join();
    const by = moved.get(key) ?? rng.range(0.78, 1.08);
    moved.set(key, by);
    const square = 1 / (Math.abs(v.x) ** 5 + Math.abs(v.y) ** 5 + Math.abs(v.z) ** 5) ** 0.2;
    v.multiplyScalar(by * square * 0.86);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  // Halfway between flat faces and a round lump: broken off, then rolled about a bit.
  const n = g.getAttribute('normal');
  const flat = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    flat.fromBufferAttribute(n, i).lerp(v, 0.55).normalize();
    n.setXYZ(i, flat.x, flat.y, flat.z);
  }
  return g;
}

/** A broken plate of ice, about 1 across from its middle: milky on its faces, and blue-green in its sides. */
function shard(): THREE.BufferGeometry {
  const rng = new Rng('shard');
  const at = Array.from({ length: CORNERS }, (_, i) => {
    const a = ((i + rng.range(-0.34, 0.34)) / CORNERS) * Math.PI * 2;
    const r = rng.range(0.7, 1.15);
    return [Math.cos(a) * r, Math.sin(a) * r] as const;
  });
  const pos: number[] = [];
  const colour: number[] = [];
  const put = (i: number, y: number, pale: boolean): void => {
    const [x, z] = at[i % CORNERS] as readonly [number, number];
    pos.push(x, y, z);
    colour.push(...(pale ? [0.66, 0.79, 0.87] : [0.3, 0.52, 0.62]));
  };
  for (let i = 0; i < CORNERS; i++) {
    if (i > 0 && i < CORNERS - 1) {
      for (const k of [0, i + 1, i]) put(k, THICK, true);
      for (const k of [0, i, i + 1]) put(k, -THICK, true);
    }
    for (const [k, y] of [
      [i, 1],
      [i + 1, 1],
      [i + 1, -1],
      [i, 1],
      [i + 1, -1],
      [i, -1],
    ] as const)
      put(k, y * THICK, false);
  }
  const g = new THREE.BufferGeometry();
  const n = pos.length / 3;
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  const gear = Array.from({ length: n }, () => [PLASTIC, 0, 0]).flat();
  g.setAttribute('aGear', new THREE.Float32BufferAttribute(gear, 3));
  g.computeVertexNormals();
  return g;
}
