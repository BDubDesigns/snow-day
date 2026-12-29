import type { GameData, WareId } from '../data';
import type { Input } from './state';
import type { Through } from './storeDoor';

// Walking round the store: where they are, what they're looking at, and when they've gone out the door.
// What's for sale and what buying does are Career's rules (career.ts). No drawing in here.

export interface Shopper {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  /** What they're looking at, of the things still on the wall. */
  at: WareId | null;
  /** How far since a boot last came down (m), and whether one did this frame. */
  strideM: number;
  trod: boolean;
  /** They've walked out. */
  out: boolean;
}

const RAD = Math.PI / 180;

/** Somebody just come in. If they walked in, they're only just inside the doors and still walking. */
export function enterStore({ store, player }: GameData, walked: Through | null = null): Shopper {
  const { start, door, room } = store;
  const fresh = { at: null, strideM: 0, trod: false, out: false };
  if (walked) {
    const { aside, ...going } = walked;
    const most = door.w / 2 - player.radiusM;
    const x = door.x + Math.min(most, Math.max(-most, aside));
    return { x, z: room.d / 2 - door.leaveM - 0.05, ...going, ...fresh };
  }
  const yaw = start.yawDeg * RAD;
  const pitch = start.pitchDeg * RAD;
  return { x: start.x, z: start.z, vx: 0, vz: 0, yaw, pitch, ...fresh };
}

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
    const off = Math.atan2(dx, -dz) - s.yaw;
    const turn = Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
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
  const { player, store, timing } = data;
  const t = Math.min(Math.max(0, dt), timing.maxStepS);
  s.yaw = input.yaw;
  s.pitch = input.pitch;
  const speed = input.run ? player.runMps : player.walkMps;
  const sin = Math.sin(s.yaw);
  const cos = Math.cos(s.yaw);
  const ease = 1 - Math.exp(-player.accelPerS * t);
  s.vx += ((cos * input.moveX + sin * input.moveZ) * speed - s.vx) * ease;
  s.vz += ((sin * input.moveX - cos * input.moveZ) * speed - s.vz) * ease;
  const from = { x: s.x, z: s.z };
  s.x += s.vx * t;
  s.z += s.vz * t;
  const r = player.radiusM;
  // Out of whatever they've walked into, the shortest way.
  for (const b of onTheFloor(data)) {
    const dx = s.x - b.x;
    const dz = s.z - b.z;
    const inX = b.w / 2 + r - Math.abs(dx);
    const inZ = b.d / 2 + r - Math.abs(dz);
    if (inX <= 0 || inZ <= 0) continue;
    if (inX < inZ) s.x += dx < 0 ? -inX : inX;
    else s.z += dz < 0 ? -inZ : inZ;
  }
  const { room, door } = store;
  const wall = { x: room.w / 2 - r, z: room.d / 2 - r };
  s.x = Math.min(wall.x, Math.max(-wall.x, s.x));
  s.z = Math.min(wall.z, Math.max(-wall.z, s.z));
  s.strideM += Math.hypot(s.x - from.x, s.z - from.z);
  const { strideM, runStrideM } = player.step;
  s.trod = s.strideM > (input.run ? runStrideM : strideM);
  if (s.trod) s.strideM = 0;
  s.out ||= s.z > room.d / 2 - door.leaveM && Math.abs(s.x - door.x) < door.w / 2;
  s.at = lookingAt(s, data, left);
}
