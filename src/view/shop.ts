import { wares } from '../core/career';
import type { GameData, ShovelId, Ware } from '../data';
import type { Desk } from './desk';
import { dollars } from './jobBoard';

interface Hooks {
  /** Stand this one up in the yard, to look at. */
  show: (tool: ShovelId) => void;
  buy: (ware: Ware) => void;
  back: () => void;
}

/**
 * The shop. What's for sale stands in the snow out in the yard, the same model they'll carry, and this is
 * only the strips of words round it. It sells whatever the data lists that they don't have yet.
 */
export class ShopScreen {
  readonly #data: GameData;
  readonly #root: HTMLElement;
  readonly #hooks: Hooks;

  constructor(root: HTMLElement, data: GameData, hooks: Hooks) {
    this.#data = data;
    this.#root = root;
    this.#hooks = hooks;
    root.innerHTML = `<header><h2>Shop</h2><p class="purse"><b></b><small>saved</small></p></header>
      <div class="wares"></div>
      <footer><button class="out">Job board</button></footer>`;
    root.querySelector('.out')?.addEventListener('click', hooks.back);
  }

  /** Brings it up to date, with one thing stood up to look at. Returns the button to have ready. */
  draw(desk: Desk, showing?: ShovelId): HTMLButtonElement {
    const { money } = desk.career;
    const all = wares(this.#data, desk.career);
    const up = all.find((w) => w.tool === showing) ?? all.find((w) => w.price <= money) ?? all[0];
    if (up) this.#hooks.show(up.tool);
    (this.#root.querySelector('.purse b') as HTMLElement).textContent = dollars(money);
    const list = this.#root.querySelector('.wares') as HTMLElement;
    list.innerHTML = '';
    let ready = this.#root.querySelector('.out') as HTMLButtonElement;
    for (const ware of all) {
      const { tool, says, price } = ware;
      const el = document.createElement('article');
      const say = (tag: string, text: string): HTMLElement => {
        const part = document.createElement(tag);
        part.textContent = text;
        el.append(part);
        return part;
      };
      say('h3', this.#data.tools.shovels[tool].name);
      say('i', dollars(price));
      const act = document.createElement('button');
      if (ware === up) {
        say('p', says);
        act.disabled = price > money;
        act.textContent = act.disabled ? `${dollars(price - money)} more to go` : 'Buy it';
        act.addEventListener('click', () => {
          this.#hooks.buy(ware);
        });
        if (!act.disabled) ready = act;
      } else {
        act.textContent = 'Take a look';
        act.addEventListener('click', () => {
          this.draw(desk, tool);
        });
      }
      el.append(act);
      list.append(el);
    }
    return ready;
  }
}
