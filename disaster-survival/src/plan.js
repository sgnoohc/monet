// The house, in feet. x runs left to right seen from the street, y runs from the
// garage front (0) towards the back yard. Everything else is generated from this.
//
// Outside sizes come from the published floor area (about 1,900 sq ft plus garage and
// porch). Room positions follow the builder's walkthrough video; the exact interior
// dimensions are estimates, so correct them here if you measure the real thing.
export const W = 40, D = 61, CEIL = 9;

const win = (u, w, sill, top, o = {}) => ({ kind: 'window', u, w, sill, top, ...o });
const door = (u, w, o = {}) => ({ kind: 'door', u, w, sill: 0, top: 6.8, open: true, ...o });
const pair = (u, w, side) => ({ kind: 'pair', u, w, sill: 0, top: 6.8, side });

// Outside walls run counter-clockwise, so the outside is on the right of a -> b.
export const outside = [
  { a: [0, 0], b: [21, 0], openings: [{ kind: 'garage', u: 2.5, w: 16, sill: 0, top: 7.4 }] },
  { a: [21, 0], b: [21, 11] },
  { a: [21, 11], b: [26.5, 11], openings: [door(1.25, 3, { style: 'front', open: false, name: 'front door' })] },
  { a: [26.5, 11], b: [26.5, 6] },
  { a: [26.5, 6], b: [40, 6], openings: [win(4, 6, 2.9, 6.9, { double: true })] },
  { a: [40, 6], b: [40, 61], openings: [
    win(15.6, 3.8, 5.7, 7, { fixed: true }),          // over the tub
    win(26, 3, 2.4, 6.9),                             // bedroom 3
    win(47, 3, 2.4, 6.9) ] },                         // great room
  { a: [40, 61], b: [0, 61], openings: [
    win(2, 3, 2.4, 6.9),
    { kind: 'slider', u: 6.5, w: 8, sill: 0, top: 6.9, name: 'patio door' },
    win(18, 3, 2.4, 6.9),
    win(29.5, 6, 2.4, 6.9, { double: true }) ] },     // primary bedroom
  { a: [0, 61], b: [0, 0], openings: [
    win(6, 3, 2.4, 6.9),                              // primary bedroom
    win(18.5, 1.5, 4, 6.9, { fixed: true }),          // primary bath
    win(33, 3, 2.4, 6.9),                             // bedroom 4
    win(50, 3, 2.9, 6.9) ] },                         // garage
];

export const inside = [
  { a: [0, 21], b: [21, 21], openings: [door(18, 2.7, { name: 'garage entry', open: false })] },
  { a: [21, 11], b: [21, 36], openings: [door(11.3, 2.7, { side: 1 }), door(21.8, 2.5, { side: -1, open: false })] },
  { a: [26.5, 11], b: [26.5, 38], openings: [door(2.6, 2.7, { side: -1 }), door(12, 2.6, { side: -1 }), door(18.4, 2.7, { side: -1 })] },
  { a: [26.5, 18], b: [40, 18], openings: [pair(4.5, 5, -1)] },
  { a: [26.5, 20.2], b: [40, 20.2] },
  { a: [26.5, 26.2], b: [40, 26.2] },
  { a: [26.5, 28.4], b: [40, 28.4], openings: [pair(5.5, 5, 1)] },
  { a: [26.5, 38], b: [40, 38] },
  { a: [34.3, 38], b: [40, 43.7], openings: [door(2.75, 2.5, { side: 1, name: 'pantry door' })] },
  { a: [13, 21], b: [13, 32], openings: [door(3, 2.7, { side: 1 }), pair(6.5, 4, 1)] },
  { a: [13, 27], b: [21, 27], openings: [door(4.7, 2.5, { side: 1 })] },
  { a: [15, 27], b: [15, 32] },
  { a: [0, 32], b: [21, 32] },
  { a: [15, 36], b: [21, 36] },
  { a: [15, 32], b: [15, 61], openings: [door(14.3, 2.7, { side: 1 })] },
  { a: [9, 32], b: [9, 45] },
  { a: [0, 45], b: [15, 45], openings: [door(4.4, 2.7, { side: -1 }), door(10.8, 2.5, { side: -1 })] },
];

// [name, x0, x1, y0, y1, floor]
export const rooms = [
  ['Garage', 0, 21, 0, 21, 'concrete'],
  ['Front entry', 21, 26.5, 6, 11, 'concrete'],
  ['Hall', 21, 26.5, 11, 38, 'plank'],
  ['Bedroom 2', 26.5, 40, 6, 18, 'plank'],
  ['Bedroom 2 closet', 26.5, 40, 18, 20.2, 'plank'],
  ['Bathroom', 26.5, 40, 20.2, 26.2, 'tile'],
  ['Bedroom 3 closet', 26.5, 40, 26.2, 28.4, 'plank'],
  ['Bedroom 3', 26.5, 40, 28.4, 38, 'plank'],
  ['Laundry', 13, 21, 21, 27, 'tile'],
  ['Bedroom 4', 0, 13, 21, 32, 'plank'],
  ['Bedroom 4 closet', 13, 15, 27, 32, 'plank'],
  ['Half bath', 15, 21, 27, 32, 'tile'],
  ['Coat closet', 15, 21, 32, 36, 'plank'],
  ['Primary bath', 0, 9, 32, 45, 'tile'],
  ['Walk-in closet', 9, 15, 32, 45, 'plank'],
  ['Primary bedroom', 0, 15, 45, 61, 'plank'],
  ['Pantry', 37.6, 40, 38, 40.4, null],
  ['Kitchen', 26.5, 40, 38, 49, null],
  ['Great room', 15, 40, 36, 61, 'plank'],
  ['Screened porch', 23.5, 40, 61, 71, 'concrete'],
];

export const trays = [[18, 37, 50, 59], [2.5, 12.5, 48, 58.5]];
export const fans = [[29, 54.5, 9.9], [7.5, 53, 9.9], [33, 12, 9], [33, 33, 9], [6.5, 26.5, 9], [31.7, 66, 9]];
export const porch = { x0: 23.5, x1: 40, y0: 61, y1: 71 };
export const lot = { x0: -5, x1: 45, fence0: 40, y1: 95 };
export const GROUND = -0.5;

export function roomAt(x, y) {
  for (const r of rooms) if (x >= r[1] && x < r[2] && y >= r[3] && y < r[4]) return r[0];
  if (x > lot.x0 && x < lot.x1) {
    if (y >= lot.fence0 && y < lot.y1) return 'Back yard';
    if (y > -26 && y < lot.fence0) return 'Front yard';
  }
  if (y <= -32 && y >= -56) return 'Street';
  return 'Neighborhood';
}
