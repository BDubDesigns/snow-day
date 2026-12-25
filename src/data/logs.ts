import type { GameDataInput } from './schema';

// The playtest log: what the device keeps, and how often the walk and the frame rate are noted.
export const logs = {
  dbName: 'snow-day-logs',
  keepEvents: 20_000,
  filePrefix: 'snow-day-log',
  progressS: 10,
  frames: { sampleS: 30, minS: 1, slowMs: 33, pauseMs: 1000 },
} satisfies GameDataInput['logs'];
