import { z } from 'zod';
import { idsOf, type Kind } from '../core/saves';
import { buildingsOf, farmland } from '../core/farms';
import { lotAt, rowOf, toTown } from '../core/town';
import { dialProblems } from '../tuning/dials';
import { gameDataShape, type GameData, type Yard } from './schema';

type Path = (string | number)[];

/** Whether every house has a place in the town, on a street, with nothing else standing there. */
function checkTown(data: GameData, issue: (path: Path, message: string) => void): void {
  const { town, street, snow } = data;
  const runs = (id: string): string | undefined => town.streets.find((s) => s.id === id)?.runs;
  const bad: Path[] = [];
  const lot = (at: Path, l: { street: string; side: string }): void => {
    const way = runs(l.street);
    const good = l.side === 'north' || l.side === 'south' ? 'east' : 'south';
    if (way === good) return;
    bad.push(at);
    issue(
      [...at, 'side'],
      way ? 'That street has no such side' : 'There is no street with this id',
    );
  };
  town.homes.forEach((h, i) => {
    lot(['town', 'homes', i], h);
  });
  town.others.forEach((o, i) => {
    lot(['town', 'others', i], o);
  });
  town.landmarks.forEach((l, i) => {
    lot(['town', 'landmarks', i], l);
  });
  data.houses.forEach(({ id, yard = data.yard }, i) => {
    const homes = town.homes.filter((h) => h.house === id);
    const [home] = homes;
    if (!home || homes.length > 1) {
      issue(['houses', i, 'id'], 'It has to have one place in the town');
      return;
    }
    const { halfM = street.halfM } = town.streets.find((s) => s.id === home.street) ?? {};
    if (yard === data.yard && (home.frontM !== street.z || halfM !== street.halfM)) {
      issue(['town', 'homes'], "The first house's street is not the one its yard has");
    }
    const { sidewalk } = yard;
    if (sidewalk && Math.abs(home.frontM - halfM - town.sidewalk.offM - sidewalk.z) > 1e-6) {
      issue(['houses', i, 'yard', 'sidewalk'], 'It is out of line with the rest of the street');
    }
  });
  if (bad.length) return;
  // The ground each takes up, in the town's metres: all of a yard, or a plain house.
  const halfX = ((snow.cols - 1) * snow.cellM) / 2;
  const back = snow.midZM - ((snow.rows - 1) * snow.cellM) / 2;
  const ground = [
    // What's in front of a landmark is the landmark's.
    ...town.homes.flatMap((h, i) => {
      if (h.before !== undefined) return [];
      const place = lotAt(town, h);
      // Up to its side of the road. The snow on that is everybody's.
      const { halfM = 0 } = town.streets.find((s) => s.id === h.street) ?? {};
      const front = h.frontM - halfM;
      const mid = toTown(place, { x: 0, z: (back + front) / 2 });
      return {
        ...mid,
        w: halfX,
        d: (front - back) / 2,
        place,
        on: h.street,
        at: ['town', 'homes', i] as Path,
      };
    }),
    ...(['others', 'landmarks'] as const).flatMap((kind) =>
      town[kind].map((o, i) => {
        const place = lotAt(town, o);
        const { x, z } = place;
        return {
          x,
          z,
          w: o.w / 2,
          d: o.d / 2,
          place,
          on: o.street,
          at: ['town', kind, i] as Path,
        };
      }),
    ),
    ...buildingsOf(town).map(({ place, w, d }, i) => ({
      ...{ x: place.x, z: place.z, w: w / 2, d: d / 2, place, on: '' },
      at: ['town', 'farms', 'buildings', i] as Path,
    })),
  ].map((g) => (g.place.faces.x ? { ...g, w: g.d, d: g.w } : g));
  const rows: [Path, typeof town.poles][] = [
    [['town', 'poles'], town.poles],
    [['town', 'lamps'], town.lamps],
    ...town.lines.map((l, i): [Path, typeof l] => [['town', 'lines', i], l]),
  ];
  for (const [path, row] of rows) {
    lot(path, row);
    if (bad.length) return;
    rowOf(town, row).forEach(({ x, z }, i) => {
      const at = [...path, 'at', i];
      if (ground.some((g) => Math.abs(x - g.x) < g.w && Math.abs(z - g.z) < g.d))
        issue(at, "It stands in somebody's yard");
      const pad = town.pads.some((p) => Math.abs(x - p.x) < p.w / 2 && Math.abs(z - p.z) < p.d / 2);
      const crossing = town.streets.some(({ runs: way, at: mid, from, to, halfM }) => {
        const [off, along] = way === 'east' ? [z - mid, x] : [x - mid, z];
        return Math.abs(off) < halfM + street.bank.offM && along > from && along < to;
      });
      if (pad || crossing) issue(at, 'It stands in the way');
    });
  }
  town.homes.forEach(({ house, before, ...lot }, i) => {
    if (before === undefined) return;
    const mark = town.landmarks.find((l) => l.id === before);
    const same =
      mark && (['street', 'side', 'at', 'frontM'] as const).every((k) => mark[k] === lot[k]);
    if (!same) issue(['town', 'homes', i, 'before'], 'It has to be right where that landmark is');
    if (before !== house)
      issue(['town', 'homes', i, 'house'], 'It goes by the name of the landmark');
  });
  const bankM = street.bank.offM + street.bank.wideM;
  ground.forEach((a, i) => {
    const under = ground.slice(0, i).some((b) => {
      return Math.abs(a.x - b.x) < a.w + b.w && Math.abs(a.z - b.z) < a.d + b.d;
    });
    if (under) issue(a.at, 'Something else already stands there');
    const inRoad = town.streets.some(({ id, runs: way, at, from, to, halfM }) => {
      if (id === a.on) return false;
      const [off, half, along] = way === 'east' ? [a.z - at, a.d, a.x] : [a.x - at, a.w, a.z];
      const long = way === 'east' ? a.w : a.d;
      return Math.abs(off) < half + halfM + bankM && along + long > from && along - long < to;
    });
    if (inRoad) issue(a.at, 'It stands in the road');
  });
  checkFarms(data, issue, ground);
}

