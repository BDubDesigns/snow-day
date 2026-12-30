import type { GameDataInput } from './schema';

// Two players in one yard: how they find each other, and how much goes between them.
export const coop = {
  url: './api/coop',
  // The host asks every 2 s while nobody's there, and hardly at all once somebody is. An evening of waiting
  // is 1,800 questions an hour, of the 100,000 a day Cloudflare's free plan answers for the whole account.
  look: { hostS: 2, busyS: 10, friendS: 1.5, waitS: 150 },
  stun: ['stun:stun.cloudflare.com:3478', 'stun:stun.cloudflare.com:53'],
  gatherS: 3,
  connectS: 20,
  snowHz: 10,
  movesHz: 12,
  jobS: 1,
  stepM: 0.0001,
  messageB: 12_000,
  waitingB: 96_000,
  behindS: 0.13,
  quietS: 4,
  goneS: 20,
  awayS: 150,
  retryS: 60,
  loud: { near: 0.55, halfM: 5 },
  friend: { bodyM: 0.2, tallM: 1.5, radiusM: 0.14, besideM: 0.95 },
  rooms: {
    codeLength: 6,
    lastsS: 4 * 3600,
    knockS: 180,
    knocks: 4,
    open: 200,
    maxBytes: 16 * 1024,
  },
} satisfies GameDataInput['coop'];
