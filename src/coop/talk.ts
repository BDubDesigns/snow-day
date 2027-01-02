import { z } from 'zod';
import { toyIds } from '../core/belt';

// What two games say to each other in words, apart from the snow and where everybody is. The page is
// public and so is this, so everything that comes in is checked against these before it's looked at.

const share = z.number().min(0).max(1);
const amount = z.number().min(0).max(1e5);
const epoch = z.number().int().min(0).max(255);
const small = z.number().int().min(0).max(1000);

const said = z.discriminatedUnion('t', [
  /** First thing: which build this is. Two different ones might not agree about the snow. */
  z.object({ t: z.literal('hi'), build: z.string().max(60) }),
  /** From whoever's yard it is: what to lay, and the number that everything about it goes with. */
  z.object({
    t: z.literal('yard'),
    epoch,
    house: z.string().max(20),
    storm: z.string().max(20),
    icy: z.boolean(),
    /** They've the toys, so whoever comes round gets to play with them as well. */
    toys: z.boolean(),
  }),
  /** From the friend: it's laid, and a number for how it lay. */
  z.object({ t: z.literal('laid'), epoch, sum: z.number().int().min(0).max(0xffffffff) }),
  /** That's all the snow, so in they come. */
  z.object({ t: z.literal('go'), epoch }),
  z.object({
    t: z.literal('job'),
    epoch,
    startM3: amount.nullable(),
    workedS: amount,
    started: z.boolean(),
    before: z.array(z.boolean()).max(4),
    lifted: amount,
    saltLb: amount,
    caps: z.array(z.boolean()).length(2),
  }),
  /** The clipboard's signed. `old` if that was before the friend came. */
  z.object({ t: z.literal('done'), epoch, old: z.boolean() }),
  z.object({
    t: z.literal('man'),
    epoch,
    headHp: small,
    middleHp: small,
    hatOn: z.boolean(),
    stump: z.boolean(),
    rebuildS: amount,
    hits: z.number().int().min(0).max(1e6),
    push: z.object({ x: z.number().min(-1).max(1), z: z.number().min(-1).max(1), count: small }),
  }),
  /** They're looking at something else on their phone, or they're back. */
  z.object({ t: z.literal('away'), is: z.boolean() }),
  z.object({ t: z.literal('bye'), why: z.enum(['left', 'ended', 'old', 'lost']) }),
]);
export type Said = z.output<typeof said>;

const at = z.number().min(-1e3).max(1e3);
const way = z.object({ x: at, z: at });
const spot = { x: at, y: at, z: at };
/** What the other player's work throws up and sounds like. Nothing here changes anything. */
const done = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('cut'),
    ...spot,
    volume: share,
    full: share,
    tool: z.string().max(10),
    bare: z.boolean(),
    firm: share,
  }),
  z.object({ type: z.literal('stab'), ...spot, tool: z.string().max(10) }),
  z.object({ type: z.literal('scrape'), ...spot, tool: z.string().max(10) }),
  z.object({ type: z.literal('step'), ...spot, deep: amount, run: z.boolean() }),
  z.object({ type: z.literal('hop'), ...spot }),
  z.object({ type: z.literal('landed'), ...spot, speed: amount, deep: amount }),
  z.object({
    type: z.literal('bounce'),
    ...spot,
    speed: amount,
    times: small,
    muffled: z.boolean(),
    volume: amount,
  }),
  z.object({ type: z.literal('rim'), ...spot, volume: amount, dir: way }),
  z.object({
    type: z.literal('sweep'),
    ...spot,
    volume: amount,
    speed: amount,
    face: z.enum(['top', 'left', 'right', 'nose', 'tail']),
    dir: z.object(spot),
  }),
  z.object({ type: z.literal('shed'), ...spot, volume: amount }),
  z.object({
    type: z.literal('chop'),
    ...spot,
    volume: amount,
    steel: z.boolean(),
    cracked: small,
  }),
  z.object({
    type: z.literal('wiggle'),
    ...spot,
    tool: z.enum(['steel', 'red']),
    loose: z.number().min(0).max(2),
  }),
  z.object({ type: z.literal('clunk'), ...spot }),
  z.object({
    type: z.literal('salt'),
    ...spot,
    share,
    onSnow: share,
    pounds: amount,
  }),
  z.object({ type: z.literal('gather'), ...spot }),
  z.object({ type: z.literal('toss'), volume: amount, gentle: share }),
  z.object({
    type: z.literal('dump'),
    volume: amount,
    tool: z.string().max(10),
    side: z.union([z.literal(-1), z.literal(1)]),
  }),
  z.object({ type: z.literal('spill'), ...spot, volume: amount, w: amount, dir: way }),
  z.object({ type: z.literal('throw'), power: share, toy: z.enum(toyIds).optional() }),
  z.object({ type: z.literal('strike'), toy: z.enum(toyIds) }),
  z.object({ type: z.literal('lit'), toy: z.enum(toyIds) }),
  z.object({ type: z.literal('doused'), toy: z.enum(toyIds) }),
  z.object({ type: z.literal('lift'), volume: amount, tool: z.string().max(10) }),
  z.object({ type: z.literal('heft'), strain: amount }),
]);
export type Done = z.output<typeof done>;
const deeds = z.array(done).max(24);

/** Those that come every tick for as long as the work goes on. One of each at a time says enough. */
const STEADY = new Set(['cut', 'scrape', 'sweep', 'salt', 'step']);
const KINDS = new Set<string>(done.options.map((o) => o.shape.type.value));

/** The ones worth telling the other player about, out of everything that's just happened. */
export function worthTelling(events: readonly { type: string }[]): Done[] {
  const had = new Set<string>();
  const out: Done[] = [];
  for (const e of events) {
    if (!KINDS.has(e.type) || (STEADY.has(e.type) && had.has(e.type))) continue;
    had.add(e.type);
    out.push(e as Done);
    if (out.length === 24) break;
  }
  return out;
}

const text = new TextDecoder();
const parse = <T>(schema: z.ZodType<T>, bytes: Uint8Array): T | null => {
  try {
    const got = schema.safeParse(JSON.parse(text.decode(bytes)));
    return got.success ? got.data : null;
  } catch {
    return null;
  }
};

export const readSaid = (bytes: Uint8Array): Said | null => parse(said, bytes);
export const readDeeds = (bytes: Uint8Array): Done[] | null => parse(deeds, bytes);

/** Three places are plenty for something that's only seen and heard. */
const short = (_: string, v: unknown): unknown =>
  typeof v === 'number' && !Number.isInteger(v) ? Math.round(v * 1000) / 1000 : v;

const coded = new TextEncoder();
export const write = (what: Said): Uint8Array => coded.encode(JSON.stringify(what));
export const writeDeeds = (what: Done[]): Uint8Array => coded.encode(JSON.stringify(what, short));
