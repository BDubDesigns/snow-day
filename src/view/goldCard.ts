import { type Career, type Goal, type GoldSpot, type Today, wants } from '../core/career';
import { isToy } from '../core/belt';
import type { GameData, Neighbor, VehicleId, WareId } from '../data';
import { cardPicture, pictureOf } from './cardPictures';
import { atStart, dollars, inWords, missionOf, ofName, toolName } from './jobBoard';
import { toolPicture } from './toolPictures';

/** What the place for what's next says, over the jobs on the board, while there's no mission in with them. */
export interface GoldCard {
  title: string;
  says: string;
  /** What's in its picture. One of a yard fills the frame, and one of a tool stands in it. */
  picture: string | undefined;
  of: 'yard' | 'tool';
  /** How much of it they've saved (0 to 1), for something they can't pay for yet. */
  saved?: number;
  /** Where pressing it takes them: into the store or the garage, or off to wherever on the map it stands. Without one it's only to be read. */
  go?: { in: 'store' | 'garage' } | { to: string };
}

const isVehicle = (data: GameData, what: Goal['what']): what is VehicleId => what in data.vehicles;

/** What something they're saving for is called, in the middle of a sentence. */
export function goalName(data: GameData, what: Goal['what']): string {
  if (isVehicle(data, what)) return data.vehicles[what].name.toLowerCase();
  if (what === 'plow' || what === 'thrower') return data[what].sale.name.toLowerCase();
  return toolName(data, what);
}

/** Where it's sold, if that isn't the store: somewhere on the map. */
const soldAt = (data: GameData, what: Goal['what']): string | null =>
  isVehicle(data, what)
    ? data.vehicles[what].stands.at
    : what === 'plow' || what === 'thrower'
      ? data[what].sale.stands.at
      : null;

/** The same, in words: "at the store". */
export const goalAt = (data: GameData, what: Goal['what']): string =>
  soldAt(data, what) === 'bar' ? 'at the Plowed Inn' : 'at the store';

/** It's only some of what that costs, which is when whoever's selling it calls. */
export const halfway = ({ for: who }: Pick<Goal, 'for'>): boolean => !!who && !who.needs;

/** Whoever's selling what they're saving for, if that's who the next mission's for: "Mr. Larch's". */
export const sellerOf = ({
  what,
  for: who,
}: Pick<Goal, 'what'> & { for?: Neighbor | undefined }): string | null =>
  who && (what === 'plow' || what === 'thrower') && who.needs === what ? ofName(who.name) : null;

/** What the money's for, to go after how much it is: whose mission needs it, or what it'll do once those are all done. */
function why(data: GameData, goal: Goal): string {
  const { what, for: who } = goal;
  if (halfway(goal)) return 'and then the owner calls you';
  if (who?.needs === what) return `for ${inWords(missionOf(who.name))}`;
  if (who) return `to carry a ${toolName(data, who.needs as WareId)} to ${who.name}'s`;
  if (what === 'plow') return 'to plow a whole road with';
  return what === 'thrower' ? 'for what no plow gets through' : 'to carry every tool you have';
}

/** What to get on with till the morning. */
export const tillThen = (today: Today): string =>
  today.is === 'bed'
    ? 'Go to sleep, and it\u2019s on the board in the morning'
    : 'Take any job till then';

/** Somewhere that's quicker with what they've just bought, for a hint and not as the one job to take (Brandon's playtest, Jan 1). */
const quicker = (data: GameData, today: Today): string =>
  today.is === 'try'
    ? `. Your ${toolName(data, today.tool)} would be quick at ${inWords(ofName(today.at.name))}`
    : '';

const yardOf = (data: GameData, { storm }: Career, n: Neighbor): string | undefined =>
  cardPicture(pictureOf(n), storm, data.career.parts[0] ?? 'morning');

