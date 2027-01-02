import { bladeOf } from '../core/aim';
import { inHand, isToy, lastTool } from '../core/belt';
import { buttonsFor, type ButtonIcon, faceOf } from '../core/buttons';
import {
  affordable,
  bunches,
  type Career,
  gearCall,
  gearWanted,
  goldSpot,
  hourOf,
  type Offer,
  payFor,
  rideInReach,
  rideFor,
  ridesFor,
  type Starting,
  weatherTold,
  type Worked,
  type Ending,
  priceOf,
} from '../core/career';
import { Coach, type Now, type Place } from '../core/coach';
import { nextUp } from '../core/editions';
import type { GameEvent } from '../core/events';
import { type Job, jobAreas, jobOn, onlyWith, toSay } from '../core/job';
import { toPark } from '../core/parking';
import { hops } from '../core/hop';
import { type Moment, wordsAgain } from '../core/lessons';
import { powerLeft } from '../core/player';
import type { Mode } from '../core/recipe';
import type { GameState, Input } from '../core/state';
import { backOf, drives, leftHome, type Sight, toStow } from '../core/garage';
import { type Inside, storeAway, storeIn } from '../core/storeDoor';
import { placeOf, toTown } from '../core/town';
import type {
  Fitted,
  GameData,
  Hour,
  Recipe,
  RideId,
  Step,
  Storm,
  ToolId,
  ToyId,
  VehicleId,
  WareId,
} from '../data';
import { app, storage } from './app';
import { AskPanel, type Question } from './askPanel';
import { Mini } from './clipboard/mini';
import { NextLine, type NextUp } from './nextUp';
import type { Stroke } from './clipboard/pencil';
import { Scrawl, type Spot } from './clipboard/scrawl';
import { CoachView, type Out, type Words } from './coachView';
import type { ControlParts } from './controls';
import type { CoopPanel } from './coop/panel';
import type { Desk } from './desk';
import { type Came, GarageScreen, leftBehind } from './garage/garageScreen';
import { type Note, notesFor } from './garage/notes';
import type { Graphics } from './graphics';
import type { DeviceKind } from './input/moves';
import type { Nav, Pad, PadChanges } from './input/pad';
import {
  AT,
  buttonName,
  capFor,
  capsHtml,
  noButton,
  type PadAction,
  yesButton,
} from './input/padLayout';
import { cardPicture } from './cardPictures';
import { ChapterTitle } from './chapterTitle';
import {
  dollars,
  inWords,
  JobBoard,
  NightScreen,
  payWords,
  type Marks,
  marksOf,
  whyDouble,
  atStart,
  some,
  toolName,
  usedUp,
} from './jobBoard';
import { LessonCard } from './lessonCard';
import { LessonList } from './lessonList';
import { MainScreen } from './mainScreen';
import { PadTest } from './padTest';
import { goalsIn, whoseIs } from '../core/places';
import { NavMap } from './map/navMap';
import type { Seeks } from './gameView';
import { type Here, TownMap } from './map/townMap';
import {
  COVERED,
  type Hint,
  Hints,
  hintsWith,
  type Label,
  type Learned,
  Labels,
  RingTimer,
} from './quiet';
import { CostTag } from './costTag';
import { Ring } from './ring';
import { StormPicker, type Morning } from './stormPicker';
import type { Reports } from './report/reports';
import type { Press } from './settings/controlsPage';
import { Settings, type SettingsSaved } from './settings/settings';
import { StoreScreen } from './store/storeScreen';
import type { Tuning } from './tuning';

const line = (d: string): string =>
  `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round">${d}</svg>`;

const ICONS: Record<ButtonIcon, string> = {
  chop: line(
    '<path d="M30 5L24 20"/><path d="M15 17l17 6-3 9-17-6z" fill="currentColor" fill-opacity=".22"/><path d="M6 41h36M20 41l-3-6M20 41l6-5"/>',
  ),
  drift: line(
    '<path d="M18 9l11 4-5 14-11-4z" fill="currentColor" fill-opacity=".22"/><path d="M12 30c-1 6 2 11 8 12M21 33c0 5 3 8 8 8M36 13c4 4 5 10 3 16M39 29l-6-3M39 29l4-6"/>',
  ),
  salt: line(
    '<path d="M14 7h16l3 17H11z" fill="currentColor" fill-opacity=".22"/><path d="M30 11h7c3 0 4 3 3 6l-2 5"/><path d="M14 32v.1M22 31v.1M30 32v.1M10 39v.1M18 39v.1M26 40v.1M34 39v.1"/>',
  ),
  push: line(
    '<path d="M38 6L24 22"/><path d="M10 19c9-3 19 3 26 14l-4 4C25 28 16 24 8 25z" fill="currentColor" fill-opacity=".22"/><path d="M5 33l7 8M5 41h7v-7"/>',
  ),
  blow: line(
    '<path d="M8 31h17v10H8z" fill="currentColor" fill-opacity=".22"/><path d="M20 31V20l7-6M25 36h7l7-13h4"/><circle cx="33" cy="39" r="3.5"/><path d="M31 10c4-4 9-3 13 3M31 5h.1M37 4h.1M42 8h.1"/>',
  ),
  dig: line(
    '<path d="M31 6l8 8M35 10L22 23"/><path d="M14 21l13 13-5 6c-6 3-12 1-14-1s-4-8-1-14z" fill="currentColor" fill-opacity=".22"/>',
  ),
  jump: line(
    '<path d="M12 24L24 12l12 12M24 13v18" /><path d="M10 40c4-3 24-3 28 0" fill="currentColor" fill-opacity=".22"/>',
  ),
  toss: line(
    '<path d="M7 30c5 8 17 8 22 0" fill="currentColor" fill-opacity=".22"/><path d="M29 30l12-6"/><circle cx="16" cy="15" r="4.5"/><circle cx="27" cy="11" r="3"/><path d="M16 26v-3M27 21v-3"/>',
  ),
  ball: line(
    '<circle cx="24" cy="21" r="11" fill="currentColor" fill-opacity=".22"/><path d="M8 34c4 7 28 7 32 0"/><path d="M19 17c1-2 3-3 5-3"/>',
  ),
  throw: line(
    '<circle cx="33" cy="16" r="8" fill="currentColor" fill-opacity=".22"/><path d="M7 38c3-9 8-14 16-17M6 25c3-4 6-6 11-8M17 41c2-5 5-9 9-12"/>',
  ),
  scoop: line(
    '<path d="M8 22c0 10 6 16 16 16s16-6 16-16" fill="currentColor" fill-opacity=".22"/><path d="M13 22c1-7 5-10 11-10s10 3 11 10"/>',
  ),
  pack: line(
    '<circle cx="16" cy="30" r="7" fill="currentColor" fill-opacity=".22"/><circle cx="32" cy="30" r="7" fill="currentColor" fill-opacity=".22"/><circle cx="24" cy="17" r="7" fill="currentColor" fill-opacity=".22"/>',
  ),
  sweep: line(
    '<path d="M40 8L22 26"/><path d="M14 18l16 16-4 4-16-16z" fill="currentColor" fill-opacity=".22"/><path d="M10 22l-5 7M14 26l-6 7M18 30l-6 7M22 34l-5 7"/>',
  ),
  tipLeft: line(
    '<path d="M44 14L25 23"/><path d="M27 15l-3 17-12-4 4-15z" fill="currentColor" fill-opacity=".22"/><path d="M11 30l-6 8M5 31v7h7M18 35v.1M23 38v.1M15 41v.1"/>',
  ),
  tipRight: line(
    '<path d="M4 14l19 9"/><path d="M21 15l3 17 12-4-4-15z" fill="currentColor" fill-opacity=".22"/><path d="M37 30l6 8M43 31v7h-7M30 35v.1M25 38v.1M33 41v.1"/>',
  ),
  sign: line(
    '<path d="M6 39c5-9 8-9 8-3s5 3 7-1 5-2 6 1 6 2 8 0"/><path d="M41 7l3 3-15 17-6 2 2-6z" fill="currentColor" fill-opacity=".22"/>',
  ),
  away: line(
    '<rect x="11" y="9" width="26" height="32" rx="3" fill="currentColor" fill-opacity=".22"/><path d="M19 9c0-5 10-5 10 0"/><path d="M24 18v14M18 27l6 6 6-6"/>',
  ),
  cancel: line('<path d="M15 15l18 18M33 15L15 33"/>'),
  firecracker: line(
    '<path d="M9 33l15-15 9 9-15 15z" fill="currentColor" fill-opacity=".22"/><path d="M28.5 22.5c3-5 6-6 9-5M41 6v5M43 20l-4-2M33 7l2 4M44 11l-3 2"/>',
  ),
  bladeDown: line(
    '<path d="M8 22c7 3 7 12 0 16h32c-6-4-6-13 0-16z" fill="currentColor" fill-opacity=".22"/><path d="M24 4v12M18 11l6 6 6-6"/>',
  ),
  bladeUp: line(
    '<path d="M8 25c7 3 7 12 0 16h32c-6-4-6-13 0-16z" fill="currentColor" fill-opacity=".22"/><path d="M24 18V6M18 11l6-6 6 6"/>',
  ),
  throwLeft: line(
    '<path d="M18 40L42 26" stroke-width="7"/><path d="M27 21C23 12 15 10 7 13M12 6l-6 7 8 5"/>',
  ),
  throwRight: line(
    '<path d="M30 40L6 26" stroke-width="7"/><path d="M21 21c4-9 12-11 20-8M36 6l6 7-8 5"/>',
  ),
};

const GEAR = line(
  '<path d="M9 15h16M35 15h4M9 33h4M23 33h16"/><circle cx="30" cy="15" r="4.5"/><circle cx="18" cy="33" r="4.5"/>',
);

const MAP = line(
  '<path d="M6 12l12-4 12 4 12-4v28l-12 4-12-4-12 4z" fill="currentColor" fill-opacity=".2"/><path d="M18 8v28M30 12v28"/>',
);

const PROBLEM = line(
  '<path d="M8 9h32a3 3 0 0 1 3 3v19a3 3 0 0 1-3 3H25l-10 8v-8H8a3 3 0 0 1-3-3V12a3 3 0 0 1 3-3z" fill="currentColor" fill-opacity=".2"/><path d="M24 15v8M24 28.4v.1"/>',
);

/** This near what's to be cleared is as good as on it, and this near the store's doors is there (m). */
const NEAR_M = 0.6;
const NEAR_STORE_M = 45;
/** And further than this from where they're going on foot, it's a drive (m). It's the same for the store and for a job. */
const WALK_M = NEAR_STORE_M;
/** Having driven off this far from where they pulled up, they aren't there any more (m). */
const THERE_M = 25;
/** From this near the spot for a job they're told what to do with it (m). */
const SEES_SPOT_M = 42;

/** How often a hint looks for where there's room for it (s). */
const DOCK_S = 0.3;

/** Driving off this far puts the finish card away too (m). Backing out to have a look at it doesn't. */
const OFF_M = 10;
/** The finish card tucks itself away after this long, or as soon as they dig again (s). */
const FINISH_S = 14;
/** What each thing for the front of a truck is called in the middle of a sentence. */
const FITTED: Record<Fitted, string> = { plow: 'plow', thrower: 'big blower' };

/** How long somebody's thanks stays up, before that card (s). */
const THANKS_S = 3;
/** And what they'd been waiting for somebody to do, which is longer, and comes a moment after any card (s). */
const ASKS_S = 8.5;
/** The most one frame can take off how long words stay up (s), so a hitch on the way into a yard never eats what somebody says. */
const HITCH_S = 0.5;
const AGAIN_S = 0.5;

/** What a controller's button goes by when there isn't one for that. */
const NONE = 'nothing yet';

const KEY_NAMES: Record<Exclude<PadAction, 'menu'>, string> = {
  shovel: 'the left button',
  second: 'F',
  jump: 'Space',
  grab: 'E',
  swap: 'Q',
  tool: 'B',
  source: 'C',
  board: 'T',
  map: 'M',
  report: 'P',
};

/** The key that goes through what the GPS shows. */
const GPS_KEY = 'N';

/** Standing by a shovel, something to drive or the garage is news every time, so those never fade. */
const NEWS = /^(Grab|Get in|For sale|Open the garage)/;

/** The key for the garage door's opener, at the wheel. */
const OPENER_KEY = 'F';

/** The keys that put a card away, held. */
const CLOSES: readonly string[] = ['Enter', 'Space', 'KeyE'];

/** The key that waves a hint away. */
const HIDE_KEY = 'X';

export interface MenuHooks {
  sensitivity: (v: number) => void;
  muted: (v: boolean) => void;
  /** They want the toys in Arcade without beating Career for them, or they've changed their mind. */
  unlock: () => void;
  /** Arcade, and what they've picked for it: a whole fresh yard of it. */
  arcade: (morning: Morning) => void;
  /** The same, for a yard that a friend can come to. */
  share: (morning: Morning) => void;
  /** They're done playing with a friend. */
  part: () => void;
  /** Career's town this morning, with them at home in it. Nothing changes if it's there already. */
  day: (job: Recipe) => void;
  /** The job they've taken out of it. They're still at home, with the GPS set for it. */
  career: (job: Recipe) => void;
  /** Somewhere else for the GPS to take them, or nowhere. */
  headFor: (id: string | null) => void;
  /** And somewhere they've picked off the map, as well as that. */
  stopBy: (id: string) => void;
  /** The sun has moved on over the yard they're in. */
  hour: (hour: Hour) => void;
  /** They've gone into the store, or come back out. */
  store: (inside: boolean) => void;
  /**
   * Into the garage at home, and out again: first thing in the morning, or from wherever they are, or on foot through the
   * door. Out is onto the driveway on foot, off at the wheel, or straight there with no drive at all.
   */
  garage: (how: 'wake' | 'pop' | 'in' | 'out' | 'off' | 'there') => void;
  /** Something's been put in the back of the car, or taken out of it. */
  stowed: () => void;
  /** They're taking this instead of what's at the garage door. */
  swapped: (is: RideId) => void;
  /** They've walked out of the store's front doors with no job to get back to: the lot, and the town past it. */
  toLot: (morning: Recipe) => void;
  /** They've bought this. */
  bought: (what?: WareId) => void;
  /** They've bought something to drive, so it's theirs to get into. */
  boughtRide: (ride: VehicleId) => void;
  /** They've bought something for the front of the truck. The first goes straight on. */
  boughtGear: (what: Fitted) => void;
  /** A panel opened or closed: the yard waits while one is up. */
  opened: (open: boolean) => void;
  /** They want full screen, or they've had enough of it. */
  full: (v: boolean) => void;
  install: () => void;
  /** They've gone to another page in Settings. */
  turned: (page: string) => void;
  /** Saves the playtest log to a file, and says how it went. */
  saveLog: () => Promise<string>;
  /** Sends it to the game's own site, and says how that went. */
  sendLog: () => Promise<string>;
  /** They'd rather carry on without the controller that dropped out. */
  goOn: () => void;
  /** In bed, waiting for the alarm, on the first morning of whichever chapter that is. */
  alarm: (starting: Starting | null) => void;
  /** They've shut it off. */
  alarmOff: () => void;
  /** On the couch with the weather on, and whether they've got what it's going to say to get. */
  tv: (ready: boolean) => void;
  /** They've turned it off. */
  tvOff: () => void;
  /** The clipboard's signed, without the big button. */
  sign: () => void;
  /** The same for one particular job, wherever they are by now. */
  signFor: (job: Job) => void;
  /** What a finger has drawn on it so far. */
  scrawl: (strokes: readonly Stroke[] | null) => void;
  /** Where they are, for the map. */
  here: (off?: string) => Omit<Here, 'been' | 'who' | 'job'>;
  /** They've picked somewhere on it to go to. */
  goTo: (id: string) => void;
}

export interface Saved extends SettingsSaved {
  /** What they've changed on each controller. */
  pads: PadChanges;
  /** Hints they've had, and button labels they know by now. */
  hints: string[];
  labels: Learned;
  /** How they played last. */
  mode: Mode;
  /** The last storm they picked. */
  storm: string;
  /** They want ice under the snow. */
  icy: boolean;
  /** They want to plow the roads. */
  plow: boolean;
  /** What the GPS shows (`gps.shows`). */
  gps: string;
  /** The house they picked, and the road to plow if it's that instead. */
  house: string;
  route: string;
  /** Everywhere they've got to in the car, in Arcade. Career keeps its own. */
  been: string[];
  /** What they've driven in Arcade besides the car, the last one first. Those wait out front there. */
  driven: RideId[];
}

