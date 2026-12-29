import { byteLength, fitExport, type LogEvent } from '@qcfailed/kit/logs';
import type { Why } from './about';
import type { Where } from './where';

/** What a report has in it besides the log. */
export interface Report {
  why: Why;
  /** What they typed, if anything. */
  note?: string;
  /** What broke, when that's why. */
  error?: { message: string; stack: string };
  /** When the picture was taken, which is before they'd typed anything. */
  takenAt: string;
  at: Where;
  rate: { fps: number[]; worstMs: number[]; usual: number; pixelRatio?: number };
  device: Record<string, unknown>;
  /** The picture, as a data URL of a WebP or a JPEG. */
  picture?: string;
  /** The same again, tiny. */
  small?: string;
}

/**
 * A playtest log with the report in it, so everything that reads a log reads one of these too. The report and
 * its picture always go: it's the oldest lines of the log that make room for them.
 */
export function pack(
  events: readonly LogEvent[],
  build: string,
  now: Date,
  report: Report,
  maxBytes: number,
): { json: string; dropped: number } {
  const extra = `,"report":${JSON.stringify(report)}}`;
  const { json, dropped } = fitExport(events, build, now, maxBytes - byteLength(extra));
  return { json: json.slice(0, -1) + extra, dropped };
}
