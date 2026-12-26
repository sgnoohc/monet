// The drive north: an intersection between two rivers in flood. A long steel bridge lies ahead, a short concrete one behind (no three.js here).
// Plan feet like everywhere else: the car starts near (20, 0) facing +y, the road is at 0 and the rivers run left to right below it.
import { Kit, FT } from './kit.js';
import { barricade, cone } from './arrival.js';

export const PI = Math.PI, X = 20; // the middle of the road
export const START = { x: 27.6, y: 1, yaw: 0 };
// The two rivers: where the banks start to drop, where the water starts, how far down it is.
export const NORTH = { a: 150, b: 184, c: 636, d: 670, low: -24, water: -20 }, SOUTH = { a: -120, b: -132, c: -178, d: -190, low: -12, water: -9.5 };
// The long bridge: spans between piers. The second one breaks in the middle once the front of the car is at `at`; the car skids to a stop by `stop`.
export const SPANS = [[150, 250], [250, 370], [370, 490], [490, 610]], BREAK = { from: 250, mid: 310, to: 370, at: 266, stop: 296 };
export const ACROSS = -262; // over the short bridge and on the way to the airport
export const ARM = 150, SIDE = 27; // how far the side roads are open; half the space between the guardrails
const TALL = 22, OUT = 19; // the steel frame: how high, how far from the middle

export const roomAt = (x, y) => y > NORTH.a ? 'Long bridge' : y < SOUTH.a && y > SOUTH.d ? 'Short bridge' : y <= SOUTH.d ? 'Airport road' : Math.abs(y) < 44 && Math.abs(x - X) < 44 ? 'Intersection' : 'Road';
export const zoneAt = () => 'out', rooms = [];
const px = -140, py = -424, nx = 21, ny = 54, hs = [2, 8], step = 16;
export const PROBES = { x0: px, y0: py, nx, ny, nh: 2, step, hs, n: nx * ny * 2, at: i => [px + (i % nx) * step, py + (Math.floor(i / nx) % ny) * step, hs[Math.floor(i / nx / ny)]] };
export const SITE = { id: 'crossing', zoneAt, roomAt, rooms, probes: PROBES, area: [-60, -300, 100, 400, NORTH.water * FT], far: [0, -40 * FT, 150, 290], lamps: 0, boxes: {}, spots: {}, mist: .3 }; // mist: the view is long here, so it stays thinner

// Signs: middle, height of the lower edge, width, height, turn (0 is read by someone driving along +y). Drawn in road.js.
export const SIGNS = [
  { id: 'long', at: [57, 64], h: 6.4, w: 14, t: 6.2, turn: 0 }, { id: 'warning', at: [51.6, 126], h: 5.6, w: 9, t: 6.4, turn: 0 },
  { id: 'short', at: [-17, -62], h: 6.4, w: 14, t: 6.2, turn: 180 }, { id: 'airport', at: [-13, -236], h: 6.4, w: 14, t: 6.2, turn: 180 },
  { id: 'closedroad', at: [X + ARM + .6, 0], h: 3.6, w: 8, t: 2.5, turn: -90 }, { id: 'closedroad', at: [X - ARM - .6, 0], h: 3.6, w: 8, t: 2.5, turn: 90 },
];
// Trees: x, y, size. Poles with power lines along the road: x, y, height of the wires. On the bridge they stand on the steel frame.
export const TREES = [[78, 52, 3.4], [96, 92, 4.2], [70, 122, 3], [128, 70, 3.8], [-38, 58, 3.6], [-62, 96, 4.3], [-34, 124, 3.1], [-92, 62, 3.7], [82, -56, 3.7], [74, -96, 3.2], [118, -76, 4.2], [-44, -92, 3.5], [-74, -54, 4], [-112, -88, 3.6], [-30, -224, 3.6], [-40, -282, 4.3], [64, -218, 3.8], [66, -290, 4.2], [-34, -352, 3.8], [72, -362, 4]];
export const POLES = [[56, -402, 33], [56, -300, 33], [56, -204, 33], [56, -106, 33], [62, -46, 33], [62, 52, 33], [56, 138, 33], [X + OUT, 250, 31], [X + OUT, 370, 31], [X + OUT, 490, 31], [X + OUT, 610, 31]];
export const ARMS = [-3.2, 0, 3.2]; // three wires, this far from the middle of the pole
export const LIVE = POLES.findIndex(p => p[1] === BREAK.from); // the wires from here to the next pole come down

