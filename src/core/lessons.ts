import type { GameData, Hour, Lesson, LessonWhen, Neighbor } from '../data';
import { type Career, lastNight, type Offer, offers, questOn, type Worked } from './career';
import { leavesAny, toStow } from './garage';
import { houseOf } from './house';

// Which card about something new is due, if any (src/data/lessons.ts has the cards themselves). No drawing in here.

/** Where they are: at home in the garage, at the board, in the yard of the job they've gone out on, or just paid for one. */
export type Moment =
  { at: 'garage' | 'board' } | { at: 'yard'; out: Offer } | { at: 'paid'; paid: Worked };

/** What a card can put in the gaps in its words. */
export interface Words {
  who?: string;
  by?: Hour | undefined;
  tool?: string;
  /** Whole dollars. */
  pay?: number;
}

interface Rule {
  /** What it has to say if it's the time for it, or null if it isn't. */
  due: (data: GameData, career: Career, card: Lesson, moment: Moment) => Words | null;
  /** That's behind them by now, so a career from before there were any cards doesn't get it. */
  past: (data: GameData, career: Career, card: Lesson) => boolean;
}

const isDriveway = (data: GameData, { needs, house }: Neighbor): boolean =>
  needs === 'blower' && houseOf(data, house).job?.area === 'driveway';

const nameOf = (data: GameData, id: string | undefined): string =>
  data.career.neighbors.find((n) => n.id === id)?.name ?? '';

/** The first thing there is to save up for. */
const firstWare = ({ career: { shop } }: GameData): { tool: string } => ({
  tool: shop[0]?.tool ?? '',
});

/** The first few days are when there's anything to say about a day, for a career that isn't new. */
const EARLY = 3;

const RULES: Record<LessonWhen, Rule> = {
  // Before anything else, and only on a career nobody's touched.
  firstMorning: {
    due: (_, { day, worked, done }) => (day === 1 && !worked.length && !done.length ? {} : null),
    past: (_, { day, worked }) => day > 1 || worked.length > 0,
  },
  // The first walk they've ever had to clear, whoever's that is.
  firstWalk: {
    due: (_, { done }, __, moment) =>
      moment.at === 'yard' && !done.length && !moment.out.neighbor.route
        ? { who: moment.out.neighbor.name }
        : null,
    past: (_, { done }) => done.length > 0,
  },
  firstPay: {
    due: (data, _, __, moment) =>
      moment.at === 'paid'
        ? {
            who: nameOf(data, moment.paid.neighbor),
            pay: moment.paid.paid,
            ...firstWare(data),
          }
        : null,
    past: (_, { done }) => done.length > 0,
  },
  dayDone: {
    due: (data, { day, worked }) =>
      day <= EARLY && worked.length >= data.career.parts.length ? {} : null,
    past: (_, { day }) => day > EARLY,
  },
  fullTrunk: {
    due: (data, career, _, moment) =>
      // One they've just bought and not loaded yet isn't one there's no room for.
      moment.at === 'garage' && !toStow(data, career) && leavesAny(data, career) ? {} : null,
    past: (data, career) => leavesAny(data, career),
  },
  // Whoever calls between the first job and the day everybody does.
  fewCall: {
    due: (data, career) => {
      const { few } = data.career.firstDays;
      const there = offers(data, career).map((o) => o.neighbor.id);
      // It says there's time for both of them.
      const time = data.career.parts.length - career.worked.length >= few.length;
      return career.everybody === null && time && few.every((id) => there.includes(id)) ? {} : null;
    },
    past: (_, { everybody }) => everybody !== null,
  },
  goldDue: {
    due: (data, career) => {
      // It's all about the one that opens the board.
      const { opens } = data.career.firstDays;
      const offer = offers(data, career).find((o) => o.gold && o.by && o.neighbor.id === opens);
      return offer ? { who: offer.neighbor.name, by: offer.by } : null;
    },
    past: ({ career: { missions, neighbors } }, { done }) =>
      neighbors.every((n) => !n.by || !missions.list.includes(n.id) || done.includes(n.id)),
  },
  everybodyCalls: {
    due: (data, career) => (career.everybody && offers(data, career).length > 1 ? {} : null),
    past: (_, { everybody, day }) => everybody !== null && everybody < day,
  },
  urgent: {
    due: (data, career) => {
      const offer = offers(data, career).find((o) => o.urgent);
      return offer ? { who: offer.neighbor.name, by: offer.by } : null;
    },
    past: (data, { day }) => day > data.career.urgent.first,
  },
  // The first thing in the shop. By the next, they know the way.
  firstTool: {
    due: (data, career) => {
      const next = questOn(data, career);
      return next ? { tool: next.tool } : null;
    },
    past: (data, { tools }) => tools.some((t) => t === data.career.shop[0]?.tool),
  },
  // What the pusher's for, on the first long walk they've got it with them for.
  longWalk: {
    due: (data, { load }, _, moment) =>
      moment.at === 'yard' &&
      load.includes('pusher') &&
      data.career.firstDays.longWalks.includes(moment.out.neighbor.id)
        ? {}
        : null,
    past: (data, { tools, done }) =>
      tools.includes('pusher') && data.career.firstDays.longWalks.some((id) => done.includes(id)),
  },
  // The first driveway, which nothing but the snowblower will do.
  driveway: {
    due: (data, _, __, moment) =>
      moment.at === 'yard' && isDriveway(data, moment.out.neighbor) ? {} : null,
    past: (data, { tools, done }) =>
      tools.includes('blower') &&
      data.career.neighbors.some((n) => isDriveway(data, n) && done.includes(n.id)),
  },
  storm: {
    due: (data, career, card, moment) =>
      moment.at === 'yard' &&
      !moment.out.neighbor.route &&
      lastNight(data, career).storm.id === card.storm
        ? {}
        : null,
    // The first of each is one of the nights that are the same for everybody.
    past: (data, { night }, card) =>
      night > data.career.weather.first.findIndex((n) => n.storm === card.storm) + 1,
  },
};

