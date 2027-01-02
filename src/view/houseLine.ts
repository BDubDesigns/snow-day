import * as THREE from 'three';
import { atHouse } from '../core/house';
import { jobColour, type Park } from '../core/parking';
import { lotAt } from '../core/town';
import type { GameData } from '../data';
import { risen } from './haze';
import { townFrame } from './townView';

/** How far out past the walls a roof comes (m). */
const EAVES_M = 0.95;
/** How long it takes to swell and fade again, and to go once they've parked (s). */
const EVERY_S = 2.6;
const GOES_S = 0.9;
/** Corners this near each other are the same one (m). */
const SAME_M = 0.02;

interface Part {
  x: number;
  z: number;
  w: number;
  d: number;
}

/** What to draw it round at a place with a job: the house with its porch and garage, or the barn, if that's where the work is. */
export function partsOf(data: GameData, house: string): Part[] {
  const before = data.town.homes.find((h) => h.house === house)?.before;
  const mark = data.town.landmarks.find((m) => m.id === before);
  if (mark) return [{ x: 0, z: 0, w: mark.w, d: mark.d }];
  const { yard } = atHouse(data, house);
  const barn = yard.blocks.filter((b) => b.is === 'barn');
  if (barn.length) return barn;
  const { boxes } = yard;
  return [
    ...[boxes.house, boxes.porch, boxes.garage].flatMap((b) => b ?? []),
    // A wing of it, and not something else that stands about.
    ...yard.blocks.filter((b) => b.on === 'wall' && b.is === undefined),
  ];
}

/** Only what's in those parts of something, with every corner in one piece, so it can be drawn a little bigger all round. */
function shellOf(solid: THREE.BufferGeometry, parts: readonly Part[]): THREE.BufferGeometry {
  const { array: pos } = solid.getAttribute('position');
  const index = solid.index?.array ?? [];
  const inIt = (i: number): boolean =>
    parts.some(
      (p) =>
        Math.abs((pos[i * 3] as number) - p.x) < p.w / 2 + EAVES_M &&
        Math.abs((pos[i * 3 + 2] as number) - p.z) < p.d / 2 + EAVES_M,
    );
  const corners = new Map<string, number>();
  const at: number[] = [];
  const faces: number[] = [];
  const corner = (i: number): number => {
    const [x, y, z] = [0, 1, 2].map((n) => pos[i * 3 + n] as number) as [number, number, number];
    const key = [x, y, z].map((v) => Math.round(v / SAME_M)).join();
    let n = corners.get(key);
    if (n === undefined) {
      n = at.length / 3;
      corners.set(key, n);
      at.push(x, y, z);
    }
    return n;
  };
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [index[t], index[t + 1], index[t + 2]] as [number, number, number];
    if (![a, b, c].every(inIt)) continue;
    const [p, q, r] = [corner(a), corner(b), corner(c)];
    if (p !== q && q !== r && p !== r) faces.push(p, q, r);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3));
  g.setIndex(faces);
  g.computeVertexNormals();
  return g;
}

/**
 * A line round the house they're driving to, in the same colour as the one on the road. It's the back of the house drawn a little
 * bigger than it is, so all that shows is what sticks out past the edge: one thing to draw, and nothing to work out
 * for the rest of the screen. Gone once they've parked.
 */
export class HouseLine {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  readonly #data: GameData;
  readonly #solid: (house: string) => THREE.BufferGeometry | null;
  #at: Park | null = null;
  #show = 0;
  #time = 0;

  /** `solid` is what a house is made of, in its own yard's metres. */
  constructor(data: GameData, solid: (house: string) => THREE.BufferGeometry | null) {
    this.#data = data;
    this.#solid = solid;
    this.mesh = new THREE.Mesh(
      new THREE.BufferGeometry(),
      new THREE.ShaderMaterial({
        uniforms: {
          uColour: { value: new THREE.Color() },
          uThick: { value: data.parking.house.thick * 2 },
          uWide: { value: 1 },
          uAlpha: { value: 1 },
        },
        vertexShader: `uniform float uThick; uniform float uWide;
        void main() {
          vec4 at = projectionMatrix * modelViewMatrix * vec4(position, 1.);
          vec2 out2 = (projectionMatrix * modelViewMatrix * vec4(normal, 0.)).xy * vec2(uWide, 1.);
          out2 /= max(length(out2), 1e-4);
          at.xy += out2 / vec2(uWide, 1.) * uThick * at.w;
          gl_Position = at;
        }`,
        fragmentShader: `uniform vec3 uColour; uniform float uAlpha;
        void main() {
          gl_FragColor = vec4(uColour, uAlpha);
          #include <colorspace_fragment>
        }`,
        side: THREE.BackSide,
        transparent: true,
      }),
    );
    this.mesh.matrixAutoUpdate = false;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** One frame, from somebody who's here in the town. Further off than `seenM` the house itself isn't there. */
  update(
    park: Park | null,
    from: { x: number; z: number },
    camera: THREE.PerspectiveCamera,
    seenM: number,
    dt: number,
  ): void {
    if (!park || park.road) {
      this.#at = null;
      this.mesh.visible = false;
      return;
    }
    const { uniforms: u } = this.mesh.material;
    const home = this.#data.town.homes.find((h) => h.house === park.to);
    if (!home) return;
    const place = lotAt(this.#data.town, home);
    if (park !== this.#at) {
      const same = this.#at?.to === park.to;
      this.#at = park;
      this.#show = park.started ? 0 : 1;
      (u['uColour'] as THREE.IUniform<THREE.Color>).value.set(jobColour(this.#data, park.mission));
      const solid = this.#solid(park.to);
      if (!same && solid) {
        this.mesh.geometry.dispose();
        this.mesh.geometry = shellOf(solid, partsOf(this.#data, park.to));
      }
    }
    if (park.started) this.#show = Math.max(0, this.#show - dt / GOES_S);
    const up = risen(Math.hypot(place.x - from.x, place.z - from.z), seenM);
    this.mesh.visible = this.#show > 0 && up > 0;
    if (!this.mesh.visible) return;
    this.#time = (this.#time + dt) % EVERY_S;
    const swell = 0.5 - 0.5 * Math.cos((this.#time * Math.PI * 2) / EVERY_S);
    (u['uAlpha'] as THREE.IUniform<number>).value = (0.72 + 0.24 * swell) * this.#show * up;
    (u['uWide'] as THREE.IUniform<number>).value = camera.aspect;
    this.mesh.matrix.copy(townFrame(place)).scale(new THREE.Vector3(1, up, 1));
    this.mesh.matrixWorldNeedsUpdate = true;
  }
}
