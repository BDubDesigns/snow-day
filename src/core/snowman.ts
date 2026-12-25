import type { GameData } from '../data';

/** The snowman: three balls and a hat. Hits wear his parts down, and he builds himself again. */
export interface Snowman {
  x: number;
  z: number;
  yaw: number;
  headHp: number;
  middleHp: number;
  hatOn: boolean;
  /** Counts down to a rebuild once he's missing something, or 0. */
  rebuildS: number;
  hits: number;
  /** Which way the last hit pushed him, and how hard, for the view's wobble. */
  push: { x: number; z: number; count: number };
}

export function newSnowman(data: GameData): Snowman {
  const { x, z, yawDeg } = data.yard.snowman;
  return {
    x,
    z,
    yaw: (yawDeg * Math.PI) / 180,
    headHp: data.snowman.head.hp,
    middleHp: data.snowman.middle.hp,
    hatOn: true,
    rebuildS: 0,
    hits: 0,
    push: { x: 0, z: 0, count: 0 },
  };
}

/** The balls still standing, top first, with their middles. */
export function standingParts(
  man: Snowman,
  data: GameData,
): { part: 'hat' | 'head' | 'middle' | 'base'; r: number; y: number }[] {
  const s = data.snowman;
  const parts: { part: 'hat' | 'head' | 'middle' | 'base'; r: number; y: number }[] = [];
  if (man.hatOn && man.headHp > 0) parts.push({ part: 'hat', r: s.hat.r, y: s.hat.y });
  if (man.headHp > 0) parts.push({ part: 'head', r: s.head.r, y: s.head.y });
  if (man.middleHp > 0) parts.push({ part: 'middle', r: s.middle.r, y: s.middle.y });
  parts.push({ part: 'base', r: s.base.r, y: s.base.y });
  return parts;
}
