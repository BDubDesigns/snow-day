import * as THREE from 'three';
import type { Homebody } from '../../core/garage';
import type { GameData, Look, RideId, ToolId } from '../../data';
import { type Packed, cargoAt } from '../cargo';
import { hanging } from '../gear/hanging';
import { gearMaterial } from '../gear/material';
import { RollDoor, upTo } from '../homeFront';
import { dollars, wareName } from '../jobBoard';
import { Readying, type Uses } from '../store/readying';
import { Beacon } from '../beacon';
import { hang, tag } from '../store/signs';
import { type Daylight, roomMaterial } from '../store/surface';
import { CallsBoard } from './callsBoard';
import type { Note } from './notes';
import { buildGarage, LIGHTS } from './room';

/** Everything there is to show of the garage besides the room itself. */
export interface AtHome {
  homebody: Homebody;
  /** Every tool of theirs, and which of them are in the back of the car. */
  tools: readonly ToolId[];
  load: readonly ToolId[];
  /** Who's called today, and hasn't been seen to. */
  notes: readonly Note[];
  /** What's backed up to the door. */
  is: RideId;
  /** What the job they're off to calls for, that isn't in there yet. It's out from the wall a little. */
  wanted: readonly ToolId[];
  /** How far up the big door is, 0 to 1. */
  open: number;
  /** How far up the lights are, 0 to 1. They're down first thing, before the sun's in. */
  lit: number;
}

/** As much of it as shows from out in the street. */
export type FromStreet = Pick<AtHome, 'tools' | 'load' | 'notes' | 'open'>;

interface Hung {
  id: Packed;
  tool: THREE.Mesh;
  tag: THREE.Mesh | null;
  home: THREE.Matrix4;
  out: number;
  /** How far it's gone from its peg to the back of the car (0 to 1), and how long till it starts (s). */
  gone: number;
  waitS: number;
  /** It's been put where it goes, one way or the other. */
  put: boolean;
}

/** The inside of the garage at home, with the big door open and the real town out past it. */
export class GarageView {
  readonly scene = new THREE.Scene();
  /** Nothing's behind glass here. */
  readonly glass = new THREE.Scene();
  /** The tools that are down in the back of the car already. */
  readonly stowed: Packed[] = [];
  readonly #data: GameData;
  readonly #uses: Uses;
  readonly #readying: Readying;
  readonly #hung: Hung[] = [];
  readonly #opening: THREE.Box3;
  readonly #sight = new THREE.Frustum();
  readonly #day: Daylight;
  readonly #door: RollDoor;
  readonly #calls: CallsBoard;
  readonly #beacon: Beacon;
  readonly #paint = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 });
  /** Tubes and bulbs. */
  readonly #shine = new THREE.MeshBasicMaterial({ vertexColors: true });
  /** Every light in there with how bright it is, and everything that reflects them, with how much it does. */
  readonly #lamps: [THREE.Light, number][] = [];
  readonly #shiny: [THREE.MeshStandardMaterial, number][] = [];
  #lit = 1;
  /** Where whatever they drive stands, in here's metres. */
  readonly #stands: THREE.Matrix4;
  /** The door itself, which is the one out in the town while they're out there. */
  readonly #panels: THREE.Object3D[] = [];
  #steps: Generator<'wait' | undefined> | null;
  #time = 0;

