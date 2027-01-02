import type { GameData, ShovelId, SnowmanKind, ToolId, ToyId } from '../data';
import { CarSnow, type Face } from './carSnow';
import type { GameEvent } from './events';
import { newJob, type Job } from './job';
import { type Neighbor, newNeighbors } from './neighbors';
import { allTools } from './recipe';
import { Rng } from './rng';
import type { Motor } from './drive';
import type { Plow } from './plow';
import type { GearStand } from './gearSale';
import type { Trunk } from './trunk';
import type { Around } from './roam';
import type { Purse } from './purse';
import type { RouteJob } from './route';
import type { StuckPile } from './stuckPiles';
import type { Thrower } from './thrower';
import type { Drop } from './treads';
import { newSnowman, type Snowman } from './snowman';
import { SnowField } from './snowField';

/** What the player is pressing this tick. A phone, a keyboard, a bot or a server can all fill it in. */
export interface Input {
  /** Right and forward, each -1 to 1. */
  moveX: number;
  moveZ: number;
  run: boolean;
  /** Off the ground. Held, a trampoline goes on bouncing. */
  jump: boolean;
  /** Where they look (radians). Yaw 0 faces north, and turning right is positive. */
  yaw: number;
  pitch: number;
  /** The big button and the small one. Each changes with what's held. */
  main: boolean;
  second: boolean;
  /** Pick up or put down a shovel, or change tools while there's no putting them down. */
  grab: boolean;
  /** Back to the tool they had before this one. */
  swap: boolean;
  /** Straight to this tool, picked off the wheel. */
  pick: ToolId | null;
  /** Make snowballs from the snow near you, or from the ones you carry. */
  source: boolean;
  /** On to the next tool, and `toolBack` goes the other way round. */
  tool: boolean;
  toolBack: boolean;
  /** With a load up on a shovel, roll it over and tip the snow out to that side. */
  dumpLeft: boolean;
  dumpRight: boolean;
  /** With the snowblower, swing its chute round to throw to that side. */
  chuteLeft: boolean;
  chuteRight: boolean;
  /** Bring the clipboard up, or put it away. */
  board: boolean;
  /** They've signed it some way of their own, all in one go: with a finger, say. */
  sign: boolean;
  /** In the car: go, or stop and back up (-1 to 1), and let the back of it slide. */
  gas: number;
  slide: boolean;
  /** With a plow on it, or the big blower: that up or down, and round to throw to that side. */
  blade: boolean;
  bladeLeft: boolean;
  bladeRight: boolean;
  /** At the wheel: the opener for the garage door at home. */
  opener: boolean;
  /** At the wheel: on to the next of what the GPS can show. */
  gps: boolean;
}

export const IDLE: Input = {
  moveX: 0,
  moveZ: 0,
  run: false,
  jump: false,
  yaw: 0,
  pitch: 0,
  main: false,
  second: false,
  grab: false,
  swap: false,
  pick: null,
  source: false,
  tool: false,
  toolBack: false,
  dumpLeft: false,
  dumpRight: false,
  chuteLeft: false,
  chuteRight: false,
  board: false,
  sign: false,
  gas: 0,
  slide: false,
  blade: false,
  bladeLeft: false,
  bladeRight: false,
  opener: false,
  gps: false,
};

export type ActKind =
  | 'none'
  | 'dig'
  | 'lift'
  | 'toss'
  | 'dump'
  | 'gather'
  | 'draw'
  | 'wind'
  | 'throw'
  | 'pack'
  | 'sweep'
  | 'shove'
  | 'heave'
  | 'blow'
  | 'chop'
  | 'salt'
  | 'light';

