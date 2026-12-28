import type { GameDataInput } from './schema';

// Their own car, and how it goes. It's more eager than a real one on packed snow, and it slides about as
// far. Speeds are m/s, and pulls and grips are m/s².
export const drive = {
  paint: 0x7d2f2a,
  // From the middle of it to each axle, and how hard it is to spin, and how soon it stops.
  frontM: 1.3,
  rearM: 1.24,
  twist: 1.7,
  settles: 0.5,
  // Flat out, how hard it pulls away, how hard it stops, and how fast it backs up.
  topMps: 38,
  pullMps2: 7,
  brakeMps2: 8,
  backMps: 6,
  // What slows it by itself: rolling, and the wind.
  rollMps2: 0.35,
  windPerM: 0.0026,
  // How far the wheels turn, how quickly, and how much less at speed. They look for the way it's really
  // going by themselves, so a slide can be held with the stick straight. `nudge` is how much a small push of the
  // stick counts: 1 is just as far as it's pushed, and more turns sooner.
  steer: { mostRad: 0.6, perS: 5.5, halfAtMps: 15, catches: 0.72, nudge: 1 },
  // Sideways grip at the front and the back on a ploughed road, on snow, and on bare ground. Pulling hard
  // takes some from the back, and the hand brake nearly all of it.
  grip: {
    front: 5.6,
    rear: 7,
    onSnow: 0.78,
    onBare: 1.35,
    stiff: 7,
    pullTakes: 0.36,
    slideLeaves: 0.24,
  },
  slideMps2: 2.6,
  // Snow deeper than this holds it back, by this much for each metre. However deep it is, it can creep.
  deep: { fromM: 0.07, perM: 13, creepMps2: 0.9, creepMps: 1.3 },
  // How far into the snow it sinks, how quickly it rides over things, and what a knock leaves of its speed.
  sinks: 0.62,
  ridePerS: 13,
  bounce: 0.18,
  round: { r: 0.88, alongM: 1.32 },
  // How near they have to be to get in, and how slow it has to be going to get out.
  reachM: 1.6,
  outMps: 1.6,
  // It's left by the road in front of the yard, along from the gate.
  parked: { x: -8.4, offM: 1.25 },
  // How near to a place counts as having driven there.
  thereM: 30,
  // Looking on from behind it.
  camera: {
    backM: 6.4,
    lookUpM: 1.6,
    easePerS: 3.4,
    idleS: 1.1,
    fovMore: 14,
    pitchDeg: -9,
  },
} satisfies GameDataInput['drive'];
