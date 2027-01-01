import type { GameDataInput } from './schema';

// The store in town: a room they walk into, with what Career's shop sells hung on a rack just inside. The
// back wall is toward -z and the doors are in the front one, toward +z.
export const store = {
  /** A stand-in till the owner picks one. It's on the sign, the board and the screen, all from here. */
  name: 'Landing Mercantile',
  // The sliding doors out front. `x` is from the middle of the building, and `w` is both of them together. They
  // open by themselves for anybody on foot within `senseM`, and take `slideS` to. Once they're this far open
  // (`passAt`), walking up to within `inM` of them is walking in. Walking back
  // out leaves them `throughM` in front and still walking, and leaving any other way stands them `outM` in front.
  way: {
    x: 9.5,
    w: 1.9,
    h: 2.3,
    senseM: 3.4,
    slideS: 0.75,
    passAt: 0.6,
    inM: 0.75,
    throughM: 0.9,
    outM: 1.6,
  },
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
  // The board the tools hang on, square on to the doors and a little to the left of them, so the way down past
  // the tills is clear: how far back it is. Its front faces the doors.
  rack: { z: 0.75 },
  // Where tools hang, in the order the shop lists them, the first one nearest straight ahead. `y` is the peg. A
  // price tag goes beside whatever it's for, or under it where there's no room.
  slots: [
    { x: 4.5, y: 1.98 },
    { x: 3.45, y: 1.62 },
    { x: 3.08, y: 1.6, tag: { x: 0, y: -0.97 } },
    { x: 2.4, y: 1.8 },
    { x: 2, y: 1.86, tag: { x: 0, y: -0.45 } },
    // There's no room beside this one, so its tag's over it.
    { x: 4.12, y: 1.5, tag: { x: 0.17, y: 0.12 } },
  ],
  // Too big to hang. It's in the front window, on the way round the coffee bar.
  floor: { blower: { x: 1.62, z: 6, yawDeg: 90 } },
  // What's being looked at: near enough, and near enough to the middle of the view.
  look: { reachM: 3.5, withinDeg: 18, outM: 0.12, easeS: 0.12 },
  /** How long something bought takes to come off its peg and into their hands. */
  takeS: 0.55,
  /** For this long after buying something nothing else sells, so a second tap doesn't buy what's hanging next to it. */
  againS: 0.8,
  more: { afterS: 0.45, everyS: 0.08 },
  /** How long the word on what they bought stays up. */
  newsS: 6,
  // Everything on the floor that's in the way, laid out the way the owner knows it. Walking in, the tills are
  // down the right-hand wall: a long bar with two places behind it to stand, and the wall of shelves behind
  // them. The ice cream's in front of the bar, at the end furthest from the doors. The coffee bar stands by itself on
  // the left, with room to walk all the way round. What grows and doesn't need to be cold is along the
  // front past that, next to the cooler for what does.
  // The rack has a low deck out in front of it, so a blade never ends up in their face.
  solids: {
    rack: { x: 3.4, z: 0.9, w: 3.4, d: 1.5 },
    counter: { x: 6.475, z: 2.075, w: 0.65, d: 7.35 },
    backBar: { x: 7.825, z: 2.075, w: 0.35, d: 7.35 },
    gate: { x: 7.225, z: 5.7, w: 0.85, d: 0.1 },
    farGate: { x: 7.225, z: -1.55, w: 0.85, d: 0.1 },
    coffee: { x: 2.1, z: 4.05, w: 1, d: 1.9 },
    salt: { x: 3.12, z: 6.1, w: 1.05, d: 0.8 },
    freezer: { x: 5.84, z: -1.07, w: 0.6, d: 0.96 },
    dry: { x: -0.4, z: 6.04, w: 2.1, d: 0.92 },
    produce: { x: -2.9, z: 6.02, w: 2, d: 0.96 },
    dairy: { x: -5.95, z: 6.02, w: 4.1, d: 0.96 },
    drinks: { x: 0.4, z: -6.07, w: 13.2, d: 0.86 },
    endWall: { x: -7.8, z: -0.05, w: 0.4, d: 10.5 },
    sideWall: { x: 7.8, z: -3.45, w: 0.4, d: 3.6 },
  },
  /** Where along the bar each till is, the one by the doors first. */
  tills: [4.3, 0.95],
  /** Shelves to walk between, from the front of the store to the back. They run along the front of the building. */
  runs: [
    { x: -2.95, z: 3.15, w: 6.9, d: 1 },
    { x: -2.95, z: 0.25, w: 6.9, d: 1 },
    { x: -2.95, z: -2.65, w: 6.9, d: 1 },
    { x: 4.2, z: -2.85, w: 3, d: 1 },
  ],
} satisfies GameDataInput['store'];