export interface Player {
  x: number;
  z: number;
  /** Where the feet are, eased, so footsteps and piles don't jolt the view. */
  y: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  /** How far into the snow the feet are (m). */
  sunkM: number;
  /** How far off that they are (m): up in the air, or a little below it as their knees or a trampoline give. */
  up: number;
  hop: Hop;
  strideM: number;
  leftFoot: boolean;
  stamina: number;
  restS: number;
  /** The shovel in hand, or null for bare hands. */
  shovel: ShovelId | null;
  /** The snow brush is out. The shovel they carry meanwhile, if they do. */
  brush: boolean;
  /** The salt spreader is out. */
  salting: boolean;
  /** One of the toys is out, and how much of its fuse is left once it's lit (s). */
  toy: ToyId | null;
  lit: number | null;
  /** Snow on the shovel or in the arms (m³). */
  load: number;
  /** Which side of the blade the load came on, on average: -1 is the left end, 0 even, 1 the right. */
  lean: number;
  /** How much of the load is slush, how much broken ice, and how hard a pusher had packed it (0 to 1). */
  wet: number;
  broken: number;
  packed: number;
  /** How much of the room the load takes up is snow or ice, and not gaps between slabs (0 to 1). */
  solid: number;
  /** A snowball in the hand, ready to throw. */
  ball: boolean;
  /** Snowballs carried for later. */
  pocket: number;
  source: 'near' | 'carried';
  act: { kind: ActKind; s: number; done: boolean };
  /** The windup, 0 to 1. */
  power: number;
  /** Where the front edge of the blade (or the hands) is working, and how low. */
  digAt: { x: number; y: number; z: number };
  /**
   * The scoop under way. `reach` is how far ahead of the feet the edge is, `arm` how much of that the
   * arms have pushed, and `pushed` how far the blade has gone in all, walking included.
   */
  scoop: {
    reach: number;
    arm: number;
    pushed: number;
    /** What the blade cut on its way in and has yet to ride up onto it (m³). */
    entry?: number;
    /** Which side of the blade that's on (-1 to 1). */
    entryLean?: number;
    spill: number;
    yaw: number;
    pitch: number;
    restS: number;
    /** It has run into the car. */
    bumped: boolean;
    /** It's pushing a step clear, off the front of it (treads.ts), and isn't an ordinary scoop at all. */
    drop?: Drop | null;
    /** The button's been down since it did a step this high (m), so it goes on to the next one down as they come to it. */
    onward?: number | null;
    /** The spot it's going in at, when that's the edge of a hole in the ice. */
    under: { x: number; z: number } | null;
    /**
     * Wiggling in under some plates of ice: for how long (s), how many half wiggles, how loose it is by now (0 to
     * 1), and how open its sides were. `sinceS` is how long ago the last slab came up.
     */
    work: {
      on: boolean;
      plates: readonly number[];
      s: number;
      wiggle: number;
      loose: number;
      open: number;
      sinceS: number;
    };
  };
  /**
   * The brush on the car: `x, y, z` is where the head has got to, and the rest which way the skin faces there and which way the head is going. `head` is the way its long side
   * faces, `pace` how fast the arm is moving it (m/s), `push` the snow riding in front of it (m³), and
   * `hopS` how long until it touches down.
   */
  sweep: {
    on: boolean;
    face: Face;
    x: number;
    y: number;
    z: number;
    nx: number;
    ny: number;
    nz: number;
    go: { x: number; y: number; z: number };
    head: { x: number; y: number; z: number };
    speed: number;
    pace: number;
    push: number;
    hopS: number;
  };
  /**
   * The pusher at work: how far ahead its edge is, the pile in front of it (kg), and how hard that is to
   * move (0 to 1, where it stops). `moved` is what it has shoved along so far (m³).
   */
  shove: {
    reach: number;
    kg: number;
    strain: number;
    /** The hardest it has pushed back in this push, easing off with every step. */
    worst: number;
    stuck: boolean;
    /** It's up against a pile that got too heavy before, and hasn't been dug down since. */
    refused: boolean;
    moved: number;
    /** This push so far: seconds, metres, the heaviest it got, how far it had gone when it stuck, and any running. */
    s: number;
    wentM: number;
    maxKg: number;
    stuckM: number;
    ran: boolean;
    /**
     * Seconds into a short shove of the arms, or into the lull before the next, and where the arms were.
     * Null until they've stretched all the way out once.
     */
    beat: { shoving: boolean; s: number; from: number } | null;
    /** How far this push has moved snow along, east and south (m). The blade can shift and move none. */
    shoved: { x: number; z: number };
    /**
     * Which side they've turned the blade to so the snow rolls off it there: left (-1), neither or right (1). And how far
     * round it is (radians). It stays like that from one push to the next.
     */
    way: -1 | 0 | 1;
    angle: number;
    /** They have to let go of a button before it turns any further. */
    spent: { left: boolean; right: boolean };
  };
  /** The snowblower, whenever it's what they have in front of them. */
  blow: Blow;
  /** Where a toss is going: settled the moment it starts. `gentle` is 1 for tipping it out close by. */
  tossTo: { x: number; y: number; z: number; gentle: number };
  /** Which way they're tipping a load out (-1 is left), and whether they've asked for it and it's still coming up. */
  dumpTo: -1 | 1;
  dumpDue: boolean;
  /** A press does one job. These stay set until the button comes up. */
  mainSpent: boolean;
  secondSpent: boolean;
  grabSpent: boolean;
  swapSpent: boolean;
  pickSpent: boolean;
  /** Picked off the wheel, and waiting for their hands to be free. */
  pickDue: ToolId | null;
  /** What they had in hand before this. */
  hadTool: ToolId | null;
  sourceSpent: boolean;
  toolSpent: boolean;
  dumpSpent: boolean;
  boardSpent: boolean;
  /** The clipboard is up in front of them, or will be as soon as their hands are free. */
  board: boolean;
  boardDue: boolean;
}

