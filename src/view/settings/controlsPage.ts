import type { DeviceKind } from '../input/moves';
import type { Pad } from '../input/pad';
import type { PadAction } from '../input/padLayout';
import type { Page } from './deck';
import { PAGE_ICONS } from './icons';
import { PadButtons } from './padButtons';
import { button, find, sheet, write } from './rows';
import type { SettingsHooks } from './settings';

/** What one button does, and what it's called. `job`: on a controller, it can be given to another one. */
export type Press = readonly [does: string, press: string, job?: PadAction];

const TITLES: Record<DeviceKind, string> = {
  touch: 'Buttons on the screen',
  keys: 'Keyboard and mouse',
  pad: 'Your controller',
};

/**
 * What everything does, for whatever they've got in their hands. A controller's jobs can be moved about right here
 * (padButtons.ts). The keyboard's and the ones on the glass are only listed, till there's something like that for them:
 * it goes in `#change`, by the device it's for.
 */
export class ControlsPage implements Page {
  readonly id = 'controls';
  readonly name = 'Controls';
  readonly icon = PAGE_ICONS.controls;
  readonly el: HTMLElement;
  readonly #change: Partial<Record<DeviceKind, PadButtons>> = {};
  readonly #hooks: SettingsHooks;
  readonly #learnS: number;
  #using: DeviceKind = 'touch';

  constructor(learnS: number, hooks: SettingsHooks) {
    this.#hooks = hooks;
    this.#learnS = learnS;
    this.el = sheet(
      'controls',
      `<div class="head"><h3></h3><div class="acts tools"></div></div><p class="pairing">Got a controller? Pair it, then press any button on it. Its buttons come up here, and you can change what each one does.</p><div class="change"></div><h3 class="rest" hidden>Always the same</h3><ul class="presses"></ul>`,
    );
    find(this.el, '.tools').append(button('Controller test', hooks.test, 'testing'));
  }

  meet(pad: Pad): void {
    const { save, pick } = this.#hooks;
    const change = new PadButtons(pad, this.#learnS, { save, pick });
    this.#change.pad = change;
    find(this.el, '.tools').prepend(change.reset);
    change.reset.hidden = true;
  }

  /** What every button does now, on what they're using. */
  draw(using: DeviceKind, presses: readonly Press[]): void {
    const change = this.#change[using];
    if (using !== this.#using) this.left();
    this.#using = using;
    write(find(this.el, 'h3'), TITLES[using]);
    find(this.el, '.pairing').hidden = using === 'pad';
    find(this.el, '.rest').hidden = !change;
    const box = find(this.el, '.change');
    if (change && !change.el.isConnected) box.replaceChildren(change.el);
    else if (!change) box.replaceChildren();
    change?.draw();
    if (this.#change.pad && using !== 'pad') this.#change.pad.reset.hidden = true;
    find(this.el, '.presses').innerHTML = presses
      .filter(([, press, job]) => press && !(change && job))
      .map(([does, press]) => `<li><span>${does}</span><b>${press}</b></li>`)
      .join('');
  }

  left(): void {
    this.#change[this.#using]?.quiet();
  }
}
