import type { GameData, Hour, Lesson, LessonWhen, Neighbor } from '../data';
import { affordable, type Career, lastNight, type Offer, offers } from './career';
import { houseOf } from './house';

// Which card about something new is due, if any (src/data/lessons.ts has the cards themselves). No drawing in here.

/** Where they are: at the board, or in the yard of the job they've gone out on. */
export type Moment = { at: 'board' } | { at: 'yard'; out: Offer };

/** What a card can put in the gaps in its words. */
interface Words {
  who?: string;
  by?: Hour | undefined;
  tool?: string;
}

interface Rule {
  /** What it has to say if it's the time for it, or null if it isn't. */
  due: (data: GameData, career: Career, card: Lesson, moment: Moment) => Words | null;
  /** That's behind them by now, so a career from before there were any cards doesn't get it. */
  past: (data: GameData, career: Career, card: Lesson) => boolean;
}

const isDriveway = (data: GameData, { needs, house }: Neighbor): boolean =>
  needs === 'blower' && houseOf(data, house).job?.area === 'driveway';

const RULES: Record<LessonWhen, Rule> = {
  // Whoever calls between the first job and the day everybody does.
  fewCall: {
    due: (data, career) => {
      const { few } = data.career.firstDays;
      const there = offers(data, career).map((o) => o.neighbor.id);
      return career.everybody === null && few.every((id) => there.includes(id)) ? {} : null;
    },
    past: (_, { everybody }) => everybody !== null,
  },
  goldDue: {
    due: (data, career) => {
      const offer = offers(data, career).find((o) => o.gold && o.by);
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
      const next = affordable(data, career);
      return next && next === data.career.shop[0] ? { tool: next.tool } : null;
    },
    past: (data, { tools }) => data.career.shop.slice(0, 1).some((w) => tools.includes(w.tool)),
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
    if (card.at !== moment.at || career.taught.includes(card.id)) continue;
    const words = RULES[card.when].due(data, career, card, moment);
    if (words) return { card, words };
  }
  return null;
}

/** All the cards that somebody this far along has no use for, for a career that didn't get here by way of them. */
export const longSince = (data: GameData, career: Career): string[] =>
  data.lessons.cards
    .filter((card) => RULES[card.when].past(data, career, card))
    .map((card) => card.id);
