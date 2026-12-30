import { app } from './app';

/** What Chrome hands over when the game can be installed. TypeScript doesn't list it. */
interface Offer extends Event {
  prompt: () => Promise<unknown>;
}

/** Putting the game on the home screen (or a computer's apps), from the button in Settings. */
export class Install {
  #offer: Offer | null = null;
  onChange: () => void = () => undefined;

  constructor() {
    window.addEventListener('beforeinstallprompt', (e) => {
      // Keeps the browser's own banner off the yard. The button in Settings asks instead.
      e.preventDefault();
      this.#set(e as Offer);
    });
    window.addEventListener('appinstalled', () => {
      this.#set(null);
    });
  }

  #set(offer: Offer | null): void {
    this.#offer = offer;
    this.onChange();
  }

  /** With a button, through the Share menu (iPhones and iPads), or not from here. */
  get way(): 'ask' | 'share' | null {
    if (this.#offer) return 'ask';
    return 'standalone' in navigator && navigator.standalone === false ? 'share' : null;
  }

  async ask(): Promise<void> {
    const offer = this.#offer;
    if (!offer) return;
    try {
      await offer.prompt();
      // An offer only works once. The browser sends another if they said no.
      this.#set(null);
    } catch {
      // It wants a real tap or click, and a controller's button isn't one.
    }
  }
}

/** Keeps a copy on the device, so an installed game opens with no signal. See public/sw.js. */
export async function keepOffline(): Promise<void> {
  // The desktop app is all on the device already.
  if (!import.meta.env.PROD || app) return;
  try {
    await navigator.serviceWorker.register('./sw.js');
  } catch {
    // Not allowed here (a private window, or a page inside another). It just needs a connection.
  }
}
