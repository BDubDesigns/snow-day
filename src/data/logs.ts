import type { GameDataInput } from './schema';

// The playtest log: what the device keeps, and how often the walk and the frame rate are noted.
export const logs = {
  dbName: 'snow-day-logs',
  keepEvents: 20_000,
  filePrefix: 'snow-day-log',
  progressS: 10,
  // At most 300 MB in all (tests/logGate.test.ts). Cloudflare's free storage is 1 GB for the whole
  // account, and other games keep logs there too.
  upload: {
    maxBytes: 512 * 1024,
    keepDays: 30,
    perDay: 20,
    waitS: 15,
    codeLength: 4,
    branchChars: 40,
  },
  // A drive gets a line this often. A slide is this far round (degrees), this fast (m/s), for this long.
  drive: { everyS: 30, slideDeg: 14, slideMps: 3, slideS: 0.35 },
  frames: { sampleS: 30, minS: 1, slowMs: 33, pauseMs: 1000 },
} satisfies GameDataInput['logs'];
