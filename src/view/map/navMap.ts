import type { GameState, Input } from '../../core/state';
import { jobColour } from '../../core/parking';
import { atGarage } from '../../core/storeDoor';
import { toTown } from '../../core/town';
import type { GameData } from '../../data';
import type { Saved } from '../hud';
import picture from './town.webp';

const hex = (colour: number): string => `#${colour.toString(16).padStart(6, '0')}`;

/** The ways to the job and to wherever they picked themselves are the same colours here as they are on the road. */
export const wayColours = (data: GameData, mission: boolean): { job: string; own: string } => ({
  job: hex(jobColour(data, mission)),
  own: hex(data.gps.dye.own.colour),
});

const RED = '#c8322b';
const FEET = 3.281;
const MILE = 5280;

/** How far that is, the way a road sign has it. */
export function farSays(m: number): string {
  const feet = m * FEET;
  if (feet < MILE / 10) return `${String(Math.max(50, Math.round(feet / 50) * 50))} ft`;
  return `${(feet / MILE).toFixed(1)} mi`;
}

const PIN = 'M24 15v10M19 20h10';
const icon = `<svg viewBox="0 0 48 48" fill="none" stroke="currentColor" stroke-width="3.4" stroke-linecap="round" stroke-linejoin="round"><path d="M24 43C15 32 11 26 11 19a13 13 0 0 1 26 0c0 7-4 13-13 24z" fill="currentColor" fill-opacity=".2"/><path d="${PIN}"/></svg>`;

/**
 * The GPS off to the side at the wheel: the town from above, turned so the way they're going is up, with the way there drawn
 * on it. It's painted onto one small canvas, so it costs a phone next to nothing. There's a button by it for glass.
 */
export class NavMap {
  readonly el = document.createElement('div');
  readonly button = document.createElement('button');
  readonly #disc: HTMLCanvasElement;
  readonly #way: HTMLElement;
  readonly #data: GameData;
  readonly #saved: Pick<Saved, 'gps'>;
  readonly #tell: (says: string) => void;
  readonly #town = new Image();
  /** They have to let go of it before it goes on again. */
  #spent = false;
  #dueS = 0;
  #said = '';

  /** `tell` is what to do about what it shows from now on, once they've changed it. */
  constructor(data: GameData, saved: Pick<Saved, 'gps'>, tell: (says: string) => void) {
    this.#data = data;
    this.#saved = saved;
    this.#tell = tell;
    this.el.className = 'nav';
    this.el.hidden = true;
    this.el.innerHTML = `<div class="small"><canvas aria-hidden="true"></canvas><p role="status"></p></div>`;
    this.#disc = this.el.querySelector('canvas') as HTMLCanvasElement;
    this.#way = this.el.querySelector('p') as HTMLElement;
    this.button.className = 'round to-gps';
    this.button.innerHTML = icon;
    this.button.setAttribute('aria-label', 'GPS');
    this.el.append(this.button);
  }

  get #shows(): GameData['gps']['shows'][number] {
    const { shows } = this.#data.gps;
    return shows.find((s) => s.id === this.#saved.gps) ?? (shows[0] as (typeof shows)[number]);
  }

  /** There's some of the way to see, on the small map or on the road. */
  get guides(): boolean {
    return this.#shows.map || this.#shows.road;
  }

  /** What it shows, in words. */
  get says(): string {
    return this.#shows.name;
  }

