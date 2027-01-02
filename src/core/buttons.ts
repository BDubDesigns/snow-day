import type { GameData } from '../data';
import { inHand, isToy, nextTool, type ToolId } from './belt';
import { atDoor, rideOf } from './drive';
import { atGear } from './gearSale';
import { atTrunk } from './trunk';
import { canChop } from './ice';
import { atGarage } from './storeDoor';
import { dumps, shovelInReach } from './player';
import { isPushed } from './aim';
import { jobOn } from './job';
import { burning } from './toys';
import { canBurn, leftOf } from './purse';
import type { GameState } from './state';
import { stepBelow } from './treads';

export type ButtonIcon =
  | 'push'
  | 'blow'
  | 'chop'
  | 'salt'
  | 'dig'
  | 'jump'
  | 'tipLeft'
  | 'tipRight'
  | 'toss'
  | 'ball'
  | 'throw'
  | 'scoop'
  | 'pack'
  | 'cancel'
  | 'sweep'
  | 'sign'
  | 'drift'
  | 'away'
  | 'bladeDown'
  | 'bladeUp'
  | 'throwLeft'
  | 'throwRight'
  | 'firecracker';

/** What a tool goes by on a button. */
export function faceOf(id: ToolId, data: GameData): { icon: ButtonIcon; label: string } {
  if (id === 'brush') return { icon: 'sweep', label: 'Brush' };
  if (id === 'salt') return { icon: 'salt', label: 'Salt' };
  if (id === 'hands') return { icon: 'scoop', label: 'Hands' };
  if (isToy(id)) return { icon: id, label: data.toys[id].short };
  const { push, blow, name, short } = data.tools.shovels[id];
  return { icon: blow ? 'blow' : push ? 'push' : 'dig', label: short ?? name };
}