/** Whether the fields are out where there's nothing else, with room to drive past them. */
function checkFarms(
  { town, street }: GameData,
  issue: (path: Path, message: string) => void,
  ground: readonly { x: number; z: number; w: number; d: number }[],
): void {
  const { farms } = town;
  if (!farms) return;
  const bankM = street.bank.offM + street.bank.wideM;
  const inWay = (x: number, z: number, r: number): string | null => {
    if (ground.some((g) => Math.abs(x - g.x) < g.w + r && Math.abs(z - g.z) < g.d + r))
      return "It stands in somebody's yard, or a building";
    const roads = town.streets.some(({ runs, at, from, to, halfM }) => {
      const [off, along] = runs === 'east' ? [z - at, x] : [x - at, z];
      const reach = halfM + bankM + r;
      return Math.abs(off) < reach && along > from - reach && along < to + reach;
    });
    const pads = town.pads.some(
      (p) => Math.abs(x - p.x) < p.w / 2 + r && Math.abs(z - p.z) < p.d / 2 + r,
    );
    return roads || pads ? 'It stands in the road' : null;
  };
  const { panels, bales } = farmland(town);
  const poles = [town.poles, ...town.lines].flatMap((row) => rowOf(town, row));
  for (const [what, all, r] of [
    ['lines', panels, farms.fence.postM],
    ['fields', bales, farms.bale.r],
  ] as const)
    for (const { x, z } of all) {
      const bad = inWay(x, z, r);
      const at = `${x.toFixed(0)}, ${z.toFixed(0)}`;
      if (bad) issue(['town', 'farms', what], `${bad} (${at})`);
      if (poles.some((p) => Math.hypot(p.x - x, p.z - z) < r + 0.3))
        issue(['town', 'farms', what], `There is a power pole there (${at})`);
    }
  farms.lines.forEach(({ from, to, gates }, i) => {
    const half = farms.fence.gateM / 2;
    if (gates.some((g) => g - half <= from || g + half >= to))
      issue(['town', 'farms', 'lines', i, 'gates'], 'That gate is past the end of the fence');
  });
}

