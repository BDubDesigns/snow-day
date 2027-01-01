import { inHand } from '../core/belt';
import { jobOn } from '../core/job';
import type { GameState } from '../core/state';
import { toTown } from '../core/town';

/** What the page knows that the rules don't. */
export interface Around {
  /** The yard, the store, a menu, or a phone being held upright. */
  screen: string;
  using?: string;
  brand?: string;
  mode?: string;
  house?: string;
  /** Whose yard it is, with two players in it. */
  company?: string;
  together?: boolean;
  shopper?: Indoors | null;
  homebody?: Indoors | null;
  /** What the words on the screen say, since the picture is only the 3D. */
  words?: string[];
}
/** Somebody on their feet in the store or the garage, in its own metres. */
interface Indoors {
  x: number;
  z: number;
  yaw: number;
  pitch: number;
  at: string | null;
}
export type Where = Around & Record<string, unknown>;

const cm = (n: number): number => Math.round(n * 100) / 100;
const degrees = (n: number): number => Math.round((n * 180) / Math.PI);
const spot = (at: { x: number; z: number }): { x: number; z: number } => ({
  x: cm(at.x),
  z: cm(at.z),
});

/** Where they are and what they're doing, as plain numbers: enough to stand somebody else in the same spot. */
export function where(state: GameState, around: Around): Where {
  const { player: p, motor, plow, thrower, snow, town } = state;
  const job = jobOn(state);
  const { shopper, homebody, ...rest } = around;
  const stood = (p: Indoors): Record<string, unknown> => ({
    ...spot(p),
    yaw: degrees(p.yaw),
    pitch: degrees(p.pitch),
    at: p.at,
  });
  return {
    ...rest,
    yard: { ...spot(p), y: cm(p.y), yaw: degrees(p.yaw), pitch: degrees(p.pitch) },
    ...(town && { town: spot(toTown(town.place, p)) }),
    ...(shopper && { store: stood(shopper) }),
    ...(homebody && { garage: stood(homebody) }),
    storm: snow.storm.id,
    icy: snow.icy,
    doing: p.act.kind,
    tool: inHand(state),
    litres: Math.round(p.load * 1000),
    clipboard: p.board,
    ...(motor && {
      ride: {
        is: motor.is,
        on: motor.on,
        ...spot(motor),
        yaw: degrees(motor.yaw),
        mps: cm(Math.hypot(motor.vx, motor.vz)),
        deepM: cm(motor.deep),
      },
    }),
    ...(plow && {
      plow: {
        on: plow.on,
        down: plow.down,
        throws: plow.way < 0 ? 'left' : plow.way > 0 ? 'right' : 'ahead',
        kg: Math.round(plow.kg),
        stuck: plow.stuck,
      },
    }),
    ...(thrower && {
      thrower: {
        on: thrower.on,
        down: thrower.down,
        throws: degrees(thrower.chute),
        strain: cm(thrower.strain),
      },
    }),
    ...(town?.gps.to && { gps: { to: town.gps.to, leftM: Math.round(town.gps.leftM) } }),
    ...(town?.own.to && { own: { to: town.own.to, leftM: Math.round(town.own.leftM) } }),
    job: {
      name: job.name,
      percent: Math.round(job.share * 100),
      workedS: Math.round(job.workedS),
      done: job.done,
    },
  };
}
