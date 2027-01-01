import * as THREE from 'three';
import { type Place, turned } from '../core/town';
import type { Look } from '../data';
import { Taker } from '../quality/taker';
import { surroundings } from './car/paint';
import { dressSky, makeSky, type Sky } from './sky';

type Faces = Place['faces'];
type Use = (picture: THREE.Texture) => void;

interface Picture {
  /** Which way the street it's of runs, or null for nothing but the sky. */
  faces: Faces | null;
  /** The light it's to be in, and the one it was last taken in. */
  wanted: Look;
  got: Look | null;
  target: THREE.WebGLCubeRenderTarget | null;
  /** Everything that reflects it. */
  by: Map<object, Use>;
}

/**
 * Takes the pictures that shiny things reflect. Each is dear, so there's one for every way a street can run and no more,
 * and when the light changes they're taken again a little every frame. Till one's done, the last one does.
 */
export class Mirror {
  readonly taker: Taker;
  readonly #open = new THREE.Scene();
  readonly #street: THREE.Scene;
  readonly #skies: readonly [Sky, Sky];
  readonly #all = new Map<string, Picture>();
  #taking: { of: Picture; look: Look; target: THREE.WebGLCubeRenderTarget } | null = null;

  constructor(renderer: THREE.WebGLRenderer, noise: THREE.Texture) {
    this.taker = new Taker(renderer);
    this.#skies = [makeSky(noise), makeSky(noise)];
    this.#open.add(this.#skies[0]);
    this.#street = surroundings(this.#skies[1]);
  }

  /** Nothing but the sky, for what they hold up close. `who` has it from now on, and hears each time there's a new one. */
  sky(who: object, look: Look, use: Use): void {
    this.#reflect(who, 'sky', null, look, use);
  }

  /** The sky, and the houses and trees along a street that runs this way, for a car. The sun's where it is over the town. */
  street(who: object, faces: Faces, look: Look, use: Use): void {
    this.#reflect(who, `${String(faces.x)} ${String(faces.z)}`, faces, look, use);
  }

  /** It reflects nothing any more. */
  drop(who: object): void {
    for (const { by } of this.#all.values()) by.delete(who);
  }

  /** Gets on with whatever's to be taken, for a frame with this many shares of room in it. */
  work(shares = 1): void {
    if (this.taker.busy) this.taker.work(shares);
    else if (!this.#taking) this.#next();
    if (!this.taker.busy) this.#done();
  }

  /** Has everything just as it should be at once, for a still. */
  finish(): void {
    do {
      this.taker.finish();
      this.#done();
    } while (this.#next());
  }

  #reflect(who: object, key: string, faces: Faces | null, look: Look, use: Use): void {
    let p = this.#all.get(key);
    if (!p)
      this.#all.set(key, (p = { faces, wanted: look, got: null, target: null, by: new Map() }));
    p.wanted = look;
    p.by.set(who, use);
    // One of a street that runs another way is nearly as good, till its own turn comes.
    const other = faces && [...this.#all.values()].find((o) => o.faces && o.target);
    const has = p.target ?? other?.target;
    if (has) {
      use(has.texture);
      return;
    }
    this.taker.finish();
    this.#done();
    this.#begin(p);
    this.taker.finish();
    this.#done();
  }

  #next(): boolean {
    for (const p of this.#all.values())
      if (p.by.size && p.got !== p.wanted) {
        this.#begin(p);
        return true;
      }
    return false;
  }

  #begin(of: Picture): void {
    const { faces, wanted: look } = of;
    const [open, street] = this.#skies;
    const sun = faces && turned({ x: 0, z: 0, faces }, look.sun);
    dressSky(faces ? street : open, sun ? { ...look, sun: { ...look.sun, ...sun } } : look);
    const target = this.taker.begin((own) =>
      faces ? own.fromScene(this.#street, 0.004, 0.1, 500) : own.fromScene(this.#open, 0, 0.1, 500),
    );
    this.#taking = { of, look, target };
  }

  #done(): void {
    if (!this.#taking) return;
    const { of, look, target } = this.#taking;
    this.#taking = null;
    const was = of.target;
    Object.assign(of, { target, got: look });
    for (const p of this.#all.values())
      if (p === of || (of.faces && p.faces && !p.target))
        for (const use of p.by.values()) use(target.texture);
    was?.dispose();
  }
}