/** What goes in that place. Null when that's the mission itself, which has a card of its own. */
export function goldCard(data: GameData, career: Career, spot: GoldSpot): GoldCard | null {
  switch (spot.is) {
    case 'ready':
      return null;
    case 'load':
      return {
        title: `Load the ${toolName(data, spot.tool as WareId)}`,
        says: "It's in the garage, and not in the car yet",
        ...{ picture: toolPicture(spot.tool), of: 'tool', go: { in: 'garage' } },
      };
    case 'buy': {
      const { tool, price } = spot.ware;
      const who = wants(data, career, tool);
      // It's going to freeze, whether they have this or not.
      if (who?.mission?.freeze?.buy === tool)
        return {
          title: `Get the ${toolName(data, tool)}`,
          says: `It freezes hard tonight, and this melts ice. It's ${dollars(price)}`,
          ...{ picture: toolPicture(tool), of: 'tool', go: { in: 'store' } },
        };
      return {
        title: `Get the ${toolName(data, tool)}`,
        says: `It's your next step: ${dollars(price)}${who ? `, and you need it for ${inWords(missionOf(who.name))}` : ' at the store'}`,
        ...{ picture: toolPicture(tool), of: 'tool', go: { in: 'store' } },
      };
    }
    case 'tomorrow': {
      const { neighbor } = spot;
      // Somebody they've been to already today, or missed.
      const again = career.calls.includes(neighbor.id);
      // Nothing about what it pays: next to the jobs there are till then, it reads as if those paid that (Brandon's playtest, Jan 1).
      return {
        title: `${atStart(neighbor.name)} ${again ? 'is back' : 'calls'} tomorrow`,
        says: tillThen(spot.today) + quicker(data, spot.today),
        ...{ picture: yardOf(data, career, neighbor), of: 'yard' },
      };
    }
    case 'news': {
      const [first] = data.career.neighbors;
      return {
        title: 'Watch the weather tomorrow',
        says: `There's talk of a big freeze. ${spot.today.is === 'bed' ? 'Go to sleep, and it\u2019ll be on TV' : tillThen(spot.today)}`,
        ...{ picture: first && yardOf(data, career, first), of: 'yard' },
      };
    }
    case 'save': {
      const { what, price } = spot.goal;
      const name = goalName(data, what);
      const reason = why(data, spot.goal);
      const drives = isVehicle(data, what) || what === 'plow' || what === 'thrower';
      const picture = drives
        ? what === 'truck'
          ? cardPicture('forSale', 'fresh', 'midday')
          : cardPicture(what === 'thrower' ? 'drift' : 'sides', career.storm, 'midday')
        : isToy(what)
          ? undefined
          : toolPicture(what);
      const card = { picture, of: drives ? 'yard' : 'tool' } as const;
      const at = soldAt(data, what);
      const seller = sellerOf(spot.goal);
      if (career.money < price)
        return {
          ...card,
          title: halfway(spot.goal)
            ? `Save ${dollars(price)} toward the ${name}`
            : `Saving for ${seller ?? 'the'} ${name}`,
          says: `${dollars(career.money)} of ${dollars(price)}, ${seller ? `and it's ${goalAt(data, what)}` : reason}`,
          saved: career.money / price,
        };
      return {
        ...card,
        title: seller ? `Buy ${seller} ${name}` : `Get the ${name}`,
        says: seller
          ? `It's ${dollars(price)}. He's right beside it, ${goalAt(data, what)}`
          : `It's ${dollars(price)}, ${reason}`,
        go: at === null ? { in: 'store' } : { to: at },
      };
    }
    case 'snow':
      return {
        title: `${atStart(spot.neighbor.name)} calls after the next big snow`,
        says: 'Take any job till then',
        ...{ picture: yardOf(data, { ...career, storm: spot.storm }, spot.neighbor), of: 'yard' },
      };
    case 'done':
      return {
        title: "That's every mission in town",
        says: 'Everybody you helped still calls, so take the jobs you like',
        ...{ picture: cardPicture('manor', career.storm, 'midday'), of: 'yard' },
      };
  }
}
