import type { Pad } from '../input/pad';
import { buttonName, capsHtml, jobOf, type PadAction, rebind } from '../input/padLayout';
import { button, find, sheet, write } from './rows';

/** These have to be held in. The rest are a press. */
const HELD: readonly PadAction[] = ['shovel', 'report'];

export interface PadButtonsHooks {
  /** Something's been changed. */
  save: () => void;
  /** This is what a controller should have picked now. */
  pick: (el: HTMLElement) => void;
}

/**
 * Giving a controller's jobs to other buttons. They pick a job, press the button they want, and if that one's busy they're
 * told what with before anything changes. Something like this for the keyboard would sit in the same place.
 */
export class PadButtons {
  readonly el: HTMLElement;
  readonly #pad: Pad;
  readonly #hooks: PadButtonsHooks;
  readonly #waitMs: number;
  readonly #says: HTMLElement;
  readonly #answers: HTMLElement;
  readonly #reset: HTMLButtonElement;
  readonly #rows = new Map<PadAction, HTMLButtonElement>();
  /** The job that's waiting for a button. */
  #waiting: PadAction | null = null;
  #gaveUp: ReturnType<typeof setTimeout> | undefined;

  constructor(pad: Pad, waitS: number, hooks: PadButtonsHooks) {
    this.#pad = pad;
    this.#hooks = hooks;
    this.#waitMs = waitS * 1000;
    this.el = sheet(
      'pad-buttons',
      `<div class="told"><p aria-live="polite"></p><div class="acts answers" hidden></div></div><div class="jobs"></div>`,
    );
    this.#says = find(this.el, '.told p');
    this.#answers = find(this.el, '.answers');
    this.#reset = button('Back to normal', () => {
      this.#askReset();
    });
    const jobs = find(this.el, '.jobs');
    for (const { id, name } of pad.jobs()) {
      const row = button(
        '',
        () => {
          this.#change(id);
        },
        'job',
      );
      row.dataset['job'] = id;
      row.innerHTML = `<span>${name}</span><b></b><small>Change</small>`;
      this.#rows.set(id, row);
      jobs.append(row);
    }
    this.quiet();
  }

  /** The button that puts everything back, for wherever the page has room for it. */
  get reset(): HTMLElement {
    return this.#reset;
  }

  /** What each button does right now, by the names on this controller. */
  draw(): void {
    const { brand } = this.#pad;
    for (const { id, buttons } of this.#pad.jobs()) {
      const row = this.#rows.get(id);
      if (!row) continue;
      const waits = this.#waiting === id;
      row.classList.toggle('waits', waits);
      const caps = capsHtml(
        buttons.map((b) =>
          buttonName(brand, b).replace(/ press$/, HELD.includes(id) ? ' in' : ' press'),
        ),
        true,
      );
      const holds = HELD.includes(id) && caps ? `Hold ${caps}` : caps || 'None';
      const b = find(row, 'b');
      if (waits) write(b, 'Press one\u2026');
      else b.innerHTML = holds;
      write(find(row, 'small'), waits ? 'Cancel' : 'Change');
    }
    this.#reset.hidden = !this.#pad.changed;
  }

  /** Whatever it was in the middle of is off, and nothing's changed. */
  quiet(): void {
    this.#stop();
    this.#say('Pick a job, then press the button you want for it.');
    this.draw();
  }

  #stop(): void {
    clearTimeout(this.#gaveUp);
    if (this.#waiting) this.#pad.learn = null;
    this.#waiting = null;
    this.#answers.hidden = true;
  }

  #say(text: string): void {
    write(this.#says, text);
  }

  #name(id: PadAction): string {
    return this.#pad.jobs().find((j) => j.id === id)?.name ?? '';
  }

  #change(id: PadAction): void {
    const again = this.#waiting === id;
    this.quiet();
    if (again) return;
    this.#waiting = id;
    this.#say(`Press the button you want for \u201c${this.#name(id)}\u201d.`);
    this.draw();
    // With only a controller there's no other way to call it off, since any button's an answer.
    this.#gaveUp = setTimeout(() => {
      this.quiet();
    }, this.#waitMs);
    this.#pad.learn = (pressed) => {
      this.#pressed(id, pressed);
    };
  }

  #pressed(id: PadAction, pressed: number): void {
    this.#stop();
    const binds = this.#pad.binds();
    const called = buttonName(this.#pad.brand, pressed);
    const busy = jobOf(binds, pressed, id);
    if (!busy) {
      this.#give(id, pressed);
      return;
    }
    const left = rebind(binds, id, pressed)[busy].map((b) => buttonName(this.#pad.brand, b));
    this.#ask(
      `${called} is already \u201c${this.#name(busy)}\u201d. ${left.length ? `That would be on ${left.join(' or ')} instead.` : 'That would have no button.'}`,
      'Change it',
      () => {
        this.#give(id, pressed);
      },
      this.#rows.get(id),
    );
  }

  #give(id: PadAction, pressed: number): void {
    this.#pad.bind(id, pressed);
    this.#hooks.save();
    this.quiet();
    this.#say(`\u201c${this.#name(id)}\u201d is on ${buttonName(this.#pad.brand, pressed)} now.`);
  }

  #askReset(): void {
    this.#stop();
    this.#ask(
      'Put every button back to what it did at the start?',
      'Put them back',
      () => {
        this.#pad.putBack();
        this.#hooks.save();
        this.quiet();
        this.#say('Every button is back to normal.');
      },
      this.#rows.values().next().value,
    );
  }

  /** `after` is what's picked once they've answered. */
  #ask(text: string, yes: string, does: () => void, after: HTMLElement | undefined): void {
    this.#say(text);
    const done = (then: () => void) => (): void => {
      then();
      if (after) this.#hooks.pick(after);
    };
    const go = button(yes, done(does), 'go');
    const keep = button(
      'Leave it',
      done(() => {
        this.quiet();
      }),
    );
    this.#answers.replaceChildren(go, keep);
    this.#answers.hidden = false;
    this.draw();
    this.#hooks.pick(go);
  }
}
