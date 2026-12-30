import type { GameData } from '../data';
import type { Motor } from './drive';
import type { Plow } from './plow';
import type { BladeAt, RoadSnow, Whose } from './roadSnow';
import type { GameState } from './state';
import { type Spot, toYard } from './town';

// A pile that shuts a road off is packed far too hard and high to push along. A plow has to back up and ram it, and
// every hit knocks a bite out of it, up over both sides.

/** How far out from the pile itself it still counts (m). */
const ROUND_M = 3.2;
/** How far ahead of the blade it looks for something to hit (m). */
const FACE_M = 0.45;
/** They're only counted apart when they're at least this long after one another (s). */
const APART_S = 0.5;
/** Leaning on it for this long, they want telling how it's done (s). */
const LEANS_S = 1.2;

/** The pile a spot is at, if there's one a plow can get through. */
export function pileAt(
  { town }: GameData,
  { x, z }: Spot,
): GameData['town']['closed'][number] | null {
  return (
    town.closed.find(
      (p) =>
        p.gives && Math.abs(x - p.x) < p.w / 2 + ROUND_M && Math.abs(z - p.z) < p.d / 2 + ROUND_M,
    ) ?? null
  );
}

/** How high it stands across the face of a blade, on average (m). */
function face(
  roads: RoadSnow,
  lies: (x: number, z: number) => number,
  at: BladeAt,
  w: number,
): number {
  const [s, c] = [Math.sin(at.yaw), Math.cos(at.yaw)];
  let [sum, n] = [0, 0];
  for (const ahead of [FACE_M / 2, FACE_M])
    for (let u = -0.4; u <= 0.41; u += 0.2) {
      const [x, z] = [at.x + c * u * w + s * ahead, at.z + s * u * w - c * ahead];
      sum += roads.heightAt(x, z) ?? lies(x, z);
      n++;
    }
  return sum / n;
}

/** The blade runs into it. If that's hard enough, a bite of it goes, and most of their speed with it. */
export function ram(
  state: GameState,
  data: GameData,
  m: Motor,
  plow: Plow,
  at: BladeAt,
  speed: number,
  whose: Whose,
  dt: number,
): void {
  plow.hitS += dt;
  const { town, snow } = state;
  const roads = town?.snow.roads;
  if (!roads || !town.snow.shut || !pileAt(data, at)) return;
  const { rams, blade } = data.plow;
  const lies = (x: number, z: number): number => town.snow.at(snow.under, x, z).deep;
  const high = face(roads, lies, at, blade.w);
  if (high < rams.overM) {
    plow.leansS = 0;
    return;
  }
  if (speed < rams.fromMps || plow.hitS < APART_S) {
    // There's no leaning on it. It wants another run up.
    const slower = Math.min(1, rams.creepMps / speed);
    m.vx *= slower;
    m.vz *= slower;
    const was = plow.leansS;
    plow.leansS += dt;
    if (was < LEANS_S && plow.leansS >= LEANS_S) state.events.push({ type: 'needsRun' });
    return;
  }
  plow.hitS = plow.leansS = 0;
  const reach = Math.min(rams.mostM, rams.fromM + rams.perMps * speed);
  // It goes the way they're headed, whichever way the blade is swung.
  // And whatever was on the blade goes up with it.
  const volume =
    roads.bite({ ...at, yaw: m.yaw }, blade.w + rams.widerM, reach, rams.leavesM, whose) +
    plow.load.reduce((sum, v) => sum + v, 0);
  plow.load.fill(0);
  const [s, c] = [Math.sin(m.yaw), Math.cos(m.yaw)];
  // More of it goes to the side the blade throws to.
  const most = 0.5 + 0.3 * plow.way;
  const spots = 3;
  for (const side of [-1, 1])
    for (let i = 0; i < spots; i++) {
      const across = (blade.w / 2 + rams.flankM * ((i + 0.6) / spots)) * side;
      const ahead = reach * 0.4;
      const share = (side > 0 ? most : 1 - most) / spots;
      roads.drop(
        at.x + c * across + s * ahead,
        at.z + s * across - c * ahead,
        0.8,
        volume * share,
        whose,
      );
    }
  m.vx *= rams.keeps;
  m.vz *= rams.keeps;
  state.events.push({
    type: 'rammed',
    speed,
    volume,
    ...toYard(town.place, { x: at.x + s * 0.3, z: at.z - c * 0.3 }),
    y: Math.min(high, 1.2) * 0.6,
  });
}

/** How much of the way through a pile there's a gap by now, wide enough to drive (0 to 1). */
export function throughPile(
  { x, z, w, d, faces }: GameData['town']['closed'][number],
  roads: RoadSnow,
  wideM: number,
  overM: number,
): number {
  const alongZ = faces === 'north' || faces === 'south';
  const { cell } = roads;
  const [across, long] = alongZ ? [w, d] : [d, w];
  let [rows, open] = [0, 0];
  for (let v = -long / 2; v <= long / 2; v += cell) {
    rows++;
    // The widest gap in this row of it.
    let [run, most] = [0, 0];
    for (let u = -across / 2; u <= across / 2; u += cell) {
      const high = alongZ ? roads.heightAt(x + u, z + v) : roads.heightAt(x + v, z + u);
      run = high !== null && high < overM ? run + cell : 0;
      most = Math.max(most, run);
    }
    if (most >= wideM) open++;
  }
  return open / rows;
}
