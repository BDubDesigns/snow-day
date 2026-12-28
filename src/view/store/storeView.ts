import * as THREE from 'three';
import type { Shopper } from '../../core/store';
import { slotOf } from '../../core/store';
import type { GameData, Tier, WareId } from '../../data';
import { brushGeometry } from '../gear/brush';
import { gearMaterial } from '../gear/material';
import { shovelGeometry } from '../gear/shovel';
import { dollars, wareName } from '../jobBoard';
import { slidingDoor, TRACK_M } from '../storeFront';
import { buildRoom } from './room';
import { hang, tag } from './signs';
import { LIGHTS_M } from './sizes';
import { storeMaterial } from './surface';

interface Hung {
  id: WareId;
  tool: THREE.Mesh;
  tag: THREE.Mesh | null;
  home: THREE.Vector3;
  /** How far it's come out toward them (0 to 1), being the one they're looking at. */
  out: number;
  /** How far it's come off the wall and into their hands (0 to 1). Null while it hangs there. */
  taken: number | null;
}

/** The inside of the store. It has its own room and lights, and borrows the yard's renderer and eyes. */
export class StoreView {
  readonly #data: GameData;
  readonly #scene = new THREE.Scene();
  readonly #hung: Hung[];
  readonly #doors: THREE.Object3D[];
  /** How far the doors have slid (0 shut, 1 open). They're open as somebody walks in. */
  #open = 1;
  #time = 0;