  constructor(data: GameData, uses: Uses) {
    this.#data = data;
    this.#uses = uses;
    this.#readying = new Readying(uses, this.scene, this.glass);
    const { room, opening, way, solids } = data.garage;
    const [half, z] = [opening.w / 2, room.d / 2];
    this.#opening = new THREE.Box3(
      new THREE.Vector3(opening.x - half, 0, z),
      new THREE.Vector3(opening.x + half, way.h, z + 0.3),
    );
    const stop = data.town.landmarks.find((m) => m.id === 'home')?.stop ?? { x: 0, z: 0 };
    this.#stands = new THREE.Matrix4().makeTranslation(stop.x - room.x, 0, stop.z);
    this.#day = {
      opening: { value: new THREE.Vector3(opening.x, half, way.h) },
      sky: { value: new THREE.Color() },
      sun: { value: new THREE.Color() },
      to: { value: new THREE.Vector3(0, 1, 0) },
      parked: { value: new THREE.Vector3(solids.bay.x, 0, 1.35) },
    };
    this.#door = new RollDoor(data.garage, this.#paint, this.#shine);
    this.#door.group.position.x = opening.x;
    this.#door.slide(1);
    this.#calls = new CallsBoard(data);
    const { calls } = data.garage;
    this.#beacon = new Beacon(calls.w + 0.08, calls.h + 0.08);
    this.#beacon.mesh.position.set(calls.x, calls.y, -room.d / 2 + 0.045);
    this.#steps = this.#making();
  }

  get ready(): boolean {
    return this.#steps === null;
  }

  step(): 'wait' | undefined {
    const got = this.#steps?.next();
    if (got?.done) this.#steps = null;
    return got?.done ? undefined : got?.value;
  }

  rush(): void {
    this.#readying.rushed = true;
    while (this.#steps) this.step();
  }

  *#making(): Generator<'wait' | undefined> {
    const { garage, career } = this.#data;
    const { noise, tier } = this.#uses;
    const { scene } = this;
    const { room, solids, wall } = garage;
    const built = yield* buildGarage(this.#data);
    const walls = roomMaterial(noise, {
      room,
      solids: [solids.bench, solids.step, solids.shelves],
      day: this.#day,
    });
    for (const part of built.solid) {
      const mesh = new THREE.Mesh(part, walls);
      mesh.castShadow = mesh.receiveShadow = true;
      scene.add(mesh);
    }
    scene.add(new THREE.Mesh(built.bright, this.#shine));
    const signs = hang(built.signs);
    if (signs) scene.add(signs);
    scene.add(this.#calls.mesh, this.#beacon.mesh);
    yield;
    // Its parts go in on their own, since everything in here is got ready a piece at a time.
    const { group } = this.#door;
    for (const m of [...group.children]) {
      m.position.copy(group.position);
      this.#panels.push(m);
      scene.add(m);
    }

    // The long lights overhead. The one over the tools casts the shadows.
    const mid = (wall.from + wall.to) / 2;
    const main = new THREE.SpotLight(0xfff3e0, 17, 0, 1.1, 0.8, 1.7);
    main.position.set(LIGHTS[0][0] + 0.9, room.h - 0.1, mid + 0.5);
    main.target.position.set(wall.x, 1.15, mid);
    main.castShadow = true;
    main.shadow.mapSize.setScalar(tier.shadowPx);
    main.shadow.camera.near = 0.3;
    main.shadow.camera.far = 8;
    main.shadow.bias = -0.0006;
    main.shadow.normalBias = 0.02;
    main.shadow.radius = 3;
    const down = new THREE.DirectionalLight(0xfff4e2, 0.4);
    down.position.set(0.15, 1, 0.25);
    const lamp = new THREE.PointLight(0xffc27a, 1.5, 3, 1.8);
    lamp.position.set(solids.bench.x + 0.33, 1.3, solids.bench.z - 0.05);
    scene.add(main, main.target, down, lamp);
    const round = new THREE.HemisphereLight(0xfbf4e8, 0x8f877b, 1.25);
    scene.add(round);
    for (const l of [main, down, lamp, round]) this.#lamps.push([l, l.intensity]);
    yield;

    // A shape painted on the board for each tool, whether it's theirs yet or not, and the tool on its peg over it.
    const gear = gearMaterial(noise);
    gear.envMapIntensity = 1;
    const shape = new THREE.MeshStandardMaterial({ color: 0xe6dcc3, roughness: 0.7 });
    const off = wall.x + 0.026;
    for (const [id, { z, y }] of Object.entries(garage.slots) as [
      Exclude<Packed, 'blower'>,
      { z: number; y: number },
    ][]) {
      const geo = hanging(id, this.#data, this.#uses.shovel(id));
      geo.computeBoundingBox();
      const box = geo.boundingBox as THREE.Box3;
      const turn = new THREE.Matrix4().makeRotationY(Math.PI / 2);
      const home = turn.clone().setPosition(off + 0.03 - box.min.z, y - box.max.y + 0.05, z);
      const tool = new THREE.Mesh(geo, gear);
      tool.castShadow = true;
      const flat = new THREE.Mesh(geo, shape);
      const grow = 1.035;
      const middle = (box.max.y + box.min.y) / 2;
      flat.applyMatrix4(
        new THREE.Matrix4()
          .makeTranslation(off + 0.001, y - box.max.y + 0.05 + middle * (1 - grow), z)
          .multiply(turn)
          .multiply(new THREE.Matrix4().makeScale(grow, grow, 0.004)),
      );
      flat.receiveShadow = true;
      scene.add(flat, tool);
      // What it is and what it costs, for one that's still at the store.
      const ware = career.shop.find((w) => w.tool === id);
      const card = ware ? tag(wareName(this.#data, ware.tool), dollars(ware.price)) : null;
      if (card) {
        card.position.set(off + 0.012, y - 0.62, z);
        card.rotation.set(0, Math.PI / 2, 0.05);
        scene.add(card);
      }
      this.#hung.push({ id, tool, tag: card, home, out: 0, gone: 0, waitS: 0, put: false });
      yield;
    }
    // The snowblower has a spot on the floor, with its mouth to the door.
    const { parks } = garage;
    const machine = new THREE.Mesh(hanging('blower', this.#data), gear);
    machine.castShadow = machine.receiveShadow = true;
    scene.add(machine);
    const ware = career.shop.find((w) => w.tool === 'blower');
    const card = ware ? tag(wareName(this.#data, 'blower'), dollars(ware.price)) : null;
    if (card) {
      card.position.set(off + 0.012, 1.25, parks.z);
      card.rotation.set(0, Math.PI / 2, 0.05);
      scene.add(card);
    }
    const home = new THREE.Matrix4().makeTranslation(parks.x, 0, parks.z);
    const still = { out: 0, gone: 0, waitS: 0, put: false };
    this.#hung.push({ id: 'blower', tool: machine, tag: card, home, ...still });
    yield;
    const shiny = [walls, gear, this.#paint, this.#calls.mesh.material];
    for (const m of shiny) this.#shiny.push([m, m.envMapIntensity]);
    yield* this.#readying.mirror(shiny, [0, 1.5, 0]);
  }

  /** A light round the board with the calls on it, for somebody who's looking for that. */
  glow(on: boolean, dt: number): void {
    this.#beacon.light(on, dt);
  }

  /** How far up the lights are. */
  #light(lit: number): void {
    if (lit === this.#lit) return;
    this.#lit = lit;
    // The little window in the kitchen door and the lamp on the bench are never quite off.
    for (const [lamp, full] of this.#lamps) lamp.intensity = full * (0.05 + 0.95 * lit);
    for (const [m, full] of this.#shiny) m.envMapIntensity = full * (0.08 + 0.92 * lit);
    this.#shine.color.setScalar(0.22 + 0.78 * lit);
  }

  /** How far up the big door is. The day comes in under it. */
  #roll(open: number): void {
    this.#door.slide(open);
    const { way } = this.#data.garage;
    this.#day.opening.value.z = Math.min(way.h, upTo(open, this.#data.garage));
  }

  /**
   * The light outside, with the sun turned the way this room is, and whether there's anything backed up to the door for it to
   * come in over.
   */
  setLook(look: Look, sun: THREE.Vector3, parked: boolean): void {
    this.#day.parked.value.setY(parked ? 0.85 : -10);
    const { sky, sun: beam, to } = this.#day;
    to.value.copy(sun).normalize();
    beam.value.set(look.sun.colour).multiplyScalar(look.sun.strength * 0.62);
    sky.value
      .set(look.ambient.sky)
      .lerp(new THREE.Color(look.ambient.ground), 0.55)
      .multiplyScalar(look.ambient.strength * 1.5);
  }

  /** They've just come in, so everything's already wherever it goes. */
  open({ load }: AtHome): void {
    for (const h of this.#hung) {
      h.gone = load.includes(h.id) ? 1 : 0;
      h.out = h.waitS = 0;
    }
  }

  /**
   * As it is for somebody out in the street looking in, with nothing on its way anywhere. The door they see is the town's
   * own. True if its shadows have to be drawn again.
   */
  fromStreet({ tools, load, notes, open }: FromStreet): boolean {
    this.#calls.put(notes);
    for (const m of this.#panels) m.visible = false;
    this.#light(1);
    this.#roll(open);
    let moved = false;
    for (const h of this.#hung) {
      const visible = tools.includes(h.id) && !load.includes(h.id);
      if (visible && (h.gone || h.out || !h.put)) {
        h.gone = h.out = h.waitS = 0;
        this.#hold(h, load, this.#data.garage.starts);
        moved = true;
      }
      moved ||= visible !== h.tool.visible;
      h.tool.visible = visible;
      if (h.tag) h.tag.visible = !tools.includes(h.id);
    }
    return moved;
  }

  /** Puts the eyes where theirs are, and every tool where it is by now. True if shadows moved. */
  update(
    { homebody: s, tools, load, notes, is, wanted, open, lit }: AtHome,
    dt: number,
    cam: THREE.PerspectiveCamera,
  ): boolean {
    const { player, garage } = this.#data;
    this.#time += dt;
    for (const m of this.#panels) m.visible = true;
    this.#light(lit);
    this.#roll(open);
    this.#calls.put(notes);
    const speed = Math.hypot(s.vx, s.vz);
    const bob = Math.sin(this.#time * 10.5) * Math.min(1, speed / 4) * 0.012;
    cam.position.set(s.x, player.eyeM + s.up + (s.up > 0 ? 0 : bob), s.z);
    cam.rotation.set(s.pitch, -s.yaw, 0, 'YXZ');
    cam.updateMatrixWorld();
    let moved = false;
    let setOff = 0;
    this.stowed.length = 0;
    for (const h of this.#hung) {
      const theirs = tools.includes(h.id);
      const want = load.includes(h.id) ? 1 : 0;
      const still = h.gone === 0 || h.gone === 1;
      // Several at once set off one after another.
      if (still && h.gone !== want && h.waitS <= 0) h.waitS = ++setOff * garage.nextS;
      if (h.waitS > 0 && h.gone !== want) h.waitS -= dt;
      if (h.waitS <= 0 && h.gone !== want) {
        const step = dt / garage.stowS;
        h.gone = want ? Math.min(1, h.gone + step) : Math.max(0, h.gone - step);
        moved = true;
      }
      const out = h.gone ? 0 : s.at === h.id ? 1 : wanted.includes(h.id) ? 0.6 : 0;
      const was = h.out;
      h.out += (out - h.out) * (1 - Math.exp(-dt / garage.look.easeS));
      if (Math.abs(h.out - out) < 0.002) h.out = out;
      const visible = theirs && h.gone < 1;
      moved ||= h.out !== was || visible !== h.tool.visible;
      h.tool.visible = visible;
      if (h.tag) h.tag.visible = !theirs;
      if (theirs && h.gone === 1) this.stowed.push(h.id);
      if (visible) this.#hold(h, load, is);
    }
    return moved;
  }

  /** On its peg, or on its way through the air to the back of the car. */
  #hold(h: Hung, load: readonly ToolId[], is: RideId): void {
    const { look } = this.#data.garage;
    const { tool, home } = h;
    h.put = true;
    const [at, turn, scale] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    home.decompose(at, turn, scale);
    at.x += h.out * look.outM;
    if (h.gone) {
      const there = cargoAt(
        is,
        h.id,
        load.includes(h.id) ? load : [...load, h.id],
        tool.geometry,
        this.#data,
      );
      const [to, lies] = [new THREE.Vector3(), new THREE.Quaternion()];
      there.premultiply(this.#stands).decompose(to, lies, scale);
      const k = h.gone * h.gone * (3 - 2 * h.gone);
      // Out from the wall first, then up and over.
      const lift = Math.sin(k * Math.PI);
      at.lerp(to, k);
      at.x += lift * 0.35;
      at.y += lift * 0.3;
      turn.slerp(lies, Math.min(1, k * 1.25));
    }
    tool.position.copy(at);
    tool.quaternion.copy(turn);
  }

  /** Whether any of the way through the big door is in view, from in here or from out in the street. */
  seesOut(cam: THREE.PerspectiveCamera): boolean {
    if (!this.#day.opening.value.z) return false;
    this.#sight.setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse),
    );
    return this.#sight.intersectsBox(this.#opening);
  }

  /** Where the way through the big door is on the screen: left, bottom, width and height, each a share of it. */
  through(cam: THREE.PerspectiveCamera): THREE.Vector4 {
    const { min, max } = this.#opening;
    const [lo, hi] = [new THREE.Vector2(1, 1), new THREE.Vector2(-1, -1)];
    for (let i = 0; i < 8; i++) {
      const at = new THREE.Vector3(
        i & 1 ? max.x : min.x,
        i & 2 ? max.y : min.y,
        i & 4 ? max.z : min.z,
      );
      // Some of it's behind them, so it could be anywhere.
      if (at.applyMatrix4(cam.matrixWorldInverse).z > -cam.near)
        return new THREE.Vector4(0, 0, 1, 1);
      const { x, y } = at.applyMatrix4(cam.projectionMatrix);
      lo.min(new THREE.Vector2(x, y));
      hi.max(new THREE.Vector2(x, y));
    }
    lo.clampScalar(-1, 1).addScalar(1).divideScalar(2);
    hi.clampScalar(-1, 1).addScalar(1).divideScalar(2);
    return new THREE.Vector4(lo.x, lo.y, hi.x - lo.x, hi.y - lo.y);
  }
}
