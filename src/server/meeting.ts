import { z } from 'zod';
import { LETTERS, newToken } from '../coop/room';
import type { GameData } from '../data/schema';

/**
 * `POST /api/coop` as a Cloudflare Pages Function: where two phones swap what they need to reach each
 * other straight. Someone opens a room and tells a friend its code, the friend knocks with it, and the
 * host answers. Once they've met, nothing of the game goes through here.
 *
 * What's swapped has each phone's internet address in it, so it's deleted as soon as it's been handed
 * over, and otherwise in minutes. No names, and nothing about anybody is asked for or kept.
 */

/** The part of Cloudflare's D1 binding this uses. */
interface Statement {
  bind: (...values: (string | number)[]) => Statement;
  all: () => Promise<{ results: unknown[] }>;
  run: () => Promise<{ meta: { changes: number } }>;
}
interface Database {
  prepare: (sql: string) => Statement;
}
interface Context {
  request: Request;
  env: Record<string, unknown>;
}

const token = z.string().regex(/^[a-f0-9]{32}$/);
const asked = (rooms: GameData['coop']['rooms']) => {
  const room = z.string().regex(new RegExp(`^[${LETTERS}]{${rooms.codeLength}}$`));
  const way = z.string().min(1).max(rooms.maxBytes);
  const n = z.number().int().positive();
  return z.discriminatedUnion('do', [
    z.object({ do: z.literal('open') }),
    z.object({ do: z.literal('knock'), room, who: token, offer: way }),
    z.object({ do: z.literal('look'), room, key: token }),
    z.object({ do: z.literal('answer'), room, key: token, n, answer: way }),
    z.object({ do: z.literal('heard'), room, who: token, n }),
    z.object({ do: z.literal('close'), room, key: token }),
  ]);
};

const reply = (body: object, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json', 'cache-control': 'no-store' },
  });

const isDatabase = (v: unknown): v is Database =>
  typeof v === 'object' && v !== null && typeof (v as Partial<Database>).prepare === 'function';

/** A code nobody could guess, each letter as likely as the next. */
function newCode(length: number): string {
  let code = '';
  while (code.length < length)
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      const fair = 256 - (256 % LETTERS.length);
      if (b < fair && code.length < length) code += LETTERS[b % LETTERS.length] as string;
    }
  return code;
}

export function meetingEndpoint(
  game: string,
  rooms: GameData['coop']['rooms'],
  { binding = 'TUNING' } = {},
): (context: Context) => Promise<Response> {
  const schema = asked(rooms);
  return async ({ request, env }) => {
    if (request.method !== 'POST') return reply({ error: 'POST only' }, 405);
    // Another site's page can't use it: a browser says where it's asking from.
    const from = request.headers.get('origin');
    if (from !== null && from !== new URL(request.url).origin)
      return reply({ error: 'Not from here' }, 403);
    const db = env[binding];
    if (!isDatabase(db)) return reply({ error: `No ${binding} D1 binding` }, 501);
    const text = await request.text();
    if (text.length > rooms.maxBytes + 1024) return reply({ error: 'Too long' }, 413);
    let body;
    try {
      body = schema.safeParse(JSON.parse(text));
    } catch {
      return reply({ error: 'Not JSON' }, 400);
    }
    if (!body.success) return reply({ error: 'Not something to ask' }, 400);
    try {
      return await answer(db, body.data);
    } catch {
      return reply({ error: 'The database did not answer' }, 500);
    }
  };

  async function answer(db: Database, ask: z.output<ReturnType<typeof asked>>): Promise<Response> {
    const rows = async (
      sql: string,
      ...v: (string | number)[]
    ): Promise<Record<string, unknown>[]> =>
      (
        await db
          .prepare(sql)
          .bind(...v)
          .all()
      ).results as Record<string, unknown>[];
    const run = async (sql: string, ...v: (string | number)[]): Promise<number> =>
      (
        await db
          .prepare(sql)
          .bind(...v)
          .run()
      ).meta.changes;
    const hosts = async (room: string, key: string): Promise<boolean> =>
      (
        await rows(
          'SELECT 1 FROM coop_rooms WHERE game = ?1 AND room = ?2 AND key = ?3 AND until > unixepoch()',
          game,
          room,
          key,
        )
      ).length > 0;
    const gone = reply({ error: 'No such room' }, 404);

    switch (ask.do) {
      case 'open': {
        await run('DELETE FROM coop_rooms WHERE until <= unixepoch()');
        await run('DELETE FROM coop_knocks WHERE until <= unixepoch()');
        const [room, key] = [newCode(rooms.codeLength), newToken()];
        const made = await run(
          `INSERT INTO coop_rooms (game, room, key, until)
           SELECT ?1, ?2, ?3, unixepoch() + ?4
           WHERE (SELECT COUNT(*) FROM coop_rooms WHERE game = ?1) < ?5`,
          game,
          room,
          key,
          rooms.lastsS,
          rooms.open,
        );
        return made ? reply({ room, key }) : reply({ error: 'Full up' }, 429);
      }
      case 'knock': {
        // One knock each, and only so many at one door.
        await run(
          'DELETE FROM coop_knocks WHERE game = ?1 AND room = ?2 AND (who = ?3 OR until <= unixepoch())',
          game,
          ask.room,
          ask.who,
        );
        const [made] = await rows(
          `INSERT INTO coop_knocks (game, room, who, offer, until)
           SELECT ?1, ?2, ?3, ?4, unixepoch() + ?5
           WHERE EXISTS (SELECT 1 FROM coop_rooms WHERE game = ?1 AND room = ?2 AND until > unixepoch())
             AND (SELECT COUNT(*) FROM coop_knocks WHERE game = ?1 AND room = ?2) < ?6
           RETURNING n`,
          game,
          ask.room,
          ask.who,
          ask.offer,
          rooms.knockS,
          rooms.knocks,
        );
        return made ? reply({ n: made['n'] }) : gone;
      }
      case 'look': {
        if (!(await hosts(ask.room, ask.key))) return gone;
        const knocks = await rows(
          `SELECT n, who, offer FROM coop_knocks
           WHERE game = ?1 AND room = ?2 AND answer IS NULL AND until > unixepoch() ORDER BY n`,
          game,
          ask.room,
        );
        return reply({ knocks });
      }
      case 'answer': {
        if (!(await hosts(ask.room, ask.key))) return gone;
        // The friend's own address has done its job.
        await run(
          `UPDATE coop_knocks SET answer = ?4, offer = ''
           WHERE game = ?1 AND room = ?2 AND n = ?3`,
          game,
          ask.room,
          ask.n,
          ask.answer,
        );
        return reply({});
      }
      case 'heard': {
        const [knock] = await rows(
          'SELECT answer FROM coop_knocks WHERE game = ?1 AND room = ?2 AND n = ?3 AND who = ?4',
          game,
          ask.room,
          ask.n,
          ask.who,
        );
        if (!knock) return gone;
        if (typeof knock['answer'] !== 'string') return reply({});
        await run('DELETE FROM coop_knocks WHERE n = ?1', ask.n);
        return reply({ answer: knock['answer'] });
      }
      case 'close': {
        if (!(await hosts(ask.room, ask.key))) return gone;
        await run('DELETE FROM coop_knocks WHERE game = ?1 AND room = ?2', game, ask.room);
        await run('DELETE FROM coop_rooms WHERE game = ?1 AND room = ?2', game, ask.room);
        return reply({});
      }
    }
  }
}
