import type { GameData } from '../../data';
import { AUTO, type Graphics } from '../graphics';
import type { Page } from './deck';
import { PAGE_ICONS } from './icons';
import { find, sheet, Switch } from './rows';
import type { SettingsHooks, SettingsSaved } from './settings';

/** How much is drawn, and on how much of the screen. */
export class GraphicsPage implements Page {
  readonly id = 'graphics';
  readonly name = 'Graphics';
  readonly icon = PAGE_ICONS.graphics;
  readonly el: HTMLElement;
  readonly #full: Switch;

  constructor(data: GameData, saved: SettingsSaved, graphics: Graphics, hooks: SettingsHooks) {
    const levels = [{ id: AUTO, name: 'Auto' }, ...data.graphics.levels];
    this.el = sheet(
      'drawn',
      `<div class="graphics"><span><b>How much is drawn</b><small>Auto finds what this device can do, and keeps an eye on it</small></span><div class="levels" role="group" aria-label="Graphics">${levels.map((l) => `<button type="button" data-level="${l.id}">${l.name}${l.id === AUTO ? '<span></span>' : ''}</button>`).join('')}</div></div><div class="opts"></div>`,
    );
    const buttons = [...this.el.querySelectorAll<HTMLButtonElement>('.levels button')];
    const level = (): void => {
      const { pick, name } = graphics;
      for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset['level'] === pick));
      // What it's picked, right there on the button.
      find(this.el, `[data-level='${AUTO}'] span`).textContent = pick === AUTO ? ` (${name})` : '';
    };
    level();
    graphics.onChange = level;
    for (const b of buttons)
      b.addEventListener('click', () => {
        graphics.pick = b.dataset['level'] ?? AUTO;
        level();
      });
    this.#full = new Switch('Full screen', 'No bars around the edge', saved.full, (on) => {
      saved.full = on;
      hooks.full(on);
      hooks.save();
    });
    this.#full.el.classList.add('full-row');
    const rate = new Switch('Show frame rate', 'A small number up at the top', saved.fps, (on) => {
      saved.fps = on;
      hooks.fps(on);
      hooks.save();
    });
    find(this.el, '.opts').append(this.#full.el, rate.el);
  }

  /** Whether this device can do it at all. */
  canFill(can: boolean): void {
    this.#full.el.hidden = !can;
  }

  /** The screen's been filled, or let go of, some other way. */
  filled(on: boolean): void {
    this.#full.show(on);
  }
}
