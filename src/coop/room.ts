/** What a yard's code is made of. No vowels, so no words, and nothing that looks like something else. */
export const LETTERS = 'BCDFGHJKLMNPQRSTVWXZ23456789';

/** A number nobody could guess: a host's key to their room, or what a friend goes by at its door. */
export const newToken = (): string =>
  Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) =>
    b.toString(16).padStart(2, '0'),
  ).join('');
