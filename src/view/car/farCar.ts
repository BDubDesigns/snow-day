import * as THREE from 'three';
import type { CarSnow } from '../../core/carSnow';
import { Pieces, WHITE } from '../propKit';

/** How finely it's cut: corners across it and along it. */
const ACROSS = 13;
const LONG = 27;
const GLASS = 0x2b333c;
const TYRE = 0x1d2024;
const FROST = 0xa9c2cc;
/** Snow thinner than this doesn't show from there (m). */
const THIN_M = 0.012;

/**
 * A parked car from over the road, with as much snow on it as there is on the real one: a sheet laid over
 * the same lines the paint's cut from, in white, paint and glass. It's a few hundred triangles where the car
 * itself is tens of thousands.
 */
export class FarCar {
  readonly mesh: THREE.Mesh;
  readonly #snow: CarSnow;
  readonly #paint: number;

  constructor(snow: CarSnow, paint: number, material: THREE.Material) {
    this.#snow = snow;
    // Frost and the sky in it make the paint a good deal paler than it is.
    this.#paint = new THREE.Color(paint).lerp(new THREE.Color(FROST), 0.3).getHex();
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), material);
    this.mesh.position.set(snow.shape.x, 0, snow.shape.z);
    this.update();
  }

  /** Makes it again, with the snow that's on it now. */
  update(): void {
    this.mesh.geometry.dispose();
    this.mesh.geometry = this.#snow.shape.parked(() => this.#made());
  }

  #made(): THREE.BufferGeometry {
    const { shape, amount, cols, rows, cell } = this.#snow;
    const { halfW, halfD, data } = shape;
    const pos: number[] = [];
    /** How deep the snow is at each corner, and whether it's up on the cabin's sides (m). */
    const deep: number[] = [];
    // Both ways the corners crowd toward the edges, where it bends.
    const out = (n: number, of: number): number =>
      Math.sin(((n / (of - 1)) * 2 - 1) * 1.45) / 0.9927;
    for (let j = 0; j < LONG; j++)
      for (let i = 0; i < ACROSS; i++) {
        let [x, z] = [out(i, ACROSS) * halfW, ((j / (LONG - 1)) * 2 - 1) * halfD];
        // Its corners are round.
        for (let t = 0; t < 40 && shape.outside(x, z) > -0.012; t++) {
          const way = shape.away(x, z);
          x -= way.x * 0.012;
          z -= way.z * 0.012;
        }
        const k =
          Math.min(rows - 1, Math.max(0, Math.round(z / cell) + (rows - 1) / 2)) * cols +
          Math.min(cols - 1, Math.max(0, Math.round(x / cell) + (cols - 1) / 2));
        const snow = amount[k] as number;
        pos.push(x, shape.top(x, z) + snow, z);
        deep.push(snow);
      }
    const top: Record<'snow' | 'paint' | 'glass', number[]> = { snow: [], paint: [], glass: [] };
    const y = (k: number): number => (pos[k * 3 + 1] as number) - (deep[k] as number);
    for (let j = 0; j < LONG - 1; j++)
      for (let i = 0; i < ACROSS - 1; i++) {
        const k = j * ACROSS + i;
        const all = [k, k + 1, k + ACROSS, k + ACROSS + 1];
        const snowy = all.filter((n) => (deep[n] as number) > THIN_M).length > 1;
        const highs = all.map(y);
        const [low, high] = [Math.min(...highs), Math.max(...highs)];
        const pane = high > 1.02 && high - low > 0.1;
        const index = snowy ? top.snow : pane ? top.glass : top.paint;
        index.push(k, k + ACROSS, k + 1, k + 1, k + ACROSS, k + ACROSS + 1);
      }
    // Its sides, straight down from the edge all the way round.
    const rim = [
      ...Array.from({ length: ACROSS }, (_, i) => i),
      ...Array.from({ length: LONG - 1 }, (_, j) => (j + 2) * ACROSS - 1),
      ...Array.from({ length: ACROSS - 1 }, (_, i) => LONG * ACROSS - 2 - i),
      ...Array.from({ length: LONG - 2 }, (_, j) => (LONG - 2 - j) * ACROSS),
    ];
    const foot = pos.length / 3;
    for (const k of rim) pos.push(pos[k * 3] as number, data.clearM, pos[k * 3 + 2] as number);
    rim.forEach((k, i) => {
      const to = (i + 1) % rim.length;
      const next = rim[to] as number;
      top.paint.push(k, next, foot + i, next, foot + to, foot + i);
    });

    const p = new Pieces(true);
    for (const [index, colour] of [
      [top.snow, WHITE],
      [top.paint, this.#paint],
      [top.glass, GLASS],
    ] as const) {
      if (!index.length) continue;
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setIndex(index);
      geo.computeVertexNormals();
      p.add(geo, { colour });
    }
    const { tyre, axles } = data;
    for (const s of [-1, 1])
      for (const z of axles)
        p.post(tyre.r, tyre.r, tyre.w, {
          colour: TYRE,
          at: [s * (halfW - tyre.w / 2 + 0.01), tyre.r, z],
          turn: [0, 0, Math.PI / 2],
        });
    return p.geometry();
  }
}
