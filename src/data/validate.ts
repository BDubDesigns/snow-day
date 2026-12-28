import { z } from 'zod';
import { gameDataShape, type GameData, type Yard } from './schema';

type Path = (string | number)[];

/**
 * Checks across data files that one field's schema can't: things stand inside the snow grid, and
 * numbers that depend on each other agree.
 */
function checkConsistency(data: GameData, ctx: z.RefinementCtx): void {
  const issue = (path: Path, message: string): void => {
    ctx.addIssue({ code: 'custom', path, message });
  };
  const halfX = ((data.snow.cols - 1) * data.snow.cellM) / 2;
  const halfZ = ((data.snow.rows - 1) * data.snow.cellM) / 2;
  const { midZM } = data.snow;
  const check = (yard: Yard, at: Path): void => {
    const { walk, spawn } = yard;
    if (
      Math.max(-walk.minX, walk.maxX) > halfX ||
      Math.max(midZM - walk.minZ, walk.maxZ - midZM) > halfZ
    ) {
      issue([...at, 'walk'], 'The player could walk off the snow grid');
    }
    const inWalk = (p: { x: number; z: number }): boolean =>
      p.x > walk.minX && p.x < walk.maxX && p.z > walk.minZ && p.z < walk.maxZ;
    if (!inWalk(spawn)) issue([...at, 'spawn'], 'The player starts outside the yard');
    if (!inWalk(yard.snowman)) issue([...at, 'snowman'], 'The snowman is out of the yard');
    yard.shovelSpots.forEach((s, i) => {
      if (!inWalk(s)) issue([...at, 'shovelSpots', i], 'This shovel is out of reach');
    });
    if (yard.apron && yard.apron.toZ - midZM > halfZ - data.tools.reachM / 2) {
      issue([...at, 'apron', 'toZ'], 'The player could push snow off the far side of the road');
    }
    if (
      yard.onRoad &&
      Math.max(-yard.onRoad.minX, yard.onRoad.maxX) > halfX - data.tools.reachM - 0.5
    ) {
      issue([...at, 'onRoad'], 'The player could push snow off the end of the road');
    }
    if (yard.steps && yard.steps.riseM >= data.player.climbM) {
      issue([...at, 'steps', 'riseM'], 'The steps are too tall to climb');
    }
  };
  check(data.yard, ['yard']);
  data.houses.forEach(({ id, yard }, i) => {
    if (data.houses.findIndex((h) => h.id === id) !== i) {
      issue(['houses', i, 'id'], 'Two houses share this id');
    }
    if (!yard) return;
    check(yard, ['houses', i, 'yard']);
    // The car is built once, where it's parked, and stays there from house to house.
    const { car } = yard.boxes;
    const same = (Object.keys(car) as (keyof typeof car)[]).every(
      (k) => car[k] === data.yard.boxes.car[k],
    );
    if (yard.across && !data.houses.some((h) => h.id === yard.across?.house)) {
      issue(['houses', i, 'yard', 'across', 'house'], 'There is no house with this id');
    }
    if (!same) issue(['houses', i, 'yard', 'boxes', 'car'], 'The car has to stay where it is');
  });
  if (data.snow.slopeLoose >= data.snow.slopeFresh) {
    issue(['snow', 'slopeLoose'], 'Dug snow must slide more easily than fresh snow');
  }
  data.storms.forEach((storm, i) => {
    const { slopeLoose = data.snow.slopeLoose, slopeFresh = data.snow.slopeFresh } = storm.snow;
    if (slopeLoose >= slopeFresh) {
      issue(['storms', i, 'snow'], 'Dug snow must slide more easily than fresh snow');
    }
    if (data.storms.findIndex((s) => s.id === storm.id) !== i) {
      issue(['storms', i, 'id'], 'Two storms share this id');
    }
  });
  const { career } = data;
  career.neighbors.forEach(({ id, house, needs }, i) => {
    if (!data.houses.some((h) => h.id === house)) {
      issue(['career', 'neighbors', i, 'house'], 'There is no house with this id');
    }
    if (career.neighbors.findIndex((n) => n.id === id) !== i) {
      issue(['career', 'neighbors', i, 'id'], 'Two neighbors share this id');
    }
    if (needs && !career.tools.includes(needs) && !career.shop.some((w) => w.tool === needs)) {
      issue(['career', 'neighbors', i, 'needs'], 'There is no way to get this tool');
    }
  });
  // Each works through one job for each part of the day, so somebody new has to have called by then.
  career.parts.forEach((_, i) => {
    if (career.neighbors.filter((n) => n.firstCalls <= i && !n.needs).length <= i) {
      issue(['career', 'parts', i], 'Nobody would have a job on the first day by this part of it');
    }
  });
  // Only a shovel that lifts gets a walk down to the concrete.
  if (!career.tools.some((t) => t === 'red' || t === 'steel')) {
    issue(['career', 'tools'], 'Career starts without a shovel that lifts');
  }
  career.shop.forEach(({ tool }, i) => {
    if (career.tools.includes(tool)) {
      issue(['career', 'shop', i, 'tool'], 'The shop sells something they start with');
    }
    if (career.shop.findIndex((w) => w.tool === tool) !== i) {
      issue(['career', 'shop', i, 'tool'], 'The shop sells this twice');
    }
  });
  const { store } = data;
  if (store.slots.length < career.shop.length) {
    issue(['store', 'slots'], 'The shop sells more than the store has pegs for');
  }
  store.slots.forEach(({ x, y }, i) => {
    if (Math.abs(x) > store.room.w / 2 || y > store.room.h)
      issue(['store', 'slots', i], 'This peg is outside the store');
  });
  // Starting at the door would be leaving again at once.
  if (store.start.z >= store.room.d / 2 - store.door.leaveM) {
    issue(['store', 'start'], 'They would walk in and straight out again');
  }
  // A blade narrower than two grid squares can miss every one of them.
  for (const [name, tool] of Object.entries({ hands: data.tools.hands, ...data.tools.shovels })) {
    if (Math.min(tool.bladeW, tool.bladeL) < data.snow.cellM * 2) {
      issue(['tools', name], 'The blade is too small for the snow grid');
    }
  }
  if (data.tools.hands.liftM3 < data.throwing.ballM3) {
    issue(['tools', 'hands', 'liftM3'], 'An armful must hold at least one snowball');
  }
  if (data.tools.minReachM >= data.tools.reachM) {
    issue(['tools', 'minReachM'], 'The nearest dig is past the farthest');
  }
  if (
    data.throwing.releaseS >= data.throwing.recoverS ||
    data.throwing.scoopS >= data.throwing.gatherS
  ) {
    issue(['throwing'], 'A throw or a gather ends before its key moment');
  }
  if (data.tools.toss.releaseS >= data.tools.toss.totalS) {
    issue(['tools', 'toss'], 'A toss ends before the snow leaves');
  }
  if (data.tools.dump.tipS >= data.tools.dump.againS) {
    issue(['tools', 'dump'], 'A dump ends before the snow leaves');
  }
  if (data.throwing.slowMps >= data.throwing.fastMps) {
    issue(['throwing', 'slowMps'], 'A soft throw is as fast as a hard one');
  }
}

const gameDataSchema = gameDataShape.superRefine(checkConsistency);

export class GameDataError extends Error {
  override name = 'GameDataError';
}

/** Validates raw game data. Bad data throws with every problem listed, so it fails loudly at startup. */
export function parseGameData(raw: unknown): GameData {
  const result = gameDataSchema.safeParse(raw);
  if (!result.success) {
    throw new GameDataError(`Game data is invalid:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
}
