import { z } from 'zod';

const positive = z.number().positive();
const share = z.number().min(0).max(1);
const count = z.number().int().positive();
/** A colour as a 0xRRGGBB number. */
const colour = z.number().int().min(0).max(0xffffff);

/** The snow grid: a height for every spot, dug down and piled up. */
export const snowSchema = z.object({
  cols: count,
  rows: count,
  /** The size of one grid square. Smaller is crisper digging and more work. */
  cellM: positive,
  /** How deep it fell, how much that varies, and how quickly it varies across the ground. */
  depthM: positive,
  varyM: z.number().min(0),
  varyPerM: positive,
  /** Snow blown up against walls and fences: how much more, and how far out it reaches. */
  drift: z.object({ extraM: z.number().min(0), reachM: positive }),
  /** How much height packed-down snow loses (its amount never changes). */
  packSquash: z.number().min(0).max(0.9),
  /** The steepest slope (rise over run) that holds: untouched snow, and snow that's been dug. */
  slopeFresh: positive,
  slopeLoose: positive,
  /** How much the slope that holds varies from square to square, so piles look tumbled. */
  slopeCrag: share,
  settle: z.object({ passes: count, share: z.number().positive().max(0.25), minM: positive }),
  /** How "dug up" snow looks and behaves after each thing that touches it (0 fresh, 1 loose). */
  churn: z.object({ byCut: share, byShave: share, byAdd: share }),
});

const spot = z.object({ x: z.number(), z: z.number() });
/** A box standing on the ground: its middle, its size, and its height. */
export const boxSchema = spot.extend({ w: positive, d: positive, h: positive });
const patch = spot.extend({ w: positive, d: positive });

export const yardSchema = z.object({
  seed: z.string().min(1),
  /** Where the player can walk. */
  walk: z.object({ minX: z.number(), maxX: z.number(), minZ: z.number(), maxZ: z.number() }),
  spawn: spot.extend({ yawDeg: z.number(), pitchDeg: z.number() }),
  boxes: z.object({
    house: boxSchema,
    porch: boxSchema,
    garage: boxSchema,
    car: boxSchema,
    fenceWest: boxSchema,
    fenceEast: boxSchema,
    fenceSouthWest: boxSchema,
    fenceSouth: boxSchema,
    fenceSouthEast: boxSchema,
  }),
  posts: z.array(
    spot.extend({ kind: z.enum(['pine', 'bare', 'mailbox']), r: positive, h: positive }),
  ),
  driveway: patch.extend({ lessM: z.number().min(0) }),
  path: patch,
  /** The bank the snowplough left across the end of the driveway. */
  plowBank: patch.extend({ extraM: positive }),
  shovelSpots: z.array(spot.extend({ shovel: z.enum(['red', 'steel']), yawDeg: z.number() })),
  snowman: spot.extend({ yawDeg: z.number() }),
});

export const playerSchema = z.object({
  radiusM: positive,
  eyeM: positive,
  walkMps: positive,
  runMps: positive,
  accelPerS: positive,
  /** How much slower deep snow makes you, and how far you must sink for the full slowdown. */
  deepSlow: share,
  deepM: positive,
  /** The tallest rise you can step up within `probeM`, and how much a climb slows you. */
  climbM: positive,
  probeM: positive,
  climbSlow: share,
  heightPerS: positive,
  pitchMinDeg: z.number().min(-89).max(0),
  pitchMaxDeg: z.number().min(0).max(89),
  /** Footprints: how far apart, how far to each side, how big, and how hard they pack. */
  step: z.object({
    strideM: positive,
    runStrideM: positive,
    sideM: positive,
    radiusM: positive,
    pack: share,
  }),
  /** Stamina runs from 0 to 1. */
  stamina: z.object({
    regenPerS: positive,
    regenDelayS: z.number().min(0),
    runPerS: positive,
    throwSoft: share,
    throwHard: share,
  }),
});

/** A digging tool. Quality is how fast it cuts and how much it lifts. */
export const toolSchema = z.object({
  name: z.string().min(1),
  bladeW: positive,
  bladeL: positive,
  /** How deep under the surface it bites (m). */
  biteM: positive,
  /** How far one scoop pushes, on top of any walking (m). Negative pulls toward you. */
  strokeM: z.number(),
  /** How fast it pushes when empty (m/s). A full blade goes at about half that. */
  pushMps: positive,
  /** Getting it into the snow, and getting the load up. */
  plungeS: positive,
  liftS: positive,
  /** The most it lifts in one scoop (cubic metres). */
  liftM3: positive,
});

