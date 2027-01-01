import type { GameData, WareId } from '../data';
import type { Input } from './state';
import { offView, standIn, type Walker, walkAbout } from './walkabout';

// Walking round the store: where they are, what they're looking at, and when they've gone out the door.
// What's for sale and what buying does are Career's rules (career.ts). No drawing in here.

export interface Shopper extends Walker {
  /** What they're looking at, of the things still on the wall. */
  at: WareId | null;
}

const RAD = Math.PI / 180;

export const enterStore = ({ store }: GameData): Shopper => ({
  ...standIn(store.start),
  at: null,
});

/** Whether it's too big to hang, and stands on the floor. */
export const stands = ({ store }: GameData, id: WareId): id is 'blower' => id in store.floor;

/** Which peg a tool hangs on. It keeps the same one whatever else has been bought. */
export function slotOf(data: GameData, id: WareId): GameData['store']['slots'][number] {
  const hung = data.career.shop.filter((w) => !stands(data, w.tool));
  return data.store.slots[hung.findIndex((w) => w.tool === id)] ?? data.store.slots[0];
}

/** Where to look for something that's for sale. */
const spotOf = (data: GameData, id: WareId): { x: number; z: number } =>
  stands(data, id) ? data.store.floor[id] : { x: slotOf(data, id).x, z: data.store.rack.z };

/** How much floor a snowblower takes up, side on (m). */
const BLOWER = { w: 1.5, d: 0.66 };

/** Everything on the floor to walk round. */
export const onTheFloor = ({ store }: GameData): GameData['store']['runs'] => [
  ...Object.values(store.solids),
  ...store.runs,
  // As long as it is whichever way it's turned, near enough.
  { ...store.floor.blower, ...BLOWER },
];

/** The nearest thing to the middle of their view, if they're close enough to be looking at it. */
function lookingAt(s: Shopper, data: GameData, left: readonly WareId[]): WareId | null {
  const { rack, look } = data.store;
  // From round the back there's nothing to see but the board.
  if (s.z < rack.z) return null;
  let best: WareId | null = null;
  let least = look.withinDeg * RAD;
  for (const id of left) {
    const { x, z } = spotOf(data, id);
    if (Math.hypot(x - s.x, z - s.z) > look.reachM) continue;
    const turn = offView(s, x, z);
    if (turn > least) continue;
    least = turn;
    best = id;
  }
  return best;
}

/** One frame in the store. `left` is what's still for sale. */
export function stepStore(
  s: Shopper,
  input: Input,
  dt: number,
  data: GameData,
  left: readonly WareId[],
): void {
  const { room, door } = data.store;
  walkAbout(s, input, dt, data, { room, door, solids: onTheFloor(data) });
  s.at = lookingAt(s, data, left);
}
