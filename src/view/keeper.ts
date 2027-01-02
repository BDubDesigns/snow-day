import type { Log } from '@qcfailed/kit/logs';
import { type Career, readSave, toSave } from '../core/career';
import { type Shut, VERSION } from '../core/saves';
import type { Edition, GameData } from '../data';
import { storage } from './app';

/** A save that's been put aside, just as it was. It's JSON whatever's in it, since the desktop app keeps nothing else. */
const wrapped = (why: string, text: string): string => JSON.stringify({ why, text });

/**
 * Where a career's kept on this device, and what sees to it that nothing ever gets written over one that can't be got back.
 * One that won't open is put aside first, under a name of its own. One that a newer game made stays where it is, and then
 * nothing's saved here at all till this game's as new as that.
 */
export class Keeper {
  readonly #data: GameData;
  readonly #log: Log;
  readonly #key: string;
  /** The demo's, for a full game that hasn't got one of its own yet. It's only ever read. */
  readonly #from: string | undefined;
  /** What was on their map before a career kept that for itself. */
  readonly #mapped: readonly string[];
  /** The save as this page last read or wrote it. */
  #text: string | null = null;
  /** There's one there that mustn't be written over. */
  #locked = false;
  #shut: Shut | null = null;
  /** The last one didn't go in, so there's no need to say that again every time. */
  #stuck = false;

  constructor(data: GameData, log: Log, { save, from }: Edition, mapped: readonly string[]) {
    this.#data = data;
    this.#log = log;
    this.#key = save;
    this.#from = from;
    this.#mapped = mapped;
  }

  /** Why what they had isn't what they've got, if it isn't. */
  get shut(): Shut | null {
    return this.#shut;
  }

  /** The career there is to carry on with, or null for a new one. */
  open(): Career | null {
    const own = this.#own(this.#read(this.#key));
    if (own || this.#locked || this.#from === undefined) return own;
    const text = this.#read(this.#from);
    if (text === null) return null;
    const demo = readSave(this.#data, text, this.#mapped);
    if (typeof demo !== 'string') {
      this.#opened(this.#from, demo.career);
      return demo.career;
    }
    // It stays where it is, and they can still play this one and have it saved.
    this.#log.log('career.shut', { key: this.#from, why: demo });
    this.#shut = 'garbled';
    return null;
  }

  /** The one somewhere else the game's open has saved since this page last looked. Null if none has. */
  elsewhere(): { career: Career | null } | null {
    const text = this.#read(this.#key);
    return text === null || text === this.#text ? null : { career: this.#own(text) };
  }

  save(career: Career): void {
    // A newer game may have been at it meanwhile.
    const there = this.#read(this.#key);
    if (there !== null && there !== this.#text && this.#why(there)) this.#own(there);
    if (this.#locked) return;
    const text = toSave(career);
    // The one before is worth more than one that would never open again, or with their money gone.
    const why = this.#why(text);
    if (why) {
      this.#failed(why);
      return;
    }
    try {
      storage.setItem(this.#key, text);
      this.#text = text;
      this.#stuck = false;
    } catch {
      // No storage here, or no room left. A career lasts until the page closes.
      this.#failed('full');
    }
  }

  /** What's so wrong with a save that it shouldn't be one, if anything is. */
  #why(text: string): Shut | 'money' | null {
    const read = readSave(this.#data, text);
    return typeof read === 'string' ? read : read.lost.includes('money') ? 'money' : null;
  }

  #read(key: string): string | null {
    try {
      return storage.getItem(key);
    } catch {
      return null;
    }
  }

  /** Their own one, from what's saved. */
  #own(text: string | null): Career | null {
    this.#text = text;
    if (text === null) return null;
    const read = readSave(this.#data, text, this.#mapped);
    if (typeof read !== 'string') {
      const { career, lost, was } = read;
      this.#opened(this.#key, career);
      if (lost.length) this.#log.log('career.lost', { what: lost.join() });
      // There's the one from before the update to go back to, should that ever turn out to have got something wrong.
      if (lost.length || was < VERSION) this.#aside(lost.join() || `version ${String(was)}`, text);
      return career;
    }
    this.#log.log('career.shut', { key: this.#key, why: read });
    this.#shut = read;
    this.#locked = read === 'newer' || !this.#aside(read, text);
    return null;
  }

  #opened(key: string, { day, money, worked }: Career): void {
    this.#log.log('career.load', { key, day, money, jobs: worked.length });
  }

  /** Puts a copy of one where nothing's written over it. Returns whether it's there. */
  #aside(why: string, text: string): boolean {
    const copy = wrapped(why, text);
    try {
      for (let n = 1; ; n++) {
        const name = `${this.#key}-kept-${String(n)}`;
        const there = storage.getItem(name);
        if (there === copy) return true;
        if (there !== null) continue;
        storage.setItem(name, copy);
        this.#log.log('career.putAside', { name });
        return true;
      }
    } catch {
      return false;
    }
  }

  #failed(why: string): void {
    if (!this.#stuck) this.#log.log('career.notSaved', { why });
    this.#stuck = true;
  }
}
