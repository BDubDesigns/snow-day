import type { GameData, SnowmanKind } from '../data';

/** The snowman: two balls or three and a hat. Hits wear his parts down, and he builds himself again. */
export interface Snowman {
  x: number;
  z: number;
  yaw: number;
  headHp: number;
  /** None to begin with, for one that's only two balls high. */
  middleHp: number;
  hatOn: boolean;
  /** He's been blown to bits, and all that's there is a stump of his lowest ball. */
  stump: boolean;
  /** Counts down to a rebuild once he's missing something, or 0. */
  rebuildS: number;
  hits: number;
  /** Which way the last hit pushed him, and how hard, for the view's wobble. */
  push: { x: number; z: number; count: number };
}

type Shape = GameData['snowman']['kinds'][SnowmanKind];
export type ManPart = 'hat' | 'head' | 'middle' | 'base';

/** How much of his lowest ball is left standing once he's been blown to bits. */
export const STUMP = 0.42;

/** How whoever stands in this yard is built, or null where nobody's made one. */
export function shapeOf({ yard, snowman }: Pick<GameData, 'yard' | 'snowman'>): Shape | null {
  return yard.snowman ? snowman.kinds[yard.snowman.kind] : null;
}

/** All of him, as he was made. */
const whole = ({
  head,
  middle,
}: Shape): Pick<Snowman, 'headHp' | 'middleHp' | 'hatOn' | 'stump'> => ({
  headHp: head.hp,
  middleHp: middle?.hp ?? 0,
  hatOn: true,
  stump: false,
});

/** The one in this yard, or null. Most yards haven't got one. */
export function newSnowman(data: GameData): Snowman | null {
  const at = data.yard.snowman;
  const shape = shapeOf(data);
  if (!at || !shape) return null;
  return {
    x: at.x,
    z: at.z,
    yaw: (at.yawDeg * Math.PI) / 180,
    ...whole(shape),
    rebuildS: 0,
    hits: 0,
    push: { x: 0, z: 0, count: 0 },
  };
}

/** He puts himself back together. */
export const mend = (man: Snowman, data: GameData): void => {
  const shape = shapeOf(data);
  if (shape) Object.assign(man, whole(shape));
};

/** Whether there's any of him missing. */
export function broken(man: Snowman, data: GameData): boolean {
  const middle = shapeOf(data)?.middle;
  return man.stump || !man.hatOn || man.headHp <= 0 || (middle !== undefined && man.middleHp <= 0);
}

/** How far off the middle of his foot something of his is, in his own left, up and forward. */
interface Off {
  x?: number | undefined;
  y: number;
  z?: number | undefined;
}

/** Where a part of him is, for one who leans. */
export function partAt(man: Snowman, { x = 0, y, z = 0 }: Off) {
  const [c, s] = [Math.cos(man.yaw), Math.sin(man.yaw)];
  return { x: man.x + x * c + z * s, y, z: man.z - x * s + z * c };
}

/** What's still standing of him, top first, with the middle of each. */
export function standingParts(
  man: Snowman,
  data: GameData,
): { part: ManPart; r: number; x: number; y: number; z: number }[] {
  const s = shapeOf(data);
  if (!s) return [];
  const { r, y } = s.base;
  if (man.stump) return [{ part: 'base', r: r * 0.8, ...partAt(man, { y: y * STUMP - r * 0.3 }) }];
  const parts: ReturnType<typeof standingParts> = [];
  const put = (part: ManPart, at: Off & { r: number }): void => {
    parts.push({ part, r: at.r, ...partAt(man, at) });
  };
  if (man.hatOn && man.headHp > 0) put('hat', s.hat);
  if (man.headHp > 0) put('head', s.head);
  if (man.middleHp > 0 && s.middle) put('middle', s.middle);
  put('base', s.base);
  return parts;
}
