import type { GameData, Leaver } from '../data';
import { type Motor, offBox, standing } from './drive';
import { jobOn } from './job';
import type { GameState } from './state';
import { placeOf, type Spot, toTown, toYard } from './town';

// Whoever's been snowed in, and drives off once they've been dug out (data/leavers.ts). They know the way, they don't slide,
// and they never run into anybody: they stop, and lean on the horn.

export interface Leaving {
  who: Leaver;
  /** Where it is in the town, just as what they drive themselves is. */
  m: Motor;
  /** Snowed in, with its engine going since what's round it was cleared, on its way, out of sight, or back in the lot for good. */
  is: 'stuck' | 'running' | 'off' | 'gone' | 'later';
  /** How long its engine has been running, and since it was all signed for (s). */
  ranS: number;
  waitS: number;
  /** Which spot it's making for, and how long till it honks again at somebody in its way (s). */
  to: number;
  honkS: number;
}

/** Where one of them stands, and which way it's turned. */
function posed(data: GameData, house: string, at: Leaver['stands']): Motor {
  const place = placeOf(data, house);
  const turn = (at.noseDeg * Math.PI) / 180;
  const spot = toTown(place, at);
  const nose = toTown(place, { x: at.x - Math.sin(turn), z: at.z + Math.cos(turn) });
  return standing(spot, Math.atan2(nose.x - spot.x, -(nose.z - spot.z)));
}

/**
 * All of them as they are on a morning with the missions at these houses behind them. Whoever was dug out `today` is still
 * off wherever they went. Some are only ever there when somebody has called about it, and `calls` is who has.
 */
export const leaversOn = (
  data: GameData,
  helped: readonly string[] = [],
  today: string | null = null,
  calls: readonly string[] = [],
): Leaving[] =>
  data.leavers.who.map((who) => {
    const out = who.house === today || (who.only !== undefined && !calls.includes(who.only));
    const went = out || helped.includes(who.house);
    const m = posed(data, who.house, (went && who.later) || who.stands);
    return {
      ...{ who, m, is: !went ? 'stuck' : who.later && !out ? 'later' : 'gone' },
      ...{ ranS: 0, waitS: 0, to: 0, honkS: 0 },
    };
  });

/** Where they sell something out of the back of one: right behind its trunk. Null while it isn't there. */
export function trunkOf(data: GameData, all: readonly Leaving[]): (Spot & { yaw: number }) | null {
  const seller = all.find((l) => l.who.sells !== undefined && l.is === 'later');
  if (!seller) return null;
  const { m, who } = seller;
  const back = who.size.d / 2 + data.player.radiusM + 0.35;
  return { x: m.x - Math.sin(m.yaw) * back, z: m.z + Math.cos(m.yaw) * back, yaw: m.yaw };
}

/** Whether any of this one is in the way of whoever's walking or driving about. */
export const there = ({ is }: Leaving): boolean => is !== 'gone';

/** They've all gone from a yard, so nothing's in the way there. */
export const leftFrom = (all: readonly Leaving[], house: string): boolean =>
  all.some((l) => l.who.house === house) &&
  all.every((l) => l.who.house !== house || (l.is !== 'stuck' && l.is !== 'running'));

