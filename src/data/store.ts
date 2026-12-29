import type { GameDataInput } from './schema';

// The store in town: a room they walk into, with what Career's shop sells hung on a rack just inside. The
// back wall is toward -z and the doors are in the front one, toward +z.
export const store = {
  /** A stand-in till the owner picks one. It's on the sign, the board and the screen, all from here. */
  name: 'Landing Mercantile',
  // The sliding doors out front. `x` is from the middle of the building, and `w` is both of them together. They
  // open by themselves for anybody on foot within `senseM`, and take `slideS` to. Once they're this far open
  // (`passAt`), walking up to within `inM` of them is walking in. Coming out leaves them `outM` in front.
  way: { x: 9.5, w: 1.9, h: 2.3, senseM: 3.4, slideS: 0.75, passAt: 0.6, inM: 0.75, outM: 1.6 },
  // The boards along the top of the front, and the block walls, posts and roof edge that go with them. The wall
  // round the side never gets the sun, so `shaded` is its own colour, light enough to still read there.
  paint: 'maroon',
  paints: {
    maroon: {
      boards: 0x3b1920,
      walls: 0x3b1920,
      shaded: 0x8a403c,
      posts: 0x1c4039,
      edge: 0x2e1c1d,
    },
    gray: { boards: 0x8d8780, walls: 0xe6e3da, shaded: 0xe6e3da, posts: 0x55687d, edge: 0xd3d8da },
  },
  // Inside, the middle of the floor is 0, 0. It's the front corner of the building: `x` is how far along the
  // front its middle is, so the doors and the windows are where they are from outside.
  room: { x: 4.76, w: 16, d: 13, h: 4 },
  /** Standing this far inside the doors, looking at the tools. */
  start: { x: 4.74, z: 5.3, yawDeg: 0, pitchDeg: -2 },
  // Walking up to the doors is leaving by them.
  door: { x: 4.74, w: 1.9, leaveM: 0.42 },
  // The board the tools hang on, square on to the doors: how far back it is. Its front faces the doors.
  rack: { z: 0.75 },
  // Where tools hang, in the order the shop lists them, the first one straight ahead. `y` is the peg.
  slots: [
    { x: 4.74, y: 1.98 },
    { x: 6.04, y: 1.62 },
    { x: 3.44, y: 1.8 },
  ],
  // What's being looked at: near enough, and near enough to the middle of the view.
  look: { reachM: 3.5, withinDeg: 18, outM: 0.12, easeS: 0.12 },
  /** How long something bought takes to come off its peg and into their hands. */
  takeS: 0.55,
  /** How long the word on what they bought stays up. */
  newsS: 6,
  // Everything on the floor that's in the way. The rack has a low deck out in front of it, so a blade never
  // ends up in their face. The aisles run along the front of the building, off to the left of the doors.
  solids: {
    rack: { x: 4.74, z: 0.9, w: 3.9, d: 1.5 },
    counter: { x: 2.1, z: 4.7, w: 1.9, d: 0.7 },
    behind: { x: 2.1, z: 5.78, w: 1.9, d: 1.46 },
    coffee: { x: -0.4, z: 6.17, w: 2.1, d: 0.66 },
    salt: { x: 6.75, z: 5.95, w: 1.05, d: 0.8 },
    freezer: { x: 7.55, z: 3.5, w: 0.9, d: 2.8 },
    produce: { x: -2.9, z: 6.02, w: 2, d: 0.96 },
    dairy: { x: -5.95, z: 6.02, w: 4.1, d: 0.96 },
    drinks: { x: 0.4, z: -6.07, w: 13.2, d: 0.86 },
    endWall: { x: -7.8, z: -0.05, w: 0.4, d: 10.5 },
    sideWall: { x: 7.8, z: -1.9, w: 0.4, d: 6.6 },
  },
  /** Shelves to walk between, from the front of the store to the back. */
  runs: [
    { x: -2.7, z: 3.15, w: 7.4, d: 1 },
    { x: -2.7, z: 0.25, w: 7.4, d: 1 },
    { x: -2.7, z: -2.65, w: 7.4, d: 1 },
    { x: 4.74, z: -2.65, w: 3.4, d: 1 },
  ],
} satisfies GameDataInput['store'];
