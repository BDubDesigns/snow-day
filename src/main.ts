import { type Alarm, newAlarm, stepAlarm } from './core/alarm';
import { newTv, saying, stepTv, type Tv } from './core/tv';
import { atHouse, houseOf, jobIndex } from './core/house';
import { allTools, arcadeJob, arcadeRides, type Mode } from './core/recipe';
import { decksOf, deepOf } from './core/ground';
import { behind, forSaleAt, type Motor, parkedAt, parkedOut, rideOf, takeOver } from './core/drive';
import { backUp, comeBackWith, drives, type Homebody, stepGarage, wakeUp } from './core/garage';
import { leaversOn, type Leaving, leftFrom } from './core/leaving';
import { openTrunk } from './core/trunk';
import {
  type Gps,
  headFor,
  pathFor,
  pulledUp,
  pullUp,
  stillDue,
  stopBy,
  townCosts,
} from './core/gps';
import { goTo, landIn, reached, spareAtHome, stopAt } from './core/places';
import { jobOn, sign as signJob } from './core/job';
import { rest } from './core/player';
import { parkFor } from './core/parking';
import { picks } from './core/picks';
import { newPlow, wearsPlow } from './core/plow';
import { gearStand } from './core/gearSale';
import { newThrower } from './core/thrower';
import { ask, cross, crossing, letOut, refit, townOf } from './core/roam';
import { newRoute, type RouteJob, startOut } from './core/route';
import { inHand, isToy, toyIds } from './core/belt';
import { partWith, whoIsOut } from './core/neighbors';
import { type Career, gearFor, helped, hourOf, priceOf, ridesFor } from './core/career';
import type { GameEvent } from './core/events';
import { newGame, restart, type GameState } from './core/state';
import { SnowField } from './core/snowField';
import { walkedIn, walkedOut, walkIn, walkOut } from './core/threshold';
import { step } from './core/step';
import { enterStore, type Shopper, stepStore } from './core/store';
import { comeOut, isUp, leaveStore, rollHome, shutDoor, type StoreDoor } from './core/storeDoor';
import { stormOf } from './core/storm';
import { pastDrift, toTown } from './core/town';
import { suits, type Unplowed, unplowedFor } from './core/townSnow';
import { type Fitted, loadGameData, type Recipe, type RideId, type VehicleId } from './data';
import { Pace } from './quality/pace';
import { where } from './report/where';
import { app, storage } from './view/app';
import { Controls } from './view/controls';
import { friendStart } from './coop/beside';
import { Company } from './view/coop/company';
import { Desk } from './view/desk';
import { ACTIONS } from './view/input/padLayout';
import { GameView } from './view/gameView';
import { ToysView } from './view/toysView';
import { Graphics } from './view/graphics';
import { Hud, type Saved } from './view/hud';
import { Install, keepOffline } from './view/install';
import type { Scene } from './view/playLog';
import { Playtest } from './view/playtest';
import { Reports } from './view/report/reports';
import { Sound } from './view/sound';
import { Tour } from './view/tour';
import { WheelView } from './view/wheelView';
import { Tuning } from './view/tuning';
import { WideScreen } from './view/wideScreen';
import { Yards } from './yards';

// From the very start, since the browser may only offer once.
const install = new Install();

const EDITION = import.meta.env.VITE_EDITION;
let playtest: Playtest | undefined;

const element = (id: string): HTMLElement => {
  const el = document.getElementById(id);
  if (!el) throw new Error(`Missing #${id}`);
  return el;
};

function settings(start: number, coarse: boolean, rides: readonly string[]): Saved {
  const saved: Saved = {
    sensitivity: start,
    muted: false,
    fps: false,
    tuning: false,
    mini: true,
    full: coarse || app !== null,
    unlocked: false,
    pads: {},
    hints: [],
    labels: {},
    mode: 'arcade',
    storm: '',
    icy: true,
    plow: false,
    gps: '',
    house: '',
    route: '',
    been: [],
    driven: [],
  };
  try {
    const old = JSON.parse(storage.getItem('snow-day-settings') ?? '{}') as Partial<Saved>;
    if (typeof old.sensitivity === 'number') saved.sensitivity = old.sensitivity;
    saved.muted = old.muted === true;
    saved.fps = old.fps === true;
    saved.tuning = old.tuning === true;
    saved.mini = old.mini !== false;
    saved.unlocked = old.unlocked === true;
    if (old.mode === 'career') saved.mode = old.mode;
    if (typeof old.gps === 'string') saved.gps = old.gps;
    if (typeof old.storm === 'string') saved.storm = old.storm;
    saved.icy = old.icy !== false;
    saved.plow = old.plow === true;
    if (typeof old.house === 'string') saved.house = old.house;
    if (typeof old.route === 'string') saved.route = old.route;
    if (Array.isArray(old.been)) saved.been = old.been.filter((b) => typeof b === 'string');
    if (Array.isArray(old.driven)) saved.driven = old.driven.filter((r) => rides.includes(r));
    if (typeof old.full === 'boolean') saved.full = old.full;
    if (Array.isArray(old.hints)) saved.hints = old.hints.filter((h) => typeof h === 'string');
    for (const [id, l] of Object.entries(old.labels ?? {}))
      if (typeof l.uses === 'number' && typeof l.s === 'number')
        saved.labels[id] = { uses: l.uses, s: l.s };
    for (const [id, binds] of Object.entries(old.pads ?? {}))
      if (ACTIONS.every((a) => (binds[a.id] ?? []).every((b) => Number.isInteger(b))))
        saved.pads[id] = binds;
  } catch {
    // No storage here, or it's garbled. The defaults will do.
  }
  // A link can come with the plow already on, or with a road to plow picked: ?route=loop.
  const link = new URLSearchParams(location.search);
  if (link.has('plow')) saved.plow = true;
  saved.route = link.get('route') ?? saved.route;
  return saved;
}

