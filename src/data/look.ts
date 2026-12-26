import type { GameDataInput } from './schema';

// How it's drawn, and how the controls feel. None of this changes the rules.
export const look = {
  // Where the sun is, seen from the yard: low in the south-west, a winter afternoon.
  sun: { x: -0.66, y: 0.44, z: 0.6, colour: 0xffdcae, strength: 4.9 },
  sky: { top: 0x3f7fc8, middle: 0x9cc6ea, low: 0xf6dfc6, glow: 0xffe9c4, clear: 1 },
  ambient: { sky: 0x86b2ee, ground: 0xb9c6dc, strength: 1.55 },
  fog: { colour: 0xcfdcea, nearM: 26, farM: 135 },
  exposure: 1.02,
  snow: { fresh: 0xf4f7ff, churned: 0xe3ebf8, deep: 0x7fa3dc, sparkle: 2.4 },
  car: { paint: 0x1d4a4f },
  ground: { grass: 0xa09a5c, grassDark: 0x6c7040, drive: 0x747882, path: 0xb4b1aa },
  flakes: { share: 1, size: 1, fall: 1 },
  fov: { uprightDeg: 80, sidewaysDeg: 58, wideDeg: 66, acrossDeg: 104 },
  tiers: {
    phone: {
      maxPixelRatio: 1.7,
      shadowPx: 1024,
      shadowEvery: 2,
      snowStep: 3,
      flakes: 500,
      farPines: 46,
      antialias: true,
    },
    pc: {
      maxPixelRatio: 2,
      shadowPx: 2048,
      shadowEvery: 1,
      snowStep: 2,
      flakes: 1400,
      farPines: 110,
      antialias: true,
    },
  },
  slowFps: 42,
  minPixelRatio: 0.9,
  // What's written over the yard, and how soon it gets out of the way. The ring shows while they're
  // clearing and for ringS after, and from ringStaysAt it stays up to help find the last scraps.
  screen: { ringS: 3, ringMove: 0.002, ringStaysAt: 0.9, hintS: 6, labelUses: 3, labelS: 25 },
} satisfies GameDataInput['look'];

export const controls = {
  // Turning per pixel of thumb travel, on a screen whose short side is `perShortSidePx`. With a load
  // up and ready to throw, a small slide turns further. `reachPx` is the stick's rim.
  touch: { radPerPx: 0.0062, perShortSidePx: 390, aimBoost: 1.35, reachPx: 52 },
  mouseRadPerPx: 0.0021,
  // The wheel changes tools once for each turn of it, and a turn is over after this long at rest.
  wheelMs: 220,
  keyRadPerS: 1.9,
  busySlow: 0.72,
  // Sliding off a button to look: after fromPx, within px of an edge it keeps turning.
  edge: { fromPx: 26, px: 30, radPerS: 2.6 },
  // Walking, by thumb on glass or on a controller.
  stick: { dead: 0.1, curve: 1.35, snapDeg: 9, runAt: 0.94 },
  pad: {
    dead: 0.12,
    reach: 0.8,
    curve: 1.9,
    turnRadPerS: 2.2,
    tiltRadPerS: 1.4,
    swing: 1.4,
    swingS: 0.35,
    pressAt: 0.4,
    letGoAt: 0.25,
  },
  tapS: 0.25,
  sensitivity: { min: 0.4, max: 2, start: 1 },
} satisfies GameDataInput['controls'];
