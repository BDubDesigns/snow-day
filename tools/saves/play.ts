import {
  buyAndLoad,
  buyGear,
  buyRide,
  type Career,
  gearWanted,
  getPaid,
  newCareer,
  offers,
  openLoop,
  ridesFor,
  sleep,
  stockUp,
  takeRide,
  toSave,
  wares,
  watched,
} from '../../src/core/career';
import { idsOf } from '../../src/core/saves';
import { loadGameData, type ToyId } from '../../src/data';

// Plays Career by its own rules, and has what it saves along the way (take.mjs keeps that).

const data = loadGameData();
export const saves: { when: string; text: string }[] = [];
const keep = (when: string, career: Career): void => {
  saves.push({ when, text: toSave(career) });
};

/** Everything they've the money for. */
function shop(career: Career): Career {
  const tool = wares(data, career).find((w) => !w.each && buyAndLoad(data, career, w.tool))?.tool;
  const ride = ridesFor(data, career).find((r) => buyRide(data, career, r));
  const gear = gearWanted(data, career);
  const next =
    (tool && buyAndLoad(data, career, tool)) ??
    (ride && buyRide(data, career, ride)) ??
    (gear && buyGear(data, career, gear));
  return next ? shop(next) : career;
}

/** Every job there is that day, one in five of them left early. */
function work(career: Career, n = 0): Career {
  const all = offers(data, career);
  const offer = all.find((o) => o.neighbor.loop === 'shut') ?? all[0];
  if (!offer) return career;
  const through = offer.neighbor.loop === 'shut' ? openLoop(data, career) : career;
  const spent = offer.icy && career.tools.includes('salt') ? { melt: 4 } : {};
  return work(getPaid(data, through, offer, (career.day + n) % 5 ? 100 : 63, { spent }), n + 1);
}

const first = newCareer(data);
keep('The first morning', first);
const [one] = offers(data, first);
if (one) keep('After the first job', getPaid(data, first, one, 100));
let career = first;
for (let quiet = 0; quiet < 12 && career.day < 200;) {
  const was = [career.tools, career.rides, career.done, career.plow, career.thrower].join();
  career = work(shop(career));
  if (career.day === 5) keep('The evening of day 5', career);
  career = watched(sleep(data, career));
  const is = [career.tools, career.rides, career.done, career.plow, career.thrower].join();
  quiet = is === was ? quiet + 1 : 0;
}
// And then everything there is to have done, whether or not anybody could have all of it.
const ids = idsOf(data);
for (const toy of ids.toys as ToyId[]) career = stockUp(data, career, toy) ?? career;
career = takeRide(data, career, data.garage.starts) ?? career;
keep('With everything there is', {
  ...work(career),
  ...{ snowshoes: true, plow: true, thrower: true, opened: true },
  ...{ done: ids.neighbors, been: ids.places, taught: ids.lessons, feats: ids.toys as ToyId[] },
  ended: data.career.chapters.filter((c) => c.ends).length,
});
