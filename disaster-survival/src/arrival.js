// Longleaf Regional, a made-up airport in North Carolina, where the American flight lands. It is the same building as the first one
// (airport.js) with another carpet, wood and signs, more vending machines, a way out past security, and rental cars across the street.
import { build as hall, rect, panelLight, GATES as FLIGHTS, SCAN, BELT, ROAD, APRON, zoneAt, roomAt as inside, rooms, SITE as FIRST, SIGNS as FIRST_SIGNS } from './airport.js';
import { FT } from './kit.js';
import { CAR } from './leaving.js';

export { zoneAt, rooms, SCAN, BELT, APRON, ROAD };
export const NAME = 'Longleaf Regional Airport', CITY = 'Longleaf, North Carolina', PI = Math.PI;
export const roomAt = (x, y) => y < -46 ? 'Rental cars' : inside(x, y);
// The grid of stored light also covers the street and the rental cars.
const px = -37, py = -113, nx = 29, ny = 71, hs = [1.5, 6], step = 4;
export const PROBES = { x0: px, y0: py, nx, ny, nh: 2, step, hs, n: nx * ny * 2, at: i => [px + (i % nx) * step, py + (Math.floor(i / nx) % ny) * step, hs[Math.floor(i / nx / ny)]] };

export const GATES = FLIGHTS.map(g => g.leaves ? { ...g, city: 'Florida', status: 'Arrived', time: '6:15 PM' } : { ...g, status: 'Cancelled', time: { 2: '6:50 PM', 3: '7:20 PM' }[g.id] });
export const START = { x: -18.6, y: 130, yaw: -PI / 2 }; // just off the plane, at gate 1
export const DOOR = { x: 20, y: .6, w: 7.8 }; // the sliding front doors

// ---------- the rental cars: everything here is lower than the airport floor, level with the street ----------
export const LOT = { x0: -36, x1: 76, y0: -112, y1: -46 }, DESK = { x: -8, y: -59.4 };
const rental = (id, name, x, tint) => ({ ...CAR, id, name, x, nose: -79.8, turn: 180, tint });
export const CARS = [rental('white', 'white SUV', 14, [.88, .89, .88]), rental('red', 'red SUV', 26, [.32, .014, .012]), rental('gray', 'gray SUV', 38, [.2, .21, .225])]; // nose away from the airport
// The green trail from the desk to the back of each car.
export const TRAILS = CARS.map(c => [[DESK.x, -57.2], [DESK.x + 5, -55.2], [c.x - 5, -55.2], [c.x, -57], [c.x, -61.4]]);

const gateSigns = FIRST_SIGNS.filter(s => /^(gate|info)/.test(s.id));
export const SIGNS = [
  ...gateSigns, { id: 'departures', at: [20, 33.6], h: 9.15, w: 17.4, t: 5.33, turn: 0 }, { id: 'departures', at: [-2, 70.98], h: 8.6, w: 17.4, t: 5.33, turn: 180, lit: .55 }, { id: 'closed', at: [-13.65, 19], h: 8.6, w: 14, t: 1.7, turn: 90 },
  { id: 'lane', at: [20.3, 52.4], h: 8.6, w: 7, t: 1.3, turn: 0, hang: 10.5 }, { id: 'lane', at: [35, 52.4], h: 8.6, w: 7, t: 1.3, turn: 0, hang: 10.5 }, { id: 'advice', at: [-3.65, 45], h: 3.6, w: 3.4, t: 4.6, turn: 90 },
  { id: 'way', at: [20, 79], h: 11, w: 19, t: 2, turn: 0, hang: 18 }, { id: 'out', at: [20, 79.32], h: 11, w: 19, t: 2, turn: 180, bare: true }, { id: 'right', at: [-3, 127], h: 10.4, w: 14, t: 2, turn: -90, hang: 18 },
  { id: 'lane-out', at: [-.4, 57.2], h: 7.6, w: 6.8, t: 1.5, turn: 180, hang: 10.5 }, { id: 'street', at: [20, 1.4], h: 9, w: 15, t: 2, turn: 180 }, { id: 'name', at: [20, -.66], h: 13.5, w: 25, t: 2.1, turn: 0 },
  { id: 'rent', at: [16, -49.62], h: ROAD + 11.7, w: 19, t: 2.8, turn: 180 }, { id: 'desk', at: [-8, -59.4], h: ROAD + 8.2, w: 10.5, t: 1.9, turn: 180, hang: ROAD + 12 }, { id: 'cars', at: [-10.6, -65.75], h: ROAD + 3.7, w: 6.6, t: 3.6, turn: 180 },
  { id: 'closedroad', at: [-35.2, -24], h: ROAD + 3.6, w: 7, t: 2.2, turn: 90 }, { id: 'closedroad', at: [75.2, -24], h: ROAD + 3.6, w: 7, t: 2.2, turn: -90 }, { id: 'inland', at: [44, -111.4], h: ROAD + 7.6, w: 13, t: 2.6, turn: 180 },
];
export const VENDING = [
  ...[['navy', 'drinks'], ['redline', 'snacks'], ['brand', 'juice'], ['navy', 'drinks'], ['orange', 'snacks'], ['brand', 'juice']].map(([col, sells], i) => ({ x: -19.6 + i * 3.6, y: 70.4, turn: 0, col, sells })),
  ...[['redline', 'snacks'], ['navy', 'drinks'], ['brand', 'juice'], ['orange', 'snacks']].map(([col, sells], i) => ({ x: 43 + i * 3.6, y: 70.4, turn: 0, col, sells })),
  { x: 5.4, y: 33.6, turn: 180, col: 'navy', sells: 'drinks' }, { x: 9, y: 33.6, turn: 180, col: 'orange', sells: 'snacks' }, { x: 49.6, y: 33.6, turn: 180, col: 'brand', sells: 'juice' },
];

