import type { GameDataInput } from './schema';

// The GPS in whatever they drive: the way to the job, on a small map and along the road itself.
export const gps = {
  /** The way there is made of spots this far apart (m). */
  stepM: 0.8,
  // It keeps to their own side of the road: this much of the way from the middle to the edge, and never more than `asideM`.
  // Corners are cut from `roundM` before them, and it eases onto the first road and off the last over `joinM`.
  asideShare: 0.42,
  asideM: 1.9,
  roundM: 7,
  joinM: 9,
  /** Further off it than this (m) they've gone some other way, and it looks for a new one, no oftener than this (s). */
  offM: 9,
  againS: 0.6,
  /** A road nobody has plowed counts for this many times its length. */
  slow: 4,
  /** They're there once they're this near where they'd pull up (m), and going no faster than this (m/s). */
  thereM: 14,
  stillMps: 2,
  /** Anywhere they weren't off to only counts as somewhere they've been once they've stopped there (m/s), for this long (s). */
  stopMps: 0.4,
  stopS: 1,
  /** Somewhere has a way to it if there's an open road that comes this near (m). */
  nearM: 40,
  // On the road it's like the dye they mark a ski run with: this wide (m), and this far ahead (m), fading out over the last
  // of that. It starts a little ahead of the bumper. Green, since blue gets lost in snow, and the `glow` is for before the
  // sun's up and after it's gone.
  dye: {
    wideM: 1.05,
    aheadM: 78,
    fadeM: 34,
    fromM: 3.4,
    colour: 0x0c9a2c,
    // And orange for a regular job, like the spot where they park for it and the line round the house (Brandon, Jan 1). The
    // same as the green, and they're all green again.
    regular: 0xf27405,
    strong: 0.95,
    glow: 0.05,
    // Somewhere they've picked off the map themselves has a line of its own, and never hides the one above. It's this far to the
    // left of where that goes (m), so the two lie side by side on the same road, and it's in dashes this long (m), for anybody
    // who can't tell the colours apart.
    own: { colour: 0xff8800, leftM: 1.35, dashM: 3.2, glow: 0.07 },
  },
  // The small map shows this much of the town across (m), with the car this far down it (a share), and is drawn this often
  // a second.
  small: { acrossM: 150, downShare: 0.68, hz: 24 },
  /** What it can show, in the order the button goes through them. The first is how it starts. */
  shows: [
    { id: 'both', name: 'GPS: map and road', map: true, road: true },
    { id: 'map', name: 'GPS: small map only', map: true, road: false },
    { id: 'road', name: 'GPS: on the road only', map: false, road: true },
    { id: 'off', name: 'GPS off', map: false, road: false },
  ],
} satisfies GameDataInput['gps'];