/** Getting off the ground (hop.ts). */
export interface Hop {
  /** Feet on the ground, up in the air, or down in the mat of a trampoline on the way to the next bounce. */
  at: 'ground' | 'air' | 'mat';
  /** How fast they're going up (m/s), how high their feet are over everything (m), and how stiffly the mat's pushing back. */
  mps: number;
  y: number;
  stiff: number;
  /** They'd the button down when the mat was lowest. */
  asked: boolean;
  /** How many bounces it's been without stopping. */
  bounces: number;
  /** They have to let go of the button before the next hop. */
  spent: boolean;
  /** How much of the mat under them was clear when they last looked (0 to 1). Null with no mat under them. */
  clear: number | null;
}

export const newHop = (): Hop => ({
  ...{ at: 'ground', mps: 0, y: 0, stiff: 0, asked: false, bounces: 0, spent: false, clear: null },
});

export interface Blow {
  /** The way it's pointing (radians), which takes a moment to follow the way they look. */
  yaw: number;
  /** How far ahead of the feet its mouth is (m), and what's keeping it from going on, if anything is. */
  reach: number;
  blocked: 'step' | 'wall' | null;
  /** Which way they've set the chute, -1 for left, and how far round it has got (radians). */
  way: -1 | 0 | 1;
  chute: number;
  /** How fast it's pulling (m/s), how hard it's working (0 to 1), and what's coming out of it (m³ a second). */
  mps: number;
  strain: number;
  flow: number;
  /** How far what comes out goes (m), short of any fence. */
  farM: number;
  /** What it has eaten and not thrown yet (m³), what that's like, and how long till it goes (s). */
  held: number;
  wet: number;
  broken: number;
  packed: number;
  dueS: number;
  /** This go so far: metres, and what it has thrown (m³). */
  wentM: number;
  moved: number;
  /** A press does one job. */
  spent: { left: boolean; right: boolean };
}

export interface ShovelItem {
  id: ShovelId;
  x: number;
  z: number;
  y: number;
  yaw: number;
  held: boolean;
}

export type BodyKind = 'ball' | 'clump' | 'head' | 'hat' | 'arm' | 'toy';

/** Something in the air (or a hat lying in the snow). */
export interface Body {
  id: number;
  kind: BodyKind;
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  r: number;
  /** Snow it carries (m³), for what it leaves where it lands. */
  volume: number;
  power: number;
  /** The share of it that's slush, or broken ice, and how packed it is. */
  wet: number;
  broken: number;
  packed: number;
  ageS: number;
  resting: boolean;
  fromX: number;
  fromZ: number;
  /** It came out of a snowblower, so it comes down as part of a stream and not as a lump of its own. */
  blown?: true;
  /** One of the toys, and how long till it goes off (s). `perched` is lying on something that isn't snow. */
  toy?: ToyId;
  fuseS?: number;
  perched?: boolean;
  /** What's come off a snowman, and which one it was. */
  man?: SnowmanKind;
  /** It's stuck in the side of a snowman. */
  inMan?: boolean;
  /** Another player threw it. It only flies here: what it does where it lands is done in their game. */
  theirs?: boolean;
}