export function cone(k, x, y, h) { k.box('rubber', x - .6, x + .6, y - .6, y + .6, h, h + .12); k.lathe('orange', [x, y, h + .1], [[.46, 0], [.31, .7]]); k.lathe('whiteline', [x, y, h + .1], [[.31, .7], [.2, 1.3]]); k.lathe('orange', [x, y, h + .1], [[.2, 1.3], [.08, 2.1], [0, 2.12]]); }
export function striped(k, a, b, h, t = .12) { const L = b - a, n = Math.round(L / 1.2); for (let i = 0; i < n; i++) k.box(i % 2 ? 'whiteline' : 'orange', a + L * i / n, a + L * (i + 1) / n, -t, t, h - .33, h + .33, { den: 2 }); }
export function barricade(k, x, y, turn, h) { k.push(x, y, turn, h); striped(k, -4, 4, 3.4); striped(k, -4, 4, 2.1); for (const u of [-3.4, 3.4]) { k.rbox('mullion', u - .1, u + .1, -.1, .1, 0, 5, .02); k.rbox('mullion', u - .1, u + .1, -1.4, 1.4, 0, .2, .02); } k.pop(); }
export function outside(k) {
  const R = ROAD, { x0, x1, y0, y1 } = LOT; k.phys.ground = (R - .45) * FT; k.floor(x0, x1, y0, -40, R); k.floor(x0, x1, -9, 1, R);
  // a step at the front doors, posts along the curb, and a crosswalk
  k.box('concrete', 13, 27, -4, -.36, R, 0, { skip: 'd y+', den: 1 }); k.floor(13, 27, -4, .5, 0); for (let x = -8; x <= 48; x += 8) k.solid(x - .34, x + .34, -7.74, -7.06, R, R + 3.1);
  for (let x = 12.6; x < 27; x += 2.8) rect(k, 'whiteline', x, x + 1.5, -38.6, -10.4, R - .43, true, { den: 9 }); k.poly('concrete', [[100, -40, R - .45], [-60, -40, R - .45], [-60, -40, R], [100, -40, R]], { den: 3 });
  // the lot: asphalt, marked spaces, a way out at the far side
  rect(k, 'asphalt', x0, x1, y0, y1, R + .004, true, { den: 3 }); rect(k, 'asphalt', 34, 54, -700, y0, R - .02, true, { den: 24 }); for (const x of [8, 20, 32, 44, 56, 68]) rect(k, 'whiteline', x - .17, x + .17, -82, -62, R + .02, true, { den: 9 }); rect(k, 'whiteline', 8, 68, -82.17, -81.83, R + .024, true, { den: 9 });
  for (const [x, y] of [[44, -92], [44, -104]]) { rect(k, 'yellowline', x - .25, x + .25, y - 3, y + 1, R + .02, true, { den: 9 }); k.poly('yellowline', [[x, y - 5, R + .02], [x + 1, y - 3, R + .02], [x - 1, y - 3, R + .02]], { den: 9 }); }
  k.push(0, 0, 0, R);
  // a roof over the desk and the cars, with lights under it
  k.box('panel', -18, 50, -86, -50, 12, 13.5, { den: 1 }); k.box('brand', -18.12, 50.12, -86.12, -86, 11.8, 13.7, { den: 1 }); k.box('brand', -18.12, 50.12, -50, -49.88, 11.8, 13.7, { den: 1 }); k.box('brand', -18.12, -18, -86, -50, 11.8, 13.7, { den: 1 }); k.box('brand', 50, 50.12, -86, -50, 11.8, 13.7, { den: 1 }); k.solid(-18, 50, -86, -50, 12, 13.5);
  for (const x of [-16.6, 8, 32, 48.6]) for (const y of [-51.4, -84.6]) { k.cyl('steel', [x, y, 0], [x, y, 12], .3, .3, 18, { open: true, gy: 7 }); k.lathe('concrete', [x, y, 0], [[.8, 0], [.8, 1.1], [.3, 1.3]], { seg: 20 }); k.solid(x - .7, x + .7, y - .7, y + .7, 0, 12); }
  // the desk, and the office behind it
  k.rbox('laminate', -13, -3, -61.6, -59.8, .3, 3.4, .05, { den: .4 }); k.rbox('steel', -12.9, -3.1, -61.5, -59.9, 0, .3, .02); k.rbox('pine', -13.4, -2.6, -62, -59.4, 3.4, 3.56, .04); k.box('brand', -12.8, -3.2, -59.8, -59.77, 1, 2.5, { skip: 'y-' }); k.solid(-13.4, -2.6, -62, -59.4, 0, 3.6); k.rbox('blackgloss', -11.7, -10.3, -61.2, -61.07, 3.8, 4.7, .03); k.rbox('black', -11.2, -10.8, -61.24, -60.95, 3.56, 3.85, .02);
  k.box('paint', -15, -1, -76, -66, 0, 9.4, { skip: 'd', den: .5 }); k.solid(-15, -1, -76, -66, 0, 9.4); k.box('brand', -15.05, -.95, -76.05, -65.95, 8.7, 9.45, { den: .8 }); k.box('mullion', -15.03, -.97, -76.03, -65.97, 0, .4, { skip: 'd', den: .8 }); k.box('navy', -5, -1.9, -66, -65.93, .1, 7.2, { skip: 'y-' }); k.box('steel', -5.2, -5, -66, -65.88, 0, 7.4); k.box('steel', -1.9, -1.7, -66, -65.88, 0, 7.4); k.box('steel', -5.2, -1.7, -66, -65.88, 7.2, 7.4); k.rbox('steel', -4.8, -4.65, -65.9, -65.75, 3, 4, .03);
  for (const x of [-13.2, -2.8]) { k.rbox('laminate', x - .1, x + .1, -66, -62, .1, 3.4, .03, { den: .5 }); k.solid(x - .15, x + .15, -66, -61.6, 0, 9); } k.solid(-13.4, -2.6, -62, -61.4, 3, 9);
  for (const x of [-11, 2, 14, 26, 38]) for (const y of [-57.5, -68, -78.5]) panelLight(k, x, y, 12, 1.2, 5, 2.6);
  // fences, closed road, exit gate
  const fence = (a, b) => { const L = Math.hypot(b[0] - a[0], b[1] - a[1]), n = Math.max(1, Math.round(L / 8)); k.push(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0])); for (let i = 0; i <= n; i++) k.cyl('mullion', [L * i / n, 0, 0], [L * i / n, 0, 5], .13, .13, 10); for (const h of [.4, 1.3, 2.2, 3.1, 4, 4.85]) k.box('mullion', 0, L, -.05, .05, h - .06, h + .06, { den: 2 }); k.solid(0, L, -.2, .2, -1, 12); k.pop(); };
  fence([x0, y0], [36, y0]); fence([52, y0], [x1, y0]); for (const x of [x0, x1]) { fence([x, y0], [x, -40]); fence([x, -9], [x, 1]); } fence([x0, 1], [-14.4, 1]); fence([54.4, 1], [x1, 1]);
  for (const x of [x0, x1]) { for (const y of [-34.5, -24.5, -14.5]) barricade(k, x, y, PI / 2, -.45); k.solid(x - .3, x + .3, -40, -9, -1, 12); }
  k.push(36, y0, 0); striped(k, .8, 16, 3.3, .1); k.rbox('orange', -.7, .9, -.8, .8, 0, 4, .08); for (const u of [.2, 15.8]) k.cyl('mullion', [u, .5, 0], [u, .5, 10.4], .16, .16, 12); k.solid(-.7, 16, -.4, .4, -1, 12); k.pop();
  for (const [x, y] of [[x0 + 4, -36.5], [x0 + 5, -28], [x0 + 4.4, -17], [x1 - 4, -36], [x1 - 5, -21], [x1 - 4.4, -13]]) cone(k, x, y, -.45);
  // street lights
  for (const [x, y, d] of [[-30, -44, 1], [66, -44, 1], [-30, -100, -1], [64, -100, -1]]) { k.cyl('mullion', [x, y, 0], [x, y, 19], .3, .18, 14, { gy: 6 }); k.lathe('concrete', [x, y, 0], [[.9, 0], [.9, 1], [.35, 1.1]]); k.cyl('mullion', [x, y, 18.8], [x, y + d * 5, 19.6], .11, .11, 10); k.rbox('mullion', x - .5, x + .5, y + d * 5 - 1.2, y + d * 5 + 1.2, 19.5, 19.9, .08); panelLight(k, x, y + d * 5, 19.5, .7, 1.8, 9); k.solid(x - .8, x + .8, y - .8, y + .8, 0, 19); }
  k.pop();
}
export const build = () => hall({ gates: GATES, planes: [GATES[0]], signs: SIGNS, vending: VENDING, wood: 'pine', carpet: 'moss', exit: true, more: outside });
export const SITE = { ...FIRST, id: 'arrival', roomAt, probes: PROBES, area: [-60, 180, 100, -130, APRON * FT], cover: [-18, -50, 50, -86] };
