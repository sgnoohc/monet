// The house, in feet. x runs left to right seen from the street, y runs from the
// garage front (0) towards the back yard. Everything else is generated from this.
//
// The numbers were measured from a video walkthrough: matching corners were marked in
// about 25 frames and the camera positions and room sizes were solved together. Rooms the
// video never shows (laundry, bedroom 4, inside the garage) are estimates.
export const W = 39.1, D = 63.6, CEIL = 9, FRONT = 6.15, ENTRY = 11.05, GX = 21.1, HX = 26.5;
export const GROUND = -0.5;

const win = (u, w, sill, top, o = {}) => ({ kind: 'window', u, w, sill, top, ...o });
// Doors hinge at the start of the wall unless `end`; side 1 swings to the left of a -> b, -1 to the right.
const door = (u, w, o = {}) => ({ kind: 'door', u, w, sill: 0, top: 6.7, open: true, side: 1, name: 'door', ...o });
const pair = (u, w, side) => ({ kind: 'pair', u, w, sill: 0, top: 6.7, side, name: 'closet doors' });

// Outside walls run counter-clockwise, so the outside is on the right of a -> b.
export const outside = [
  { a: [0, 0], b: [GX, 0], openings: [{ kind: 'garage', u: 2.6, w: 16, sill: 0, top: 7, name: 'garage door' }] },
  { a: [GX, 0], b: [GX, ENTRY] },
  { a: [GX, ENTRY], b: [HX, ENTRY], openings: [door(1.2, 3, { style: 'front', open: false, name: 'front door', top: 8 })] },
  { a: [HX, ENTRY], b: [HX, FRONT] },
  { a: [HX, FRONT], b: [W, FRONT], openings: [win(3.5, 5.6, 2.2, 6.8, { double: true, prairie: true })] },   // bedroom 2
  { a: [W, FRONT], b: [W, D], openings: [
    win(12.05, 3.8, 5.6, 6.9, { fixed: true }),       // over the tub
    win(18.25, 2.7, 2.2, 6.8),                        // bedroom 3
    win(41.05, 2.8, 2.2, 6.8) ] },                    // great room, beside the refrigerator
  { a: [W, D], b: [0, D], openings: [
    win(2.5, 2.8, 2.2, 6.8),
    { kind: 'slider', u: 9, w: 7.7, sill: 0, top: 7.2, name: 'patio door' },
    win(20.6, 2.8, 2.2, 6.8),
    win(29.5, 5.6, 2.2, 6.8, { double: true }) ] },   // primary bedroom
  { a: [0, D], b: [0, 0], openings: [
    win(7.6, 2.7, 2.2, 6.8),                          // primary bedroom
    win(25.7, 1.5, 4.2, 6.8, { fixed: true }),        // primary bath
    win(30.4, 2.6, 2.2, 6.8),                         // bedroom 4
    win(52.2, 3.4, 3.4, 6.7) ] },                     // garage
];

export const inside = [
  // garage, side passage, laundry, bedroom 4
  { a: [0, 24.1], b: [GX, 24.1], openings: [door(15, 2.7, { side: -1, open: false, name: 'garage entry' })] },
  { a: [GX, ENTRY], b: [GX, 24.1] },
  { a: [11, 28.2], b: [GX, 28.2] },
  { a: [11, 24.1], b: [11, 34.8], openings: [door(.6, 2.6), pair(5.2, 4.4, 1)] },
  { a: [14.3, 28.2], b: [14.3, 34.8] },
  { a: [0, 34.8], b: [GX, 34.8] },
  // hall, left side: laundry, then the half bath
  { a: [GX, 28.2], b: [GX, 41.6], openings: [door(1.2, 2.5, { side: -1, end: true, open: false, name: 'laundry door' }), door(8.8, 2.3, { ang: 2.95 })] },
  { a: [17.75, 34.8], b: [17.75, 45.4] },
  { a: [17.75, 41.6], b: [GX, 41.6] },
  // primary suite
  { a: [0, 45.4], b: [17.75, 45.4], openings: [door(4.5, 2.6, { side: -1, end: true }), { kind: 'pocket', u: 8.1, w: 2.3, sill: 0, top: 6.7, open: true, name: 'closet door' }] },
  { a: [13, 45.4], b: [13, D], openings: [door(.7, 2.6)] },
  { a: [7.6, 40.5], b: [7.6, 45.4] },
  { a: [7.6, 40.5], b: [10.9, 40.5] },
  { a: [10.9, 34.8], b: [10.9, 40.5] },
  { a: [0, 38.4], b: [3.9, 38.4], stub: true },
  // hall, right side: a nook with bedroom 2, the bath and bedroom 3, then a linen closet
  { a: [HX, ENTRY], b: [HX, 16] },
  { a: [HX, 16], b: [30.1, 16], openings: [door(.6, 2.5, { side: -1 })] },
  { a: [30.1, 16], b: [30.1, 22.8], openings: [door(2.9, 2.5, { side: -1, end: true })] },
  { a: [30.1, 17.2], b: [W, 17.2] },
  { a: [HX, 22.8], b: [W, 22.8], openings: [door(.6, 2.5, { side: 1 })] },
  { a: [HX, 22.8], b: [HX, 34.3], openings: [door(3.7, 2.2, { side: 1, end: true, open: false, name: 'linen closet' })] },
  { a: [28.7, FRONT], b: [28.7, 12.9], openings: [pair(1.3, 4.2, -1)] },
  { a: [HX, 12.9], b: [28.7, 12.9] },
  { a: [HX, 25.5], b: [28.7, 25.5] },
  { a: [HX, 29], b: [28.7, 29] },
  { a: [28.7, 25.5], b: [28.7, 34.3], openings: [pair(4.1, 4.2, -1)] },
  // kitchen range wall and the corner pantry
  { a: [HX, 34.3], b: [W, 34.3] },
  { a: [36.1, 34.3], b: [36.1, 36.3] },
  { a: [36.1, 36.3], b: [W, 39.3], openings: [door(.95, 2.3, { side: 1, end: true, name: 'pantry door', ang: 1.2 })] },
];