export interface GameState {
  elapsedS: number;
  ticks: number;
  /** Time not yet played out in whole ticks. */
  spareS: number;
  rng: Rng;
  snow: SnowField;
  /** The snow on the parked car. */
  car: CarSnow;
  /** How much of the car is clear (0 to 1), and whether that's been called out. */
  carShare: number;
  carDone: boolean;
  /** They're standing close enough to work on it. */
  byCar: boolean;
  player: Player;
  /** Everything they brought along. The first shovel is the one they start with. */
  tools: readonly ToolId[];
  /** They've snowshoes on. */
  snowshoes: boolean;
  /** What they can spend while they work, and what's in their pockets. Null where nothing costs (purse.ts). */
  purse: Purse | null;
  shovels: ShovelItem[];
  /** Piles too heavy for the pusher, by number, until a shovel takes them down. */
  stuckPiles: { made: number; list: Map<number, StuckPile> };
  bodies: Body[];
  nextBody: number;
  /** The one in this yard, if anybody's made one. */
  snowman: Snowman | null;
  /** The icy patch, as shares of what there was: ice left, ice in plain sight, and slush. */
  ice: { left: number; shown: number; slush: number; seen: boolean; told: boolean };
  job: Job;
  /** The road they're here to plow, if that's the job. Nobody has asked for any of the yards then. */
  route: RouteJob | null;
  /** The town round this yard, or null if the yard's all there is and they can't leave it. */
  town: Around | null;
  /** What they're driving, or came in, wherever in the town that is. Null if they've only got their feet. */
  motor: Motor | null;
  /** The blade on the front of it, if it has one. */
  plow: Plow | null;
  /** Or the big blower, which goes on in place of that. */
  thrower: Thrower | null;
  /** What's for sale for the front of a truck, if anything is. */
  sale: GearStand | null;
  /** Whoever's selling something out of their trunk tonight. */
  trunk: Trunk | null;
  /** Anything else to drive that's standing about: another of theirs, or something for sale. */
  others: Motor[];
  /** Where the other player is, while two share the yard. */
  friend: { x: number; z: number } | null;
  /** Whoever's out on their porch, wherever in the town that is. */
  neighbors: Neighbor[];
  /** Everything since the view last looked. */
  events: GameEvent[];
  last: Input;
}

export const noWork = (): Player['scoop']['work'] => ({
  on: false,
  plates: [],
  s: 0,
  wiggle: 0,
  loose: 0,
  open: 0,
  sinceS: Infinity,
});

export function newBlow(data: GameData, yaw: number): Blow {
  const { blow } = data.tools.shovels.blower;
  return {
    yaw,
    reach: blow?.nearM ?? 1,
    blocked: null,
    way: (blow?.chute.starts ?? 0) as Blow['way'],
    chute: 0,
    mps: 0,
    strain: 0,
    flow: 0,
    farM: 0,
    held: 0,
    wet: 0,
    broken: 0,
    packed: 0,
    dueS: 0,
    wentM: 0,
    moved: 0,
    spent: { left: false, right: false },
  };
}

