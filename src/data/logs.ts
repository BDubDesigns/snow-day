import type { GameDataInput } from './schema';

// The playtest log: what the device keeps, and how often the walk and the frame rate are noted.
export const logs = {
  dbName: 'snow-day-logs',
  keepEvents: 20_000,
  filePrefix: 'snow-day-log',
  progressS: 10,
  // A report is one of these too, picture and all. At most 300 MB in all (tests/logGate.test.ts). Cloudflare's free storage is 1 GB for the whole
  // account, and other games keep logs there too.
  upload: {
    maxBytes: 512 * 1024,
    keepDays: 10,
    // Everything in a day, and how many of those can be reports the game sent by itself. The rest are kept
    // for people.
    perDay: 60,
    byItselfPerDay: 15,
    waitS: 15,
    codeLength: 4,
    branchChars: 40,
  },
  // Report a problem: a picture, the log, and where they were and what they were doing.
  report: {
    // The picture's long side, and how big the file can get before it's squeezed harder, or left out.
    picture: { longPx: 1024, qualities: [0.82, 0.6, 0.4], maxBytes: 150 * 1024 },
    // And a tiny copy, short enough to be read out of a chat with Claude, which can't be handed a whole one.
    small: { longPx: 400, qualities: [0.5, 0.35, 0.2, 0.1], maxBytes: 5 * 1024 },
    noteChars: 200,
    // On a controller it's a button held in, and the picture is from when it went down.
    holdS: 0.5,
    // A second press this soon is a double tap, not another report.
    againS: 3,
    // With no connection they wait on the page, this many at most, and try again this often.
    waiting: 5,
    retryS: 30,
    saysS: 6,
    // Only a preview of this site ever sends one by itself.
    site: 'snow-day-847.pages.dev',
    byItself: { most: 3, everyS: 120 },
    // A frame is late past lateMs, and past lateBy times what's usual on this device. A second is a bad one
    // with lateFrames of those in it, or under leastFps. badS of them in the last ofS is a stutter, and it's
    // over after calmS good ones. The first settleS of anything are never counted.
    stutter: {
      lateMs: 33,
      lateBy: 2.2,
      lateFrames: 3,
      leastFps: 20,
      badS: 5,
      ofS: 6,
      calmS: 10,
      settleS: 10,
      usualS: 60,
    },
  },
  // A drive gets a line this often. A slide is this far round (degrees), this fast (m/s), for this long.
  drive: { everyS: 30, slideDeg: 14, slideMps: 3, slideS: 0.35 },
  // One frame this late (ms) gets a line with all that went on in it, at most this often (s) and this many a visit. Any
  // later than goneMs and the page was away.
  hitch: { lateMs: 50, goneMs: 5000, everyS: 0.5, most: 200 },
  // The sound's looked at this often (s), and gets a line if it's lost this much (ms) since.
  sound: { everyS: 2, gapMs: 40, goneS: 6, most: 100 },
  frames: { sampleS: 30, minS: 1, slowMs: 33, pauseMs: 1000 },
} satisfies GameDataInput['logs'];
