// Inside the plane, as data and code (no three.js): the end of the jet bridge, a galley, first class and economy.
// The same cabin serves every flight; each airline gets its own seat colours. x runs across (the left side of the plane is +x,
// where the door is), y runs from the cockpit (0) to the tail, the floor is at 0. The baked light is shared by all airlines.
import { Kit } from './kit.js';
import { rect, panelLight, plane, wings, JET, APRON } from './airport.js';

const PI = Math.PI, FT = .3048, C = 2.6, R = 6.05; // the round body: height of its middle, and its radius inside
export const LENGTH = 92, DOOR = { y: 4.6, w: 2.8, h: 6.2 }, BRIDGE = { x0: 6.5, x1: 36, w: 3.7, h: 8 };
const wallX = h => Math.sqrt(R * R - (h - C) ** 2), UP = C - JET.h, GROUND = APRON + UP; // the outside is drawn for the airport's floor; the plane's is lower
export const START = { x: 30, y: DOOR.y, yaw: PI / 2 };

// ---------- seats ----------
export const FIRST = 4, ROWS = 28, PITCH = 2.6; // rows 1 to 4 are first class, 5 to 28 economy
const AISLE = 1.02, SEAT = 1.49, WIDE = 2, INNER = 1.35;
export const rowY = r => r <= FIRST ? 10.6 + (r - 1) * 3.2 : 24.6 + (r - FIRST - 1) * PITCH; // where someone's hips are
const SIDES = { A: 1, B: 1, C: 1, D: -1, E: -1, F: -1 }, OUT = { A: 2, B: 1, C: 0, D: 0, E: 1, F: 2 };
export function seat(name) { // 'B22' -> where it is
  const l = name[0], r = +name.slice(1), s = SIDES[l]; if (!s || !(r >= 1 && r <= ROWS) || r <= FIRST && (l === 'B' || l === 'E')) return null;
  return { name, row: r, side: s, x: s * (r <= FIRST ? INNER + WIDE * ((OUT[l] ? 1 : 0) + .5) : AISLE + SEAT * (OUT[l] + .5)), y: rowY(r) };
}
export const MINE = seat('B22'); // the player's
// The other passengers: where they sit and what they do there. Row 22 on the left stays free, so the player gets in and has a view.
export const PASSENGERS = [['A1', 'phone'], ['D2', 'sleep'], ['F4', 'window'], ['C7', 'phone'], ['F8', 'window'], ['A10', 'window'], ['E12', 'sit'], ['D13', 'phone'], ['C15', 'sleep'], ['A17', 'window'], ['F18', 'sit'], ['D20', 'sit'], ['F22', 'phone'], ['C24', 'sit'], ['E26', 'sleep']];
export const CREW = { x: -1.9, y: 4.2, yaw: -PI / 2 }; // the flight attendant who greets people at the door

// ---------- places ----------
export const rooms = [['Cabin', -6.5, 6.5, 0, LENGTH, 'carpet'], ['Jet bridge', BRIDGE.x0, BRIDGE.x1, DOOR.y - BRIDGE.w, DOOR.y + BRIDGE.w, 'carpet']];
export const zoneAt = (x, y, h = 4) => h < -.3 ? 'out' : y > -.1 && y < LENGTH + .1 && Math.abs(x) < 6.5 && h < 7.7 ? 'Cabin' : x >= BRIDGE.x0 && x < BRIDGE.x1 && Math.abs(y - DOOR.y) < BRIDGE.w + .05 && h < BRIDGE.h + .1 ? 'Jet bridge' : 'out';
const BULK = 7.3, SPLIT = 21.6, AFT = 86;
export const roomAt = (x, y) => { // also says which row the player is at, which helps to find the seat
  if (x > BRIDGE.x0 - .3) return 'Jet bridge'; if (y < BULK || y > AFT) return 'Galley'; let r = 1; while (r < ROWS && y > (rowY(r) + rowY(r + 1)) / 2) r++; return `${y < SPLIT ? 'First class' : 'Economy'}, row ${y < SPLIT ? Math.min(r, FIRST) : Math.max(r, FIRST + 1)}`;
};
const step = 2.5, x0 = -5, y0 = 1.1, nx = 17, ny = 37, hs = [1.6, 5];
export const PROBES = { x0, y0, nx, ny, nh: 2, step, hs, n: nx * ny * 2, at: i => [x0 + (i % nx) * step, y0 + (Math.floor(i / nx) % ny) * step, hs[Math.floor(i / nx / ny)]] };
export const SITE = { id: 'plane', zoneAt, roomAt, rooms, probes: PROBES, area: [-70, 120, 110, -60, GROUND * FT], far: [0, 0, 150, 320], lamps: .42, tops: { Cabin: 7.3, 'Jet bridge': 8 }, boxes: {}, spots: { Cabin: [0, 44], 'Jet bridge': [20, DOOR.y] } };

