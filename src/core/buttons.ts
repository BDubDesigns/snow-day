import type { GameData } from '../data';
import { inHand, nextTool, type ToolId } from './belt';
import { atDoor, rideOf } from './drive';
import { atPlow } from './plowSale';
import { canChop } from './ice';
import { dumps, shovelInReach } from './player';
import { isPushed } from './aim';
import { jobOn } from './job';
import type { GameState } from './state';

export type ButtonIcon =
  | 'push'
  | 'blow'
  | 'chop'
  | 'salt'
  | 'dig'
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
  | 'throwRight';

/** What a tool goes by on a button. */
export function faceOf(id: ToolId, data: GameData): { icon: ButtonIcon; label: string } {
  if (id === 'brush') return { icon: 'sweep', label: 'Brush' };
  if (id === 'salt') return { icon: 'salt', label: 'Salt' };
  if (id === 'hands') return { icon: 'scoop', label: 'Hands' };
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
  /** What going on to the next tool would put in their hands. Null with nothing to change to. */
  tool: { icon: ButtonIcon; label: string } | null;
  /** There's a load up that can be tipped out to either side. */
  tip: boolean;
  /** They're in the car, so the buttons are its pedals. */
  drives?: boolean;
  /** There's a plow on it, or a chute: these are the sides that can still go round to. */
  sides?: { left: boolean; right: boolean };
} {
  const p = state.player;
  const door = atDoor(state, data);
  if (state.motor?.on) {
    const plow = state.plow?.on === state.motor.is ? state.plow : null;
    return {
      main: { icon: 'drift', label: 'Drift' },
      second: null,
      grab: door ? 'Get out' : null,
      source: null,
      tool:
        plow &&
        (plow.down
          ? { icon: 'bladeUp', label: 'Lift blade' }
          : { icon: 'bladeDown', label: 'Drop blade' }),
      tip: false,
      drives: true,
      ...(plow && { sides: { left: plow.way > -1, right: plow.way < 1 } }),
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
  const selling = atPlow(state, data);
  const grab = door
    ? door.way === 'ask'
      ? `For sale: ${rideOf(data, door.motor.is).name.toLowerCase()}`
      : 'Get in'
    : selling
      ? `For sale: ${data.plow.sale.name.toLowerCase()}`
      : near
        ? `Grab ${data.tools.shovels[near.id].name.toLowerCase()}`
        : p.shovel && data.tools.putsDown
          ? `Put ${isPushed(data.tools.shovels[p.shovel]) ? (data.tools.shovels[p.shovel].push ? 'pusher' : 'snowblower') : 'shovel'} down`
          : null;
  const to = nextTool(state);
  const next = to === inHand(state) ? null : faceOf(to, data);
  if (p.brush || p.salting)
    return {
      main: faceOf(p.brush ? 'brush' : 'salt', data),
      second: null,
      grab: near || door || selling ? grab : null,
      source: null,
      tool: next,
      tip: false,
    };
  if (p.shovel && data.tools.shovels[p.shovel].blow) {
    const { way, blocked } = p.blow;
    const no = p.act.kind === 'blow' && p.act.done ? blocked : null;
    return {
      main: { icon: 'blow', label: no === 'step' ? 'No steps' : no ? 'Too tight' : 'Blow' },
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
        : { icon: 'dig' as const, label: 'Shovel' };
    // Only while there's bare ice in front of them.
    const second = canChop(state, data) ? { icon: 'chop' as const, label: 'Chop' } : null;
    const tip = loaded && dumps(state, data, true);
    return { main, second, grab, source: null, tool: next, tip };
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
