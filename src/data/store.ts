import type { GameDataInput } from './schema';

// The store in town: a room they walk into, with what Career's shop sells hung on the back wall. The
// middle of the floor is 0, 0. The back wall is toward -z and the door is in the front one, toward +z.
export const store = {
  /** A stand-in till the owner picks one. It's on the sign, the board and the screen, all from here. */
  name: 'Landing Mercantile',
  // The sliding doors out front. `x` is from the middle of the building, and `w` is both of them together. They
  // open by themselves for anybody on foot within `senseM`, and take `slideS` to. Once they're this far open
  // (`passAt`), walking up to within `inM` of them is walking in. Coming out leaves them `outM` in front.
  way: { x: 9.5, w: 1.9, h: 2.3, senseM: 3.4, slideS: 0.75, passAt: 0.6, inM: 0.75, outM: 1.6 },
  /** The boards along the top of the front, and the posts and roof edge that go with them. */
  paint: 'maroon',
  paints: {
    maroon: { boards: 0x3b1920, posts: 0x1c4039, edge: 0x2e1c1d },
    gray: { boards: 0x8d8780, posts: 0x55687d, edge: 0xd3d8da },
  },
  room: { w: 6.4, d: 6.2, h: 3 },
  /** Standing this far inside the door, looking at the tools. */
  start: { x: 0, z: 1.9, yawDeg: 0, pitchDeg: -2 },
  // Walking up to the door is leaving by it.
  door: { x: 0, w: 1.1, leaveM: 0.42 },
  // Where tools hang, in the order the shop lists them, the first one straight ahead. `y` is the peg.
  slots: [
    { x: 0, y: 1.98 },
    { x: 1.3, y: 1.62 },
    { x: -1.3, y: 1.8 },
  ],
  // What's being looked at: near enough, and near enough to the middle of the view. `nearM` is as close as
  // they get to the wall, so a blade never ends up in their face.
  look: { nearM: 1.3, reachM: 3.5, withinDeg: 18, outM: 0.12, easeS: 0.12 },
  /** How long something bought takes to come off its peg and into their hands. */
  takeS: 0.55,
  /** How long the word on what they bought stays up. */
  newsS: 6,
  // Everything on the floor that's in the way.
  solids: {
    counter: { x: 2.2, z: -0.25, w: 0.62, d: 2.3 },
    behind: { x: 2.86, z: -0.25, w: 0.68, d: 2.3 },
    stove: { x: -2.45, z: -2.35, w: 0.74, d: 0.66 },
    bench: { x: -2.9, z: -0.75, w: 0.52, d: 1.6 },
    shelves: { x: -2.98, z: 1.5, w: 0.42, d: 2 },
    sacks: { x: 2.42, z: -2.6, w: 1.05, d: 0.72 },
    barrel: { x: 1.72, z: 2.55, w: 0.56, d: 0.56 },
  },
} satisfies GameDataInput['store'];
