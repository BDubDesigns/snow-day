import * as THREE from 'three';
import { eyeOf, workSpot } from '../core/aim';
import { aloft } from '../core/hop';
import { jobOn, leftAreas } from '../core/job';
import type { Friend } from '../coop/friend';
import type { Done } from '../coop/talk';
import type { GameEvent } from '../core/events';
import type { GameState, Player } from '../core/state';
import { type Motor, rideOf } from '../core/drive';
import { newPlow, type Plow } from '../core/plow';
import type { Shopper } from '../core/store';
import { type Inside, insideOf, storeIn } from '../core/storeDoor';
import type { Out } from './coachView';
import { inHand } from '../core/belt';
import { houseIn } from '../core/house';
import type { Crossed } from '../core/roam';
import { lookUnder, snowUnder } from '../core/storm';
import { lotAt, toTown, turned, toYard } from '../core/town';
import { shutBy, type Unplowed } from '../core/townSnow';
import type {
  GameData,
  House,
  Look,
  Porch,
  ShovelId,
  SkyHour,
  Storm,
  Tier,
  VehicleId,
  WareId,
} from '../data';
import type { Stroke } from './clipboard/pencil';
import type { Spot } from './clipboard/scrawl';
import { asGear, gearMaterial, SNOW } from './gear/material';
import { heapColour } from './gear/heap';
import { Lit } from './leftover';
import { shovelGeometry } from './gear/shovel';
import { Driving } from './driving';
import type { Title } from './clipboard/board';
import { Held } from './held';
import { HouseLine } from './houseLine';
import { onFront, wearsPlow } from '../core/plow';
import { chuteAt, mouthAt } from '../core/thrower';
import { GearForSale } from './gearForSale';
import { TrunkView } from './leaving/trunkView';
import { ThrowerView } from './throwerView';
import { ParkSpot } from './parkSpot';
import { PlowView } from './plowView';
import { RideShade } from './rideShade';
import { Mirror } from './mirror';
import { clodBlock, noiseTexture } from './noise';
import { Clods } from './clods';
import { FriendView } from './coop/friendView';
import { NeighborView } from './people/neighborView';
import { HelpedView } from './helped/helpedView';
import { LeavingView } from './leaving/leavingView';
import { type Leaving, leaversOn } from '../core/leaving';
import { Thrown } from './thrown';
import { type Burst, fallingSnow, NO_ROOF, Particles } from './particles';
import { PlowSpray } from './plowSpray';
import { BlowerPlume, type Jet } from './blowerPlume';
import { spoutOf } from '../core/blower';
import { Tumblers } from './tumblers';
import { propMaterial, TOWN_FRAME, type Walls } from './propKit';
import { dressSky, makeSky, type Sky } from './sky';
import { lumpyBall } from './snowmanView';
import { type AtHome, GarageView } from './garage/garageView';
import { Bedside, type Morning } from './opening/bedside';
import type { Alarm } from '../core/alarm';
import type { Tv } from '../core/tv';
import { LivingRoom } from './news/livingRoom';
import type { Uses } from './store/readying';
import { FarShade } from '../quality/farShade';
import { Finish } from '../quality/finish';
import { Sender } from '../quality/sender';
import { PatchShade } from '../quality/patchShade';
import type { Went } from './hitchLog';
import { Tempo } from '../quality/tempo';
import { leaveStill } from '../quality/still';
import { FINELY, snowDetail } from './snowDetail';
import { StoreView } from './store/storeView';
import { THICK } from './storeFront';
import { GroundView } from './groundView';
import { HAZE } from './haze';
import { Hills } from './hills';
import { ToysView } from './toysView';
import { townFrame, TownView } from './townView';
import { Tracks } from './tracks';
import type { Vista } from './vista';
import { type Kit, type Lies, YardView } from './yardView';

leaveStill();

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

/** Who's in the store, and what it still has for them. Or who's in their own garage, and what's where in there. */
type Visit =
  { in: 'store'; shopper: Shopper; left: readonly WareId[] } | { in: 'home'; home: AtHome };

/** What a step can be about that's out in the world: the board in the garage, the store's doors, or what they drive. */
export type Seeks = 'board' | 'doors' | 'ride' | 'spot';

/** A yard this near (m from the edge of its ground) is drawn close up, and nearer still so is snow they've dug. */
const CLOSE_M = 10;

/** How long a stove smokes thickly after it's lit (s). */
const LIT_S = 60;
const FINE_M = 4;
/** From this far off its own snow is there, in big squares, in place of the town's (m). */
const LAID_M = 45;
/** They're this far off the ground of the one they were last in before it's drawn any simpler (m). */
const OFF_M = 3;
/** How far out over the walk the store's roof comes (m). */
const PORCH_M = 2.5;
/** And how far the garage's does at home (m). */
const EAVES_M = 0.45;
/** How wide the view is from the pillow (degrees). */
const BED_DEG = 40;
/** How many times a second the shadows are drawn again while snow's only melting. */
const MELT_HZ = 6;
/** How far the shadows go at a time in the car (m). */
const DRIVE_SHADE_M = 6;
/** The shadows cover this much ground either side of them (m), and move along in steps, so they don't shimmer. */
const SHADE = { x: 16.5, z: 13.5, insideM: 9, stepM: 2 };

/** What draws something, as three.js has it. */
interface Asked {
  isReady: () => boolean;
  getUniforms: () => unknown;
  getAttributes: () => unknown;
}

interface Flat {
  x: number;
  z: number;
}

/** Draws the game. It reads the state and never changes it. */
export class GameView {
  readonly #data: GameData;
  readonly #renderer: THREE.WebGLRenderer;
  readonly #scene = new THREE.Scene();
  readonly #camera = new THREE.PerspectiveCamera(70, 1, 0.05, 400);
  /** The yards that have been drawn so far, and the one they're in. Everything's drawn in that one's metres. */
  readonly #yards = new Map<House['id'], YardView>();
  readonly #kit: Kit;
  #at: YardView;
  /** The other yards whose snow is down, and ready to be seen. */
  readonly #laid = new Set<House['id']>();
  readonly #compiled = new Set<House['id']>();
  readonly #town: TownView;
  #ground: GroundView;
  /** The ground with its roads plowed, and with last night's snow still on some or all, made when that's wanted. */
  readonly #grounds = new Map<Unplowed, GroundView>();
  #plow: PlowView | null = null;
  #thrower: ThrowerView | null = null;
  #sale: GearForSale | null = null;
  #trunk: TrunkView | null = null;
  readonly #tracks = new Tracks();
  /** Their own car, made the first time there is one. */
  #driving: Driving | null = null;
  /** How wide the view is on foot (degrees). In the car it widens with speed. */
  #fov = 70;
  /** What's over the town rather than in it, which only turns: the sky and the mountains. */
  readonly #over = new THREE.Group();
  readonly #held: Held;
  /** The other player, made the first time there is one. */
  #company: Player | null = null;
  #friend: FriendView | null = null;
  /** Whoever's out on their porch. */
  readonly #neighbors: NeighborView[];
  /** What's different in town for what they've done in it. */
  readonly #helped: HelpedView;
  /** Whoever's snowed in, or on their way. */
  readonly #leaving: LeavingView;
  /** Where they are with nobody out in the town. */
  readonly #snowedIn: readonly Leaving[];
  /** They've been got ready to draw, so the first sight of them holds nothing up. */
  #met = false;
  readonly #particles: Particles;
  readonly #spray: PlowSpray;
  readonly #toys: ToysView;
  /** What comes out of their snowblower, the other player's, and the big one on the truck. */
  readonly #plumes: readonly [mine: BlowerPlume, theirs: BlowerPlume, truck: BlowerPlume];
  /** Lumps off a plow, where the machine's good for them. */
  #tumblers: Tumblers | null = null;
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
  /** Where a stove's only just been lit, and how much longer that has to get going (s). */
  #stove = { house: '', s: 0 };
  #spotOn = 0;
  readonly #lit: Lit;
  #shadowDue = true;
  readonly #tempo = new Tempo();
  /** Where nothing but snow has moved, so that only the shadows there are due. */
  readonly #patches: PatchShade;
  /** How long since the shadows were last drawn (s). */
  #shadeS = Infinity;
  /** How long since anything was dug, pushed or thrown (s). */
  #calmS = 0;
  #heldKey = '';
  #tier: Tier;
  /** The one that's coming, once what's extra in the old one has faded. */
  #nextTier: Tier | null = null;
  readonly #finish: Finish;
  readonly #farShade = new FarShade();
  /** Whether edges are smoothed as they're painted on the screen itself. That's settled for good at the start. */
  readonly #smooth: boolean;
  /** How much of what's extra in this level shows, and how much of it ought to, 0 to 1. */
  #extra = 1;
  #extraTo = 1;
  /** Yards whose snow is yet to be drawn the way this level has it. */
  readonly #restep = new Set<YardView>();
  /** The next frame's to be timed, and how long the last one like that took (ms). */
  #timing = false;
  #tookMs = 0;
  readonly #noise: THREE.Texture;
  readonly #clods = clodBlock();
  readonly #loose: Clods;
  readonly #thrown: Thrown;
  /** How much this storm's snow breaks into clods. */
  #chunky = 1;
  readonly #prop: THREE.MeshLambertMaterial;
  /** For houses whose walls have a shape to them, made the first time one's needed. */
  readonly #walls = new Map<Walls, THREE.MeshLambertMaterial>();
  #store: StoreView | null = null;
  #garage: GarageView | null = null;
  #inside: Visit | null = null;
  /** Theirs again, out in the yard's metres, for what they see of the lot from in the store. */
  readonly #eyes = new THREE.PerspectiveCamera();
  /** From the store's own metres to the yard's, or the garage's, while they're in there. */
  readonly #fromStore = new THREE.Matrix4();
  readonly #sun: THREE.DirectionalLight;
  readonly #sky: THREE.HemisphereLight;
  readonly #fog: THREE.Fog;
  readonly #hills: Hills;
  readonly #gear: readonly [glove: THREE.MeshStandardMaterial, cloth: THREE.MeshStandardMaterial];
  readonly #dome: Sky;
  #storm: Storm | null = null;
  /** How it looks under that, with the sun where it is over the town. */
  #look: Look;
  /** The time of day in Career. Arcade hasn't one. */
  #hour: SkyHour | undefined;
  #fall = 1;
  #drift = 0;
  #ratio = 1;
  #full = 1;
  #next: number | null = null;
  #size = { w: 1, h: 1 };
  /** What the screen itself has (dots to a CSS pixel). */
  #dpr = 1;
  #knocked: number | null = null;

