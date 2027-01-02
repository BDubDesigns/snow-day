import type { GameDataInput } from './schema';

// The big snowblower that goes on the front of a truck, with an engine of its own on its back. It goes on in place of the
// plow, at home, and `mounts` says where on each. Real ones for a pickup are 7 feet wide with about 38 horsepower, stand
// 30 inches high at the mouth, and creep along at a walk.
export const thrower = {
  name: 'Truck blower',
  // How wide a lane it cuts and how high its mouth is (m), and what it leaves behind on the road.
  w: 2.3,
  h: 0.84,
  leavesM: 0.015,
  // How long it takes to go up or down, and how far up that is.
  liftS: 0.9,
  liftsM: 0.34,
  // How fast it goes: `mps` with next to nothing in front of it, half that at `halfKg` for every metre ahead, and falling
  // off faster the bigger `hardness` is. It never stops, whatever it's in (`creepMps`). `easeS` is how long it takes to
  // bog down or pick up again.
  pace: { mps: 2.7, halfKg: 340, hardness: 1.15, creepMps: 0.32, easeS: 0.45 },
  // A drift has lain there all winter, so this much of what it weighs is by last night's snow, and the rest is this.
  drift: { kgPerM3: 250, fresh: 0.35 },
  // The chute only throws off to the sides, and swings from one to the other. `upM` is how high its mouth is, and `backM`
  // how far back it is from the mouth of the blower.
  chute: { aroundDeg: 82, swingDegPerS: 105, upM: 2.15, backM: 0.42 },
  // Where that comes down: this far off, less for heavy snow, and spread about. A lump of it leaves every so often, and is in
  // the air for `flightS` and a bit more for every metre. It lands packed down to `packs` of what it was.
  out: {
    farM: 11.5,
    halfKgPerM3: 520,
    scatterM: 1.3,
    wideM: 1.15,
    everyS: 0.1,
    flightS: 0.75,
    flightPerM: 0.045,
    packs: 0.5,
  },
  // How steep the walls it leaves can stand. It cuts them clean.
  stands: 9,
  mounts: {
    truck: { aheadM: 3.95, postM: 1 },
  },
  // Mr. Larch has one more thing out back, and he keeps quiet about it till they've taken over his route. It belongs to a later
  // mission, so that's the one word to change once there is one. The price is a PLACEHOLDER till Brandon has settled it.
  sale: {
    name: 'Truck blower',
    says: "One more thing out back. A plow's no good in the big drifts, and this eats them. She's got her own engine, and she goes on the front of your truck in place of the plow.",
    price: 800,
    stands: { at: 'bar', x: 10.5, z: 2.6, noseDeg: -70 },
    after: 'sides',
  },
} satisfies GameDataInput['thrower'];