function start(): void {
  // Bad data throws here, at startup, with every problem listed.
  const data = loadGameData();
  const host = element('app');
  const canvas = document.createElement('canvas');
  host.appendChild(canvas);
  const coarse = window.matchMedia('(pointer: coarse)').matches;
  const forSale = Object.keys(data.vehicles) as VehicleId[];
  const saved = settings(data.controls.sensitivity.start, coarse, ['car', ...forSale]);
  const edition = data.editions[EDITION];
  if (!edition.arcade) saved.mode = 'career';
  saved.tuning &&= edition.workshop;

  // The data as it stands at the house they're at. Only the yard's own numbers differ.
  let here = atHouse(data, saved.house);
  const state: GameState = newGame(
    here,
    'snow-day',
    new SnowField(here, stormOf(data, saved.storm)),
  );
  const { sensitivity, muted, full } = saved;
  const notes = new Playtest(data, { sensitivity, muted, full, phone: coarse });
  playtest = notes;
  // Before anything's drawn, so it hears about it if that goes wrong.
  const reports = new Reports(data, notes);
  canvas.addEventListener('webglcontextlost', () => {
    reports.broke(new Error('The 3D view was lost'));
  });
  // And the main screen can begin its look round town at any of its places: ?look=manor.
  const link = new URLSearchParams(location.search);
  const look = link.get('look') ?? undefined;
  const dots = host.clientWidth * host.clientHeight * window.devicePixelRatio ** 2;
  const graphics = new Graphics(data, storage, notes, coarse, dots);
  const view = new GameView(canvas, here, state, graphics.tier, undefined, Tour.first(data, look));
  graphics.meet(view);
  const sound = new Sound(coarse);
  sound.muted = saved.muted;
  sound.snow = state.snow.storm.sound;

  const tuning = new Tuning(data, notes);

  // The yard waits while a menu is up, or a phone is upright.
  let menu = false;
  const wait = (): void => {
    controls.release();
    controls.paused = menu || screen.upright;
  };
  /** Them, while they're in the store. The yard waits outside. */
  let shopper: Shopper | null = null;
  let buying = false;
  /** The same for the button that has them take the truck or the car. */
  let swapping = false;
  /** And the one for the drawer. */
  let sliding = false;
  /** The same in the garage at home, and where what they drive was before it was backed up to the door. */
  let homebody: Homebody | null = null;
  let parked: Motor | null = null;
  /** They've only popped home from the job's yard, and everything there is just as they left it. */
  let popped = false;
  /** How long they've been standing still at the wheel (s). */
  let stoodS = 0;
  /** How long they've been driving along at a fair speed (s). */
  let offS = 0;
  /** They've left home for the job they took last. */
  let begun = false;
  /** How long till the garage door goes up by itself, first thing in the morning (s). 0 once it has. */
  let risesIn = 0;
  /** The alarm that starts it all, till they're out of bed. */
  let alarm: Alarm | null = null;
  /** The weather, while that's on. */
  let tv: Tv | null = null;
  const screen = new WideScreen(element('turn'), saved.full, coarse);

  /** What's being played, for the log. */
  let mode: Mode | undefined;
  /**
   * Which morning the town's laid out for, while it's one of Career's, and how its roads are. It stays just as they leave
   * it from job to job, and it only snows again overnight.
   */
  let today: { morning: string; unplowed: Unplowed } | null = null;
  let house = houseOf(data, saved.house).id;
  const lean = data.tour.lean[coarse ? 'touch' : 'desk'];
  const ground = { data: here, snow: state.snow, car: state.car };
  const yards = new Yards(data, view, ground, house, lean);
  const tour = new Tour(host, data, view, yards, look);
  const town = townOf(data);
  /** The same with last night's snow still on some of its roads, made the first time somebody's to plow them. */
  const towns = new Map<Unplowed, typeof town>([[false, town]]);
  const townWith = (unplowed: Unplowed): typeof town => {
    const there = towns.get(unplowed) ?? townOf(data, unplowed, town.solids);
    towns.set(unplowed, there);
    return there;
  };
  /** Whose job it is, for the clipboard. */
  const heading = (whose = house): void => {
    // Test hook, like the one for the view.
    document.body.dataset['yard'] = house;
    const who = data.career.neighbors.find((n) => n.house === whose)?.name;
    view.title({
      who: state.route?.route.name ?? who ?? houseOf(data, whose).name,
      what: `Overnight: ${state.snow.storm.name.toLowerCase()}`,
      bill: hud.bill,
      next: () => hud.nextUp,
      marks: () => hud.marks,
    });
  };
  /** Whoever's shoveling with them, if anybody. Nothing's connected to until they ask for it. */
  const company = new Company(data, notes, {
    pick: () => {
      hud.share();
    },
    visit: (plan) => {
      // Let in while they were off in the store: they're out of it now.
      if (shopper) {
        shopper = null;
        view.visit(null, hud.forSale);
        sound.indoors(false);
      }
      play('arcade', arcadeJob(data, plan, [], plan.toys === true || toysOut()), true);
      const { player: p, snow } = state;
      Object.assign(p, friendStart(state, here));
      p.y = snow.heightAt(p.x, p.z, true);
      hud.visit();
      return { state, data: here };
    },
    alone: (was, trouble) => {
      if (was === 'host') {
        hud.company(null);
        // The way out of the yard opens again, for one.
        letOut(state, here, town);
        bring('arcade', arcadeRides(data, saved.driven));
      } else hud.home(trouble);
    },
    say: (text) => {
      hud.say(text);
    },
  });

  /** Whether Arcade has the toys: they've ever bought any in Career, or said in Settings that they'd sooner not wait. */
  const toysOut = (): boolean =>
    toyIds.some((t) => t in desk.career.stash) || saved.unlocked || link.has('firecrackers');

  /** Puts one thing or the other on the front of whatever of theirs it goes on. It takes the place of what was there. */
  const putOn = (what: Fitted | undefined, rides: readonly RideId[]): void => {
    const on = what && rides.find((r) => data[what].mounts[r]);
    state.plow = on && what === 'plow' ? newPlow(data, on) : null;
    state.thrower = on && what === 'thrower' ? newThrower(data, on) : null;
  };

  /**
   * What they came in is by the road out front, and behind it anything else of theirs. In Career they set off from home, so
   * it's all there. What isn't theirs yet is where it's for sale. In Arcade there's nothing to pay, so they can hop in.
   */
  const bring = (
    from: Mode,
    rides: readonly RideId[],
    fitted?: Fitted,
    route: RouteJob | null = null,
    door: StoreDoor | null = null,
  ): void => {
    const [motor = null, ...rest] =
      from === 'career'
        ? rides.map((is, i) => (i ? spareAtHome(data, is, i) : stopAt(data, 'home', is)))
        : parkedOut(data, house, rides, fitted !== undefined);
    state.motor = motor;
    const sign: Motor['sign'] = from === 'arcade' ? 'try' : 'sale';
    state.others = [
      ...rest,
      ...forSale.filter((v) => !rides.includes(v)).map((v) => forSaleAt(data, v, sign)),
    ];
    putOn(fitted, rides);
    // Till they're theirs, there's one or the other for sale. Arcade lends them out for nothing.
    const selling = from === 'career' ? gearFor(data, desk.career) : null;
    state.sale = selling && gearStand(data, selling);
    whoIsOut(state, data, from === 'career' ? desk.career : null);
    state.route = route;
    stopBy(state, null);
    if (from === 'career') headFor(state, null);
    else if (route && motor) startOut(state, route);
    else if (motor) hud.reached(house, false);
    // Home's only somewhere to go in Career. In Arcade it's shut up, and everything's along already.
    if (state.town) state.town.home = from === 'career' ? (door ?? shutDoor()) : null;
    parked = null;
  };

  /** Where the job they've taken is, till it's done. */
  const jobAt = (): string | null => {
    const { route, house = null } = (mode === 'career' && desk.out?.neighbor) || {};
    return route ?? house;
  };

  /** Puts them back out of doors, as far as what's seen and heard goes. */
  const outside = (): void => {
    if (!homebody) return;
    homebody = null;
    view.stayHome(null);
    sound.indoors(false, false);
  };

  /** How the roads have to be for a job. The road to a house out past the drift has been done by the time anybody's there. */
  const roadsFor = (job: Recipe, plow: boolean, onRoad = job.route !== undefined): Unplowed =>
    !onRoad && pastDrift(data.town, job.house)
      ? plow
        ? 'open'
        : 'done'
      : onRoad || job.fitted
        ? unplowedFor(
            job.opened === true,
            job.route ?? (mode === 'career' ? desk.toPlow : undefined),
          )
        : plow;

  /**
   * Has the town there for Career this morning, with them at home. What's been done to it today stays done. The one time
   * it's laid again is when a job needs roads that aren't there: one to plow that's been plowed, or the other way round.
   */
  const layDay = (job: Recipe): void => {
    const morning = desk.morning;
    if (mode === 'career' && today?.morning === morning && state.town) {
      // A yard's just as good with its street plowed as without.
      if (job.route === undefined && !pastDrift(data.town, job.house)) return;
      const plowed = desk.career.worked.some((w) => w.neighbor === 'loop' && w.percent >= 100);
      if (suits(today.unplowed, roadsFor(job, false), plowed)) return;
    }
    play('career', job);
    state.job.off = true;
    yards.asked = null;
    today = { morning, unplowed: roadsFor(job, false) };
  };

  /** Puts them at the wheel in their driveway, pointing out, with everything else as it was. */
  const pullOut = (id = 'home'): void => {
    goTo(state, data, id);
    if (state.motor && state.town)
      controls.face(behind(state.motor, state.town.place), state.player.pitch);
  };

  /** Skips the drive: straight to the start of the road they're to clear, or on their feet in the yard. */
  const land = (id: string): void => {
    if (state.route && state.motor && state.town) {
      startOut(state, state.route);
      controls.face(behind(state.motor, state.town.place), state.player.pitch);
      return;
    }
    if (state.town?.house !== id) {
      const fresh = yards.rush(state, id);
      const gone = cross(state, id);
      if (!gone) return;
      here = gone.data;
      house = gone.to;
      view.cross(gone);
      if (fresh) view.move(state, here);
    }
    landIn(state, here, id);
    document.body.dataset['yard'] = house;
    controls.face(state.player.yaw, state.player.pitch);
  };

  /** What the light's like outside. */
  let light: Parameters<typeof view.setHour>[0] = 'morning';
  const setHour = (hour: typeof light): void => {
    light = hour;
    view.setHour(hour);
  };

  /** Whoever was snowed in round town, and where that's got to in their career. In Arcade they're all still stuck. */
  const whoLeft = (from: Mode): Leaving[] => {
    if (from !== 'career') return leaversOn(data);
    const { career, morning } = desk;
    const today = justHelped?.morning === morning ? justHelped.house : null;
    return leaversOn(data, helped(data, career), today, career.calls);
  };

  /**
   * Lays out a job in the yard, whichever way of playing it came from. One that's `shared` with a friend is
   * the whole of the world: there's no way out of it, nothing to drive, and no road to plow.
   */
  const play = (from: Mode, job: Recipe, shared = false): void => {
    mode = from;
    today = null;
    if (from === 'arcade') outside();
    // A job laid out while they're in the garage leaves its door however it is.
    const door = homebody && state.town?.home;
    const route = !shared && job.route !== undefined ? newRoute(data, job.route) : null;
    house = route?.route.house ?? job.house;
    const { icy, tools, hour, rides = [] } = job;
    const plow = !shared && !route && job.plow === true;
    // With something on the front of their truck, there's always the loop to go and have a look at.
    const unplowed = roadsFor(job, plow, route !== null);
    const fitted = route ? route.route.needs : (job.fitted ?? (plow ? 'plow' : undefined));
    setHour(hour);
    const storm = stormOf(data, job.storm);
    const next = atHouse(data, house);
    const leavers = whoLeft(from);
    const left = leftFrom(leavers, house);
    const which = route ? 0 : jobIndex(job);
    if (next.yard !== here.yard) {
      const { snow, car, data: at } = yards.take(house, storm);
      here = at;
      snow.snowedIn = plow;
      snow.left = left;
      snow.fall(storm, icy, which);
      car.fall(storm);
      Object.assign(state, newGame(here, 'snow-day', snow, car, tools, which));
      view.move(state, here);
    }
    // Nothing to lay down again if they haven't touched the one that's there.
    const same =
      storm === state.snow.storm &&
      icy === state.snow.icy &&
      plow === state.snow.snowedIn &&
      left === state.snow.left &&
      which === state.job.index &&
      tools.join() === state.tools.join();
    state.snow.snowedIn = plow;
    state.snow.left = left;
    if (!same || state.ticks > 0) restart(state, here, 'snow-day', storm, icy, tools, which);
    if (shared) {
      state.town = state.snow.beyond = state.motor = state.route = state.sale = null;
      state.plow = state.thrower = null;
      state.others = [];
    } else {
      letOut(state, here, townWith(unplowed), leavers);
      bring(from, rides, fitted, route, door);
      // Nobody's asked for any of the yards.
      state.job.off = route !== null;
    }
    yards.begin(house, { storm, icy, unplowed, everyYard: from === 'arcade' && !route });
    sound.snow = storm.sound;
    controls.clear();
    if (route && state.motor && state.town)
      controls.face(behind(state.motor, state.town.place), state.player.pitch);
    else controls.face(state.player.yaw, state.player.pitch);
    // The clipboard says whose job it is, whichever way of playing it came from.
    heading();
  };

  /** Walks them on into the next yard, once they've stepped over into it. */
  const walkOn = (): void => {
    const to = crossing(state, here);
    const gone = to === null ? null : cross(state, to);
    if (!gone) return;
    here = gone.data;
    house = gone.to;
    view.cross(gone);
    document.body.dataset['yard'] = house;
    if (mode === 'career' && !state.motor?.on) hud.reached(house, false);
    controls.face(state.player.yaw, state.player.pitch);
    // In a career they keep the clipboard they came with.
    if (mode === 'arcade' && !state.route) heading();
  };

  /** Somebody whose mission's as good as done, and which morning that is. Once it's been paid for, the career knows. */
  let justHelped: { house: string; morning: string } | null = null;
  /** The career the town was last brought up to date for, and who they'd helped in it. */
  let townFor: { career: Career; houses: readonly string[] } | null = null;
  /**
   * What their missions have done for the town. For the one thing somebody couldn't wait for that's as soon as it's all
   * checked off, and for the rest it's once it's signed for.
   */
  const changeTown = (events: readonly GameEvent[]): void => {
    const leavers = mode === 'career' ? state.town?.leavers : undefined;
    state.trunk = leavers ? openTrunk(data, leavers, light === 'evening') : null;
    if (mode !== 'career') {
      view.helped(null);
      return;
    }
    const { out, career, morning } = desk;
    // Nothing changes round a road for having been plowed.
    const house = out?.mission && !out.neighbor.route ? out.neighbor.house : undefined;
    if (house !== undefined) {
      // The mail can't come till she's seen it's clear.
      const errand = houseOf(data, house).errand !== undefined && !out?.mission?.freeze;
      if (events.some((e) => e.type === 'cleared' || (errand && e.type === 'ready'))) {
        justHelped = { house, morning };
        view.help(house);
      }
    }
    if (townFor?.career !== career) townFor = { career, houses: helped(data, career) };
    for (const is of ridesFor(data, career)) view.asking(is, priceOf(data, career, is));
    const { houses } = townFor;
    const just = justHelped?.morning === morning ? justHelped.house : null;
    view.helped(just === null || houses.includes(just) ? houses : [...houses, just]);
    const hour = hourOf(data, career);
    view.dancing =
      just === 'grange' ||
      (hour !== 'morning' && hour !== 'midday') ||
      career.worked.some((w) => w.neighbor === 'grange' && w.percent >= 100);
  };

  const desk = new Desk(data, notes, edition, saved.been);
  yards.likely = desk
    .offers()
    .flatMap((o) => (o.neighbor.route ? [] : [o.neighbor.house]))
    .slice(0, 1);
  const hud = new Hud(element('hud'), data, saved, desk, tuning, company.panel, reports, graphics, {
    sensitivity: (v) => {
      controls.sensitivity = v;
    },
    muted: (v) => {
      sound.setMuted(v);
    },
    arcade: (morning) => {
      const job = arcadeJob(data, morning, saved.driven, toysOut());
      const shared = company.role === 'host';
      play('arcade', job, shared);
      if (shared) company.next(state, here, { ...job, toys: toysOut() });
    },
    share: (morning) => {
      const job = arcadeJob(data, morning, [], toysOut());
      play('arcade', job, true);
      company.open(state, here, { ...job, toys: toysOut() });
      hud.company('host');
      hud.friends();
    },
    part: () => {
      company.leave();
    },
    day: layDay,
    career: (job) => {
      layDay(job);
      begun = false;
      const { route, rides = [], tools, hour, icy } = job;
      // They're home, so whatever this one needs on the front of the truck goes on now.
      const on = state.town?.home ?? null;
      const fitted = data.routes.find((r) => r.id === route)?.needs ?? job.fitted;
      comeBackWith(state, here, tools);
      bring('career', rides, fitted, route === undefined ? null : newRoute(data, route), on);
      ask(state, data, route === undefined ? job.house : null, jobIndex(job), icy);
      yards.asked = route === undefined ? job.house : null;
      headFor(state, route ?? job.house);
      parkFor(state, data, route ?? job.house, desk.onMission);
      setHour(hour);
      heading(job.house);
    },
    headFor: (id) => {
      headFor(state, id);
    },
    stopBy: (id) => {
      // The job's own place is the job.
      const job = jobAt();
      if (id === job) headFor(state, job);
      stopBy(state, id === job ? null : id);
    },
    hour: (hour) => {
      setHour(hour);
    },
    garage: (how) => {
      if (how === 'wake' || how === 'pop' || how === 'in') {
        const walked = how === 'in' ? walkedIn(state, data, 'home') : null;
        if (!homebody)
          popped =
            how === 'pop' &&
            begun &&
            desk.out?.neighbor.house === state.town?.house &&
            state.snow.holds(state.player.x, state.player.z);
        const fresh = homebody === null || how === 'wake';
        if (!homebody) sound.indoors(true, false);
        if (fresh || !homebody) homebody = wakeUp(data);
        // The door goes up on the morning. Any other time it's up already.
        const door = state.town?.home;
        if (fresh && door && !walked) {
          const wakes = how === 'wake';
          Object.assign(door, shutDoor(), wakes ? {} : { open: 1, opening: true });
          risesIn = wakes ? data.garage.button.wakeS : 0;
          if (wakes) setHour('sunrise');
        }
        // Whatever they drive is backed up to the door, however they got here.
        parked ??= backUp(state, data);
        if (how === 'in') parked = null;
        if (walked) {
          walkIn(homebody, data, walked, 'home');
          controls.carryOn();
        } else if (fresh) controls.clear();
        // Laying out the job turned them to face the yard, and they're still in here.
        controls.face(homebody.yaw, homebody.pitch);
        return;
      }
      const { along } = hud;
      if (mode === 'career' && along.join() !== state.tools.join()) {
        comeBackWith(state, here, along);
        refit(state, data);
      }
      const { house: asked = null, route } = desk.out?.neighbor ?? {};
      // They've left, whether or not they walked out of it.
      if (how !== 'out' && state.town?.home)
        Object.assign(state.town.home, { inside: false, drives: false });
      if (how === 'off') {
        if (state.town?.gps.to === null) headFor(state, route ?? asked);
        pullOut();
      } else if (how === 'there') {
        headFor(state, null);
        // They only popped home, so they're right where they left off.
        if (popped && parked) state.motor = parked;
        else land(asked ?? house);
      } else {
        const walked = walkedOut(state, data, homebody, 'home');
        comeOut(state, data, 'home');
        if (walked) walkOut(state, data, walked, 'home');
      }
      parked = null;
      popped = false;
      begun = true;
      outside();
      controls.clear();
      controls.face(state.player.yaw, state.player.pitch);
    },
    swapped: (is) => {
      const { motor } = state;
      if (mode !== 'career' || !motor || motor.is === is) return;
      const other = state.others.find((m) => m.is === is && !m.sign);
      if (!other) return;
      state.others = [spareAtHome(data, motor.is, 1), ...state.others.filter((m) => m !== other)];
      state.motor = stopAt(data, 'home', is);
      // Back at a job they'd only popped home from, it's this that's out front.
      if (parked) parked = popped ? parkedAt(data, house, is) : state.motor;
      sound.stow();
    },
    stowed: () => {
      sound.stow();
    },
    store: (inside) => {
      outside();
      // Their feet and eyes start fresh on either side of the door, unless they walked through it.
      const walked = inside ? walkedIn(state, data) : walkedOut(state, data, shopper);
      shopper = inside ? enterStore(data) : null;
      // If it's the one out on the highway they walked into, they come out in front of it.
      if (!inside) leaveStore(state, data);
      if (walked && shopper) walkIn(shopper, data, walked);
      else if (walked) walkOut(state, data, walked);
      view.visit(shopper, hud.forSale);
      const { yaw, pitch } = shopper ?? state.player;
      if (walked) controls.carryOn();
      else controls.clear();
      controls.face(yaw, pitch);
      sound.indoors(inside);
    },
    toLot: (morning) => {
      shopper = null;
      outside();
      layDay(morning);
      // They drove, if they've anything to drive.
      if (state.motor) state.motor = stopAt(data, 'store', state.motor.is);
      comeOut(state, data);
      view.visit(null, hud.forSale);
      controls.clear();
      controls.face(state.player.yaw, state.player.pitch);
      sound.indoors(false);
    },
    bought: (what) => {
      sound.till();
      // Those are in their pocket from now on, wherever it is they're going next.
      if (mode === 'career' && what && isToy(what) && !state.tools.includes(what))
        state.tools = [...state.tools, what];
    },
    boughtRide: (ride) => {
      const theirs = state.others.find((m) => m.is === ride);
      if (theirs) takeOver(state, theirs);
    },
    boughtGear: (what) => {
      state.sale = null;
      partWith(state);
      // They swap one for the other at home, so if there's something on there already this is brought round to them.
      const theirs = [state.motor, ...state.others].flatMap((m) => (m && !m.sign ? [m.is] : []));
      if (!state.plow && !state.thrower) putOn(what, theirs);
    },
    opened: (open) => {
      menu = open;
      if (open) notes.ready();
      wait();
      if (open && document.pointerLockElement) document.exitPointerLock();
    },
    full: (v) => {
      screen.want(v);
    },
    // It's only for Arcade, and somebody who's in a yard there has whatever it opens in their pocket right away.
    unlock: () => {
      if (mode === 'arcade' && !state.route)
        comeBackWith(state, here, allTools(data, state.snow.icy, toysOut()));
    },
    install: () => {
      void install.ask();
    },
    turned: (page) => {
      sound.page();
      notes.log('settings.page', { page });
    },
    saveLog: () => notes.save(),
    sendLog: () => notes.send(),
    goOn: () => {
      controls.using = coarse ? 'touch' : 'keys';
    },
    alarm: (starting) => {
      alarm = newAlarm();
      const { week, jar, note } = data.opening;
      const day = week[(desk.career.day - 1) % week.length] ?? '';
      view.sleepBy(
        alarm,
        starting
          ? { day, jar: starting.jar, note: { ...starting, says: starting.text }, stays: true }
          : { day, jar, note },
      );
    },
    tv: (ready) => {
      tv = newTv(ready);
      view.watch(tv);
      sound.sting();
    },
    tvOff: () => {
      if (!tv || tv.off) return;
      tv.off = true;
      sound.click();
      if (controls.using === 'touch') shake(12);
    },
    alarmOff: () => {
      if (!alarm) return;
      alarm.off = true;
      sound.hush();
      // One short tap back, where there's anything to do it with.
      if (controls.using === 'touch') shake(12);
    },
    sign: () => {
      controls.sign();
    },
    signFor: (job) => {
      signJob(state, 1, job);
    },
    scrawl: (strokes) => {
      view.scrawl(strokes);
    },
    here: (off) => {
      const { town: around, player, motor } = state;
      const none = { to: null, way: [], own: null, ownWay: [] };
      if (!around) return { x: 0, z: 0, yaw: 0, shut: true, ...none };
      const { faces } = around.place;
      const shut = around.snow.drifted && !around.opened;
      // In the garage they're as good as at the wheel.
      const rides = motor && (motor.on || homebody) ? motor : null;
      const at = rides ? { x: rides.x, z: rides.z } : toTown(around.place, player);
      const yaw = rides ? rides.yaw : player.yaw - Math.atan2(faces.x, faces.z);
      const { gps, own } = around;
      const wayTo = (g: Gps, to: string | null): Gps['path'] =>
        to === null
          ? []
          : g.path.length && to === g.to
            ? g.path.slice(g.at)
            : (pathFor(data, at, pullUp(data, to), townCosts(state, data))?.path ?? []);
      // Somewhere they're only asking about goes where one of their own would.
      const asks = off === undefined || off === gps.to ? own.to : off;
      return {
        ...{ ...at, yaw, shut },
        ...{ to: gps.to, way: wayTo(gps, gps.to), own: asks, ownWay: wayTo(own, asks) },
      };
    },
    goTo: (id) => {
      const job = jobAt();
      const to = state.town?.gps.to ?? null;
      if (state.town?.own.to === id) stopBy(state, null);
      // The job's yard is where they get out and get going. Anywhere else, it's still there to get to.
      if (job === id) {
        headFor(state, null);
        land(id);
        return;
      }
      headFor(state, job ?? (to === id ? null : to));
      pullOut(id);
    },
  });
  const controls = new Controls(data, hud.parts, {
    yaw: state.player.yaw,
    pitch: state.player.pitch,
    using: coarse ? 'touch' : 'keys',
    pads: saved.pads,
  });
  hud.meet(controls.pad);
  const wheel = new WheelView(element('hud'), data);
  // Escape frees the mouse before the page hears of it, and so does another window coming up. Either is a break.
  if (app)
    document.addEventListener('pointerlockchange', () => {
      if (!document.pointerLockElement) hud.pause();
    });
  controls.onLost = () => {
    hud.lost();
  };
  controls.sensitivity = saved.sensitivity;
  screen.onTurn = wait;
  wait();
  install.onChange = () => {
    hud.offers(screen.canFill, install.way);
  };
  install.onChange();
  hud.goHome();
  // A link can start them off in the garage: ?home.
  if (link.has('opening')) hud.open();
  else if (link.has('day')) hud.morning();
  else if (link.has('home')) hud.wake();
  else if (link.has('bounce') && edition.arcade) toBounce();
  else if (link.has('steps') && edition.arcade) toSteps(link.get('steps'));
  else if (link.has('firecrackers') && edition.arcade) toThrow();
  else if (link.has('house') && edition.arcade) toHouse(link.get('house'));
  // Last, since a friend's link opens a panel of its own.
  company.watch();
  company.tellTests(() => state);
  for (const type of ['pointerdown', 'pointerup', 'keydown'] as const) {
    window.addEventListener(type, () => {
      sound.wake();
    });
  }

  /** Straight out to somebody's yard, with their shovel in hand, for a link that names it: ?house=grange. */
  function toHouse(id: string | null): void {
    if (data.houses.some((h) => h.id === id))
      hud.start({ storm: 'fresh', icy: false, plow: false, house: id as string });
  }

  /** Out on a lawn, looking at the drift there's a trampoline under, for a link that starts there: ?bounce. */
  function toBounce(): void {
    const at = data.houses.find((h) => h.yard?.trampoline);
    if (!at) return;
    hud.start({ storm: 'fresh', icy: false, plow: false, house: at.id });
    const { trampoline: t } = here.yard;
    const { player: p, snow } = state;
    if (!t) return;
    Object.assign(p, { x: t.x - t.r - 2.4, z: t.z + 0.3, yaw: Math.PI / 2, pitch: -0.28 });
    p.y = snow.heightAt(p.x, p.z, true);
    controls.face(p.yaw, p.pitch);
  }

  /** At the top of some steps, facing down them, for a link that starts there: ?steps, or ?steps=grange. */
  function toSteps(id: string | null): void {
    const at = data.houses.find((h) => h.id === (id || 'steps') && (h.yard ?? data.yard).steps);
    if (!at) return;
    hud.start({ storm: 'fresh', icy: false, plow: false, house: at.id });
    const { steps } = here.yard;
    const { player: p, snow } = state;
    if (!steps) return;
    const back = steps.z - deepOf(steps);
    Object.assign(p, {
      x: steps.x,
      z: back + (decksOf(here.yard).length ? -0.3 : 0.3),
      yaw: Math.PI,
      pitch: -0.7,
    });
    p.y = snow.heightAt(p.x, p.z, true);
    controls.face(p.yaw, p.pitch);
  }

  /** Out in a yard with a firecracker in hand, whether or not they've earned any, for a link that starts there: ?firecrackers. */
  function toThrow(): void {
    const house = data.houses.find((h) => h.id === link.get('house') && h.arcade)?.id;
    hud.start({ storm: 'fresh', icy: false, plow: false, house: house ?? data.houses[0].id });
    Object.assign(state.player, { toy: 'firecracker', shovel: null, hadTool: inHand(state) });
  }

  /** What they're playing with, and what's up, for the log. */
  const scene = (): Scene => ({
    using: controls.using,
    ...(controls.using === 'pad' && { brand: controls.pad.brand }),
    screen: menu
      ? 'menu'
      : screen.upright
        ? 'upright'
        : shopper
          ? 'store'
          : homebody
            ? 'garage'
            : 'yard',
    house,
    ...(mode && { mode }),
  });
  reports.meet({
    look: (drawn) => {
      if (!drawn) view.render(state, 0);
      return view.copy(data.logs.report.picture.longPx);
    },
    at: () =>
      where(state, {
        ...scene(),
        ...(company.role && { company: company.role, together: company.together }),
        shopper,
        homebody,
        words: hud.words(),
      }),
  });

  const fit = (): void => {
    view.resize(host.clientWidth, host.clientHeight, window.devicePixelRatio);
  };
  fit();
  new ResizeObserver(fit).observe(host);

  let last = performance.now();
  let ready = false;
  /** How much of the name was written last frame. */
  let wrote = 0;
  const pace = new Pace(data.look.sharp.pace);
  let settled = 0;

  function frame(now: number): void {
    // Asked for first, so something going wrong costs one frame and not the whole game.
    requestAnimationFrame(frame);
    const began = performance.now();
    const dt = Math.max(0, (now - last) / 1000);
    last = now;
    const { kind } = state.player.act;
    controls.aiming = state.player.load > 0 && kind !== 'dig';
    controls.busy = ['dig', 'wind', 'shove', 'chop', 'blow'].includes(kind);
    controls.holdsUp = state.player.load > 0 || kind === 'dig' || kind === 'wind';
    // What they were holding a moment ago is as good as what they're holding now.
    // On glass, tipping a load out has buttons of its own.
    const tips = state.last.main && controls.using !== 'touch';
    controls.picks = shopper || homebody ? [] : picks(state, data, tips);
    // The controller is looked at even while a menu is up, since it can work the menu.
    controls.pad.card = hud.asking || hud.drawerOut;
    const sheet = jobOn(state);
    controls.signing = state.player.board && sheet.ready && !sheet.done;
    const input = controls.read(dt);
    // On a phone it'd be in front of where they're going, so it comes down out of the way for as long as they're walking.
    view.lowerBoard(
      controls.using === 'touch' && !controls.signing && Math.hypot(input.moveX, input.moveZ) > 0,
    );
    company.before();
    hud.nav(controls.pad.navs(), controls.pad.nodding);
    if (controls.pad.pinched()) hud.loadTuning();
    // Indoors, that button on a controller buys something, or leaves.
    if ((shopper || homebody) && controls.using === 'pad') input.jump = false;
    if (shopper && !controls.paused) {
      stepStore(shopper, input, dt, data, hud.forSale);
      view.visit(shopper, hud.forSale);
      if (shopper.trod) sound.tread(input.run ? 1.3 : 1);
      // A press buys once, however long it's held, and the click that catches the mouse only does that.
      const buy = input.grab || (input.main && controls.using !== 'touch' && !controls.catching);
      // How many at a time, of what's sold by the piece. A controller's arrows come by way of the menus (hud.ts, `nav`).
      if (controls.using === 'keys' && (input.swap || input.tool || input.toolBack))
        hud.howMany(input.toolBack ? -1 : 1);
      hud.shopping(shopper.at, buy && !buying, dt);
      buying = buy;
      if (shopper.out) hud.walkOut();
    } else if (homebody && !shopper) {
      if (!controls.paused) {
        const door = state.town?.home;
        if (door && risesIn > 0) {
          risesIn = Math.max(0, risesIn - dt);
          door.opening = risesIn === 0;
          if (door.opening) state.events.push({ type: 'garageDoor', open: true });
        }
        if (door) rollHome(door, data, dt);
        const { tools: theirs, load } = desk.career;
        const parked = theirs.includes('blower') && !load.includes('blower');
        stepGarage(homebody, input, dt, data, !isUp(door, data), parked);
        if (homebody.trod) sound.tread(input.run ? 1.1 : 0.8);
        if (input.source && !swapping) hud.swapRide();
        swapping = input.source;
        // The arrows are for what's in it, so a controller has the button for tools do it.
        const slide = controls.using === 'pad' ? input.swap : input.board;
        if (slide && !sliding) hud.slideDrawer();
        sliding = slide;
        const press =
          input.grab || (input.main && controls.using !== 'touch' && !controls.catching);
        const pressed = press && !buying;
        buying = press;
        // One or the other, since the press can be what takes them out, and then there's no garage left to be in.
        if (homebody.out) hud.leaveGarage(true);
        else hud.tidying(homebody.at, pressed, dt);
      }
    } else if (!shopper && (!controls.paused || company.together)) {
      // Like everything else in the store, they're theirs already in Arcade, for a friend as well.
      state.snowshoes = mode === 'arcade' || desk.career.snowshoes;
      state.purse = mode === 'career' ? desk.purse : null;
      // With somebody else in it the yard goes on behind a menu, and they only stand there.
      step(state, input, dt, here);
      if (state.purse) desk.used(state.purse);
    }
    // The view turns as smoothly as the screen does, however often the rules tick.
    if (state.motor?.on && !controls.paused) state.player.yaw = input.yaw;
    // They're still getting their breath back in there.
    if ((shopper || homebody) && !controls.paused) rest(state.player, data, dt);
    const still = controls.paused || shopper !== null || homebody !== null;
    const events = state.events.splice(0);
    for (const e of events)
      if (e.type === 'gotIn') {
        controls.settle();
        tuning.drove();
        hud.drove(e.is);
        if (hud.tookOver(e.is)) {
          comeBackWith(state, here, hud.along);
          refit(state, data);
        }
      }
    view.react(events);
    const theirs = company.after(events);
    view.friend(company.friend, theirs, state, Math.min(dt, data.timing.maxStepS));
    for (const e of events) if (e.type === 'wentIn') hud.walkIn(e.to);
    for (const e of events) if (e.type === 'spent') desk.spend(e.what);
    if (mode === 'career' && events.some((e) => e.type === 'opened')) desk.openLoop();
    changeTown(events);
    // Nobody's waiting for them any more, so there's nowhere to park.
    if (state.town?.park && !desk.out) parkFor(state, data, null);
    if (!shopper && !homebody && !controls.paused) {
      walkOn();
      if (state.motor?.on && state.town) {
        const { camera } = rideOf(data, state.motor.is).goes;
        controls.follow(behind(state.motor, state.town.place), camera, dt);
        stillDue(state, data, jobAt());
        // Nobody's been to a house they only drove past, or slowed down for, where it counts.
        stoodS = pulledUp(data, state.motor) ? stoodS + dt : 0;
        const there =
          mode !== 'career' || stoodS > data.gps.stopS ? reached(data, state.motor) : null;
        if (there) hud.reached(there, true);
      }
    }
    tour.before(hud.touring && !company.role, dt, graphics.busy);
    const { playing, waiting, share, still: unseen } = data.timing.readyMs;
    // Everybody's watching the garage door while it goes up, and there's next to nothing moving in bed.
    const up = homebody && !shopper && !controls.paused ? (state.town?.home?.open ?? 1) : 1;
    const rises = up < 1 && state.town?.home?.opening === true;
    yards.work(
      state,
      tour.workMs ??
        (alarm || tv
          ? unseen
          : rises
            ? playing
            : Math.max(
                controls.paused || shopper || homebody ? waiting : playing,
                share * Math.min(dt, 0.1) * 1000,
              )),
    );
    const { career } = desk;
    const { tools, load } = career;
    view.carry(mode === 'career' ? { tools, load, notes: hud.notes } : null);
    // Behind a menu it can be a moment before the garage is all there. On their feet in it, it has to be.
    if (tour.showing) view.stayHome(null);
    else if (homebody && !shopper && (view.homeReady || !controls.paused))
      view.stayHome({
        homebody,
        tools: career.tools,
        load: career.load,
        notes: hud.notes,
        is: drives(data, career),
        wanted: hud.wanted,
        open: state.town?.home?.open ?? 1,
        // Hardly on till the day's in.
        lit: 0.12 + 0.88 * (state.town?.home?.open ?? 1),
      });
    if (alarm && !screen.upright) {
      const { starts, up } = stepAlarm(alarm, data, Math.min(dt, data.timing.maxStepS));
      const { onS } = data.opening.buzz;
      if (starts) {
        sound.buzz(onS);
        if (controls.using === 'touch') shake(onS * 1000);
      }
      if (up) {
        alarm = null;
        view.sleepBy(null);
        hud.rise();
        const { yawDeg, pitchDeg } = data.opening.look;
        controls.face((yawDeg * Math.PI) / 180, (pitchDeg * Math.PI) / 180);
      }
    }
    if (tv && !screen.upright) {
      const before = tv.off;
      const { up } = stepTv(tv, data, Math.min(dt, data.timing.maxStepS));
      hud.caption(saying(tv, data));
      if (tv.off && !before) {
        sound.click();
        hud.tvOver(false);
      }
      if (up) {
        tv = null;
        view.watch(null);
        hud.toWork();
      }
    }
    const idle = controls.paused && !company.together && !alarm && !tv;
    // A room's far quicker to draw than a yard, so nothing's worked out from one.
    graphics.before(idle && !shopper && !homebody, dt * 1000);
    view.render(state, Math.min(dt, data.timing.maxStepS));
    tour.after();
    graphics.after();
    view.seek(hud.seeks, dt);
    hud.seekAt = view.seekAt(state);
    const hit = view.knocked();
    if (hit !== null) events.push({ type: 'knock', speed: hit, ...state.player });
    sound.cluck(view.clucked());
    sound.dance(still ? 0 : view.music);
    const asked = controls.pad.asked();
    if (asked === 'down') reports.look(true);
    else if (asked === 'held') hud.report();
    else if (asked === 'dropped') reports.forget();
    reports.frame(dt * 1000, !controls.paused && mode !== undefined, view.pixelRatio);
    sound.react(events, dt);
    if (theirs.length) sound.friend(theirs, company.loudness(state));
    const { motor } = state;
    sound.drive(still ? null : motor, motor ? rideOf(data, motor.is).goes.sound : undefined);
    sound.plow(still || wearsPlow(state) !== motor ? null : state.plow, motor);
    sound.blower(still ? null : blowing(state));
    const { ready: due, done, signed } = jobOn(state);
    sound.fizz(still ? Infinity : ToysView.nearest(state, company.friend?.player.lit ?? null));
    sound.write(signed > wrote && signed < 1 && !controls.paused ? signed : null);
    wrote = signed;
    // Once they're really on their way in it, and not only trying the seat.
    const offMps = mode === 'career' && motor?.on ? Math.hypot(motor.vx, motor.vz) : 0;
    offS = offMps > 3 && !controls.paused ? offS + dt : 0;
    const ends = offS > 1.2 && motor ? desk.driveOff(motor.is) : null;
    if (ends) {
      hud.chapter(ends);
      sound.farewell();
    }
    hud.react(events);
    hud.signAt(due && !done && state.player.board && !still ? view.signAt() : null, dt);
    if (wheel.update(controls.wheel, state)) sound.tick();
    hud.update(state, controls.using, controls.kept, input, still ? 0 : dt);
    hud.coach(state, here, Math.min(dt, data.timing.maxStepS));
    notes.frame(state, events, scene(), still ? 0 : dt, {
      ms: dt * 1000,
      pixelRatio: view.pixelRatio,
    });

    const pageMs = performance.now() - began;
    notes.ran(
      dt * 1000,
      !controls.paused && !graphics.busy,
      {
        ...{ pageMs, readyMs: yards.tookMs, readying: yards.doing, stepMs: yards.stepMs },
        ...view.holds,
      },
      sound.heard,
    );
    const second = pace.frame(dt * 1000, pageMs);
    if (second) {
      hud.frameRate(second.fps, view.pixelRatio);
      // The first few seconds are shaders compiling, not how it plays.
      if (++settled > 4) graphics.second(second, idle);
    }
    // Test hook: where they are in the yard, to the nearest metre.
    const at = `${String(Math.round(state.player.x))} ${String(Math.round(state.player.z))}`;
    if (document.body.dataset['at'] !== at) document.body.dataset['at'] = at;
    const { at: feet } = state.player.hop;
    if (document.body.dataset['feet'] !== feet) document.body.dataset['feet'] = feet;
    // Test hook: set once the first frame is drawn.
    if (!ready) {
      ready = true;
      document.body.dataset['view'] = 'ready';
    }
  }
  requestAnimationFrame(frame);
}

/** Whichever snowblower they're at the back of, or behind the wheel of, as far as how it sounds goes. */
function blowing({ motor, thrower, player }: GameState): Parameters<Sound['blower']>[0] {
  if (motor?.on && thrower?.on === motor.is) {
    const { down, strain, flow } = thrower;
    return down ? { works: true, strain, much: Math.min(1, flow / 1.6), big: true } : null;
  }
  if (motor?.on || player.shovel !== 'blower') return null;
  const { strain, flow } = player.blow;
  return { works: player.act.kind === 'blow', strain, much: Math.min(1, flow / 0.07) };
}

/** Has the phone in their hands buzz, if it's one that can. */
function shake(ms: number): void {
  if ('vibrate' in navigator) navigator.vibrate(ms);
}

function fail(error: unknown): void {
  playtest?.log('app.startFailed', { error: String(error) });
  element('wait').textContent =
    `The yard didn't load: ${error instanceof Error ? error.message : String(error)}`;
}

void keepOffline();

// Lets the loading line draw first, since building the yard holds the page for a moment.
requestAnimationFrame(() => {
  setTimeout(() => {
    try {
      start();
    } catch (error) {
      fail(error);
      throw error;
    }
  }, 30);
});
