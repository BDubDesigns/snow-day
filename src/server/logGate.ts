import type { LogsContext } from '@qcfailed/kit/logs/endpoint';
import type { GameData } from '../data/schema';
import { ABOUT, type About, isPreview, readAbout } from '../report/about';

/** The part of Cloudflare's KV binding the gate reads. qc-kit's endpoint does the writing. */
interface Lister {
  list: (options: { prefix: string; limit: number }) => Promise<{ keys: unknown[] }>;
}
/** And the part the endpoint writes with. */
interface Keeper {
  put: (key: string, text: string, options?: { metadata?: object }) => Promise<void>;
}
/** What goes in front of the name of a report the game sent by itself. */
const ITSELF = 'auto-';
/** The part of a data centre's cache the gate uses. */
type Notes = Pick<Cache, 'match' | 'put'>;
type Handler = (context: LogsContext) => Promise<Response>;

const no = (status: number, error: string, more: Record<string, string> = {}): Response =>
  new Response(JSON.stringify({ error }), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store', ...more },
  });

const canList = (store: unknown): store is Lister =>
  typeof store === 'object' &&
  store !== null &&
  typeof (store as Partial<Lister>).list === 'function';

/** The storage, with each report's few words kept beside its name, where a list of them can show it. */
const labelled = (store: Lister & Keeper, about: About, front: string): Keeper => ({
  put: (key, text, options) =>
    store.put(front + key, text, { ...options, metadata: { ...options?.metadata, ...about } }),
});

/**
 * Stands in front of qc-kit's log endpoint, since anyone can reach a public site: one log every
 * `waitS` from the same address, and `perDay` in all. The addresses are only ever in Cloudflare's
 * cache, and only for those few seconds. Full or not, saving a log to a file still works.
 *
 * A report is a log with a few words in a header. What the game sent by itself is taken from previews only, and
 * counted apart, so it can never use up the room for what somebody meant to send.
 */
export function gated(
  next: Handler,
  rules: Pick<GameData['logs']['upload'], 'perDay' | 'byItselfPerDay' | 'waitS'> & {
    site: string;
  },
  options: { notes?: Notes | undefined; now?: () => Date } = {},
): Handler {
  const now = options.now ?? (() => new Date());
  return async (context) => {
    const { request, env } = context;
    const store = env['LOGS'];
    // Anything but a send, or no storage yet: the endpoint has its own words for those.
    if (request.method !== 'POST' || !canList(store)) return next(context);

    const about = readAbout(request.headers.get(ABOUT));
    const itself = about !== null && about.why !== 'asked';
    if (itself && !isPreview(new URL(request.url).hostname, rules.site))
      return no(403, 'Only a preview sends these by itself');
    const front = itself ? ITSELF : '';

    const { notes } = options;
    const from = request.headers.get('cf-connecting-ip');
    if (notes && from) {
      const note = new URL(`/api/logs/${front}from/${encodeURIComponent(from)}`, request.url).href;
      if (await notes.match(note))
        return no(429, 'A log was only just sent', { 'retry-after': String(rules.waitS) });
      await notes.put(
        note,
        new Response('sent', { headers: { 'cache-control': `max-age=${rules.waitS}` } }),
      );
    }

    // Every log's name starts with its day (qc-kit's uploadKey), so the day's logs can be counted.
    const day = now().toISOString().slice(0, 10).replaceAll('-', '');
    const most = itself ? rules.byItselfPerDay : rules.perDay - rules.byItselfPerDay;
    const { keys } = await store.list({ prefix: `${front}${day}-`, limit: most });
    if (keys.length >= most) return no(429, 'No more logs today');
    if (!about) return next(context);
    const LOGS = labelled(store as Lister & Keeper, about, front);
    return next({ ...context, env: { ...env, LOGS } });
  };
}