// Seat leather, the piece over the headrest, and the curtain, as tints of the seat material and of white plastic.
export const LOOKS = { american: { seat: [2.6, 3.1, 4.0], head: [.1, .17, .34], first: [4.4, 4.1, 3.8], trim: [.16, .24, .42] }, delta: { seat: [1.7, 2.6, 5.4], head: [.5, .035, .06], first: [3.2, 3.5, 4.6], trim: [.05, .09, .24] }, united: { seat: [2.1, 3.2, 6.2], head: [.09, .2, .5], first: [2.8, 3.4, 5.2], trim: [.06, .13, .4] } };

// ---------- one seat ----------
// Local frame: u across, v towards the tail, hips at the origin. w: width, H: how high the back goes, wide: first class.
function chair(k, u, w, H, look, big) {
  const leather = { col: big ? look.first : look.seat }, hw = w / 2, D = big ? .3 : .23;
  k.push(u, 0); k.rbox('seat', -hw + .04, hw - .04, big ? -1.3 : -1.18, .42, 1.08, 1.5, .11, { ...leather, den: .55 }); if (big) k.rbox('seat', -hw + .08, hw - .08, -1.34, -1.0, .55, 1.1, .08, { ...leather, den: .8 });
  // the back: one smooth shell, thicker at the shoulders, with wings beside the head
  k.tilt(0, .5, 1.42, -.17); const body = (a, b) => (s, t) => { const h = a + (b - a) * t, q = h / H, top = Math.sqrt(Math.max(0, 1 - Math.max(0, (q - .9) / .1) ** 2)), A = s * 2 * PI, c = Math.cos(A), n = Math.sin(A), e = v => Math.sign(v) * Math.abs(v) ** .42, wide = (hw - .03) * (q > .72 ? 1 - .16 * Math.min(1, (q - .72) / .12) : 1) * (.55 + .45 * top), thick = (D + .07 * Math.sin(Math.min(1, q * 1.2) * PI)) * (.25 + .75 * top), wing = q > .74 ? -.13 * Math.min(1, (q - .74) / .08) * Math.abs(c) ** 5 * top : 0; return [e(c) * wide, e(n) * thick * .5 + wing * (.7 - .3 * n), h]; };
  k.surf('seat', 24, 12, body(0, H), { ...leather, gx: 12, gy: 8, ru: 3, rv: 1.6 });
  // cover on the headrest
  const shell = body(0, H); k.surf('cabin', 12, 4, (s, t) => { const p = shell(.75 + (s - .5) * .19, .765 + .155 * t); return [p[0], p[1] - .014, p[2]]; }, { col: look.head.map((v, i) => v / [.66, .655, .64][i]), gx: 4, gy: 3 });
  // behind it: screen, folded table, pocket
  const b = D / 2 + .035; k.rbox('black', -.44, .44, b - .03, b + .025, H * .66, H * .66 + .56, .02, { den: 2, skip: 'y-' }); k.box('blackgloss', -.4, .4, b + .024, b + .028, H * .66 + .05, H * .66 + .51, { skip: 'd u x- x+ y-', den: 2 }); k.rbox('laminate', -hw + .16, hw - .16, b, b + .07, H * .34, H * .34 + .74, .025, { den: 1, skip: 'y-' }); k.rbox('steel', -.07, .07, b + .06, b + .1, H * .34 + .68, H * .34 + .8, .015, { den: 2, skip: 'y-' });
  k.box('black', -hw + .2, hw - .2, b, b + .09, .12, H * .3, { den: 1.4, skip: 'y- d' }); k.box('cabin', -hw + .26, hw - .3, b + .02, b + .06, .3, H * .335, { den: 2, skip: 'y- d' });
  k.pop(); k.pop();
}
function group(k, side, row, look) { // the seats of one row on one side
  const big = row <= FIRST, n = big ? 2 : 3, w = big ? WIDE : SEAT, a = big ? INNER : AISLE, H = big ? 2.95 : 2.62, L = n * w; k.push(side * (a + L / 2), rowY(row));
  for (let i = 0; i < n; i++) chair(k, -L / 2 + (i + .5) * w, w - (big ? .34 : .1), H, look, big);
  for (let i = 0; i <= n; i++) { const u = -L / 2 + i * w, q = big ? .17 : .065, lo = big ? 1.1 : 1.92; k.rbox(big ? 'laminate' : 'rubber', u - q, u + q, -.92, .34, lo, 2.12, .035, { den: big ? .7 : 1.4, ...(big ? { col: [.42, .43, .46] } : {}) }); if (!big) k.rbox('steel', u - .04, u + .04, .1, .3, 1.4, 1.95, .02, { den: 2 }); }
  for (const u of [-L / 2 + .55, L / 2 - .55]) { k.rbox('steel', u - .05, u + .05, -1, -.86, .05, 1.1, .02, { den: 2 }); k.rbox('steel', u - .05, u + .05, .2, .34, .05, 1.1, .02, { den: 2 }); k.box('mullion', u - .08, u + .08, -1.1, .5, 0, .06, { den: 2, skip: 'd' }); } k.box('steel', -L / 2 + .1, L / 2 - .1, -1, -.88, 1.02, 1.1, { den: 2 }); k.pop();
}

