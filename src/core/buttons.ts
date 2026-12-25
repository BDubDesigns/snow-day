import type { GameData } from '../data';
import { shovelInReach } from './player';
import type { GameState } from './state';

export type ButtonIcon = 'dig' | 'toss' | 'ball' | 'throw' | 'scoop' | 'pack' | 'cancel' | 'sweep';

/** What each button does right now, from what's in hand. The one place that decides it. */
export function buttonsFor(
  state: GameState,
  data: GameData,
): {
  main: { icon: ButtonIcon; label: string };
  second: { icon: ButtonIcon; label: string } | null;
  grab: string | null;
  source: 'near' | 'carried' | null;
  /** What changing tools would put in their hands. */
  tool: { icon: ButtonIcon; label: string } | null;
} {
  const p = state.player;
  const near = shovelInReach(state, data);
  const grab = near
    ? `Grab ${data.tools.shovels[near.id].name.toLowerCase().replace("dad's", "Dad's")}`
    : p.shovel
      ? 'Put shovel down'
      : null;
  const brush = { icon: 'sweep' as const, label: 'Brush' };
  if (p.brush) {
    const tool = p.stowed
      ? { icon: 'dig' as const, label: 'Shovel' }
      : { icon: 'scoop' as const, label: 'Hands' };
    return { main: brush, second: null, grab: near ? grab : null, source: null, tool };
  }
  if (p.shovel) {
    // Filling, the ring round the button shows how full. Up off the ground, letting go throws it.
    const loaded = p.load > 0 && p.act.kind !== 'dig';
    const main = loaded
      ? { icon: 'toss' as const, label: 'Let go' }
      : { icon: 'dig' as const, label: 'Shovel' };
    return { main, second: null, grab, source: null, tool: brush };
  }
  const source = p.source;
  // With bare hands there's plenty on the screen already, so it waits until there's a car to brush.
  const tool = state.byCar && !near && !state.carDone ? brush : null;
  if (p.act.kind === 'wind') {
    return {
      main: { icon: 'throw', label: 'Let go' },
      second: { icon: 'cancel', label: 'Hold it' },
      grab,
      source,
      tool,
    };
  }
  if (p.load > 0 && p.act.kind !== 'dig') {
    return {
      main: { icon: 'toss', label: 'Toss' },
      second: { icon: 'pack', label: 'Pack' },
      grab,
      source,
      tool,
    };
  }
  if (p.ball) {
    return {
      main: { icon: 'throw', label: 'Throw' },
      second: { icon: 'pack', label: 'Keep' },
      grab,
      source,
      tool,
    };
  }
  return {
    main: { icon: 'ball', label: 'Snowball' },
    second: { icon: 'scoop', label: 'Scoop' },
    grab,
    source,
    tool,
  };
}
