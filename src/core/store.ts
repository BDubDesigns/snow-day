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

/** Which peg a tool hangs on. It keeps the same one whatever else has been bought. */
export function slotOf({ store, career }: GameData, id: WareId): { x: number; y: number } {
  const i = career.shop.findIndex((w) => w.tool === id);
  return store.slots[i] ?? store.slots[0];
}

/** Everything on the floor to walk round. */
export const onTheFloor = ({ store }: GameData): GameData['store']['runs'] => [
  ...Object.values(store.solids),
  ...store.runs,
];

/** The nearest thing to the middle of their view, if they're close enough to be looking at it. */
function lookingAt(s: Shopper, data: GameData, left: readonly WareId[]): WareId | null {
  const { rack, look } = data.store;
  // From round the back there's nothing to see but the board.
  if (s.z < rack.z) return null;
  let best: WareId | null = null;
  let least = look.withinDeg * RAD;
  for (const id of left) {
    const dx = slotOf(data, id).x - s.x;
    const dz = rack.z - s.z;
    if (Math.hypot(dx, dz) > look.reachM) continue;
    const turn = offView(s, slotOf(data, id).x, rack.z);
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