// [name, x0, x1, y0, y1, floor, zone]: floors and ceilings; rooms in one zone are open to each other.
export const rooms = [
  ['Garage', 0, GX, 0, 24.1, 'concrete'],
  ['Hall', GX, HX, ENTRY, 34.3, 'plank'],
  ['Hall', HX, 30.1, 16, 22.8, 'plank'],
  ['Side hall', 11, GX, 24.1, 28.2, 'plank'],
  ['Laundry', 14.3, GX, 28.2, 34.8, 'tile'],
  ['Bedroom 4', 0, 11, 24.1, 34.8, 'plank'],
  ['Bedroom 4 closet', 11, 14.3, 28.2, 34.8, 'plank'],
  ['Half bath', 17.75, GX, 34.8, 41.6, 'tile'],
  ['Primary bath', 0, 7.6, 34.8, 45.4, 'tile'],
  ['Shower', 7.6, 10.9, 34.8, 40.5, 'tile', 'Primary bath'],
  ['Primary closet', 10.9, 17.75, 34.8, 40.5, 'plank'],
  ['Primary closet', 7.6, 17.75, 40.5, 45.4, 'plank'],
  ['Primary bedroom', 0, 13, 45.4, D, 'plank'],
  ['Bedroom 2 closet', HX, 28.7, FRONT, 12.9, 'plank'],
  ['Bedroom 2', HX, 28.7, 12.9, 16, 'plank'],
  ['Bedroom 2', 28.7, W, FRONT, 16, 'plank'],
  ['Bedroom 2', 30.1, W, 16, 17.2, 'plank'],
  ['Bathroom', 30.1, W, 17.2, 22.8, 'tile'],
  ['Bedroom 3', HX, W, 22.8, 25.5, 'plank'],
  ['Bedroom 3', 28.7, W, 25.5, 34.3, 'plank'],
  ['Linen closet', HX, 28.7, 25.5, 29, 'plank'],
  ['Bedroom 3 closet', HX, 28.7, 29, 34.3, 'plank'],
  ['Kitchen', GX, W, 34.3, 45.4, 'plank', 'Great room'],
  ['Great room', 17.75, GX, 41.6, 45.4, 'plank'],
  ['Great room', 13, W, 45.4, D, 'plank'],
];
export const trays = [[26.2, 35.9, 47.9, 60.2], [15.7, 21.3, 51.4, 60.1], [3.3, 9.9, 49.4, 59.5]], TRAY = 9.8;
export const fans = [[31.05, 54.05, TRAY], [6.6, 54.4, TRAY], [33.9, 11.7, 9], [33.9, 28.5, 9], [5.4, 29.4, 9], [26.4, 67.6, 9]];
export const porch = { x0: 19.7, x1: 33.2, y0: D + .25, y1: 71.3 };
export const lot = { x0: -5.5, x1: 44.5, fence0: 42, y1: 96, walk0: -27, walk1: -22.5, curb: -32, road: -56 };

const inPantry = (x, y) => x > 36.1 && y > 34.3 && y - 36.3 < (x - 36.1) * (3 / 3);
function find(x, y) { for (const r of rooms) if (x >= r[1] && x < r[2] && y >= r[3] && y < r[4]) return r; }
// Which connected space a point belongs to; used to group surfaces for lighting and reflections.
export function zoneAt(x, y, h = 4) {
  if (h > 10.3 || h < -.3) return 'out';
  if (inPantry(x, y) && x < W && y < 40) return 'Pantry';
  const r = find(x, y); return r ? r[6] || r[0] : 'out';
}
export function roomAt(x, y) {
  if (inPantry(x, y) && x < W && y < 40) return 'Pantry';
  const r = find(x, y); if (r) return r[0] === 'Shower' ? 'Primary bath' : r[0];
  if (x > GX && x < HX && y > FRONT - 1 && y < ENTRY) return 'Front entry';
  if (x > porch.x0 && x < porch.x1 && y >= D && y < porch.y1) return 'Screened porch';
  if (x > lot.x0 && x < lot.x1 && y >= lot.fence0 && y < lot.y1) return 'Back yard';
  if (y < lot.curb) return 'Street';
  return y < 0 ? 'Front yard' : 'Side yard';
}
