import * as THREE from 'three';
import type { Shopper } from '../../core/store';
import { slotOf, stands } from '../../core/store';
import type { GameData, WareId } from '../../data';
import { hanging } from '../gear/hanging';
import { gearMaterial } from '../gear/material';
import { dollars, wareName } from '../jobBoard';
import { HEAD, SIDE0, SIDE1, SIDE_SILL, slidingDoor, THICK, TRACK_M } from '../storeFront';
import { buildRoom } from './room';
import { Readying, type Uses } from './readying';
import { hang, tag } from './signs';
import { LIGHTS_M } from './sizes';
import { storeMaterial } from './surface';

interface Hung {
  id: WareId;
  tool: THREE.Mesh;
  tag: THREE.Mesh | null;
  home: THREE.Vector3;
  /** Which way round it is. */
  turn: number;
  /** How far it's come out toward them (0 to 1), being the one they're looking at. */
  out: number;
  /** How far it's come off the wall and into their hands (0 to 1). Null while it hangs there. */
  taken: number | null;
}

/**
 * The inside of the store. It has its own room and lights, and borrows the yard's renderer and eyes. There's a
 * lot of it, so `making` puts it together a sliver at a time, long before they get to the doors.
 */
export class StoreView {
  readonly #data: GameData;
  readonly #with: Uses;
  readonly #readying: Readying;
  readonly #scene = new THREE.Scene();
  /** The glass between them and the lot, which goes on over everything else. */
  readonly #glass = new THREE.Scene();
  #hung: Hung[] = [];
  #doors: THREE.Object3D[][] = [];
  /** Where the lot can be seen through: the front of the store, and the window round the side. */
  readonly #openings: THREE.Box3[];
  readonly #sight = new THREE.Frustum();
  /** How far the doors have slid (0 shut, 1 open). They're open as somebody walks in. */
  #open = 1;
  #time = 0;
  /** What's still to be done before it can be seen. */
  #steps: Generator<'wait' | undefined> | null;

