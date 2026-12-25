import type { GameData } from '../data';
import { nextTool, type ToolId } from './belt';
import { shovelInReach } from './player';
import type { GameState } from './state';

export type ButtonIcon =
  'push' | 'dig' | 'toss' | 'ball' | 'throw' | 'scoop' | 'pack' | 'cancel' | 'sweep';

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
      ? `Put ${data.tools.shovels[p.shovel].push ? 'pusher' : 'shovel'} down`
      : null;
  const face = (id: ToolId): { icon: ButtonIcon; label: string } => {
    if (id === 'brush') return { icon: 'sweep', label: 'Brush' };
    if (id === 'hands') return { icon: 'scoop', label: 'Hands' };
    const { push, name, short } = data.tools.shovels[id];
    return { icon: push ? 'push' : 'dig', label: short ?? name };
  };
  const next = face(nextTool(state));
  if (p.brush)
    return {
      main: face('brush'),
      second: null,
      grab: near ? grab : null,
      source: null,
      tool: next,
    };
  if (p.shovel) {
    // Filling, the ring round the button shows how full. Up off the ground, letting go throws it.
    const loaded = p.load > 0 && p.act.kind !== 'dig';
    const main = loaded
      ? { icon: 'toss' as const, label: 'Let go' }
      : data.tools.shovels[p.shovel].push
        ? { icon: 'push' as const, label: 'Push' }
        : { icon: 'dig' as const, label: 'Shovel' };
    return { main, second: null, grab, source: null, tool: next };
  }
  const source = p.source;
  // With bare hands there's plenty on the screen already, so it waits until there's a car to brush.
  const tool = next.label !== 'Brush' || (state.byCar && !near && !state.carDone) ? next : null;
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
