import {
  copyFileSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  writeFileSync,
} from 'node:fs';
import { join } from 'node:path';

const NAME = /^[a-z][a-z-]{0,60}$/;
/** Far more than a save ever is. */
const MOST = 1024 * 1024;

const json = (path) => {
  try {
    const text = readFileSync(path, 'utf8');
    JSON.parse(text);
    return text;
  } catch {
    return null;
  }
};

/**
 * The save files: one small JSON file for each thing the page keeps, in a folder that Steam Cloud can copy as it is.
 * A new one is written beside the old one and then takes its place, so a power cut never leaves half a save, and the
 * one before is kept as a .bak in case.
 */
export class Saves {
  #folder;

  constructor(folder) {
    this.#folder = folder;
    mkdirSync(folder, { recursive: true });
  }

  /** Everything there is, by name. One that can't be read is taken from its backup. */
  all() {
    const found = {};
    for (const file of readdirSync(this.#folder)) {
      const name = /^(.+)\.json(\.bak)?$/.exec(file)?.[1];
      if (!name || !NAME.test(name) || name in found) continue;
      const text = json(this.#path(name)) ?? json(`${this.#path(name)}.bak`);
      if (text !== null) found[name] = text;
    }
    return found;
  }

  /** Writes one. False if it isn't something the page could have saved. */
  keep(name, text) {
    if (typeof name !== 'string' || !NAME.test(name)) return false;
    if (typeof text !== 'string' || text.length > MOST) return false;
    try {
      JSON.parse(text);
    } catch {
      return false;
    }
    const path = this.#path(name);
    writeFileSync(`${path}.new`, text, { flush: true });
    // Only a good one is worth having as a backup.
    if (existsSync(path) && json(path) !== null) copyFileSync(path, `${path}.bak`);
    renameSync(`${path}.new`, path);
    return true;
  }

  #path(name) {
    return join(this.#folder, `${name}.json`);
  }
}
