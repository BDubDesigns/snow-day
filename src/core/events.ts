import type { Fitted, Fuel, LineId, RideId, ShovelId, ToyId, VehicleId } from '../data';
import type { ToolId } from './belt';
import type { Face } from './carSnow';
import type { Why } from './neighbors';

// What just happened, for the view to show and sound out. The rules never wait on any of it.

export type SnowmanPart = 'base' | 'middle' | 'head' | 'hat';
export type Surface = 'snow' | 'ground' | 'wood' | 'wall' | 'tree' | 'car' | 'snowman' | 'coat';

interface At {
  x: number;
  y: number;
  z: number;
}

export type GameEvent =
  /** The car's met something that doesn't move, this fast (m/s), or gone into a bank of snow. */
  | ({ type: 'knock'; speed: number } & At)
  | ({ type: 'plough'; speed: number } & At)
  /** They've gone through a farm fence, this fast, and this many boards and posts of it are down. */
  | ({ type: 'fence'; many: number; speed: number } & At)
  /** The plow's blade: up or down, round to the left (-1), straight or right (1), and stuck behind this much.
   *  They've sat down behind it. */
  | { type: 'plowReady'; down: boolean }
  | { type: 'blade'; down: boolean }
  | { type: 'angle'; way: -1 | 0 | 1 }
  | { type: 'plowStuck'; kg: number }
  /** The same for the big blower on the front of a truck. */
  | { type: 'throwerReady'; down: boolean }
  | { type: 'intake'; down: boolean }
  | { type: 'spout'; way: -1 | 1 }
  /** They're up against a drift that what they've got can't shift, with a plow or without. */
  | { type: 'tooDeep'; plow: boolean }
  /** They've come to dig out a road that's shut off, or to plow one, and they're at the wheel. */
  | { type: 'shutOff' }
  | { type: 'toPlow' }
  /** There's a way through the drift for one car, and then for everybody, whether or not that's the job they're on. */
  | { type: 'through' }
  | { type: 'opened' }
  /** It's been signed for, and what was left standing in the way in is coming down. */
  | { type: 'fellIn' }
  /** Somebody who was snowed in has started their engine, pulled out, or has to wait for whoever's in front of them. */
  | ({ type: 'starts' | 'honk'; id: string; near: number } & At)
  | ({ type: 'pullsOut'; id: string; house: string; near: number } & At)
  | { type: 'gotIn'; is: RideId }
  /** They want to know about something with a sign on it. */
  | { type: 'forSale'; is: VehicleId }
  /** Or about something for the front of the truck. */
  | { type: 'gearForSale'; what: Fitted }
  /** Or what somebody has in his trunk. */
  | { type: 'trunk'; sells: ToyId }
  | { type: 'gotOut' }
  /** The store's doors have started to slide open, or shut again, and they've walked in through them. */
  | { type: 'storeDoor'; open: boolean }
  | { type: 'wentIn'; to: 'store' | 'home' }
  /** The one on the garage at home has started to roll up, or back down. */
  | { type: 'garageDoor'; open: boolean }
  | ({ type: 'step'; deep: number; run: boolean } & At)
  /** Off the ground, and back down again: how fast (m/s), and how deep the snow is there. */
  | ({ type: 'hop' } & At)
  | ({ type: 'landed'; speed: number; deep: number } & At)
  /** Down into a trampoline: how fast, how many times in a row, and how much snow that shook off (m³). `muffled` under snow. */
  | ({ type: 'bounce'; speed: number; times: number; muffled: boolean; volume: number } & At)
  /** They've got up on one, or it's changed under them: how clear it is (0 to 1), and whether that's enough. */
  | { type: 'onMat'; clear: number; springs: boolean }
  | ({ type: 'stab'; tool: string } & At)
  /** `firm` is how much of it a pusher had packed. */
  | ({
      type: 'cut';
      volume: number;
      full: number;
      tool: string;
      bare: boolean;
      firm: number;
    } & At)
  /** A bit of the rim of a packed pile lets go, and slides into the hole a scoop left (`dir`). */
  | ({ type: 'rim'; volume: number; dir: { x: number; z: number } } & At)
  | ({ type: 'scrape'; tool: string } & At)
  /** The pusher: where letting go left the pile, and running into more than it can move. */
  /** A push of the pusher is over. `stuckM` is how far it had gone when the pile got too heavy, if it did. */
  | ({
      type: 'shoved';
      volume: number;
      seconds: number;
      metres: number;
      maxKg: number;
      stuckM: number | null;
      /** It ran into a pile that was stuck already. */
      refused: boolean;
      ran: boolean;
      /** Which side it was turned to. */
      way: -1 | 0 | 1;
    } & At)
  /** They turned its blade to one side, or straight again. */
  | { type: 'turned'; way: -1 | 0 | 1 }
  | { type: 'stuck' }
  /** A pile that got stuck won't take another push, and one a shovel has made light enough to push again. */
  | { type: 'refused' }
  | { type: 'unstuck' }
  /** The snowblower's chute goes round, it starts or stops eating, and something it can't go over or through. */
  | { type: 'chute'; way: -1 | 0 | 1 }
  | { type: 'blows'; on: true }
  | { type: 'blows'; on: false; volume: number; seconds: number; metres: number }
  | { type: 'blowerStops'; why: 'step' | 'wall' }
  /** One short shove at a pile that's nearly too heavy. */
  | { type: 'heft'; strain: number }
  /** The icy patch: a chop at it, and how many plates it cracked if there was nothing left to break. */
  | ({ type: 'chop'; volume: number; steel: boolean; cracked: number } & At)
  /** A shovel wiggling in under ice, half a wiggle at a time, and the slab coming up (`w` across, m). */
  | ({ type: 'wiggle'; tool: 'steel' | 'red'; loose: number } & At)
  | ({
      type: 'pry';
      tool: 'steel' | 'red';
      volume: number;
      seconds: number;
      open: number;
      w: number;
    } & At)
  /** A shovel run into ice with no hole to get in by. */
  | ({ type: 'clunk' } & At)
  /** Salt going down, the shares of it that landed on ice and on snow, and how the ice is coming along. */
  /** Another dollar went on something while it's used, and how many are left. Or there wasn't one. */
  | { type: 'spent'; what: Fuel; left: number }
  | { type: 'broke'; what: Fuel }
  /** They reached for one, and that was the last of them. */
  | { type: 'noneLeft'; toy: ToyId }
  | ({ type: 'salt'; share: number; onSnow: number; pounds: number } & At)
  | ({ type: 'soak'; volume: number } & At)
  | { type: 'iceSeen' }
  | { type: 'slushy' }
  | { type: 'iceGone' }
  | { type: 'lift'; volume: number; tool: string }
  | { type: 'toss'; volume: number; gentle: number }
  /** The shovel rolled over and tipped its load out to one side (-1 is left). */
  | { type: 'dump'; volume: number; tool: string; side: -1 | 1 }
  /** Snow going over the front of a step (`w` across, and the way down), and how much one push sent down in all. */
  | ({ type: 'spill'; volume: number; w: number; dir: { x: number; z: number } } & At)
  | { type: 'dropped'; volume: number; tool: ShovelId }
  | ({ type: 'gather' } & At)
  | { type: 'packed'; pocket: number }
  | { type: 'pocketFull' }
  | { type: 'noSnow' }
  | { type: 'tired' }
  | { type: 'draw' }
  /** A snowball, or one of the toys. */
  | { type: 'throw'; power: number; toy?: ToyId | undefined }
  /** They're at a toy's fuse with the lighter, it's caught, or it's been pinched out again. It's landed on something, and it's gone off. */
  | { type: 'strike'; toy: ToyId }
  | { type: 'lit'; toy: ToyId }
  | { type: 'doused'; toy: ToyId }
  | ({ type: 'plop'; toy: ToyId; on: Surface; speed: number } & At)
  | ({
      type: 'bang';
      toy: ToyId;
      /** The snow it threw up (m³), how far across the hole is from the middle, and how deep the snow was there (m). */
      volume: number;
      r: number;
      deep: number;
      /** How much of that snow is slush (0 to 1). */
      wet: number;
      /** How far from the player it was (m). */
      away: number;
      /** The other player threw it. */
      theirs: boolean;
    } & At)
  | { type: 'grab'; shovel: ShovelId }
  | { type: 'putDown'; shovel: string }
  | ({
      type: 'splat';
      /** Which way the surface faces. */
      nx: number;
      ny: number;
      nz: number;
      on: Surface;
      size: number;
      power: number;
      part?: SnowmanPart;
    } & At)
  /** Snow comes down: how much of it was broken ice, and how packed the rest was (0 to 1). */
  | ({ type: 'land'; volume: number; broken: number; packed: number } & At)
  | ({ type: 'snowmanHit'; part: SnowmanPart; power: number; hard: boolean; dist: number } & At)
  /** He's lost his head, or he's come down, or something's blown him to bits. */
  | ({ type: 'headOff' | 'crumble'; blown?: boolean } & At)
  | { type: 'rebuilt' }
  /** Somebody on their porch waved, said thank you for a job, or ducked a snowball. */
  | { type: 'waved'; house: string; why: Why }
  | { type: 'thanked'; house: string; says: string }
  | { type: 'flinched'; house: string }
  /** They changed what's in hand: how they did it, and how many things they had to pick from. */
  | { type: 'tool'; to: ToolId; by: 'step' | 'last' | 'wheel'; of: number }
  /** They've got to where the GPS was taking them. */
  | { type: 'arrived'; at: string }
  /** They've pulled up in the spot for a job, so it's started. They tried to start on it before they had. */
  | { type: 'parked'; at: string; mission: boolean }
  | { type: 'parkFirst' }
  /** They keep driving at somebody's lawn. `first` is with the job's spot still to park in. */
  | { type: 'keepOff'; first: boolean }
  | { type: 'noCar' }
  /** They tried to dig out in the town, where nobody can yet. They asked for the clipboard in a yard that isn't the job. */
  | { type: 'noYard' }
  | { type: 'notMine' }
  | ({ type: 'sweep'; volume: number; speed: number; face: Face; dir: At } & At)
  /** Snow went over the car's edge. The car's all clear. A blade knocked into it. */
  | ({ type: 'shed'; volume: number } & At)
  | { type: 'carClear' }
  | ({ type: 'bump' } & At)
  /** They've walked up to the car. */
  | { type: 'byCar' }
  /** The job's share crossed another quarter, it's signed for, or the wind is taking the last scraps. */
  | { type: 'progress'; share: number }
  | { type: 'cleared'; seconds: number }
  /** The clipboard came up or went away, a line on it was checked or rubbed out again, and all of them are checked. */
  | { type: 'board'; up: boolean }
  | { type: 'checked' | 'erased'; line: LineId }
  | { type: 'ready'; wheel: boolean }
  /** The driveway's clear enough, but a car couldn't get out of it. */
  | { type: 'shut' }
  /** `high` is how tall what's coming down there stood, if it's more than scraps (m). */
  | ({
      type: 'swept';
      volume: number;
      w: number;
      dir: { x: number; z: number };
      high?: number;
    } & At);