/** Everything drawn over the picture: buttons, the aim dot, hints and the small menu. */
export class Hud {
  readonly parts: ControlParts;
  readonly #data: GameData;
  readonly #root: HTMLElement;
  readonly #el: Record<
    | 'hint'
    | 'finish'
    | 'toast'
    | 'aim'
    | 'stamina'
    | 'fps'
    | 'menu'
    | 'pips'
    | 'sourceName'
    | 'tips'
    | 'test'
    | 'lost'
    | 'storms'
    | 'home'
    | 'board'
    | 'store'
    | 'garage'
    | 'night'
    | 'alarm'
    | 'tv'
    | 'ask'
    | 'lesson'
    | 'lessons'
    | 'chart'
    | 'tuner'
    | 'coop'
    | 'report'
    | 'toMap'
    | 'toBoard',
    HTMLElement
  >;
  readonly #settings: Settings;
  readonly #storms: StormPicker;
  readonly #map: TownMap;
  readonly #nav: NavMap;
  readonly #main: MainScreen;
  readonly #desk: Desk;
  readonly #tuning: Tuning;
  readonly #coop: CoopPanel;
  readonly #reports: Reports;
  /** What was up before the report's panel, to go back to. */
  #under: HTMLElement | null = null;
  /** What a controller had picked in it. */
  #underPick: HTMLElement | null = null;
  /** They're picking the snow for a yard that a friend can come to. */
  #sharing = false;
  /** Whose yard this is, while it's one for two. */
  #company: 'host' | 'friend' | null = null;
  readonly #board: JobBoard;
  readonly #store: StoreScreen;
  readonly #garage: GarageScreen;
  /** They're on their feet in the garage at home, and how they came to be. The yard waits then too. */
  #inGarage: Came | null = null;
  /** Where they came into the store from, while they're in it. No panel's up then, and the yard waits all the same. */
  #inStore: 'board' | 'lot' | null = null;
  /** What they've just bought, to say on the board as well. */
  #bought = '';
  readonly #night: NightScreen;
  readonly #ask: AskPanel;
  readonly #lesson: LessonCard;
  readonly #lessons: LessonList;
  /** Where the list of them was opened from. */
  #lessonsFrom: HTMLElement | null = null;
  /** The how-to steps, in Career. */
  readonly #coach: Coach;
  readonly #coachView: CoachView;
  /** How far they've driven since they got in (m), and where they pulled up, if that's where they were off to. */
  #droveM = 0;
  #there: { x: number; z: number } | null = null;
  #pulledUp = false;
  /** How many loads they've thrown since they last got in, or got paid. */
  #threw = 0;
  /** Whoever the GPS last took them to. */
  #goingTo: string | null = null;
  /** What's still up behind that. */
  #beneath: HTMLElement | null = null;
  readonly #mini = new Mini();
  /** What's next in Career, over everything they do there, and the same in Settings. */
  readonly #nextLine: NextLine;
  readonly #nextHere: NextLine;
  readonly #scrawl: Scrawl;
  readonly #ring = new Ring();
  readonly #ringTimer: RingTimer;
  /** The same for the car, while the brush is out. */
  readonly #carTimer: RingTimer;
  readonly #hints: Hints;
  /** How long till it looks again at where the hint goes (s). */
  #dockS = 0;
  readonly #labels: Labels;
  /** They've touched something, so a hint's clock can run. */
  #awake = false;
  #yaw: number | null = null;
  #toastS = 0;
  /** The hint that's up, as it was last written. */
  #hinted = '';
  readonly #chapter: ChapterTitle;
  /** What's been said already by whoever they've dug out on this job. */
  readonly #grumbled = new Set<string>();
  /** Counts down to the finish card (s). 0 means none is due. */
  #finishIn = 0;
  /** How long the finish card has been up (s). */
  #openS = 0;
  /** Where they were when it came up. */
  #openAt: { x: number; z: number } | null = null;
  #shown = '';
  /** What each button does right now, in the order shovel, second, grab, source, swap, tip left, tip right, jump, opener. */
  #now: (Label | null)[] = [];
  #using: DeviceKind | null = null;
  /** How much salt they'd shaken out when it last looked (lb). */
  #saltLb = 0;
  readonly #cost: CostTag;
  #pad: Pad | null = null;
  #test: PadTest | null = null;
  /** The control a controller has picked in the open panel. */
  #picked: HTMLElement | null = null;
  /** How they're playing. Null until they've picked. */
  #mode: Mode | null = null;
  /** The panels were opened from the main screen, so that's where closing one goes. */
  #atHome = false;
  /** What they have with them, and whether the job's finished. */
  #tools: readonly ToolId[] = [];
  #done = false;
  /** Everything on the clipboard's checked, and it isn't signed yet. */
  #ready = false;
  /** How far along it is, and what they were paid for it in Career. */
  #said = 0;
  /** What whoever they're off to has to say about the snow. */
  #told: string | null = null;
  /** How long they get to look round once they're there, before that or a card about something new (s). 0 once they have. */
  #lookS = 0;
  /** The job they're on, wherever they've wandered off to, and the one they've just finished. */
  #job: Job | null = null;
  #cleared: Job | null = null;
  #paid: Worked | null = null;
  /** Why that paid double, if it did. */
  #double = '';
  /** What that came off the price of, or they got back on it, and how much. */
  #deal: Pick<Offer, 'pays' | 'off' | 'back'> | null = null;
  readonly #saved: Saved;
  readonly #hooks: MenuHooks;
  readonly #save: () => void;