/** What each button does right now, from what's in hand. The one place that decides it. */
export function buttonsFor(
  state: GameState,
  data: GameData,
): {
  main: { icon: ButtonIcon; label: string };
  second: { icon: ButtonIcon; label: string } | null;
  grab: string | null;
  source: 'near' | 'carried' | null;
  /** What the opener for the garage door at home would do, from the wheel. */
  opener?: string;
  /** What going on to the next tool would put in their hands. Null with nothing to change to. */
  tool: { icon: ButtonIcon; label: string } | null;
  /** There's a load up that can be tipped out to either side. */
  tip: boolean;
  /** They're in the car, so the buttons are its pedals. */
  drives?: boolean;
  /** There's a plow on it, a chute, or a pusher in hand: these are the sides that can still go round to. */
  sides?: { left: boolean; right: boolean };
} {
  const p = state.player;
  const door = atDoor(state, data);
  const does = atGarage(state, data);
  const garage = does && (does === 'open' ? 'Open the garage' : 'Shut the garage');
  if (state.motor?.on) {
    const { is } = state.motor;
    const plow = state.plow?.on === is ? state.plow : null;
    const thrower = state.thrower?.on === is ? state.thrower : null;
    const gear = plow ?? thrower;
    const what = plow ? 'blade' : 'blower';
    return {
      main: { icon: 'drift', label: 'Drift' },
      second: null,
      grab: door ? 'Get out' : null,
      source: null,
      tool:
        gear &&
        (gear.down
          ? { icon: 'bladeUp', label: `Lift ${what}` }
          : { icon: 'bladeDown', label: `Drop ${what}` }),
      tip: false,
      drives: true,
      ...(garage && { opener: garage }),
      ...(gear && { sides: { left: gear.way > -1, right: gear.way < 1 } }),
    };
  }
  if (p.board) {
    const { ready, done } = jobOn(state);
    return {
      main: ready && !done ? { icon: 'sign', label: 'Sign' } : { icon: 'away', label: 'Put away' },
      second: null,
      grab: null,
      source: null,
      tool: null,
      tip: false,
    };
  }
  const near = shovelInReach(state, data);
  const selling = atGear(state, data);
  const trunk = atTrunk(state, data);
  const grab = garage
    ? garage
    : door
      ? door.way === 'ask'
        ? `For sale: ${rideOf(data, door.motor.is).name.toLowerCase()}`
        : 'Get in'
      : selling
        ? `For sale: ${data[selling].sale.name.toLowerCase()}`
        : trunk
          ? `For sale: ${data.toys[trunk].name.toLowerCase()}`
          : near
            ? `Grab ${data.tools.shovels[near.id].name.toLowerCase()}`
            : p.shovel && data.tools.putsDown
              ? `Put ${isPushed(data.tools.shovels[p.shovel]) ? (data.tools.shovels[p.shovel].push ? 'pusher' : 'snowblower') : 'shovel'} down`
              : null;
  const to = nextTool(state);
  const next = to === inHand(state) ? null : faceOf(to, data);
  if (p.brush || p.salting)
    return {
      main: {
        ...faceOf(p.brush ? 'brush' : 'salt', data),
        ...(p.salting && !canBurn(state, 'melt') && { label: 'No money' }),
      },
      second: null,
      grab: garage || near || door || selling || trunk ? grab : null,
      source: null,
      tool: next,
      tip: false,
    };
  if (p.toy) {
    const lit = p.act.kind === 'wind' || p.act.kind === 'throw';
    return {
      main: lit
        ? { icon: 'throw', label: 'Let go' }
        : {
            icon: p.toy,
            label: burning(state)
              ? 'Wait for it'
              : leftOf(state, p.toy) > 0
                ? 'Light it'
                : 'None left',
          },
      second: p.act.kind === 'wind' ? { icon: 'cancel', label: 'Put it out' } : null,
      grab: garage || near || door || selling || trunk ? grab : null,
      source: null,
      tool: next,
      tip: false,
    };
  }
  if (p.shovel && data.tools.shovels[p.shovel].blow) {
    const { way, blocked } = p.blow;
    const no = p.act.kind === 'blow' && p.act.done ? blocked : null;
    const dry = !canBurn(state, 'gas');
    const label = no === 'step' ? 'No steps' : no ? 'Too tight' : dry ? 'No money' : 'Blow';
    return {
      main: { icon: 'blow', label },
      second: null,
      grab,
      source: null,
      tool: next,
      tip: false,
      sides: { left: way > -1, right: way < 1 },
    };
  }
  if (p.shovel) {
    // Filling, the ring round the button shows how full. Up off the ground, letting go throws it.
    const loaded = p.load > 0 && p.act.kind !== 'dig';
    const main = loaded
      ? { icon: 'toss' as const, label: 'Let go' }
      : data.tools.shovels[p.shovel].push
        ? {
            icon: 'push' as const,
            label: p.act.kind === 'shove' && p.shove.refused ? 'Too heavy' : 'Push',
          }
        : stepBelow(state, data) || (p.act.kind === 'dig' && p.scoop.drop)
          ? { icon: 'push' as const, label: 'Push' }
          : { icon: 'dig' as const, label: 'Shovel' };
    // Only while there's bare ice in front of them.
    const second = canChop(state, data) ? { icon: 'chop' as const, label: 'Chop' } : null;
    const tip = loaded && dumps(state, data, true);
    // The pusher turns to one side or the other, and what it can't carry rolls off it there.
    const { way } = p.shove;
    const sides = data.tools.shovels[p.shovel].push && { left: way > -1, right: way < 1 };
    return { main, second, grab, source: null, tool: next, tip, ...(sides && { sides }) };
  }
  const source = p.source;
  const tool = next;
  if (p.act.kind === 'wind') {
    return {
      main: { icon: 'throw', label: 'Let go' },
      second: { icon: 'cancel', label: 'Hold it' },
      grab,
      source,
      tool,
      tip: false,
    };
  }
  if (p.load > 0 && p.act.kind !== 'dig') {
    return {
      main: { icon: 'toss', label: 'Toss' },
      second: { icon: 'pack', label: 'Pack' },
      grab,
      source,
      tool,
      tip: false,
    };
  }
  if (p.ball) {
    return {
      main: { icon: 'throw', label: 'Throw' },
      second: { icon: 'pack', label: 'Keep' },
      grab,
      source,
      tool,
      tip: false,
    };
  }
  return {
    main: { icon: 'ball', label: 'Snowball' },
    second: { icon: 'scoop', label: 'Scoop' },
    grab,
    source,
    tool,
    tip: false,
  };
}
