import type { GameData } from '../data';
import type { Input } from './state';

// Walking round indoors: the store, and the garage at home. Each is a room in metres of its own, with a door to
// leave by and things standing on its floor. No snow, and no drawing.

/** Somebody on their feet in a room. */
export interface Walker {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  pitch: number;
  /** How far since a boot last came down (m), and whether one did this frame. */
  strideM: number;
  trod: boolean;
  /** How far off the floor they are (m), how fast they're going up, and whether they have to let go before the next hop. */
  up: number;
  upMps: number;
  hopped: boolean;
  /** They've walked out. */
  out: boolean;
}

/** A room, with its middle at 0, 0, and the way out of it in the wall toward +z. */
export interface Floor {
  room: { w: number; d: number };
  door: { x: number; w: number; leaveM: number };
  /** Everything on the floor to walk round: its middle, and how far it runs each way (m). */
  solids: readonly { x: number; z: number; w: number; d: number }[];
}

const RAD = Math.PI / 180;

export const standIn = ({ x, z, yawDeg, pitchDeg }: GameData['store']['start']): Walker => ({
  ...{ x, z, vx: 0, vz: 0, yaw: yawDeg * RAD, pitch: pitchDeg * RAD },
  ...{ strideM: 0, trod: false, up: 0, upMps: 0, hopped: false, out: false },
});

/** One frame on foot in there. */
export function walkAbout(
  s: Walker,
  input: Input,
  dt: number,
  { player, timing }: GameData,
  { room, door, solids }: Floor,
): void {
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
  for (const b of solids) {
    const dx = s.x - b.x;
    const dz = s.z - b.z;
    const inX = b.w / 2 + r - Math.abs(dx);
    const inZ = b.d / 2 + r - Math.abs(dz);
    if (inX <= 0 || inZ <= 0) continue;
    if (inX < inZ) s.x += dx < 0 ? -inX : inX;
    else s.z += dz < 0 ? -inZ : inZ;
  }
  const wall = { x: room.w / 2 - r, z: room.d / 2 - r };
  s.x = Math.min(wall.x, Math.max(-wall.x, s.x));
  s.z = Math.min(wall.z, Math.max(-wall.z, s.z));
  if (!input.jump) s.hopped = false;
  const { upMps, gravity } = player.hop;
  if (input.jump && !s.hopped && s.up <= 0) {
    s.hopped = true;
    s.upMps = upMps;
  }
  const up = s.up > 0 || s.upMps > 0;
  if (up) {
    s.upMps -= gravity * t;
    s.up = Math.max(0, s.up + s.upMps * t);
    if (s.up === 0) s.upMps = 0;
  }
  const landed = up && s.up === 0;
  if (!up) s.strideM += Math.hypot(s.x - from.x, s.z - from.z);
  const { strideM, runStrideM } = player.step;
  s.trod = landed || s.strideM > (input.run ? runStrideM : strideM);
  if (s.trod) s.strideM = 0;
  s.out ||= s.z > room.d / 2 - door.leaveM && Math.abs(s.x - door.x) < door.w / 2;
}

/** How far to one side of where they're looking something is (radians). */
export function offView(s: Walker, x: number, z: number): number {
  const off = Math.atan2(x - s.x, -(z - s.z)) - s.yaw;
  return Math.abs(Math.atan2(Math.sin(off), Math.cos(off)));
}
