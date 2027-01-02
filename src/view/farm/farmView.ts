import * as THREE from 'three';
import { BOARDS, farmland, type Fences, POST } from '../../core/farms';
import { Rng } from '../../core/rng';
import type { Spot } from '../../core/town';
import type { Farms, Tier, Town } from '../../data';
import { bale, boards, post } from './shapes';
import { Bits } from './bits';
import { Strewn, rising } from './strewn';
import { Stubble } from './stubble';

/**
 * The fields out between the roads: the board fences round them, the bales lying in them, and the stalks the corn left. The barns
 * are with the rest of the buildings (townView.ts). It's all in the town's own metres.
 */
export class FarmView {
  readonly group = new THREE.Group();
  readonly #boards: Strewn;
  readonly #posts: Strewn;
  readonly #bales: Strewn;
  readonly #stubble: Stubble;
  readonly #bits: Bits;
  readonly #seen = { value: new THREE.Vector3(0, 0, 1e4) };
  /** The fences as they were last drawn, and how much of what's been broken is. */
  #fences: Fences | null = null;
  #drawn = 0;

  /** `ever` has the most of anything there could be asked for. */
  constructor(town: Town, farms: Farms, material: THREE.MeshLambertMaterial, ever: Tier['farm']) {
    const { panels, bales } = farmland(town);
    const rng = new Rng(`${farms.seed}-boards`);
    const mat = rising(material, this.#seen);
    const at = panels.map(({ x, z, alongX, long }) => {
      // Nobody's had a level on any of it for years.
      const turn = new THREE.Euler(rng.range(-0.02, 0.02), alongX ? 0 : -Math.PI / 2, 0, 'YXZ');
      const stands = new THREE.Quaternion().setFromEuler(turn);
      const y = rng.range(-0.035, 0.025);
      const spot = new THREE.Vector3(x, y, z);
      const tilt = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0, 0, rng.range(-0.011, 0.011)),
      );
      return {
        post: new THREE.Matrix4().compose(spot, stands, new THREE.Vector3(1, 1, 1)),
        boards: new THREE.Matrix4().compose(
          ...([spot, stands.clone().multiply(tilt)] as const),
          new THREE.Vector3(long, long ? 1 : 0, long ? 1 : 0),
        ),
      };
    });
    this.#boards = new Strewn(
      at.map((a) => a.boards),
      boards(farms.fence, true),
      boards(farms.fence, false),
      mat,
    );
    this.#posts = new Strewn(
      at.map((a) => a.post),
      post(farms.fence, true),
      post(farms.fence, false),
      mat,
    );
    this.#bales = new Strewn(
      bales.map(({ x, y, z, turn }) =>
        new THREE.Matrix4().makeRotationY(turn).setPosition(x, y, z),
      ),
      bale(farms.bale, true),
      bale(farms.bale, false),
      mat,
    );
    this.#stubble = new Stubble(farms, material, this.#seen, ever.stubbleM);
    this.#bits = new Bits(farms.fence, material, ever.bits);
    this.group.add(
      ...[this.#boards, this.#posts, this.#bales, this.#bits].map((s) => s.group),
      this.#stubble.mesh,
    );
  }

  set tier({ farm, farShade }: Tier) {
    this.#stubble.reachM = farm.stubbleM;
    this.#bits.most = farm.bits;
    for (const s of [this.#boards, this.#posts, this.#bales]) s.shade = farShade !== null;
  }

  /** From a spot in the town, with the haze this thick (m). */
  seenFrom(at: Spot, seenM: number): void {
    this.#seen.value.set(at.x, at.z, seenM);
    for (const s of [this.#boards, this.#posts, this.#bales]) s.seenFrom(at, seenM);
    this.#stubble.seenFrom(at);
  }

  /**
   * Knocks down whatever's been broken since the last time, or puts it all up again if it's another day. `lies` is how high the snow
   * is. Returns whether anything's moved.
   */
  update(fences: Fences | null, lies: (x: number, z: number) => number, dt: number): boolean {
    if (fences !== this.#fences) {
      for (const { panel, what } of this.#fences?.broke.slice(0, this.#drawn) ?? [])
        (what === POST ? this.#posts : this.#boards).show(panel, true);
      this.#bits.clear();
      this.#fences = fences;
      this.#drawn = 0;
    }
    for (; fences && this.#drawn < fences.broke.length; this.#drawn++) {
      const broke = fences.broke[this.#drawn] as Fences['broke'][number];
      (broke.what === BOARDS ? this.#boards : this.#posts).show(broke.panel, false);
      this.#bits.add(fences.panels[broke.panel] as Fences['panels'][number], broke, lies);
    }
    return this.#bits.update(dt);
  }
}
