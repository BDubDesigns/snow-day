// Everything to do with Steam, and the only file that knows there is one. Without a number for this edition in
// settings.js, or with Steam closed, every part of it does nothing and the game plays just the same.
//
// What's left to do once there's a Steamworks account (README, "Desktop app"):
//   - put the two numbers in settings.js
//   - pick the library that talks to Steam and load it in `connect`. steamworks-ffi-node is kept up to date.
//     steamworks.js, the better known one, hasn't had a release since August 2024
//   - Steam Cloud needs no code. It's told about the save folder on Steam's own site

import { shell } from 'electron';

/** Talks to Steam. Nothing does yet, so there's nobody to tell. */
const connect = () => null;

export class Steam {
  #app;
  #store;
  #line;
  #earned = new Set();

  /** `app` is this edition's number, and `store` the full game's. */
  constructor(app, store, line = connect) {
    this.#app = app;
    this.#store = store;
    try {
      this.#line = app === null ? null : line(app);
    } catch {
      // Steam isn't running, or this copy didn't come from it.
      this.#line = null;
    }
  }

  get hasStore() {
    return this.#store !== null;
  }

  /** An achievement. Steam keeps count of who has what, so each only has to be said once a visit. */
  earn(id) {
    if (!this.#line || typeof id !== 'string' || this.#earned.has(id)) return;
    this.#earned.add(id);
    this.#line.earn(id);
  }

  /** The full game's page, in Steam itself. */
  store() {
    if (this.#store !== null && this.#app !== null)
      void shell.openExternal(`steam://store/${Number(this.#store)}`);
  }
}
