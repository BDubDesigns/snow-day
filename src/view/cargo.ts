import * as THREE from 'three';
import { isToy } from '../core/belt';
import type { GameData, RideId, ToolId, ToyId } from '../data';

// How the tools lie in the back of whatever they drive, in its own metres, facing +z. The garage goes by it to
// know where to put one down, and the car or the truck to draw it there.

/** Anything that can go in the back. */
export type Packed = Exclude<ToolId, 'hands' | ToyId>;

export const packable = (id: ToolId): id is Packed => id !== 'hands' && !isToy(id);

/** Where the end of its blade is, and which way it lies (degrees): how far its handle goes down, round, and over. */
interface Lies {
  at: readonly [number, number, number];
  down: number;
  round?: number;
  over?: number;
}

/** In the truck their handles are down by the cab, and their blades are up over the tailgate for anybody to see. */
const BED: Record<Exclude<Packed, 'blower'>, Lies> = {
  // Only one of these two ever comes along, so they've the same place.
  red: { at: [-0.5, 1.5, -2.72], down: 24, round: -4, over: 7 },
  steel: { at: [-0.5, 1.5, -2.7], down: 24, round: -5, over: 6 },
  pusher: { at: [0, 1.43, -2.82], down: 17, round: 1 },
  brush: { at: [-0.12, 1.72, -2.55], down: 31, round: -9, over: 4 },
  salt: { at: [0.3, 0.86, -1.0], down: -90, round: 25 },
};

/** The snowblower stands to one side of the bed with its mouth to the cab, and everything else moves over for it. */
const ROLLED = { x: 0.42, z: -1.62, over: -0.34 };

/** They stick up out of the car's boot side by side, as far apart as there's room for. */
const BOOT = { wideM: 0.8, y: 1.34, z: -2.66, down: 36, saltAt: [0.36, 0.93, -1.76] as const };

/** Where a tool goes. `load` is everything that's in there with it. `geo` hangs from the top of its handle. */
export function cargoAt(
  is: RideId,
  id: Packed,
  load: readonly ToolId[],
  geo: THREE.BufferGeometry,
  { garage, vehicles }: GameData,
): THREE.Matrix4 {
  if (id === 'blower')
    return new THREE.Matrix4().makeTranslation(ROLLED.x, vehicles.truck.body.bed.floorM, ROLLED.z);
  const lies = is === 'car' ? inBoot(id, load, garage.holds.car.room) : inBed(id, load);
  geo.computeBoundingBox();
  const box = geo.boundingBox as THREE.Box3;
  const rad = Math.PI / 180;
  // From hanging down with its face to +z, to lying on its back with its handle toward the front.
  const turn = new THREE.Matrix4()
    .makeRotationFromEuler(
      new THREE.Euler(
        (90 + lies.down) * rad,
        (lies.round ?? 0) * rad,
        (lies.over ?? 0) * rad,
        'YXZ',
      ),
    )
    .multiply(new THREE.Matrix4().makeRotationY(Math.PI));
  return new THREE.Matrix4()
    .makeTranslation(...lies.at)
    .multiply(turn)
    .multiply(new THREE.Matrix4().makeTranslation(0, -box.min.y, -(box.min.z + box.max.z) / 2));
}

function inBed(id: Exclude<Packed, 'blower'>, load: readonly ToolId[]): Lies {
  const lies = BED[id];
  if (!load.includes('blower')) return lies;
  const [x, y, z] = lies.at;
  return { ...lies, at: [Math.max(-0.52, x + ROLLED.over), y, z] };
}

function inBoot(id: Packed, load: readonly ToolId[], room: number): Lies {
  if (id === 'salt') return { at: BOOT.saltAt, down: -90, round: 20 };
  const all = load.filter((t) => t !== 'salt');
  const i = Math.max(0, all.indexOf(id));
  const gap = BOOT.wideM / Math.max(2, room - 1);
  const x = (i - (all.length - 1) / 2) * gap;
  // The wide one lies across the rest.
  const up = id === 'pusher' ? 0.16 : 0;
  return { at: [x, BOOT.y + up, BOOT.z], down: BOOT.down + up * 40, round: x * 12, over: x * 14 };
}