// ---------- the shell ----------
const BAY = 1.73, BAYS = 45, W0 = 8.1, LOW = 2.9, HIGH = 4.95, MID = 3.92; // window bays
function windows(k, s) {
  const N = 24, on = (q, a, b) => { const e = Math.floor(q * 4 + 1e-9), f = q * 4 - e; return [[-a + 2 * a * f, -b], [a, -b + 2 * b * f], [a - 2 * a * f, b], [-a, b - 2 * b * f]][Math.max(0, Math.min(3, e))]; }, oval = (y, h, a, b) => { const t = Math.atan2(h / 1.02, y / .865), c = Math.cos(t), n = Math.sin(t), r = (Math.abs(c) ** 3.4 + Math.abs(n) ** 3.4) ** (-1 / 3.4); return [c * r * a, n * r * b]; };
  for (let i = 0; i < BAYS; i++) { const y = W0 + (i + .5) * BAY, hh = (HIGH - LOW) / 2, m = (HIGH + LOW) / 2, flip = s > 0;
    k.surf('cabin', N, 3, (q, t) => { const o = on(((q % 1) + 1) % 1, BAY / 2, hh), n = oval(o[0], o[1], .52, .71), Y = o[0] + (n[0] - o[0]) * t, h = m + o[1] + (n[1] - o[1]) * t; return [s * wallX(h), y + Y, h]; }, { flip, gx: 21, gy: 4 });
    k.surf('cabin', 32, 6, (q, t) => { const A = (q - .375) * 2 * PI, r = t < .5 ? [.06 * Math.sin(t * PI), .06 * (1 - Math.cos(t * PI))] : [.06 + .11 * (t - .5) * 2, .06 + .33 * (t - .5) * 2], n = oval(.865 * Math.cos(A), 1.02 * Math.sin(A), .52 - r[0], .71 - r[0]), h = m + n[1]; return [s * (wallX(h) + r[1]), y + n[0], h]; }, { flip, gx: 17, gy: 4 }); // a rounded edge, then the funnel to the pane
    const X = s * (wallX(MID) + .4), a = .5, b = .68, p = [[X, y - a, m - b], [X, y + a, m - b], [X, y + a, m + b], [X, y - a, m + b]]; k.poly('tintglass', s > 0 ? p.slice().reverse() : p);
    const shade = i === 34 || i === 33 || i === 35 ? 0 : k.rnd(); if (shade > .55) { const d = .2 + (shade - .55) * 1.6, q = X - s * .1; const f = [[q, y - .45, m + .62 - d], [q, y + .45, m + .62 - d], [q, y + .45, m + .62], [q, y - .45, m + .62]]; k.poly('cabin', s > 0 ? f.reverse() : f, { col: [.93, .93, .92] }); k.poly('cabin', s > 0 ? f.map(v => [v[0] + .02, v[1], v[2]]).reverse() : f.map(v => [v[0] - .02, v[1], v[2]]).reverse()); }
  }
}
const BIN = [[5.44, 5.28], [4.4, 5.33], [3.2, 5.38], [2.55, 5.44], [2.28, 5.62], [2.24, 5.95], [2.32, 6.35], [2.52, 6.68], [2.85, 6.9]]; // underside of the bins, around the edge and up
const along = (P, t) => { const x = Math.min(P.length - 1 - 1e-6, Math.max(0, t * (P.length - 1))), i = Math.floor(x), f = x - i, g = j => P[Math.max(0, Math.min(P.length - 1, j))], q = j => { const [a, b, c, d] = [g(i - 1)[j], g(i)[j], g(i + 1)[j], g(i + 2)[j]]; return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f); }; return [q(0), q(1)]; };
function strip(k, s, y0, y1, h0, h1, o = {}) { k.surf('cabin', 6, 1, (a, t) => { const h = h0 + (h1 - h0) * a; return [s * wallX(h), y0 + (y1 - y0) * t, h]; }, { flip: s < 0, gx: 5, gy: Math.max(3, Math.round((y1 - y0) / 1.3)), ...o }); } // a piece of side wall
function bins(k, s, a, b) { // overhead bins from a to b
  const n = Math.max(1, Math.round((b - a) / 5.2)), L = (b - a) / n; k.box('black', s > 0 ? 2.75 : -4.6, s > 0 ? 4.6 : -2.75, a + .05, b - .05, 5.5, 6.7, { den: 3 });
  for (let i = 0; i < n; i++) { const p = a + i * L, q = p + L - .035; k.surf('cabin', 16, 1, (c, t) => { const v = along(BIN, c); return [s * v[0], p + (q - p) * t, v[1]]; }, { flip: s < 0, gx: 13, gy: 6 }); k.rbox('steel', s > 0 ? 2.19 : -2.27, s > 0 ? 2.27 : -2.19, (p + q) / 2 - .2, (p + q) / 2 + .2, 5.74, 5.86, .02, { den: 2 }); }
  for (const e of [a, b]) k.poly('cabin', (e === a) === (s > 0) ? BIN.map(v => [s * v[0], e, v[1]]).concat([[s * 4.2, e, 6.9]]).reverse() : BIN.map(v => [s * v[0], e, v[1]]).concat([[s * 4.2, e, 6.9]]), { den: .7 });
}
function flat(k, mat, s, a, y, dir, H, o = {}) { // upright board from x = a out to the round wall, facing dir along y
  const p = [[s * a, y, 0]]; for (let i = 0; i <= 8; i++) { const h = H * i / 8; p.push([s * (wallX(h) + .03), y, h]); } p.push([s * a, y, H]); k.poly(mat, s * dir < 0 ? p : p.reverse(), { den: .6, ...o });
}
function cart(k, x0, x1, h0, h1, y, dir, col) { const a = Math.min(y, y + dir * .05), b = Math.max(y, y + dir * .05); k.rbox('steel', x0 + .02, x1 - .02, a, b, h0 + .02, h1 - .02, .02, { den: .8, ...(col ? { col } : {}) }); k.rbox('black', (x0 + x1) / 2 - .2, (x0 + x1) / 2 + .2, dir > 0 ? b : a - .04, dir > 0 ? b + .04 : a, h1 - .3, h1 - .2, .01, { den: 2 }); } // front of a galley cart or box

