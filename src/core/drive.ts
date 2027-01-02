import type { GameData, Goes, RideId, VehicleId } from '../data';
import { throughFence } from './farms';
import { besideGear } from './gearSale';
import { onFoot } from './hop';
import { offLawn, stepKerb } from './lawns';
import type { GameState, Input } from './state';
import { atGarage } from './storeDoor';
import { lotAt, type Place, placeOf, type Spot, toTown, toYard } from './town';

/**
 * Something to drive, in the town's own metres, wherever it's been left. It's a pair of wheels in front and a
 * pair behind, each holding on sideways only so hard, so it slides the way a car on snow does.
 */
export interface Motor {
  is: RideId;
  /**
   * It has a sign on it. With `sale` it has to be paid for before they can take it, and with `try` anybody can
   * hop in and the sign comes down.
   */
  sign: 'sale' | 'try' | null;
  x: number;
  z: number;
  /** Which way it points (radians). 0 is north, and turning right is positive. */
  yaw: number;
  vx: number;
  vz: number;
  /** How fast it's turning (radians a second), and how far round its front wheels are. */
  spin: number;
  steer: number;
  /** How it sits on the snow: how high (m), nose up, and right side up (radians). */
  y: number;
  pitch: number;
  roll: number;
  /** They're in it. */
  on: boolean;
  /** What they're asking of it, for whatever draws and sounds it: -1 to 1, and the hand brake. */
  gas: number;
  slide: boolean;
  /** How far its wheels have rolled (m), and how fast it's going sideways (m/s). */
  rolled: number;
  aside: number;
  /** How deep the snow it's in is (m), less what it goes over without noticing. */
  deep: number;
  /** How much of what it's on is road, or ground somebody has cleared (0 to 1). */
  road: number;
  /** They have to let go of the button before it does the next thing. */
  spent: boolean;
}

const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));
const G = 9.81;
/** How far in from its side the middle of a tyre is (m). */
export const WHEEL_IN_M = 0.12;

/** The way it points, and the way off to its right. */
function ways(yaw: number): { fx: number; fz: number; rx: number; rz: number } {
  const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
  return { fx: s, fz: -c, rx: c, rz: s };
}

/** What there is to know about one of the things they can drive: how it goes, and how big it is. */
export function rideOf(
  data: GameData,
  is: RideId,
): { name: string; goes: Goes; w: number; d: number } {
  if (is === 'car') {
    const { w, d } = data.yard.boxes.car;
    return { name: 'Car', goes: data.drive, w, d };
  }
  const { name, drive, size } = data.vehicles[is];
  return { name, goes: drive, ...size };
}

/**
 * Everything of theirs, left at the side of the road in front of a house. The first is nearest the gate and the rest are
 * on ahead of it. With a blade on the first, they're well behind it instead, out of its way and clear of any driveway.
 */
export function parkedOut(
  data: GameData,
  house: string,
  rides: readonly RideId[],
  plow = false,
): Motor[] {
  return rides.map((is, i) => parkedAt(data, house, is, plow && i > 0 ? -2 - i : i));
}

/** Left at the side of the road in front of a house, `nth` along if there's something there already. */
export function parkedAt(data: GameData, house: string, is: RideId = 'car', nth = 0): Motor {
  const place = placeOf(data, house);
  const home = data.town.homes.find((h) => h.house === house);
  const { halfM = 0 } = data.town.streets.find((s) => s.id === home?.street) ?? {};
  const { x: first, offM, nextM } = data.drive.parked;
  // In front of one of the landmarks it's wherever that says, and anything else is on behind it.
  const stop = data.town.landmarks.find((m) => m.id === home?.before)?.stop;
  if (stop) {
    const x = stop.x + nth * nextM;
    const [on, to] = [x, x - 1].map((at) => toTown(place, { x: at, z: stop.z })) as [Spot, Spot];
    return standing(on, Math.atan2(to.x - on.x, -(to.z - on.z)), is);
  }
  const x = first - nth * nextM;
  const at = toTown(place, { x, z: (home?.frontM ?? 0) - halfM + offM });
  // The house is on its right, the way people park on this side of the ocean.
  const nose = toTown(place, { x: x - 1, z: (home?.frontM ?? 0) - halfM + offM });
  return standing(at, Math.atan2(nose.x - at.x, -(nose.z - at.z)), is);
}