  constructor(
    canvas: HTMLCanvasElement,
    data: GameData,
    state: GameState,
    tier: Tier,
    context?: WebGL2RenderingContext,
    /** The first thing it's to show, if that isn't what they'd see themselves. */
    from: Vista | null = null,
  ) {
    this.#data = data;
    this.#vista = from;
    this.#tier = tier;
    this.#smooth = tier.antialias;
    snowDetail.set(tier.snow);
    const { look, graphics } = data;
    const most = (of: (t: Tier) => number): number =>
      Math.max(...graphics.levels.map((l) => of(l.tier)), of(tier));
    this.#look = look;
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
    this.#finish = new Finish(r);
    const { puffs, powder, puffPx } = tier.plow;
    this.#particles = new Particles(
      puffs,
      noise,
      puffPx,
      most((t) => t.plow.puffs),
    );
    this.#spray = new PlowSpray(data, powder);
    const plume = (): BlowerPlume => new BlowerPlume(data.throwing.gravity, powder);
    this.#plumes = [plume(), plume(), plume()];
    const prop = propMaterial(noise);
    const scene = this.#scene;
    this.#fog = new THREE.Fog(look.fog.colour, look.fog.nearM, look.fog.farM);
    scene.fog = this.#fog;

    const sun = new THREE.DirectionalLight(look.sun.colour, look.sun.strength);
    sun.castShadow = true;
    // It's asked for, so the far ones can be drawn without it.
    sun.shadow.autoUpdate = false;
    Object.assign(sun.shadow.camera, {
      left: -SHADE.x,
      right: SHADE.x,
      top: SHADE.z,
      bottom: -SHADE.z,
      near: 8,
      far: 72,
    });
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    this.#sun = sun;
    this.#patches = new PatchShade(sun);
    this.#sky = new THREE.HemisphereLight(
      look.ambient.sky,
      look.ambient.ground,
      look.ambient.strength,
    );
    // The sun has to come first: that's how the far shadows know which light they're for.
    scene.add(sun, sun.target, this.#sky, this.#farShade.light, this.#farShade.light.target);
    const gear = gearMaterial(noise);
    const cloth = gearMaterial(noise);
    cloth.defines = { GEAR_REST: '' };
    this.#gear = [gear, cloth];
    this.#toys = new ToysView(gear, noise, tier.toys, {
      sparks: most((t) => t.toys.sparks),
      smoke: most((t) => t.toys.smoke),
      scraps: most((t) => t.toys.scraps),
    });
    this.#prop = prop;
    this.#town = new TownView(data, tier, noise, (walls) => this.#propFor(walls));
    this.#ground = new GroundView(data, noise);
    this.#grounds.set(false, this.#ground);
    this.#hills = new Hills(noise);
    this.#dome = makeSky(noise);
    this.#over.add(this.#hills.mesh, this.#dome);
    scene.add(this.#town.group, this.#over);
    this.#town.group.add(this.#ground.group, this.#tracks.mesh);
    this.#helped = new HelpedView(data, prop);
    this.#town.group.add(this.#helped.group);
    this.#leaving = new LeavingView(data, noise, prop);
    this.#snowedIn = leaversOn(data);
    this.#town.group.add(this.#leaving.group);
    this.#neighbors = state.neighbors.map((n, i) => {
      const view = new NeighborView(data, n, data.people.onPorch[i] as Porch, gear);
      this.#town.group.add(view.group);
      return view;
    });
    this.#flakes = fallingSnow(most((t) => t.flakes));
    const kit: Kit = {
      renderer: r,
      mirror: new Mirror(r, noise),
      sender: new Sender(r, this.#tempo),
      noise,
      clods: this.#clods,
      gear,
      tier,
      prop: (walls) => this.#propFor(walls),
    };
    this.#kit = kit;
    this.#at = this.#yardOf(data);
    this.#settle();

    this.#shovels = state.shovels.flatMap(({ id }) => {
      // That one's never put down.
      if (id === 'blower') return [];
      const mesh = new THREE.Mesh(shovelGeometry(id, data), gear);
      mesh.castShadow = true;
      scene.add(mesh);
      return [{ id, mesh }];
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
    this.#thrown = new Thrown(data.look, gear);
    scene.add(this.#loose.mesh, this.#thrown.group);
    this.#balls = many(lump(1, 2, 0.07, 4), MAX_BALLS);
    this.#clumps = many(lump(1, 2, 0.46, 6), MAX_CLUMPS);
    this.#splats = many(lump(1, 2, 0.24, 8), MAX_SPLATS);

    this.#held = new Held(data, gear, cloth);
    scene.add(this.#held.group);
    scene.add(this.#particles.points, this.#flakes, this.#toys.group);
    this.#fit(tier);
    this.#lay(state);
    this.#dress(state.snow.storm);
    void this.#warm(scene);
  }

  /** How much is drawn from now on. What's extra in the old one fades out first, and in the new one fades in. */
  set tier(tier: Tier) {
    if (tier === (this.#nextTier ?? this.#tier)) return;
    this.#nextTier = tier;
    const extra = this.#tier.finish ?? this.#tier.farShade ?? this.#tier.snow === 'fine';
    // Nobody would see it go.
    if (!extra) this.#extra = 0;
  }

  /** Whether what's extra in it is kept out of sight, while it's only being tried. */
  set hidden(on: boolean) {
    this.#extraTo = on ? 0 : 1;
  }

  /** Times the next frame from start to finish, with everything in it that ever is. */
  time(): void {
    this.#timing = true;
  }

  /** How long the last one that was timed took, once the graphics chip was done with it (ms). */
  get tookMs(): number {
    return this.#tookMs;
  }

  /** Moves on whatever's fading, and changes over once it has. */
  #changeOver(dt: number): void {
    const next = this.#nextTier;
    const to = next ? 0 : this.#extraTo;
    const by = dt / this.#data.graphics.fadeS;
    this.#extra =
      to > this.#extra ? Math.min(to, this.#extra + by) : Math.max(to, this.#extra - by);
    if (next && (this.#extra === 0 || !dt)) {
      this.#nextTier = null;
      this.#extra = dt ? 0 : this.#extraTo;
      this.#tier = next;
      this.#fit(next);
      const { w, h } = this.#size;
      this.resize(w, h, this.#dpr);
    }
    this.#finish.strength = this.#farShade.strength = FINELY.value = this.#extra;
    const [yard] = this.#restep;
    if (!yard) return;
    // One a frame, since each holds it up a little.
    this.#restep.delete(yard);
    yard.restep();
    if (yard === this.#at) this.#shadowDue = true;
  }

  /** Sets up everything that goes by the level. */
  #fit(tier: Tier): void {
    const { shadow } = this.#sun;
    if (shadow.mapSize.x !== tier.shadowPx) {
      shadow.map?.dispose();
      shadow.map = null;
      shadow.mapSize.setScalar(tier.shadowPx);
    }
    shadow.radius = tier.shadowPx > 1500 ? 2 : 1.2;
    this.#farShade.look = tier.farShade;
    // Something has to smooth the edges, if the screen itself doesn't and this level would have them smooth.
    const plain = {
      samples: 4,
      nearM: 1,
      wideM: 1,
      dark: 0,
      darkInside: 0,
      spots: 4,
      handsM: 1,
      farM: 1,
    };
    this.#finish.look = tier.finish ?? (tier.antialias && !this.#smooth ? plain : null);
    snowDetail.set(tier.snow);
    const { puffs, powder, puffPx, lumps, banksShade } = tier.plow;
    this.#particles.limit(puffs, puffPx);
    this.#toys.much = tier.toys;
    for (const s of [this.#spray, ...this.#plumes]) s.much = powder;
    if (this.#tumblers?.most !== lumps) {
      this.#tumblers?.mesh.removeFromParent();
      this.#tumblers?.dispose();
      this.#tumblers = lumps ? new Tumblers(lumpyBall(1, 1, 0.42, 9), lumps) : null;
      if (this.#tumblers) {
        this.#town.group.add(this.#tumblers.mesh);
        this.#tumblers.setLook(this.#look.snow);
      }
    }
    for (const { roads } of this.#grounds.values()) if (roads) roads.shade = banksShade;
    this.#town.tier = tier;
    this.#kit.tier = tier;
    for (const it of [this.#driving, this.#thrower, this.#plow]) if (it) it.casts = tier.rideShade;
    this.#restep.clear();
    for (const yard of [this.#at, ...this.#yards.values()]) this.#restep.add(yard);
    if (this.#storm) this.#snowing();
    this.#shadowDue = true;
  }

  /** A yard close up, drawn the first time it's wanted. */
  #yardOf(data: GameData): YardView {
    const { id } = houseIn(data);
    return this.#yards.get(id) ?? this.#adds(new YardView(data, this.#kit));
  }

  /** Another yard in town, out of sight for now. */
  #adds(yard: YardView): YardView {
    yard.show(false, null);
    this.#yards.set(yard.id, yard);
    this.#town.group.add(yard.group);
    this.#scale();
    return yard;
  }

  /** Puts down the snow in the yard they're in. */
  #lay(state: GameState): void {
    this.#at.lay(state);
    this.#shadowDue = true;
  }

  /** Swaps the ground for the one with snow on those of its roads, or none. */
  #swapGround(unplowed: Unplowed): void {
    const { banksShade } = this.#tier.plow;
    const ground =
      this.#grounds.get(unplowed) ??
      new GroundView(this.#data, this.#noise, unplowed, this.#clods, banksShade);
    this.#grounds.set(unplowed, ground);
    ground.dawn();
    this.#tumblers?.clear();
    if (ground === this.#ground) return;
    this.#ground.group.removeFromParent();
    this.#ground = ground;
    this.#town.group.add(ground.group);
    if (this.#storm) ground.setLook(this.#look, snowUnder(this.#data, this.#storm));
  }

  /**
   * Gets another yard ready to be walked into, a little at a time: all that stands in it, and what its snow
   * and its car are drawn with.
   */
  *raise(data: GameData, lies: Pick<Lies, 'snow' | 'car'>): Generator {
    const yard =
      this.#yards.get(houseIn(data).id) ?? this.#adds(yield* YardView.making(data, this.#kit));
    yield;
    yield* yard.raising(lies);
    yield* this.#leaving.raising(yard.id);
    if (this.#compiled.has(yard.id)) return;
    // Whatever draws it is made ready now, or the first sight of it would hold everything up.
    const drawn = { ready: false };
    void this.#warm(yard.group).then(() => {
      drawn.ready = true;
    });
    while (!drawn.ready) yield 'wait';
    yield* this.#ask();
    this.#compiled.add(yard.id);
  }

  readonly #asked = new WeakSet();

  /**
   * three.js asks each thing that draws what it wants to know the first time it's used, and has to stop and wait for the
   * graphics chip's answer. So that's asked now, one at a time.
   */
  *#ask(): Generator<undefined> {
    for (const p of [...(this.#renderer.info.programs ?? [])] as unknown as Asked[]) {
      if (this.#asked.has(p) || !p.isReady()) continue;
      this.#asked.add(p);
      p.getUniforms();
      p.getAttributes();
      yield;
    }
  }

  /** Sends over all that stands in the town, a little at a time. */
  *raiseTown(): Generator<'wait' | undefined> {
    yield* this.#kit.sender.send(this.#town.group);
    yield* this.#ask();
    this.townReady = true;
  }
  townReady = false;

  /**
   * Makes ready whatever draws all this, and the shadows it throws, seen or not. Left till it's first wanted, each
   * holds a frame up: the first pile they make, say, right in the middle of the work.
   */
  async #warm(group: THREE.Object3D): Promise<void> {
    const r = this.#renderer;
    const shadows = new THREE.Group();
    group.traverse((o) => {
      const shade = o instanceof THREE.Mesh ? o.customDepthMaterial : undefined;
      if (!shade || !(o instanceof THREE.Mesh)) return;
      // As three.js has it when the time comes, or it would be made all over again.
      const { side } = o.material as THREE.Material;
      shade.side = side === THREE.FrontSide ? THREE.BackSide : side;
      shadows.add(new THREE.Mesh(o.geometry as THREE.BufferGeometry, shade));
    });
    const seen = r.compileAsync(group, this.#camera, this.#scene);
    const [was, map] = [r.getRenderTarget(), new THREE.WebGLRenderTarget(1, 1)];
    r.setRenderTarget(map);
    const thrown = r.compileAsync(shadows, this.#camera, new THREE.Scene());
    r.setRenderTarget(was);
    map.dispose();
    await Promise.all([seen, thrown]);
  }

  /** The same, for what's been laid on it since. From then on it's there to be seen. */
  *spread(data: GameData, lies: Lies): Generator {
    const yard = this.#yardOf(data);
    const { packSquash } = snowUnder(this.#data, lies.snow.storm);
    yield* yard.laying(lies, this.#look, packSquash);
    this.#laid.add(yard.id);
  }

  /** A new morning, so every other yard's snow is yet to come, and nobody has plowed those roads. */
  dawn(unplowed: Unplowed = false): void {
    this.#swapGround(unplowed);
    this.#town.dawn(shutBy(unplowed));
    this.#laid.clear();
    for (const yard of this.#yards.values()) yard.trodden = false;
    this.#tracks.clear();
    this.#driving?.dawn();
  }

  /** What solid things are drawn with. Walls with a shape to them have one of their own, made the first time. */
  #propFor(walls: Walls | undefined): THREE.MeshLambertMaterial {
    if (!walls) return this.#prop;
    const own = this.#walls.get(walls) ?? propMaterial(this.#noise, { walls });
    this.#walls.set(walls, own);
    return own;
  }

  /** Turns the town, and all that's over it, so the yard they're in is where that yard always is. */
  #settle(): void {
    this.#farShade.afresh();
    const { place, id } = this.#at;
    this.#town.move(id);
    // A job can be picked from in the garage, and that turns the town outside. The room has to stay where it stands in it.
    if (this.#inside) this.#lookOut(this.#inside.in);
    TOWN_FRAME.value.copy(townFrame(place));
    const turn = -Math.atan2(place.faces.x, place.faces.z);
    this.#over.rotation.y = turn;
    for (const m of this.#gear) m.envMapRotation.y = turn;
    this.#driving?.turn(turn);
    for (const { car, place: p } of this.#yards.values())
      car?.turn(turn + Math.atan2(p.faces.x, p.faces.z));
    this.#aimSun();
    this.#shadowDue = true;
  }

  /** The sun is where it is over the town, whichever way they're facing. Its shadows go along with them. */
  #aimSun(): void {
    const { target, position } = this.#sun;
    const { x, z } = turned(this.#at.place, this.#look.sun);
    position.set(x, this.#look.sun.y, z).setLength(40).add(target.position);
  }

  /** Keeps the shadows where they are. Within a yard they cover all of it. */
  #shade({ x, z }: { x: number; z: number }, stepM: number): void {
    const off = (v: number): number => {
      const past = v - Math.min(SHADE.insideM, Math.max(-SHADE.insideM, v));
      return Math.round(past / stepM) * stepM;
    };
    const { position } = this.#sun.target;
    const [to, down] = [off(x), off(z)];
    if (position.x === to && position.z === down) return;
    position.set(to, 0, down);
    this.#aimSun();
    this.#shadowDue = true;
  }

  /**
   * Shows each yard as finely as it's worth from here, and the town's own snow and houses wherever it isn't. With
   * nobody there, only the ones that are `near` are close up.
   */
  #sight(eye: THREE.Vector3, near: readonly string[] | null = null): void {
    const at = toTown(this.#at.place, eye);
    // There's no use in drawing what the haze hides.
    const seenM = Math.min(this.#data.town.seenM, this.#fog.far);
    this.#ground.setEye(new THREE.Vector3(at.x, eye.y, at.z), seenM);
    for (const yard of this.#yards.values()) {
      const there = toYard(yard.place, at);
      const off = yard.outside(there);
      const mine = yard === this.#at;
      const laid = mine || this.#laid.has(yard.id);
      const { props, snow } = yard.shown;
      // It takes a little further to go back, so standing on the line doesn't flicker.
      const close = laid && (near ? near.includes(yard.id) : off < CLOSE_M + (props ? 2 : 0));
      const fine = near ? close : (mine || yard.trodden) && off < FINE_M + (snow ? 1 : 0);
      const how = !near && mine && off < OFF_M ? 'full' : fine ? 'near' : 'rest';
      // Its own snow has banks and drifts the town's hasn't, so it's there before anyone can tell.
      const show =
        laid && (close || (mine && !near) || yard.trodden || off < LAID_M + (snow ? 2 : 0));
      if (close !== props || (show !== snow && off < CLOSE_M)) this.#shadowDue = true;
      yard.show(close, show ? how : null, off < seenM);
      this.#town.closeUp(yard.id, close);
      this.#leaving.closeUp(yard.id, close);
      this.#ground.uncover(yard.id, show);
      const moved = yard.setEye(new THREE.Vector3(there.x, eye.y, there.z));
      if (moved && mine && !near) this.#shadowDue = true;
    }
    this.#town.seenFrom(at, seenM);
  }

  /** Moves to another house, with the snow and the car that are there now. */
  move(state: GameState, data: GameData): void {
    this.#at = this.#yardOf(data);
    this.#settle();
    this.#lay(state);
    // Its colours come with the storm, so put them on again.
    this.#storm = null;
    this.#dress(state.snow.storm);
    const { id, group } = this.#at;
    if (this.#compiled.has(id)) return;
    this.#compiled.add(id);
    void this.#warm(group);
  }

  /** Lets go of a yard they're not in, and of all it was drawn with. It can be got ready again. */
  forget(house: House['id']): void {
    const yard = this.#yards.get(house);
    if (!yard || yard === this.#at) return;
    this.#yards.delete(house);
    this.#laid.delete(house);
    this.#compiled.delete(house);
    this.#restep.delete(yard);
    this.#town.closeUp(house, false);
    this.#leaving.closeUp(house, false);
    this.#ground.uncover(house, false);
    yard.dispose();
  }

  /** They've walked into another yard. Nothing moves but what everything's measured from. */
  cross({ data }: Crossed): void {
    const was = this.#at;
    was.snow?.setSpot(null, 0);
    was.snow?.light([], 0);
    was.car?.light(0);
    was.trodden = true;
    this.#at = this.#yardOf(data);
    this.#laid.add(was.id);
    const by = townFrame(this.#at.place).invert().multiply(townFrame(was.place));
    this.#particles.move(by);
    this.#toys.move(by);
    const m = new THREE.Matrix4();
    for (let i = 0; i < this.#splats.count; i++) {
      this.#splats.getMatrixAt(i, m);
      this.#splats.setMatrixAt(i, m.premultiply(by));
    }
    this.#splats.instanceMatrix.needsUpdate = true;
    this.#sun.target.position.applyMatrix4(by);
    this.#settle();
  }

  /** Gets the store ready to walk into, a little at a time. */
  *raiseStore(): Generator<'wait' | undefined> {
    const store = this.#storeView();
    while (!store.ready) yield store.step();
    yield* this.#ask();
  }

  /** What the graphics chip's holding, and which yards are close, for the log. */
  get holds(): Pick<Went, 'has' | 'reflecting' | 'close'> {
    const { programs, memory } = this.#renderer.info;
    return {
      has: {
        programs: programs?.length ?? 0,
        shapes: memory.geometries,
        pictures: memory.textures,
      },
      reflecting: this.#kit.mirror.taker.busy,
      close: [...this.#yards.values()]
        .filter((y) => y.shown.props)
        .map((y) => y.id)
        .join(' '),
    };
  }

  get storeReady(): boolean {
    return this.#store?.ready ?? false;
  }

  /** The same for the garage at home. */
  *raiseHome(): Generator<'wait' | undefined> {
    const garage = this.#garageView();
    while (!garage.ready) yield garage.step();
    yield* this.#ask();
  }

  get homeReady(): boolean {
    return this.#garage?.ready ?? false;
  }

  #storeView(): StoreView {
    this.#store ??= new StoreView(this.#data, this.#indoorUses());
    return this.#store;
  }

  #garageView(): GarageView {
    this.#garage ??= new GarageView(this.#data, this.#indoorUses());
    return this.#garage;
  }

  #indoorUses(): Uses {
    return {
      renderer: this.#renderer,
      taker: this.#kit.mirror.taker,
      noise: this.#noise,
      tier: this.#tier,
      shovel: (id) => this.#shovels.find((s) => s.id === id)?.mesh.geometry,
      camera: this.#camera,
    };
  }

  /**
   * Into the store, or back out to the yard with null. The room's kept, and if it isn't finished it is now.
   * `left` is what's still on its wall.
   */
  visit(shopper: Shopper | null, left: readonly WareId[] = []): void {
    if (shopper && this.#inside?.in !== 'store') {
      const store = this.#storeView();
      store.rush();
      store.open(left);
    }
    this.#goIn(shopper && { in: 'store', shopper, left });
  }

  /** Into their own garage, or back out to the yard with null. */
  stayHome(home: AtHome | null): void {
    if (home && this.#inside?.in !== 'home') {
      const garage = this.#garageView();
      garage.rush();
      garage.open(home);
    }
    this.#goIn(home && { in: 'home', home });
  }

  #goIn(to: Visit | null): void {
    // Each place keeps its own shadows, and either may have changed while they were away.
    if (to?.in !== this.#inside?.in) {
      this.#shadowDue = true;
      this.#lookOut(to?.in ?? null);
    }
    this.#inside = to;
  }

  /** Makes the town ready to be looked out at from in the store, or from home, or puts it back. */
  #lookOut(from: Inside | null): void {
    this.#town.hollow(from);
    const { uniforms } = this.#flakes.material as THREE.ShaderMaterial;
    const roof = uniforms['uRoof'] as THREE.IUniform<THREE.Matrix4>;
    const to = uniforms['uRoofTo'] as THREE.IUniform<THREE.Vector2>;
    const mark = this.#data.town.landmarks.find((m) => m.id === from);
    if (!from || !mark) {
      to.value.set(...NO_ROOF);
      return;
    }
    const { room } = insideOf(this.#data, from);
    const eaves = from === 'store' ? PORCH_M : EAVES_M;
    this.#fromStore.copy(this.#roomIn(from, mark));
    roof.value.copy(this.#fromStore).invert();
    to.value.set(
      from === 'store' ? mark.w / 2 - room.x + eaves : room.w / 2 + THICK + eaves,
      room.d / 2 + THICK + eaves,
    );
  }

  /** Looks at the town from there from now on, with nobody in it, or through their own eyes again with null. */
  set from(vista: Vista | null) {
    const was = this.#vista;
    this.#vista = vista;
    // The light's put on again before the next frame, if that's another hour of the day.
    if (was ? was.hour !== vista?.hour : vista && vista.hour !== this.#hour) this.#storm = null;
    if (was && !vista) {
      this.#camera.fov = this.#fov;
      this.#camera.updateProjectionMatrix();
      this.#scale();
    }
    if (!was !== !vista) this.#shadowDue = true;
    if (was || !vista) return;
    // Nothing's marked out for anybody.
    this.#at.snow?.setSpot(null, 0);
    this.#at.snow?.light([], 0);
    this.#at.car?.light(0);
  }
  #vista: Vista | null = null;

  /** One frame of that. The yard stays as they left it, but for whatever goes on by itself. */
  #lookOver(v: Vista, state: GameState, dt: number, draw: boolean): void {
    // First, since the flakes and the smoke go by this storm's look.
    this.#dress(state.snow.storm);
    const cam = this.#camera;
    const { place } = this.#at;
    const here = ({ x, y, z }: THREE.Vector3Like): THREE.Vector3 => {
      const at = toYard(place, { x, z });
      return new THREE.Vector3(at.x, y, at.z);
    };
    cam.position.copy(here(v.eye));
    cam.lookAt(here(v.to));
    if (cam.fov !== v.fovDeg) {
      cam.fov = v.fovDeg;
      cam.updateProjectionMatrix();
      this.#scale(v.fovDeg);
    }
    // Turned a little, so what it's about is in the middle of what the menu leaves.
    cam.rotateY(Math.atan(Math.tan((v.fovDeg * Math.PI) / 360) * cam.aspect * v.aside));
    cam.updateMatrixWorld();
    this.#held.group.visible = false;
    this.#time += dt;
    this.#placeShovels(state);
    this.#placeBodies(state);
    const shifted = this.#at.update(state, this.#company, dt, (where) => {
      this.#patches.part(where);
    });
    if (shifted) this.#shadowDue = true;
    this.#sight(cam.position, v.near);
    this.#shade(here(v.shade), SHADE.stepM);
    this.#over.position.set(cam.position.x, 0, cam.position.z);
    const [near] = v.near.flatMap((id) => this.#yards.get(id) ?? []);
    if (near) this.#smokes(dt, near);
    const parked = this.#parked(v, state, cam.position);
    this.#rides(parked, dt);
    this.#plows(parked, dt, cam.position);
    this.#throws(parked, dt);
    this.#porches(state, dt);
    for (const yard of this.#yards.values()) yard.blow(dt);
    // Nobody's about, so whatever was open is shut.
    this.#peeks = false;
    this.#town.storeDoors(0);
    if (this.#town.garageDoor(0)) this.#shadowDue = true;
    this.#town.update(dt);
    this.#particles.update(dt);
    this.#snowfall(dt, cam.position);
    this.#frame++;
    this.#castShadows(dt);
    if (draw) this.#paint(cam);
  }

  /** The same yard with nothing in town to drive but the truck in this view, if there's one. */
  #parked({ truck }: Vista, state: GameState, { x, z }: Flat): GameState {
    const { place } = this.#at;
    const bare = { roads: null, yards: () => null, at: () => ({ deep: 0, road: 1, swept: true }) };
    // Whoever's snowed in is just where they were left.
    const leavers = state.town?.leavers ?? this.#snowedIn;
    const town = { place, kept: new Map(), snow: bare, leavers } as unknown as GameState['town'];
    const plow = truck ? (this.#blade ??= newPlow(this.#data, 'truck')) : null;
    return {
      ...{ ...state, motor: truck, others: [], sale: null, route: null, thrower: null, plow, town },
      player: { ...state.player, x, z },
    };
  }
  #blade: Plow | null = null;

  /** From the store's own metres to the yard's, or the garage's. */
  #roomIn(which: Inside, mark: GameData['town']['landmarks'][number]): THREE.Matrix4 {
    const { room } = insideOf(this.#data, which);
    return this.#town.group.matrix
      .clone()
      .multiply(townFrame(lotAt(this.#data.town, mark)))
      .multiply(
        // Its floor's a hair over the ground outside, so the two never flicker.
        new THREE.Matrix4().makeTranslation(room.x, 0.02, mark.d / 2 - THICK - room.d / 2),
      );
  }

  /** The garage at home shows through its big door this frame, and its shadows have to be drawn again when it does. */
  #peeks = false;
  #peekShade = true;
  /** It's been drawn from out here once, so the first time the door goes up holds nothing up. */
  #peeked = false;

  /**
   * Whether the garage shows through its big door from here, with the eyes put where theirs would be in there if so.
   * It's the real room, the one they walk into, and only as much of it as the door lets them see is ever painted.
   */
  #peek(state: GameState, cam: THREE.PerspectiveCamera): boolean {
    const door = state.town?.home;
    const mark = this.#data.town.landmarks.find((m) => m.id === 'home');
    if (!door || !mark || !this.#theirs) return false;
    const garage = this.#garageView();
    const { room, button } = this.#data.garage;
    const eyes = this.#eyes;
    eyes.matrixAutoUpdate = false;
    eyes.matrix.copy(this.#roomIn('home', mark).invert()).multiply(cam.matrixWorld);
    eyes.matrix.decompose(eyes.position, eyes.quaternion, eyes.scale);
    eyes.projectionMatrix.copy(cam.projectionMatrix);
    eyes.projectionMatrixInverse.copy(cam.projectionMatrixInverse);
    eyes.updateMatrixWorld(true);
    const { x, z } = eyes.position;
    const ahead = z - room.d / 2;
    // The view from behind the car can be from in there.
    const within = ahead < 0 && z > -room.d / 2 && Math.abs(x) < room.w / 2;
    const near = Math.hypot(Math.max(0, Math.abs(x) - room.w / 2), ahead) < button.openerM;
    const first = near && garage.ready && !this.#peeked;
    if (!door.open && !within && !first) return false;
    if (!garage.ready) garage.rush();
    this.#peekShade ||= garage.fromStreet({ ...this.#theirs, open: door.open });
    this.#lightHome(state);
    if (!within && !first && !(ahead > 0 && garage.seesOut(eyes))) return false;
    this.#peeked = true;
    return true;
  }

  /** The day as it is in the garage at home. The sun's as it is over the town, turned the way the house is. */
  #lightHome({ motor, others }: GameState): void {
    const home = storeIn(this.#data, 'home');
    if (!home) return;
    const { x, z } = turned(home.place, this.#look.sun);
    const { stop } = this.#data.town.landmarks.find((m) => m.id === 'home') ?? {};
    const parked = [motor, ...others].some((m) => {
      const at = m && toYard(home.place, m);
      return at && stop && Math.hypot(at.x - stop.x, at.z - stop.z) < 2.5;
    });
    this.#garage?.setLook(this.#look, new THREE.Vector3(x, this.#look.sun.y, z), parked);
  }

  /** One frame in the store. The yard stays as they left it. */
  #indoors(visit: Visit, state: GameState, dt: number, draw: boolean): void {
    const cam = this.#camera;
    // The first thing they ever see can be in here, before there's been any weather.
    this.#dress(state.snow.storm);
    if (cam.fov !== this.#fov) {
      cam.fov = this.#fov;
      cam.updateProjectionMatrix();
    }
    const store = visit.in === 'store' ? this.#storeView() : this.#garageView();
    if (this.#into(visit, state, dt, cam)) this.#shadowDue = true;
    this.#frame++;
    this.#time += dt;
    this.#castShadows(dt);
    // The room first, then as much of the real lot as shows past it, from the same eyes. Nothing's painted twice,
    // and with their back to the windows none of the lot's drawn at all.
    const out = store.seesOut(cam);
    if (out) this.#outThere(dt, visit.in === 'home' ? state : null);
    if (!draw) return;
    const r = this.#renderer;
    this.#finish.begin();
    r.autoClear = false;
    r.clear();
    // What it all costs is counted together.
    r.info.autoReset = false;
    r.info.reset();
    // The sky and the mountains go behind everything, however far off it is.
    if (out) r.render(this.#over, this.#eyes);
    r.render(store.scene, cam);
    if (out) {
      this.#over.visible = false;
      r.render(this.#scene, this.#eyes);
      this.#over.visible = true;
    }
    r.render(store.glass, cam);
    this.#finish.end(cam, true);
    r.info.autoReset = true;
    r.autoClear = true;
  }

  /** Moves on whichever room it is, and puts the eyes in it. True if its shadows have to be drawn again. */
  #into(visit: Visit, state: GameState, dt: number, cam: THREE.PerspectiveCamera): boolean {
    if (visit.in === 'store') return this.#storeView().update(visit.shopper, visit.left, dt, cam);
    const garage = this.#garageView();
    this.#lightHome(state);
    this.#peekShade = true;
    return garage.update(visit.home, dt, cam);
  }

  /** Moves what's outside on a frame, for somebody looking out at it. What they drive is right outside at home. */
  #outThere(dt: number, state: GameState | null): void {
    const eyes = this.#eyes;
    const { matrixWorld, projectionMatrix, projectionMatrixInverse } = this.#camera;
    eyes.matrixAutoUpdate = false;
    eyes.matrix.multiplyMatrices(this.#fromStore, matrixWorld);
    eyes.matrix.decompose(eyes.position, eyes.quaternion, eyes.scale);
    eyes.projectionMatrix.copy(projectionMatrix);
    eyes.projectionMatrixInverse.copy(projectionMatrixInverse);
    eyes.updateMatrixWorld(true);
    this.#held.group.visible = false;
    this.#sight(eyes.position);
    if (state) {
      this.#rides(state, dt);
      this.#plows(state, dt, eyes.position);
      this.#shade(eyes.position, DRIVE_SHADE_M);
    }
    this.#over.position.set(eyes.position.x, 0, eyes.position.z);
    this.#town.update(dt);
    this.#particles.update(dt);
    this.#snowfall(dt, eyes.position);
  }

  /** The snow that's still coming down, all round wherever they are. */
  #snowfall(dt: number, eye: THREE.Vector3): void {
    const { uniforms } = this.#flakes.material as THREE.ShaderMaterial;
    this.#drift += dt * this.#fall;
    (uniforms['uTime'] as THREE.IUniform<number>).value = this.#drift;
    (uniforms['uEye'] as THREE.IUniform<THREE.Vector3>).value.copy(eye);
  }

  /** How far along clearing up a road was, last time anybody looked (s). */
  #swept = 0;
  /** What they drive throws the sun's own shadow at this level, and has moved since that was drawn. */
  #rideDue = false;
  readonly #rideShade = new RideShade();

  /** Draws the shadows again if something has moved, as often as this device can take. */
  #castShadows(dt: number, mostHz = this.#tier.shadowHz): void {
    this.#shadeS += dt;
    const { shadow } = this.#sun;
    const moved = this.#shadowDue || this.#patches.due;
    // The far ones are drawn along with whatever else is, or by themselves if they've gone too far for the old ones.
    if (!this.#inside && this.#farShade.follow(this.#camera.position, this.#sun, moved, dt))
      this.#renderer.shadowMap.needsUpdate = true;
    // A frame that comes out a little short of the time still counts. Stills are always drawn as they are.
    if (!(moved || this.#rideDue) || (dt && this.#shadeS < 1 / mostHz - dt * 0.4)) return;
    this.#patches.ready(this.#shadowDue || this.#rideDue);
    this.#renderer.shadowMap.needsUpdate = shadow.needsUpdate = true;
    this.#shadowDue = this.#rideDue = false;
    this.#shadeS = 0;
  }

  /** Whether the clipboard, if it's up, is down out of the way for now. */
  lowerBoard(low: boolean): void {
    this.#held.boardLow = low;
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

  /** What a step's about that's out in the world and not on the screen. What's to be found by looking for it lights up. */
  seek(what: Seeks | null, dt: number): void {
    this.#seeks = what;
    this.#town.storeGlow(what === 'doors', dt);
    this.#garage?.glow(what === 'board', dt);
  }
  #seeks: Seeks | null = null;

  /** Where that is on the screen (px), and which side it's off to if it isn't. */
  seekAt({ town, motor }: GameState): Out | null {
    const cam = this.#camera;
    const { garage, store } = this.#data;
    const spot = ((): { x: number; z: number; low: number; high: number } | null => {
      if (this.#seeks === 'board') {
        const { x, y, h } = garage.calls;
        return this.#inside?.in === 'home'
          ? { x, z: -garage.room.d / 2, low: y - h / 2, high: y + h / 2 + 0.17 }
          : null;
      }
      if (!town || this.#inside) return null;
      if (this.#seeks === 'ride')
        return motor ? { ...toYard(town.place, motor), low: 0.3, high: 1.6 } : null;
      if (this.#seeks === 'spot')
        return town.park ? { ...toYard(town.place, town.park), low: 0, high: 1.5 } : null;
      const shop = this.#seeks === 'doors' ? storeIn(this.#data) : null;
      if (!shop) return null;
      const at = toTown(shop.place, { x: store.way.x, z: shop.frontM });
      return { ...toYard(town.place, at), low: 0.9, high: store.way.h + 0.25 };
    })();
    if (!spot) return null;
    const { w, h } = this.#size;
    const half = Math.tan((cam.fov * Math.PI) / 360) * cam.aspect;
    const [low, high] = [spot.low, spot.high].map((y) =>
      new THREE.Vector3(spot.x, y, spot.z).applyMatrix4(cam.matrixWorldInverse),
    ) as [THREE.Vector3, THREE.Vector3];
    if (high.z > -0.4 || Math.abs(high.x / high.z) > half * 0.96)
      return { x: 0, top: 0, bottom: 0, off: high.x < 0 ? -1 : 1 };
    for (const v of [low, high]) v.applyMatrix4(cam.projectionMatrix);
    return {
      x: ((high.x + 1) / 2) * w,
      top: ((1 - high.y) / 2) * h,
      bottom: ((1 - low.y) / 2) * h,
      off: 0,
    };
  }

  /** What they've drawn on it with a finger, or null for none. */
  scrawl(strokes: readonly Stroke[] | null): void {
    this.#held.board.scrawl = strokes;
  }

  /** What's written on the clipboard: who the job's for, and the line at the foot of it. */
  title(title: Title): void {
    this.#held.board.title = title;
  }

  /** Moves the sun on to another time of day, or to Arcade's own with none. */
  setHour(hour: SkyHour | undefined): void {
    if (hour === this.#hour) return;
    this.#hour = hour;
    this.#storm = null;
  }

  /** Changes the light, the sky and the snow's colours for a storm. Only when it's a new one, or a new hour. */
  #dress(storm: Storm): void {
    if (storm === this.#storm) return;
    this.#storm = storm;
    const look = lookUnder(this.#data, storm, this.#vista ? this.#vista.hour : this.#hour);
    this.#look = look;
    this.#aimSun();
    this.#farShade.afresh();
    this.#sun.color.set(look.sun.colour);
    this.#sun.intensity = look.sun.strength;
    this.#sky.color.set(look.ambient.sky);
    this.#sky.groundColor.set(look.ambient.ground);
    this.#sky.intensity = look.ambient.strength;
    this.#fog.color.set(look.fog.colour);
    this.#fog.near = look.fog.nearM;
    this.#fog.far = look.fog.farM;
    HAZE.value.set(look.fog.nearM, look.fog.farM);
    // The mountains are painted for the usual light, so any other goes over them as a tint.
    const usual = new THREE.Color(this.#data.look.fog.colour);
    const { r, g, b } = this.#fog.color;
    this.#hills.dress(this.#fog, new THREE.Color(r / usual.r, g / usual.g, b / usual.b));
    dressSky(this.#dome, look);
    // Close-up things reflect the sky: a tiny picture of it.
    this.#kit.mirror.sky(this, look, (sky) => {
      for (const m of this.#gear) m.envMap = sky;
    });
    this.#driving?.setLook(look);
    const snow = snowUnder(this.#data, storm);
    this.#ground.setLook(look, snow);
    // One that's yet to be laid is dressed then.
    for (const yard of this.#yards.values())
      if (yard === this.#at || this.#laid.has(yard.id)) yard.dress(look, snow.packSquash);
    this.#chunky = look.snow.chunky;
    this.#loose.setLook(look.snow);
    this.#tumblers?.setLook(look.snow);
    this.#thrown.setLook(look.snow);
    this.#snowing();
    const { size, fall } = look.flakes;
    const { uniforms } = this.#flakes.material as THREE.ShaderMaterial;
    (uniforms['uSize'] as THREE.IUniform<number>).value = size;
    this.#fall = fall;
    this.#shadowDue = true;
  }

  /** How many flakes are falling: this storm's share of what this level has. */
  #snowing(): void {
    const n = Math.round(this.#tier.flakes * this.#look.flakes.share);
    this.#flakes.geometry.setDrawRange(0, n);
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

  /** Everybody whose mission's done, by house, for what's changed there. Null when nothing has: in Arcade. */
  helped(houses: readonly string[] | null): void {
    if (this.#helped.set(houses)) this.#shadowDue = true;
  }

  /** One more, while they're standing there. */
  help(house: string): void {
    const cold = this.#helped.cold(house);
    if (this.#helped.help(house)) this.#shadowDue = true;
    if (cold) this.#stove = { house, s: LIT_S };
  }

  /** Whether there's a dance on, and how loud that is from here (0 to 1). */
  set dancing(on: boolean) {
    this.#helped.dancing = on;
  }
  get music(): number {
    return this.#helped.music;
  }

  /** How many hens have had something to say, once. */
  clucked(): number {
    return this.#helped.clucked();
  }

  /** How fast they've just run something over that's only for looks, once, or null (m/s). It wants a sound. */
  knocked(): number | null {
    const speed = this.#knocked;
    this.#knocked = null;
    return speed;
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
    this.#dpr = ratio;
    this.#ratio = this.#full = Math.min(ratio, this.#tier.maxPixelRatio);
    this.#renderer.setPixelRatio(this.#ratio);
    this.#renderer.setSize(w, h, false);
    this.#camera.aspect = w / h;
    this.#camera.fov = this.#fov = fovFor(w, h, this.#data);
    this.#camera.updateProjectionMatrix();
    this.#upright = h >= w;
    this.#scale();
  }

  /** Tells everything drawn as dots how big a metre is on the screen. */
  #scale(fovDeg = this.#vista?.fovDeg ?? this.#fov): void {
    const pxPerM = (this.#size.h * this.#ratio) / 2 / Math.tan((fovDeg * Math.PI) / 360);
    this.#particles.setScale(pxPerM);
    this.#toys.setScale(pxPerM);
    const glows = [...this.#yards.values()].map((y) => y.glows);
    for (const p of [this.#flakes, ...glows, ...this.#town.glows]) {
      ((p.material as THREE.ShaderMaterial).uniforms['uScale'] as THREE.IUniform<number>).value =
        pxPerM;
    }
  }

  /**
   * What's on the canvas, scaled down onto one of its own. Only straight after a render, in the same breath: a
   * browser wipes the canvas once it's shown it. Nothing's read back here, so it costs next to nothing.
   */
  copy(longPx: number, to = document.createElement('canvas')): HTMLCanvasElement | null {
    const from = this.#renderer.domElement;
    const long = Math.max(from.width, from.height);
    if (long < 2 || this.#renderer.getContext().isContextLost()) return null;
    const by = Math.min(1, longPx / long);
    to.width = Math.round(from.width * by);
    to.height = Math.round(from.height * by);
    const flat = to.getContext('2d');
    if (!flat) return null;
    flat.drawImage(from, 0, 0, to.width, to.height);
    return to;
  }

  /** As sharp as it goes on this screen. */
  get fullRatio(): number {
    return this.#full;
  }

  /** Draws it softer or sharper than that, when `Sharpness` says so, starting with the next frame. */
  set pixelRatio(ratio: number) {
    this.#next = ratio;
  }

  /** Changing it wipes the canvas, so it's done right before a frame and never after one. */
  #sharpen(): void {
    const { w, h } = this.#size;
    const [ratio, full] = [this.#next, this.#full];
    this.#next = null;
    if (ratio === null || ratio === this.#ratio) return;
    const dpr = this.#dpr;
    this.resize(w, h, ratio);
    this.#dpr = dpr;
    this.#full = full;
  }

  /** The other player: where they are right now, or nobody. `did` is what their work's just thrown up. */
  friend(friend: Friend | null, did: readonly Done[], state: GameState, dt: number): void {
    this.#company = friend?.player ?? null;
    if (friend && !this.#friend) {
      const [gear, cloth] = this.#gear;
      this.#friend = new FriendView(this.#data, gear, cloth);
      this.#scene.add(this.#friend.group);
    }
    if (this.#friend?.update(friend, state, dt)) this.#shadowDue = true;
    if (friend) this.#blows(this.#plumes[1], friend.player, state, dt);
    if (friend && this.#friend && did.length)
      this.react(did, this.#friend.held, FriendView.look(friend.player));
  }

  /** Turns what just happened into flying snow. It comes from these hands, going the way they're looking. */
  react(
    events: readonly GameEvent[],
    held = this.#held,
    way = this.#camera.getWorldDirection(new THREE.Vector3()),
  ): void {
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
          this.#thrown.cut(e, this.#data.tools.shovels.red.bladeW);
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
          if (this.#at.outside(e) > 0) {
            const { x, z } = toTown(this.#at.place, e);
            const { faces } = this.#at.place;
            const yaw = Math.atan2(way.x, -way.z) - Math.atan2(faces.x, faces.z);
            this.#tracks.add({ x, y: e.y, z }, yaw);
          }
          this.#puff({
            at: e,
            n: e.deep > 0.06 ? 4 : 1,
            dir: { x: 0, y: 0.9, z: 0 },
            spread: 0.5,
            size: 0.02,
            life: 0.35,
          });
          break;
        case 'landed': {
          // Both boots at once, and harder the higher it was from.
          const hard = Math.min(1, e.speed / 4);
          this.#puff({
            at: e,
            n: Math.round((e.deep > 0.03 ? 12 : 3) * (0.4 + hard)),
            dir: { x: 0, y: 0.5 + hard, z: 0 },
            spread: 0.6 + hard * 0.5,
            size: 0.022,
            life: 0.4,
          });
          break;
        }
        case 'bounce': {
          // What was left on it jumps with them.
          const n = e.muffled ? 8 : Math.min(26, Math.round(e.volume * 700));
          if (n < 1) break;
          this.#puff({
            at: { x: e.x, y: e.y + 0.04, z: e.z },
            n,
            dir: { x: 0, y: e.muffled ? 0.8 : 1.1 + e.speed * 0.2, z: 0 },
            spread: e.muffled ? 0.6 : 1.5,
            size: 0.026,
            life: 0.7,
          });
          if (e.volume > 0.004)
            this.#puff({
              at: { x: e.x, y: e.y + 0.1, z: e.z },
              n: 3,
              dir: { x: 0, y: 0.5, z: 0 },
              spread: 0.9,
              size: 0.24,
              life: 0.8,
              mist: 1,
              alpha: 0.22,
            });
          break;
        }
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
          const from = held.spout();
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
        case 'fence': {
          // Splinters and the snow that was lying on it, all at once.
          const hard = Math.min(1, e.speed / 12);
          const on = { x: 0, y: 1.6 + 1.6 * hard, z: 0 };
          this.#puff({
            at: e,
            n: 10 + 12 * hard,
            dir: on,
            spread: 2 + hard,
            size: 0.05,
            life: 0.8,
          });
          const mist = { size: 0.6, life: 1.1, mist: 1, alpha: 0.42 };
          this.#puff({
            at: e,
            n: 4 + 4 * hard,
            dir: { ...on, y: 0.7 },
            spread: 1.5 + hard,
            ...mist,
          });
          break;
        }
        case 'knock':
        case 'plough': {
          // A thump into something shakes snow off it, and into a bank sends it up over the nose.
          const hard = Math.min(1, e.speed / 14);
          const n = Math.round((e.type === 'plough' ? 26 : 12) * (0.3 + hard));
          const dir = { x: 0, y: 1.2 + 2.2 * hard, z: 0 };
          this.#puff({ at: e, n, dir, spread: 1.2 + 1.6 * hard, size: 0.05, life: 0.7 });
          this.#puff({
            at: e,
            n: Math.round(n / 3),
            dir: { x: 0, y: 0.8, z: 0 },
            spread: 1 + hard,
            size: 0.5,
            life: 1,
            mist: 1,
            alpha: 0.4,
          });
          break;
        }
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
          if (e.high) {
            // Not scraps, but a wall of it going over: it bursts out all the way up.
            for (let i = 0; i < 5; i++) {
              const off = (Math.random() - 0.5) * e.w;
              const y = e.y + e.high * (0.15 + 0.75 * Math.random());
              const at = { x: e.x - e.dir.z * off, y, z: e.z + e.dir.x * off };
              const dir = { x: 0, y: 0.7, z: 0 };
              this.#puff({ at, n: 5, dir, spread: 2.2, size: 0.05, life: 0.9 });
              const cloud = { size: 0.9, life: 1.5, mist: 1, alpha: 0.34 };
              this.#puff({ at, n: 1.5, dir, spread: 1.3, ...cloud });
            }
            break;
          }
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
          const at = held.heapAt();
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
        case 'spill': {
          // Off the step all along the blade: lumps that tumble on down, and the crumbs and powder that come with them.
          this.#loose.spill(e, this.#chunky);
          const n = Math.max(1, Math.round(e.volume * 260));
          for (let i = 0; i < n; i++) {
            const off = (Math.random() - 0.5) * e.w * 0.9;
            const at = { x: e.x - e.dir.z * off, y: e.y + 0.07, z: e.z + e.dir.x * off };
            const dir = { x: e.dir.x * 0.8, y: 0.35, z: e.dir.z * 0.8 };
            this.#puff({ at, n: 3, dir, spread: 0.45, size: 0.026, life: 0.5 });
            if (i === 0)
              this.#puff({
                at,
                n: 1,
                dir,
                spread: 0.3,
                size: 0.19,
                life: 0.7,
                mist: 1,
                alpha: 0.3,
              });
          }
          break;
        }
        case 'dump': {
          // It slides off low and to the side, with only a little powder.
          const at = held.heapAt();
          const flat = way.clone().setY(0).normalize();
          const dir = { x: -flat.z * e.side * 1.3, y: 0.5, z: flat.x * e.side * 1.3 };
          this.#puff({ at, n: 12, dir, spread: 0.7, size: 0.026, life: 0.5 });
          this.#puff({ at, n: 3, dir, spread: 0.5, size: 0.17, life: 0.6, mist: 1, alpha: 0.26 });
          break;
        }
        case 'bang':
          this.#bang(e);
          break;
        case 'plop':
          if (e.on === 'snow')
            this.#puff({
              at: e,
              n: 7,
              dir: { x: 0, y: 0.9, z: 0 },
              spread: 0.5,
              size: 0.02,
              life: 0.4,
            });
          break;
        case 'throw': {
          if (e.toy) break;
          const at = held.palm();
          this.#puff({ at, n: 4, spread: 0.7, size: 0.012, life: 0.35 });
          break;
        }
        case 'land':
          this.#thrown.land(e);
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
          if (e.on !== 'snow' && e.on !== 'car' && e.on !== 'coat') this.#stick(e);
          break;
        }
        case 'headOff':
        case 'crumble':
          // All of him at once is a good deal more of it, and it goes every way there is.
          if (e.type === 'crumble' && e.blown) {
            this.#puff({
              at: e,
              n: 90,
              dir: { x: 0, y: 3, z: 0 },
              spread: 5.5,
              size: 0.05,
              life: 1,
            });
            this.#puff({
              at: e,
              n: 22,
              dir: { x: 0, y: 1.2, z: 0 },
              spread: 3.2,
              size: 0.6,
              life: 1.3,
              mist: 1,
              alpha: 0.6,
            });
          }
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
          this.#unstick(
            e.type === 'headOff'
              ? ['head', 'hat']
              : ['head', 'hat', 'middle', ...(e.blown ? ['base'] : [])],
          );
          break;
        case 'rebuilt':
          this.#unstick(['head', 'hat', 'middle', 'base']);
          break;
        default:
          break;
      }
    }
  }

  /** The powder that a bang throws up: a column of it, a skirt along the ground, and crumbs all over. */
  #bang(e: Extract<GameEvent, { type: 'bang' }>): void {
    this.#toys.bang(e);
    const snowy = Math.min(1, e.deep / 0.12) * Math.min(1, e.r / 0.5);
    if (snowy <= 0.05) return;
    const much = snowy * (1 - 0.6 * e.wet) * this.#tier.plow.powder;
    const at = { x: e.x, y: e.y + 0.1, z: e.z };
    const cloud = { life: 1.3, mist: 1, fluffy: true };
    const up = { x: 0, y: 7.5, z: 0 };
    this.#puff({ at, n: 9 * much, dir: up, spread: 1.5, size: 0.5, alpha: 0.6, ...cloud });
    this.#puff({
      at,
      n: 9 * much,
      dir: { x: 0, y: 1.1, z: 0 },
      spread: 4.6,
      size: 0.46,
      alpha: 0.5,
      ...cloud,
    });
    this.#puff({
      ...{ at, n: 60 * much, dir: { x: 0, y: 4.2, z: 0 }, spread: 3, size: 0.045, life: 1 },
    });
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
    const timing = this.#timing;
    this.#timing = false;
    const vista = this.#vista;
    // The last one had more in it than there usually is, so that's out of the way first.
    if (timing && vista) this.#wait();
    const since = performance.now();
    this.#tempo.tick(since);
    // Stills are always drawn as they are, and one that's timed is for what there always is.
    if (!dt) this.#kit.mirror.finish();
    else if (!timing) this.#kit.mirror.work(this.#tempo.shares);
    this.#changeOver(dt);
    this.#sharpen();
    // At its busiest the shadows are drawn again every frame.
    if (timing) this.#shadeS = Infinity;
    this.#shadowDue ||= timing;
    this.#finish.busy = timing;
    // The view of town is far quicker to draw than a yard is, so it's what they'd see in there that's timed. Nobody sees
    // that, since the other's painted over it before the frame's out.
    if (timing && vista) {
      this.#vista = null;
      this.#scale();
      this.#draw(state, 0, true);
    } else this.#draw(state, dt, draw);
    if (!timing) return;
    this.#wait();
    this.#tookMs = performance.now() - since;
    if (!vista) return;
    this.#finish.busy = false;
    this.#vista = vista;
    this.#draw(state, dt, draw);
  }

  /** Asking for a dot of the picture back is the one thing that waits for the graphics chip on every device. */
  #wait(): void {
    const gl = this.#renderer.getContext();
    gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
  }

  /** Has them in bed with an alarm about to go off on this morning, or up and about with null. */
  sleepBy(alarm: Alarm | null, morning?: Morning): void {
    this.#alarm = alarm;
    if (alarm && morning) this.#bedside ??= new Bedside(this.#data, this.#noise, morning);
    else {
      this.#bedside?.dispose();
      this.#bedside = null;
    }
  }
  #alarm: Alarm | null = null;
  #bedside: Bedside | null = null;

  /** One frame of that. There's nothing else to see. */
  #inBed(bedside: Bedside, alarm: Alarm, draw: boolean): void {
    const cam = this.#camera;
    if (cam.fov !== BED_DEG) {
      cam.fov = BED_DEG;
      cam.updateProjectionMatrix();
    }
    bedside.update(alarm, cam);
    if (!draw) return;
    this.#finish.begin();
    this.#renderer.render(bedside.scene, cam);
    this.#finish.end(cam, true);
  }

  /** Has them on the couch with the weather on, or up and about with null. */
  watch(tv: Tv | null): void {
    this.#tv = tv;
    if (tv) this.#lounge ??= new LivingRoom(this.#data, this.#noise);
    else {
      this.#lounge?.dispose();
      this.#lounge = null;
    }
  }
  #tv: Tv | null = null;
  #lounge: LivingRoom | null = null;

  /** One frame of that, and there's nothing else to see here either. */
  #onCouch(lounge: LivingRoom, tv: Tv, draw: boolean): void {
    const cam = this.#camera;
    if (cam.fov !== lounge.fov) {
      cam.fov = lounge.fov;
      cam.updateProjectionMatrix();
    }
    lounge.update(tv, cam, draw ? this.#renderer : null);
    if (!draw) return;
    this.#finish.begin();
    this.#renderer.render(lounge.scene, cam);
    this.#finish.end(cam, true);
  }

  #draw(state: GameState, dt: number, draw: boolean): void {
    if (this.#vista) {
      this.#lookOver(this.#vista, state, this.#vista.still ? 0 : dt, draw);
      return;
    }
    if (this.#bedside && this.#alarm) {
      this.#inBed(this.#bedside, this.#alarm, draw);
      return;
    }
    if (this.#lounge && this.#tv) {
      this.#onCouch(this.#lounge, this.#tv, draw);
      return;
    }
    if (this.#inside) {
      this.#indoors(this.#inside, state, dt, draw);
      return;
    }
    const p = state.player;
    this.#time += dt;
    const cam = this.#camera;
    const eye = eyeOf(state, this.#data);
    const speed = Math.hypot(p.vx, p.vz);
    // Off the ground there are no steps to feel.
    const walks = aloft(p) ? 0 : Math.min(1, speed / 4);
    const step = Math.sin(this.#time * 10.5) * walks * 0.012;
    // The body moves with the work. It shifts the eyes a little and never where they're aimed.
    // At the wheel, their hands are out of sight.
    if (!state.motor?.on || this.#held.group.visible)
      this.#held.update(state, dt, this.#upright, (this.#fov * Math.PI) / 360);
    const { lean } = this.#held;
    const ahead = { x: Math.sin(p.yaw), z: -Math.cos(p.yaw) };
    cam.position.set(
      eye.x - ahead.z * lean.x - ahead.x * lean.z,
      eye.y + step + lean.y,
      eye.z + ahead.x * lean.x - ahead.z * lean.z,
    );
    const { kick } = this.#toys;
    cam.rotation.set(p.pitch + lean.pitch + kick.pitch, -p.yaw, lean.roll + kick.roll, 'YXZ');
    this.#renderer.toneMappingExposure = this.#data.look.exposure * (1 + 0.35 * kick.light);
    // First, since the wheels throw up this storm's snow, and a new hour of the day has only just put the old look away.
    this.#dress(state.snow.storm);
    const drives = this.#drive(state, dt);
    cam.updateMatrixWorld();

    const { pusher } = this.#data.tools.shovels;
    const at = this.#at;
    const went = at.ride?.update(state, pusher.bladeW) ?? 0;
    this.#loose.update(state, went, pusher.bladeW, this.#chunky, dt);
    this.#thrown.update(state, pusher.bladeW, dt);
    // Wheels press down snow the whole way, and nobody at that speed sees its shadows wait a moment.
    const pressed: THREE.Box3[] = [];
    const moved = at.update(state, this.#company, dt, (where) => pressed.push(where));
    if (drives) this.#shadowDue ||= (moved || pressed.length > 0) && this.#frame % 20 === 0;
    else {
      this.#shadowDue ||= moved;
      for (const where of pressed) this.#patches.part(where);
    }
    this.#sight(cam.position);
    // Shadows are the dearest thing to draw, so at speed they come along in longer steps.
    const { rideShade } = this.#tier;
    this.#shade(drives ?? cam.position, drives && !rideShade ? DRIVE_SHADE_M : SHADE.stepM);
    this.#rideDue ||= rideShade && this.#rideShade.moved(state);
    // The mountains are always as far off, however far they go.
    this.#over.position.set(cam.position.x, 0, cam.position.z);
    const spot = p.board || drives ? null : workSpot(state, this.#data);
    this.#spotOn += ((spot ? 1 : 0) - this.#spotOn) * (1 - Math.exp(-14 * dt));
    at.snow?.setSpot(spot, this.#spotOn * (p.act.kind === 'dig' ? 0.35 : 0.8));

    const job = jobOn(state);
    this.#lit.update(p.board, job.done, dt);
    const { on } = this.#lit;
    at.snow?.light(on > 0 && !state.route ? leftAreas(state, at.data) : [], on);
    this.#held.after(on > 0);
    at.car?.light(job.lines.some((l) => l.id === 'car') ? on : 0);

    this.#placeShovels(state);
    this.#placeBodies(state);
    this.#playing(state, dt);
    this.#air(dt, drives ? null : cam);
    this.#porches(state, dt);
    for (const yard of this.#yards.values()) yard.blow(dt);
    this.#plows(state, dt);
    this.#throws(state, dt);
    this.#blows(this.#plumes[0], p, state, dt);
    this.#town.storeDoors(state.town?.door.open ?? 0);
    if (this.#town.garageDoor(state.town?.home?.open ?? 0)) this.#shadowDue = true;
    const { motor, town } = state;
    if (motor?.on && town)
      this.#knocked ??= this.#town.drivenAt(
        motor,
        rideOf(this.#data, motor.is).w,
        (x, z) => town.snow.at(state.snow.under, x, z).deep,
      );
    const deep = (x: number, z: number): number => town?.snow.at(state.snow.under, x, z).deep ?? 0;
    if (this.#town.farm(town?.fences ?? null, deep, dt)) this.#shadowDue = true;
    this.#town.update(dt);
    this.#particles.update(dt);
    this.#snowfall(dt, cam.position);

    this.#frame++;
    // Once they've stopped work, all that's left is snow melting under salt, far too slowly to see.
    const { kind } = p.act;
    const rolled = this.#held.rolled && !drives;
    if (rolled) this.#shadowDue = true;
    const calm = (kind === 'none' || kind === 'salt') && !state.bodies.length && !drives && !rolled;
    this.#calmS = calm ? this.#calmS + dt : 0;
    const { shadowHz, slowHz } = this.#tier;
    const slow = rolled || kind === 'blow' || kind === 'sweep';
    this.#castShadows(dt, this.#calmS > 1 ? MELT_HZ : slow ? slowHz : shadowHz);
    this.#peeks = this.#peek(state, cam);
    if (draw) this.#paint(cam);
  }

  /** Puts it all on the screen, by way of whatever this level does to a picture afterwards. */
  #paint(cam: THREE.PerspectiveCamera): void {
    const r = this.#renderer;
    if (!this.#finish.on && !this.#peeks) {
      r.render(this.#scene, cam);
      return;
    }
    r.info.autoReset = false;
    r.info.reset();
    this.#finish.begin();
    if (this.#peeks) this.#paintHome();
    r.render(this.#scene, cam);
    this.#finish.end(cam);
    r.autoClear = true;
    r.info.autoReset = true;
  }

  /** The garage first, and only where the way into it is, so the snow coming down can go in front of it. */
  #paintHome(): void {
    const r = this.#renderer;
    const garage = this.#garageView();
    r.autoClear = false;
    r.clear();
    // Its shadows are its own, and drawn only when something in there's moved.
    const { needsUpdate } = r.shadowMap;
    r.shadowMap.needsUpdate = this.#peekShade;
    this.#peekShade = false;
    const { x: w, y: h } = r.getDrawingBufferSize(new THREE.Vector2());
    const { x, y, z, w: tall } = garage.through(this.#eyes);
    r.state.setScissorTest(true);
    r.state.scissor(new THREE.Vector4(x * w - 1, y * h - 1, z * w + 2, tall * h + 2).round());
    r.render(garage.scene, this.#eyes);
    r.state.setScissorTest(false);
    r.shadowMap.needsUpdate = needsUpdate;
  }

  /**
   * Their own car, wherever it is, and the view from behind it while they're in it. Returns the ground the
   * shadows should cover then: what's ahead of the car.
   */
  #drive(state: GameState, dt: number): { x: number; z: number } | null {
    const { motor, town, player: p } = state;
    this.#rides(state, dt);
    const lies = (x: number, z: number): number => {
      const there = toYard(this.#at.place, { x, z });
      return state.snow.heightAt(there.x, there.z);
    };
    this.#tracks.settle(lies);
    if (!motor || !town || !this.#driving) {
      this.#held.group.visible = true;
      if (this.#camera.fov !== this.#fov) {
        this.#camera.fov = this.#fov;
        this.#camera.updateProjectionMatrix();
      }
      return null;
    }
    const puff = (b: Burst): void => {
      this.#puff(b);
    };
    this.#driving.update(state, motor, dt, puff, lies);
    this.#driving.idle(state, motor, dt, (b) => {
      this.#particles.burst(b);
    });
    this.#driving.aim(state, motor, this.#camera, this.#fov, dt);
    this.#held.group.visible = this.#driving.out < 0.02;
    if (!motor.on) return null;
    return { x: p.x + Math.sin(p.yaw) * 5, z: p.z - Math.cos(p.yaw) * 5 };
  }

  /**
   * Every tool of theirs, what's loaded in the back of what they drive, and who's called. Null for Arcade, where nobody has to think
   * about it.
   */
  carry(theirs: Pick<AtHome, 'tools' | 'load' | 'notes'> | null): void {
    this.#theirs = theirs;
  }
  #theirs: Pick<AtHome, 'tools' | 'load' | 'notes'> | null = null;

  #drivingView(): Driving {
    if (this.#driving) return this.#driving;
    const made = (this.#driving = new Driving(this.#data, this.#kit));
    made.also = this.#leaving;
    made.casts = this.#tier.rideShade;
    made.setLook(this.#look);
    this.#town.group.add(made.group);
    this.#settle();
    return made;
  }

  /** Whether everything there is to drive has been built. */
  ridesReady = false;

  /** What's on the sign on something that's for sale (whole dollars). */
  asking(is: VehicleId, price: number): void {
    this.#driving?.asks.set(is, price);
  }

  /** Builds it, one at a time, so none of it's left for the moment a job's laid out. */
  *raiseRides(): Generator<void> {
    for (const is of [
      'car',
      ...(Object.keys(this.#data.vehicles) as (keyof GameData['vehicles'])[]),
    ] as const) {
      this.#drivingView().build(is);
      yield;
    }
    void this.#warm(this.#drivingView().group);
    this.ridesReady = true;
  }

  /** Where to park for the job they're off to, and a line round whose house that is. */
  #marks(state: GameState, dt: number): void {
    const { town, motor, player } = state;
    const park = town?.park ?? null;
    if (!park && !this.#spot) return;
    if (!this.#spot || !this.#line) {
      this.#spot = new ParkSpot(this.#data, this.#noise);
      this.#line = new HouseLine(this.#data, (house) => this.#town.solidOf(house));
      this.#town.group.add(this.#spot.group, this.#line.mesh);
      void this.#warm(this.#spot.group);
      void this.#warm(this.#line.mesh);
    }
    const from = town && motor?.on ? motor : toTown(this.#at.place, player);
    const lies = (x: number, z: number): number => {
      const there = toYard(this.#at.place, { x, z });
      return state.snow.heightAt(there.x, there.z);
    };
    this.#spot.update(park, from, lies, dt);
    const { seenM } = this.#data.parking.house;
    this.#line.update(park, from, this.#camera, Math.min(seenM, this.#fog.far), dt);
  }
  #spot: ParkSpot | null = null;
  #line: HouseLine | null = null;

  /** Everything there is to drive, where it stands, with their tools in the back of theirs. */
  #rides(state: GameState, dt: number): void {
    const { motor, others, town } = state;
    const any = town !== null && (motor !== null || others.length > 0);
    if (this.#driving) this.#driving.group.visible = any;
    if (any) this.#drivingView();
    if (any) this.#driving?.stand(state, HAZE.value.y, dt);
    if (this.#driving?.fresh) {
      // Its paint's worked out now, and not the first time it comes out of the haze.
      this.#driving.fresh = false;
      this.#renderer.compile(this.#driving.group, this.#camera, this.#scene);
    }
    if (town) {
      const eye = toTown(town.place, state.player);
      const seenM = Math.min(this.#data.town.seenM, this.#fog.far);
      const moved = this.#leaving.update(state, eye, seenM, dt, (b) => {
        this.#particles.burst(b);
      });
      if (moved) this.#shadowDue ||= this.#frame % 12 === 0;
    }
    this.#marks(state, dt);
    if (!motor || !this.#driving) return;
    const home = this.#inside?.in === 'home' ? this.#garageView().stowed : null;
    // Whatever's in their hands isn't in there. At the wheel they've put it back.
    const hand = motor.on ? null : inHand(state);
    const load = home ?? (this.#theirs?.load ?? []).filter((t) => t !== hand);
    this.#driving.load(motor.is, load, home !== null);
  }

  /** The snow flying out of somebody's snowblower. */
  #blows(plume: BlowerPlume, player: Player, state: GameState, dt: number): void {
    const spout = spoutOf({ snow: state.snow, player }, this.#data);
    const { bladeW, blow } = this.#data.tools.shovels.blower;
    if (!spout || !blow) return;
    const { flow, farM, yaw } = player.blow;
    const { out } = blow;
    const jet: Jet = {
      ...{ spout, flow, plenty: 0.07, farM, size: 1, more: 1 },
      ...{ scatterM: out.scatterM, flightS: out.flightS, flightPerM: out.flightPerM },
      mouth: { ...player.digAt, yaw, w: bladeW },
    };
    this.#jet(plume, player.act.kind === 'blow' ? jet : null, state, dt);
  }

  #jet(plume: BlowerPlume, jet: Jet | null, state: GameState, dt: number): void {
    const lies = (x: number, z: number): number => state.snow.heightAt(x, z);
    const puff = (b: Burst): void => {
      this.#puff(b);
    };
    plume.update(jet, lies, puff, dt);
  }

  /** The big blower on the front of the truck, and the snow flying out of that. */
  #throws(state: GameState, dt: number): void {
    const { thrower: t, town, motor: m } = state;
    const on = onFront(state, t);
    if (this.#thrower) this.#thrower.group.visible = on !== null;
    if (!t || !on || !town) return;
    if (!this.#thrower) {
      this.#thrower = new ThrowerView(this.#data, this.#kit.gear, t);
      this.#thrower.casts = this.#tier.rideShade;
      this.#town.group.add(this.#thrower.group);
    }
    this.#thrower.update(t, on, on === m ? state.spareS : 0, dt);
    const { w, h, out } = this.#data.thrower;
    const here = <T extends { x: number; z: number; yaw: number }>(at: T): T => {
      const way = turned(town.place, { x: Math.sin(at.yaw), z: -Math.cos(at.yaw) });
      return { ...at, ...toYard(town.place, at), yaw: Math.atan2(way.x, -way.z) };
    };
    const jet: Jet = {
      ...{ spout: here(chuteAt(this.#data, on, t)), flow: t.flow, plenty: 1.6, farM: t.farM },
      ...{ scatterM: out.scatterM, flightS: out.flightS, flightPerM: out.flightPerM },
      ...{ size: 2.5, more: 1.7, highM: t.high - h },
      mouth: { ...here(mouthAt(on, t)), y: 0, w },
    };
    this.#jet(this.#plumes[2], on.on && t.down ? jet : null, state, dt);
  }

  /** The blade on the front of it, the snow it throws up, and what it's done to the road and to the yards along it. */
  #plows(state: GameState, dt: number, eyes: Flat = this.#camera.position): void {
    const { plow, town } = state;
    const motor = wearsPlow(state);
    const { roads } = this.#ground;
    if (this.#plow) this.#plow.group.visible = plow !== null && motor !== null;
    this.#selling(state, eyes);
    this.#trading(state, eyes);
    if (!town) return;
    const eye = toTown(this.#at.place, eyes);
    const seenM = Math.min(this.#data.town.seenM, this.#fog.far);
    if (town.snow.roads) roads?.update(town.snow.roads, town.snow.yards, eye, seenM);
    // What comes down once a road's signed for takes its shadow with it.
    const swept = state.route?.job.sweptS ?? 0;
    if (swept !== this.#swept) this.#shadowDue = true;
    this.#swept = swept;
    for (const [id, kept] of town.kept)
      if (kept.snowman?.stump && this.#yards.get(id)?.struck(dt)) this.#shadowDue = true;
    for (const [id, kept] of town.kept) {
      if (this.#frame % 2 && (plow?.takes || state.thrower?.flow)) break;
      const yard = kept.snow.plowed ? this.#yards.get(id) : undefined;
      if (!yard) continue;
      yard.trodden = true;
      yard.snow?.update();
    }
    if (!plow || !motor) {
      roads?.behind(null);
      return;
    }
    if (!this.#plow) {
      this.#plow = new PlowView(this.#data, this.#kit.gear, roads?.pile ?? null, plow);
      this.#plow.casts = this.#tier.rideShade;
      this.#town.group.add(this.#plow.group);
    }
    this.#plow.snow = roads?.pile ?? null;
    const lies = (x: number, z: number): number =>
      town.snow.yards(x, z) ?? town.snow.at(state.snow.under, x, z).deep;
    this.#plow.update(plow, motor, lies, motor === state.motor ? state.spareS : 0, dt);
    roads?.behind(this.#plow.piled ? this.#plow.at : null);
    this.#sprays(plow, motor, lies, dt);
  }

  /** What one of the mill guys has out behind his car, on a night when he's there. */
  #trading({ trunk, town }: GameState, eyes: Flat): void {
    if (trunk && town && !this.#trunk) {
      this.#trunk = new TrunkView(this.#data, this.#kit, trunk);
      this.#town.group.add(this.#trunk.group);
    }
    if (!this.#trunk) return;
    const eye = toTown(this.#at.place, eyes);
    this.#trunk.group.visible =
      trunk !== null && Math.hypot(trunk.x - eye.x, trunk.z - eye.z) < HAZE.value.y;
  }

  /** The one that's for sale, for as long as it is. */
  #selling({ sale, town }: GameState, eyes: Flat): void {
    if (sale && town && this.#sale?.what !== sale.what) {
      if (this.#sale) this.#town.group.remove(this.#sale.group);
      this.#sale = new GearForSale(this.#data, this.#kit, sale);
      this.#town.group.add(this.#sale.group);
    }
    if (!this.#sale) return;
    const eye = toTown(this.#at.place, eyes);
    this.#sale.group.visible =
      sale !== null && Math.hypot(sale.x - eye.x, sale.z - eye.z) < HAZE.value.y;
  }

  /** The crumbs, powder and lumps that come off the ends of the blade. */
  #sprays(plow: Plow, motor: Motor, lies: (x: number, z: number) => number, dt: number): void {
    const { place } = this.#at;
    this.#tumblers?.update(lies, dt);
    this.#spray.update(
      plow,
      motor,
      this.#plow?.ends ?? [0, 0],
      {
        lies,
        puff: (b) => {
          const { x, z } = toYard(place, b.at);
          const dir = b.dir && { ...turned(place, b.dir), y: b.dir.y };
          this.#puff({ ...b, at: { x, y: b.at.y, z }, ...(dir && { dir }) });
        },
        ...(this.#tumblers && {
          lump: (at: THREE.Vector3Like, go: THREE.Vector3Like) => this.#tumblers?.add(at, go),
        }),
      },
      dt,
    );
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
    this.#sight(cam.position);
    this.#over.position.set(cam.position.x, 0, cam.position.z);
    this.#at.snow?.setSpot(null, 0);
    // What the big blower is throwing is a good half of a picture of it.
    const thrown = (state.thrower?.flow ?? 0) > 0 ? [] : [this.#particles.points];
    const mine = [this.#held.group, this.#flakes, ...thrown];
    for (const m of mine) m.visible = false;
    this.#farShade.follow(cam.position, this.#sun, true, Infinity);
    this.#patches.ready(true);
    this.#renderer.shadowMap.needsUpdate = this.#sun.shadow.needsUpdate = true;
    this.#peeks = this.#peek(state, cam);
    this.#paint(cam);
    for (const m of mine) m.visible = true;
    const full = this.#full;
    const dpr = this.#dpr;
    this.resize(this.#size.w, this.#size.h, this.#ratio);
    this.#dpr = dpr;
    this.#full = full;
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

  /** Anything lit, in either player's hand, in the air or lying there fizzing. */
  #playing(state: GameState, dt: number): void {
    const theirs = this.#company && this.#friend;
    for (const [held, p] of [
      [this.#held, state.player],
      ...(theirs ? [[theirs.held, this.#company as Player] as const] : []),
    ] as const) {
      const { fuse, flame } = held.fire(p);
      if (fuse && dt > 0) this.#toys.fizz(fuse, dt);
      if (flame && dt > 0) this.#toys.flame(flame, dt);
    }
    if (state.ticks === 0) this.#toys.clear();
    this.#toys.update(
      state.bodies,
      (x, z) => state.snow.heightAt(x, z),
      dt,
      (where) => {
        this.#patches.part(where);
      },
    );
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
            new THREE.Vector3(
              size * 1.15,
              // Ice breaks into flat pieces.
              size * (0.4 + 0.3 * Math.sin(a) ** 2) * (1 - 0.6 * b.broken),
              size * 0.8,
            ),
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

  /** Whoever's out on their porch, and their breath. */
  #porches(state: GameState, dt: number): void {
    this.#neighbors.forEach((view, i) => {
      const n = state.neighbors[i];
      if (!n) return;
      const moved = view.update(n, state, dt, (b) => {
        this.#particles.burst(b);
      });
      if (moved && this.#at.id === n.house) this.#shadowDue = true;
    });
    this.#helped.update(state, dt);
    if (this.#met) return;
    this.#met = true;
    for (const { group } of this.#neighbors)
      this.#renderer.compile(group, this.#camera, this.#scene);
  }

  /** Breath in the cold, and smoke from the chimney. */
  #air(dt: number, cam: THREE.PerspectiveCamera | null): void {
    this.#breath -= dt;
    if (cam && this.#breath < 0) {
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
    this.#smokes(dt, this.#at);
  }

  /** Smoke from that house's chimney. */
  #smokes(dt: number, { chimney, place, id }: YardView): void {
    if (this.#helped.cold(id)) return;
    this.#stove.s -= dt;
    this.#smoke -= dt;
    if (this.#smoke >= 0) return;
    // There's a good deal more of it while the wood's catching, so nobody misses it.
    const thick = this.#stove.s > 0 && this.#stove.house === id;
    this.#smoke = thick ? 0.2 : 0.42;
    const wind = (this.#at.wind.headingDeg * Math.PI) / 180;
    this.#particles.burst({
      at: { ...toYard(this.#at.place, toTown(place, chimney)), y: chimney.y },
      n: 1,
      dir: { x: Math.cos(wind) * 0.9, y: thick ? 1.3 : 2.6, z: Math.sin(wind) * 0.9 },
      spread: 0.15,
      size: 0.75,
      life: thick ? 5 : 4.2,
      mist: 1,
      alpha: thick ? 0.6 : 0.34,
      ...(thick && { rises: 1.1, fluffy: true }),
    });
  }
}
