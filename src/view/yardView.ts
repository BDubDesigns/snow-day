import * as THREE from 'three';
import type { CarSnow } from '../core/carSnow';
import { houseIn } from '../core/house';
import type { SnowField } from '../core/snowField';
import type { GameState, Player } from '../core/state';
import { type Place, placeOf, turned } from '../core/town';
import type { GameData, House, Look, Tier } from '../data';
import { CarView } from './car/carView';
import { FarCar } from './car/farCar';
import { Flags } from './flag';
import type { Sender } from '../quality/sender';
import type { Mirror } from './mirror';
import { glowPoints } from './particles';
import { atOnce } from '../core/atOnce';
import { inBlocks, type Walls } from './propKit';
import { Ride } from './ride';
import { FarSnowman, LooseParts, readySnowman, SnowmanView } from './snowmanView';
import { type Detail, SnowMesh } from './snowMesh';
import { townFrame } from './townView';
import { wireMaterial } from './wireFence';
import { MatView } from './trampoline';
import { buildingYard, buildYard, type YardModels } from './yardProps';

/** What stands in it is drawn in blocks this wide (m). */
const BLOCK_M = 6;

/** What every yard is drawn with. */
export interface Kit {
  renderer: THREE.WebGLRenderer;
  mirror: Mirror;
  sender: Sender;
  noise: THREE.Texture;
  clods: THREE.Data3DTexture;
  gear: THREE.Material;
  tier: Tier;
  /** What solid things are drawn with. Walls with a shape to them have one of their own. */
  prop: (walls?: Walls) => THREE.Material;
}

/** What a yard's drawing goes by: its snow, its car and its snowman. */
export type Lies = Pick<GameState, 'snow' | 'car' | 'snowman'>;

/** One yard close up, where it is in the town: the house, all that stands round it, and its own snow. */
export class YardView {
  readonly group = new THREE.Group();
  readonly id: House['id'];
  readonly data: GameData;
  readonly place: Place;
  readonly glows: THREE.Points;
  readonly chimney: THREE.Vector3;
  /** The breeze as it blows across this yard. It's the same all over town, but every yard faces its own way. */
  readonly wind: Look['wind'];
  readonly #flags: Flags | null;
  readonly #mat: MatView | null;
  readonly #wire: THREE.Material | null = null;
  readonly #kit: Kit;
  /** The house and what stands round it, and whatever goes with those. */
  readonly #props = new THREE.Group();
  readonly #snowman: SnowmanView | null = null;
  readonly #loose: LooseParts;
  /** The snowman and the car as they look from further off, where nothing else in the yard moves about. */
  readonly #far = new THREE.Group();
  readonly #farSnowman: FarSnowman | null = null;
  #farCar: FarCar | null = null;
  /** Its snow, once some has been laid, and how that's been carried about. */
  snow: SnowMesh | null = null;
  ride: Ride | null = null;
  car: CarView | null = null;
  /** They've been in it, so its snow may not be as it fell. */
  trodden = false;
  #field: SnowField | null = null;
  #carSnow: CarSnow | null = null;
  #man: Lies['snowman'] | null = null;
  readonly #frame: THREE.Matrix4;

  /** The same thing, a little at a time. */
  static *making(data: GameData, kit: Kit): Generator<void, YardView> {
    const models = yield* buildingYard(data);
    yield;
    const blocks = yield* inBlocks(models.solid, BLOCK_M);
    yield* readySnowman(data);
    return new YardView(data, kit, models, blocks);
  }

