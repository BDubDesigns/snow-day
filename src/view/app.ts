/**
 * What the desktop app hands the page (desktop/preload.cjs), and the only way the page ever talks to it. On the web
 * there's none, and everything here is what the browser does by itself.
 */
export interface DesktopApp {
  /** What's in the save files, by name, as they were when the app opened. */
  readonly saves: Readonly<Record<string, string>>;
  /** Writes one, safely. */
  keep: (name: string, text: string) => void;
  quit: () => void;
  /** Fills the screen, or goes into a window. */
  fill: (on: boolean) => void;
  /** Tells the page when that's been changed from outside it: F11, or Alt and Enter. */
  onFill: (hear: (on: boolean) => void) => void;
  /** Starts the page over, for a setting that only counts from the start. */
  restart: () => void;
  /** Whether there's a page for the full game to send anybody to. Not until Steam gives it a number. */
  readonly hasStore: boolean;
  store: () => void;
  /** Something for Steam to remember. Nothing happens without Steam, or if it already has it. */
  earn: (id: string) => void;
}

export const app = (globalThis as { desktopApp?: DesktopApp }).desktopApp ?? null;

/** Where saves and settings go: the browser's own storage, or the desktop app's files. */
export const storage: Pick<Storage, 'getItem' | 'setItem'> = app ? files(app) : browser();

function files({ saves, keep }: DesktopApp): typeof storage {
  const now = new Map(Object.entries(saves));
  return {
    getItem: (name) => now.get(name) ?? null,
    setItem: (name, text) => {
      now.set(name, text);
      keep(name, text);
    },
  };
}

/** Looked up each time, since a browser that allows no storage throws at the very mention of it. */
function browser(): typeof storage {
  return {
    getItem: (name) => localStorage.getItem(name),
    setItem: (name, text) => {
      localStorage.setItem(name, text);
    },
  };
}
