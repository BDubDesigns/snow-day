import * as THREE from 'three';
import { eyeOf, workSpot } from '../core/aim';
import { leftAreas } from '../core/job';
import type { GameEvent } from '../core/events';
import type { GameState } from '../core/state';
import type { Shopper } from '../core/store';
import { houseIn } from '../core/house';
import { lookUnder, snowUnder } from '../core/storm';
import { NOWHERE, type Place, placeOf, turned } from '../core/town';
import type { GameData, Hour, Look, ShovelId, Storm, Tier, WareId } from '../data';
import { CarView } from './car/carView';
import type { Stroke } from './clipboard/pencil';
import type { Spot } from './clipboard/scrawl';
import { asGear, gearMaterial, SNOW } from './gear/material';
import { heapColour } from './gear/heap';
import { Lit } from './leftover';
import { shovelGeometry } from './gear/shovel';
import { Held } from './held';
import { clodBlock, noiseTexture } from './noise';
import { Clods } from './clods';
import { type Burst, fallingSnow, glowPoints, Particles } from './particles';
import { propMaterial, type Walls } from './propKit';
import { makeSky } from './sky';
import { lumpyBall, SnowmanView } from './snowmanView';
import { Flags } from './flag';
import type { SnowField } from '../core/snowField';
import { Ride } from './ride';
import { SnowMesh } from './snowMesh';
import { StoreView } from './store/storeView';
import { wireMaterial } from './wireFence';
import { buildHills, TownView } from './townView';
import { buildYard } from './yardProps';

const MAX_BALLS = 24;
const MAX_CLUMPS = 160;
/** A flying clump is drawn as this many broken pieces. */
const PIECES = 5;
const MAX_SPLATS = 60;

/**
 * Fits the up-and-down view to the screen's shape, so things stay about as big either way round. A
 * very thin window gets less of it, since a wider and wider view stretches whatever's near the sides.
 */
export function fovFor(width: number, height: number, data: GameData): number {
  const { uprightDeg, sidewaysDeg, wideDeg, acrossDeg } = data.look.fov;
  if (height >= width) return uprightDeg;
  const most =
    (Math.atan((Math.tan((acrossDeg * Math.PI) / 360) * height) / width) * 360) / Math.PI;
  return Math.min(most, height < 500 ? sidewaysDeg : wideDeg);
}

/** Who's in the store, and what it still has for them. */
interface Visit {
  shopper: Shopper;
  left: readonly WareId[];
}

/** What stands in a yard, on the screen. */
interface Yard {
  solid: THREE.Mesh;
  lit: THREE.Mesh;
  glows: THREE.Points;
  /** Whatever's flying from a pole here or over the road. */
  flags: Flags | null;
  /** The wire in a chain-link fence. */
  wire: THREE.Mesh<THREE.BufferGeometry, THREE.Material> | null;
  chimney: THREE.Vector3;
}

/** Draws the game. It reads the state and never changes it. */
export class GameView {
  readonly #data: GameData;
  readonly #renderer: THREE.WebGLRenderer;
  readonly #scene = new THREE.Scene();
  readonly #camera = new THREE.PerspectiveCamera(70, 1, 0.05, 400);
  #snow: SnowMesh;
  /** The game's data at that house, and where in the town it is. */
  #jobAt: GameData;
  #place: Place = NOWHERE;
  readonly #town: TownView;
  readonly #car: CarView;
  readonly #snowman: SnowmanView;
  readonly #held: Held;
  readonly #particles = new Particles(520);
  readonly #flakes: THREE.Points;
  readonly #balls: THREE.InstancedMesh;
  readonly #clumps: THREE.InstancedMesh;
  readonly #splats: THREE.InstancedMesh;
  readonly #splatParts: (string | undefined)[] = [];
  #nextSplat = 0;
  readonly #shovels: { id: ShovelId; mesh: THREE.Mesh }[];
  #time = 0;
  #frame = 0;
  #upright = false;
  #breath = 2;
  #smoke = 0;
  #spotOn = 0;
  readonly #lit: Lit;
  #shadowDue = true;
  #heldKey = '';
  readonly #tier: Tier;
  readonly #noise: THREE.Texture;
  readonly #clods = clodBlock();
  readonly #ride: Ride;
  readonly #loose: Clods;
  /** How much this storm's snow breaks into clods. */
  #chunky = 1;
  readonly #prop: THREE.MeshLambertMaterial;
  /** For houses whose walls have a shape to them, made the first time one's needed. */
  readonly #walls = new Map<Walls, THREE.MeshLambertMaterial>();
  #yard: Yard;
  #store: StoreView | null = null;
  #inside: Visit | null = null;
  readonly #sun: THREE.DirectionalLight;
  readonly #sky: THREE.HemisphereLight;
  readonly #fog: THREE.Fog;
  readonly #hills: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  readonly #gear: readonly THREE.MeshStandardMaterial[];
  #dome: THREE.Mesh | null = null;
  #env: THREE.WebGLRenderTarget | null = null;
  #storm: Storm | null = null;
  /** The time of day in Career. Arcade hasn't one. */
  #hour: Hour | undefined;
  #fall = 1;
  #drift = 0;
  #ratio = 1;
  #size = { w: 1, h: 1 };