/** Where something's for sale, with its sign up. */
export function forSaleAt(data: GameData, is: VehicleId, sign: Motor['sign']): Motor {
  const { yaw, ...spot } = standsAt(data, data.vehicles[is].stands);
  return { ...standing(spot, yaw, is), sign };
}

/** Where that is in the town, and which way it's turned. */
export function standsAt(
  data: GameData,
  { at, x, z, noseDeg }: GameData['vehicles'][VehicleId]['stands'],
): Stands {
  const mark = data.town.landmarks.find((m) => m.id === at);
  if (!mark) throw new Error(`There is no landmark called ${at}`);
  const place = lotAt(data.town, mark);
  const turn = (noseDeg * Math.PI) / 180;
  const spot = toTown(place, { x, z });
  const nose = toTown(place, { x: x - Math.sin(turn), z: z + Math.cos(turn) });
  return { ...spot, yaw: Math.atan2(nose.x - spot.x, -(nose.z - spot.z)) };
}

export function standing({ x, z }: Spot, yaw: number, is: RideId = 'car'): Motor {
  return {
    ...{ is, sign: null },
    ...{ x, z, yaw, vx: 0, vz: 0, spin: 0, steer: 0, y: 0, pitch: 0, roll: 0 },
    ...{ on: false, gas: 0, slide: false, rolled: 0, aside: 0, deep: 0, road: 1, spent: true },
  };
}

/** How fast it really goes flat out on a ploughed road (m/s), where the engine only just beats the wind. */
export function flatOut({ pullMps2, topMps, rollMps2, windPerM }: Goes): number {
  return Math.sqrt(Math.max(0, pullMps2 - rollMps2) / (pullMps2 / topMps ** 2 + windPerM));
}

/** Something standing in the town, this wide and this far from front to back (m), and which way it faces. */
type Stands = Spot & { yaw: number };
interface Size {
  w: number;
  d: number;
}

/** How far a spot in the town is from its sides (m). */
export function carOff(motor: Motor, data: GameData, at: Spot): number {
  return offBox(motor, rideOf(data, motor.is), at);
}

export function offBox({ x, z, yaw }: Stands, { w, d }: Size, at: Spot): number {
  const { fx, fz, rx, rz } = ways(yaw);
  const [dx, dz] = [at.x - x, at.z - z];
  const along = Math.max(0, Math.abs(dx * fx + dz * fz) - d / 2);
  const across = Math.max(0, Math.abs(dx * rx + dz * rz) - w / 2);
  return Math.hypot(along, across);
}

/** Keeps a round body out of it. */
export function besideCar(motor: Motor, data: GameData, at: Spot, r: number): Spot {
  return motor.on ? at : besideBox(motor, rideOf(data, motor.is), at, r);
}

export function besideBox(box: Stands, size: Size, at: Spot, r: number): Spot {
  const { w, d } = size;
  if (offBox(box, size, at) >= r) return at;
  const { fx, fz, rx, rz } = ways(box.yaw);
  const [dx, dz] = [at.x - box.x, at.z - box.z];
  let [along, across] = [dx * fx + dz * fz, dx * rx + dz * rz];
  const [a, b] = [d / 2 + r - Math.abs(along), w / 2 + r - Math.abs(across)];
  if (b <= a) across = Math.sign(across || 1) * (w / 2 + r);
  else along = Math.sign(along || 1) * (d / 2 + r);
  return { x: box.x + fx * along + rx * across, z: box.z + fz * along + rz * across };
}

/** What pressing the button would do: get them out of what they're in, or into something, or ask about it. */
export function atDoor(
  state: GameState,
  data: GameData,
): { way: 'in' | 'out' | 'ask'; motor: Motor } | null {
  const { motor, others, town, player: p } = state;
  if (!town) return null;
  if (motor?.on)
    return Math.hypot(motor.vx, motor.vz) < data.drive.outMps ? { way: 'out', motor } : null;
  // What's backed up to the garage is right beside its door. Facing that, it's the door they mean.
  if (p.act.kind !== 'none' || p.load > 0 || p.board || atGarage(state, data)) return null;
  const at = toTown(town.place, p);
  let near: { motor: Motor; far: number } | null = null;
  for (const m of motor ? [motor, ...others] : others) {
    const far = carOff(m, data, at);
    if (far < data.drive.reachM && far < (near?.far ?? Infinity)) near = { motor: m, far };
  }
  return near && { way: near.motor.sign === 'sale' ? 'ask' : 'in', motor: near.motor };
}

