import * as THREE from 'three';
import type { GameData, Town } from '../data';
import { Beacon } from './beacon';
import { glowPoints } from './particles';
import { type Glow, Pieces } from './propKit';
import { slidingDoor, storeShell, TRACK_M, windows } from './storeFront';

/**
 * The store's walls and windows, and the two glass doors that slide apart by themselves: all of it that the
 * room takes the place of while they're inside.
 */
export class StoreShell {
  readonly group = new THREE.Group();
  readonly glows: THREE.Points;
  readonly #frames: THREE.InstancedMesh;
  readonly #panes: THREE.InstancedMesh;
  readonly #way: GameData['store']['way'];
  readonly #z: number;
  readonly #beacon: Beacon;
  #open = -1;

  constructor(
    mark: Town['landmarks'][number],
    store: GameData['store'],
    solid: THREE.Material,
    shine: THREE.Material,
  ) {
    this.#way = store.way;
    this.#z = mark.d / 2 - TRACK_M;
    // Mostly see-through, with a little of the sky in it.
    const glass = new THREE.MeshBasicMaterial({
      color: 0xc3d6e6,
      transparent: true,
      opacity: 0.17,
      depthWrite: false,
    });
    const [walls, lit, glows] = [new Pieces(true), new Pieces(true), [] as Glow[]];
    storeShell(walls, lit, glows, mark, store);
    this.glows = glowPoints(glows);
    this.group.add(
      new THREE.Mesh(walls.geometry(), solid),
      new THREE.Mesh(lit.geometry(), shine),
      this.glows,
    );
    const door = slidingDoor(store);
    this.#frames = new THREE.InstancedMesh(door.frame, solid, 2);
    this.#panes = new THREE.InstancedMesh(door.glass, glass, 2);
    const still = new THREE.Mesh(windows(mark, store), glass);
    this.#panes.renderOrder = still.renderOrder = 2;
    this.group.add(this.#frames, this.#panes, still);
    const { x, w, h } = store.way;
    this.#beacon = new Beacon(w + 0.16, h);
    this.#beacon.mesh.position.set(x, h / 2 + 0.02, mark.d / 2 + 0.09);
    this.group.add(this.#beacon.mesh);
    this.slide(0);
    // They never go further than they do when open.
    for (const m of [this.#frames, this.#panes]) {
      m.computeBoundingSphere();
      (m.boundingSphere as THREE.Sphere).radius += this.#way.w / 2;
    }
  }

  /** A light round the doors, for somebody who's looking for the way in. */
  glow(on: boolean, dt: number): void {
    this.#beacon.light(on, dt);
  }

  /** 0 is shut, and 1 is all the way open. */
  slide(open: number): void {
    if (open === this.#open) return;
    this.#open = open;
    // They start and stop softly.
    const by = open * open * (3 - 2 * open);
    const m = new THREE.Matrix4();
    [-1, 1].forEach((s, i) => {
      m.makeTranslation(this.#way.x + s * (0.25 + 0.47 * by) * this.#way.w, 0, this.#z + s * 0.004);
      this.#frames.setMatrixAt(i, m);
      this.#panes.setMatrixAt(i, m);
    });
    this.#frames.instanceMatrix.needsUpdate = this.#panes.instanceMatrix.needsUpdate = true;
  }
}