export const toolsSchema = z.object({
  minReachM: positive,
  reachM: positive,
  hands: toolSchema,
  shovels: z.object({ red: toolSchema, steel: toolSchema }),
  /** How soft the edge of a cut is. */
  edgeM: positive,
  /** Hold the button and the blade stays down until it's full, you look away, or you rest this long. */
  restS: positive,
  lookUpDeg: positive,
  turnDeg: positive,
  /** Once it's in, a scoop always goes at least this share of its stroke, so a tap still digs. */
  leastStroke: share,
  /** A shovel goes in at a slant, and cuts a ramp this long behind its edge. */
  entryM: positive,
  /** The share of the snow that rolls off the sides instead of riding the blade. */
  spill: share,
  /** How quickly the blade's level follows the ground, up and down (rise over run). */
  followUp: positive,
  followDown: positive,
  /** Tossing a load: it lands where you aim, up to reachM away. Nearer than gentleM it's tipped out. */
  toss: z.object({
    /** The share of a lift that has to happen before the snow can be thrown. */
    afterLift: share,
    releaseS: positive,
    /** When the next scoop can start, and when the arms are back. */
    againS: positive,
    totalS: positive,
    gentleM: positive,
    reachM: positive,
    minM: positive,
    flightS: positive,
    flightPerM: positive,
  }),
  /** A tossed load flies as clumps of about m3Each, and each lands as a mound spreadM wide. */
  clump: z.object({ m3Each: positive, max: count, scatterM: positive, spreadM: positive }),
  grabM: positive,
  putDownM: positive,
});

export const throwingSchema = z.object({
  ballR: positive,
  ballM3: positive,
  /** Scooping up a handful near you, how far in front, and how far it looks for snow. */
  gatherS: positive,
  /** When, in a gather, the hand closes on the snow. */
  scoopS: positive,
  nearM: positive,
  nearSearchM: positive,
  /** Taking out one you carry. */
  drawS: positive,
  /** A full windup. Then, from letting go of the button: when the ball leaves, and when the arm is back. */
  windS: positive,
  releaseS: positive,
  recoverS: positive,
  slowMps: positive,
  fastMps: positive,
  /** A throw leaves a little above where you look, as an arm does. */
  liftDeg: z.number(),
  handM: z.object({ right: z.number(), up: z.number(), ahead: z.number() }),
  gravity: positive,
  lifeS: positive,
  /** Snowballs you can carry with no container, and the time to pack an armful into them. */
  pocket: count,
  packS: positive,
  /** A throw at or over this much power is a hard one. */
  hardPower: share,
});

const ballPart = z.object({ r: positive, y: positive, hp: z.number().int().min(0) });
export const snowmanSchema = z.object({
  base: ballPart,
  middle: ballPart,
  head: ballPart,
  hat: z.object({ r: positive, y: positive }),
  /** Hits a hard throw is worth. A regular one is worth 1. */
  hardDamage: count,
  spillM3: z.object({ head: positive, middle: positive }),
  rebuildS: positive,
  rebuildClearM: positive,
});

/** A place to clear. Pay, supplies and more jobs can hang off this later. */
export const jobSchema = z.object({
  name: z.string().min(1),
  /** Which paved part of the yard, and the shovel you start with. */
  area: z.enum(['path', 'driveway']),
  shovel: z.enum(['red', 'steel']),
  /** A spot counts as clear with less snow than this. The outermost edge isn't counted. */
  clearM: positive,
  insetM: z.number().min(0),
  /** The share that finishes it, and how long the last scraps take to blow away. */
  doneShare: share,
  sweepS: positive,
  /** How often it's measured (ticks). */
  everyTicks: count,
  /** The orange markers along both edges: how far apart, how far out, how tall. */
  stakes: z.object({ everyM: positive, outM: z.number().min(0), highM: positive }),
});

export const timingSchema = z.object({
  /** Longest frame step the rules accept (s): a hitch or a backgrounded tab can't jump the game. */
  maxStepS: positive,
  /** The rules always run in steps of this length, so the same input plays out the same way. */
  tickS: positive,
});

/** The playtest log, kept on the player's device (src/view/playtest.ts). */
export const logsSchema = z.object({
  /** The device's database for it, and how many lines it keeps (the oldest go first). */
  dbName: z.string().min(1),
  keepEvents: count,
  /** A saved log is called `<filePrefix>-<time>.json.txt`. */
  filePrefix: z.string().min(1),
  /** How often a job says how far along it is (s of work). */
  progressS: positive,
  /** Sending one: qc-kit's UploadRules, then how many the site takes a day and how close together. */
  upload: z.object({
    maxBytes: count,
    keepDays: count,
    codeLength: z.number().int().min(4),
    branchChars: count,
    perDay: count.max(1000),
    waitS: count,
  }),
  /** Frame rates (qc-kit's RecorderRules): a line at most every sampleS, skipping gaps over pauseMs. */
  frames: z.object({ sampleS: positive, minS: positive, slowMs: positive, pauseMs: positive }),
});