/** A fresh yard. The same seed and the same input always play out the same way. */
export function newGame(
  data: GameData,
  seed: number | string,
  snow = new SnowField(data),
  car = new CarSnow(data, snow.storm),
  tools: readonly ToolId[] = allTools(data, snow.icy),
  job = 0,
): GameState {
  const { shovelSpots } = data.yard;
  const spawn = data.jobs[job]?.spawn ?? data.yard.spawn;
  const brought = tools.filter((t): t is ShovelId => t in data.tools.shovels);
  const yaw = (spawn.yawDeg * Math.PI) / 180;
  const pitch = (spawn.pitchDeg * Math.PI) / 180;
  // It's the same car from yard to yard, and in some of them it isn't there.
  car.shape.gone = data.yard.noCar;
  return {
    elapsedS: 0,
    ticks: 0,
    spareS: 0,
    rng: new Rng(seed),
    snow,
    car,
    carShare: 0,
    carDone: false,
    byCar: false,
    player: {
      x: spawn.x,
      z: spawn.z,
      y: snow.heightAt(spawn.x, spawn.z, true),
      vx: 0,
      vz: 0,
      yaw,
      pitch,
      sunkM: 0,
      up: 0,
      hop: newHop(),
      strideM: 0,
      leftFoot: false,
      stamina: 1,
      restS: 0,
      shovel: brought[0] ?? null,
      brush: false,
      salting: false,
      toy: null,
      lit: null,
      load: 0,
      lean: 0,
      wet: 0,
      broken: 0,
      packed: 0,
      solid: 1,
      ball: false,
      pocket: 0,
      source: 'near',
      act: { kind: 'none', s: 0, done: false },
      power: 0,
      digAt: { x: spawn.x, y: 0, z: spawn.z },
      scoop: {
        reach: 1,
        arm: 0,
        pushed: 0,
        spill: 0,
        yaw,
        pitch,
        restS: 0,
        bumped: false,
        under: null,
        work: noWork(),
      },
      sweep: {
        on: false,
        face: 'top',
        x: 0,
        y: 0,
        z: 0,
        nx: 0,
        ny: 1,
        nz: 0,
        go: { x: 1, y: 0, z: 0 },
        head: { x: 0, y: 0, z: 1 },
        speed: 0,
        pace: 0,
        push: 0,
        hopS: 0,
      },
      shove: {
        reach: 1,
        kg: 0,
        strain: 0,
        worst: 0,
        stuck: false,
        refused: false,
        moved: 0,
        s: 0,
        wentM: 0,
        maxKg: 0,
        stuckM: 0,
        ran: false,
        beat: null,
        shoved: { x: 0, z: 0 },
        way: 0,
        angle: 0,
        spent: { left: false, right: false },
      },
      blow: newBlow(data, yaw),
      tossTo: { x: spawn.x, y: 0, z: spawn.z, gentle: 0 },
      dumpTo: -1,
      dumpDue: false,
      mainSpent: false,
      secondSpent: false,
      grabSpent: false,
      swapSpent: false,
      pickSpent: false,
      pickDue: null,
      hadTool: null,
      sourceSpent: false,
      toolSpent: false,
      dumpSpent: false,
      boardSpent: false,
      board: false,
      boardDue: false,
    },
    tools,
    snowshoes: false,
    purse: null,
    shovels: [
      ...brought.map((id) => ({ id, x: spawn.x, z: spawn.z, y: 0, yaw, held: true })),
      ...shovelSpots.map((s) => ({
        id: s.shovel,
        x: s.x,
        z: s.z,
        y: snow.heightAt(s.x, s.z),
        yaw: (s.yawDeg * Math.PI) / 180,
        held: false,
      })),
    ],
    stuckPiles: { made: 0, list: new Map() },
    bodies: [],
    nextBody: 1,
    snowman: newSnowman(data),
    ice: { left: snow.icy ? 1 : 0, shown: 0, slush: 0, seen: false, told: false },
    job: newJob(data, tools, job),
    route: null,
    town: null,
    motor: null,
    plow: null,
    thrower: null,
    sale: null,
    trunk: null,
    others: [],
    friend: null,
    neighbors: newNeighbors(data),
    events: [],
    last: { ...IDLE, yaw, pitch },
  };
}

/** Starts the yard over in place, under the same storm or another, so everything holding on to this state sees the fresh one. */
export function restart(
  state: GameState,
  data: GameData,
  seed: number | string,
  storm = state.snow.storm,
  icy = state.snow.icy,
  tools = allTools(data, icy),
  job = 0,
): void {
  state.snow.fall(storm, icy, job);
  state.car.fall(storm);
  const { town, motor, plow, thrower, sale, trunk, others, purse } = state;
  Object.assign(state, newGame(data, seed, state.snow, state.car, tools, job), {
    town,
    motor,
    plow,
    thrower,
    sale,
    trunk,
    others,
    purse,
  });
}
