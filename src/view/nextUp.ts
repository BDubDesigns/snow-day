import { goldSpot, wants, type Career, type Offer } from '../core/career';
import type { GameData, WareId } from '../data';
import { goalAt, goalName, halfway, sellerOf, tillThen } from './goldCard';
import { dollars, dueBy, missionOf, inWords, toolName, wareName } from './jobBoard';

/** What's next and what that waits on, in a few words each. It's the place for that on the board (goldCard.ts), said anywhere else. */
export interface NextUp {
  title: string;
  says: string;
}

/** What's next for them, wherever they are. `out` is the job they're on. There's always something. */
export function nextUp(data: GameData, career: Career, out: Offer | null): NextUp {
  const due = (offer: Offer): string => {
    const by = dueBy(data, offer);
    return by && `, due by ${by}`;
  };
  if (out?.story)
    return { title: missionOf(out.neighbor.name), says: `You're on it now${due(out)}` };
  const spot = goldSpot(data, career);
  switch (spot.is) {
    case 'load':
      return {
        title: `Load the ${toolName(data, spot.tool as WareId)}`,
        says: "It's in the garage, and not in the car yet",
      };
    case 'ready':
      return {
        title: missionOf(spot.offer.neighbor.name),
        says: `It's on the job board${due(spot.offer)}${withoutMelt(data, career, spot.offer)}`,
      };
    case 'news':
      return {
        title: 'Watch the morning weather',
        says:
          out || spot.today.is !== 'bed'
            ? `There's talk of a freeze. ${out ? 'Finish up here first' : tillThen(spot.today)}`
            : 'Go to sleep, and it\u2019ll be on TV',
      };
    case 'tomorrow':
      return {
        title: missionOf(spot.neighbor.name),
        says:
          out || spot.today.is !== 'bed'
            ? `Tomorrow morning. ${out ? 'Finish up here first' : tillThen(spot.today)}`
            : tillThen(spot.today),
      };
    case 'snow':
      return { title: missionOf(spot.neighbor.name), says: 'It comes in after the next big snow' };
    case 'buy':
    case 'save': {
      const goal =
        spot.is === 'save'
          ? spot.goal
          : {
              what: spot.ware.tool,
              price: spot.ware.price,
              for: wants(data, career, spot.ware.tool),
            };
      const { price, for: who } = goal;
      const freezes = who?.mission?.freeze?.buy === goal.what;
      const costs = `${dollars(price)}, ${career.money < price ? `you have ${dollars(career.money)}` : goalAt(data, goal.what)}`;
      if (spot.is === 'save' && halfway(spot.goal) && who)
        return {
          title: `Save ${dollars(price)} toward the ${goalName(data, goal.what)}`,
          says: `You have ${dollars(career.money)}. Then ${inWords(missionOf(who.name))}`,
        };
      return {
        title: `Get ${sellerOf(goal) ?? 'the'} ${goalName(data, goal.what)}`,
        says: `${costs}${freezes ? '. It freezes tonight' : who ? `. Then ${inWords(missionOf(who.name))}` : ''}`,
      };
    }
    case 'done':
      return { title: "Every mission's done", says: 'Take whatever jobs you like' };
  }
}

/** For solid ice, with nothing to melt it: it can be chopped, but there's an easier way. */
function withoutMelt(data: GameData, { tools }: Career, { mission }: Offer): string {
  const ware = data.career.shop.find((w) => w.tool === mission?.freeze?.buy);
  return ware && !tools.some((t) => t === ware.tool)
    ? `. ${wareName(data, ware.tool)}, ${dollars(ware.price)}, makes it easy`
    : '';
}

/** The line itself: small, and only ever redrawn when it says something else. One goes up over the yard and one in Settings. */
export class NextLine {
  readonly el = document.createElement('p');
  readonly #data: GameData;
  #for: readonly unknown[] = [];
  /** What it says. Null while there's nothing. */
  says: NextUp | null = null;

  constructor(data: GameData) {
    this.#data = data;
    this.el.className = 'next-up';
    this.el.hidden = true;
  }

  /** Null for anywhere that isn't Career. Returns whether it changed. */
  update(career: Career | null, out: Offer | null): boolean {
    // Working it out takes dealing tomorrow's board, so it's only when they've done something.
    if (this.#for[0] === career && this.#for[1] === out) return false;
    this.#for = [career, out];
    this.says = career && nextUp(this.#data, career, out);
    this.el.hidden = !this.says;
    const { title = '', says = '' } = this.says ?? {};
    this.el.replaceChildren(
      ...[
        ['i', 'Next'],
        ['b', title],
        ['small', says],
      ].map(([tag, text]) => {
        const part = document.createElement(tag as 'b');
        part.textContent = text as string;
        return part;
      }),
    );
    return true;
  }
}
