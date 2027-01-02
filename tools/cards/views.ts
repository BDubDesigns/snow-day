import type { RoadShot } from './road';

/** Which yard a picture's of, and which of the jobs there: only the front walk has a picture of its own. */
export const yardOf = (picture: string): { house: string; which: number } => ({
  house: picture.replace(/Walk$/, ''),
  which: picture.endsWith('Walk') ? 1 : 0,
});

/**
 * Where the camera stands for each neighbor's picture, and what it looks at, in yard metres. For a road that somebody
 * wants plowed it's the town's own, and `plows` says how far they've got with it.
 */
export const VIEWS: Record<
  string,
  { from: number[]; to: number[]; fovDeg: number; plows?: RoadShot }
> = {
  single: { from: [1.2, 4.6, 13.2], to: [-1.7, 0.75, 1.6], fovDeg: 36 },
  short: { from: [-0.2, 4.8, 14.2], to: [-3.1, 0.8, -0.5], fovDeg: 38 },
  steps: { from: [2.4, 8.2, 12.6], to: [-3.4, 0.2, 0], fovDeg: 43 },
  side: { from: [-9.6, 5.2, 14.4], to: [-3.4, 0.9, -1.4], fovDeg: 37 },
  ring: { from: [-3.4, 5.4, 15.2], to: [-0.2, 0.9, 1], fovDeg: 38 },
  hens: { from: [-1.6, 6.6, 15.4], to: [0.6, 0.4, -0.6], fovDeg: 44 },
  driveWalk: { from: [-6.4, 4.8, 14.4], to: [-3.1, 0.8, -0.8], fovDeg: 38 },
  drive: { from: [9.2, 4.4, 13.6], to: [5.6, 0.7, 0], fovDeg: 38 },
  hall: { from: [3.6, 6.4, 19.5], to: [-1.6, 2.1, -1], fovDeg: 44 },
  brick: { from: [3.2, 5, 14.6], to: [-0.6, 0.9, -0.5], fovDeg: 40 },
  manor: { from: [6.4, 7.4, 17.6], to: [-0.6, 1.4, -1.5], fovDeg: 46 },
  grange: { from: [4.6, 5.6, 15.4], to: [-0.4, 2.3, 0], fovDeg: 42 },
  doubleWalk: { from: [0.6, 4.9, 14.6], to: [-3.4, 0.8, -0.6], fovDeg: 38 },
  double: { from: [10.4, 5, 14.6], to: [5.2, 0.7, -0.6], fovDeg: 40 },
  shed: { from: [1.6, 6.4, 14.8], to: [0, 0.4, -0.4], fovDeg: 46 },
  bar: { from: [-7.6, 3.5, 20.6], to: [2, 0.9, 9.4], fovDeg: 44 },
  barn: { from: [1.2, 3.4, 13], to: [5.6, 1.5, -2], fovDeg: 42 },
  sides: {
    from: [121.9, 3.7, 5.6],
    to: [126.4, 0.7, 14.4],
    fovDeg: 46,
    plows: { off: { x: 126.6, z: 40, yawDeg: 0 }, goneM: 26 },
  },
  drift: {
    from: [335.4, 4.3, -218.5],
    to: [339.7, 1.7, -201],
    fovDeg: 44,
    plows: { off: { x: 338.9, z: -212, yawDeg: 180 }, goneM: 8 },
  },
  loop: {
    from: [344.1, 3.7, -163.8],
    to: [339.6, 0.7, -172.4],
    fovDeg: 46,
    plows: { off: { x: 339.4, z: -198, yawDeg: 180 }, goneM: 26 },
  },
};
