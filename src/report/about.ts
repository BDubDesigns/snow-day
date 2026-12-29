import { z } from 'zod';

/**
 * A few words about a report, sent beside it and kept with its name, so the newest ones can be looked over
 * without opening any. Anybody can send one, so it's checked, and what it says is never more than words.
 */
const aboutSchema = z.object({
  /** They asked for it, or the game sent it by itself because it stuttered or something broke. */
  why: z.enum(['asked', 'stutter', 'broke']),
  where: z.string().max(60),
  fps: z.number().min(0).max(1000).optional(),
  note: z.string().max(80).optional(),
  picture: z.boolean(),
});
export type About = z.output<typeof aboutSchema>;
export type Why = About['why'];

/** The header it goes in. */
export const ABOUT = 'x-report';

/** The first `most` characters, never half of one. */
export const cut = (text: string, most: number): string => Array.from(text).slice(0, most).join('');

export const packAbout = (about: About): string => encodeURIComponent(JSON.stringify(about));

/** What a header said, or null if it's missing or isn't one of ours. */
export function readAbout(header: string | null): About | null {
  if (!header || header.length > 2000) return null;
  try {
    return aboutSchema.safeParse(JSON.parse(decodeURIComponent(header))).data ?? null;
  } catch {
    return null;
  }
}

/** Whether a page at `host` is a preview of the game at `site`, and not the live one or anywhere else. */
export const isPreview = (host: string, site: string): boolean =>
  host.endsWith(`.${site}`) && host !== `main.${site}` && host !== `www.${site}`;
