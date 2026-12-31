import type { Vector3Like } from 'three';
import { type Motor, standing } from '../core/drive';
import { lotAt, NOWHERE, placeOf, toTown } from '../core/town';
import type { GameData, House, Hour, TourPlace } from '../data';

/** Somewhere to look at the town from with nobody there, in the town's own metres. */
export interface Vista {
  eye: Vector3Like;
  to: Vector3Like;
  /** The middle of the ground that the sun's shadows are drawn on. It stays put, so they don't crawl. */
  shade: Vector3Like;
  fovDeg: number;
  /** How far over to the right what's looked at is, as a share of half the screen. */
  aside: number;
  /** The yards that are close enough to be drawn close up. */
  near: readonly House['id'][];
  hour: Hour;
  /** A truck with its plow on, and nobody in it. */
  truck: Motor | null;
  /** Nothing in it moves. */
  still: boolean;
}

/** It takes this share of its time to get going, and this much to come to rest. */
const EASES = { in: 0.15, out: 0.3 };

/** How far along its way it is, 0 to 1, after this share of its time. It sets off gently and comes gently to rest. */
export function gone(share: number): number {
  const t = Math.min(1, Math.max(0, share));
  const early = Math.min(t, EASES.in);
  const late = Math.max(0, t - (1 - EASES.out));
  const far = (early * early) / (2 * EASES.in) + (t - early) - (late * late) / (2 * EASES.out);
  return far / (1 - (EASES.in + EASES.out) / 2);
}

/** What one of the main screen's places looks like from this far along its way (0 to 1). */
export function vistaOf(
  data: GameData,
  place: TourPlace,
  along: number,
  aside: number,
  still = false,
): Vista {
  const { at, eye, to, fovDeg, near, hour, truck } = place;
  const mark = data.town.landmarks.find((m) => m.id === at);
  const lot = mark ? lotAt(data.town, mark) : at ? placeOf(data, at) : NOWHERE;
  const spot = (p: readonly [number, number, number][], shares: readonly number[]): Vector3Like => {
    const sum = (axis: 0 | 1 | 2): number =>
      p.reduce((all, v, i) => all + v[axis] * (shares[i] as number), 0);
    return { ...toTown(lot, { x: sum(0), z: sum(2) }), y: sum(1) };
  };
  const back = 1 - along;
  const turned = Math.atan2(-lot.faces.x, lot.faces.z);
  return {
    eye: spot(eye, [back * back, 2 * back * along, along * along]),
    to: spot(to, [back, along]),
    shade: spot(to, [0.5, 0.5]),
    truck: truck
      ? standing(toTown(lot, truck), turned + (truck.yawDeg * Math.PI) / 180, 'truck')
      : null,
    ...{ fovDeg, aside, near, hour, still },
  };
}