  constructor(
    root: HTMLElement,
    data: GameData,
    saved: Saved,
    desk: Desk,
    tuning: Tuning,
    coop: CoopPanel,
    reports: Reports,
    graphics: Graphics,
    hooks: MenuHooks,
  ) {
    this.#root = root;
    this.#data = data;
    this.#desk = desk;
    this.#tuning = tuning;
    this.#coop = coop;
    this.#reports = reports;
    root.innerHTML = `
      <div class="aim"><i></i></div>
      <p class="toast" role="status"></p>
      <section class="chapter" hidden aria-live="polite"></section>
      <p class="hint" role="status"><span></span><small>Hide<kbd></kbd></small></p>
      <section class="finish" hidden aria-live="polite">
        <h2></h2>
        <p></p>
        <p class="more"></p>
        <p class="found"></p>
        <div class="acts"><button class="on"><b>Stay here</b><small></small></button><button class="again"><b></b><small></small></button></div>
        <p class="again-key"></p>
      </section>
      <div class="stick"><b></b></div>
      <div class="stamina"><i></i></div>
      <button class="round gear" aria-label="Settings">${GEAR}</button>
      <button class="round problem" aria-label="Report a problem">${PROBLEM}</button>
      <button class="round to-map" aria-label="Map" hidden>${MAP}</button>
      <button class="pill to-board" hidden>Go home</button>
      <output class="fps" hidden></output>
      <button class="pill source"><small>Snow from</small><span class="name"></span><span class="pips">${'<i></i>'.repeat(data.throwing.pocket)}</span></button>
      <button class="pill grab"></button>
      <button class="pill opener" hidden></button>
      <button class="round tool"></button>
      <button class="round second"></button>
      <button class="round main"></button>
      <button class="round jump" hidden></button>
      <button class="round tip left" hidden></button>
      <button class="round tip right" hidden></button>
      <ul class="tips"></ul>
      <section class="menu settings" hidden aria-label="Settings"></section>
      <section class="menu chart" hidden aria-label="Map"></section>
      <section class="menu tuner" hidden aria-label="${data.tuning.title}"></section>
      <section class="menu coop" hidden aria-label="Two players"></section>
      <section class="menu report" hidden aria-label="Report a problem"></section>
      <section class="menu storms" hidden aria-label="Pick your storm"></section>
      <section class="home" hidden aria-label="Main screen"></section>
      <section class="board" hidden aria-label="Job board"></section>
      <section class="store" hidden aria-label="Store"></section>
      <section class="store shed" hidden aria-label="Garage"></section>
      <section class="night" hidden aria-label="Good night"></section>
      <section class="alarm" hidden aria-label="Alarm"><p class="text" aria-live="polite" hidden><b></b><span></span></p><button class="shut-off"><span>Shut it off<kbd></kbd></span></button></section>
      <section class="tv" hidden aria-label="The morning weather"><p class="says" aria-live="polite"></p><button class="tv-off">Turn it off<kbd></kbd></button></section>
      <section class="menu ask" hidden aria-label="Are you sure?"></section>
      <section class="lesson" hidden aria-label="Something new"></section>
      <section class="menu lessons" hidden aria-label="Lessons"></section>
      <section class="menu test" hidden aria-label="Controller test">
        <h2>Controller test</h2>
        <div class="bench"></div>
        <div class="acts"><button class="back tested">Done</button></div>
      </section>
      <section class="menu lost" hidden aria-label="Controller disconnected" aria-live="assertive">
        <h2>Your controller dropped out</h2>
        <p>Turn it back on and press any button. Your shovel stays right where it is.</p>
        <div class="acts"><button class="back go-on">Play without it</button></div>
      </section>`;
    const get = (sel: string): HTMLElement => {
      const el = root.querySelector<HTMLElement>(sel);
      if (!el) throw new Error(`Missing ${sel}`);
      return el;
    };
    this.#nav = new NavMap(data, saved, (says) => {
      this.#save();
      if (this.#el.chart.hidden) this.#toast(says);
    });
    this.parts = {
      stage: get('.stick').ownerDocument.getElementById('app') as HTMLElement,
      main: get('.main'),
      second: get('.second'),
      grab: get('.grab'),
      opener: get('.opener'),
      source: get('.source'),
      tool: get('.tool'),
      jump: get('.jump'),
      gps: this.#nav.button,
      left: get('.tip.left'),
      right: get('.tip.right'),
      board: this.#mini.el,
      stick: get('.stick'),
      knob: get('.stick b'),
    };
    this.#el = {
      hint: get('.hint'),
      finish: get('.finish'),
      toast: get('.toast'),
      aim: get('.aim'),
      stamina: get('.stamina'),
      fps: get('.fps'),
      menu: get('.menu'),
      pips: get('.pips'),
      sourceName: get('.source .name'),
      tips: get('.tips'),
      test: get('.test'),
      lost: get('.lost'),
      storms: get('.storms'),
      home: get('.home'),
      board: get('.board'),
      store: get('.store'),
      garage: get('.shed'),
      night: get('.night'),
      alarm: get('.alarm'),
      tv: get('.tv'),
      ask: get('.ask'),
      lesson: get('.lesson'),
      lessons: get('.lessons'),
      chart: get('.chart'),
      tuner: get('.tuner'),
      coop: get('.coop'),
      report: get('.report'),
      toMap: get('.to-map'),
      toBoard: get('.to-board'),
    };
    this.#el.fps.hidden = !saved.fps;
    const save = (): void => {
      try {
        storage.setItem('snow-day-settings', JSON.stringify(saved));
      } catch {
        // Private browsing: the settings just last until the page closes.
      }
    };
    this.#saved = saved;
    this.#hooks = hooks;
    this.#save = save;
    const { menu, test, home } = this.#el;
    const tuned = (): void => {
      tuning.on = saved.tuning;
      // The list of buttons has a couple more.
      this.#shown = '';
      root.classList.toggle('tuning', saved.tuning);
    };
    tuned();
    const may = { tune: desk.edition.workshop, preview: reports.preview };
    this.#settings = new Settings(menu, data, saved, may, graphics, {
      save,
      sensitivity: hooks.sensitivity,
      muted: hooks.muted,
      unlock: hooks.unlock,
      mini: (on) => {
        root.classList.toggle('no-mini', !on);
      },
      full: hooks.full,
      fps: (on) => {
        this.#el.fps.hidden = !on;
      },
      tuning: tuned,
      install: hooks.install,
      saveLog: hooks.saveLog,
      sendLog: hooks.sendLog,
      report: () => {
        this.report();
      },
      tuner: () => {
        this.#show(this.#el.tuner);
        this.#pick(tuning.opened());
      },
      test: () => {
        this.#show(test);
      },
      lessons: () => {
        this.#lessonsFrom = menu;
        this.#openLessons();
      },
      back: () => {
        this.#leave();
      },
      home: () => {
        this.goHome();
      },
      fresh: () => {
        this.#again();
      },
      // A controller has no button of its own for it, so it's in here too.
      map: () => {
        this.#show(null);
        this.#toggleMap();
      },
      pop: () => {
        this.#goHomeFor('job');
      },
      turned: hooks.turned,
      pick: (el) => {
        this.#pick(this.#using === 'touch' ? null : el);
      },
    });
    get('.tested').addEventListener('click', () => {
      this.#show(menu);
    });
    get('.go-on').addEventListener('click', () => {
      this.#show(null);
      hooks.goOn();
    });
    this.#map = new TownMap(this.#el.chart, data, goalsIn(data), {
      pick: (id) => {
        const name = this.#called(id);
        const drive = (): void => {
          hooks.stopBy(id);
          this.#show(null);
          this.#toast(`GPS set: ${name}`);
        };
        if (!this.#been.includes(id)) {
          drive();
          return;
        }
        const skip = (): void => {
          this.#show(null);
          hooks.goTo(id);
        };
        const choice = { id, drive, skip, first: 'skip', closes: true } as const;
        const first = this.#map.draw(this.#here(id), name, choice);
        this.#pick(this.#using === 'touch' ? null : first);
      },
    });
    get('.to-map').addEventListener('click', () => {
      this.#toggleMap();
    });
    get('.to-board').addEventListener('click', () => {
      this.#openBoard();
    });
    get('.shut').addEventListener('click', () => {
      this.#leave();
    });
    get('.gear').addEventListener('click', () => {
      if (menu.hidden) this.#show(menu);
      else this.#leave();
    });
    tuning.mount(this.#el.tuner, {
      open: () => {
        this.#toggleTuner();
      },
      close: () => {
        this.#leave();
      },
      send: hooks.sendLog,
    });
    coop.mount(this.#el.coop, {
      open: () => {
        this.#show(this.#el.coop);
        this.#pick(coop.opened());
      },
      close: () => {
        this.#leave();
      },
      yard: () => {
        this.#stay();
      },
    });
    reports.mount(this.#el.report, () => {
      this.#leave();
    });
    get('.problem').addEventListener('click', () => {
      this.report();
    });
    this.#chapter = new ChapterTitle(root.querySelector('.chapter') as HTMLElement);
    this.#nextLine = new NextLine(data);
    this.#nextHere = new NextLine(data);
    this.#settings.next(this.#nextHere.el);
    // First, so a menu covers it.
    this.#scrawl = new Scrawl({ draw: hooks.scrawl, signed: hooks.sign });
    root.prepend(
      this.#ring.el,
      this.#mini.el,
      this.#nav.el,
      this.#nextLine.el,
      this.#scrawl.el,
      tuning.sign,
      tuning.news,
      coop.sign,
    );
    // Last, so it's over everything.
    const dark = document.createElement('div');
    dark.className = 'dark';
    root.append(dark);
    this.#cost = new CostTag(data);
    root.append(this.#cost.el);
    root.classList.toggle('no-mini', !saved.mini);
    const { screen } = data.look;
    this.#ringTimer = new RingTimer(screen);
    this.#carTimer = new RingTimer(screen);
    this.#hints = new Hints(screen, saved.hints, save);
    this.#labels = new Labels(screen, saved.labels, save);
    get('.hint').addEventListener('pointerdown', (e) => {
      e.preventDefault();
      this.#hints.dismiss();
    });
    this.#storms = new StormPicker(
      this.#el.storms,
      data.storms,
      data.houses.filter((h) => h.arcade),
      data.routes,
      data.snow.depthM,
      saved,
      (morning) => {
        // On a road there's no ice, and it's no use asking about the rest. What they like in a yard is left as it was.
        const { storm, icy, plow, house, route = '' } = morning;
        Object.assign(saved, route ? { storm, route } : { storm, icy, plow, house, route });
        const shared = this.#sharing;
        this.#play('arcade');
        if (shared) hooks.share(morning);
        else hooks.arcade(morning);
      },
    );
    const out = document.createElement('button');
    out.className = 'out';
    out.textContent = 'Back';
    out.addEventListener('click', () => {
      this.#leave();
    });
    this.#el.storms.append(out);
    this.#main = new MainScreen(home, desk.edition, {
      pick: (mode) => {
        if (mode === 'arcade' && !desk.edition.arcade) {
          this.#onlyInFull();
          return;
        }
        this.#byThemself(mode, () => {
          if (mode === 'arcade')
            this.#sureOf('Leave this job?', 'Play Arcade', () => {
              this.#askStorm();
            });
          // A job they're out on carries on.
          else if (this.#desk.out) this.#stay();
          else if (this.#desk.fresh && !this.#risen) this.open();
          else this.#openBoard();
        });
      },
      friend: () => {
        this.#sureOf('Leave this job?', 'Two players', () => {
          this.friends();
        });
      },
      stay: () => {
        this.#stay();
      },
      quit: () => {
        this.#quitGame();
      },
    });
    this.#board = new JobBoard(this.#el.board, data, {
      take: (offer) => {
        this.#play('career');
        // Somebody who's been waiting for them gets straight to it.
        this.#grumbled.clear();
        this.#told = offer.mission?.asks ?? weatherTold(data, desk.career);
        this.#lookS = data.career.weather.told.afterS;
        hooks.career(desk.take(offer));
        // Whatever it needs that's hanging on the wall is worth going out to the garage for.
        const only = rideFor(data, offer.neighbor);
        if (
          (only && only !== drives(data, desk.career)) ||
          leftHome(data, desk.career, offer).length
        )
          this.#goHomeFor('packing');
        else this.#setOff();
      },
      home: () => {
        this.#goHomeFor('up');
      },
      store: () => {
        if (desk.career.been.includes('store')) {
          this.#goIn('board');
          return;
        }
        // Nobody walks into a store they've never been to.
        this.#play('career');
        hooks.headFor('store');
        hooks.garage('off');
      },
      drive: (to) => {
        this.#play('career');
        hooks.headFor(to);
        hooks.garage('off');
      },
      bed: () => {
        this.#bed();
      },
      over: () => {
        this.#overAgain();
      },
      back: () => {
        this.goHome();
      },
    });
    this.#store = new StoreScreen(this.#el.store, data, desk, {
      buy: (ware, n) => {
        const got = isToy(ware.tool) ? desk.stockUp(ware.tool, n, 'store') > 0 : desk.buy(ware);
        if (!got) return;
        hooks.bought(ware.tool);
        if (ware.tool === 'snowshoes') {
          this.#bought = `The ${toolName(data, ware.tool)} are yours, and they're on your feet. They take no room in the ${backOf(data, desk.career).name.toLowerCase()}.`;
          this.#store.tell(this.#bought);
          return;
        }
        if (isToy(ware.tool)) {
          this.#bought = `${some(data, ware.tool, desk.career.stash[ware.tool] ?? 0)} in your coat pocket. They're on your tool wheel.`;
          this.#store.tell(this.#bought);
          return;
        }
        const called = desk.offers().find((o) => o.neighbor.needs === ware.tool);
        // Whoever's mission it's for, if that's what comes next.
        const spot = goldSpot(data, desk.career);
        const dawn =
          spot.is === 'tomorrow' && spot.neighbor.needs === ware.tool ? spot.neighbor.name : null;
        const home = !desk.career.load.some((t) => t === ware.tool);
        const next = toStow(data, desk.career)
          ? ". It's waiting in your garage, for you to load."
          : home
            ? `. Your ${backOf(data, desk.career).name.toLowerCase()} is full, so it's on the wall at home.`
            : called
              ? `, and word got around: ${inWords(called.neighbor.name)} just called.`
              : dawn
                ? `, and it's loaded in the ${backOf(data, desk.career).name.toLowerCase()}. ${dawn} calls in the morning!`
                : ware.tool === 'salt'
                  ? '. It comes along whenever a job is icy.'
                  : ware.tool === 'steel'
                    ? ". It's for when it freezes hard. Your red one's on the wall at home."
                    : '. Try it out on the next job!';
        this.#bought = `The ${toolName(data, ware.tool)} is yours${next}`;
        this.#store.tell(this.#bought);
      },
      leave: () => {
        this.leaveStore();
      },
    });
    this.#garage = new GarageScreen(this.#el.garage, data, desk, {
      stowed: hooks.stowed,
      swapped: hooks.swapped,
      calls: () => {
        this.#openBoard();
      },
      go: () => {
        this.leaveGarage(false);
      },
      bed: () => {
        this.#shutGarage();
        this.#sleep();
      },
    });
    this.#night = new NightScreen(this.#el.night, data, () => {
      this.#goHomeFor('up');
    });
    this.#ask = new AskPanel(this.#el.ask);
    this.#lesson = new LessonCard(this.#el.lesson, data);
    this.#lessons = new LessonList(this.#el.lessons, data, {
      read: (card) => {
        this.#lesson.put(
          { card, words: wordsAgain(data, card) },
          desk.career,
          () => {
            this.#openLessons();
          },
          true,
        );
        this.#beneath = null;
        this.#show(this.#el.lesson);
        this.#lesson.front();
      },
      again: () => {
        desk.stepsAgain();
        this.#openLessons();
      },
      skip: () => {
        desk.skipLessons();
        this.#openLessons();
      },
      close: () => {
        this.#leave();
      },
    });
    this.#coach = new Coach(
      data.lessons,
      () => desk.career.taught,
      (id) => {
        desk.taught(id);
      },
    );
    this.#coachView = new CoachView(root, () => {
      this.#coach.shrink();
    });
    root.append(this.#coachView.el);
    get('.shut-off').addEventListener('click', () => {
      this.#shutOff();
    });
    for (const [name, s] of [
      ['--up', data.opening.upS],
      ['--dawn', data.opening.dawnS],
    ] as const)
      root.style.setProperty(name, `${String(s)}s`);
    get('.tv-off').addEventListener('click', () => {
      this.tvOver(true);
    });
    get('.again').addEventListener('click', () => {
      this.#again();
    });
    get('.finish .on').addEventListener('click', () => {
      this.closeFinish();
    });
    window.addEventListener('keydown', (e) => {
      if (e.repeat || e.ctrlKey || e.metaKey) return;
      const panel = this.#panel();
      // Any key at all, half asleep.
      if (panel === this.#el.alarm) {
        this.#shutOff();
        return;
      }
      if (panel === this.#el.tv) {
        if (!CLOSES.includes(e.code)) return;
        e.preventDefault();
        this.tvOver(true);
        return;
      }
      // Nothing else does anything till that's been read.
      if (panel === this.#el.lesson) {
        const skips = e.code === `Key${HIDE_KEY}`;
        if (!skips && !CLOSES.includes(e.code)) return;
        e.preventDefault();
        this.#lesson.press(skips ? 'skip' : 'read');
        return;
      }
      const { storms, board, night, ask, coop: friends, report } = this.#el;
      const front = [home, storms, board, night, ask, friends, report].includes(
        panel as HTMLElement,
      );
      if (e.code === 'KeyM') this.#toggleMap();
      if (e.code === 'KeyG') this.#toggleTuner();
      if (e.code === 'KeyL') this.loadTuning();
      if (e.code === 'KeyP') this.report();
      const { chart, tuner } = this.#el;
      if ((panel === chart || panel === tuner) && e.code === 'Escape') this.#leave();
      if (e.code === 'KeyR' && !front && !this.#indoors) this.#again();
      if (!panel && this.#inStore && e.code === 'Escape') this.leaveStore();
      else if (!panel && this.drawerOut && e.code === 'Escape') this.#garage.slide(false);
      else if (!panel && this.drawerOut && /^Digit\d$/.test(e.code))
        this.#garage.pull(Number(e.code.slice(5)) - 1);
      else if (!panel && this.#inGarage && e.code === 'Escape') this.#garage.leave();
      else if (e.code === 'Escape' && panel === this.#el.menu) this.#leave();
      else if (e.code === 'Escape') this.pause();
      if (e.code === `Key${HIDE_KEY}`) this.#wave(panel !== null);
      if (e.code === 'Enter' && this.asking) this.closeFinish();
      if (panel === this.#el.menu) this.#settingsKey(e);
      if (!panel || !front) return;
      if (panel === home) this.#main.key(e);
      else if (panel === storms) this.#storms.key(e);
      else if (panel === board) this.#board.key(e);
      // A keyboard moves along the choices the way a controller does. A button they've tabbed to
      // takes Enter by itself.
      if (e.code === 'Enter' && panel.contains(document.activeElement)) return;
      const step = (
        {
          ArrowLeft: 'left',
          ArrowRight: 'right',
          ArrowUp: 'up',
          ArrowDown: 'down',
          Enter: 'yes',
          Escape: 'no',
        } as const
      )[e.code];
      if (step) this.nav([step]);
    });
    // Whichever of them it was, it's let go of. A press on a button that's lit is for when it's held long enough, and no sooner.
    window.addEventListener('keyup', (e) => {
      if (this.#el.lesson.hidden) return;
      e.preventDefault();
      this.#lesson.letGo();
    });
    window.addEventListener('blur', () => {
      this.#lesson.letGo();
    });
    app?.onFill((on) => {
      saved.full = on;
      this.#settings.filled(on);
      save();
    });
  }

  /** In the desktop app, Escape or another window coming up is a break: Settings, unless something's up already. */
  pause(): void {
    if (app && !this.#panel() && !this.#indoors) this.#show(this.#el.menu);
  }

  /** Before the page goes away, or the yard does: they may be in the middle of a job, and only finished ones are saved. */
  #sureOf(title: string, yes: string, does: () => void): void {
    const { out } = this.#desk;
    if (!out || this.#done || this.#percent() === 0) {
      does();
      return;
    }
    const under = this.#panel();
    this.#put({
      title,
      says: `You're ${String(this.#percent())}% through this job, and only finished ones are saved. ${atStart(out.neighbor.name)} will still be waiting.`,
      yes,
      no: 'Keep shoveling',
      onYes: does,
      onNo: () => {
        if (under === this.#el.home) this.goHome();
        else this.#show(under);
      },
    });
  }

  #quitGame(): void {
    this.#sureOf('Quit the game?', 'Quit', () => app?.quit());
  }

  /** What the full game has on top of the demo, for the two places the demo says so. */
  #more(): string {
    const { vehicles } = this.#data;
    const tool = nextUp(this.#data, this.#desk.career);
    const things = [
      ...(tool ? [`the ${toolName(this.#data, tool)}`] : []),
      ...Object.values(vehicles).map((v) => `the ${v.name.toLowerCase()}`),
    ];
    return things.join(', ');
  }

  /** Arcade, in the demo. */
  #onlyInFull(): void {
    this.#put({
      title: 'Arcade is in the full game',
      says: 'Pick any storm and any house, with every tool in your hands. The start of Career is right here in the demo.',
      yes: app?.hasStore ? 'See the full game' : null,
      no: 'Back',
      onYes: () => app?.store(),
      onNo: () => {
        this.goHome();
      },
    });
  }

  /** The demo's career has got to its end. */
  #demoOver(): void {
    this.#atHome = true;
    this.#put({
      title: "That's the end of the demo!",
      // What they've been saving for all along, still out at the store with its signs up.
      picture: cardPicture('forSale', 'fresh', 'midday'),
      says: `Thanks for shoveling. The full game picks up right here, with your tools and your ${dollars(this.#desk.career.money)}. Next up: ${this.#more()}, and Arcade.`,
      yes: app?.hasStore ? 'See the full game' : null,
      no: 'Main screen',
      also: [
        {
          says: 'Play it again',
          does: () => {
            this.#overAgain();
          },
        },
      ],
      onYes: () => app?.store(),
      onNo: () => {
        this.goHome();
      },
    });
  }

  /** Shows only what this device can do: go full screen, and be installed (and how). */
  offers(canFill: boolean, install: 'ask' | 'share' | null): void {
    this.#settings.offers(canFill, install);
  }

  /** The controller, once the controls exist, for its button names and the test. */
  meet(pad: Pad): void {
    this.#pad = pad;
    this.#test = new PadTest(this.#root.querySelector('.bench') as HTMLElement, pad);
    this.#settings.meet(pad);
  }

  #panels(): HTMLElement[] {
    const { menu, test, lost, storms, home, board, night, alarm, tv } = this.#el;
    const { ask, chart, tuner, coop, report } = this.#el;
    return [
      // First, since there can be one up behind it.
      this.#el.lesson,
      this.#el.lessons,
      ...[menu, test, lost, storms, home, board, night, alarm, tv],
      ...[ask, chart, tuner, coop, report],
    ];
  }

  #panel(): HTMLElement | null {
    return this.#panels().find((p) => !p.hidden) ?? null;
  }

  /** The main screen's up, or something opened from it is, and there's no job under way behind it. */
  get touring(): boolean {
    return this.#front && (!this.#mode || this.#done);
  }
  #front = false;

  /** Puts one panel up and the rest away, or all of them away for the yard. */
  #show(panel: HTMLElement | null): void {
    const { tuner, home, storms, board, night, alarm, tv, lesson } = this.#el;
    this.#lesson.letGo();
    if (panel === home) this.#front = true;
    // Behind any of these is the yard they're about to be in, so that's ready by the time they've picked.
    else if (!panel || [storms, board, night, alarm, tv, lesson].includes(panel))
      this.#front = false;
    if (!tuner.hidden && panel !== tuner) this.#tuning.closed();
    for (const p of this.#panels()) {
      const behind = panel === lesson && p === this.#beneath;
      p.hidden = p !== panel && !behind;
      p.inert = behind;
    }
    // From in the store, the way on is back out of it.
    const inYard = !this.#atHome && !this.#indoors;
    const next = this.#desk.out
      ? this.#percent() > 0
        ? 'Quit this job'
        : 'Pick another job'
      : this.#next();
    this.#settings.ways({
      home: inYard,
      // In a friend's yard, what's next is up to them.
      fresh: inYard && this.#company !== 'friend' ? next : null,
      map: inYard && this.#roams,
      lead: inYard && this.#mode === 'career' && !this.#desk.out,
      pop: inYard && this.#onJob,
      back: this.#inStore
        ? 'Back to the store'
        : this.#inGarage
          ? 'Back to the garage'
          : this.#atHome
            ? 'Back'
            : 'Back to the yard',
    });
    this.#pick(null);
    this.#hooks.opened(panel !== null);
  }

  /** A key in Settings: the arrows and Enter go about it the way a controller does, and two of them turn the page. */
  #settingsKey(e: KeyboardEvent): void {
    const step =
      this.#settings.key(e.code) ??
      (
        {
          ...{ ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down' },
          ...{ Enter: 'yes', Space: 'yes' },
        } as Partial<Record<string, Nav>>
      )[e.code];
    if (!step) return;
    const { menu } = this.#el;
    const on = document.activeElement;
    // Something they've clicked or tabbed to has its own way with some of those, and the rest go on from there.
    if (on instanceof HTMLElement && menu.contains(on)) {
      const slides = on instanceof HTMLInputElement && on.type === 'range';
      if (step === 'yes' || (slides && (step === 'left' || step === 'right'))) return;
      on.blur();
      if (!this.#picked) this.#pick(on);
    }
    e.preventDefault();
    this.nav([step]);
  }

  /** What somewhere on the map goes by: in Career that's whose it is. */
  #called(id: string): string {
    const whose = this.#mode === 'career' ? whoseIs(this.#data, id) : null;
    return whose ?? goalsIn(this.#data).find((g) => g.id === id)?.name ?? '';
  }

  /** Where they are, for the map. `off` is somewhere they're asking about. */
  #here(off?: string): Here {
    const { out } = this.#desk;
    const who = this.#mode === 'career';
    const { route, house, name } = (who && out?.neighbor) || {};
    const at = route ?? house;
    return {
      ...{ ...this.#hooks.here(off), been: this.#been, who },
      job:
        at !== undefined && name !== undefined
          ? { at, name, ...(out ? marksOf(out) : { mission: false, double: false }) }
          : null,
    };
  }

  /** They know how to bring it up, so nothing has to say so this frame. */
  #mapped = false;

  /** The map, up or away. There's only one with a car to go places in. */
  #toggleMap(): void {
    const { chart } = this.#el;
    this.#mapped = true;
    if (!chart.hidden) this.#leave();
    else if (this.#roams && !this.#panel() && !this.#indoors) {
      const first = this.#map.draw(this.#here());
      this.#show(chart);
      if (this.#using === 'pad') this.#pick(first);
    }
  }

  /** Live tuning's sliders, up or away, while it's switched on. */
  #toggleTuner(): void {
    const { tuner } = this.#el;
    if (!tuner.hidden) this.#leave();
    else if (this.#tuning.on && !this.#panel()) {
      this.#show(tuner);
      const first = this.#tuning.opened();
      if (this.#using === 'pad') this.#pick(first);
    }
  }

  /**
   * They've something to report: the panel for it, over whatever's up. The picture and the rest are taken before
   * it shows. While a controller's being tested its buttons are only for that.
   */
  report(): void {
    const { report, test, lost, lesson } = this.#el;
    const panel = this.#panel();
    if (panel === report || panel === test || panel === lost || panel === lesson)
      this.#reports.forget();
    else if (this.#reports.press()) {
      this.#under = panel;
      this.#underPick = this.#picked;
      this.#show(report);
      this.#pick(this.#reports.opened());
    }
  }

  /** What the words over the yard say right now, for a report. */
  words(): string[] {
    const { hint, toast, menu } = this.#el;
    const up = [hint.querySelector('span') as HTMLElement, toast].filter(
      (el) => (el === toast ? el : hint).classList.contains('on') && menu.hidden,
    );
    return [
      ...this.#now.flatMap((l) => (l ? [`${l.press}: ${l.does}`] : [])),
      ...up.map((el) => el.textContent),
    ];
  }

  /** Whatever's been tuned from away, right now. */
  loadTuning(): void {
    void this.#tuning.load();
  }

  /** Everywhere they've been to, the way they're playing. */
  get #been(): readonly string[] {
    return this.#mode === 'career' ? this.#desk.career.been : this.#saved.been;
  }

  /** They've got to somewhere, so from now on it can be picked. `tell`: they drove, so it's worth a word. */
  reached(id: string, tell: boolean): void {
    if (this.#been.includes(id)) return;
    if (this.#mode === 'career') this.#desk.went(id);
    else {
      this.#saved.been.push(id);
      this.#save();
    }
    const name = this.#called(id);
    if (tell && name) this.#toast(`${name}: on your map now`);
  }

  /** Two players have a yard between them now, or it's theirs alone again. */
  company(role: 'host' | 'friend' | null): void {
    this.#company = role;
    this.#root.classList.toggle('company', role !== null);
    this.#root.classList.toggle('visiting', role === 'friend');
  }

  /** Off to pick the snow for a yard that a friend can come to. */
  share(): void {
    this.#askStorm(true);
  }

  /** The panel for two players, over whatever's there. */
  friends(): void {
    this.#show(this.#el.coop);
    this.#pick(this.#coop.opened());
  }

  /** Into a friend's yard, whatever they were doing. */
  visit(): void {
    this.company('friend');
    this.#mode = 'arcade';
    this.#shown = '';
    this.#said = 0;
    this.#job = null;
    this.#desk.drop();
    this.closeFinish();
    this.#atHome = false;
    if (this.#inStore) {
      this.#inStore = null;
      this.#root.classList.remove('in-store');
      this.#store.close();
    }
    this.#shutGarage();
    // Halfway through reporting something, they get to finish.
    if (this.#el.report.hidden) this.#show(null);
    else this.#under = null;
  }

  /** Out of it again, with no yard of their own. `why`: they're to be told why on the way. */
  home(why: boolean): void {
    // They never got in, so whatever they were doing is still there. The panel says why.
    if (this.#company !== 'friend') return;
    this.company(null);
    this.#mode = null;
    this.closeFinish();
    this.goHome();
    if (why) this.friends();
  }

  /** Before they go off and play something else, whoever's shoveling with them has to be left. */
  #byThemself(mode: Mode, then: () => void): void {
    const role = this.#company;
    // A host's next storm comes down on both of them.
    if (!role || (role === 'host' && mode === 'arcade')) {
      then();
      return;
    }
    const host = role === 'host';
    this.#put({
      title: host ? 'Close your yard?' : "Leave your friend's yard?",
      says: host
        ? 'Your yard has room for two right now. If a friend is in it, it ends for them as well.'
        : 'It stays just as it is, and their code lets you back in.',
      yes: host ? 'Close it' : 'Leave',
      no: 'Stay',
      onYes: () => {
        this.#hooks.part();
        then();
      },
      onNo: () => {
        this.#stay();
      },
    });
  }

  /** The main screen, where they pick how to play. */
  goHome(): void {
    this.#atHome = true;
    this.#sharing = false;
    const { day, money } = this.#desk.career;
    const where = this.#desk.over ? 'Demo finished' : `Day ${String(day)}`;
    this.#main.career(
      this.#desk.fresh ? null : `${where}, ${dollars(money)} saved`,
      this.#desk.shut,
    );
    this.#show(this.#el.home);
    // So the pictures on its cards are in by the time it's opened.
    this.#board.draw(this.#desk);
    const yard = !this.#mode ? 'none' : this.#done ? 'done' : 'working';
    this.#pick(this.#main.ready(this.#saved.mode, yard));
  }

  /** Out of a panel, to wherever it was opened from. */
  #leave(): void {
    if (!this.#el.report.hidden) {
      const { tuner } = this.#el;
      this.#show(this.#under);
      if (this.#under === tuner) this.#pick(this.#tuning.opened());
      else if (this.#under) this.#pick(this.#underPick);
      this.#under = this.#underPick = null;
    } else if (!this.#el.lessons.hidden) {
      const from = this.#lessonsFrom;
      this.#show(from);
      this.#pick(null);
    } else if (!this.#el.ask.hidden) this.#ask.no();
    else if (this.#choosing) this.#drive();
    else if (this.#indoors) this.#show(null);
    else if (this.#atHome && this.#el.home.hidden) this.goHome();
    else this.#stay();
  }

  /** From the main screen back to the job under way, if there is one. */
  #stay(): void {
    if (this.#indoors) {
      this.#show(null);
      return;
    }
    if (!this.#mode) return;
    this.#atHome = false;
    this.#show(null);
  }

  /** They've picked, so into the yard. */
  #play(mode: Mode): void {
    this.#sharing = false;
    this.#mode = this.#saved.mode = mode;
    this.#save();
    this.#shown = '';
    this.#said = 0;
    this.#told = null;
    this.#lookS = 0;
    this.#job = null;
    // Whatever else they were out on, they've left it, and it's still waiting.
    this.#desk.drop();
    this.closeFinish();
    this.#shutGarage();
    this.#stay();
  }

  /** What they've used up puts this on the clipboard. It only costs anything on a job in Career. */
  readonly bill = (): string => {
    if (!this.#desk.out) return '';
    const { melt = 0, gas = 0 } = this.#desk.spent;
    if (!melt && !gas) return '';
    return `${melt && gas ? 'Melt and gas' : melt ? 'Ice melt' : 'Gas'} -${dollars(melt + gas)}`;
  };

  /** How much of the job they're out on is done, as they'd be paid for it (whole percent). */
  #percent(): number {
    return Math.round(this.#said * 100);
  }

  /**
   * Career between jobs, with the yard on the first card lying behind it. That's laid once the board is
   * up, since it holds the page a moment, and then it's ready to walk into.
   */
  #openBoard(): void {
    this.#desk.drop();
    this.#desk.catchUp();
    this.#shutGarage();
    this.#chapter.hide();
    this.#turnPage(0);
    this.#saved.mode = 'career';
    this.#save();
    this.closeFinish();
    if (this.#desk.over) {
      this.#demoOver();
      return;
    }
    // An Arcade yard keeps its own light, and can still be gone back to.
    if (this.#mode !== 'arcade') {
      this.#mode = null;
      this.#hooks.hour(hourOf(this.#data, this.#desk.career));
    }
    this.#atHome = true;
    // That's on before there's any looking at who's called.
    if (this.#alarmDue() || this.#watchTv()) return;
    const ready = this.#board.draw(this.#desk);
    this.#show(this.#el.board);
    this.#pick(ready);
    const [first] = this.#desk.offers();
    if (!this.#mode) this.#layFor(first, this.#el.board);
    this.#teach({ at: 'board' }, this.#el.board);
  }

  /**
   * The card about something new, over whatever's up (`beneath`), if there is one for where they are. Returns which it was.
   * Whatever's behind it waits, and is just as it was once it's been read.
   */
  #teach(moment: Moment, beneath: HTMLElement | null = null): string | null {
    const due = this.#desk.lesson(moment);
    if (!due) return null;
    const picked = this.#picked;
    this.#beneath = beneath;
    this.#lesson.put(due, this.#desk.career, (answer) => {
      this.#desk.read(due.card.id, moment.at);
      if (answer === 'skip') this.#desk.skipLessons();
      this.#show(beneath);
      this.#pick(picked);
      if (answer === 'skip') this.#toast("No more lessons. They're in Settings if you want one", 3);
    });
    this.#show(this.#el.lesson);
    this.#lesson.front();
    return due.card.when;
  }

  /** The lessons they've had, over Settings or the board. */
  #openLessons(): void {
    this.#lessons.draw(this.#desk.career);
    this.#show(this.#el.lessons);
  }

  /** They'd rather not have whatever the game's telling them. A step goes small, or comes back, and a hint goes away. */
  #wave(behind: boolean): void {
    if (this.#coachView.up) this.#coach.shrink();
    else if (!behind) this.#hints.dismiss();
  }

  /** They've had a moment in the yard they've come to: the card about it, or a word from whoever's it is. */
  #lookedRound(): void {
    const { out } = this.#desk;
    const about = out && this.#mode === 'career' ? this.#teach({ at: 'yard', out }) : null;
    // What they're there for still wants saying, once they've put the card away.
    if (about !== null && out?.mission) {
      this.#lookS = AGAIN_S;
      return;
    }
    // One about the snow has said it already.
    if (this.#told && about !== 'storm') {
      const { forS } = this.#data.career.weather.told;
      this.#toast(`“${this.#told}”`, out?.mission ? ASKS_S : forS);
      this.#el.toast.classList.add('said');
    }
    this.#told = null;
  }

  /** They've walked in off the parking lot, or up their own driveway. */
  walkIn(to: Inside): void {
    if (to === 'store') this.#goIn('lot');
    else this.#goHomeFor('lot');
  }

  /** They're indoors somewhere, so the yard waits. */
  get #indoors(): boolean {
    return this.#inStore !== null || this.#inGarage !== null;
  }

  /** They're out on a job in Career that takes tools, so there might be one they've left at home. */
  get #onJob(): boolean {
    const { out, career } = this.#desk;
    return (
      this.#mode === 'career' &&
      !!out &&
      !out.neighbor.route &&
      !this.#done &&
      career.tools.length > 1
    );
  }

  /** On their feet in the garage, one way or another. */
  #goHomeFor(came: Came): void {
    const { worked } = this.#desk.career;
    // They were quicker than the yard was.
    if (came === 'up') this.#laying?.();
    if (came === 'up' && (this.#alarmDue() || this.#watchTv())) return;
    this.#inGarage = came;
    this.#atHome = false;
    this.#root.classList.add('in-store');
    this.#garage.open(came);
    this.#hooks.garage(came === 'lot' ? 'in' : came === 'up' && !worked.length ? 'wake' : 'pop');
    this.#lookS = this.#desk.lesson({ at: 'garage' }) ? this.#data.lessons.lookS : 0;
    this.#show(null);
  }

  /** Puts the garage's words away. What's drawn is up to whatever comes next. */
  #shutGarage(): void {
    if (!this.#inGarage) return;
    this.#inGarage = null;
    this.#root.classList.remove('in-store');
    this.#garage.close();
  }

  /** Off to the job or back to it. On foot they come out onto the driveway, wherever it is they're going. */
  leaveGarage(onFoot: boolean): void {
    const came = this.#inGarage;
    if (!came) return;
    this.#shutGarage();
    this.#lookS = came === 'packing' || came === 'job' ? this.#data.career.weather.told.afterS : 0;
    if (came === 'up') this.#play('career');
    if (onFoot || came === 'up' || came === 'lot') this.#hooks.garage('out');
    else this.#setOff();
  }

  /**
   * Off to the job from home. The first time that's a drive, and there's no way round it. Once they've been there, it's up to
   * them, with the way there on the map to look at.
   */
  #setOff(): void {
    const { out, career } = this.#desk;
    const { route, house, name } = out?.neighbor ?? {};
    const to = route ?? house;
    if (to === undefined || name === undefined || !career.been.includes(to)) {
      this.#drive();
      return;
    }
    this.#choosing = true;
    this.#atHome = false;
    const drive = this.#map.draw(this.#here(), name, {
      id: to,
      first: 'drive',
      drive: () => {
        this.#drive();
      },
      skip: () => {
        this.#choosing = false;
        this.#hooks.garage('there');
        this.#show(null);
      },
    });
    this.#show(this.#el.chart);
    this.#pick(this.#using === 'pad' || this.#using === 'keys' ? drive : null);
  }
  /** The map's up for them to say whether they'll drive. */
  #choosing = false;

  /** At the wheel, in the driveway. */
  #drive(): void {
    this.#choosing = false;
    this.#hooks.garage('off');
    this.#show(null);
  }

  /** One frame of whatever's being said about a chapter. Everything else is out of its way for as long as it's up. */
  #turnPage(dt: number): void {
    this.#chapter.update(Math.min(dt, HITCH_S));
    this.#root.classList.toggle('ending', this.#chapter.on);
  }

  /** One frame in the garage, with what they're looking at. `dt` is 0 while it waits behind a menu. */
  tidying(at: Sight | null, press: boolean, dt: number): void {
    // Nothing goes by in here as far as the yard's concerned, but that does.
    this.#turnPage(dt);
    const [yes, leave] = this.#presses();
    const swap = this.#using === 'touch' ? '' : capFor(this.#name('source'));
    // With it out the arrows go up and down it, and what leaves puts it away. On a controller the button for their tools
    // brings it out, since the clipboard's is one of those arrows.
    const slide =
      this.#using === 'touch'
        ? ''
        : this.#using === 'pad'
          ? this.#garage.out
            ? leave
            : capFor(this.#name('swap'))
          : this.#name('board');
    this.#garage.update(at, { press: yes, leave, swap, slide }, this.#using, dt);
    if (press && dt > 0) this.#garage.press();
    // They get to see where they are first.
    if (this.#lookS > 0 && dt > 0 && this.#inGarage) {
      this.#lookS -= dt;
      if (this.#lookS <= 0) this.#teach({ at: 'garage' });
    }
  }

  /** The drawer with their tools in it, for a key or a controller. */
  slideDrawer(): void {
    this.#garage.slide();
  }

  /** That's out, so a controller's picking from it, and only walks with the stick. */
  get drawerOut(): boolean {
    return this.#inGarage !== null && this.#garage.out;
  }

  /** The other one of what they've got to drive, for a key or a controller. */
  swapRide(): void {
    this.#garage.swap();
  }

  /**
   * They've got in this out in the street, so it's what they're taking from now on. Returns whether that changed anything.
   */
  tookOver(is: RideId): boolean {
    const { career } = this.#desk;
    if (this.#mode !== 'career' || is === drives(this.#data, career)) return false;
    const left = this.#desk.ride(is);
    if (left.length) this.#toast(leftBehind(this.#data, is, left));
    return true;
  }

  /** What the step that's up is about, when that's out in the world and not a button. */
  get seeks(): Seeks | null {
    return this.#seeks;
  }
  #seeks: Seeks | null = null;
  /** Where that is on the screen. */
  seekAt: Out | null = null;

  /** What's pinned to the board in the garage: a note for everybody who's waiting. */
  get notes(): readonly Note[] {
    const { career } = this.#desk;
    if (this.#noted !== career) {
      this.#noted = career;
      this.#notes = notesFor(this.#data, this.#desk.offers());
    }
    return this.#notes;
  }
  #noted: Career | null = null;
  #notes: readonly Note[] = [];

  /** What the job they're loading for still needs, and what they'd have with them now. */
  get wanted(): ToolId[] {
    return this.#garage.wanted;
  }
  get along(): ToolId[] {
    return this.#garage.along;
  }

  /** What says yes indoors, and what leaves, on whatever they're using. Nothing on glass. */
  #presses(): [yes: string, leave: string] {
    const pad = this.#using === 'pad' && this.#pad;
    if (pad)
      return [
        capFor(buttonName(pad.brand, yesButton(pad.brand))),
        capFor(buttonName(pad.brand, noButton(pad.brand))),
      ];
    return this.#using === 'keys' ? [KEY_NAMES.grab, 'Esc'] : ['', ''];
  }

  /** In through the store's door. */
  #goIn(from: 'board' | 'lot'): void {
    this.#inStore = from;
    this.#bought = '';
    this.#root.classList.add('in-store');
    this.#store.open(
      this.#mode === 'arcade' && from === 'lot',
      this.#mode !== 'arcade' && ridesFor(this.#data, this.#desk.career).length > 0,
      this.#tools.some(isToy),
    );
    this.#hooks.store(true);
    this.#show(null);
  }

  /**
   * Out by the front doors, on their own two feet. With no job to get back to that's the lot, and whatever's
   * for sale on it. The button marked Leave still goes straight back to the board.
   */
  walkOut(): void {
    if (this.#inStore !== 'board') {
      this.leaveStore();
      return;
    }
    this.#inStore = null;
    this.#root.classList.remove('in-store');
    this.#store.close();
    this.#play('career');
    this.#hooks.headFor(null);
    this.#hooks.toLot(this.#desk.dayOff());
    const [ride] = ridesFor(this.#data, this.#desk.career);
    if (this.#bought) this.#toast(this.#bought);
    else if (ride) this.#toast("What's that out by the road?");
    else {
      const gear = gearWanted(this.#data, this.#desk.career);
      if (gear) this.#toast(`There's a ${FITTED[gear]} for sale at the Plowed Inn`);
    }
  }

  /** Something with a sign on it, close up: what's asked for it, and whether they can. */
  #forSale(ride: VehicleId): void {
    const price = priceOf(this.#data, this.#desk.career, ride);
    this.#offer({ ...this.#data.vehicles[ride], price }, () => {
      if (!this.#desk.buyRide(ride)) return;
      this.#hooks.bought();
      this.#hooks.boughtRide(ride);
      this.#toast("It's yours! Hop in");
    });
  }

  /** Something for the front of a truck, which they need to have first. */
  #gearForSale(what: Fitted): void {
    const { sale } = this.#data[what];
    if (gearWanted(this.#data, this.#desk.career) !== what) {
      this.#offer({ ...sale, says: `${sale.says} You need a truck to put it on first.` }, null);
      return;
    }
    this.#offer(sale, () => {
      if (!this.#desk.buyGear(what)) return;
      this.#hooks.bought();
      this.#hooks.boughtGear(what);
      const call = gearCall(this.#data, this.#desk.career, what);
      const work = call ? ` ${call.who} ${call.today ? 'called' : 'wants you in the morning'}` : '';
      const where = what === 'plow' ? "It's on your truck!" : "It's yours! He'll bring it around.";
      this.#toast(`${where}${work}`, 2.4);
    });
  }

  /** What one of the mill guys has in his trunk. It stays up till they've got all they want. */
  #trunk(toy: ToyId, got = 0): void {
    const again = got > 0;
    const { money, stash } = this.#desk.career;
    const ware = this.#data.career.shop.find((w) => w.tool === toy);
    if (!ware) return;
    const { price } = ware;
    const has = stash[toy] ?? 0;
    const { name } = this.#data.toys[toy];
    const sizes = bunches(ware, money);
    const most = sizes.at(-1);
    const buy = (n: number): void => {
      if (!this.#desk.stockUp(toy, n, 'trunk')) return;
      this.#hooks.bought(toy);
      this.#trunk(toy, n);
    };
    const back = (): void => {
      this.#show(null);
      if (again) this.#toast(`${some(this.#data, toy, has)} in your coat pocket`);
    };
    this.#put({
      title: `${name}, ${dollars(price)} each`,
      says: `${most ? (again ? 'Any more?' : "You didn't get these from me.") : "No money, no bang. I'm here every night."} You have ${dollars(money)}${has ? `, and ${some(this.#data, toy, has)}` : ''}.`,
      yes: most ? `${String(most)} for ${dollars(most * price)}` : null,
      no: again ? 'I\u2019m good' : 'Not tonight',
      onYes: () => {
        buy(most ?? 0);
      },
      onNo: back,
      also: sizes.slice(0, -1).map((n) => ({
        says: `${String(n)} for ${dollars(n * price)}`,
        does: () => {
          buy(n);
        },
      })),
    });
    // The same again is a press away, and never more than that by mistake.
    const same = [...this.#el.ask.querySelectorAll('button')].find((b) =>
      b.textContent.startsWith(`${String(got)} for `),
    );
    if (again && most) this.#pick(same ?? this.#el.ask.querySelector('.yes'));
  }

  /** What's asked for something, and whether they can. Without `buy` they can't yet, whatever they have. */
  #offer(
    { name, says, price }: { name: string; says: string; price: number },
    buy: (() => void) | null,
  ): void {
    const { money } = this.#desk.career;
    const short = price - money;
    const back = (): void => {
      this.#show(null);
    };
    this.#put({
      title: `${name}, ${dollars(price)}`,
      says:
        short > 0
          ? `${says} You have ${dollars(money)}, so that's ${dollars(short)} more to go.`
          : `${says} You have ${dollars(money)}.`,
      yes: short > 0 || !buy ? null : `Buy it for ${dollars(price)}`,
      no: short > 0 ? 'Keep saving' : 'Not today',
      onYes: () => {
        back();
        buy?.();
      },
      onNo: back,
    });
  }

  /** They've got into something. In Arcade it's out front from now on. */
  drove(ride: RideId): void {
    if (this.#mode !== 'arcade' || this.#saved.driven[0] === ride) return;
    this.#saved.driven = [ride, ...this.#saved.driven.filter((r) => r !== ride)];
    this.#save();
  }

  /** Out again, the way they came: to the board, with whatever they bought in their hands for the next job, or the lot. */
  leaveStore(): void {
    const from = this.#inStore;
    if (!from) return;
    this.#inStore = null;
    this.#root.classList.remove('in-store');
    this.#store.close();
    this.#hooks.store(false);
    if (from === 'lot') {
      if (this.#bought) this.#toast(this.#bought);
      return;
    }
    this.#openBoard();
    if (this.#bought) this.#board.tell(this.#bought);
  }

  /** What's still on the store's wall. */
  get forSale(): WareId[] {
    return this.#store.left;
  }

  /** One frame in the store, with what they're looking at. `dt` is 0 while it waits behind a menu. */
  shopping(at: WareId | null, buy: boolean, dt: number): void {
    const [yes, leave] = this.#presses();
    const more = this.#using === 'pad' ? '\u25c0 \u25b6' : this.#using === 'keys' ? 'Q' : '';
    this.#store.update(at, { buy: yes, leave, more }, dt);
    if (buy && dt > 0) this.#store.buy();
  }

  /** More of them at a time, or fewer, of what they're looking at, if it's sold by the piece. */
  howMany(by: 1 | -1): void {
    this.#store.howMany(by, this.#using === 'keys');
  }

  #sayNext(): void {
    const { career: now, out } = this.#desk;
    // Nobody's indoors but in Career, and that can be before they've been out on a job.
    const career = this.#mode === 'career' || this.#indoors;
    for (const line of [this.#nextLine, this.#nextHere]) line.update(career ? now : null, out);
  }

  /** How the job they're on is marked, for the clipboard. */
  get marks(): Marks | null {
    const { out } = this.#desk;
    return this.#mode === 'career' && out ? marksOf(out) : null;
  }

  /** What's next in Career, for the top of the clipboard. */
  get nextUp(): NextUp | null {
    return this.#nextLine.says;
  }

  #put(q: Question): void {
    const no = this.#ask.put(q);
    this.#show(this.#el.ask);
    this.#pick(no);
  }

  /** Packing up early. */
  #quit(): void {
    const { out } = this.#desk;
    const percent = this.#percent();
    // Nothing done yet is nothing lost, so that neighbor just waits.
    if (!out || percent === 0) {
      this.#openBoard();
      return;
    }
    const pay = dollars(payFor(this.#data, out, percent));
    if (this.#ready) {
      this.#put({
        title: 'Sign for it first?',
        says: `Everything's checked off. Sign the clipboard to get ${out.off || out.back ? payWords(this.#data, out) : `the full ${dollars(out.pays)}`}.`,
        yes: 'Sign it',
        no: 'Not yet',
        onYes: () => {
          this.#atHome = false;
          this.#show(null);
          // The one they came for, even from behind the wheel or out of somebody else's yard.
          if (this.#job) this.#hooks.signFor(this.#job);
        },
        onNo: () => {
          this.#atHome = false;
          this.#show(null);
        },
      });
      return;
    }
    const { whole, route, name } = out.neighbor;
    this.#put({
      title: 'Quit this job?',
      says: whole
        ? `You're ${String(percent)}% of the way through. It's all or nothing, this one: ${dollars(out.pays)} once it's open, and by morning the wind will have filled it in.`
        : `You've done ${String(percent)}% of it. Finish and ${out.off || out.back ? `it's ${payWords(this.#data, out)}` : `it pays ${dollars(out.pays)}${whyDouble(this.#data, out) && `, ${whyDouble(this.#data, out)}`}`}. Leave now and you get ${pay}, and ${out.story ? 'the mission comes back tomorrow' : `${inWords(name)} won't need you again today`}.`,
      yes: whole ? 'Quit' : `Quit for ${pay}`,
      no: route ? 'Keep going' : 'Keep shoveling',
      onYes: () => {
        this.#desk.paid(percent);
        this.#openBoard();
      },
      onNo: () => {
        this.#atHome = false;
        this.#show(null);
      },
    });
  }

  #bed(): void {
    const left = this.#desk.offers().length;
    if (!left) {
      this.#sleep();
      return;
    }
    this.#put({
      title: 'Call it a day?',
      says: `${left > 1 ? `${String(left)} neighbors are` : 'One neighbor is'} still waiting. Sleep now and you miss ${left > 1 ? 'those jobs' : 'that job'}, and start fresh tomorrow.`,
      yes: 'Go to sleep',
      no: 'Stay up',
      onYes: () => {
        this.#sleep();
      },
      onNo: () => {
        this.#openBoard();
      },
    });
  }

  #sleep(): void {
    this.#mode = null;
    this.#atHome = true;
    const wake = this.#night.draw(this.#desk);
    this.#show(this.#el.night);
    this.#pick(wake);
    // Tomorrow's snow comes down behind the dark, and its pictures load.
    this.#board.draw(this.#desk);
    const [first] = this.#desk.offers();
    this.#layFor(first, this.#el.night);
  }

  /**
   * Lays a neighbor's yard behind a panel, once that's been drawn and if it's still up. They're at home till they set off,
   * so it's the garage they see.
   */
  #layFor(offer: Offer | undefined, panel: HTMLElement): void {
    const lay = (): void => {
      if (this.#laying !== lay) return;
      this.#laying = null;
      this.#hooks.day(offer ? this.#desk.job(offer) : this.#desk.dayOff());
      const { night, alarm } = this.#el;
      this.#hooks.garage(panel === night || panel === alarm ? 'wake' : 'pop');
    };
    this.#laying = lay;
    setTimeout(() => {
      if (!panel.hidden) lay();
      else if (this.#laying === lay) this.#laying = null;
    }, 80);
  }
  /** That, while it's still to be done. */
  #laying: (() => void) | null = null;

  /** Straight into a yard in Arcade, for a link that starts there. What they've picked for themselves is left as it was. */
  start(morning: Morning): void {
    this.#play('arcade');
    this.#hooks.arcade(morning);
  }

  /** They've been through this once since the page was opened, and it's still the same morning. */
  #risen = false;

  /** The very start of Career: in bed, just before six. */
  open(): void {
    this.#desk.catchUp();
    if (!this.#desk.fresh) {
      this.#openBoard();
      return;
    }
    this.#saved.mode = 'career';
    this.#save();
    this.closeFinish();
    this.#mode = null;
    this.#inBed(null);
    // Their first job's yard is laid while it's dark.
    this.#layFor(this.#desk.offers()[0], this.#el.alarm);
  }

  #inBed(starting: Starting | null): void {
    this.#starting = starting;
    this.#atHome = true;
    this.#root.classList.remove('dawn', 'rising');
    // What's on the phone is too small to read from the pillow, so that's up here as well.
    const text = this.#el.alarm.querySelector('.text') as HTMLElement;
    text.hidden = !starting;
    const { from = '', text: says = '' } = starting ?? {};
    (text.firstElementChild as HTMLElement).textContent = from;
    (text.lastElementChild as HTMLElement).textContent = says;
    this.#show(this.#el.alarm);
    this.#hooks.alarm(starting);
  }
  /** The chapter they're waking up to the start of, if it isn't the first. */
  #starting: Starting | null = null;

  /** In bed again just before six, if that's how this morning goes and they haven't been up yet. Returns whether it is. */
  #alarmDue(): boolean {
    const { alarm, night } = this.#el;
    const { starting } = this.#desk;
    if (!starting) return false;
    if (this.#panel() === alarm) return true;
    const slept = this.#panel() === night;
    this.#inBed(starting);
    // From anywhere but bed, what's behind it still has to be got ready.
    if (!slept && !this.#mode) this.#layFor(this.#desk.offers()[0], alarm);
    return true;
  }

  #shutOff(): void {
    if (this.#root.classList.contains('rising')) return;
    this.#root.classList.add('rising');
    this.#hooks.alarmOff();
    if (this.#starting) this.#desk.begun();
  }

  /** Up and out to the garage, for the first time in a chapter. */
  rise(): void {
    const starting = this.#starting;
    this.#starting = null;
    if (!starting) this.#risen = true;
    this.#goHomeFor('up');
    if (starting) this.#chapter.opens(starting);
    else this.#garage.tell(this.#data.opening.says);
    this.#root.classList.replace('rising', 'dawn');
  }

  /** Straight to the board, for a link that starts on some morning or other. */
  morning(): void {
    this.#openBoard();
  }

  /** Straight to the first thing in the morning, for a link that starts there. */
  wake(): void {
    this.#openBoard();
    this.#goHomeFor('up');
  }

  /** On the couch with the weather on, if there's something on this morning that they haven't seen. Returns whether there is. */
  #watchTv(): boolean {
    const { tv, night } = this.#el;
    const on = this.#desk.onTv;
    if (!on) return false;
    if (this.#panel() === tv) return true;
    const slept = this.#panel() === night;
    this.#atHome = true;
    this.#root.classList.remove('dawn', 'rising');
    this.caption('');
    this.#show(tv);
    this.#hooks.tv(on.ready);
    // From anywhere but bed, what's behind it still has to be got ready.
    if (!slept && !this.#mode) this.#layFor(this.#desk.offers()[0], tv);
    return true;
  }

  /** What's being said, under the picture. */
  caption(says: string): void {
    const el = this.#el.tv.firstElementChild as HTMLElement;
    if (el.textContent !== says) el.textContent = says;
  }

  /** It's off: because they `skipped` the rest, or because that's all there was. It goes dark, and then it's the garage. */
  tvOver(skipped: boolean): void {
    if (this.#root.classList.contains('rising')) return;
    this.#desk.watched(skipped);
    this.#root.classList.add('rising');
    if (skipped) this.#hooks.tvOff();
  }

  /** Up off the couch and out to the garage. */
  toWork(): void {
    this.#goHomeFor('up');
    this.#root.classList.replace('rising', 'dawn');
  }

  #overAgain(): void {
    const { day, money } = this.#desk.career;
    this.#put({
      title: 'Start Career over?',
      says: `You're on day ${String(day)} with ${dollars(money)} saved. Starting over goes back to the first morning with nothing${this.#desk.over ? ', and the full game would pick up from there instead' : ''}.`,
      yes: 'Start over',
      no: this.#desk.over ? 'Keep it' : 'Keep going',
      onYes: () => {
        this.#desk.startOver();
        // It's all new again, down to what the buttons do.
        this.#saved.hints.length = 0;
        for (const label of Object.keys(this.#saved.labels))
          Reflect.deleteProperty(this.#saved.labels, label);
        this.#save();
        this.#risen = false;
        this.open();
      },
      onNo: () => {
        this.#openBoard();
      },
    });
  }

  /** Asks what fell overnight. */
  #askStorm(sharing = false): void {
    this.#sharing = sharing;
    this.#storms.together = sharing || this.#company === 'host';
    this.#show(this.#el.storms);
    // The one they had last is ready to go again.
    this.#pick(this.#storms.ready(this.#saved.storm));
  }

  /** What's next: another storm in Arcade, and the board in Career, paid for what they've done. */
  #again(): void {
    if (this.#company === 'friend') this.#toast('Your friend picks what falls next');
    else if (this.#mode === 'arcade') this.#askStorm();
    else if (this.#mode === 'career') this.#quit();
    else this.goHome();
  }

  /** The controller they were playing with has gone. A menu that's already up says enough. */
  lost(): void {
    if (!this.#panel()) this.#show(this.#el.lost);
  }

  #pick(el: HTMLElement | null): void {
    this.#picked?.classList.remove('picked');
    this.#picked = el;
    el?.classList.add('picked');
    el?.scrollIntoView({ block: 'nearest' });
  }

  /**
   * Steps made with a controller: through a panel if one's up, and otherwise only to open one. `down` is whether its yes or
   * its no still is.
   */
  nav(steps: readonly Nav[], down = false): void {
    if (this.#nodding && !down) this.#lesson.letGo();
    this.#nodding = down;
    for (const step of steps) {
      const panel = this.#panel();
      if (step === 'map') {
        if (!panel || panel === this.#el.chart) this.#toggleMap();
        continue;
      }
      if (panel === this.#el.menu) {
        const to = this.#settings.step(this.#picked, step);
        if (to) this.#pick(to);
        if (to || step === 'back' || step === 'on') continue;
      } else if (step === 'back' || step === 'on') continue;
      if (panel === this.#el.alarm) {
        this.#shutOff();
        continue;
      }
      if (panel === this.#el.tv) {
        if (step === 'yes' || step === 'no') this.tvOver(true);
        continue;
      }
      if (panel === this.#el.lesson) {
        if (step === 'yes' || step === 'no') this.#lesson.press(step === 'yes' ? 'read' : 'skip');
        continue;
      }
      if (!panel) {
        if (step === 'menu') {
          this.#show(this.#el.menu);
          // What they most likely came for, when there's nothing else to do out here.
          this.#pick(this.#settings.leads);
        } else if (this.#inStore) {
          if (step === 'yes') this.#store.buy();
          else if (step === 'no') this.leaveStore();
          else if (step === 'left' || step === 'right') this.howMany(step === 'left' ? -1 : 1);
        } else if (this.#inGarage) {
          const { out } = this.#garage;
          if (out && (step === 'up' || step === 'down')) this.#garage.step(step === 'up' ? -1 : 1);
          else if (out && step === 'yes') this.#garage.pull();
          else if (out && step === 'no') this.#garage.slide(false);
          else if (step === 'yes') this.#garage.press();
          else if (step === 'no') this.#garage.leave();
          // At the wheel that button slides the back out.
        } else if (this.asking) this.#answer(step);
        else if (step === this.#spare('no')) this.#wave(false);
        continue;
      }
      if (panel === this.#el.lost) return;
      const testing = panel === this.#el.test;
      const all = [...panel.querySelectorAll<HTMLElement>('input, button')].filter(
        (el) => !el.closest('[hidden]') && el.tabIndex >= 0,
      );
      const at = this.#picked ? all.indexOf(this.#picked) : -1;
      if (panel === this.#el.chart && /^(up|down|left|right)$/.test(step)) {
        this.#pick(this.#map.step(this.#picked, step as 'up'));
      } else if (panel === this.#el.storms && /^(up|down|left|right)$/.test(step)) {
        this.#pick(this.#storms.step(this.#picked, step as 'up'));
      } else if (step === 'up' || step === 'down') {
        const next = at < 0 ? 0 : at + (step === 'down' ? 1 : -1);
        this.#pick(all[Math.max(0, Math.min(all.length - 1, next))] ?? null);
      } else if (step === 'yes') {
        // With nothing picked yet, it shows them where they are first.
        if (at < 0) this.#pick(all[0] ?? null);
        else this.#picked?.click();
      } else if (step === 'left' || step === 'right') {
        const el = this.#picked;
        if (el instanceof HTMLInputElement && el.type === 'range') {
          const by = Number(el.dataset['by'] ?? 0.1);
          el.value = String(Number(el.value) + (step === 'right' ? by : -by));
          el.dispatchEvent(new Event('input'));
        } else this.#pick(all[at + (step === 'right' ? 1 : -1)] ?? el);
      } else if (step === 'menu' && panel === this.#el.home) this.#show(this.#el.menu);
      else if (!testing) {
        // In the test, every button is there to be pressed, so only Done leaves.
        this.#leave();
      }
    }
  }

  /** One of those is down on a controller. */
  #nodding = false;

  /** Whether the card at the end of a job is waiting for an answer, with the yard still going on behind it. */
  get asking(): boolean {
    return !this.#el.finish.hidden && !this.#panel() && !this.#indoors;
  }

  /** The card's buttons, and the one that's the usual way on: to carry on in Arcade, and to the board once they're paid. */
  #answers(): { all: HTMLElement[]; usual: HTMLElement } {
    const { finish } = this.#el;
    const [on, again] = [...finish.querySelectorAll<HTMLElement>('.acts button')] as [
      HTMLElement,
      HTMLElement,
    ];
    // What comes next in a friend's yard is up to them.
    if (this.#company === 'friend') return { all: [on], usual: on };
    return { all: [on, again], usual: this.#paid ? again : on };
  }

  /** A controller at the finish card: along its buttons, yes for the one that's picked, and no to just carry on. */
  #answer(step: Nav): void {
    const { all, usual } = this.#answers();
    if (step === 'no') this.closeFinish();
    else if (step === 'yes') (all.find((el) => el === this.#picked) ?? usual).click();
    else this.#pick(all.at(step === 'left' || step === 'up' ? 0 : -1) ?? usual);
  }

  /** What to press for something, on whatever they're using. */
  #name(action: Exclude<PadAction, 'menu'>): string {
    if (this.#using === 'pad' && this.#pad) {
      const [first] = this.#pad.binds()[action];
      return first === undefined ? NONE : buttonName(this.#pad.brand, first);
    }
    return KEY_NAMES[action];
  }

  /** The button on a controller that brings up the menu. */
  get #menuName(): string {
    const first = this.#pad?.binds().menu[0];
    return first === undefined || !this.#pad ? '' : buttonName(this.#pad.brand, first);
  }

  /** The button on a controller that goes through what the GPS shows, if it hasn't been given something else to do. */
  #gpsName(): string {
    const button = this.#pad?.gps() ?? null;
    return button === null || !this.#pad ? '' : buttonName(this.#pad.brand, button);
  }

  /** What drives the car: what slides it, the gas, what gets them out, and the brake. */
  #pedals(): string[] {
    if (this.#using !== 'pad' || !this.#pad)
      return ['Space', 'W', this.#name('grab'), 'S', 'Q', 'Z', 'C'];
    const [slide] = this.#pad.slides();
    return [
      slide === undefined ? NONE : buttonName(this.#pad.brand, slide),
      this.#name('shovel'),
      this.#name('grab'),
      this.#name('second'),
      this.#name('swap'),
      '\u25c0',
      '\u25b6',
    ];
  }

  /** What tips a load out to one side, on whatever they're using. */
  #side(way: 'left' | 'right'): string {
    if (this.#using !== 'pad' || !this.#pad) return way === 'left' ? 'Q' : 'E';
    const { brand } = this.#pad;
    const shoulder = this.#pad.sides()[way].find((b) => b >= AT.l && b <= AT.zr);
    const arrow = way === 'left' ? '\u25c0' : '\u25b6';
    return shoulder === undefined ? arrow : `${buttonName(brand, shoulder)} or ${arrow}`;
  }

  /** What waves a hint away on whatever they're using. Nothing, if they've given that button a job. */
  #hideWith(): string {
    if (this.#using !== 'pad' || !this.#pad) return this.#using === 'keys' ? HIDE_KEY : '\u00d7';
    return this.#spareName('no');
  }

  /**
   * Which of a menu's two buttons, yes or no, does that out in the yard: that one, or the other if it's got a job out
   * there, which one of them usually has, since it jumps. Null with both spoken for.
   */
  #spare(want: 'yes' | 'no'): 'yes' | 'no' | null {
    if (!this.#pad) return null;
    const { brand } = this.#pad;
    const taken = Object.values(this.#pad.binds()).flat();
    const all = want === 'yes' ? (['yes', 'no'] as const) : (['no', 'yes'] as const);
    return all.find((w) => !taken.includes((w === 'yes' ? yesButton : noButton)(brand))) ?? null;
  }

  /** What that button's called, or nothing. */
  #spareName(want: 'yes' | 'no'): string {
    const spare = this.#spare(want);
    if (!spare || !this.#pad) return '';
    const { brand } = this.#pad;
    return capFor(buttonName(brand, (spare === 'yes' ? yesButton : noButton)(brand)));
  }

  /** A hint as HTML, in the words for whatever they're using, with each button in it drawn. */
  #words(say: Hint['say']): string {
    const text = typeof say === 'string' ? say : say[this.#using ?? 'touch'];
    const touch = this.#using === 'touch';
    const fill: Record<string, () => string> = {
      main: () => (touch ? 'Shovel' : this.#name('shovel')),
      gas: () => this.#name('shovel'),
      brake: () => this.#name('second'),
      slide: () => this.#pedals()[0] ?? '',
      tool: () => this.#name('swap'),
      board: () => this.#name('board'),
      jump: () => this.#name('jump'),
      left: () => this.#side('left'),
      right: () => this.#side('right'),
    };
    return text.replace(/\{(\w+)\}/g, (all, what: string) => {
      const press = fill[what]?.();
      if (press === undefined) return all;
      return touch ? press : capsHtml(press.split(' or '));
    });
  }

  /** What colour the job's line, its spot and its house are in, in a word (core/parking.ts, `jobColour`). */
  get #jobIn(): string {
    const { dye } = this.#data.gps;
    return this.#desk.onMission || dye.regular === dye.colour ? 'green' : 'orange';
  }

  /** A step, in the words for whatever they're using, with each button in it as a cap to look for. */
  #stepWords({ say: usual, onSteps, found }: Step, now: Now): Words {
    const say = (this.#hints.onSteps && onSteps) || (!this.#seeks && found) || usual;
    const text = typeof say === 'string' ? say : say[this.#using ?? 'touch'];
    const touch = this.#using === 'touch';
    const cap = (press: string): { cap: string } => ({ cap: capFor(press) });
    // On glass a button goes by what's written on it.
    const as = (i: number, press: string): Words[number] =>
      touch ? { name: this.#now[i]?.does ?? '' } : cap(press);
    const { neighbor } = this.#desk.out ?? {};
    const goal = this.#goingTo === null ? '' : this.#called(this.#goingTo);
    const fill: Record<string, () => Words[number]> = {
      main: () => as(0, this.#using === 'keys' ? 'Left button' : this.#name('shovel')),
      // It only comes up once they've stopped.
      grab: () => (touch ? { name: 'Get out' } : cap(this.#name('grab'))),
      tool: () => as(4, this.#name('swap')),
      board: () => cap(this.#name('board')),
      ride: () => this.#data.garage.holds[drives(this.#data, this.#desk.career)].of.toLowerCase(),
      gas: () => cap(this.#pedals()[1] ?? ''),
      brake: () => cap(this.#pedals()[3] ?? ''),
      turnLeft: () => cap('A'),
      turnRight: () => cap('D'),
      walk: () => cap('W A S D'),
      menu: () => cap(this.#menuName),
      quit: () => cap('R'),
      who: () => inWords(neighbor?.name ?? goal),
      line: () => this.#jobIn,
      ware: () => (now.can ? toolName(this.#data, now.can) : ''),
    };
    return text.split(/(\{\w+\})/).map((part) => fill[part.slice(1, -1)]?.() ?? part);
  }

  /** What each step sits beside. With a mouse or a controller, a button's line in the list of them. */
  #besideFor({ beside }: Step): HTMLElement | null {
    const { tips, finish, board, store, garage, toBoard } = this.#el;
    const { main, grab, tool, stick } = this.parts;
    const touch = this.#using === 'touch';
    const row = (i: number): HTMLElement | null => tips.children.item(i) as HTMLElement | null;
    const at: Record<Step['beside'], HTMLElement | null> = {
      go: this.#garage.next,
      board: this.#garage.board,
      doors: null,
      ride: null,
      spot: null,
      call: board.querySelector('.calls .call'),
      stick: touch ? stick : this.#root.classList.contains('driving') ? row(1) : null,
      nav: this.#nav.el.querySelector('canvas'),
      grab: touch ? grab : row(2),
      main: touch ? main : row(0),
      clip: this.#mini.el,
      tool: touch ? tool : row(4),
      again: finish.querySelector('.again'),
      news: null,
      buy: store.querySelector('.buy'),
      toBoard,
      bed: this.#inGarage ? this.#garage.bed : board.querySelector('.bed'),
      trunk: garage.querySelector('.purse'),
      row: garage.querySelector('.tools.on .due'),
    };
    const el = at[beside];
    return el && !el.closest('[hidden]') ? el : null;
  }

  /** They're on foot, and it's a drive from there to the job, or to the store if that's where they were off to. */
  #strandedBy({ town, motor, player }: GameState): boolean {
    if (!town || !motor || motor.on) return false;
    const { out, career } = this.#desk;
    if (out?.neighbor.route) return false;
    const to = out
      ? out.neighbor.house
      : this.#goingTo === 'store' && affordable(this.#data, career)
        ? 'store'
        : null;
    if (to === null) return false;
    const spot = to === 'store' ? storeIn(this.#data)?.place : placeOf(this.#data, to);
    const at = toTown(town.place, player);
    return !!spot && Math.hypot(spot.x - at.x, spot.z - at.z) > WALK_M;
  }

  /** The job's spot is right up ahead, and they've still to park in it. */
  #parks(state: GameState): boolean {
    const park = toPark(state);
    if (!park || !state.town) return false;
    const at = state.motor?.on ? state.motor : toTown(state.town.place, state.player);
    return Math.hypot(park.x - at.x, park.z - at.z) < SEES_SPOT_M;
  }

  /** How things stand, for the steps. Null anywhere there's nothing to teach. */
  #standing(state: GameState, here: GameData): Now | null {
    const panel = this.#panel();
    const { career, out } = this.#desk;
    const { board, finish } = this.#el;
    const { town, motor, player: p } = state;
    const driving = motor?.on === true;
    const yard = !!out && (!town?.asked || town.asked === town.house) && !out.neighbor.route;
    const at = ((): Place | null => {
      if (panel) return panel === board ? 'board' : null;
      if (this.#inStore) return this.#mode === 'arcade' ? null : 'store';
      if (this.#inGarage) return 'garage';
      if (this.#mode !== 'career') return null;
      if (!finish.hidden) return this.#paid ? 'paid' : null;
      if (this.#finishIn > 0) return null;
      if (driving) return 'wheel';
      if (this.#strandedBy(state)) return 'away';
      return !out ? 'town' : toPark(state) ? 'kerb' : yard ? 'yard' : null;
    })();
    // Where a card's on its way, that goes first.
    if (!at || (this.#lookS > 0 && (at === 'yard' || at === 'garage'))) return null;
    const on = jobAreas(state, here);
    const can = affordable(this.#data, career)?.tool ?? null;
    return {
      at,
      out: out !== null,
      worked: career.worked.length,
      evening: career.worked.length >= this.#data.career.parts.length,
      calls: board.querySelector('.calls .call') !== null,
      going: !!town?.gps.to && this.#nav.guides,
      strays: !!town?.own.to,
      there:
        !!this.#there &&
        !!motor &&
        Math.hypot(motor.x - this.#there.x, motor.z - this.#there.z) < THERE_M,
      parks: this.#parks(state),
      droveM: this.#droveM,
      onIt: on.some(
        (a) => Math.abs(p.x - a.x) < a.w / 2 + NEAR_M && Math.abs(p.z - a.z) < a.d / 2 + NEAR_M,
      ),
      threw: this.#threw,
      load: p.load > 0 && p.act.kind !== 'dig',
      tool: inHand(state),
      owns: career.tools.length + Number(career.snowshoes),
      board: p.board,
      ready: this.#ready,
      store: storeAway(state, this.#data, 'store') < NEAR_STORE_M,
      can,
      sees: this.#inStore ? this.#store.at : null,
      packs: this.#inGarage !== null && this.#garage.loads,
      stows: toStow(this.#data, career) !== undefined,
      drawer: this.drawerOut,
    };
  }

  /** One frame of whatever step's up, wherever they are. `here` is the yard they're in. */
  coach(state: GameState, here: GameData, dt: number): void {
    const { motor, town } = state;
    if (motor?.on) this.#droveM += Math.hypot(motor.vx, motor.vz) * dt;
    // With no job on, somewhere they picked themselves is where they're going.
    const goal = town?.gps.to ?? (this.#desk.out ? null : town?.own.to);
    if (goal) {
      this.#goingTo = goal;
      this.#there = null;
    }
    if (this.#pulledUp) this.#there = motor ? { x: motor.x, z: motor.z } : null;
    this.#pulledUp = false;
    const now = this.#standing(state, here);
    const up = this.#coach.update(now, dt);
    const by = up && this.#besideFor(up.step);
    const what = up?.step.beside;
    this.#seeks =
      !by && (what === 'board' || what === 'doors' || what === 'ride' || what === 'spot')
        ? what
        : null;
    this.#hints.taught = this.#mode === 'career' ? COVERED : [];
    const panel = this.#panel() !== null;
    // In a menu the button for that does something else on a controller.
    const shrinks =
      this.#using === 'pad' && (panel || this.#indoors || this.asking) ? '' : this.#hideWith();
    this.#coachView.show(
      up && now
        ? {
            key: `${up.step.id} ${String(this.#using)} ${this.#now.map((l) => l?.does ?? '').join()} ${now.can ?? ''} ${this.#seeks ?? ''}`,
            words: () => this.#stepWords(up.step, now),
            by,
            afar: what === 'nav',
            out: this.#seeks && this.seekAt,
            well: up.well,
            small: up.small,
          }
        : null,
      shrinks,
      !panel && !this.#indoors,
      dt,
    );
  }

  /** What comes after a job, as a button. */
  #next(): string {
    return this.#mode === 'arcade' ? 'New storm' : 'Go home';
  }

  /** Everything a button does, for the list in Settings. */
  #guide(): Press[] {
    const { putsDown } = this.#data.tools;
    if (this.#using === 'pad' && this.#pad) {
      const { brand } = this.#pad;
      return [
        ['Walk', 'Left stick'],
        ['Run', 'Left stick, all the way'],
        ['Look', 'Right stick'],
        ...this.#pad.jobs().map(({ id, name, buttons }): Press => {
          return [
            name,
            capsHtml(
              buttons.map((b) => buttonName(brand, b)),
              true,
            ) || 'None',
            id,
          ];
        }),
        ['Tip a load left', capsHtml(this.#side('left').split(' or '))],
        ['Tip a load right', capsHtml(this.#side('right').split(' or '))],
        ['Swing the chute or angle the pusher, still holding', 'The same two'],
        [
          'Open or shut the garage',
          `${capsHtml([this.#name('grab')], true)}, or ${capsHtml([this.#name('source')], true)} at the wheel`,
        ],
        ['Car or truck, in the garage', capsHtml([this.#name('source')], true)],
        ["What's in the trunk, in the garage", capsHtml([this.#name('swap')], true)],
        ['GPS, at the wheel', this.#gpsName() && capsHtml([this.#gpsName()], true)],
        ...(this.#tuning.on
          ? ([['Load the latest tuning', 'Both sticks, pressed in']] as [string, string][])
          : []),
        ['Hide a hint', this.#hideWith() && capsHtml([this.#hideWith()])],
      ];
    }
    if (this.#using === 'keys')
      return [
        ['Walk', 'W A S D'],
        ['Run', 'Shift'],
        ['Look', 'Mouse'],
        ['Jump', 'Space'],
        ['Use what you hold', 'Hold the left button, or V'],
        ['Tip a load left or right', 'Q or E, still holding'],
        ['Swing the chute, the plow or the pusher', 'Z or C'],
        ...(putsDown ? ([['Put down or pick up', 'E']] as [string, string][]) : []),
        ['Scoop by hand, or chop ice', 'F'],
        ['Pick a tool', 'Hold Q and move the mouse'],
        ['Back to the last tool', 'Tap Q'],
        ['Next tool', putsDown ? 'B or the wheel' : 'E, B or the wheel'],
        ['Snow from near you or pockets', 'C'],
        ['Clipboard', 'T'],
        ['Get in or out of the car or truck', 'E'],
        ['Open or shut the garage', `E, or ${OPENER_KEY} at the wheel`],
        ['Car or truck, in the garage', this.#name('source')],
        ['Map', 'M'],
        ['GPS, at the wheel', GPS_KEY],
        [this.#next(), 'R'],
        ...(this.#tuning.on
          ? ([
              ['Tuning', 'G'],
              ['Load the latest tuning', 'L'],
            ] as [string, string][])
          : []),
        ['Report a problem', 'P'],
        ...(app
          ? ([
              ['Settings', 'Esc'],
              ['Full screen or a window', 'F11'],
            ] as [string, string][])
          : ([['Free the mouse', 'Esc']] as [string, string][])),
        ['Hide a hint', this.#hideWith()],
      ];
    return [
      ['Walk', 'Left thumb, anywhere'],
      ['Run', 'Push it all the way'],
      ['Look', 'Right thumb'],
      ['Jump', 'The round one above the big one'],
      ['Use what you hold', 'Hold the big button'],
      ['Tip a load left or right', 'Two buttons on the left'],
      ['Swing the chute, the plow or the pusher', 'The same two'],
      ['Pick a tool', 'Hold the small button and slide'],
      ['Next tool', 'Tap the same one'],
      ['Scoop by hand, or chop ice', 'Small button'],
      ['Clipboard', 'Tap the little one'],
      ['Open or shut the garage', 'A button for it comes up near the door'],
      ['GPS', 'Its button by the small map'],
      ['Report a problem', 'Small button by Settings'],
      ['Hide a hint', 'Tap it'],
    ];
  }

  /** Everything that names a button, brought up to date when they pick up something else. */
  #relabel(): void {
    const { finish } = this.#el;
    const pad = this.#using === 'pad' && this.#pad;
    const next = this.#next();
    const arcade = this.#mode === 'arcade';
    // Between jobs home's where they pick the next one, and at the end of the day it's where the bed is.
    const { worked } = this.#desk.career;
    const over = !arcade && worked.length >= this.#data.career.parts.length;
    const say = (sel: string, text: string): void => {
      (finish.querySelector(sel) as HTMLElement).textContent = text;
    };
    say('.again b', over ? 'Go home to bed' : next);
    say(
      '.again small',
      arcade
        ? 'Pick what falls next'
        : over
          ? "That's the day done"
          : 'Pick your next job and pack your tools',
    );
    say('.on small', this.#company ? 'Look around' : 'Look around, or drive somewhere');
    const cap = (name: string): string => `<kbd>${capFor(name)}</kbd>`;
    const alone = this.#company === 'friend';
    const yes = pad ? cap(buttonName(pad.brand, yesButton(pad.brand))) : cap('Enter');
    (finish.querySelector('.again-key') as HTMLElement).innerHTML =
      this.#using === 'touch'
        ? ''
        : alone
          ? `${yes} to stay here`
          : pad
            ? `${cap('Left')}${cap('Right')} to choose ${yes} to pick`
            : `${yes} to stay here ${cap('R')} ${arcade ? 'for a new storm' : 'to go home'}`;
    (this.#el.tv.querySelector('kbd') as HTMLElement).textContent = pad
      ? capFor(buttonName(pad.brand, yesButton(pad.brand)))
      : this.#using === 'keys'
        ? 'Enter'
        : '';
    const stop = this.#el.alarm.querySelector('kbd') as HTMLElement;
    stop.textContent = pad
      ? capFor(buttonName(pad.brand, yesButton(pad.brand)))
      : this.#using === 'keys'
        ? 'Space'
        : '';
    this.#lesson.name(
      pad
        ? capFor(buttonName(pad.brand, yesButton(pad.brand)))
        : this.#using === 'keys'
          ? 'Enter'
          : '',
      pad
        ? capFor(buttonName(pad.brand, noButton(pad.brand)))
        : this.#using === 'keys'
          ? HIDE_KEY
          : '',
    );
    this.#board.press(pad ? capFor(buttonName(pad.brand, yesButton(pad.brand))) : '');
    const hints = hintsWith(this.#tools)
      .filter((h) => !h.quiet)
      .map((h) => this.#words(h.say));
    this.#settings.words(
      this.#using ?? 'touch',
      this.#guide(),
      hints,
      pad
        ? [buttonName(pad.brand, AT.l), buttonName(pad.brand, AT.r)]
        : this.#using === 'keys'
          ? ['Q', 'E']
          : ['', ''],
      pad
        ? capFor(buttonName(pad.brand, noButton(pad.brand)))
        : this.#using === 'keys'
          ? 'Esc'
          : '',
    );
    // Without a button for it, a controller would have no way into Settings.
    this.#root.classList.toggle('no-menu', !!pad && pad.binds().menu.length === 0);
  }

  frameRate(fps: number, ratio: number): void {
    this.#el.fps.textContent = `${Math.round(fps)} fps, ${ratio.toFixed(2)}x`;
  }

  react(events: readonly GameEvent[]): void {
    let grumbles = false;
    for (const e of events) {
      this.#hints.react(e);
      if (this.#mode === 'career') this.#coach.react(e);
      if (e.type === 'gotIn' || e.type === 'gotOut') this.#droveM = 0;
      if (e.type === 'gotOut') this.#there = null;
      if (e.type === 'toss' || e.type === 'dump') this.#threw++;
      if (e.type === 'gotIn' || e.type === 'cleared') this.#threw = 0;
      const { grumbles: all } = this.#desk.out?.mission ?? {};
      const grumble =
        e.type === 'checked' && e.line !== 'gate' && e.line !== 'road' && all?.[e.line];
      if (grumble && !this.#grumbled.has(grumble)) {
        // Whoever's in there has just been dug out, and only says so the once.
        this.#grumbled.add(grumble);
        this.#toast(`“${grumble}”`, THANKS_S);
        this.#el.toast.classList.add('said');
        grumbles = true;
      }
      if (e.type === 'progress' && Math.abs(e.share - 0.5) < 0.1) this.#toast('Halfway there!');
      if (e.type === 'lift' || e.type === 'shoved') this.closeFinish();
      // Off somewhere else. The way back to the board stays on the screen.
      if (e.type === 'gotIn' && !this.#el.finish.hidden) this.closeFinish();
      if (e.type === 'arrived') {
        // Set this frame from where the car is (coach, below).
        const { out } = this.#desk;
        const theirs = out && (out.neighbor.route ?? out.neighbor.house) === e.at;
        // Somewhere they went on the way is no reason to get out and get to work.
        this.#pulledUp = !out || theirs === true;
        this.reached(e.at, false);
        const name = theirs ? out.neighbor.name : this.#called(e.at);
        if (name) this.#toast(`You're here: ${name}`);
      }
      if (e.type === 'cleared') {
        this.#finishIn = this.#data.jobs[0].sweepS;
        const { mission, off, back, pays = 0 } = this.#desk.out ?? {};
        this.#double = this.#desk.out ? whyDouble(this.#data, this.#desk.out) : '';
        this.#deal = off ? { pays, off } : back ? { pays, back } : null;
        if (mission) {
          this.#finishIn = Math.max(this.#finishIn, THANKS_S + 1);
          this.#toast(`“${mission.thanks}”`, THANKS_S + 1);
          this.#el.toast.classList.add('said');
        }
        this.#paid =
          this.#mode === 'career' ? this.#desk.paid(100, this.#job && onlyWith(this.#job)) : null;
      }
      // They get to say so before the card about the job comes up.
      if (e.type === 'thanked') {
        this.#toast(`“${e.says}”`, THANKS_S);
        if (this.#finishIn > 0) this.#finishIn = Math.max(this.#finishIn, THANKS_S);
      }
      if (e.type === 'forSale') this.#forSale(e.is);
      if (e.type === 'gearForSale') this.#gearForSale(e.what);
      if (e.type === 'trunk') this.#trunk(e.sells);
      if (e.type === 'headOff') this.#toast('Knocked his block off!');
      else if (e.type === 'crumble')
        this.#toast(e.blown ? 'Blown to bits!' : 'Down he goes!', e.blown ? 2 : undefined);
      else if (e.type === 'snowmanHit' && e.part === 'hat') this.#toast('Hat trick!');
      else if (e.type === 'snowmanHit' && e.part === 'head' && !e.hard)
        this.#toast('Right in the face!');
      else if (e.type === 'carClear') this.#toast('Ready to roll!');
      else if (e.type === 'shut') this.#toast('Nearly! Now clear the car a way out');
      // The last of them has something to say about it, and the button to sign with is up anyway.
      else if (e.type === 'ready' && !grumbles)
        this.#toast(
          this.#job?.lines.some((l) => l.id === 'gate')
            ? "It's open! Sign, and the rest comes down"
            : e.wheel
              ? 'All checked! Sign whenever you like'
              : 'All checked. Time to sign!',
          this.#job?.lines.some((l) => l.id === 'gate') ? 2.4 : undefined,
        );
      else if (e.type === 'noCar') this.#toast('Aim at the car to brush it');
      else if (e.type === 'noYard') this.#toast("Save it for somebody's yard");
      else if (e.type === 'notMine') this.#toast("This yard's not your job");
      else if (e.type === 'parkFirst' || (e.type === 'keepOff' && e.first))
        this.#toast(`Park in the ${this.#jobIn} spot first`, 2.4);
      else if (e.type === 'keepOff')
        this.#toast(this.#desk.out ? "That's a shovel job. Hop out" : 'Keep off the grass', 2.4);
      else if (e.type === 'plowStuck') this.#toast('Too much snow! Lift the blade and back up');
      else if (e.type === 'through') this.#toast("You're through! Go wider, or dig another", 2.4);
      else if (e.type === 'opened') this.#toast('Rosewater Ln is open!', 2);
      else if (e.type === 'tooDeep')
        this.#toast(
          e.plow
            ? 'Way too deep for a plow. It wants a truck blower'
            : 'Nobody drives through that',
          2.4,
        );
      else if (e.type === 'stuck') this.#toast('Stuck! Take it down with a shovel');
      else if (e.type === 'blowerStops' && e.why === 'step')
        this.#toast("It's too heavy for steps. A shovel can do those");
      else if (e.type === 'refused') this.#toast('Still too heavy. A shovel can take it down');
      else if (e.type === 'spent') this.#cost.spent();
      else if (e.type === 'broke')
        this.#toast(
          `No money left for ${e.what === 'melt' ? 'ice melt' : 'gas'}. A shovel's free`,
          2.4,
        );
      else if (e.type === 'noneLeft') this.#toast('None left. The store has more', 2.4);
      else if (e.type === 'clunk') this.#toast('Solid ice. Chop a hole to start from');
      else if (e.type === 'unstuck') this.#toast('Light enough to push again');
      else if (e.type === 'slushy') this.#toast("It's gone to slush. Clear it off!");
      else if (e.type === 'iceGone') this.#toast('No more ice!');
      else if (e.type === 'noSnow') this.#toast('No snow in reach here');
      else if (e.type === 'pocketFull')
        this.#toast(`You can only carry ${this.#data.throwing.pocket}`);
    }
  }

  /** Where the line to sign on is right now, for a finger. Null while there's nothing to sign. */
  signAt(spot: Spot | null, dt: number): void {
    this.#scrawl.update(this.#using === 'touch' && !this.#panel() ? spot : null, dt);
  }

  closeFinish(): void {
    this.#cleared = null;
    this.#finishIn = 0;
    this.#el.finish.hidden = true;
  }

  /** The wind has taken the last scraps: say how it went, and let them carry on or go again. */
  #finish(job: Job, storm: Storm): void {
    this.#cleared = null;
    const box = this.#el.finish;
    const paid = this.#paid;
    box.classList.toggle('paid', paid !== null);
    const who = atStart(
      this.#data.career.neighbors.find((n) => n.id === paid?.neighbor)?.name ?? '',
    );
    const { career } = this.#desk;
    const deal = this.#deal;
    const can = affordable(this.#data, career);
    const ride = rideInReach(this.#data, career);
    const gear = gearWanted(this.#data, career);
    const enough = can
      ? `, enough for the ${toolName(this.#data, can.tool)}!`
      : ride
        ? `, enough for the ${this.#data.vehicles[ride].name.toLowerCase()} out at the store!`
        : gear && career.money >= this.#data[gear].sale.price
          ? `, enough for the ${FITTED[gear]} up at the Plowed Inn!`
          : ' saved.';
    const less = usedUp(this.#data, paid?.spent);
    (box.querySelector('.more') as HTMLElement).textContent =
      paid && who
        ? deal?.off
          ? `${who} took ${payWords(this.#data, deal)}${less && `, and you used ${less}`}. It's ${dollars(priceOf(this.#data, career, deal.off))} now, and you have ${dollars(career.money)}${enough}`
          : `${who} ${deal ? `gave you ${payWords(this.#data, deal)}` : `paid you ${dollars(paid.paid)}${this.#double && `, ${this.#double}`}`}${less && `, and you used ${less}`}. That's ${dollars(career.money)}${enough}`
        : '';
    const [found] = paid ? this.#desk.found : [];
    (box.querySelector('.found') as HTMLElement).innerHTML = found
      ? `Secret achievement: <b>${found.name}</b><br>${found.says}`
      : '';
    const m = Math.floor(job.workedS / 60);
    const s = String(Math.floor(job.workedS % 60)).padStart(2, '0');
    const pounds = Math.max(
      10,
      Math.round(((job.liftedM3 + job.helpedM3) * storm.kgPerM3 * 2.2) / 10) * 10,
    );
    (box.querySelector('h2') as HTMLElement).textContent = 'All clear!';
    (box.querySelector('p') as HTMLElement).textContent =
      `${m}:${s}, and about ${pounds.toLocaleString('en-US')} pounds of ${storm.snowName}${
        job.saltLb >= 0.5 ? `. Ice melt used: ${String(Math.ceil(job.saltLb))} lb` : ''
      }${job.helpedM3 > 0 ? ', between the two of you' : ''}`;
    this.#relabel();
    box.hidden = false;
    this.#openS = 0;
    this.#openAt = null;
    this.#pick(null);
    if (paid) this.#teach({ at: 'paid', paid });
  }

  /** Every so often, how much salt they've got through. In Career they can see the money go, so that's only for Arcade. */
  #shook(before: number, now: number): void {
    if (this.#mode === 'career') return;
    const { tellLb } = this.#data.ice.salt;
    const n = Math.floor(now / tellLb);
    if (n > Math.floor(before / tellLb)) this.#toast(`${String(n * tellLb)} pounds of salt so far`);
  }

  /** That's the end of a chapter, and they're driving off at the end of it. */
  chapter(chapter: Ending): void {
    this.#chapter.ends(chapter, this.#desk.career);
  }

  /** A word over the yard about whoever's in it. */
  say(text: string): void {
    this.#toast(text);
  }

  #toast(text: string, forS = 1.5): void {
    this.#el.toast.textContent = text;
    this.#el.toast.classList.remove('on', 'said');
    // Restarts the little pop even when the same words come twice.
    this.#el.toast.getBoundingClientRect();
    this.#el.toast.classList.add('on');
    this.#toastS = forS;
  }

  /** There's something to go places in, and so a map. */
  #roams = false;

  /** `dt` is 0 while the yard waits, so nothing leaves the screen behind a menu. */
  update(state: GameState, using: DeviceKind, kept: boolean, input: Input, dt: number): void {
    this.#sayNext();
    // A controller has buttons of its own for these: one for the map, and the top of the menu for home.
    const pad = using === 'pad';
    this.#roams = state.motor !== null;
    this.#el.toMap.hidden = !this.#roams || pad;
    this.#el.toBoard.hidden = this.#mode !== 'career' || this.#desk.out !== null || pad;
    if (!this.#el.toBoard.hidden) {
      // Standing in their own driveway they're home already.
      const near = storeAway(state, this.#data, 'home') < this.#data.garage.button.shutM;
      const says = near ? 'Job board' : 'Go home';
      if (this.#el.toBoard.textContent !== says) this.#el.toBoard.textContent = says;
    }
    const p = state.player;
    const { main, second, grab, source, opener, tool, left, right, jump } = this.parts;
    // Off in a yard that's not the job, the job is still however they left it.
    const on = jobOn(state);
    const job = on.off ? this.#job : on;
    const saltLb = job?.saltLb ?? 0;
    if (job === this.#job) this.#shook(this.#saltLb, saltLb);
    this.#job = job;
    this.#saltLb = saltLb;
    this.#cost.update(state, p.board, dt);
    const b = buttonsFor(state, this.#data);
    const signing = p.board && !!job && job.ready && !job.done;
    // Keys and controllers put it away with what brought it up. Glass needs a button for it, since there's no walking yet.
    if (signing && using === 'touch') b.second = { icon: 'away', label: 'Put away' };
    this.#nav.update(state, input, dt);
    const hop = hops(state, this.#data);
    this.#tools = this.#hints.tools = state.tools;
    this.#hints.driving = b.drives === true;
    this.#hints.onSteps = b.main.icon === 'push';
    this.#hints.holding(inHand(state));
    this.#done = job?.done ?? false;
    this.#ready = !!job && job.ready && !job.done;
    if (job) this.#mini.update(job, p.board, this.bill());
    const signs = using !== 'pad' || !!this.#pad?.binds().board.length;
    this.#mini.press(using === 'touch' || !signs ? '' : capFor(this.#name('board')));
    this.#root.classList.toggle('reading', p.board);
    this.#root.classList.toggle('signing', signing);
    this.#said = job ? toSay(job, this.#data) : 0;
    if (using !== this.#using) {
      this.#using = using;
      for (const kind of ['touch', 'keys', 'pad'] as const)
        this.#root.classList.toggle(kind, kind === using);
    }
    if (!this.#el.test.hidden) this.#test?.update();
    // Any press brings the controller back, and the yard with it.
    if (!this.#el.lost.hidden && this.#pad?.report().status === 'on') this.#stay();
    const names =
      using === 'touch'
        ? ''
        : [
            ...(b.drives
              ? this.#pedals()
              : (['shovel', 'second', 'grab', 'source', 'swap'] as const).map((a) =>
                  this.#name(a),
                )),
            ...(b.drives
              ? []
              : b.sides && using === 'keys'
                ? ['Z', 'C']
                : [this.#side('left'), this.#side('right')]),
            this.#name('jump'),
            using === 'keys' ? OPENER_KEY : this.#name('source'),
            using === 'keys' ? GPS_KEY : this.#gpsName(),
            this.#name('map'),
          ];
    // On glass a tap goes on to the next tool. A button for it goes back to the last one.
    const swaps =
      using === 'touch' || b.drives || !b.tool
        ? b.tool?.label
        : faceOf(lastTool(state), this.#data).label;
    const works = p.act.kind === 'blow' || p.act.kind === 'shove';
    const key = JSON.stringify([
      b,
      swaps,
      hop,
      works,
      p.pocket,
      p.shovel,
      using,
      names,
      this.#pad?.binds(),
    ]);
    if (key !== this.#shown) {
      this.#shown = key;
      const face = (el: HTMLElement, f: { icon: ButtonIcon; label: string } | null): void => {
        el.hidden = !f;
        if (f) el.innerHTML = `<u></u>${ICONS[f.icon]}<span>${f.label}</span>`;
      };
      face(main, b.main);
      face(second, b.second);
      face(tool, b.tool);
      face(jump, hop ? { icon: 'jump', label: 'Jump' } : null);
      const { sides } = b;
      const turns = b.drives ? 'Swing' : b.main.icon === 'push' ? 'Angle' : 'Throw';
      face(
        left,
        b.tip
          ? { icon: 'tipLeft', label: 'Tip left' }
          : sides?.left
            ? { icon: 'throwLeft', label: `${turns} left` }
            : null,
      );
      face(
        right,
        b.tip
          ? { icon: 'tipRight', label: 'Tip right' }
          : sides?.right
            ? { icon: 'throwRight', label: `${turns} right` }
            : null,
      );
      // With a tool in hand there's no second button, so this takes its place.
      tool.classList.toggle('alone', !b.second);
      grab.hidden = !b.grab;
      grab.textContent = b.grab ?? '';
      grab.classList.toggle('near', !!b.grab && NEWS.test(b.grab));
      opener.hidden = !b.opener;
      opener.textContent = b.opener ?? '';
      opener.classList.toggle('near', !!b.opener && NEWS.test(b.opener));
      source.hidden = !b.source;
      this.#el.sourceName.textContent = b.source === 'carried' ? 'pockets' : 'near me';
      [...this.#el.pips.children].forEach((pip, i) => {
        pip.classList.toggle('full', i < p.pocket);
      });
      document.body.dataset['main'] = b.main.label;
      const press = names || [
        'Big',
        'Small',
        'Pill',
        'Snow',
        'Tool',
        'Left',
        'Right',
        'Jump',
        'Opener',
      ];
      const label = (i: number, does: string | undefined): Label | null =>
        does ? { press: press[i] ?? '', does } : null;
      this.#root.classList.toggle('driving', !!b.drives);
      // On a controller, the ones for a chute or a pusher only do that while it's going.
      const swings = (b.drives || using !== 'pad' || works) && turns;
      this.#now = [
        label(0, b.main.label),
        label(1, b.drives && using !== 'touch' ? 'Gas' : b.second?.label),
        // With a load up, those buttons tip it out instead.
        label(2, b.tip && using !== 'touch' ? undefined : (b.grab ?? undefined)),
        label(
          3,
          b.source
            ? b.source === 'carried'
              ? 'Snow from pockets'
              : 'Snow from near me'
            : b.drives && using !== 'touch'
              ? 'Brake'
              : undefined,
        ),
        label(4, b.tip && using !== 'touch' ? undefined : swaps),
        label(5, b.tip ? 'Tip left' : sides?.left && swings ? `${swings} left` : undefined),
        label(6, b.tip ? 'Tip right' : sides?.right && swings ? `${swings} right` : undefined),
        label(7, hop ? 'Jump' : undefined),
        label(8, b.opener),
        // By their own garage that button's for the door.
        label(
          9,
          b.drives && using !== 'touch' && names[9] && !(b.opener && names[8] === names[9])
            ? 'GPS'
            : undefined,
        ),
        // On a controller there's nothing on the screen to press for it.
        label(10, using === 'pad' && state.motor && names[10] !== NONE ? 'Map' : undefined),
      ];
      this.#el.tips.replaceChildren(
        ...this.#now.map((l) => {
          const li = document.createElement('li');
          if (!l) li.hidden = true;
          else {
            const cap = document.createElement('kbd');
            cap.textContent = l.press === KEY_NAMES.shovel ? 'Left button' : capFor(l.press);
            li.append(l.does === 'Snow from pockets' ? `${l.does} (${p.pocket})` : l.does, cap);
          }
          return li;
        }),
      );
      this.#relabel();
    }
    this.#labels.update(
      this.#now,
      [
        b.drives ? input.slide : input.main,
        b.drives ? input.gas > 0 : input.second,
        input.grab,
        b.drives ? input.gas < 0 : input.source,
        b.drives
          ? input.blade
          : input.tool || input.swap || (!this.#data.tools.putsDown && input.grab),
        b.drives ? input.bladeLeft : b.sides ? input.chuteLeft : input.dumpLeft,
        b.drives ? input.bladeRight : b.sides ? input.chuteRight : input.dumpRight,
        input.jump,
        input.opener,
        input.gps,
        this.#mapped,
      ],
      dt,
    );
    this.#mapped = false;
    const { lit } = this.#coachView;
    const buttons = [main, second, grab, null, tool, left, right, jump, opener];
    this.#now.forEach((l, i) => {
      const row = this.#el.tips.children[i] ?? null;
      const button = buttons[i] ?? null;
      // Standing by a shovel is news every time, and so is whatever a step's about.
      const about = lit !== null && (lit === row || lit === button);
      const known = !!l && !about && !NEWS.test(l.does) && this.#labels.known(l);
      row?.classList.toggle('known', known);
      button?.classList.toggle('known', known);
    });
    const holding = bladeOf(state, this.#data);
    const winding = p.act.kind === 'wind';
    // The pusher's ring is how hard the pile is pushing back.
    const { kind } = p.act;
    const fill = winding
      ? p.power
      : kind === 'dig'
        ? p.load / holding.liftM3
        : kind === 'shove'
          ? Math.min(1, p.shove.strain)
          : kind === 'blow'
            ? p.blow.strain
            : 0;
    const digButton = p.act.kind === 'dig' && !p.shovel ? second : main;
    for (const el of [main, second])
      el.style.setProperty('--fill', String(el === digButton ? fill : 0));
    // With no button on the screen to fill, the ring round the middle shows it.
    const ring = winding ? p.power : using === 'touch' ? 0 : fill;
    this.#el.aim.style.setProperty('--fill', String(ring));
    this.#el.aim.classList.toggle('full', winding && p.power >= 1);
    this.#el.stamina.style.setProperty('--fill', p.stamina.toFixed(3));
    this.#el.stamina.classList.toggle('on', p.stamina < 0.995 && !state.motor?.on);
    this.#el.stamina.classList.toggle('low', powerLeft(p, this.#data) < 1);

    const { town, motor } = state;
    // There's a drive to it first, and it's for somebody who's got out to have a look at the place.
    const there = !town?.asked || (town.asked === town.house && !motor?.on);
    if (this.#lookS > 0 && there && dt > 0 && !this.#panel()) {
      this.#lookS -= Math.min(dt, HITCH_S);
      if (this.#lookS <= 0) this.#lookedRound();
    }

    // Once the wind has been through, a stray flake in a corner shouldn't hold it at 99.
    const going = job ?? jobOn(state);
    const { name, share, done, ready } = going;
    const finishing = this.#finishIn > 0 || !this.#el.finish.hidden;
    const walk = this.#ringTimer.update(share, done, finishing, dt);
    const car = this.#carTimer.update(state.carShare, state.carDone, false, dt);
    // One ring for both: it's about the car while the brush is out.
    const onCar = p.brush && !finishing;
    if (onCar) this.#ring.set('Car cleared', state.carDone ? 1 : state.carShare);
    else {
      this.#ring.set(
        `${name} cleared`,
        done || ready ? (ready || share > 0.98 ? 1 : share) : toSay(going, this.#data),
      );
    }
    this.#ring.el.classList.toggle('on', onCar ? car : walk);
    if (this.#finishIn > 0) {
      this.#cleared ??= going;
      this.#finishIn -= dt;
      if (this.#finishIn <= 0) this.#finish(this.#cleared, state.snow.storm);
    } else if (!this.#el.finish.hidden && (this.#openS += dt) > FINISH_S && !this.#paid)
      // In Career it's the way on, so it waits for them.
      this.closeFinish();
    if (this.asking) {
      this.#openAt ??= { x: p.x, z: p.z };
      const gone = Math.hypot(p.x - this.#openAt.x, p.z - this.#openAt.z);
      if (b.drives && gone > OFF_M) this.closeFinish();
      // With a controller one of them's always picked, the same as in a menu.
      const picked = this.#picked !== null && this.#el.finish.contains(this.#picked);
      if (picked !== (using === 'pad')) this.#pick(picked ? null : this.#answers().usual);
    }

    if (this.#yaw === null) this.#yaw = input.yaw;
    this.#awake ||= input.main || input.second || input.yaw !== this.#yaw;
    this.#awake ||= input.moveX !== 0 || input.moveZ !== 0;
    // The finish card has the floor while it's up.
    const say = this.#hints.update(kept && p.load > 0, this.#awake, finishing ? 0 : dt);
    this.#el.hint.classList.toggle('on', say !== null && !finishing && !this.#coachView.up);
    if (say !== null) {
      // The words stay put while it fades, so they're only changed for the next one.
      const [text, hide] = this.#el.hint.children as unknown as [HTMLElement, HTMLElement];
      const words = this.#words(say);
      if (this.#hinted !== words) {
        text.innerHTML = this.#hinted = words;
        this.#dockS = 0;
      }
      const press = this.#hideWith();
      const cap = hide.querySelector('kbd') as HTMLElement;
      if (cap.textContent !== press) cap.textContent = press;
      hide.hidden = !press;
      // It goes wherever there's room under what's next, which changes now and then.
      this.#dockS -= dt;
      if (this.#dockS <= 0) {
        this.#dockS = DOCK_S;
        this.#coachView.dock(this.#el.hint);
      }
    }
    this.#turnPage(dt);
    if (this.#toastS > 0) {
      this.#toastS -= Math.min(dt, HITCH_S);
      if (this.#toastS <= 0) this.#el.toast.classList.remove('on');
    }
  }
}