  constructor(data: GameData, renderer: THREE.WebGLRenderer, noise: THREE.Texture, tier: Tier) {
    this.#data = data;
    const { store, career } = data;
    const scene = this.#scene;
    scene.background = new THREE.Color(0xc9d9ea);
    const room = buildRoom(data);
    const walls = storeMaterial(noise, data);
    const solid = new THREE.Mesh(room.solid, walls);
    solid.castShadow = solid.receiveShadow = true;
    const bright = new THREE.Mesh(room.bright, new THREE.MeshBasicMaterial({ vertexColors: true }));
    const pane = new THREE.MeshBasicMaterial({
      color: 0xdbe8f2,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
    });
    const glass = new THREE.Mesh(room.glass, pane);
    glass.renderOrder = 2;
    const stock = room.stock.meshes(tier.shadowPx > 1024 ? 256 : 176);
    scene.add(solid, bright, glass, ...stock);
    const signs = hang(room.signs);
    if (signs) scene.add(signs);

    // The doors, sliding along behind the front.
    const leaf = slidingDoor(store);
    this.#doors = [-1, 1].map((s) => {
      const door = new THREE.Group();
      const through = new THREE.Mesh(leaf.glass, pane);
      through.renderOrder = 2;
      door.add(new THREE.Mesh(leaf.frame, walls), through);
      door.position.z = store.room.d / 2 + TRACK_M + s * 0.004;
      scene.add(door);
      return door;
    });
    this.#slide(0);

    // White light from everywhere overhead. The one over the tools casts the shadows.
    const { rack } = store;
    const [first] = store.slots;
    const main = new THREE.SpotLight(0xfff6ea, 34, 0, 0.95, 0.8, 1.7);
    main.position.set(first.x + 0.5, LIGHTS_M - 0.05, rack.z + 3.2);
    main.target.position.set(first.x, 0.8, rack.z);
    main.castShadow = true;
    main.shadow.mapSize.setScalar(tier.shadowPx);
    main.shadow.camera.near = 0.4;
    main.shadow.camera.far = 9;
    main.shadow.bias = -0.0005;
    main.shadow.normalBias = 0.02;
    main.shadow.radius = 3;
    const down = new THREE.DirectionalLight(0xfffaf0, 0.55);
    down.position.set(0.35, 1, 0.5);
    const day = new THREE.DirectionalLight(0xbfd6f2, 0.5);
    day.position.set(0.25, 0.35, 1);
    scene.add(main, main.target, down, day);
    scene.add(new THREE.HemisphereLight(0xfaf8f2, 0x9a9284, 2.1));

    // Tools hang by their handles, face out, the same models they'll carry.
    const gear = gearMaterial(noise);
    this.#hung = career.shop.map(({ tool: id, price }) => {
      const at = slotOf(data, id);
      const tool = new THREE.Mesh(hanging(id, data), gear);
      tool.castShadow = true;
      const box = new THREE.Box3().setFromBufferAttribute(
        tool.geometry.getAttribute('position') as THREE.BufferAttribute,
      );
      const home = new THREE.Vector3(at.x, at.y - box.max.y + 0.05, rack.z + 0.05 - box.min.z);
      tool.position.copy(home);
      scene.add(tool);
      const card = tag(wareName(data, id), dollars(price));
      if (card) {
        card.position.set(at.x + 0.33, at.y - 0.3, rack.z + 0.04);
        card.rotation.z = -0.04;
        scene.add(card);
      }
      return { id, tool, tag: card, home, out: 0, taken: null };
    });
    // What shines reflects the room itself: a tiny picture of it from head height, taken once.
    const taker = new THREE.PMREMGenerator(renderer);
    renderer.shadowMap.needsUpdate = true;
    const env = taker.fromScene(scene, 0.03, 0.05, 30, {
      size: 128,
      position: new THREE.Vector3(first.x, 1.5, rack.z + 2.4),
    });
    taker.dispose();
    walls.envMap = gear.envMap = env.texture;
    for (const { material } of stock) (material as THREE.MeshStandardMaterial).envMap = env.texture;
    gear.envMapIntensity = 1;
    walls.needsUpdate = gear.needsUpdate = true;
  }

  /** Hangs up what's still for sale, as they walk in. */
  open(left: readonly WareId[]): void {
    this.#slide(1);
    for (const h of this.#hung) {
      h.out = 0;
      h.tool.visible = left.includes(h.id);
      h.taken = h.tool.visible ? null : 1;
    }
  }

  /** Puts the eyes where theirs are, and everything on the wall where it should be. True if shadows moved. */
  update(s: Shopper, left: readonly WareId[], dt: number, cam: THREE.PerspectiveCamera): boolean {
    const { player, store } = this.#data;
    this.#time += dt;
    const speed = Math.hypot(s.vx, s.vz);
    const bob = Math.sin(this.#time * 10.5) * Math.min(1, speed / 4) * 0.012;
    cam.position.set(s.x, player.eyeM + bob, s.z);
    cam.rotation.set(s.pitch, -s.yaw, 0, 'YXZ');
    cam.updateMatrixWorld();
    // The doors see them coming from in here too.
    const { door, room, way } = store;
    const near = Math.hypot(s.x - door.x, room.d / 2 - s.z) < way.senseM;
    this.#slide(Math.min(1, Math.max(0, this.#open + ((near ? 1 : -1) * dt) / way.slideS)));
    let moved = false;
    for (const h of this.#hung) {
      const here = left.includes(h.id);
      // Back on its peg if they've started over.
      if (here) h.taken = null;
      else if (h.taken === null && h.tool.visible) h.taken = 0;
      const want = here && s.at === h.id ? 1 : 0;
      const was = h.out;
      h.out += (want - h.out) * (1 - Math.exp(-dt / store.look.easeS));
      if (Math.abs(h.out - want) < 0.002) h.out = want;
      const visible = here || (h.taken ?? 1) < 1;
      moved ||= h.out !== was || h.taken !== null || visible !== h.tool.visible;
      h.tool.visible = visible;
      if (h.tag) h.tag.visible = here;
      h.tool.position.copy(h.home).z += h.out * store.look.outM;
      h.tool.rotation.set(0, 0, 0);
      if (h.taken === null || !visible) continue;
      // Off the peg and down into their hands.
      h.taken = Math.min(1, h.taken + dt / store.takeS);
      const k = h.taken * h.taken * (3 - 2 * h.taken);
      const hands = new THREE.Vector3(0.15, -1.15, -0.55).applyMatrix4(cam.matrixWorld);
      h.tool.position.lerp(hands, k);
      h.tool.rotation.set(-0.7 * k, -s.yaw * k, 0.35 * k);
    }
    return moved;
  }

  #slide(open: number): void {
    this.#open = open;
    const { door, way } = this.#data.store;
    const by = open * open * (3 - 2 * open);
    this.#doors.forEach((d, i) => {
      d.position.x = door.x + (i ? 1 : -1) * (0.25 + 0.47 * by) * way.w;
    });
  }

  get scene(): THREE.Scene {
    return this.#scene;
  }
}

/** A tool turned to hang from the top of its handle, showing its front to the room, clean and dry. */
function hanging(id: WareId, data: GameData): THREE.BufferGeometry {
  const g = id === 'brush' ? brushGeometry(data) : shovelGeometry(id, data);
  const surface = g.getAttribute('aGear');
  for (let i = 0; i < surface.count; i++) surface.setY(i, -1);
  // Both are built lying along +z with the handle rising, so find which way that handle runs.
  const p = g.getAttribute('position');
  let far = 0;
  for (let i = 0; i < p.count; i++) if (p.getZ(i) > p.getZ(far)) far = i;
  const rise = id === 'brush' ? 0 : Math.atan2(p.getY(far), p.getZ(far));
  g.rotateX(rise - Math.PI / 2);
  g.computeBoundingBox();
  const box = g.boundingBox as THREE.Box3;
  g.translate(-(box.min.x + box.max.x) / 2, 0, 0);
  return g;
}