const tier = z.object({
  maxPixelRatio: z.number().min(1).max(4),
  shadowPx: count,
  /** Shadows are redrawn at most every this many frames while something moves. */
  shadowEvery: count,
  /** Snow away from the player is drawn at every 2nd or 3rd grid square. */
  snowStep: z.union([z.literal(2), z.literal(3)]),
  flakes: count,
  farPines: count,
  antialias: z.boolean(),
});

export const lookSchema = z.object({
  sun: z.object({ x: z.number(), y: positive, z: z.number(), colour, strength: positive }),
  sky: z.object({ top: colour, middle: colour, low: colour, glow: colour }),
  ambient: z.object({ sky: colour, ground: colour, strength: positive }),
  fog: z.object({ colour, nearM: positive, farM: positive }),
  exposure: positive,
  snow: z.object({ fresh: colour, churned: colour, deep: colour, sparkle: z.number().min(0) }),
  ground: z.object({ grass: colour, grassDark: colour, drive: colour, path: colour }),
  /**
   * Up-and-down field of view: a phone upright, a phone on its side, and a PC. The side-to-side view
   * never passes `acrossDeg`.
   */
  fov: z.object({
    uprightDeg: positive,
    sidewaysDeg: positive,
    wideDeg: positive,
    acrossDeg: positive,
  }),
  /** Tiers change only what's drawn, never the rules. */
  tiers: z.object({ phone: tier, pc: tier }),
  /** Below this frame rate the picture gets a little softer, down to minPixelRatio. */
  slowFps: positive,
  minPixelRatio: positive,
  screen: z.object({
    /** The progress ring: how long it lingers (s), the least change that counts, and when it stays. */
    ringS: positive,
    ringMove: share,
    ringStaysAt: share,
    /** How long a hint stays up (s). */
    hintS: positive,
    /** A button's label goes once it's been used this often, or has been up this long (s). */
    labelUses: z.number().int().min(1),
    labelS: positive,
  }),
});

export const controlsSchema = z.object({
  touch: z.object({
    radPerPx: positive,
    perShortSidePx: positive,
    aimBoost: positive,
    reachPx: positive,
  }),
  mouseRadPerPx: positive,
  keyRadPerS: positive,
  /** Turning slows to this share while digging or winding up, for a steadier aim. */
  busySlow: share,
  edge: z.object({ fromPx: positive, px: positive, radPerS: positive }),
  /** Within `snapDeg` of straight ahead, back or sideways, walking goes dead straight. */
  stick: z.object({
    dead: share,
    curve: positive,
    snapDeg: z.number().min(0).max(40),
    /** Pushing the stick this far runs. */
    runAt: share,
  }),
  pad: z.object({
    /** A thumbstick's dead middle, and the least it's expected to reach at the rim (it learns more). */
    dead: share,
    reach: share,
    curve: positive,
    turnRadPerS: positive,
    tiltRadPerS: positive,
    /** Held hard over for `swingS`, turning speeds up this many times. */
    swing: z.number().min(1),
    swingS: positive,
    /** How far in a trigger counts as pressed, and how far out as let go. */
    pressAt: share,
    letGoAt: share,
  }),
  /** How long a tap on a small button stays pressed (s). */
  tapS: positive,
  sensitivity: z.object({ min: positive, max: positive, start: positive }),
});

export const gameDataShape = z.object({
  snow: snowSchema,
  yard: yardSchema,
  player: playerSchema,
  tools: toolsSchema,
  throwing: throwingSchema,
  snowman: snowmanSchema,
  jobs: z.tuple([jobSchema]).rest(jobSchema),
  timing: timingSchema,
  logs: logsSchema,
  look: lookSchema,
  controls: controlsSchema,
});

/** The data as written in src/data (before validation). */
export type GameDataInput = z.input<typeof gameDataShape>;
/** The validated data the game reads. */
export type GameData = z.output<typeof gameDataShape>;
export type Box = z.output<typeof boxSchema>;
export type Tool = z.output<typeof toolSchema>;
export type ShovelId = keyof GameData['tools']['shovels'];
export type Tier = z.output<typeof tier>;
