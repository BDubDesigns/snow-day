import { inHand } from '../core/belt';
import { leftOf, perDollar } from '../core/purse';
import type { GameState } from '../core/state';
import type { Fuel, GameData } from '../data';
import { dollars } from './jobBoard';

/** How long the dollar that's just gone hangs about (s). */
const GONE_S = 0.9;

/** With less than this left for ice melt, it's as good as gone (dollars). */
const LOW = 2;

/** What a dollar's worth of ice melt reads as (lb). */
const amount = (lb: number): string => (lb === 0.5 ? 'a half pound' : `for ${String(lb)} lb`);

/** What a second of gas left in the tank reads as. */
const clock = (s: number): string =>
  `${String(Math.floor(s / 60))}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * The little strip by the ring that says what the thing in their hands costs: what they've saved and how fast it goes, with
 * every dollar dropping off it as it's spent, or how many firecrackers are left. It's only there with one of those in hand.
 */
export class CostTag {
  readonly el = document.createElement('p');
  readonly #data: GameData;
  #shown = '';
  #goneS = 0;

  constructor(data: GameData) {
    this.#data = data;
    this.el.className = 'cost';
    this.el.innerHTML = '<b></b><small></small><i aria-hidden="true">-$1</i>';
  }

  /** What's in hand that costs something, if it does. */
  static uses(state: GameState): Fuel | null {
    const { player: p, motor } = state;
    if (!state.purse || motor?.on) return null;
    return p.salting ? 'melt' : p.shovel === 'blower' ? 'gas' : null;
  }

  /** Another dollar's gone. */
  spent(): void {
    this.#goneS = GONE_S;
    // Starts the little drop over, even with the last one still on its way.
    this.el.classList.remove('less');
    this.el.getBoundingClientRect();
    this.el.classList.add('less');
  }

  update(state: GameState, away: boolean, dt: number): void {
    if (this.#goneS > 0 && (this.#goneS -= dt) <= 0) this.el.classList.remove('less');
    const [sum, how, low] = away ? ['', '', false] : this.#says(state);
    const now = [sum, how, String(low)].join();
    if (now === this.#shown) return;
    this.#shown = now;
    this.el.classList.toggle('on', sum !== '');
    // The words stay put while it fades.
    if (!sum) return;
    this.el.classList.toggle('low', low);
    (this.el.querySelector('b') as HTMLElement).textContent = sum;
    (this.el.querySelector('small') as HTMLElement).textContent = how;
  }

  #says(state: GameState): [sum: string, how: string, low: boolean] {
    const { purse } = state;
    const { gasPerMin } = this.#data.career;
    const what = CostTag.uses(state);
    if (!purse || state.motor?.on) return ['', '', false];
    if (what) {
      const { money } = purse;
      // The first tank comes with the machine, and it's only once that's gone that it starts to cost.
      if (what === 'gas' && purse.credit.gas > 1)
        return [
          clock(purse.credit.gas * perDollar(this.#data, 'gas')),
          'of gas in the tank',
          false,
        ];
      return what === 'melt'
        ? [dollars(money), `Ice melt, $1 ${amount(perDollar(this.#data, 'melt'))}`, money < LOW]
        : [dollars(money), `Gas, ${dollars(gasPerMin)} a minute`, money < gasPerMin];
    }
    const { toy } = state.player;
    if (!toy || inHand(state) !== toy) return ['', '', false];
    const left = leftOf(state, toy);
    return [String(left), 'left', left === 0];
  }
}
