import { app } from './app';

/** `lock` isn't in every browser: iPhones have none. */
type Turner = Omit<ScreenOrientation, 'lock'> & { lock?: (to: 'landscape') => Promise<void> };

const PHONE = `<svg viewBox="0 0 96 96" fill="none" stroke="currentColor" stroke-width="5" stroke-linecap="round" stroke-linejoin="round"><g class="phone"><rect x="29" y="14" width="38" height="68" rx="8" fill="currentColor" fill-opacity=".25"/><path d="M44 72h8"/></g></svg>`;

/** Already filling the screen: a tap did it, or it was opened from the home screen. */
const filled = (): boolean =>
  document.fullscreenElement !== null ||
  window.matchMedia('(display-mode: fullscreen), (display-mode: standalone)').matches;

/**
 * Keeps the game wide and full screen. Browsers only allow full screen from a real tap or click (a
 * controller's button doesn't count), and only turn the screen while it's full, so one tap does both.
 * Where the page can't turn the screen, a phone held upright gets asked to turn instead.
 */
export class WideScreen {
  readonly #cover: HTMLElement;
  readonly #tall = window.matchMedia('(orientation: portrait)');
  /** A phone or tablet. A tall window on a computer is left alone. */
  readonly #phone: boolean;
  #wanted: boolean;
  #asking = false;
  /** The phone was turned upright, or back. */
  onTurn: () => void = () => undefined;

  constructor(cover: HTMLElement, wanted: boolean, phone: boolean) {
    this.#cover = cover;
    this.#wanted = wanted;
    this.#phone = phone;
    this.#say(this.canFill && 'orientation' in screen && 'lock' in screen.orientation);
    this.#look();
    this.#tall.addEventListener('change', () => {
      this.#look();
      this.onTurn();
    });
    // The desktop app fills the screen by itself, from the moment it opens.
    if (app) return;
    // Browsers differ on which of these counts as the tap, so whichever does gets it.
    for (const type of ['pointerup', 'touchend', 'click'] as const) {
      window.addEventListener(
        type,
        (e) => {
          // The setting itself is in a label, and turns this on or off as it's ticked.
          if (e.target instanceof Element && e.target.closest('label')) return;
          if (this.#wanted || this.upright) void this.#fill();
        },
        true,
      );
    }
  }

  /** Whether this browser can go full screen, and isn't there for good already. */
  get canFill(): boolean {
    return (
      app !== null || (document.fullscreenEnabled && !(filled() && !document.fullscreenElement))
    );
  }

  get upright(): boolean {
    return this.#phone && this.#tall.matches;
  }

  want(on: boolean): void {
    this.#wanted = on;
    if (app) app.fill(on);
    else if (on) void this.#fill();
    else if (document.fullscreenElement) void document.exitFullscreen().catch(() => undefined);
  }

  #look(): void {
    this.#cover.hidden = !this.upright;
  }

  #say(turns: boolean): void {
    this.#cover.innerHTML = turns
      ? `${PHONE}<b>Tap to play</b><span>It turns sideways and fills your screen.</span>`
      : `${PHONE}<b>Turn your phone sideways</b><span>The yard needs the wide view. If it won't turn, check that rotation isn't locked.</span>`;
  }

  async #fill(): Promise<void> {
    if (this.#asking || !document.fullscreenEnabled) return;
    if (filled() && !this.upright) return;
    // Asking before the browser counts the tap would only be refused.
    if ('userActivation' in navigator && !navigator.userActivation.isActive) return;
    this.#asking = true;
    try {
      if (!filled()) await document.documentElement.requestFullscreen({ navigationUI: 'hide' });
      if (this.#phone) {
        const turner: Turner = screen.orientation;
        await turner.lock?.('landscape');
      }
    } catch {
      // Refused, so if they're upright it's up to them to turn. The next tap asks again.
      if (this.upright) this.#say(false);
    } finally {
      this.#asking = false;
    }
  }
}