// Guardrails, as lines of points: one along each quarter of the intersection, out to the bridges and to the barricades.
const corner = (sx, sy, end, w) => { const R = 20, c = SIDE + R, l = [[X + sx * w, end], [X + sx * SIDE, end - sy * (sy > 0 ? 34 : 24)]]; for (let i = 0; i <= 6; i++) { const a = PI - i / 6 * PI / 2; l.push([X + sx * (c + Math.cos(a) * R), sy * (c - Math.sin(a) * R)]); } l.push([X + sx * ARM, sy * SIDE]); return l; };
export const RAILS = [corner(1, 1, NORTH.a, 17.4), corner(-1, 1, NORTH.a, 17.4), corner(1, -1, SOUTH.a, 18.4), corner(-1, -1, SOUTH.a, 18.4), ...[1, -1].map(s => [[X + s * 18.4, SOUTH.d], [X + s * SIDE, SOUTH.d - 26], [X + s * SIDE, -420]])];

const rect = (k, mat, x0, x1, y0, y1, h, o) => k.poly(mat, [[x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]], o);
// A straight steel bar from a to b, `w` wide sideways (along x where it can be) and `d` deep.
function beam(k, mat, a, b, w, d, o = {}) {
  const L = b.map((v, i) => v - a[i]), l = Math.hypot(...L), t = L.map(v => v / l), r = Math.abs(t[0]) > .9 ? [0, 1, 0] : [1, 0, 0], cross = (p, q) => [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]; let n = cross(t, r); const m = Math.hypot(...n); n = n.map(v => v / m); const u = cross(n, t);
  const at = (e, i, j) => (e ? b : a).map((v, c) => v + u[c] * i * w / 2 + n[c] * j * d / 2), C = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
  for (let i = 0; i < 4; i++) { const p = C[i], q = C[(i + 1) % 4], f = [at(0, ...p), at(1, ...p), at(1, ...q), at(0, ...q)], c = [0, 1, 2].map(z => (f[0][z] + f[2][z]) / 2 - (a[z] + b[z]) / 2), e1 = f[1].map((v, z) => v - f[0][z]), e2 = f[2].map((v, z) => v - f[0][z]), g = cross(e1, e2); if (g[0] * c[0] + g[1] * c[1] + g[2] * c[2] < 0) f.reverse(); k.poly(mat, f, { den: 1.6, ...o }); }
}
// Road deck from y0 to y1 with its curbs and rails, and the steel frame over it. `cut`: which end is broken off (-1 or 1), 0 for neither.
function span(k, y0, y1, frame, cut = 0) {
  const w = 17, edge = {}; rect(k, 'asphalt', X - w, X + w, y0, y1, 0, { den: 2.4 });
  for (const s of [-1, 1]) { // edge beam, curb, rail
    const a = s < 0 ? X - w - 2.6 : X + w, b = s < 0 ? X - w : X + w + 2.6; k.box('concrete', a, b, y0, y1, -2.4, .62, { skip: 'y- y+', den: 1.4 }); if (cut) edge[s] = k.poly('rubble', s < 0 ? [[a - .01, y1, -2.4], [a - .01, y0, -2.4], [a - .01, y0, -2.2], [a - .01, y1, -2.2]] : [[b + .01, y0, -2.4], [b + .01, y1, -2.4], [b + .01, y1, -2.2], [b + .01, y0, -2.2]], { den: 6 });
    const r = X + s * (w + .55); for (const h of [1.5, 2.4]) k.box('galv', r - .1, r + .1, y0, y1, h, h + .5, { den: 2.5, skip: 'y- y+' }); for (let y = y0 + 4; y < y1; y += 8) k.box('galv', r - .16, r + .16, y - .16, y + .16, .6, 3, { skip: 'd', den: 2 });
  }
  k.box('rubble', X - w, X + w, y0, y1, -1.1, -.02, { skip: 'u y- y+', den: 3 }); for (const u of [-13, -6.5, 0, 6.5, 13]) k.box('girder', X + u - .4, X + u + .4, y0, y1, -3.2, -1.1, { skip: 'u y- y+', den: 3 });
  // yellow lines down the middle, white ones at the edges
  for (const u of [-.42, .42]) rect(k, 'yellowline', X + u - .16, X + u + .16, y0, y1, .012, { den: 9 }); for (const s of [-1, 1]) rect(k, 'whiteline', X + s * 14.4 - .17, X + s * 14.4 + .17, y0, y1, .012, { den: 9 });
  if (cut) { const y = cut > 0 ? y1 : y0, d = cut; // the broken end: ragged concrete with bars sticking out, lit like the outer edge of the deck
    const pt = i => X - w - 2.6 + i * (2 * w + 5.2) / 14, jag = i => Math.sin(i * 7.7) * .55 + Math.sin(i * 3.1) * .3; for (let i = 0; i < 14; i++) { const f = [[pt(i), y + d * jag(i) * .6, -2.3 - jag(i + 3) * .2], [pt(i + 1), y + d * jag(i + 1) * .6, -2.3 - jag(i + 4) * .2], [pt(i + 1), y, .01], [pt(i), y, .01]]; if (d > 0) f.reverse(); k.poly('rubble', f, { chart: edge[1] }); }
    for (let i = 0; i < 17; i++) { const x = X - 15.5 + i * 1.94, q = jag(i * 1.7); k.tube('mullion', [[x, y - d * .4, -.7], [x + q * .2, y + d * .8, -.8 - q * .1], [x + q * .5, y + d * (1.3 + q * .6), -1.2 - Math.abs(q) * .6]], .055, { seg: 5, nv: 3 }); } }
  if (!frame) return;
  // steel frame: 20 foot panels, diagonals leaning towards the middle of the span
  const [f0, f1] = frame, n = Math.round((f1 - f0) / 20), P = (f1 - f0) / n, inside = y => y >= y0 - .01 && y <= y1 + .01, clip = (a, b) => { const [p, q] = a[1] <= b[1] ? [a, b] : [b, a], at = y => p.map((v, i) => v + (q[i] - v) * (y - p[1]) / (q[1] - p[1])); return p[1] >= y0 - .01 && q[1] <= y1 + .01 ? [p, q] : q[1] <= y0 + .01 || p[1] >= y1 - .01 ? null : [p[1] < y0 ? at(y0) : p, q[1] > y1 ? at(y1) : q]; }, bar = (a, b, wd, dp) => { const c = Math.abs(a[1] - b[1]) < .01 ? (inside(a[1]) && !(cut && Math.abs(a[1] - (cut > 0 ? y1 : y0)) < .01 && cut < 0) ? [a, b] : null) : clip(a, b); if (c) beam(k, 'girder', c[0], c[1], wd, dp); };
  for (const s of [-1, 1]) { const x = X + s * OUT; bar([x, f0, -.6], [x, f1, -.6], 1, 1.7); bar([x, f0 + P, TALL], [x, f1 - P, TALL], 1.25, 1.4); bar([x, f0, .2], [x, f0 + P, TALL], 1.2, 1.2); bar([x, f1, .2], [x, f1 - P, TALL], 1.2, 1.2);
    for (let i = 1; i < n; i++) { const y = f0 + i * P; bar([x, y, .2], [x, y, TALL - .7], .8, .8); if (i < n / 2) bar([x, y, TALL - .5], [x, y + P, 0], .55, .75); if (i > n / 2) bar([x, y, TALL - .5], [x, y - P, 0], .55, .75); if (inside(y) && !(cut < 0 && y < y0 + .01)) { k.box('girder', x - .72, x + .72, y - 1.5, y + 1.5, TALL - 1.9, TALL + .75, { den: 2 }); k.box('girder', x - .62, x + .62, y - 1.4, y + 1.4, -1.5, 1.2, { den: 2 }); } } }
  for (let i = 1; i < n; i++) { const y = f0 + i * P, L = X - OUT + .5, R = X + OUT - .5; bar([L, y, TALL], [R, y, TALL], .8, .9); if (i < n) { bar([L, y, TALL - 3.6], [X - 9, y, TALL - .4], .4, .4); bar([R, y, TALL - 3.6], [X + 9, y, TALL - .4], .4, .4); } if (i < n - 1) { bar([L, y, TALL], [R, y + P, TALL], .4, .4); bar([R, y, TALL], [L, y + P, TALL], .4, .4); } }
}