/** Whether everybody out on a porch is on one, and says their thanks before the card about the job comes up. */
function checkPeople(data: GameData, issue: (path: Path, message: string) => void): void {
  const { onPorch, manners } = data.people;
  onPorch.forEach(({ house, x, z }, i) => {
    const at = data.houses.find((h) => h.id === house);
    const porch = at && (at.yard ?? data.yard).boxes.porch;
    const on = porch && Math.abs(x - porch.x) < porch.w / 2 && Math.abs(z - porch.z) < porch.d / 2;
    if (!on) issue(['people', 'onPorch', i], 'There is no porch under them');
    if (onPorch.findIndex((o) => o.house === house) < i)
      issue(['people', 'onPorch', i, 'house'], 'Somebody is out on that porch already');
  });
  if (data.jobs.some((j) => manners.thanksAfterS >= j.sweepS))
    issue(['people', 'manners', 'thanksAfterS'], 'The card about the job is up by then');
  if (manners.goneM <= Math.max(manners.nearM, manners.passM))
    issue(['people', 'manners', 'goneM'], 'They would be gone and here at once');
}

/** Whether everywhere the main screen shows is somewhere, and there's something to see before any yard's ready. */
function checkTour(data: GameData, issue: (path: Path, message: string) => void): void {
  const { places } = data.tour;
  const { homes, landmarks } = data.town;
  places.forEach(({ id, at, near }, i) => {
    if (places.findIndex((p) => p.id === id) !== i)
      issue(['tour', 'places', i, 'id'], 'Two places share this id');
    if (at && !homes.some((h) => h.house === at) && !landmarks.some((m) => m.id === at))
      issue(['tour', 'places', i, 'at'], 'There is no yard or landmark with this id');
    near.forEach((n, j) => {
      if (!homes.some((h) => h.house === n))
        issue(['tour', 'places', i, 'near', j], 'There is no house with this id');
    });
  });
  if (places[0]?.near.length)
    issue(['tour', 'places', 0, 'near'], 'The first is on show before any yard is ready');
}

/**
 * Checks across data files that one field's schema can't: things stand inside the snow grid, and
 * numbers that depend on each other agree.
 */
/** What's said about the ids in old saves has to be about ones that are no more, and end at one that is. */
function checkSaves(data: GameData, issue: (path: Path, message: string) => void): void {
  const { renamed, gone } = data.saves;
  for (const [kind, ids] of Object.entries(idsOf(data)) as [Kind, string[]][]) {
    const left = gone[kind] ?? {};
    for (const [was, is] of Object.entries(renamed[kind] ?? {})) {
      if (ids.includes(was)) issue(['saves', 'renamed', kind, was], 'There still is one');
      if (!ids.includes(is) && !(is in left))
        issue(['saves', 'renamed', kind, was], `There is no ${is}`);
    }
    for (const was of Object.keys(left))
      if (ids.includes(was)) issue(['saves', 'gone', kind, was], 'There still is one');
  }
}