export function build(livery = 'american') {
  const k = new Kit(zoneAt), look = LOOKS[livery], near = livery === 'delta' ? 'united' : 'delta', D = DOOR;
  // ---------- outside: everything that stays behind when the plane rolls ----------
  k.doors.push({ id: 0, type: 'outside', piv: [0, 0, 0], mid: [200, 0, 0], t0: 0, open: false, solid: {} }, { id: 1, type: 'outside', piv: [0, 0, 0], mid: [20, D.y + .6, 0], t0: 0, open: false, solid: {} }); k.group = 'door0';
  rect(k, 'grass', -900, 900, -700, 900, GROUND - .12, true, { den: 24 }); rect(k, 'apron', -190, 330, -160, 420, GROUND, true, { den: 5 }); for (let x = -180; x <= 330; x += 20) rect(k, 'mullion', x - .07, x + .07, -160, 420, GROUND + .012, true, { den: 30 }); for (let y = -160; y < 420; y += 20) rect(k, 'mullion', -190, 330, y - .07, y + .07, GROUND + .014, true, { den: 30 });
  rect(k, 'yellowline', -190, 330, 178, 179, GROUND + .02, true, { den: 20 }); for (const x of [62, -62]) rect(k, 'whiteline', x - .3, x + .3, -10, 130, GROUND + .02, true, { den: 9 }); rect(k, 'yellowline', -.3, .3, -20, 178, GROUND + .02, true, { den: 9 });
  k.push(0, -12, 0, UP); plane(k, { nose: [126, 0], turn: 0, livery: near }); k.pop(); // the plane at the next gate
  // the terminal, beyond the nose
  k.box('panel', -150, 250, -150, -34, GROUND, 11, { den: 5 }); k.box('blackgloss', -149, 249, -34, -33.9, -1.2, 8.6, { den: 5, skip: 'd u y- x- x+' }); for (let x = -149; x <= 249; x += 8) k.box('mullion', x - .18, x + .18, -33.9, -33.6, -1.2, 8.6, { den: 4, skip: 'y-' }); for (const h of [-1.4, 3.4, 8.6]) k.box('mullion', -150, 250, -33.9, -33.55, h, h + .25, { den: 6, skip: 'y-' });
  k.box('panel', 262, 330, 20, 120, GROUND, 26, { den: 5 }); k.box('mullion', 261.8, 262, 34, 106, GROUND, 17, { den: 5, skip: 'x+ d' }); // hangar
  for (const [x, y] of [[62, -26], [188, -26], [190, 150], [70, 168]]) { k.cyl('mullion', [x, y, GROUND], [x, y, 32], .42, .24, 12); k.box('mullion', x - 3, x + 3, y - .5, y + .5, 31.6, 32.4, { den: 3 }); }
  for (const [x, y, a, tow] of [[70, 54, 1.4, true], [71, 65, 1.4], [72, 76, 1.4], [86, 20, -.4], [66, 104, .2, true]]) { k.push(x, y, a, GROUND); for (const u of [-3, 3]) for (const v of [-1.9, 1.9]) k.cyl('rubber', [u, v - .3, .7], [u, v + .3, .7], .7, .7, 14); if (tow) { k.rbox('whiteline', -4.4, 4.4, -2.1, 2.1, .7, 2.9, .2, { den: 1.5 }); k.rbox('seat', -1.9, -1.5, -1.5, 1.5, 2.9, 5, .1); k.rbox('orange', .9, 1.4, -.2, .2, 2.9, 3.4, .05); } else { k.box('mullion', -4.6, 4.6, -2.4, 2.4, 1.2, 1.6); k.box('navy', -4.7, 4.7, -2.5, 2.5, 5.8, 6); for (const u of [-4.5, 4.5]) k.box('mullion', u - .08, u + .08, -2.4, 2.4, 1.6, 5.8); for (const [u, w, h, m] of [[-3, 1.2, 2.2, 'navy'], [-1.2, 1.1, 2.8, 'black'], [1.4, 1.2, 1.9, 'redline'], [3.1, 1.1, 2.5, 'mullion']]) k.rbox(m, u - w, u + w * .8, -1.6, 1.4, 1.6, 1.6 + h, .15, { den: 1.5 }); } k.pop(); }
  // the jet bridge: what the player walks through, and its outside
  k.group = 'door1';
  { const { x0: a, x1: b, w, h: H } = BRIDGE, y = D.y; rect(k, 'carpet', a + .3, b, y - w, y + w, .01, true, { den: .6 }); rect(k, 'steel', 5.35, a + .3, y - D.w / 2 - .1, y + D.w / 2 + .1, .02); rect(k, 'rubber', a - .75, a + .3, y - w, y + w, .012); { const X = h => Math.sqrt(6.38 ** 2 - (h - C) ** 2) + .02, z = a + .35; for (const s of [-1, 1]) { const p = [[z, y + s * w, H]]; for (let i = 0; i <= 10; i++) { const h = H * (1 - i / 10); p.push([X(h) - .05, y + s * w, h]); } p.push([z, y + s * w, 0]); k.poly('rubber', s > 0 ? p : p.reverse(), { den: 1 }); } rect(k, 'rubber', 3, z, y - w, y + w, H - .1, false, { den: 1 }); } rect(k, 'ceiling', a, b, y - w, y + w, H, false, { den: .8 });
    for (const s of [-1, 1]) { const f = s < 0 ? '-' : '+'; k.box('laminate', a, b, s < 0 ? y - w - .1 : y + w, s < 0 ? y - w : y + w + .1, 0, H, { skip: `d u x- x+ y${f}`, den: .8 }); for (let x = a + 2.4; x < b - .5; x += 2.6) k.box('panel', x, x + .34, s < 0 ? y - w : y + w - .1, s < 0 ? y - w + .1 : y + w, 0, H, { skip: `d u y${f}`, den: 1.2 }); k.cyl('steel', [a + 1.5, y + s * (w - .3), 3], [b - .2, y + s * (w - .3), 3], .07, .07, 10); k.box('mullion', a, b, s < 0 ? y - w : y + w - .06, s < 0 ? y - w + .06 : y + w, 0, .5, { skip: `d x- x+ y${f}` }); k.solid(a, b, s < 0 ? y - w - .4 : y + w, s < 0 ? y - w : y + w + .4, -.5, H + .5); }
    k.box('laminate', b, b + .1, y - w, y + w, 0, H, { skip: 'd u x+ y- y+', den: .8 }); for (const s of [-1, 1]) { k.rbox('navy', b - .08, b + .02, s < 0 ? y - 2.1 : y + .02, s < 0 ? y - .02 : y + 2.1, .03, 7.3, .02, { den: .6, skip: 'x+' }); k.rbox('steel', b - .24, b - .14, y + s * .3 - .05, y + s * .3 + .05, 2.7, 4.1, .03); k.box('blackgloss', b - .1, b - .08, y + s * 1.05 - .28, y + s * 1.05 + .28, 3.4, 6.4, { skip: 'x+' }); } k.solid(b, b + .5, y - w, y + w, -.5, H + .5);
    for (const x of [11, 18.5, 26, 33]) panelLight(k, x, y, H, 4, 1.2, .9); k.box('panel', a + .2, b + .5, y - w - .5, y + w + .5, -.8, H + .5, { den: 2.5, skip: 'x-' });
    // folded rubber where the bridge meets the plane, and the plane's skin around the door
    for (const [p, q, r, t] of [[y - w, y - w + .5, 0, H], [y + w - .5, y + w, 0, H], [y - w, y + w, H - .5, H]]) for (let i = 0; i < 3; i++) k.rbox('rubber', a + .05 + i * .4, a + .35 + i * .4, p, q, r, t, .08, { den: 1.4, skip: r ? 'u' : 'd' }); }
  k.group = 'static';
  { const y = D.y, w = BRIDGE.w + .3, X = h => Math.sqrt(6.38 ** 2 - (h - C) ** 2) + .02, skin = (y0, y1, h0, h1) => k.surf('jet', 1, 8, (s, t) => { const h = h0 + (h1 - h0) * t; return [X(h), y0 + (y1 - y0) * s, h]; }, { gx: 5, gy: 5 }), a = y - D.w / 2, b = y + D.w / 2; for (const [p, q, r, t] of [[y - w, a, -.6, 3], [y - w, a, 3, 8.2], [b, y + w, -.6, 3], [b, y + w, 3, 8.2], [a, b, D.h, 8.2]]) skin(p, q, r, t);
    for (const s of [-1, 1]) { const e = s < 0 ? a : b; k.box('steel', 5.3, 6.45, s < 0 ? e - .02 : e, s < 0 ? e : e + .02, 0, D.h, { skip: `d u x- x+ y${s < 0 ? '-' : '+'}`, den: .6 }); k.rbox('steel', X(3) - .02, X(3) + .06, s < 0 ? e - .09 : e, s < 0 ? e : e + .09, 0, D.h, .02, { den: 1.4 }); } k.box('steel', 5.0, 6.45, a, b, D.h, D.h + .02, { skip: 'u x- x+ y- y+' });
    k.rbox('jet', 6.6, 6.95, a - 2.62, a - .15, -.02, D.h + .1, .12, { den: .8 }); k.rbox('metal', 6.94, 7.02, a - 1.7, a - 1.1, 2.7, 3.05, .02); } // the open door, folded against the plane
  // our own plane: wings and engines, and the skin that keeps rain and sun out (never seen from inside)
  k.push(0, -12, 0, UP); const fin = { american: [[.05, .13, .42], [.62, .64, .68], [.55, .05, .06]], delta: [[.55, .03, .05], [.03, .06, .2], [.55, .03, .05]], united: [[.02, .07, .3], [.02, .07, .3], [.03, .12, .42]] }[livery]; wings(k, fin, c => ({ col: c.map((q, i) => q / [.72, .73, .74][i]) }), JET.h, .155); k.pop();
  for (const [a, b, p, q] of [[.77, PI - .41, -1, 8.35], [PI - .04, 2 * PI - .44, -1, 8.35], [.41, PI - .41, 8.35, LENGTH + 1], [PI - .04, 2 * PI + .04, 8.35, LENGTH + 1]]) k.surf('jet', 18, 1, (s, t) => { const A = a + (b - a) * s; return [Math.cos(A) * 6.36, p + (q - p) * t, C + Math.sin(A) * 6.36]; }, { flip: true, gx: 9, gy: q > 9 ? 16 : 3 });

  // ---------- the shell ----------
  k.floor(-5.5, 6.7, 0, LENGTH, 0); k.floor(6.4, BRIDGE.x1, D.y - BRIDGE.w, D.y + BRIDGE.w, 0); rect(k, 'rubber', -5.5, 5.5, 0, BULK - .1, 0); rect(k, 'carpet', -5.5, 5.5, BULK - .1, AFT, 0); rect(k, 'steel', -5.5, 5.5, BULK - .14, BULK - .06, .012); rect(k, 'rubber', -5.5, 5.5, AFT, LENGTH, 0);
  for (const s of [-1, 1]) { const a = W0, b = W0 + BAYS * BAY; windows(k, s); for (let y = a, n = 0; n < 9; n++) { const q = a + (b - a) * (n + 1) / 9; strip(k, s, y, q, 0, LOW); strip(k, s, y, q, HIGH, 5.4); y = q; } k.box('mullion', s > 0 ? 5.3 : -5.6, s > 0 ? 5.6 : -5.3, a, b, 0, .55, { skip: `d y- y+ x${s > 0 ? '+' : '-'}`, den: 1 }); strip(k, s, b, LENGTH, 0, 7, { gx: 7 });
    for (const [p, q] of s > 0 ? [[0, D.y - D.w / 2], [D.y + D.w / 2, W0]] : [[0, W0]]) strip(k, s, p, q, 0, 7, { gx: 7 }); if (s > 0) strip(k, s, D.y - D.w / 2, D.y + D.w / 2, D.h, 7, { gx: 3 });
    bins(k, s, BULK + .12, SPLIT - .08); bins(k, s, SPLIT + .12, AFT - .06); }
  k.surf('cabin', 14, 1, (s, t) => { const x = 2.92 * (1 - 2 * s), q = Math.abs(x) / 2.92; return [x, BULK + (AFT - BULK) * t, 7.34 - .4 * q ** 4]; }, { gx: 9, gy: 60 }); rect(k, 'cabin', -5.5, 5.5, 0, BULK, 7.05, false, { den: .8 }); rect(k, 'cabin', -5.5, 5.5, AFT, LENGTH, 7.05, false, { den: .8 }); for (const [y, f] of [[BULK, 'y-'], [AFT, 'y+']]) k.box('cabin', -3, 3, y - .02, y + .02, 6.9, 7.4, { skip: 'd u x- x+ ' + (f === 'y-' ? 'y-' : 'y+') });
  // light strips beside the ceiling and along the walls
  for (const s of [-1, 1]) for (const [a, b] of [[BULK + .2, SPLIT - .2], [SPLIT + .2, AFT - .2]]) { const x = s * 2.76; rect(k, 'lightpanel', x - .07, x + .07, a, b, 6.93, false, { den: 6 }); for (let y = a + 1; y < b; y += 2.6) k.lamps.push({ p: [s * 2.3, y, 6.86], i: .3, kind: 'cool' }, { p: [s * 4.85, y, 5.12], i: .075, kind: 'cool' }); rect(k, 'lightpanel', s > 0 ? 5.02 : -5.14, s > 0 ? 5.14 : -5.02, a, b, 5.27, false, { den: 6 }); }
  for (const [x, y] of [[0, 1.5], [0, 4.6], [3.2, 4.6], [-3, 4.6], [0, 88], [0, 90.6]]) panelLight(k, x, y, 7.04, .8, 1.2, .35);

  // ---------- galleys, partitions ----------
  k.box('cabin', -5.5, 5.5, -.1, 0, 0, 7.1, { skip: 'd u y- x- x+', den: .7 }); k.rbox('cabin', -1.05, 1.05, -.04, .06, .05, 6.4, .03, { col: [.86, .87, .88] }); k.rbox('steel', .7, .82, .05, .16, 2.9, 3.5, .02); k.box('blackgloss', -.1, .1, .06, .075, 5, 5.2, { skip: 'y-' }); k.solid(-5.5, 5.5, -.4, .02, -.5, 7.6);
  k.box('laminate', -2.51, -2.5, 0, 2.55, 0, 7.05, { skip: 'd u y- y+ x-', den: .6 }); flat(k, 'laminate', -1, 2.5, 2.55, 1, 7.05); for (const [i, x] of [-5.3, -4.4, -3.5].entries()) { cart(k, x, x + .86, .1, 3.2, 2.55, 1); cart(k, x, x + .86, 3.75, 4.75, 2.55, 1, i === 1 ? [.6, .6, .62] : null); cart(k, x, x + .86, 4.8, 5.8, 2.55, 1); } k.rbox('steel', -5.5, -2.55, 2.4, 2.75, 3.3, 3.42, .02); k.solid(-5.6, -2.5, 0, 2.75, 0, 7);
  k.box('laminate', 2.5, 2.51, 0, 2.9, 0, 7.05, { skip: 'd u y- y+ x+', den: .6 }); flat(k, 'laminate', 1, 2.5, 2.9, 1, 7.05); k.rbox('cabin', 3, 4.9, 2.9, 2.96, .05, 6.3, .02, { col: [.9, .91, .92] }); k.rbox('steel', 4.5, 4.62, 2.95, 3.06, 2.9, 3.4, .02); k.solid(2.5, 5.6, 0, 2.96, 0, 7);
  k.rbox('cabin', -5.72, -5.3, D.y - 1.35, D.y + 1.35, .05, 6.1, .1, { col: [.92, .92, .92] }); k.rbox('steel', -5.32, -5.2, D.y - .55, D.y + .55, 3, 3.25, .03); k.box('blackgloss', -5.3, -5.285, D.y - .28, D.y + .28, 4.2, 4.9, { skip: 'x-' }); k.solid(-6, -5.2, 0, LENGTH, -.5, 7.6);
  k.solid(5.45, 6.6, -.4, D.y - D.w / 2, -.5, 7.6); k.solid(5.45, 6.6, D.y + D.w / 2, LENGTH, -.5, 7.6); k.solid(5.2, 6.6, D.y - D.w / 2, D.y + D.w / 2, D.h, 7.6); k.solid(6.3, 7.1, D.y + D.w / 2, D.y + BRIDGE.w, -.5, 8); k.solid(6.3, 7.1, D.y - BRIDGE.w, D.y - D.w / 2, -.5, 8);
  const wall = (y, a = 1.3) => { for (const s of [-1, 1]) { for (const f of [-1, 1]) flat(k, 'cabin', s, a, y + f * .07, f, 7); k.box('cabin', s > 0 ? a : -a, s > 0 ? a + .001 : -a + .001, y - .07, y + .07, 0, 7, { skip: 'd u y- y+' }); k.rbox('steel', s > 0 ? a - .03 : -a - .05, s > 0 ? a + .05 : -a + .03, y - .09, y + .09, 0, 7, .02, { den: 2, skip: 'd u' }); k.solid(s > 0 ? a : -6, s > 0 ? 6 : -a, y - .1, y + .1, 0, 7.2); } }; wall(BULK); wall(SPLIT, 1.2); wall(AFT, 1.2);
  for (const s of [-1, 1]) for (const [y, f] of [[SPLIT + .2, 1], [AFT + .2, -1]]) for (const flip of [false, true]) k.surf('cabin', 26, 4, (a, t) => { const w = .3 * (1 - .35 * Math.exp(-(((t - .42) / .12) ** 2))); return [s * (1.24 - w * a), y + .07 * Math.sin(a * 26) * f + (flip ? .004 : 0), .15 + 6.75 * t]; }, { flip, col: look.trim.map((v, i) => v / [.66, .655, .64][i]), gx: 9, gy: 6 }); // curtains, tied back
  for (const s of [-1, 1]) { k.box('laminate', s > 0 ? 1.35 : -5.6, s > 0 ? 5.6 : -1.35, AFT + .5, 89.6, 0, 7.05, { skip: 'd u', den: .7 }); k.solid(s > 0 ? 1.35 : -5.6, s > 0 ? 5.6 : -1.35, AFT, 89.6, 0, 7); } k.box('laminate', -5.6, 5.6, LENGTH, LENGTH + .1, 0, 7.05, { skip: 'd u y+ x- x+', den: .7 }); for (let x = -2.7; x < 2.6; x += .9) { cart(k, x, x + .86, .1, 3.2, LENGTH, -1); cart(k, x, x + .86, 3.75, 4.75, LENGTH, -1); cart(k, x, x + .86, 4.8, 5.8, LENGTH, -1); } k.rbox('steel', -5.5, 5.5, LENGTH - .4, LENGTH, 3.3, 3.42, .02); k.solid(-6, 6, LENGTH - .4, LENGTH + .4, -.5, 7.6);

  // ---------- seats, bins, ceiling to bump into ----------
  for (let r = 1; r <= ROWS; r++) for (const s of [-1, 1]) { group(k, s, r, look); const y = rowY(r) - .75, big = r <= FIRST, x = s * (big ? 3.3 : 3.25); k.poly('mullion', [[x - .5, y + .16, 5.355], [x + .5, y + .16, 5.355], [x + .5, y - .16, 5.355], [x - .5, y - .16, 5.355]], { den: 2 }); for (const u of [-.3, 0, .3]) k.cyl('steel', [x + u, y, 5.38], [x + u, y, 5.3], .055, .045, 8, { gx: 3, gy: 2 }); }
  for (const s of [-1, 1]) { const q = (a, b) => s > 0 ? [a, b] : [-b, -a]; k.solid(...q(INNER - .17, 6), 8.2, SPLIT, 0, 3.9); k.solid(...q(AISLE - .065, 6), SPLIT + .3, AFT, 0, 3.75); k.solid(...q(2.3, 6), BULK, AFT, 5.35, 7.6); } k.solid(-6, 6, 0, LENGTH, 7.2, 7.8);
  return k.finish();
}
