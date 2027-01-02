import { isToy, toyIds } from '../../core/belt';
import { bunches, soldBy, toOwn, waitsFor, wares } from '../../core/career';
import type { GameData, WareId, Ware } from '../../data';
import type { Desk } from '../desk';
import { dollars, toolName, wareName } from '../jobBoard';

interface Hooks {
  /** `n` of them, if it's sold by the piece. */
  buy: (ware: Ware, n: number) => void;
  leave: () => void;
}

/**
 * The words over the store: whose it is, what they've saved, and a card about whatever they're looking at.
 * It sits round the edges, so the room and the wall of tools stay in plain sight.
 */
export class StoreScreen {
  readonly #data: GameData;
  readonly #desk: Desk;
  readonly #root: HTMLElement;
  readonly #hooks: Hooks;
  readonly #get: (sel: string) => HTMLElement;
  /** What the card's about right now. */
  #ware: Ware | null = null;
  /** They're only here to look, since every tool's theirs already. */
  #looking = false;
  #newsS = 0;
  /** The toys are out in Arcade too. */
  #toys = false;
  /** How long till they can buy something else. */
  #waitS = 0;
  #drawn = '';
  /** How many at a time they've picked, of what's sold by the piece. */
  #wanted = 10;

  constructor(root: HTMLElement, data: GameData, desk: Desk, hooks: Hooks) {
    this.#data = data;
    this.#desk = desk;
    this.#root = root;
    this.#hooks = hooks;
    root.innerHTML = `<header><button class="out">Leave<kbd></kbd></button><p class="purse"><b></b><small>saved</small></p></header>
      <article class="ware"><h3></h3><i></i><p></p><div class="bunch" role="group" aria-label="How many"></div><button class="buy"><span></span><kbd></kbd></button></article>
      <p class="news" role="status"></p>`;
    this.#get = (sel) => root.querySelector(sel) as HTMLElement;
    this.#get('.out').addEventListener('click', hooks.leave);
    this.#get('.buy').addEventListener('click', () => {
      this.buy();
    });
  }

  /** What's still on the wall. */
  get left(): WareId[] {
    return this.#wares.map((w) => w.tool);
  }

  /** What they're looking at. */
  get at(): WareId | null {
    return this.#ware?.tool ?? null;
  }

  get #wares(): Ware[] {
    if (!this.#looking) return wares(this.#data, this.#desk.career);
    return this.#data.career.shop.filter((w) => !w.each || this.#toys);
  }

  /** `looking`: they've come in out of Arcade, where there's nothing to save up for. `more`: there's something for sale out front as well. `toys`: those are theirs in Arcade by now. */
  open(looking = false, more = false, toys = false): void {
    this.#looking = looking;
    this.#toys = toys;
    this.#get('.purse').hidden = looking;
    this.#drawn = '';
    this.#ware = null;
    this.#waitS = 0;
    this.tell(
      looking
        ? 'Have a look around. In Arcade, all of it is yours already'
        : toOwn(this.#data, this.#desk.career).length
          ? more
            ? "Walk up to a tool for a closer look. There's a truck for sale out front, too"
            : this.left.includes('blower')
              ? "Walk up to a tool for a closer look. The snowblower's in the front window"
              : 'Walk up to a tool for a closer look'
          : more
            ? "You've bought it all! Except the truck out front"
            : "You've bought it all!",
    );
    // What used to hang on that empty peg, said the first time they find it's gone.
    const gone = looking ? undefined : toyIds.find((t) => soldBy(this.#data, this.#desk.career, t));
    if (gone && !this.#toldGone)
      this.tell(
        `No more ${toolName(this.#data, gone)} here. Word is there's a guy at the Plowed Inn, after dark`,
      );
    this.#toldGone = gone !== undefined;
    this.#root.hidden = false;
  }
  #toldGone = false;

  close(): void {
    this.#root.hidden = true;
  }

  /** Buys what they're looking at, if they've the money. */
  buy(): void {
    const { career } = this.#desk;
    if (this.#looking || !this.#ware || this.#waitS > 0 || waitsFor(this.#ware, career)) return;
    if (this.#ware.price > career.money) return;
    // Of some things they'll want a pocketful.
    this.#waitS = this.#ware.each ? 0 : this.#data.store.againS;
    this.#hooks.buy(this.#ware, this.#count);
  }

  /** More of them at a time, or fewer. Going `round`, the most is followed by the fewest. */
  howMany(by: 1 | -1, round: boolean): void {
    const sizes = this.#sizes;
    if (sizes.length < 2) return;
    const at = sizes.indexOf(this.#count) + by;
    const n = round ? (at + sizes.length) % sizes.length : at;
    this.#wanted = sizes[Math.max(0, Math.min(sizes.length - 1, n))] ?? 1;
  }

  /** How many at a time they can buy of what they're looking at. Empty if it isn't sold by the piece, or they can't buy any. */
  get #sizes(): number[] {
    const ware = this.#ware;
    return ware?.each && !this.#looking ? bunches(ware, this.#desk.career.money) : [];
  }

  /** How many it is now: what they last picked, or as near under that as they've the money for. */
  get #count(): number {
    const sizes = this.#sizes;
    return sizes.filter((n) => n <= this.#wanted).at(-1) ?? sizes[0] ?? 1;
  }

  /** Puts a line up, bottom left, for a little while. */
  tell(news: string): void {
    this.#get('.news').textContent = news;
    this.#newsS = this.#data.store.newsS;
  }

  /** One frame. `keys` is what buys, what leaves and what changes how many on whatever they're using, or nothing on glass. */
  update(at: WareId | null, keys: { buy: string; leave: string; more: string }, dt: number): void {
    this.#newsS -= dt;
    this.#waitS -= dt;
    this.#get('.news').classList.toggle('on', this.#newsS > 0);
    const ware = this.#wares.find((w) => w.tool === at) ?? null;
    this.#ware = ware;
    const { money, stash } = this.#desk.career;
    const has = ware && isToy(ware.tool) ? (stash[ware.tool] ?? 0) : 0;
    // Test hook: what they're looking at.
    this.#root.dataset['at'] = ware?.tool ?? '';
    this.#get('.ware').classList.toggle('on', ware !== null);
    // The words stay put while the card fades.
    const waits = this.#waitS > 0;
    const key = JSON.stringify([
      ware?.tool,
      money,
      keys,
      this.#looking,
      this.left.length,
      waits,
      has,
      this.#count,
    ]);
    if (key === this.#drawn) return;
    this.#drawn = key;
    this.#get('.purse b').textContent = dollars(money);
    this.#get('.out kbd').textContent = keys.leave;
    this.#get('.buy kbd').textContent = keys.buy;
    const buy = this.#get('.buy') as HTMLButtonElement;
    if (!ware) {
      buy.disabled = true;
      return;
    }
    const n = this.#count;
    this.#drawSizes(keys.more, n);
    const short = ware.price - money;
    const first = waitsFor(ware, this.#desk.career);
    buy.disabled = this.#looking || waits || short > 0 || first !== undefined;
    buy.classList.toggle('short', short > 0 || first !== undefined);
    this.#get('.ware h3').textContent = wareName(this.#data, ware.tool);
    this.#get('.ware i').textContent = `${dollars(ware.price)}${ware.each ? ' each' : ''}`;
    this.#get('.ware p').textContent = ware.each
      ? `${ware.says} You have ${has ? String(has) : 'none'}.`
      : ware.says;
    this.#get('.buy span').textContent = this.#looking
      ? 'Yours in Arcade'
      : first
        ? `Get the ${first in this.#data.vehicles ? first : toolName(this.#data, first as WareId)} first`
        : short > 0
          ? `${dollars(short)} more to go`
          : ware.each
            ? `Buy ${String(n)} for ${dollars(n * ware.price)}`
            : 'Buy it';
  }
  /** One button for each of how many they can buy at a time, with the one it is now pressed in. */
  #drawSizes(key: string, now: number): void {
    const row = this.#get('.bunch');
    const sizes = this.#sizes;
    row.hidden = sizes.length < 2;
    row.replaceChildren(
      Object.assign(document.createElement('kbd'), { textContent: key }),
      ...sizes.map((n) => {
        const el = document.createElement('button');
        el.textContent = String(n);
        el.setAttribute('aria-pressed', String(n === now));
        el.addEventListener('click', () => {
          this.#wanted = n;
        });
        return el;
      }),
    );
  }
}
