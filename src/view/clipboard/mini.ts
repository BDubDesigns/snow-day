import type { Job } from '../../core/job';
import { noteFor, percentFor } from './sheet';

const BOX = `<svg viewBox="0 0 30 26" fill="none" stroke="#2c3a4e" stroke-width="1.7" aria-hidden="true"><rect x="2" y="7" width="17" height="17" rx="1.5"/><path class="ghost" d="M5 15c2 1 3 3 5 6 3-7 6-12 13-17"/><path class="check" pathLength="1" d="M5 15c2 1 3 3 5 6 3-7 6-12 13-17"/></svg>`;

/** What holds the paper on: the same clip as the one in their hands, seen from a way off. */
const CLIP = `<svg class="jaw" viewBox="0 0 46 14" fill="#c9ced4" stroke="#7f8791" aria-hidden="true"><rect x="13" y="0" width="20" height="7" rx="2.5"/><rect x="3" y="4" width="40" height="9" rx="2.5"/></svg>`;

/**
 * The clipboard as a little card at the side of the screen: each part of the job, how far along it is, and
 * whether it's got its check. A tap on it brings the real one up. It draws nothing between changes.
 */
export class Mini {
  readonly el = document.createElement('button');
  #shown = '';
  #job: Job | null = null;

  constructor() {
    this.el.className = 'clip';
    this.el.setAttribute('aria-label', 'Clipboard');
  }

  /** What brings the clipboard up on whatever they're using, for once there's something to sign. Empty for a finger. */
  press(cap: string): void {
    if (cap === this.#press) return;
    this.#press = cap;
    this.#cap();
  }
  #press = '';

  #cap(): void {
    const el = this.el.querySelector('kbd');
    if (!el) return;
    el.textContent = this.#press;
    el.hidden = !this.#press;
    // One letter or a mark sits in a circle. A longer name gets a pill.
    el.classList.toggle('long', this.#press.length > 2);
    el.classList.toggle('mark', /^[^a-z0-9]$/i.test(this.#press));
  }

  /** `bill` is what they've used up comes to so far, or nothing. */
  update(job: Job, up: boolean, bill = ''): void {
    this.el.classList.toggle('up', up);
    if (job !== this.#job) {
      this.#job = job;
      this.#shown = '';
      this.el.innerHTML = `${CLIP}<ul>${job.lines
        .map(({ label }) => `<li>${BOX}<span>${label}<i></i></span></li>`)
        .join('')}</ul><em></em><b>Sign it</b><kbd hidden></kbd>`;
      this.#cap();
    }
    const key = job.lines.map((l) => `${String(l.checked)}${String(l.before)}${noteFor(l)}`).join();
    const now = `${key}${String(job.ready)}${String(job.done)}${bill}`;
    if (now === this.#shown) return;
    this.#shown = now;
    this.el.classList.toggle('ready', job.ready && !job.done);
    [...this.el.querySelectorAll('li')].forEach((li, i) => {
      const line = job.lines[i];
      if (!line) return;
      li.classList.toggle('checked', line.checked);
      li.classList.toggle('before', line.before);
      (li.querySelector('i') as HTMLElement).textContent = percentFor(line);
    });
    (this.el.querySelector('em') as HTMLElement).textContent = bill;
    const said = job.lines
      .map((l) => `${l.label} ${l.checked ? 'done' : percentFor(l)}`)
      .join(', ');
    this.el.setAttribute(
      'aria-label',
      `Clipboard: ${said}${bill ? `. ${bill}` : ''}${job.ready ? '. Sign it' : ''}`,
    );
  }
}