export function build() {
  const k = new Kit(zoneAt), R = 22; k.phys.ground = 0;
  // ---------- land and banks ----------
  const G = { den: 24 }, lo = -900, hi = 940; for (const [a, b] of [[lo, X - R], [X + R, hi]]) { rect(k, 'grass', a, b, R, NORTH.a, -.12, G); rect(k, 'grass', a, b, SOUTH.a, -R, -.12, G); } rect(k, 'grass', lo, hi, NORTH.d, 1500, -.12, G); for (const [a, b] of [[lo, X - R], [X + R, hi]]) rect(k, 'grass', a, b, -1400, SOUTH.d, -.12, G);
  for (const r of [NORTH, SOUTH]) { const s = [[lo, X - 60], [X - 60, X + 60], [X + 60, hi]]; for (const [a, b] of s) { const o = { den: b - a < 200 ? 3 : 24 }; for (const [y0, h0, y1, h1] of [[r.a, -.12, r.b, r.low], [r.d, -.12, r.c, r.low]]) k.poly('grass', y0 < y1 ? [[a, y0, h0], [b, y0, h0], [b, y1, h1], [a, y1, h1]] : [[a, y1, h1], [b, y1, h1], [b, y0, h0], [a, y0, h0]], o); } }
  // ---------- roads ----------
  const road = { den: 3 }, wide = { den: 24 }; rect(k, 'asphalt', X - R, X + R, SOUTH.a, NORTH.a, 0, road); rect(k, 'asphalt', X - R, X + R, -420, SOUTH.d, 0, road); rect(k, 'asphalt', X - R, X + R, -1400, -420, 0, wide); rect(k, 'asphalt', X - R, X + R, NORTH.d, 1500, 0, wide);
  for (const s of [-1, 1]) { const a = X + s * R, b = X + s * (ARM + 30); rect(k, 'asphalt', Math.min(a, b), Math.max(a, b), -R, R, 0, road); rect(k, 'asphalt', s < 0 ? lo : b, s < 0 ? b : hi, -R, R, 0, wide);
    for (const t of [-1, 1]) { const c = 20, l = [[X + s * R, t * R, .004]]; for (let i = 0; i <= 8; i++) { const q = PI + i / 8 * PI / 2; l.push([X + s * (R + c + Math.cos(q) * c), t * (R + c + Math.sin(q) * c), .004]); } k.poly('asphalt', s * t > 0 ? l.slice(0, 1).concat(l.slice(1).reverse()) : l, road); } }
  const line = (mat, x0, x1, y0, y1) => rect(k, mat, x0, x1, y0, y1, .014, { den: 9 }); for (const [a, b] of [[44, NORTH.a], [SOUTH.a, -44], [-420, SOUTH.d]]) { for (const u of [-.42, .42]) line('yellowline', X + u - .16, X + u + .16, a, b); for (const s of [-1, 1]) line('whiteline', X + s * 14.4 - .17, X + s * 14.4 + .17, a, b); }
  for (const s of [-1, 1]) { const a = X + s * 44, b = X + s * 330; for (const u of [-.42, .42]) line('yellowline', Math.min(a, b), Math.max(a, b), u - .16, u + .16); for (const t of [-1, 1]) line('whiteline', Math.min(a, b), Math.max(a, b), t * 14.4 - .17, t * 14.4 + .17); }
  line('whiteline', X + 1.2, X + 14, -45, -43.4); line('whiteline', X - 14, X - 1.2, 43.4, 45); line('whiteline', X - 45, X - 43.4, -14, -1.2); line('whiteline', X + 43.4, X + 45, 1.2, 14); // where to stop
  // ---------- guardrails ----------
  for (const l of RAILS) for (let i = 1; i < l.length; i++) { const [a, b] = [l[i - 1], l[i]], L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.push(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0])); k.box('galv', 0, L, -.05, .05, 1.35, 1.62, { den: 2.5 }); k.box('galv', 0, L, -.05, .05, 2.02, 2.3, { den: 2.5 }); k.box('galv', 0, L, -.02, .02, 1.6, 2.04, { den: 2.5, skip: 'u d' }); for (let u = 0, n = Math.max(1, Math.round(L / 6.25)); u < n; u++) k.box('timber', L * (u + .5) / n - .25, L * (u + .5) / n + .25, -.3, .3, -.15, 2.35, { skip: 'd', den: 1.5 }); k.solid(-.2, L + .2, -.3, .3, -1, 3); k.pop(); }
  // ---------- closed side roads ----------
  for (const s of [-1, 1]) { const x = X + s * ARM; for (const y of [-17, -8.5, 0, 8.5, 17]) barricade(k, x, y, PI / 2, 0); k.solid(x - .5, x + .5, -SIDE - 1, SIDE + 1, -1, 12); for (const y of [-20, -12.5, -4, 4.2, 12, 20.4]) cone(k, x - s * 6, y, 0); }
  // ---------- the long bridge ----------
  const pier = y => { for (const u of [-11, 11]) { k.cyl('concrete', [X + u, y, NORTH.low - 6], [X + u, y, -5.4], 2.4, 2.4, 20, { open: true, gy: 6 }); } k.rbox('concrete', X - 19, X + 19, y - 2.8, y + 2.8, -5.6, -3.2, .2, { den: 1.5 }); };
  for (const y of [250, 370, 490, 610]) pier(y); k.box('concrete', X - 20, X + 20, NORTH.a - 3, NORTH.a, -9, -.02, { den: 1.5, skip: 'y-' }); k.box('concrete', X - 20, X + 20, NORTH.d, NORTH.d + 3, -9, -.02, { den: 3, skip: 'y+' });
  SPANS.forEach(([a, b]) => { if (a !== BREAK.from) span(k, a, b, [a, b]); }); span(k, 610, NORTH.d, null);
  for (const [i, a, b, p, cut] of [[0, BREAK.from, BREAK.mid, BREAK.from, 1], [1, BREAK.mid, BREAK.to, BREAK.to, -1]]) { k.doors.push({ id: i, type: 'span', piv: [X, p, 0], mid: [X, (a + b) / 2, 0], t0: 0, open: false, solid: {} }); k.group = 'door' + i; span(k, a, b, [BREAK.from, BREAK.to], cut); k.group = 'static'; }
  for (const s of [-1, 1]) k.solid(X + s * 17.7 - .4, X + s * 17.7 + .4, NORTH.a, NORTH.d, -1, 3.2);
  // ---------- the short bridge ----------
  { const a = SOUTH.d, b = SOUTH.a; rect(k, 'asphalt', X - 18, X + 18, a, b, 0, { den: 2 }); for (const u of [-.42, .42]) line('yellowline', X + u - .16, X + u + .16, a, b); for (const s of [-1, 1]) line('whiteline', X + s * 14.4 - .17, X + s * 14.4 + .17, a, b);
    for (const s of [-1, 1]) { const p = X + s * 18.8; k.rbox('concrete', p - .8, p + .8, a - 1, b + 1, -2.6, 2.5, .08, { den: .9 }); k.rbox('concrete', p - 1, p + 1, a - 1.2, b + 1.2, 2.5, 2.95, .08, { den: .9 }); k.solid(p - .9, p + .9, a - 1, b + 1, -1, 3); for (const y of [a - 1, b + 1]) { k.rbox('concrete', p - 1.2, p + 1.2, y - 1.2, y + 1.2, -2, 3.7, .1, { den: 1 }); } }
    k.box('concrete', X - 18, X + 18, a, b, -2.6, -.02, { skip: 'u', den: 2 }); const m = (a + b) / 2; k.rbox('concrete', X - 16, X + 16, m - 1.6, m + 1.6, SOUTH.low - 4, -2.6, .3, { den: 1.2 }); for (const [y, d] of [[a, -1], [b, 1]]) k.box('concrete', X - 21, X + 21, Math.min(y, y + d * 3), Math.max(y, y + d * 3), -8, -.02, { den: 1.5 }); }
  // broken rock where the banks meet the bridges
  for (let i = 0; i < 120; i++) { const north = i < 72, r = north ? NORTH : SOUTH, near = north || i % 2, t = k.rnd(), s = k.rnd() < .5 ? -1 : 1, x = X + s * (north ? 8 + k.rnd() * 26 : 19 + k.rnd() * 14), y = near ? r.a + (r.b - r.a) * t : r.d + (r.c - r.d) * t, h = -.12 + (r.low + .12) * t, z = .9 + k.rnd() * 1.5; k.push(x, y, k.rnd() * 6, h); k.ball('stone', [0, 0, 0], [z * (1 + k.rnd() * .5), z, z * .7], { seg: 7, gx: 4, gy: 3 }); k.pop(); }
  // ---------- traffic lights, poles, sign posts ----------
  for (const [x, y, d] of [[X + 33, 35, -1], [X - 33, -35, 1]]) { k.cyl('steel', [x, y, 0], [x, y, 20], .42, .3, 16, { gy: 6 }); k.lathe('concrete', [x, y, 0], [[1.1, 0], [1.1, .5], [.45, .6]]); k.cyl('steel', [x, y, 18.6], [x + d * 27, y, 19.8], .26, .15, 12); k.solid(x - 1, x + 1, y - 1, y + 1, -1, 20); for (const u of [14, 25]) { const q = x + d * u; k.rbox('black', q - .55, q + .55, y - .45, y + .45, 15.7, 19.2, .06); k.box('mullion', q - .95, q + .95, y - .04, y + .04, 15.3, 19.6); for (let i = 0; i < 3; i++) for (const f of [-1, 1]) k.cyl('black', [q, y + f * .4, 16.35 + i * 1.12], [q, y + f * .95, 16.4 + i * 1.12], .46, .44, 14, { open: true }); } }
  POLES.forEach(([x, y, h]) => { if (y >= 250) { k.cyl('girder', [x, y, -3], [x, y, h + .6], .42, .28, 14, { gy: 8 }); } else { k.cyl('timber', [x, y, -.2], [x, y, h + 1.6], .55, .36, 16, { gy: 7, ru: 1.2, rv: 11 }); k.solid(x - .7, x + .7, y - .7, y + .7, -1, 30); } k.box(y >= 250 ? 'girder' : 'timber', x - 4, x + 4, y - .2, y + .2, h - .75, h - .35, { den: 2 }); for (const u of ARMS) k.lathe('porcelain', [x + u, y, h - .36], [[.09, 0], [.26, .06], [.12, .16], [.24, .22], [.1, .36]], { seg: 12 }); });
  for (const s of SIGNS) { const a = s.turn * PI / 180; k.push(s.at[0], s.at[1], a); k.box('steel', -s.w / 2, s.w / 2, .02, .12, s.h, s.h + s.t, { den: 2 }); if (s.id !== 'closedroad') { for (const u of [-s.w * .32, s.w * .32]) k.box('steel', u - .16, u + .16, .12, .4, -.2, s.h + s.t - .4, { den: 2, skip: 'd' }); } else for (const u of [-2.6, 2.6]) k.box('mullion', u - .1, u + .1, .12, .3, 0, s.h + s.t - .2, { den: 2, skip: 'd' }); k.pop(); }
  return k.finish();
}