  constructor(
    data: GameData,
    kit: Kit,
    models = buildYard(data),
    blocks = atOnce(inBlocks(models.solid, BLOCK_M)),
  ) {
    this.data = data;
    this.#kit = kit;
    this.id = houseIn(data).id;
    this.place = placeOf(data, this.id);
    this.#frame = townFrame(this.place);
    this.group.matrixAutoUpdate = false;
    this.group.matrix.copy(this.#frame);
    this.wind = windAt(data, this.place);

    const { lit: shine, glows, flags, chimney, walls, wire }: YardModels = models;
    for (const block of blocks) {
      const solid = new THREE.Mesh(block, kit.prop(walls));
      solid.castShadow = solid.receiveShadow = true;
      this.#props.add(solid);
    }
    this.glows = glowPoints(glows);
    this.#props.add(new THREE.Mesh(shine, SHINE), this.glows);
    if (wire) {
      this.#wire = wireMaterial(kit.noise);
      this.#props.add(new THREE.Mesh(wire, this.#wire));
    }
    this.#flags = flags.length ? new Flags(flags, this.wind) : null;
    if (this.#flags) this.#props.add(this.#flags.mesh);
    const { trampoline } = data.yard;
    this.#mat = trampoline ? new MatView(data, trampoline) : null;
    if (this.#mat) this.#props.add(this.#mat.mesh);
    this.chimney = chimney;
    this.#loose = new LooseParts(data, kit.prop());
    this.#props.add(this.#loose.group);
    const kind = data.yard.snowman?.kind;
    if (kind) {
      this.#snowman = new SnowmanView(data, kind, kit.prop());
      this.#props.add(this.#snowman.group);
      this.#farSnowman = new FarSnowman(data, kind, kit.prop());
      this.#far.add(this.#farSnowman.mesh);
    }
    this.group.add(this.#props, this.#far);
  }

  /** Puts this snow in it, all at once. It still has to be dressed. */
  lay(lies: Lies): void {
    const steps = this.raising(lies);
    while (!steps.next().done);
    this.snow?.update();
    this.car?.update(Infinity);
    this.#stand(lies.snowman);
  }

  /** Makes what this snow and this car are drawn with, a little at a time, unless that's been done. */
  *raising({ snow, car }: Pick<Lies, 'snow' | 'car'>): Generator<void> {
    const { noise, clods, tier, gear, renderer } = this.#kit;
    if (snow !== this.#field) {
      this.snow?.dispose();
      this.snow?.group.removeFromParent();
      this.#field = snow;
      this.ride = new Ride(snow);
      this.snow = new SnowMesh(
        snow,
        this.data,
        noise,
        clods,
        this.ride.tex,
        tier.snowStep,
        renderer,
      );
      this.group.add(this.snow.group);
      this.snow.group.visible = false;
      yield;
    }
    if (car !== this.#carSnow && !this.data.yard.noCar) {
      this.#carSnow = car;
      this.car?.group.removeFromParent();
      this.car = new CarView(car, this.data, noise, gear);
      this.car.group.visible = this.#props.visible;
      this.group.add(this.car.group);
      yield;
      this.#farCar?.mesh.removeFromParent();
      this.#farCar = new FarCar(car, this.data.look.car.paint, this.#kit.prop());
      this.#far.add(this.#farCar.mesh);
      yield;
    }
  }

  /** Draws its snow in squares of another size, if the level's changed since it was laid. */
  restep(): void {
    if (this.snow) this.snow.step = this.#kit.tier.snowStep;
  }

  /** Shows what's just been laid in it, a little at a time, while they're busy in another yard. */
  *laying({ snowman }: Lies, look: Look, packSquash: number): Generator {
    if (!this.snow) return;
    yield* this.snow.drawing();
    this.snow.setLook(this.#here(look), packSquash);
    this.car?.update(Infinity);
    this.#stand(snowman);
    yield;
    this.#reflect(look);
    yield;
    // Sent over one by one, or they'd all go the first time it's seen.
    for (const tex of [...this.snow.pictures, ...(this.car?.pictures ?? [])]) {
      this.#kit.renderer.initTexture(tex);
      yield;
    }
    yield* this.#kit.sender.send(this.group);
  }

  #stand(snowman: Lies['snowman']): void {
    this.#man = snowman;
    if (snowman) this.#snowman?.update(snowman, 0);
    this.#loose.update([]);
    this.#farAgain();
  }

  /** Something's been thrown at him from out in the street. Returns true if he's not as he was. */
  struck(dt: number): boolean {
    if (!this.#man || !this.#snowman) return false;
    this.#farSnowman?.update(this.#man);
    return this.#snowman.update(this.#man, dt);
  }

  /** Makes the ones for further off match what's there now. */
  #farAgain(): void {
    if (this.#man) this.#farSnowman?.update(this.#man);
    this.#farCar?.update();
  }

  /** Takes on this storm, at this hour: the light on the snow and in the car's paint. The sun is where it is over the town. */
  dress(look: Look, packSquash: number): void {
    this.snow?.setLook(this.#here(look), packSquash);
    this.#reflect(look);
  }

  #here(look: Look): Look {
    return { ...look, sun: { ...look.sun, ...turned(this.place, look.sun) } };
  }

  #reflect(look: Look): void {
    if (!this.car) return;
    const here = this.#here(look);
    this.#kit.mirror.street(this, this.place.faces, look, (picture) => {
      this.car?.setLook(here, picture);
    });
  }

  /**
   * How much of it is to be seen: what stands in it, and its snow, or null for the town's own in its place.
   * Beyond `inSight` there's nothing at all.
   */
  show(props: boolean, snow: Detail | null, inSight = true): void {
    // They've just walked off, and may have brushed the car or knocked his head off first.
    if (this.#props.visible && !props) this.#farAgain();
    this.#props.visible = props;
    this.#far.visible = inSight && !props;
    if (this.car) this.car.group.visible = props;
    if (!this.snow) return;
    this.snow.group.visible = snow !== null;
    if (snow) this.snow.detail(snow);
  }

  #skip = false;

  get shown(): { props: boolean; snow: boolean } {
    return { props: this.#props.visible, snow: this.snow?.group.visible ?? false };
  }

  /**
   * What's changed since the last frame, in the yard they're in. Returns true if the shadows are due. `lay` hears about
   * each place where nothing but the snow has changed, in its own metres.
   */
  update(
    state: GameState,
    friend: Player | null,
    dt: number,
    lay: (where: THREE.Box3) => void,
  ): boolean {
    // A plow, or a blower that big, changes so much of it at once that every other frame has to do. At that speed, nobody can tell.
    this.#skip = !this.#skip && ((state.plow?.takes ?? 0) > 0 || (state.thrower?.flow ?? 0) > 0);
    if (!this.#skip && this.snow?.update()) this.snow.changed.forEach(lay);
    this.#mat?.update(friend ? [state.player, friend] : [state.player], dt);
    this.#man = state.snowman;
    const man = (state.snowman && this.#snowman?.update(state.snowman, dt)) ?? false;
    const loose = this.#loose.update(state.bodies);
    const car = this.car?.update(dt) ?? false;
    return man || loose || car;
  }

  /** Lets go of everything it had on the graphics chip, for good. */
  dispose(): void {
    this.group.removeFromParent();
    this.snow?.dispose();
    this.ride?.tex.dispose();
    this.#flags?.dispose();
    this.#mat?.dispose();
    this.car?.dispose();
    this.#kit.mirror.drop(this);
    // Anything else that's left is drawn with what every yard is.
    this.#wire?.dispose();
    (this.glows.material as THREE.Material).dispose();
    this.group.traverse((o) => {
      if (o instanceof THREE.Mesh || o instanceof THREE.Points)
        (o.geometry as THREE.BufferGeometry).dispose();
    });
  }

  /** The flags keep flying, whoever's yard they're in. */
  blow(dt: number): void {
    if (this.#props.visible) this.#flags?.update(dt);
  }

  /** `eye` is in this yard's own metres. Returns true if the shadows are due. */
  setEye(eye: THREE.Vector3): boolean {
    this.car?.setEye(eye);
    return this.snow?.setEye(eye) ?? false;
  }

  /** How far they are from its ground, given where they are in its own metres (0 on it). */
  outside({ x, z }: { x: number; z: number }): number {
    const { cols, rows, cellM, midZM } = this.data.snow;
    const end = this.#field?.endZ ?? Infinity;
    const [hx, hz] = [((cols - 1) * cellM) / 2, ((rows - 1) * cellM) / 2];
    const across = Math.max(0, Math.abs(x) - hx);
    const down = Math.max(0, midZM - hz - z, z - Math.min(midZM + hz, end));
    return Math.hypot(across, down);
  }
}

const SHINE = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false });

function windAt({ look: { wind } }: GameData, place: Place): Look['wind'] {
  const a = (wind.headingDeg * Math.PI) / 180;
  const { x, z } = turned(place, { x: Math.cos(a), z: Math.sin(a) });
  return { ...wind, headingDeg: (Math.atan2(z, x) * 180) / Math.PI };
}