/** From now on this is the one they're using, and whatever they came in stays where they left it. */
export function takeOver(state: GameState, m: Motor): void {
  m.sign = null;
  if (state.motor === m) return;
  state.others = state.others.filter((o) => o !== m);
  if (state.motor) state.others.push(state.motor);
  state.motor = m;
}

/** The way to look from behind it, in the directions of the yard they're in: along it, and into a slide. */
export function behind(m: Motor, { faces }: Place): number {
  const { fx, fz } = ways(m.yaw);
  const ahead = m.vx * fx + m.vz * fz;
  const slide = ahead > 3 ? Math.atan2(m.aside, ahead) * 0.55 : 0;
  return m.yaw + slide + Math.atan2(faces.x, faces.z);
}

/** Lets them in or out, and drives while they're in. Returns whether they're in it. */
export function drive(state: GameState, data: GameData, input: Input, dt: number): boolean {
  const { town, player: p } = state;
  if (!town) return false;
  const all = state.motor ? [state.motor, ...state.others] : state.others;
  if (!input.grab) for (const m of all) m.spent = false;
  else {
    const door = atDoor(state, data);
    if (door && !door.motor.spent) {
      for (const m of all) m.spent = true;
      p.grabSpent = true;
      if (door.way === 'in') {
        takeOver(state, door.motor);
        onFoot(p);
        door.motor.on = true;
        state.events.push({ type: 'gotIn', is: door.motor.is });
      } else if (door.way === 'out') getOut(state, data, door.motor, town.place);
      else if (door.motor.is !== 'car') state.events.push({ type: 'forSale', is: door.motor.is });
    }
  }
  const m = state.motor;
  if (!m?.on) return false;
  const { pitchMinDeg, pitchMaxDeg } = data.player;
  p.yaw = input.yaw;
  p.pitch = clamp(input.pitch, (pitchMinDeg * Math.PI) / 180, (pitchMaxDeg * Math.PI) / 180);
  m.gas = clamp(input.gas, -1, 1);
  m.slide = input.slide;
  roll(state, data, m, clamp(input.moveX, -1, 1), dt);
  const at = toYard(town.place, m);
  p.vx = p.vz = 0;
  p.x = at.x;
  p.z = at.z;
  p.y = m.y;
  return true;
}

/** Out by whichever side has room, the driver's first. */
function getOut(state: GameState, data: GameData, m: Motor, place: Place): void {
  const { rx, rz, fx, fz } = ways(m.yaw);
  const r = data.player.radiusM;
  const { w, d } = rideOf(data, m.is);
  const out = w / 2 + r + 0.15;
  const { solids } = state.town as NonNullable<GameState['town']>;
  const doors = [-1, 1].map((s) => ({ x: m.x + rx * out * s, z: m.z + rz * out * s }));
  const back = d / 2 + r + 0.15;
  const free = [...doors, { x: m.x - fx * back, z: m.z - fz * back }].find((at) => {
    const kept = solids.keepOut(at.x, at.z, r);
    return Math.hypot(kept.x - at.x, kept.z - at.z) < 0.02;
  });
  const at = toYard(place, free ?? (doors[0] as Spot));
  m.on = m.slide = false;
  m.gas = m.vx = m.vz = m.spin = m.aside = 0;
  const p = state.player;
  p.x = at.x;
  p.z = at.z;
  p.y = state.snow.heightAt(p.x, p.z, true);
  onFoot(p);
  // Whatever they're still holding was for the car.
  p.mainSpent = p.secondSpent = p.swapSpent = p.sourceSpent = p.toolSpent = p.dumpSpent = true;
  p.pickDue = null;
  state.events.push({ type: 'gotOut' });
}

/** What's under it: how deep the snow is, how high it'd stand at each wheel, and how the ground holds. */
function under(
  state: GameState,
  data: GameData,
  m: Motor,
): { deep: number; bare: boolean; road: number; high: number[] } {
  const { town, snow } = state as GameState & { town: NonNullable<GameState['town']> };
  const { goes, w } = rideOf(data, m.is);
  const { frontM, rearM, sinks } = goes;
  const half = w / 2 - WHEEL_IN_M;
  const { fx, fz, rx, rz } = ways(m.yaw);
  let deep = 0;
  const high = [
    [frontM, -half],
    [frontM, half],
    [-rearM, -half],
    [-rearM, half],
  ].map(([along, across]) => {
    const [a, b] = [along as number, across as number];
    const at = toYard(town.place, {
      x: m.x + fx * a + rx * b,
      z: m.z + fz * a + rz * b,
    });
    const lies = snow.heightAt(at.x, at.z);
    deep += lies / 4;
    return lies * (1 - sinks);
  });
  const { road, swept } = town.snow.at(snow.under, m.x, m.z);
  return { deep, bare: swept, road, high };
}

