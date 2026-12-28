import type { GameData } from '../data';
import type { SnowField } from './snowField';

/** How far apart the rows across the driveway are that get looked at (m). */
const ROW_M = 0.1;

/** How far out the car's way has to be clear (z): across the road, so it can pull out and drive off. */
export function roadEdge({ street, jobs }: GameData): number {
  return street.z - street.halfM - street.shoulderM + jobs[0].out.intoM;
}

/**
 * Whether the parked car could back out to the road: a strip as wide as it is, with a little to spare,
 * and next to no snow in it deeper than `deepM`, all the way from just behind its bumper. It can drift to one side as it goes.
 */
export function wayOut(snow: SnowField, data: GameData, deepM: number): boolean {
  const { apron, boxes, driveway } = data.yard;
  // Where the driveway stops at the plough's bank, there's no getting out for anybody.
  if (!apron) return true;
  const { car } = boxes;
  const { crumbM, spareM, steerM, tailM } = data.jobs[0].out;
  const half = car.w / 2 + spareM;
  const n = Math.max(1, Math.floor((driveway.w - half * 2) / snow.cell) + 1);
  const west = driveway.x - ((n - 1) * snow.cell) / 2;
  const wide = Math.ceil((half * 2) / snow.cell);
  const crumbs = Math.round(crumbM / snow.cell);
  const drift = Math.max(1, Math.round((steerM * ROW_M) / snow.cell));
  // Which places across the driveway it could be in, row by row.
  let can = Array.from({ length: n }, (_, i) => Math.abs(west + i * snow.cell - car.x) < steerM);
  const from = car.z + car.d / 2 + tailM;
  const to = roadEdge(data);
  for (let z = from; z < to; z += ROW_M) {
    // How many blocked squares come before each one.
    const before = [0];
    for (let i = 0; i < n + wide; i++) {
      const deep = snow.depthAt(west - half + i * snow.cell, z) > deepM;
      before.push((before[i] as number) + (deep ? 1 : 0));
    }
    const was = can;
    can = was.map((_, i) => {
      if ((before[i + wide] as number) - (before[i] as number) > crumbs) return false;
      for (let d = -drift; d <= drift; d++) if (was[i + d]) return true;
      return false;
    });
    if (!can.includes(true)) return false;
  }
  return true;
}