  constructor(
    canvas: HTMLCanvasElement,
    data: GameData,
    state: GameState,
    tier: Tier,
    context?: WebGL2RenderingContext,
  ) {
    this.#data = data;
    this.#jobAt = data;
    this.#tier = tier;
    const { look } = data;
    this.#lit = new Lit(look.left);
    this.#renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: tier.antialias,
      powerPreference: 'high-performance',
      ...(context ? { context } : {}),
    });
    const r = this.#renderer;
    r.toneMapping = THREE.ACESFilmicToneMapping;
    r.toneMappingExposure = look.exposure;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    // Shadows are redrawn only when something moved. The snow is the biggest thing in them.
    r.shadowMap.autoUpdate = false;

    const noise = (this.#noise = noiseTexture());
    const prop = propMaterial(noise);
    const scene = this.#scene;
    this.#fog = new THREE.Fog(look.fog.colour, look.fog.nearM, look.fog.farM);
    scene.fog = this.#fog;

    const sun = new THREE.DirectionalLight(look.sun.colour, look.sun.strength);
    sun.castShadow = true;
    sun.shadow.mapSize.setScalar(tier.shadowPx);
    Object.assign(sun.shadow.camera, {
      left: -16.5,
      right: 16.5,
      top: 13.5,
      bottom: -13.5,
      near: 8,
      far: 72,
    });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    sun.shadow.radius = tier.shadowPx > 1500 ? 2 : 1.2;
    this.#sun = sun;
    this.#sky = new THREE.HemisphereLight(
      look.ambient.sky,
      look.ambient.ground,
      look.ambient.strength,
    );
    scene.add(sun, this.#sky);
    const gear = gearMaterial(noise);
    const cloth = gearMaterial(noise);
    cloth.defines = { GEAR_REST: '' };
    this.#gear = [gear, cloth];
    this.#car = new CarView(state.car, data, r, noise, gear);
    this.#car.group.visible = !data.yard.noCar;
    scene.add(this.#car.group);
    this.#prop = prop;
    this.#town = new TownView(data, tier, (walls) => this.#propFor(walls));
    this.#hills = buildHills(data);
    scene.add(this.#town.group, this.#hills);
    this.#settle(data);
    this.#ride = new Ride(state.snow);
    this.#snow = this.#cover(state.snow, data);
    scene.add(this.#snow.group);
    this.#yard = this.#build(data);

    this.#snowman = new SnowmanView(data, prop);
    scene.add(this.#snowman.group, ...this.#snowman.looseParts);

    this.#shovels = state.shovels.map(({ id }) => {
      const mesh = new THREE.Mesh(shovelGeometry(id, data), gear);
      mesh.castShadow = true;
      scene.add(mesh);
      return { id, mesh };
    });

    const lump = (rad: number, detail: number, bump: number, seed: number): THREE.BufferGeometry =>
      asGear(lumpyBall(rad, detail, bump, seed), SNOW, 0xffffff);
    const many = (g: THREE.BufferGeometry, n: number): THREE.InstancedMesh => {
      const m = new THREE.InstancedMesh(g, gear, n);
      m.frustumCulled = false;
      m.count = 0;
      scene.add(m);
      return m;
    };
    this.#loose = new Clods(lumpyBall(1, 1, 0.42, 9), data.look.clods);
    scene.add(this.#loose.mesh);
    this.#balls = many(lump(1, 2, 0.07, 4), MAX_BALLS);
    this.#clumps = many(lump(1, 2, 0.46, 6), MAX_CLUMPS);
    this.#splats = many(lump(1, 2, 0.24, 8), MAX_SPLATS);

    this.#held = new Held(data, gear, cloth);
    scene.add(this.#held.group);
    this.#flakes = fallingSnow(tier.flakes);
    scene.add(this.#particles.points, this.#flakes);
    this.#dress(state.snow.storm);
  }

  /** Lays the snow in a yard. */
  #cover(snow: SnowField, data: GameData): SnowMesh {
    return new SnowMesh(
      snow,
      data,
      this.#noise,
      this.#clods,
      this.#ride.tex,
      this.#tier.snowStep,
      this.#place,
    );
  }

  /** What solid things are drawn with. Walls with a shape to them have one of their own, made the first time. */
  #propFor(walls: Walls | undefined): THREE.MeshLambertMaterial {
    if (!walls) return this.#prop;
    const own = this.#walls.get(walls) ?? propMaterial(this.#noise, { walls });
    this.#walls.set(walls, own);
    return own;
  }

  /** Lays the town out round the yard they're in. */
  #settle(data: GameData): void {
    const { id } = houseIn(data);
    this.#place = placeOf(data, id);
    this.#town.move(id);
    const { x, z } = this.#place.faces;
    this.#hills.rotation.y = -Math.atan2(x, z);
  }

  /** Puts up the house, the fence and the trees. */
  #build(data: GameData): Yard {
    const {
      solid: shape,
      lit: shine,
      glows: lights,
      flags: hoists,
      chimney,
      walls,
      wire: holes,
    } = buildYard(data);
    const solid = new THREE.Mesh(shape, this.#propFor(walls));
    solid.castShadow = solid.receiveShadow = true;
    const lit = new THREE.Mesh(
      shine,
      new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false }),
    );
    const glows = glowPoints(lights);
    this.#scene.add(solid, lit, glows);
    const wire = holes ? new THREE.Mesh(holes, wireMaterial(this.#noise)) : null;
    if (wire) this.#scene.add(wire);
    const flags = hoists.length ? new Flags(hoists, this.#windHere()) : null;
    if (flags) this.#scene.add(flags.mesh);
    return { solid, lit, glows, chimney, wire, flags };
  }

  /** The breeze as it blows across this yard. It's the same all over town, but every yard faces its own way. */
  #windHere(): Look['wind'] {
    const { wind } = this.#data.look;
    const a = (wind.headingDeg * Math.PI) / 180;
    const { x, z } = turned(this.#place, { x: Math.cos(a), z: Math.sin(a) });
    return { ...wind, headingDeg: (Math.atan2(z, x) * 180) / Math.PI };
  }

  /** Moves to another house: its yard, its snow, and all that stands in it. The car stays. */
  move(state: GameState, data: GameData): void {
    const { solid, lit, glows, wire, flags } = this.#yard;
    flags?.dispose();
    wire?.material.dispose();
    for (const old of [solid, lit, glows, ...(wire ? [wire] : [])]) {
      old.removeFromParent();
      old.geometry.dispose();
    }
    (lit.material as THREE.Material).dispose();
    (glows.material as THREE.Material).dispose();
    this.#settle(data);
    this.#yard = this.#build(data);
    this.#jobAt = data;
    this.#car.group.visible = !data.yard.noCar;
    this.#snow.dispose();
    this.#snow = this.#cover(state.snow, data);
    this.#scene.add(this.#snow.group);
    // Its colours come with the storm, so put them on again.
    this.#storm = null;
    this.#dress(state.snow.storm);
    this.#shadowDue = true;
    this.resize(this.#size.w, this.#size.h, this.#ratio);
  }

  /**
   * Into the store, or back out to the yard with null. The room's built the first time they go, and kept.
   * `left` is what's still on its wall.
   */
  visit(shopper: Shopper | null, left: readonly WareId[] = []): void {
    if (shopper && !this.#inside) {
      this.#store ??= new StoreView(this.#data, this.#renderer, this.#noise, this.#tier);
      this.#store.open(left);
    }
    // Each place keeps its own shadows, and either may have changed while they were away.
    if (!shopper !== !this.#inside) this.#shadowDue = true;
    this.#inside = shopper && { shopper, left };
  }

  /** One frame in the store. The yard stays as they left it. */
  #indoors(store: StoreView, dt: number, draw: boolean): void {
    const { shopper, left } = this.#inside as Visit;
    if (store.update(shopper, left, dt, this.#camera)) this.#shadowDue = true;
    this.#frame++;
    if (this.#shadowDue && this.#frame % this.#tier.shadowEvery === 0) {
      this.#renderer.shadowMap.needsUpdate = true;
      this.#shadowDue = false;
    }
    if (draw) this.#renderer.render(store.scene, this.#camera);
  }

  /** Where the room for a name is on the screen, while the clipboard is up (px). */
  signAt(): Spot | null {
    const { board } = this.#held;
    if (!board.group.visible) return null;
    const [a, b] = board.signAt().map((v) => v.project(this.#camera)) as [
      THREE.Vector3,
      THREE.Vector3,
    ];
    const { w, h } = this.#size;
    return {
      x: ((a.x + 1) / 2) * w,
      y: ((1 - a.y) / 2) * h,
      w: ((b.x - a.x) / 2) * w,
      h: ((a.y - b.y) / 2) * h,
    };
  }

  /** What they've drawn on it with a finger, or null for none. */
  scrawl(strokes: readonly Stroke[] | null): void {
    this.#held.board.scrawl = strokes;
  }

  /** What's written on the clipboard: who the job's for, and the line at the foot of it. */
  title(title: { who: string; what: string }): void {
    this.#held.board.title = title;
  }

  /** Moves the sun on to another time of day, or to Arcade's own with none. */
  setHour(hour: Hour | undefined): void {
    if (hour === this.#hour) return;
    this.#hour = hour;
    this.#storm = null;
  }

  /** Changes the light, the sky and the snow's colours for a storm. Only when it's a new one, or a new hour. */
  #dress(storm: Storm): void {
    if (storm === this.#storm) return;
    this.#storm = storm;
    const sky = lookUnder(this.#data, storm, this.#hour);
    // The sun is where it is over the town, whichever way they're facing.
    const look = { ...sky, sun: { ...sky.sun, ...turned(this.#place, sky.sun) } };
    this.#sun.position.set(look.sun.x, look.sun.y, look.sun.z).setLength(40);
    this.#sun.color.set(look.sun.colour);
    this.#sun.intensity = look.sun.strength;
    this.#sky.color.set(look.ambient.sky);
    this.#sky.groundColor.set(look.ambient.ground);
    this.#sky.intensity = look.ambient.strength;
    this.#fog.color.set(look.fog.colour);
    // The mountains are painted for the usual light, so an hour's tint goes over them.
    const usual = new THREE.Color(lookUnder(this.#data, storm).fog.colour);
    const { r, g, b } = this.#fog.color;
    this.#hills.material.color.setRGB(r / usual.r, g / usual.g, b / usual.b);
    this.#fog.near = look.fog.nearM;
    this.#fog.far = look.fog.farM;
    const clear = (dome: THREE.Mesh): void => {
      dome.removeFromParent();
      dome.geometry.dispose();
      (dome.material as THREE.Material).dispose();
    };
    if (this.#dome) clear(this.#dome);
    this.#dome = makeSky(look, this.#noise);
    this.#scene.add(this.#dome);
    // Close-up things reflect the sky: a tiny picture of it, taken once.
    const around = new THREE.Scene();
    const inside = makeSky(look, this.#noise);
    around.add(inside);
    const taker = new THREE.PMREMGenerator(this.#renderer);
    this.#env?.dispose();
    this.#env = taker.fromScene(around, 0, 0.1, 500);
    taker.dispose();
    this.#car.setLook(look, inside);
    clear(inside);
    for (const m of this.#gear) m.envMap = this.#env.texture;
    const { depthM, packSquash } = snowUnder(this.#data, storm);
    this.#snow.setLook(look, depthM, packSquash);
    this.#chunky = look.snow.chunky;
    this.#loose.setLook(look.snow);
    const { share, size, fall } = look.flakes;
    this.#flakes.geometry.setDrawRange(0, Math.round(this.#tier.flakes * share));
    const { uniforms } = this.#flakes.material as THREE.ShaderMaterial;
    (uniforms['uSize'] as THREE.IUniform<number>).value = size;
    this.#fall = fall;
    this.#shadowDue = true;
  }

  /** Snow thrown off by the work, as this storm's snow does it: dry powder hangs, wet snow drops. */
  #puff(b: Burst): void {
    const { mist, crumbs, crumbSize } = (this.#storm as Storm).air;
    const many = b.n * (b.mist ? mist : crumbs);
    const n = Math.floor(many) + (Math.random() < many % 1 ? 1 : 0);
    if (n > 0) this.#particles.burst({ ...b, n, size: b.mist ? b.size : b.size * crumbSize });
  }

  get pixelRatio(): number {
    return this.#ratio;
  }

  /** Triangles and draw calls in the last frame, for tuning. */
  get cost(): { triangles: number; calls: number } {
    const { triangles, calls } = this.#renderer.info.render;
    return { triangles, calls };
  }

  /** Fits the canvas to its host, with the pixel ratio capped for cheap phones. */
  resize(width: number, height: number, ratio: number): void {
    const w = Math.max(1, width);
    const h = Math.max(1, height);
    this.#size = { w, h };
    this.#ratio = Math.min(ratio, this.#tier.maxPixelRatio);
    this.#renderer.setPixelRatio(this.#ratio);
    this.#renderer.setSize(w, h, false);
    this.#camera.aspect = w / h;
    this.#camera.fov = fovFor(w, h, this.#data);
    this.#camera.updateProjectionMatrix();
    this.#upright = h >= w;
    const pxPerM = (h * this.#ratio) / 2 / Math.tan((this.#camera.fov * Math.PI) / 360);
    this.#particles.setScale(pxPerM);
    for (const p of [this.#flakes, this.#yard.glows, ...this.#town.glows]) {
      ((p.material as THREE.ShaderMaterial).uniforms['uScale'] as THREE.IUniform<number>).value =
        pxPerM;
    }
  }

  /** Draws a little softer when frames come slowly, and never below the floor in the data. */
  soften(): boolean {
    const next = Math.max(this.#data.look.minPixelRatio, this.#ratio * 0.85);
    if (next >= this.#ratio) return false;
    this.resize(this.#size.w, this.#size.h, next);
    return true;
  }

  /** Turns what just happened into flying snow. */
  react(events: readonly GameEvent[]): void {
    for (const e of events) {
      switch (e.type) {
        // Shut in by something, so they get shown what.
        case 'shut':
          this.#lit.show();
          break;
        case 'cut': {
          if (Math.random() < 0.55) {
            this.#puff({
              at: e,
              n: 1 + Math.round(Math.random() * 2),
              dir: { x: 0, y: 1.3, z: 0 },
              spread: 0.7,
              size: 0.028,
              life: 0.45,
            });
          }
          if (Math.random() < 0.16)
            this.#puff({
              at: e,
              n: 1,
              spread: 0.3,
              size: 0.16,
              life: 0.7,
              mist: 1,
              alpha: 0.35,
            });
          // A packed pile comes up in chunks.
          this.#loose.scoop(e, this.#chunky);
          break;
        }
        case 'rim':
          this.#loose.rimGoes(e, this.#chunky);
          this.#puff({
            at: e,
            n: 3,
            dir: { x: e.dir.x * 0.5, y: 0.25, z: e.dir.z * 0.5 },
            spread: 0.35,
            size: 0.018,
            life: 0.45,
          });
          break;
        case 'sweep': {
          // Powder kicked up ahead of the bristles, and crumbs off whatever's riding there.
          const much = Math.min(1, e.volume * 900);
          if (Math.random() < 0.15 + much * 0.5) {
            const go = 0.5 + Math.min(1.6, e.speed);
            const dir = { x: e.dir.x * go, y: 0.55 + e.dir.y * go, z: e.dir.z * go };
            const at = { x: e.x + e.dir.x * 0.06, y: e.y + 0.05, z: e.z + e.dir.z * 0.06 };
            this.#puff({
              at,
              n: 1 + Math.round(much * 3),
              dir,
              spread: 0.45,
              size: 0.02,
              life: 0.45,
            });
            if (Math.random() < 0.3)
              this.#puff({
                at,
                n: 1,
                dir,
                spread: 0.3,
                size: 0.15,
                life: 0.7,
                mist: 1,
                alpha: 0.16 + 0.2 * much,
              });
          }
          break;
        }
        case 'shed': {
          // A chunk breaking off sends powder up, so you can tell it went on the far side too.
          const big = Math.min(1, e.volume / 0.008);
          this.#puff({
            at: { x: e.x, y: e.y + 0.04, z: e.z },
            n: 2 + Math.round(big * 7),
            dir: { x: 0, y: 0.1 + big * 1.1, z: 0 },
            spread: 0.4,
            size: 0.022,
            life: 0.7,
          });
          if (big > 0.2)
            this.#puff({
              at: { x: e.x, y: e.y + 0.1, z: e.z },
              n: 1 + Math.round(big),
              dir: { x: 0, y: 0.35 + big * 0.4, z: 0 },
              spread: 0.3,
              size: 0.2 + big * 0.16,
              life: 0.9,
              mist: 1,
              alpha: 0.2 + 0.2 * big,
            });
          break;
        }
        case 'step':
          this.#puff({
            at: e,
            n: e.deep > 0.06 ? 4 : 1,
            dir: { x: 0, y: 0.9, z: 0 },
            spread: 0.5,
            size: 0.02,
            life: 0.35,
          });
          break;
        case 'gather':
          this.#puff({
            at: e,
            n: 7,
            dir: { x: 0, y: 1.2, z: 0 },
            spread: 0.5,
            size: 0.022,
            life: 0.4,
          });
          break;
        case 'chop': {
          // Shards jump off it, more of them when a whole plate goes.
          const n = (e.steel ? 12 : 6) + Math.min(6, e.cracked);
          this.#particles.burst({
            at: e,
            n,
            dir: { x: 0, y: e.steel ? 1.7 : 1.1, z: 0 },
            spread: 1.2,
            size: e.steel ? 0.022 : 0.014,
            life: 0.45,
          });
          break;
        }
        case 'wiggle':
          this.#particles.burst({
            at: { x: e.x, y: e.y + 0.03, z: e.z },
            n: 2 + Math.round(e.loose * 2),
            dir: { x: 0, y: 0.8 + e.loose * 0.5, z: 0 },
            spread: 0.8,
            size: 0.012,
            life: 0.35,
          });
          break;
        case 'pry':
          this.#particles.burst({
            at: { x: e.x, y: e.y + 0.05, z: e.z },
            n: 6 + Math.round(e.w * 22),
            dir: { x: 0, y: 1.5, z: 0 },
            spread: 1.1,
            size: 0.018,
            life: 0.45,
          });
          break;
        case 'clunk':
          this.#particles.burst({
            at: { x: e.x, y: e.y + 0.03, z: e.z },
            n: 3,
            dir: { x: 0, y: 0.8, z: 0 },
            spread: 0.6,
            size: 0.012,
            life: 0.3,
          });
          break;
        case 'salt': {
          // A spray of grains from the shaker down to the ground.
          const from = this.#held.spout();
          const s = 0.34;
          this.#particles.burst({
            at: from,
            n: 3,
            dir: { x: (e.x - from.x) / s, y: 1.2, z: (e.z - from.z) / s },
            spread: 0.75,
            size: 0.013,
            life: 0.42,
          });
          break;
        }
        case 'soak':
          this.#particles.burst({
            at: e,
            n: 5,
            dir: { x: 0, y: 0.9, z: 0 },
            spread: 0.6,
            size: 0.022,
            life: 0.35,
          });
          break;
        case 'stab':
          this.#puff({
            at: e,
            n: 9,
            dir: { x: 0, y: 1.2, z: 0 },
            spread: 0.8,
            size: 0.022,
            life: 0.45,
          });
          break;
        case 'swept': {
          // The gust: scraps and powder running up the walk ahead of it.
          for (let i = 0; i < 3; i++) {
            const off = (Math.random() - 0.5) * e.w;
            const side = (Math.random() - 0.5) * 1.6;
            const at = { x: e.x - e.dir.z * off, y: e.y + 0.07, z: e.z + e.dir.x * off };
            const dir = {
              x: e.dir.x * 2.4 - e.dir.z * side,
              y: 1.1,
              z: e.dir.z * 2.4 + e.dir.x * side,
            };
            this.#puff({ at, n: 2, dir, spread: 0.7, size: 0.022, life: 0.7 });
            if (i === 0)
              this.#puff({
                at,
                n: 1,
                dir,
                spread: 0.4,
                size: 0.17,
                life: 0.9,
                mist: 1,
                alpha: 0.32,
              });
          }
          break;
        }
        case 'toss': {
          // The load leaves as chunks (the rules throw those) in a cloud of loose powder.
          const at = this.#held.heapAt();
          const way = this.#camera.getWorldDirection(new THREE.Vector3());
          const go = 1 - e.gentle * 0.8;
          const dir = { x: way.x * 2.6 * go, y: 1.9 * go, z: way.z * 2.6 * go };
          const many = Math.round(10 + e.volume * 500);
          this.#puff({ at, n: many, dir, spread: 1, size: 0.026, life: 0.6 });
          this.#puff({
            at,
            n: 5,
            dir,
            spread: 0.6,
            size: 0.2,
            life: 0.7,
            mist: 1,
            alpha: 0.3,
          });
          break;
        }
        case 'dump': {
          // It slides off low and to the side, with only a little powder.
          const at = this.#held.heapAt();
          const way = this.#camera.getWorldDirection(new THREE.Vector3()).setY(0).normalize();
          const dir = { x: -way.z * e.side * 1.3, y: 0.5, z: way.x * e.side * 1.3 };
          this.#puff({ at, n: 12, dir, spread: 0.7, size: 0.026, life: 0.5 });
          this.#puff({ at, n: 3, dir, spread: 0.5, size: 0.17, life: 0.6, mist: 1, alpha: 0.26 });
          break;
        }
        case 'throw': {
          const at = this.#held.palm();
          this.#puff({ at, n: 4, spread: 0.7, size: 0.012, life: 0.35 });
          break;
        }
        case 'land':
          this.#puff({
            at: e,
            n: 8,
            dir: { x: 0, y: 1.1, z: 0 },
            spread: 0.9,
            size: 0.032,
            life: 0.5,
          });
          this.#puff({
            at: e,
            n: 3,
            dir: { x: 0, y: 0.4, z: 0 },
            spread: 0.8,
            size: 0.22,
            life: 0.9,
            mist: 1,
            alpha: 0.38,
          });
          break;
        case 'splat': {
          const n = Math.round(12 + e.power * 16);
          const out = 1 + e.power * 1.6;
          this.#puff({
            at: e,
            n,
            dir: { x: e.nx * out, y: e.ny * out + 0.8, z: e.nz * out },
            spread: 1.1 + e.power,
            size: 0.03,
            life: 0.55,
          });
          this.#puff({
            at: e,
            n: 5,
            dir: { x: e.nx, y: e.ny + 0.2, z: e.nz },
            spread: 0.8,
            size: 0.2,
            life: 0.8,
            mist: 1,
            alpha: 0.5,
          });
          // On the car, it joins the snow you can brush off.
          if (e.on !== 'snow' && e.on !== 'car') this.#stick(e);
          break;
        }
        case 'headOff':
        case 'crumble':
          this.#puff({
            at: e,
            n: 46,
            dir: { x: 0, y: 1.8, z: 0 },
            spread: 2.1,
            size: 0.045,
            life: 0.75,
          });
          this.#puff({
            at: e,
            n: 12,
            dir: { x: 0, y: 0.5, z: 0 },
            spread: 1.4,
            size: 0.36,
            life: 1.1,
            mist: 1,
            alpha: 0.5,
          });
          this.#unstick(e.type === 'headOff' ? ['head', 'hat'] : ['head', 'hat', 'middle']);
          break;
        case 'rebuilt':
          this.#unstick(['head', 'hat', 'middle', 'base']);
          break;
        default:
          break;
      }
    }
  }

  /** A flattened blob of snow left on whatever the ball hit. */
  #stick(e: Extract<GameEvent, { type: 'splat' }>): void {
    const i = this.#nextSplat;
    this.#nextSplat = (i + 1) % MAX_SPLATS;
    this.#splatParts[i] = e.part;
    const n = new THREE.Vector3(e.nx, e.ny, e.nz);
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n);
    q.multiply(
      new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), Math.random() * 6),
    );
    const s = e.size * (1.25 + e.power * 0.5);
    const at = new THREE.Vector3(e.x, e.y, e.z).addScaledVector(n, -e.size * 0.75);
    this.#splats.setMatrixAt(
      i,
      new THREE.Matrix4().compose(at, q, new THREE.Vector3(s, s, s * 0.42)),
    );
    this.#splats.count = Math.max(this.#splats.count, i + 1);
    this.#splats.instanceMatrix.needsUpdate = true;
  }

  #unstick(parts: string[]): void {
    const none = new THREE.Matrix4().makeScale(0, 0, 0);
    this.#splatParts.forEach((p, i) => {
      if (p && parts.includes(p)) this.#splats.setMatrixAt(i, none);
    });
    this.#splats.instanceMatrix.needsUpdate = true;
  }

  /** One frame. `draw` false moves everything on without painting it, for the tools that take pictures. */
  render(state: GameState, dt: number, draw = true): void {
    if (this.#store && this.#inside) {
      this.#indoors(this.#store, dt, draw);
      return;
    }
    const p = state.player;
    this.#time += dt;
    const cam = this.#camera;
    const eye = eyeOf(state, this.#data);
    const speed = Math.hypot(p.vx, p.vz);
    const step = Math.sin(this.#time * 10.5) * Math.min(1, speed / 4) * 0.012;
    // The body moves with the work. It shifts the eyes a little and never where they're aimed.
    this.#held.update(state, dt, this.#upright, (cam.fov * Math.PI) / 360);
    const { lean } = this.#held;
    const ahead = { x: Math.sin(p.yaw), z: -Math.cos(p.yaw) };
    cam.position.set(
      eye.x - ahead.z * lean.x - ahead.x * lean.z,
      eye.y + step + lean.y,
      eye.z + ahead.x * lean.x - ahead.z * lean.z,
    );
    cam.rotation.set(p.pitch + lean.pitch, -p.yaw, lean.roll, 'YXZ');
    cam.updateMatrixWorld();

    this.#dress(state.snow.storm);
    const { pusher } = this.#data.tools.shovels;
    const went = this.#ride.update(state, pusher.bladeW);
    this.#loose.update(state, went, pusher.bladeW, this.#chunky, dt);
    if (this.#snow.update()) this.#shadowDue = true;
    if (this.#snowman.update(state, dt)) this.#shadowDue = true;
    if (this.#snow.setEye(cam.position)) this.#shadowDue = true;
    this.#car.setEye(cam.position);
    if (this.#car.update(dt)) this.#shadowDue = true;
    const spot = p.board ? null : workSpot(state, this.#data);
    this.#spotOn += ((spot ? 1 : 0) - this.#spotOn) * (1 - Math.exp(-14 * dt));
    this.#snow.setSpot(spot, this.#spotOn * (p.act.kind === 'dig' ? 0.35 : 0.8));

    const { job } = state;
    this.#lit.update(p.board, job.done, dt);
    const { on } = this.#lit;
    this.#snow.light(on > 0 ? leftAreas(state, this.#jobAt) : [], on);
    this.#car.light(job.lines.some((l) => l.id === 'car') ? on : 0);

    this.#placeShovels(state);
    this.#placeBodies(state);
    this.#air(dt, cam);
    this.#yard.flags?.update(dt);
    this.#town.update(dt);
    this.#particles.update(dt);
    const flakes = (this.#flakes.material as THREE.ShaderMaterial).uniforms;
    this.#drift += dt * this.#fall;
    (flakes['uTime'] as THREE.IUniform<number>).value = this.#drift;
    (flakes['uEye'] as THREE.IUniform<THREE.Vector3>).value.copy(cam.position);

    this.#frame++;
    if (this.#shadowDue && this.#frame % this.#tier.shadowEvery === 0) {
      this.#renderer.shadowMap.needsUpdate = true;
      this.#shadowDue = false;
    }
    if (draw) this.#renderer.render(this.#scene, cam);
  }

  /** A still from anywhere, with nobody in it. For the pictures on the job cards (tools/cards). */
  still(state: GameState, from: THREE.Vector3Like, to: THREE.Vector3Like, fovDeg: number): void {
    const cam = this.#camera;
    this.render(state, 0, false);
    cam.position.copy(from);
    cam.lookAt(to.x, to.y, to.z);
    cam.fov = fovDeg;
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
    this.#snow.setEye(cam.position);
    this.#car.setEye(cam.position);
    this.#snow.setSpot(null, 0);
    const mine = [this.#held.group, this.#flakes, this.#particles.points];
    for (const m of mine) m.visible = false;
    this.#renderer.shadowMap.needsUpdate = true;
    this.#renderer.render(this.#scene, cam);
    for (const m of mine) m.visible = true;
    this.resize(this.#size.w, this.#size.h, this.#ratio);
  }

  #placeShovels(state: GameState): void {
    const key = state.shovels.map((s) => `${String(s.held)}${s.x}${s.z}`).join();
    if (key === this.#heldKey) return;
    this.#heldKey = key;
    this.#shadowDue = true;
    for (const { id, mesh } of this.#shovels) {
      const s = state.shovels.find((v) => v.id === id);
      if (!s) continue;
      mesh.visible = !s.held;
      // Stood on its edge in the snow, leaning back a little.
      mesh.position.set(s.x, s.y - 0.2, s.z);
      mesh.rotation.set(-1.02, -s.yaw + Math.PI, 0.07, 'YXZ');
    }
  }

  #placeBodies(state: GameState): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    let balls = 0;
    let clumps = 0;
    for (const b of state.bodies) {
      const ball = b.kind === 'ball';
      if (!ball && b.kind !== 'clump') continue;
      if (ball ? balls >= MAX_BALLS : clumps > MAX_CLUMPS - PIECES) continue;
      const spin = b.ageS * 9 + b.id;
      m.compose(
        new THREE.Vector3(b.x, b.y, b.z),
        q.setFromEuler(e.set(spin, spin * 0.7, b.id)),
        new THREE.Vector3(b.r, b.r, b.r),
      );
      if (ball) this.#balls.setMatrixAt(balls++, m);
      else {
        // Loose snow breaks up as it flies: a big piece and some smaller ones drifting off it.
        // A crumb is just a crumb.
        const n = b.r < 0.034 ? 2 : PIECES;
        const tint = heapColour(b.wet, b.broken);
        for (let i = 0; i < n; i++) {
          const a = b.id * 2.4 + i * 1.9;
          const apart = b.r * (i === 0 ? 0 : 0.9 + b.ageS * 2.6);
          const size = b.r * (i === 0 ? 0.85 : 0.22 + 0.45 * Math.sin(a * 3.7) ** 2);
          m.compose(
            new THREE.Vector3(
              b.x + Math.cos(a) * apart,
              b.y + Math.sin(a * 1.7) * apart * 0.8,
              b.z + Math.sin(a) * apart,
            ),
            q.setFromEuler(e.set(spin + a, a, b.id)),
            new THREE.Vector3(size * 1.15, size * (0.4 + 0.3 * Math.sin(a) ** 2), size * 0.8),
          );
          this.#clumps.setColorAt(clumps, tint);
          this.#clumps.setMatrixAt(clumps++, m);
        }
      }
      if (ball && b.power > 0.3 && Math.random() < 0.5) {
        this.#particles.burst({ at: b, n: 1, spread: 0.12, size: 0.02, life: 0.3 });
      }
    }
    this.#balls.count = balls;
    this.#clumps.count = clumps;
    this.#balls.instanceMatrix.needsUpdate = true;
    this.#clumps.instanceMatrix.needsUpdate = true;
    if (this.#clumps.instanceColor) this.#clumps.instanceColor.needsUpdate = true;
  }

  /** Breath in the cold, and smoke from the chimney. */
  #air(dt: number, cam: THREE.PerspectiveCamera): void {
    this.#breath -= dt;
    if (this.#breath < 0) {
      this.#breath = 3.6;
      const f = new THREE.Vector3(0, -0.14, -0.42).applyMatrix4(cam.matrixWorld);
      const d = new THREE.Vector3(0, -0.12, -0.5).applyQuaternion(cam.quaternion);
      this.#particles.burst({
        at: f,
        n: 7,
        dir: d,
        spread: 0.06,
        size: 0.07,
        life: 1.1,
        mist: 1,
        alpha: 0.1,
      });
    }
    this.#smoke -= dt;
    if (this.#smoke < 0) {
      this.#smoke = 0.42;
      const wind = (this.#windHere().headingDeg * Math.PI) / 180;
      this.#particles.burst({
        at: this.#yard.chimney,
        n: 1,
        dir: { x: Math.cos(wind) * 0.9, y: 2.6, z: Math.sin(wind) * 0.9 },
        spread: 0.15,
        size: 0.75,
        life: 4.2,
        mist: 1,
        alpha: 0.34,
      });
    }
  }
}
