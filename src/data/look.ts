import type { GameDataInput } from './schema';

// How it's drawn, and how the controls feel. None of this changes the rules.
export const look = {
  // Where the sun is over the town (x runs east and z south): low and a little west of south, early on a
  // winter afternoon. That way it rakes along the main street, and the yards on both sides of it get some.
  sun: { x: -0.36, y: 0.44, z: 0.82, colour: 0xffdcae, strength: 4.9 },
  sky: { top: 0x3f7fc8, middle: 0x9cc6ea, low: 0xf6dfc6, glow: 0xffe9c4, clear: 1 },
  ambient: { sky: 0x86b2ee, ground: 0xb9c6dc, strength: 1.55 },
  // The light through a Career day. Each hour has its own sun (which way it stands, its colour, and its
  // strength as a multiple of the storm's), sky, and fog. Under cloud only a little of the colour gets
  // through. Arcade has none of these: it's always the winter afternoon above.
  hours: {
    // Just over the hills, and straight in at the garage door.
    sunrise: {
      sun: { x: 0.4, y: 0.17, z: 0.9, colour: 0xff9a55, strength: 1.05 },
      sky: { top: 0x3b559c, middle: 0x9b94c4, low: 0xffa873, glow: 0xffb27a },
      ambient: { sky: 0x7f97d6, ground: 0xa9a2c4, strength: 0.74 },
      fog: 0xcdb3bf,
    },
    // Up in the south-east, long shadows and everything pink and gold.
    morning: {
      sun: { x: 0.5, y: 0.3, z: 0.79, colour: 0xffc896, strength: 1.02 },
      sky: { top: 0x5b86c9, middle: 0xb9c4e6, low: 0xffcfae, glow: 0xffd2a0 },
      ambient: { sky: 0x92b6ee, ground: 0xc6c6da, strength: 1.06 },
      fog: 0xe3d6de,
    },
    // As high as a winter sun gets.
    midday: {
      sun: { x: 0.1, y: 0.66, z: 0.72, colour: 0xfff1dc, strength: 1.04 },
      sky: { top: 0x2f73c6, middle: 0x8bbdec, low: 0xe4ecf4, glow: 0xfff3dc },
      ambient: { sky: 0x8dbaf2, ground: 0xc2ccdc, strength: 1.06 },
      fog: 0xd2e0ee,
    },
    afternoon: {
      sun: { x: -0.5, y: 0.32, z: 0.78, colour: 0xffcf96, strength: 0.95 },
      sky: { top: 0x4878bf, middle: 0xa6c2e4, low: 0xffd9b0, glow: 0xffdca6 },
      ambient: { sky: 0x86a9e6, ground: 0xc2bfd2, strength: 0.98 },
      fog: 0xdcd6dc,
    },
    // Gone behind the trees: blue snow, and the windows doing the lighting.
    evening: {
      sun: { x: -0.86, y: 0.22, z: 0.4, colour: 0xff9d78, strength: 0.2 },
      sky: { top: 0x1c2c5e, middle: 0x45578f, low: 0xe08f7c, glow: 0xffa27a },
      ambient: { sky: 0x5a72b8, ground: 0x5d628e, strength: 0.72 },
      fog: 0x66709f,
    },
  },
  hourInCloud: 0.3,
  fog: { colour: 0xcfdcea, nearM: 32, farM: 215 },
  exposure: 1.02,
  snow: { fresh: 0xf4f7ff, churned: 0xe3ebf8, deep: 0x7fa3dc, sparkle: 2.4, chunky: 1 },
  clods: { max: 140, perM: 34, smallM: 0.01, bigM: 0.042, offEnds: 0.5 },
  // Lumps of packed snow and pieces of ice, lying where a shovel threw them. `perM3` is how many come down
  // with a cubic metre, `wideM` how far round the spot, and `sits` how far out of the snow they stand.
  thrown: {
    packed: { max: 220, perM3: 800, smallM: 0.018, bigM: 0.062, wideM: 0.19, sits: [-0.5, 0.05] },
    ice: {
      max: 180,
      perM3: 3800,
      smallM: 0.02,
      bigM: 0.075,
      wideM: 0.17,
      sits: [0, 0.3],
      tips: 0.95,
    },
  },
  car: { paint: 0x1d4a4f },
  ground: {
    grass: 0xa09a5c,
    grassDark: 0x6c7040,
    drive: 0x747882,
    path: 0xb4b1aa,
    brick: 0x96594a,
  },
  flakes: { share: 1, size: 1, fall: 1 },
  // The breeze a flag flies in, down the main street from the north. The chimney smoke goes the same way.
  wind: { headingDeg: 94, swingDeg: 9, gustS: 11, ripplesPerS: 0.85 },
  fov: { uprightDeg: 80, sidewaysDeg: 58, wideDeg: 66, acrossDeg: 104 },
  tiers: {
    phone: {
      maxPixelRatio: 1.7,
      shadowPx: 1024,
      shadowHz: 30,
      slowHz: 20,
      rideShade: false,
      snowStep: 3,
      flakes: 500,
      farPines: 46,
      farm: { stubbleM: 20, bits: 120 },
      antialias: true,
      plow: { puffs: 620, powder: 1.35, puffPx: 240, lumps: 0, banksShade: false },
      toys: { sparks: 110, smoke: 26, scraps: 70 },
      softest: 1.2,
      snow: 'usual',
      farShade: null,
      finish: null,
    },
    pc: {
      maxPixelRatio: 2,
      shadowPx: 2048,
      shadowHz: 240,
      slowHz: 240,
      rideShade: true,
      snowStep: 2,
      flakes: 1400,
      farPines: 110,
      farm: { stubbleM: 34, bits: 360 },
      antialias: true,
      plow: { puffs: 1100, powder: 2.2, puffPx: 520, lumps: 420, banksShade: true },
      toys: { sparks: 260, smoke: 70, scraps: 260 },
      softest: 0.9,
      snow: 'usual',
      farShade: null,
      finish: null,
    },
  },
  // The picture softens a step after two slow seconds, and tries a step sharper after 20 easy ones. It keeps
  // that if it cost no more than a frame in twenty. A screen that has shown 100 or more is a fast one, and frames
  // that keep missing it look like a stutter long before 42, so on a phone it goes down a step for that too, but no further.
  // Slow frames that come like a clock, 30 a second when a laptop's saving power, may have nothing to do with the
  // picture: if softer is no faster, it stays sharp.
  sharp: {
    slowFps: 42,
    slowS: 2,
    least: 0.9,
    step: 0.85,
    easyFps: 55,
    fast: { fps: 100, late: 0.68, easy: 0.85, least: 1.4 },
    pace: { within: 0.12, share: 0.9, busy: 0.5 },
    cap: { same: 0.05, holds: 0.9, lookS: 2 },
    afterS: 20,
    trialS: 6,
    keeps: 0.95,
    longestS: 320,
  },
  // What's still to clear lights up while the clipboard's out, and for a few seconds after. It shows
  // `through` as strongly where the house or the snowman is in the way.
  left: { colour: 0xff7000, lingerS: 4, fadeS: 1.2, through: 0.34 },
  // What's written over the yard, and how soon it gets out of the way. The ring shows while they're
  // clearing and for ringS after, and from ringStaysAt it stays up to help find the last scraps.
  screen: { ringS: 3, ringMove: 0.002, ringStaysAt: 0.9, hintS: 6, labelUses: 3, labelS: 25 },
  // The pages in Settings. One slides over in slideS, and going past several sets each off fanS after the last. A swipe
  // turns the page from turnAt of the way across, or sooner when it's quick. A button to change waits learnS for a press.
  pages: { slideS: 0.28, fanS: 0.045, turnAt: 0.22, flickPxPerMs: 0.4, learnS: 8 },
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
  // Every tool has a place of its own for good, so the hand learns it, and one they haven't got leaves a gap.
  // The shovels go over the top in the order they're bought.
  toolWheel: {
    holdS: 0.17,
    pushAt: 0.5,
    lingerS: 0.22,
    withinDeg: 50,
    stickyDeg: 7,
    slidePx: 19,
    reachPx: 38,
    mousePx: 60,
    settleS: 0.4,
    at: {
      red: 315,
      steel: 0,
      pusher: 45,
      blower: 90,
      salt: 135,
      brush: 225,
      hands: 270,
      firecracker: 180,
    },
  },
  tapS: 0.25,
  // A plow's buttons do something every time, so two quick presses have to be two.
  bladeTapS: 0.09,
  // The shortest a press on a big button can be. A quick one could otherwise fall between two frames.
  pressS: 0.04,
  sensitivity: { min: 0.4, max: 2, start: 1 },
} satisfies GameDataInput['controls'];