  constructor(data: GameData, uses: Uses) {
    this.#data = data;
    this.#with = uses;
    const { room } = data.store;
    const [x, z] = [room.w / 2, room.d / 2];
    const box = (a: [number, number, number], b: [number, number, number]): THREE.Box3 =>
      new THREE.Box3(new THREE.Vector3(...a), new THREE.Vector3(...b));
    this.#openings = [
      box([-x, 0, z], [x, room.h, z + THICK]),
      box([x, SIDE_SILL, z + THICK - SIDE1], [x + THICK, HEAD, z + THICK - SIDE0]),
    ];
    this.#readying = new Readying(uses, this.#scene, this.#glass);
    this.#steps = this.#making();
  }

  get ready(): boolean {
    return this.#steps === null;
  }

  /** Does a little more of it. Says 'wait' when there's no more to be done this frame. */
  step(): 'wait' | undefined {
    const got = this.#steps?.next();
    if (got?.done) this.#steps = null;
    return got?.done ? undefined : got?.value;
  }

  /** Does all that's left of it at once, for somebody who's already at the door. */
  rush(): void {
    this.#readying.rushed = true;
    while (this.#steps) this.step();
  }

  *#making(): Generator<'wait' | undefined> {
    const { store, career } = this.#data;
    const { noise, tier } = this.#with;
    const scene = this.#scene;
    const room = yield* buildRoom(this.#data);
    const walls = storeMaterial(noise, this.#data);
    for (const part of room.solid) {
      const solid = new THREE.Mesh(part, walls);
      solid.castShadow = solid.receiveShadow = true;
      scene.add(solid);
    }
    const pane = new THREE.MeshBasicMaterial({
      color: 0xdbe8f2,
      transparent: true,
      opacity: 0.09,
      depthWrite: false,
    });
    const glass = new THREE.Mesh(room.glass, pane);
    glass.renderOrder = 2;
    scene.add(
      new THREE.Mesh(room.bright, new THREE.MeshBasicMaterial({ vertexColors: true })),
      glass,
    );
    this.#glass.add(new THREE.Mesh(room.windows, pane));
    yield;
    const stock = yield* room.stock.meshes(tier.shadowPx > 1024 ? 256 : 176);
    scene.add(...stock);
    const signs = hang(room.signs);
    if (signs) scene.add(signs);
    yield;

    // The doors, sliding along behind the front.
    const leaf = slidingDoor(store);
    this.#doors = [-1, 1].map((s) => {
      const both = [new THREE.Mesh(leaf.frame, walls), new THREE.Mesh(leaf.glass, pane)];
      for (const m of both) m.position.z = store.room.d / 2 + TRACK_M + s * 0.004;
      scene.add(both[0] as THREE.Mesh);
      this.#glass.add(both[1] as THREE.Mesh);
      return both;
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
    yield;

    // Tools hang by their handles, face out, the same models they'll carry.
    const gear = gearMaterial(noise);
    for (const { tool: id, price } of career.shop) {
      const at = slotOf(this.#data, id);
      const tool = new THREE.Mesh(hanging(id, this.#data, this.#with.shovel(id)), gear);
      tool.castShadow = true;
      const box = new THREE.Box3().setFromBufferAttribute(
        tool.geometry.getAttribute('position') as THREE.BufferAttribute,
      );
      const home = new THREE.Vector3(at.x, at.y - box.max.y + 0.05, rack.z + 0.05 - box.min.z);
      const floor = stands(this.#data, id) ? store.floor[id] : null;
      const turn = ((floor?.yawDeg ?? 0) * Math.PI) / 180;
      if (floor) home.set(floor.x, 0, floor.z);
      tool.position.copy(home);
      scene.add(tool);
      const card = tag(wareName(this.#data, id), dollars(price));
      if (card) {
        // On the floor it's propped up in front, facing whoever comes round to look.
        if (floor) card.position.set(floor.x, 0.5, floor.z - 0.37);
        else {
          const off = at.tag ?? { x: 0.33, y: -0.3 };
          card.position.set(at.x + off.x, at.y + off.y, rack.z + 0.04);
        }
        card.rotation.y = floor ? Math.PI : 0;
        card.rotation.z = -0.04;
        scene.add(card);
      }
      this.#hung.push({ id, tool, tag: card, home, turn, out: 0, taken: null });
      yield;
    }

    const shiny = [walls, gear, ...stock.map((s) => s.material as THREE.MeshStandardMaterial)];
    gear.envMapIntensity = 1;
    yield* this.#readying.mirror(shiny, [first.x, 1.5, rack.z + 2.4]);
    this.#slide(1);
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
    cam.position.set(s.x, player.eyeM + s.up + (s.up > 0 ? 0 : bob), s.z);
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
      // What's too big for their hands gets rolled out to the truck for them.
      else if (h.taken === null && h.tool.visible) h.taken = stands(this.#data, h.id) ? 1 : 0;
      const want = here && s.at === h.id ? 1 : 0;
      const was = h.out;
      h.out += (want - h.out) * (1 - Math.exp(-dt / store.look.easeS));
      if (Math.abs(h.out - want) < 0.002) h.out = want;
      const visible = here || (h.taken ?? 1) < 1;
      moved ||= h.out !== was || h.taken !== null || visible !== h.tool.visible;
      h.tool.visible = visible;
      if (h.tag) h.tag.visible = here;
      const out = stands(this.#data, h.id) ? 0 : h.out;
      h.tool.position.copy(h.home).z += out * store.look.outM;
      h.tool.rotation.set(0, h.turn, 0);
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
    this.#doors.forEach((parts, i) => {
      for (const p of parts) p.position.x = door.x + (i ? 1 : -1) * (0.25 + 0.47 * by) * way.w;
    });
  }

  get scene(): THREE.Scene {
    return this.#scene;
  }

  get glass(): THREE.Scene {
    return this.#glass;
  }

  /** Whether any of the lot might be seen from where they're looking. */
  seesOut(cam: THREE.PerspectiveCamera): boolean {
    this.#sight.setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    );
    return this.#openings.some((o) => this.#sight.intersectsBox(o));
  }
}