/** The nearest anybody, or anything of theirs, is to the front of it (m), if that's any nearer than it stops for. */
function ahead(state: GameState, data: GameData, { m, who }: Leaving): number {
  const { waitM } = data.leavers;
  const { town, player, motor, others } = state;
  if (!town) return Infinity;
  const [fx, fz] = [Math.sin(m.yaw), -Math.cos(m.yaw)];
  // A box as wide as it is, from its bumper on.
  const box = {
    x: m.x + fx * (who.size.d / 2 + waitM / 2),
    z: m.z + fz * (who.size.d / 2 + waitM / 2),
    yaw: m.yaw,
  };
  const near = (at: Spot, r: number): boolean =>
    offBox(box, { w: who.size.w, d: waitM }, at) < r + 0.1;
  if (!motor?.on && near(toTown(town.place, player), data.player.radiusM)) return 0;
  for (const o of motor ? [motor, ...others] : others) if (near(o, 1.9)) return 0;
  for (const o of town.leavers) if (o.m !== m && there(o) && near(o.m, 1.9)) return 0;
  return Infinity;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** One tick of all of them. */
export function stepLeavers(state: GameState, data: GameData, dt: number): void {
  const { town } = state;
  if (!town) return;
  const job = jobOn(state);
  const at = town.asked ?? town.house;
  for (const l of town.leavers) {
    if (l.is === 'gone' || l.is === 'later') continue;
    const mine = l.who.house === at && !job.off;
    const { line } = l.who;
    if (l.is === 'stuck' || l.is === 'running') {
      const clear =
        mine &&
        (job.done || (line !== undefined && job.lines.some((n) => n.id === line && n.checked)));
      // It's running from then on, whatever becomes of the check.
      if (clear && l.is === 'stuck') {
        l.is = 'running';
        state.events.push({ type: 'starts', id: l.who.id, ...spotOf(state, l) });
      }
      if (l.is === 'running') l.ranS += dt;
      if (!mine || !job.done) continue;
      l.waitS += dt;
      if (l.waitS < l.who.afterS) continue;
      l.is = 'off';
      state.events.push({
        type: 'pullsOut',
        id: l.who.id,
        house: l.who.house,
        ...spotOf(state, l),
      });
    }
    go(state, data, l, dt);
    // Once the last of them is out, there's nothing for a shovel to go round any more.
    const { house } = l.who;
    const snow = town.house === house ? state.snow : town.kept.get(house)?.snow;
    if (snow && !snow.left && leftFrom(town.leavers, house)) snow.left = true;
  }
}

/** How well any of it can be heard from where they are (0 to 1). */
const EARSHOT_M = 48;
const spotOf = (
  state: GameState,
  { m }: Leaving,
): { x: number; y: number; z: number; near: number } => {
  const at = state.town ? toYard(state.town.place, m) : m;
  const far = Math.hypot(at.x - state.player.x, at.z - state.player.z);
  return { x: at.x, y: 0.6, z: at.z, near: Math.max(0, 1 - far / EARSHOT_M) ** 1.5 };
};

/** On down its way, a tick at a time. */
function go(state: GameState, data: GameData, l: Leaving, dt: number): void {
  const { pullMps2, topMps, turnM, lookM, honkS } = data.leavers;
  const { m, who } = l;
  m.on = true;
  const from = l.to > 0 ? (who.goes[l.to - 1] as [number, number]) : null;
  let [x, z] = who.goes[l.to] as [number, number];
  while (Math.hypot(x - m.x, z - m.z) < lookM || passed(m, from, [x, z])) {
    l.to++;
    const next = who.goes[l.to];
    if (!next) {
      l.is = 'gone';
      m.on = false;
      return;
    }
    [x, z] = next;
    break;
  }
  // It makes for a spot a bit further along the line it's on, so it eases over to that and doesn't weave.
  const line = l.to > 0 ? (who.goes[l.to - 1] as [number, number]) : null;
  if (line) {
    const [lx, lz] = [x - line[0], z - line[1]];
    const long = Math.hypot(lx, lz) || 1;
    const on = ((m.x - line[0]) * lx + (m.z - line[1]) * lz) / long;
    const t = Math.min(long, Math.max(0, on) + lookM * 1.6) / long;
    [x, z] = [line[0] + lx * t, line[1] + lz * t];
  }
  const speed = Math.hypot(m.vx, m.vz);
  const off = wrap(Math.atan2(x - m.x, -(z - m.z)) - m.yaw);
  const blocked = ahead(state, data, l) === 0;
  l.honkS = Math.max(0, l.honkS - dt);
  if (blocked && l.honkS === 0 && speed < 1) {
    l.honkS = honkS;
    state.events.push({ type: 'honk', id: who.id, ...spotOf(state, l) });
  }
  // Slower round a corner, and slowest right out of its hole.
  const most = topMps * Math.max(0.3, 1 - Math.abs(off) * 1.1);
  const now = blocked
    ? Math.max(0, speed - 9 * dt)
    : speed < most
      ? Math.min(most, speed + pullMps2 * dt)
      : Math.max(most, speed - 3 * dt);
  m.gas = blocked ? -1 : 1;
  const curve = Math.max(-1, Math.min(1, off * 2.2)) / turnM;
  m.steer += (Math.atan(curve * 2.5) - m.steer) * Math.min(1, dt * 5);
  m.spin = now * (Math.tan(m.steer) / 2.5);
  m.yaw = wrap(m.yaw + m.spin * dt);
  m.vx = Math.sin(m.yaw) * now;
  m.vz = -Math.cos(m.yaw) * now;
  m.x += m.vx * dt;
  m.z += m.vz * dt;
  m.rolled += now * dt;
  // Up over whatever's left under it, and down on the other side.
  const here = state.town && toYard(state.town.place, m);
  const lies = here && state.snow.holds(here.x, here.z) ? state.snow.heightAt(here.x, here.z) : 0;
  m.y += (Math.min(0.12, lies) * 0.4 - m.y) * Math.min(1, dt * 6);
}

/** Whether it's gone by the end of the stretch it's on. */
function passed(
  m: Motor,
  from: readonly [number, number] | null,
  [x, z]: readonly [number, number],
): boolean {
  if (!from) return false;
  return (m.x - x) * (x - from[0]) + (m.z - z) * (z - from[1]) > 0;
}