/** Moves it on by one tick. `turn` is how far they're steering (-1 to 1). */
function roll(state: GameState, data: GameData, m: Motor, turn: number, dt: number): void {
  const { goes: d, w } = rideOf(data, m.is);
  const { deep, bare, road, high } = under(state, data, m);
  const { fx, fz, rx, rz } = ways(m.yaw);
  let ahead = m.vx * fx + m.vz * fz;
  let aside = m.vx * rx + m.vz * rz;
  const fast = Math.abs(ahead);

  // The front wheels look for the way it's going, and the rest is up to them.
  const slipping = fast > 2.5 && ahead > 0 ? Math.atan2(aside, fast) : 0;
  const most = d.steer.mostRad / (1 + (fast / d.steer.halfAtMps) ** 2);
  const push = Math.sign(turn) * Math.abs(turn) ** (1 / d.steer.nudge);
  const want = clamp(push * most + slipping * d.steer.catches, -d.steer.mostRad, d.steer.mostRad);
  m.steer += clamp(want - m.steer, -d.steer.perS * dt, d.steer.perS * dt);

  // Along it: the engine, the brakes, and everything that holds it back.
  const depth = Math.max(0, deep - d.deep.fromM);
  let pull = 0;
  if (m.gas > 0)
    pull =
      ahead < -0.3
        ? d.brakeMps2 * m.gas
        : d.pullMps2 * m.gas * Math.max(0, 1 - (ahead / d.topMps) ** 2);
  else if (m.gas < 0)
    pull =
      ahead > 0.3
        ? d.brakeMps2 * m.gas
        : d.pullMps2 * 0.7 * m.gas * Math.max(0, 1 + ahead / d.backMps);
  let drag = d.rollMps2 + d.windPerM * ahead ** 2 + d.deep.perM * depth;
  if (m.slide) drag += d.slideMps2;
  // However deep it is, it can dig its way along.
  const creeping = Math.abs(m.gas) > 0.2 && !m.slide && fast < d.deep.creepMps;
  if (creeping && Math.abs(pull) < drag + d.deep.creepMps2)
    pull = Math.sign(m.gas) * (drag + d.deep.creepMps2);
  ahead += pull * dt;
  ahead -= Math.sign(ahead) * Math.min(Math.abs(ahead), drag * dt);

  // Across it: each end holds on up to a point, and past that it slides.
  const ground = bare ? d.grip.onBare : d.grip.onSnow + (1 - d.grip.onSnow) * road;
  const soft = fast + 1.2;
  const pulling = clamp(Math.abs(pull) / d.pullMps2, 0, 1) * d.grip.pullTakes;
  const hold = (slip: number, grip: number): number =>
    -grip * ground * Math.tanh(d.grip.stiff * slip);
  const way = ahead < 0 ? -1 : 1;
  const front = hold(Math.atan2(aside + m.spin * d.frontM, soft) - m.steer * way, d.grip.front / 2);
  const back = hold(
    Math.atan2(aside - m.spin * d.rearM, soft),
    (d.grip.rear / 2) * (m.slide ? d.grip.slideLeaves : 1 - pulling),
  );
  aside += (front + back) * dt;
  m.spin += ((front * d.frontM - back * d.rearM) / d.twist) * dt;
  m.spin *= Math.exp(-d.settles * dt);
  // Hardly moving, it goes where its wheels point, and nowhere else.
  const slow = Math.exp(-Math.max(0, 3.2 - Math.hypot(ahead, aside)) * 3.5 * dt);
  const goes = (ahead * Math.tan(m.steer)) / (d.frontM + d.rearM);
  m.spin = goes + (m.spin - goes) * slow;
  aside *= slow;

  m.yaw += m.spin * dt;
  const now = ways(m.yaw);
  // It keeps on the way it was going, however it's turned.
  m.vx = fx * ahead + rx * aside;
  m.vz = fz * ahead + rz * aside;
  m.x += m.vx * dt;
  m.z += m.vz * dt;
  m.aside = m.vx * now.rx + m.vz * now.rz;
  m.rolled += ahead * dt;
  knock(state, data, m, dt);

  // Into a bank with a thump, the first time.
  if (depth > 0.16 && m.deep <= 0.16 && fast > 4)
    state.events.push({
      type: 'plough',
      speed: fast,
      ...toYard((state.town as { place: Place }).place, m),
      y: m.y + 0.3,
    });
  m.deep = depth;
  m.road = bare ? 1 : road;

  const [a = 0, b = 0, c = 0, e = 0] = high;
  const ride = 1 - Math.exp(-d.ridePerS * dt);
  const long = d.frontM + d.rearM;
  const lean = clamp((m.spin * ahead) / G, -0.6, 0.6);
  m.y += ((a + b + c + e) / 4 - m.y) * ride;
  m.pitch += (Math.atan2((a + b - c - e) / 2, long) + clamp(pull, -6, 6) * 0.004 - m.pitch) * ride;
  // It rolls out of a turn, on top of whatever it's standing on.
  m.roll += (Math.atan2((a + c - b - e) / 2, w - 0.22) + lean * d.leans - m.roll) * ride;
  tracks(state, data, m);
}

