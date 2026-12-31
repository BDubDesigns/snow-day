import type { GameData, Look, SkyHour, Storm, StormId } from '../data';

/** One of the data's storms. An id it doesn't know (an old save) is the first one. */
export function stormOf(data: GameData, id?: string): Storm {
  return data.storms.find((s) => s.id === id) ?? data.storms[0];
}

export const isStorm = (data: GameData, id: unknown): id is StormId =>
  data.storms.some((s) => s.id === id);

/** The snow's own numbers with a storm laid over them. */
export function snowUnder(data: GameData, storm: Storm): GameData['snow'] {
  return { ...data.snow, ...storm.snow } as GameData['snow'];
}

/** One colour, some of the way to another. */
function blend(from: number, to: number, share: number): number {
  const part = (shift: number): number => {
    const a = (from >> shift) & 255;
    return Math.round(a + (((to >> shift) & 255) - a) * share) << shift;
  };
  return part(16) | part(8) | part(0);
}

/**
 * How the day looks after a storm. With an `hour`, that hour's sun and colours lie over the storm's, and
 * the thicker the storm's cloud, the less of them comes through.
 */
export function lookUnder(data: GameData, storm: Storm, hour?: SkyHour): Look {
  const { look } = data;
  const day = { ...look, ...storm.look, sun: { ...look.sun, ...storm.look.sun } } as Look;
  const light = hour && look.hours[hour];
  if (!light) return day;
  const { sky, sun, ambient, fog } = day;
  const share = look.hourInCloud + (1 - look.hourInCloud) * sky.clear;
  const to = (a: number, b: number): number => blend(a, b, share);
  return {
    ...day,
    sun: {
      ...light.sun,
      colour: to(sun.colour, light.sun.colour),
      strength: sun.strength * light.sun.strength,
    },
    sky: {
      top: to(sky.top, light.sky.top),
      middle: to(sky.middle, light.sky.middle),
      low: to(sky.low, light.sky.low),
      glow: to(sky.glow, light.sky.glow),
      clear: sky.clear,
    },
    ambient: {
      sky: to(ambient.sky, light.ambient.sky),
      ground: to(ambient.ground, light.ambient.ground),
      strength: ambient.strength * light.ambient.strength,
    },
    fog: { ...fog, colour: to(fog.colour, light.fog) },
  };
}
