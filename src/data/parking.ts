import type { GameDataInput } from './schema';

// Where they pull up for a job, and where nobody drives. A job has a spot marked out for it by the road, and it starts once
// they've stopped in that. Driveways are for driving on, and can be plowed. Lawns, walks and sidewalks aren't.
export const parking = {
  // How big the spot is (m), and how near its middle the middle of the car has to be: that far over, and that far along it. Which
  // way they're pointing makes no odds. Somebody on foot only has to step in, or as near as `footM`.
  spot: { w: 2.8, d: 7.4 },
  room: { acrossM: 1.1, alongM: 2.2, footM: 0.9 },
  // For as long as this (s), going no faster than this (m/s).
  stopS: 0.45,
  stillMps: 0.45,
  // The light standing round the edge of it is this high from close by (m), and higher the further off they are, so it
  // shows from down the road: this much more for every metre, and never more than `mostM`.
  light: { highM: 0.9, perM: 0.035, mostM: 5 },
  // Round the house itself goes a line in the same colour, this thick (a share of the height of the screen), from as far off as this (m).
  house: { thick: 0.008, seenM: 190 },
  // A lawn starts this far past the edge of the road (m), since there's a bank there that anybody's wheels go up on. It's
  // further on a road nobody has plowed, where it's hard to say where that is. A driveway is this much wider than it looks, and out by the road
  // it's wider again, for turning in.
  lawn: {
    vergeM: 1.5,
    snowedM: 2.6,
    besideM: 0.55,
    mouthM: 1.5,
    // A plain house has a lawn this far round it (m).
    roundM: 4,
    // It slows them down over the last of the way: never faster towards it than they'd cover what's left in this long (s), and
    // never harder than this (m/s²).
    easeS: 0.16,
    mostMps2: 34,
  },
  // Up against a lawn with the gas down for this long (s), they're told. Not again for a good while (s).
  tellS: 0.45,
  againS: 50,
} satisfies GameDataInput['parking'];
