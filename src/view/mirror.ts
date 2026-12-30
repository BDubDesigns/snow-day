import * as THREE from 'three';
import type { Look } from '../data';
import { surroundings } from './car/paint';
import { dressSky, makeSky, type Sky } from './sky';

/** Takes the pictures that shiny things reflect. What's in them is made once and used every time the light changes. */
export class Mirror {
  readonly taker: THREE.PMREMGenerator;
  readonly #open = new THREE.Scene();
  readonly #street: THREE.Scene;
  readonly #skies: readonly [Sky, Sky];

  constructor(renderer: THREE.WebGLRenderer, noise: THREE.Texture) {
    this.taker = new THREE.PMREMGenerator(renderer);
    this.#skies = [makeSky(noise), makeSky(noise)];
    this.#open.add(this.#skies[0]);
    this.#street = surroundings(this.#skies[1]);
  }

  /** Nothing but the sky, for what they hold up close. */
  sky(look: Look): THREE.WebGLRenderTarget {
    dressSky(this.#skies[0], look);
    return this.taker.fromScene(this.#open, 0, 0.1, 500);
  }

  /** The sky, and the houses and trees along a street, for a car. */
  street(look: Look): THREE.WebGLRenderTarget {
    dressSky(this.#skies[1], look);
    return this.taker.fromScene(this.#street, 0.004, 0.1, 500);
  }
}
