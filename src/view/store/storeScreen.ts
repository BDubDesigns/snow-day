import { isToy, toyIds } from '../../core/belt';
import { soldBy, toOwn, waitsFor, wares } from '../../core/career';
import type { GameData, WareId, Ware } from '../../data';
import type { Desk } from '../desk';
import { dollars, toolName, wareName } from '../jobBoard';

interface Hooks {
  /** `more`: it's one after another of the same, with the button held. */
  buy: (ware: Ware, more: boolean) => void;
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
  /** A finger or the mouse is down on the button, how long any of it has been held, and whether that bought any. */
  #down = false;
  #heldS = 0;
  #ran = false;

  constructor(root: HTMLElement, data: GameData, desk: Desk, hooks: Hooks) {
    this.#data = data;
    this.#desk = desk;
    this.#root = root;
    this.#hooks = hooks;
    root.innerHTML = `<header><button class="out">Leave<kbd></kbd></button><p class="purse"><b></b><small>saved</small></p></header>
      <article class="ware"><h3></h3><i></i><p></p><button class="buy"><span></span><kbd></kbd></button></article>
      <p class="news" role="status"></p>`;
    this.#get = (sel) => root.querySelector(sel) as HTMLElement;
    this.#get('.out').addEventListener('click', hooks.leave);
    const buy = this.#get('.buy');
    buy.addEventListener('pointerdown', () => {
      this.#down = true;
      this.#ran = false;
    });
    for (const type of ['pointerup', 'pointercancel'] as const)
      window.addEventListener(type, () => {
        this.#down = false;
      });
    buy.addEventListener('click', () => {
      // Letting go after a long press isn't one more of them.
      if (this.#ran) this.#ran = false;
      else this.buy();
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
        ? 'Have a look round. In Arcade, all of it is yours already'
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
    this.#hooks.buy(this.#ware, false);
  }

  /** Held down, they go on buying what there's no end of, one after another. */
  #more(held: boolean, dt: number): void {
    const ware = this.#ware;
    const { afterS, everyS } = this.#data.store.more;
    if (!(held || this.#down) || !ware?.each || this.#looking) {
      this.#heldS = 0;
      return;
    }
    const before = this.#heldS;
    this.#heldS += dt;
    const due = (s: number): number => Math.max(0, Math.floor((s - afterS) / everyS));
    for (let n = due(this.#heldS) - due(before); n > 0; n--) {
      if (ware.price > this.#desk.career.money) return;
      this.#ran = this.#down;
      this.#hooks.buy(ware, true);
    }
  }

  /** Puts a line up, bottom left, for a little while. */
  tell(news: string): void {
    this.#get('.news').textContent = news;
    this.#newsS = this.#data.store.newsS;
  }

  /** One frame. `keys` is what buys and what leaves on whatever they're using, or nothing on glass. */
  update(at: WareId | null, keys: { buy: string; leave: string }, held: boolean, dt: number): void {
    this.#newsS -= dt;
    this.#waitS -= dt;
    this.#get('.news').classList.toggle('on', this.#newsS > 0);
    const ware = this.#wares.find((w) => w.tool === at) ?? null;
    if (ware !== this.#ware) this.#heldS = 0;
    this.#ware = ware;
    this.#more(held, dt);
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
    const short = ware.price - money;
    const first = waitsFor(ware, this.#desk.career);
    buy.disabled = this.#looking || waits || short > 0 || first !== undefined;
    buy.classList.toggle('short', short > 0 || first !== undefined);
    this.#get('.ware h3').textContent = wareName(this.#data, ware.tool);
    this.#get('.ware i').textContent = `${dollars(ware.price)}${ware.each ? ' each' : ''}`;
    this.#get('.ware p').textContent = ware.says;
    this.#get('.buy span').textContent = this.#looking
      ? 'Yours in Arcade'
      : first
        ? `Get the ${first in this.#data.vehicles ? first : toolName(this.#data, first as WareId)} first`
        : short > 0
          ? `${dollars(short)} more to go`
          : ware.each
            ? `Buy one. You have ${String(has)}`
            : 'Buy it';
  }
}
