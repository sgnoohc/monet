// The packing job: what there is to find, where it lies, and what has been packed (no three.js).
import { toWorld, FT } from './kit.js';
import { reach } from './reach.js';

export const KINDS = ['water', 'food', 'clothes'];
// at: plan feet [x, y, height it stands on]. turn: degrees, 0 faces the street. tall: middle of the thing above `at`, in feet.
export const ITEMS = [
  { id: 'case', kind: 'water', name: 'case of water', at: [11.2, 22.4, 0], turn: 200, tall: .35 },              // garage floor
  { id: 'jug', kind: 'water', name: 'water jug', at: [18.7, 33.2, 3.2], turn: 25, tall: .45 },                  // on the dryer
  { id: 'bottles', kind: 'water', name: 'water bottles', at: [1.15, 41.9, 2.84], turn: 80, tall: .5 },          // primary bath counter
  { id: 'cans', kind: 'food', name: 'canned food', at: [38.25, 36.6, 2.92], turn: -80, tall: .2 },              // pantry shelf
  { id: 'cereal', kind: 'food', name: 'cereal and peanut butter', at: [27.9, 35.35, 2.98], turn: 165, tall: .5 }, // kitchen counter
  { id: 'groceries', kind: 'food', name: 'bag of groceries', at: [25.75, 12.3, 0], turn: 160, tall: .6 },       // just inside the front door
  { id: 'shirts', kind: 'clothes', name: 'T-shirts', at: [37.4, 14.6, 0], turn: -70, tall: .2 },                // bedroom 2
  { id: 'jeans', kind: 'clothes', name: 'jeans', at: [1.7, 26.2, 0], turn: 120, tall: .2 },                     // bedroom 4
  { id: 'sweaters', kind: 'clothes', name: 'sweaters', at: [12.6, 41.6, 0], turn: 10, tall: .2 },               // primary closet
];
// One open suitcase for each kind, in the back corner of the great room, and other bags lying around them.
export const PLACE = 'great room';
export const SUITCASES = [
  { kind: 'water', at: [37.15, 57.3, 0], turn: -92 }, { kind: 'food', at: [37.15, 60.3, 0], turn: -87 }, { kind: 'clothes', at: [34.1, 61.75, 0], turn: 3 },
];
export const LUGGAGE = [
  { model: 'duffel', at: [32.2, 58.4, 0], turn: 28, solid: [.95, .45, 1.3] }, { model: 'backpack', at: [31.55, 62.75, 0], turn: 8, solid: [.5, .35, 1.6] },
  { model: 'roll', at: [35.0, 58.9, 0], turn: -38 }, { model: 'cubes', at: [33.6, 55.9, 0], turn: -20 },
];
// Makes the player walk around the suitcases and larger bags instead of through them.
export function block(phys) {
  const add = (o, hx, hy, h) => { const [x, , z] = toWorld(...o.at); return phys.addBox(x, z, hx * FT, hy * FT, o.turn * Math.PI / 180, 0, h * FT); };
  for (const l of LUGGAGE) if (l.solid) add(l, ...l.solid); return SUITCASES.map(s => add(s, 1.2, .85, 1.5)); // the suitcases move later on
}

const REACH = 1.5, PACK = 1.9; // metres

export class Packing {
  constructor() { this.reset(); }
  reset() { this.state = new Map(ITEMS.map(i => [i, 'out'])); } // out, held, packed
  count(state, kind) { let n = 0; for (const [i, s] of this.state) if (s === state && (!kind || i.kind === kind)) n++; return n; }
  get done() { return this.count('packed') === ITEMS.length; }
  // What the use button would do right now: take the nearest thing, or pack everything being carried.
  target(phys, p, yaw) {
    let best = null; const offer = (score, o) => { if (score < (best?.score ?? Infinity)) best = { ...o, score }; };
    for (const [i, s] of this.state) if (s === 'out') offer(reach(phys, p, yaw, toWorld(i.at[0], i.at[1], i.at[2] + i.tall), REACH), { take: i });
    const held = this.count('held'); if (held) for (const s of SUITCASES) offer(reach(phys, p, yaw, toWorld(s.at[0], s.at[1], 1.7), PACK), { pack: held });
    return best;
  }
  take(item) { if (this.state.get(item) === 'out') this.state.set(item, 'held'); }
  pack() { const list = [...this.state].filter(([, s]) => s === 'held').map(([i]) => i); for (const i of list) this.state.set(i, 'packed'); return list; }
}
