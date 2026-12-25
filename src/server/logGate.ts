import type { LogsContext } from '@qcfailed/kit/logs/endpoint';
import type { GameData } from '../data/schema';

/** The part of Cloudflare's KV binding the gate reads. qc-kit's endpoint does the writing. */
interface Lister {
  list: (options: { prefix: string; limit: number }) => Promise<{ keys: unknown[] }>;
}
/** The part of a data centre's cache the gate uses. */
type Notes = Pick<Cache, 'match' | 'put'>;
type Handler = (context: LogsContext) => Promise<Response>;

const full = (error: string): Response =>
  new Response(JSON.stringify({ error }), {
    status: 429,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const canList = (store: unknown): store is Lister =>
  typeof store === 'object' &&
  store !== null &&
  typeof (store as Partial<Lister>).list === 'function';

/**
 * Stands in front of qc-kit's log endpoint, since anyone can reach a public site: one log every
 * `waitS` from the same address, and `perDay` in all. The addresses are only ever in Cloudflare's
 * cache, and only for those few seconds. Full or not, saving a log to a file still works.
 */
export function gated(
  next: Handler,
  rules: Pick<GameData['logs']['upload'], 'perDay' | 'waitS'>,
  options: { notes?: Notes | undefined; now?: () => Date } = {},
): Handler {
  const now = options.now ?? (() => new Date());
  return async (context) => {
    const { request, env } = context;
    const store = env['LOGS'];
    // Anything but a send, or no storage yet: the endpoint has its own words for those.
    if (request.method !== 'POST' || !canList(store)) return next(context);

    const { notes } = options;
    const from = request.headers.get('cf-connecting-ip');
    if (notes && from) {
      const note = new URL(`/api/logs/from/${encodeURIComponent(from)}`, request.url).href;
      if (await notes.match(note)) return full('A log was only just sent');
      await notes.put(
        note,
        new Response('sent', { headers: { 'cache-control': `max-age=${rules.waitS}` } }),
      );
    }

    // Every log's name starts with its day (qc-kit's uploadKey), so the day's logs can be counted.
    const day = now().toISOString().slice(0, 10).replaceAll('-', '');
    const { keys } = await store.list({ prefix: `${day}-`, limit: rules.perDay });
    if (keys.length >= rules.perDay) return full('No more logs today');
    return next(context);
  };
}