/** The one card to put up here, if there's something new that they haven't been told about. */
export function lessonDue(
  data: GameData,
  career: Career,
  moment: Moment,
): { card: Lesson; words: Words } | null {
  for (const card of data.lessons.cards) {
    if (!card.at.includes(moment.at) || career.taught.includes(card.id)) continue;
    const words = RULES[card.when].due(data, career, card, moment);
    if (words) return { card, words };
  }
  return null;
}

/** What a card said, near enough, for reading it again when that's long gone. */
export function wordsAgain(data: GameData, card: Lesson): Words {
  const { neighbors, missions, urgent, firstDays } = data.career;
  const [first] = missions.list;
  const usual = neighbors.find((n) => n.id === first)?.pays ?? 0;
  switch (card.when) {
    case 'firstWalk':
      return { who: nameOf(data, first) };
    case 'firstPay':
      return { who: nameOf(data, first), pay: usual * missions.pays, ...firstWare(data) };
    case 'goldDue':
      return { by: neighbors.find((n) => n.id === firstDays.opens)?.by };
    case 'urgent':
      return { who: nameOf(data, urgent.who[0]), by: urgent.by[0] };
    case 'firstTool':
      return firstWare(data);
    default:
      return {};
  }
}

/** Everything there is to teach, cards and steps, by id: what a career keeps the ones it's had of. */
export const lessonIds = ({ lessons: { cards, steps } }: GameData): string[] => [
  ...cards.map((c) => c.id),
  ...steps.map((s) => s.id),
];

/** All the cards and steps that somebody this far along has no use for, for a career that didn't get here by way of them. */
export const longSince = (data: GameData, career: Career): string[] => {
  const { cards, steps } = data.lessons;
  // How to do any of it is the first two days' work.
  const knows = career.day > 2 || career.done.length > 2;
  return [
    ...cards.filter((card) => RULES[card.when].past(data, career, card)).map((card) => card.id),
    ...(knows ? steps.map((step) => step.id) : []),
  ];
};