function checkConsistency(data: GameData, ctx: z.RefinementCtx): void {
  const issue = (path: Path, message: string): void => {
    ctx.addIssue({ code: 'custom', path, message });
  };
  for (const problem of dialProblems(data, data.tuning.groups))
    issue(['tuning', 'groups'], problem);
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
    if (yard.snowman && !inWalk(yard.snowman))
      issue([...at, 'snowman'], 'The snowman is out of the yard');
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
    const { trampoline: mat } = yard;
    if (mat) {
      const { hop, climbM } = data.player;
      if (mat.matR >= mat.r) issue([...at, 'trampoline'], 'The mat is wider than its frame');
      if (mat.h >= climbM + hop.upMps ** 2 / (2 * hop.gravity))
        issue([...at, 'trampoline'], 'Nobody could hop up onto it');
      const near = ({ x, z, w, d }: { x: number; z: number; w: number; d: number }): boolean =>
        Math.hypot(
          Math.max(0, Math.abs(x - mat.x) - w / 2),
          Math.max(0, Math.abs(z - mat.z) - d / 2),
        ) < mat.r;
      if ([yard.path, ...yard.legs, yard.driveway, ...yard.blocks].some(near))
        issue([...at, 'trampoline'], 'It stands on the walk, or in something');
    }
    const { steps } = yard;
    if (steps && steps.riseM >= data.player.climbM) {
      issue([...at, 'steps', 'riseM'], 'The steps are too tall to climb');
    }
    const { porch } = yard.boxes;
    if (porch?.open) {
      const back = steps && steps.z - steps.treadM * (steps.rises - 1) - steps.topM;
      if (!steps || back === undefined)
        issue([...at, 'boxes', 'porch'], 'There are no steps up to it');
      else if (Math.abs(back - porch.z - porch.d / 2) > 0.01 || Math.abs(steps.x - porch.x) > 0.01)
        issue([...at, 'steps'], "They don't come up to the middle of the porch");
      else if (porch.h - steps.rises * steps.riseM >= data.player.climbM)
        issue([...at, 'boxes', 'porch'], 'The last step up to it is too tall to climb');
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
    if (!same) issue(['houses', i, 'yard', 'boxes', 'car'], 'The car has to stay where it is');
  });
  checkTown(data, issue);
  checkPeople(data, issue);
  checkTour(data, issue);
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
  data.routes.forEach(({ house, streets, road, gate }, i) => {
    if (!road && !gate) issue(['routes', i], 'There is nothing to clear on this road');
    if (!data.houses.some((h) => h.id === house))
      issue(['routes', i, 'house'], 'There is no house with this id');
    streets.forEach((id, j) => {
      if (!data.town.streets.some((s) => s.id === id))
        issue(['routes', i, 'streets', j], 'There is no street with this id');
    });
  });
  const { career } = data;
  /** Everything they start with or can buy. */
  const gets: readonly string[] = [...career.tools, ...career.shop.map((w) => w.tool)];
  career.neighbors.forEach(({ id, house, route, needs, walk, until, after }, i) => {
    if (!data.houses.some((h) => h.id === house)) {
      issue(['career', 'neighbors', i, 'house'], 'There is no house with this id');
    }
    if (career.neighbors.findIndex((n) => n.id === id) !== i) {
      issue(['career', 'neighbors', i, 'id'], 'Two neighbors share this id');
    }
    if (route !== undefined && !data.routes.some((r) => r.id === route)) {
      issue(['career', 'neighbors', i, 'route'], 'There is no road to plow with this id');
    }
    if (walk && !data.houses.find((h) => h.id === house)?.walk) {
      issue(['career', 'neighbors', i, 'walk'], 'The walk is no job of its own at this house');
    }
    if (until && !gets.includes(until)) {
      issue(['career', 'neighbors', i, 'until'], 'There is no way to get this tool');
    }
    if (after && !career.neighbors.some((n) => n.id === after)) {
      issue(['career', 'neighbors', i, 'after'], 'There is no neighbor with this id');
    }
    const wants = data.routes.find((r) => r.id === route)?.needs;
    if (wants && needs !== wants) {
      issue(
        ['career', 'neighbors', i, 'needs'],
        'Nobody can clear this road without what it needs',
      );
    }
    if (needs === 'plow' || needs === 'thrower') return;
    if (needs && !gets.includes(needs)) {
      issue(['career', 'neighbors', i, 'needs'], 'There is no way to get this tool');
    }
  });
  const { missions, urgent, weather, parts, spare } = career;
  const named = (id: string): boolean => career.neighbors.some((n) => n.id === id);
  missions.list.forEach((id, i) => {
    if (!named(id)) issue(['career', 'missions', 'list', i], 'There is no neighbor with this id');
    // Everybody after one of these waits for it. They can be sent to the shop for something they've the money for in a day or
    // two, but what's no use without something else first is a long way off, so that can only be the last.
    const needs = career.neighbors.find((n) => n.id === id)?.needs;
    const far = career.shop.some((w) => w.tool === needs && w.needs);
    if (
      i < missions.list.length - 1 &&
      needs &&
      (far || !career.shop.some((w) => w.tool === needs))
    )
      issue(['career', 'missions', 'list', i], 'This waits for a tool, and the rest wait for it');
  });
  career.neighbors.forEach(({ id, house, route, mission }, i) => {
    const at = ['career', 'neighbors', i, 'mission'];
    if (mission && !missions.list.includes(id)) issue(at, 'This is no mission');
    if (mission && career.neighbors.findIndex((n) => n.mission?.id === mission.id) !== i)
      issue([...at, 'id'], 'Two missions share this id');
    if (mission && route) issue(at, 'Nothing changes at a road');
    if (mission?.off && mission.off.takes >= data.vehicles[mission.off.ride].price)
      issue([...at, 'off', 'takes'], 'This would be giving it away');
    const errand = data.houses.find((h) => h.id === house)?.errand;
    const told = career.neighbors.some((n) => n.house === house && n.mission);
    if (!mission && errand && !told && missions.list.includes(id))
      issue(at, 'Nobody says what the one thing that cannot wait is');
    // The snow it's about has to be able to fall while it's the one they're up to.
    const { storm, done } = weather.waits;
    if (mission?.snow && !weather.deck.includes(mission.snow))
      issue([...at, 'snow'], 'This never falls again');
    // There's only the one day to get ready in, so it can't be for something that waits for something else.
    if (mission?.freeze && !career.shop.some((w) => w.tool === mission.freeze?.buy && !w.needs))
      issue([...at, 'freeze', 'buy'], "They can't just go and buy this");
    if (mission?.freeze?.storm === storm)
      issue([...at, 'freeze', 'storm'], 'This never falls till they are ready for it');
    if (mission?.snow === storm && missions.list.indexOf(id) <= missions.list.indexOf(done))
      issue([...at, 'snow'], 'This waits for the snow, and the snow waits for it');
  });
  if (!missions.list.includes(weather.waits.done))
    issue(['career', 'weather', 'waits', 'done'], 'This is no mission, so it might never be done');
  urgent.who.forEach(({ id }, i) => {
    if (!named(id)) issue(['career', 'urgent', 'who', i], 'There is no neighbor with this id');
    if (career.neighbors.some((n) => n.id === id && n.once))
      issue(
        ['career', 'urgent', 'who', i],
        'They only ever call the once, and a rush comes after that',
      );
  });
  career.chapters.forEach(({ opens, ends }, i) => {
    const at = ['career', 'chapters', i];
    if (ends && !missions.list.includes(ends.last))
      issue([...at, 'ends', 'last'], 'This is no mission, so it might never end');
    if (!ends && i < career.chapters.length - 1)
      issue([...at, 'ends'], 'Nobody would ever get to the next one');
    if (!opens) return;
    // The first thing that happens in it is the first mission after the last of the one before.
    const last = career.chapters[i - 1]?.ends?.last ?? '';
    if (missions.list.indexOf(opens.about) !== missions.list.indexOf(last) + 1)
      issue([...at, 'opens', 'about'], "This isn't the first mission in it");
  });
  data.leavers.who.forEach(({ id, house, sells, later }, i) => {
    if (sells && (!later || !career.shop.some((w) => w.tool === sells)))
      issue(
        ['leavers', 'who', i, 'sells'],
        'They have nowhere to sell this from, or it has no price',
      );
    if (!data.houses.some((h) => h.id === house))
      issue(['leavers', 'who', i, 'house'], 'There is no house with this id');
    if (data.leavers.who.findIndex((l) => l.id === id) !== i)
      issue(['leavers', 'who', i, 'id'], 'Two of them share this id');
  });
  const { firstDays } = career;
  if (!missions.list.includes(firstDays.opens))
    issue(['career', 'firstDays', 'opens'], 'This is no mission, so it might never call');
  for (const part of ['few', 'longWalks'] as const)
    firstDays[part].forEach((id, i) => {
      const n = career.neighbors.find((other) => other.id === id);
      const at = ['career', 'firstDays', part, i];
      if (!n) issue(at, 'There is no neighbor with this id');
      else if (part === 'few' && (n.needs ?? n.comes ?? missions.list.includes(id)))
        issue(at, "This one can't be counted on to call");
    });
  data.lessons.cards.forEach(({ id, when, storm, says, title, shows }, i) => {
    const at = ['lessons', 'cards', i];
    if (data.lessons.cards.findIndex((c) => c.id === id) !== i)
      issue([...at, 'id'], 'Two cards share this id');
    if ((when === 'storm') !== (storm !== undefined))
      issue([...at, 'storm'], 'A card about the snow says which, and no other does');
    if (/[{}]/.test(`${title}${says}`.replace(/\{(who|by|tool|price|store|pay)\}/g, '')))
      issue(at, 'There is nothing to put in one of its gaps');
    shows.forEach((s, j) => {
      if ('yard' in s && !career.neighbors.some((n) => n.house === s.yard))
        issue([...at, 'shows', j], 'There is no job card of this yard');
    });
  });
  data.lessons.steps.forEach(({ id }, i) => {
    const at = ['lessons', 'steps', i, 'id'];
    if (data.lessons.steps.findIndex((s) => s.id === id) !== i)
      issue(at, 'Two steps share this id');
    if (data.lessons.cards.some((c) => c.id === id)) issue(at, 'A card has this id');
  });
  if (urgent.everyDays[0] > urgent.everyDays[1])
    issue(['career', 'urgent', 'everyDays'], 'The least is more than the most');
  if (!gets.includes(weather.waits.needs))
    issue(['career', 'weather', 'waits', 'needs'], 'There is no way to get this tool');
  if (weather.waits.meanwhile.includes(weather.waits.storm))
    issue(['career', 'weather', 'waits', 'meanwhile'], 'This falls while it is meant to wait');
  // Whatever falls, and whatever they own, there has to be a job for each part of the day, and one more to choose from.
  for (const storm of Object.keys(weather.pays) as (keyof typeof weather.pays)[]) {
    const always = career.neighbors.filter(
      (n) =>
        !n.needs &&
        !n.loop &&
        !urgent.who.some((w) => w.id === n.id) &&
        (n.comes?.every ?? 1) === 1 &&
        !n.comes?.notAfter.includes(storm),
    );
    if (always.length <= parts.length)
      issue(['career', 'neighbors'], `Too few of them can call after ${storm}`);
  }
  if (parts.length + spare > career.most)
    issue(['career', 'spare'], 'More call than there is room for on the board');
  checkSaves(data, issue);
  const { editions, achievements } = data;
  const { ends, lastDay } = editions.demo;
  if (!ends) issue(['editions', 'demo', 'ends'], 'The demo never ends');
  if (!lastDay)
    issue(['editions', 'demo', 'lastDay'], 'The demo goes on till they choose to end it');
  if (ends?.at === 'job' && !career.neighbors.some((n) => n.id === ends.neighbor)) {
    issue(['editions', 'demo', 'ends', 'neighbor'], 'There is no neighbor with this id');
  }
  if (ends?.at === 'afford' && !career.shop.some((w) => w.tool === ends.tool)) {
    issue(['editions', 'demo', 'ends', 'tool'], 'The shop has none of these');
  }
  if ([editions.web, editions.full].some((e) => e.ends ?? e.lastDay))
    issue(['editions'], 'Only the demo ends early');
  // Starting over in the demo would otherwise wipe out the full game's career.
  if (editions.demo.save === editions.full.save) {
    issue(['editions', 'demo', 'save'], 'The full game saves under this name');
  }
  achievements.forEach(({ id }, i) => {
    if (achievements.findIndex((a) => a.id === id) !== i) {
      issue(['achievements', i, 'id'], 'Two achievements share this id');
    }
  });
  const { start, top, levels } = data.graphics;
  for (const by of ['touch', 'desk'] as const) {
    const [from, to] = [start, top].map((l) => levels.findIndex(({ id }) => id === l[by]));
    if (from === -1) issue(['graphics', 'start', by], 'There is no level with this id');
    if (to === -1) issue(['graphics', 'top', by], 'There is no level with this id');
    else if ((from as number) > (to as number))
      issue(['graphics', 'start', by], 'It starts higher than it goes');
  }
  // Only a shovel that lifts gets a walk down to the concrete.
  if (!career.tools.some((t) => t === 'red' || t === 'steel')) {
    issue(['career', 'tools'], 'Career starts without a shovel that lifts');
  }
  if (!missions.list.includes(career.ice.after)) {
    issue(['career', 'ice', 'after'], 'This is no mission, so it might never freeze');
  }
  // Whatever they have to own first has to be there to buy, or be theirs already, or they'd wait for ever.
  career.shop.forEach(({ tool, needs, each }, i) => {
    if (needs && (needs === tool || !(needs in data.vehicles || gets.includes(needs)))) {
      issue(['career', 'shop', i, 'needs'], 'This waits for something the shop never sells');
    }
    if (tool in data.toys !== (each !== undefined)) {
      issue(['career', 'shop', i, 'each'], 'Toys are sold by the one, and nothing else is');
    }
    if (career.tools.some((t) => t === tool)) {
      issue(['career', 'shop', i, 'tool'], 'The shop sells something they start with');
    }
    if (career.shop.findIndex((w) => w.tool === tool) !== i) {
      issue(['career', 'shop', i, 'tool'], 'The shop sells this twice');
    }
  });
  for (const what of ['plow', 'thrower'] as const) {
    const { mounts } = data[what];
    if (!Object.keys(data.vehicles).some((v) => mounts[v as keyof typeof mounts]))
      issue([what, 'sale'], 'Nothing they can buy has anywhere to put it');
  }
  const { sale, blade } = data.plow;
  // The plow stands there with what holds it on behind it, about as far back as it's wide.
  const selling = [
    ...Object.entries(data.vehicles).map(([id, v]) => ({ at: ['vehicles', id, 'stands'], ...v })),
    { at: ['plow', 'sale', 'stands'], stands: sale.stands, size: { w: blade.w, d: 1.6 } },
    {
      at: ['thrower', 'sale', 'stands'],
      stands: data.thrower.sale.stands,
      size: { w: data.thrower.w, d: 1.7 },
    },
  ];
  for (const { at, stands, size } of selling) {
    const mark = data.town.landmarks.find((m) => m.id === stands.at);
    if (!mark) {
      issue([...at, 'at'], 'There is no landmark with this id');
      continue;
    }
    // Whichever way it's turned, it fits in this circle.
    const r = Math.hypot(size.w, size.d) / 2;
    const apart = Math.hypot(
      Math.max(0, Math.abs(stands.x) - mark.w / 2),
      Math.max(0, Math.abs(stands.z) - mark.d / 2),
    );
    const near = (p: { x: number; z: number }, room: number): boolean =>
      Math.hypot(stands.x - p.x, stands.z - p.z) < room;
    if (apart < r || mark.posts.some((p) => near(p, r + p.r)))
      issue(at, 'It stands in the way of what is there already');
    if (mark.stop && near(mark.stop, r * 2)) issue(at, 'It stands where they pull in');
  }
  const { store } = data;
  if (store.slots.length < career.shop.filter((w) => !(w.tool in store.floor)).length) {
    issue(['store', 'slots'], 'The shop sells more than the store has pegs for');
  }
  store.slots.forEach(({ x, y }, i) => {
    if (Math.abs(x) > store.room.w / 2 || y > store.room.h)
      issue(['store', 'slots', i], 'This peg is outside the store');
  });
  // The doors are the same ones from inside and out.
  if (Math.abs(store.way.x - store.room.x - store.door.x) > 0.05 || store.way.w !== store.door.w) {
    issue(['store', 'door'], "These doors aren't where they are out front");
  }
  // Starting at the door would be leaving again at once.
  if (store.start.z >= store.room.d / 2 - store.door.leaveM) {
    issue(['store', 'start'], 'They would walk in and straight out again');
  }
  const { garage } = data;
  const home = data.town.landmarks.find((m) => m.id === 'home');
  if (!home?.stop) issue(['town', 'landmarks'], 'There has to be a home, with somewhere to park');
  for (const tool of career.tools.filter((t) => garage.lifts.includes(t)).slice(0, 1))
    if (garage.holds.car.tooBig.includes(tool))
      issue(['garage', 'holds'], 'The shovel they start with has to go in the car');
  if (!career.tools.some((t) => garage.lifts.includes(t)))
    issue(['garage', 'lifts'], 'They have to start with one of these');
  for (const [id, { z, y }] of Object.entries(garage.slots))
    if (z < garage.wall.from || z > garage.wall.to || y > garage.wall.high)
      issue(['garage', 'slots', id], 'This peg is off the board');
  for (const { tool } of career.shop)
    if (tool !== 'snowshoes' && !(tool in garage.slots || tool in store.floor || tool in data.toys))
      issue(['garage', 'slots'], `There's no peg for ${tool}`);
  if (garage.start.z >= garage.room.d / 2 - garage.door.leaveM)
    issue(['garage', 'start'], 'They would wake up and go straight out');
  if (Math.abs(garage.way.x - garage.room.x - garage.door.x) > 0.05)
    issue(['garage', 'door'], "This door isn't where it is out front");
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
  for (const [id, { slowMps, fastMps, lightS, fuseS, dropS, blast }] of Object.entries(data.toys)) {
    if (slowMps >= fastMps) issue(['toys', id, 'slowMps'], 'A toss is as fast as a throw');
    if (dropS >= fuseS) issue(['toys', id, 'dropS'], 'It would be thrown the moment it was lit');
    if (data.throwing.releaseS >= dropS) issue(['toys', id, 'dropS'], 'It goes off in the hand');
    if (fuseS >= data.throwing.lifeS) issue(['toys', id, 'fuseS'], 'It is gone before it goes off');
    if (lightS <= 0 || blast.outM[0] >= blast.outM[1] || blast.upMps[0] >= blast.upMps[1])
      issue(['toys', id, 'blast'], 'What it throws up has nowhere to come down');
  }
  if (data.throwing.slowMps >= data.throwing.fastMps) {
    issue(['throwing', 'slowMps'], 'A soft throw is as fast as a hard one');
  }
  const { upload, report } = data.logs;
  if (upload.byItselfPerDay >= upload.perDay) {
    issue(
      ['logs', 'upload', 'byItselfPerDay'],
      'That leaves no room in a day for what people send',
    );
  }
  if (report.picture.maxBytes * 2 > upload.maxBytes) {
    issue(
      ['logs', 'report', 'picture', 'maxBytes'],
      'A picture this big leaves no room for the log',
    );
  }
  const round = Object.values(data.controls.toolWheel.at).sort((a, b) => a - b);
  if (round.some((a, i) => ((round[(i + 1) % round.length] ?? 0) - a + 360) % 360 < 40)) {
    issue(['controls', 'toolWheel', 'at'], 'Two tools are too close together to point at');
  }
  if (report.stutter.badS > report.stutter.ofS) {
    issue(['logs', 'report', 'stutter', 'badS'], 'It can never be bad for that many');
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