  /** On to the next of what it can show. */
  next(): void {
    const { shows } = this.#data.gps;
    const at = shows.indexOf(this.#shows);
    this.#saved.gps = (shows[(at + 1) % shows.length] as (typeof shows)[number]).id;
    this.#dueS = 0;
    this.#tell(this.says);
  }

  /** One frame. It's only there at the wheel. `dt` is 0 behind a menu. */
  update(state: GameState, input: Pick<Input, 'gps' | 'opener'>, dt: number): void {
    const { town, motor } = state;
    const drives = town !== null && motor?.on === true;
    if (!input.gps) this.#spent = false;
    else if (!this.#spent) {
      this.#spent = true;
      // On a controller the one button's for both, and the garage door goes first.
      if (drives && !(input.opener && atGarage(state, this.#data))) this.next();
    }
    if (this.el.hidden === drives) this.el.hidden = !drives;
    if (!drives) return;
    const { map, road } = this.#shows;
    town.gps.onRoad = town.own.onRoad = road;
    this.el.classList.toggle('no-map', !map);
    if (!map) return;
    // Wanted once they're off somewhere, so there's something to look at.
    if (!this.#town.src) this.#town.src = picture;
    this.#dueS -= dt;
    if (this.#dueS > 0) return;
    this.#dueS = 1 / this.#data.gps.small.hz;
    const at = toTown(town.place, state.player);
    this.#paint(at, motor.yaw, town);
    // Somewhere they've just picked is where they're going first.
    const own = town.own.to !== null;
    this.#way.classList.toggle('own', own);
    this.#say(own ? town.own : town.gps);
  }

  /** The next corner and how far off that is, or how far it is to where they're going. */
  #say({ to, turn, leftM, path }: NonNullable<GameState['town']>['gps']): void {
    const says = !to
      ? ''
      : !path.length
        ? 'No way by road'
        : turn
          ? `${turn.side < 0 ? '\u21b0' : '\u21b1'} ${farSays(turn.inM)}`
          : `\u2191 ${farSays(leftM)}`;
    if (says === this.#said) return;
    this.#said = says;
    this.#way.textContent = says;
    this.#way.hidden = !says;
  }

  #paint(
    { x, z }: { x: number; z: number },
    yaw: number,
    { gps, own, park }: NonNullable<GameState['town']>,
  ): void {
    const { acrossM, downShare } = this.#data.gps.small;
    const { minX, minZ, sideM } = this.#data.town.map;
    const canvas = this.#disc;
    const px = Math.round(canvas.clientWidth * Math.min(3, window.devicePixelRatio));
    if (!px) return;
    if (canvas.width !== px) canvas.width = canvas.height = px;
    const c = canvas.getContext('2d');
    if (!c) return;
    const k = px / acrossM;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.fillStyle = '#d9d6da';
    c.fillRect(0, 0, px, px);
    c.translate(px / 2, px * downShare);
    c.rotate(-yaw);
    c.scale(k, k);
    c.translate(-x, -z);
    if (this.#town.complete && this.#town.naturalWidth)
      c.drawImage(this.#town, minX, minZ, sideM, sideM);
    // Where the two go the same way, theirs shows down both sides of the job's. Where each ends, one's round and one's square.
    const ways = [own, gps].map(({ to, path, at }) =>
      to !== null && path.length ? { path, at } : null,
    );
    const colours = wayColours(this.#data, park?.mission ?? true);
    const line = (k: 0 | 1, wide: number, colour: string, dash: number[] = []): void => {
      const way = ways[k];
      if (!way) return;
      const { path, at } = way;
      c.lineCap = dash.length ? 'butt' : 'round';
      c.lineJoin = 'round';
      c.setLineDash(dash);
      c.beginPath();
      c.moveTo(x, z);
      for (let n = at + 3; n < path.length; n += 3) {
        const p = path[n];
        if (p) c.lineTo(p.x, p.z);
      }
      const end = path[path.length - 1] as { x: number; z: number };
      c.lineTo(end.x, end.z);
      c.strokeStyle = colour;
      c.lineWidth = wide;
      c.stroke();
    };
    line(0, 12.4, '#ffffff');
    line(1, 8, '#ffffff');
    // In dashes, like it is on the road, so it's never taken for an orange job's.
    line(0, 9.2, colours.own, [9, 6]);
    line(1, 4.8, colours.job);
    c.setLineDash([]);
    ways.forEach((way, k) => {
      const end = way?.path[way.path.length - 1];
      if (!end) return;
      c.save();
      c.translate(end.x, end.z);
      c.beginPath();
      if (k) c.arc(0, 0, 5.4, 0, Math.PI * 2);
      else c.rect(-4.8, -4.8, 9.6, 9.6);
      c.fillStyle = k ? colours.job : colours.own;
      c.strokeStyle = '#ffffff';
      c.lineWidth = 2.2;
      c.fill();
      c.stroke();
      c.restore();
    });
    // Them, always pointing up.
    c.setTransform(k, 0, 0, k, px / 2, px * downShare);
    c.beginPath();
    c.moveTo(0, -8.5);
    c.lineTo(5.8, 6);
    c.lineTo(0, 2.8);
    c.lineTo(-5.8, 6);
    c.closePath();
    c.fillStyle = RED;
    c.strokeStyle = '#ffffff';
    c.lineWidth = 1.8;
    c.stroke();
    c.fill();
  }
}
