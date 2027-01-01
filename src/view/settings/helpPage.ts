import type { GameData } from '../../data';
import type { Page } from './deck';
import { PAGE_ICONS } from './icons';
import { button, find, sheet, Switch } from './rows';
import type { SettingsHooks, SettingsSaved } from './settings';

/** Things worth knowing, telling somebody what's wrong, and what's only for now and then. */
export class HelpPage implements Page {
  readonly id = 'help';
  readonly name = 'Help';
  readonly icon = PAGE_ICONS.help;
  readonly el: HTMLElement;
  readonly #install: HTMLElement;
  readonly #share: HTMLElement;
  readonly #said: HTMLElement;

  constructor(
    data: GameData,
    saved: SettingsSaved,
    may: { tune: boolean; preview: boolean },
    hooks: SettingsHooks,
  ) {
    const { keepDays } = data.logs.upload;
    this.el = sheet(
      'help',
      `<div class="col"><div class="acts learn"></div><h3>Hints</h3><ul class="hints"></ul></div>
      <div class="col">
        <h3>Something wrong?</h3>
        <div class="acts one"></div>
        <h3>Playtest log</h3>
        <p>Times, scoops, frame rate and what kind of device this is. It stays here unless you send or save it. Sent logs are deleted after ${keepDays} days.${may.preview ? ' This is a test link, so it also sends a report by itself when the game stutters badly or breaks, and tells you.' : ''}</p>
        <div class="acts two"></div>
        <p class="log-said" role="status"></p>
        <div class="acts three"></div>
        <p class="share" hidden>To install it, tap your browser's Share button, then Add to Home Screen.</p>
        <div class="opts"></div>
      </div>`,
    );
    this.#said = find(this.el, '.log-said');
    this.#share = find(this.el, '.share');
    this.#install = button('Install the game', hooks.install, 'install');
    // Career's own, to read again, be shown once more, or skip.
    find(this.el, '.learn').append(button('Lessons', hooks.lessons, 'to-lessons'));
    find(this.el, '.one').append(button('Report a problem', hooks.report, 'tell'));
    const send = button(
      'Send it',
      () => {
        send.disabled = true;
        this.#said.textContent = 'Sending\u2026';
        void hooks.sendLog().then((how) => {
          send.disabled = false;
          this.#tell(how);
        });
      },
      'send-log',
    );
    const save = button(
      'Save to a file',
      () => {
        void hooks.saveLog().then((how) => {
          this.#tell(how);
        });
      },
      'save-log',
    );
    find(this.el, '.two').append(send, save);
    find(this.el, '.three').append(this.#install);
    if (!may.tune) return;
    const tuner = button(data.tuning.title, hooks.tuner);
    tuner.hidden = !saved.tuning;
    const tuning = new Switch(
      'Live tuning',
      'Sliders that change the car while you drive',
      saved.tuning,
      (on) => {
        saved.tuning = on;
        tuner.hidden = !on;
        hooks.tuning(on);
        hooks.save();
      },
    );
    const box = document.createElement('div');
    box.className = 'acts to-tuner';
    box.append(tuner);
    find(this.el, '.opts').append(tuning.el, box);
  }

  offers(install: 'ask' | 'share' | null): void {
    this.#share.hidden = install !== 'share';
    this.#install.hidden = install !== 'ask';
  }

  /** The hints there are for what they've got with them, as HTML. */
  hints(all: readonly string[]): void {
    find(this.el, '.hints').innerHTML = all.map((h) => `<li>${h}</li>`).join('');
  }

  left(): void {
    this.#said.textContent = '';
  }

  #tell(how: string): void {
    this.#said.textContent = how;
    this.#said.scrollIntoView({ block: 'nearest' });
  }
}
