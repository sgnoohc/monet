// Quillwood Regional, a made-up airport: the last one, where the rental car goes back and the flight home leaves.
// It is Longleaf (arrival.js) with another name, other people and blue walls. Here security is open and only the Delta flight at gate 2 leaves.
import { build as hall, post, GATES as FLIGHTS, ROAD } from './airport.js';
import { outside, SITE as FIRST, SIGNS as FIRST_SIGNS, VENDING, CARS, DOOR, PROBES, SCAN, BELT, LOT, DESK } from './arrival.js';

export { VENDING, CARS, DOOR, PROBES, SCAN, BELT, LOT, DESK };
export { rooms } from './arrival.js';
export const NAME = 'Quillwood Regional Airport', CITY = 'Quillwood', HOME = 'Florida';
export const GATES = FLIGHTS.map(g => ({ ...g, ...{ 1: { city: 'Chicago', time: '9:40 AM', status: 'Cancelled', leaves: false }, 2: { city: HOME, time: '10:45 AM', status: 'Boarding', leaves: true }, 3: { city: 'Denver', time: '11:10 AM', status: 'Cancelled', leaves: false } }[g.id] }));
export const START = { x: 52, y: -99.5, yaw: Math.PI / 3 }; // in the car, just inside the lot, facing the airport and the empty space
// The way to the empty space; `bay` is the car it belongs to.
export const path = bay => [[48, -97.5], [bay.x + 6, bay.x < 30 ? -95 : -92], [bay.x + 1.2, -88], [bay.x, -83], [bay.x, -64]];

export const SIGNS = [
  ...FIRST_SIGNS.filter(s => s.id !== 'lane').map(s => s.id === 'advice' ? { ...s, id: 'liquids' } : s),
  { id: 'lane1', at: [20.3, 52.4], h: 8.6, w: 7, t: 1.3, turn: 0, hang: 10.5 }, { id: 'lane2', at: [35, 52.4], h: 8.6, w: 7, t: 1.3, turn: 0, hang: 10.5 },
  { id: 'noentry', at: [-.4, 56.86], h: 7.6, w: 6.8, t: 1.5, turn: 0, bare: true }, { id: 'return', at: [20, -86.4], h: ROAD + 11.6, w: 16, t: 2.6, turn: 0 },
];
// The way out past security is one-way: two posts with a strap, and a guard beside them.
function strap(k) { post(k, -3.4, 56.5); post(k, 2.6, 56.5); k.box('navy', -3.4, 2.6, 56.47, 56.53, 2.85, 3.05, { den: 1 }); k.solid(-4, 3.3, 56.3, 56.7, -.5, 4); }
export const build = () => hall({ gates: GATES, planes: [GATES[1]], signs: SIGNS, vending: VENDING, wood: 'pine', carpet: 'moss', exit: true, swap: { paint: 'sea' }, more: k => { outside(k); strap(k); } });
export const SITE = { ...FIRST, id: 'depart' };