/** The most the garage door can send it round (radians a second). */
const NUDGE = 0.8;

/** Off whatever it's run into, with some of its speed. */
function knock(state: GameState, data: GameData, m: Motor, dt: number): void {
  let leans = false;
  const { solids, place } = state.town as NonNullable<GameState['town']>;
  const { round, bounce, twist } = rideOf(data, m.is).goes;
  for (const along of [round.alongM, 0, -round.alongM]) {
    const { fx, fz } = ways(m.yaw);
    const spot = { x: m.x + fx * along, z: m.z + fz * along };
    throughFence(state, data, m, spot, round.r);
    leans = offLawn(state, data, m, spot, round.r, dt) || leans;
    const [x, z] = [m.x + fx * along, m.z + fz * along];
    const { minX, maxX, minZ, maxZ } = data.town.walk;
    const first = solids.keepOut(x, z, round.r);
    let kept: Spot = first;
    for (const o of state.others) kept = besideCar(o, data, kept, round.r);
    for (const l of state.town?.leavers ?? [])
      if (l.is !== 'gone') kept = besideBox(l.m, l.who.size, kept, round.r);
    kept = besideGear(state, data, kept, round.r);
    const to = { x: clamp(kept.x, minX, maxX), z: clamp(kept.z, minZ, maxZ) };
    const [dx, dz] = [to.x - x, to.z - z];
    const by = Math.hypot(dx, dz);
    if (by < 1e-5) continue;
    m.x += dx;
    m.z += dz;
    const [nx, nz] = [dx / by, dz / by];
    // How fast that part of it was going into the thing.
    const [wx, wz] = [-m.spin * fz * along, m.spin * fx * along];
    const into = (m.vx + wx) * nx + (m.vz + wz) * nz;
    if (into >= 0) continue;
    const arm = along * (fx * nz - fz * nx);
    if (first.soft) {
      // It stops there, and only nudges round a little.
      m.vx -= nx * into;
      m.vz -= nz * into;
      m.spin = clamp(m.spin - (arm * into) / twist, -NUDGE, NUDGE);
    } else {
      const push = (-into * (1 + bounce)) / (1 + arm ** 2 / twist);
      m.vx += nx * push;
      m.vz += nz * push;
      m.spin += (arm * push) / twist;
    }
    if (into < -1.2)
      state.events.push({
        type: 'knock',
        speed: -into,
        ...toYard(place, { x: x - nx * round.r, z: z - nz * round.r }),
        y: m.y + 0.5,
      });
  }
  // Whatever's on the front gets there first.
  const front =
    state.plow?.on === m.is ? state.plow : state.thrower?.on === m.is ? state.thrower : null;
  stepKerb(state, data, m, leans || front?.leans === true, dt);
}

/** In a yard, its wheels pack the snow down behind them. */
function tracks(state: GameState, data: GameData, m: Motor): void {
  const { place } = state.town as NonNullable<GameState['town']>;
  if (Math.hypot(m.vx, m.vz) < 0.2) return;
  const { goes, w } = rideOf(data, m.is);
  const { frontM, rearM } = goes;
  const half = w / 2 - WHEEL_IN_M;
  const { fx, fz, rx, rz } = ways(m.yaw);
  for (const along of [frontM, -rearM])
    for (const across of [-half, half]) {
      const at = toYard(place, {
        x: m.x + fx * along + rx * across,
        z: m.z + fz * along + rz * across,
      });
      if (state.snow.holds(at.x, at.z)) state.snow.press(at.x, at.z, 0.14, 1);
    }
}
