// Pelican Bluff Regional, a made-up airport: check-in hall, security checkpoint and a gate hall with three gates.
// Like the house it is built from data in plan feet and has its light worked out ahead of time (no three.js here).
// x runs left to right for someone arriving, y runs from the street doors (0) to the far gate (150). The floor is at 0,
// the road outside just below it, and the planes stand 12.5 feet lower.
import { Kit, toWorld, FT } from './kit.js';

export const NAME = 'Pelican Bluff Regional Airport', APRON = -12.5, ROAD = -.5, PI = Math.PI;
export const rooms = [['Check-in', -14, 54, 0, 34, 'terrazzo'], ['Security', -4, 44, 34, 70, 'terrazzo'], ['Gates', -22, 62, 70, 150, 'terrazzo']];
const TOP = { 'Check-in': 15, Security: 10.5, Gates: 18 }, SKY = { x0: 13, x1: 27, y0: 84, y1: 140, top: 21.2 };
const find = (x, y) => rooms.find(r => x >= r[1] && x < r[2] && y >= r[3] && y < r[4]);
// The first stretch of each jet bridge, behind the gate door, counts as part of the gate hall.
export const TUBE = 23.4, inTube = (x, y, h = 4) => h > -.35 && h < 8.2 && GATES.some(g => { const a = g.turn * PI / 180, dx = x - g.door[0], dy = y - g.door[1], v = dy * Math.cos(a) - dx * Math.sin(a); return v >= 0 && v < TUBE + .5 && Math.abs(dx * Math.cos(a) + dy * Math.sin(a)) < 4; });
export const zoneAt = (x, y, h = 4) => { const r = h > -.3 && find(x, y); return !r && inTube(x, y, h) ? 'Gates' : r && h < TOP[r[0]] + (r[0] === 'Gates' && x > SKY.x0 - .1 && x < SKY.x1 + .1 && y > SKY.y0 && y < SKY.y1 ? 3.3 : .1) ? r[0] : 'out'; };
export const roomAt = (x, y) => find(x, y)?.[0] || (inTube(x, y) ? 'Jet bridge' : 'Outside');
// Points where light from six directions is stored, for people and loose things.
const px = -26, py = -18, nx = 24, ny = 47, hs = [1.5, 6], step = 4;
export const PROBES = { x0: px, y0: py, nx, ny, nh: 2, step, hs, n: nx * ny * 2, at: i => [px + (i % nx) * step, py + (Math.floor(i / nx) % ny) * step, hs[Math.floor(i / nx / ny)]] };

// The three gates. Only the flight that leaves before the hurricane arrives gets away; the departures board shows the times.
// door: middle of the boarding door. turn: the way someone walks through it, in degrees (0 is away from the street). nose, axis: where the plane stands.
export const HURRICANE = '5:00 PM';
export const GATES = [
  { id: 1, airline: 'American Airlines', short: 'American', city: 'Longleaf', flight: '2104', time: '4:40 PM', leaves: true, door: [-22, 130], turn: 90, nose: [-43, 104], livery: 'american' },
  { id: 2, airline: 'Delta Air Lines', short: 'Delta', city: 'Atlanta', flight: '1877', time: '5:15 PM', leaves: false, door: [44, 150], turn: 0, nose: [17, 171], livery: 'delta' },
  { id: 3, airline: 'United Airlines', short: 'United', city: 'Denver', flight: '655', time: '5:30 PM', leaves: false, door: [62, 88], turn: -90, nose: [83, 114], livery: 'united' },
];
export const START = { x: 20, y: 14, yaw: 0 }, AGAIN = { x: 20, y: 80, yaw: 0 }; // where the player arrives, and where they try again
// The checkpoint: one belt through the x-ray machine (moving away from the street) beside a walk-in body scanner.
export const BELT = { x: 24.4, h: 2.36, in0: 43, y0: 48, m0: 52.6, m1: 60.4, y1: 65, out1: 70 }, SCAN = { x: 16.2, y: 56.5, r: 2.75 };
// Signs and screens: middle, height of the lower edge, width, height, turn (0 faces the street). What they show is drawn in terminal.js.
const G = (g, u, v) => { const a = g.turn * PI / 180; return [g.door[0] + Math.cos(a) * u - Math.sin(a) * v, g.door[1] + Math.sin(a) * u + Math.cos(a) * v]; }; // u to the right of the door, v beyond it
export const SIGNS = [
  { id: 'departures', at: [20, 33.6], h: 9.15, w: 17.4, t: 5.33, turn: 0 }, { id: 'closed', at: [-13.65, 19], h: 8.6, w: 14, t: 1.7, turn: 90 },
  { id: 'lane1', at: [20.3, 52.4], h: 8.6, w: 7, t: 1.3, turn: 0, hang: 10.5 }, { id: 'lane2', at: [35, 52.4], h: 8.6, w: 7, t: 1.3, turn: 0, hang: 10.5 }, { id: 'liquids', at: [-3.65, 45], h: 3.6, w: 3.4, t: 4.6, turn: 90 },
  { id: 'way', at: [20, 79], h: 11, w: 19, t: 2, turn: 0, hang: 18 }, { id: 'back', at: [20, 79.32], h: 11, w: 19, t: 2, turn: 180, bare: true },
  ...GATES.flatMap(g => [{ id: 'gate' + g.id, at: G(g, 0, -4.2), h: 10.2, w: 9.5, t: 2.9, turn: g.turn, hang: 18 }, { id: 'info' + g.id, at: G(g, g.id === 1 ? -5.2 : 5.2, -.36), h: 4.6, w: 4.6, t: 2.7, turn: g.turn }]),
];
// The glass doors at both ends of the scanner, as things to bump into: the way in, the way out.
export const scannerDoors = phys => [-1, 1].map(e => { const [X, , Z] = toWorld(SCAN.x, SCAN.y + e * 2.32); return phys.addBox(X, Z, 1.62 * FT, .05, 0, 0, 2.3); });

// Vending machines: middle of the back, turn (0: the front faces away from the street), colour, what they sell.
export const VENDING = [{ x: -10, y: 70.4, turn: 0, col: 'navy', sells: 'drinks' }, { x: -13.6, y: 70.4, turn: 0, col: 'redline', sells: 'snacks' }];
function vend(k, v) { k.push(v.x, v.y, v.turn * PI / 180); k.rbox(v.col, -1.6, 1.6, 0, 2.6, .1, 6.4, .08, { den: .4 }); k.box('blackgloss', -1.4, .75, 2.6, 2.63, 1.6, 6); k.box('black', .85, 1.4, 2.6, 2.64, 3, 4.6); k.solid(-1.6, 1.6, 0, 2.6, 0, 6.4); k.pop(); }

export function rect(k, mat, x0, x1, y0, y1, h, up = true, o) { k.poly(mat, up ? [[x0, y0, h], [x1, y0, h], [x1, y1, h], [x0, y1, h]] : [[x0, y1, h], [x1, y1, h], [x1, y0, h], [x0, y0, h]], o); }
// Glass wall from a to b with metal frames; the outside is on the right of a -> b. `solid` lists stretches that are wall instead: [from, to, finish].
function facade(k, a, b, H, head, solid = []) {
  const L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.push(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0])); let u = 0; const runs = []; for (const [s, e, ...m] of solid) { if (s > u) runs.push([u, s]); runs.push([s, e, ...m]); u = e; } if (u < L) runs.push([u, L]);
  for (const [s, e, m, gate] of runs) {
    if (gate) { const c = (s + e) / 2, o = 2.3, top = 7.75; for (const [a, b, h] of [[s, c - o, 0], [c + o, e, 0], [c - o, c + o, top]]) { k.box(m, a, b, 0, .3, h, head, { skip: h ? 'y-' : 'd y-', den: .5 }); k.box('panel', a, b, -.3, 0, h || -.5, head + .8, { skip: h ? 'y+' : 'd y+' }); k.solid(a, b, -.3, .3, h || -.5, head); if (!h) k.box('mullion', a, b, .3, .36, 0, .4, { skip: 'd y-' }); } rect(k, 'steel', c - o, c + o, -.34, .36, .015); continue; }
    if (m === 'door') { k.poly('tintglass', [[s, 0, 8.6], [e, 0, 8.6], [e, 0, H], [s, 0, H]]); k.box('mullion', s, e, -.3, .4, H - .2, H); k.box('ceiling', s, e, -.3, .3, H, head, { skip: 'd' }); k.box('panel', s, e, -.36, -.3, H, head + .8, { skip: 'd y+' }); k.solid(s, e, -.2, .2, 8, H); continue; } // an opening with glass above it
    if (m) { k.box(m, s, e, 0, .3, 0, head, { skip: 'd y-', den: .5 }); k.box('panel', s, e, -.3, 0, -.5, head + .8, { skip: 'd y+' }); k.solid(s, e, -.3, .3, -.5, head); k.box('mullion', s, e, .3, .36, 0, .4, { skip: 'd y-' }); continue; }
    const n = Math.max(1, Math.round((e - s) / 6)), w = (e - s) / n; for (let i = 0; i < n; i++) k.poly('tintglass', [[s + i * w, 0, .3], [s + (i + 1) * w, 0, .3], [s + (i + 1) * w, 0, H], [s + i * w, 0, H]]); k.solid(s, e, -.2, .2, -.5, H).glass = true;
    for (let i = 0; i <= n; i++) k.rbox('mullion', s + i * w - .13, s + i * w + .13, -.35, .4, 0, H, .03, { skip: 'd u' }); for (const [h0, h1, d] of [[0, .34, .42], [3.3, 3.46, .2], [H * .62, H * .62 + .16, .2], [H - .2, H, .4]]) k.box('mullion', s, e, -.3, d, h0, h1); k.box('ceiling', s, e, -.3, .3, H, head, { skip: 'd' }); k.box('panel', s, e, -.36, -.3, H, head + .8, { skip: 'd y+' });
  } k.pop();
}
const wall = (k, mat, x0, x1, y0, y1, h0, h1, o = {}) => { k.box(mat, x0, x1, y0, y1, h0, h1, { skip: h0 ? '' : 'd', den: .45, ...o }); k.solid(x0, x1, y0, y1, h0 ? h0 : -.5, h1); };
export const panelLight = (k, x, y, h, w, l, i) => { rect(k, 'lightpanel', x - w / 2, x + w / 2, y - l / 2, y + l / 2, h - .01, false); k.lamps.push({ p: k.T([x, y, h - .15]), i, kind: 'panel' }); };

function seats(k, x, y, deg, n) { // a row of joined airport seats looking along +v
  const W = 1.85, L = n * W; k.push(x, y, deg * PI / 180); k.rbox('steel', -L / 2 + .3, L / 2 - .3, -.12, .12, .95, 1.17, .04);
  for (let i = 0; i <= n; i++) { const u = -L / 2 + i * W; if (i === 0 || i === n || i % 2 === 0) { const q = Math.max(-L / 2 + .6, Math.min(L / 2 - .6, u)); k.rbox('steel', q - .09, q + .09, -.09, .09, .06, .97, .03); k.rbox('steel', q - .08, q + .08, -.85, .85, 0, .1, .04); } k.rbox('steel', u - .035, u + .035, -.62, .72, 2.02, 2.1, .02); k.rbox('steel', u - .03, u + .03, .55, .63, 1.3, 2.04, .02); k.rbox('rubber', u - .08, u + .08, -.5, .72, 2.1, 2.17, .03); }
  for (let i = 0; i < n; i++) { const u = -L / 2 + (i + .5) * W; k.tilt(u, .05, 1.3, .07); k.rbox('seat', -W / 2 + .1, W / 2 - .1, -.75, .8, 0, .2, .07); k.pop(); k.tilt(u, -.78, 1.42, .24); k.rbox('seat', -W / 2 + .1, W / 2 - .1, -.1, .1, 0, 1.75, .08); k.pop(); }
  k.solid(-L / 2, L / 2, -1, .85, 0, 3); k.pop();
}
export function post(k, x, y) { k.lathe('steel', [x, y, 0], [[.58, 0], [.58, .05], [.5, .1], [.1, .14]]); k.cyl('steel', [x, y, .1], [x, y, 3.15], .1, .1, 14); k.cyl('rubber', [x, y, 2.85], [x, y, 3.2], .125, .125, 14); k.solid(x - .2, x + .2, y - .2, y + .2, 0, 3.2); }
function belt(k, a, b) { post(k, ...a); post(k, ...b); band(k, a, b); }
function band(k, a, b) { const L = Math.hypot(b[0] - a[0], b[1] - a[1]); k.push(a[0], a[1], Math.atan2(b[1] - a[1], b[0] - a[0])); k.box('navy', .1, L - .1, -.012, .012, 2.93, 3.1); k.solid(0, L, -.12, .12, 0, 3.1); k.pop(); }

function xray(k, X, live) { // the baggage scanner and the roller tables before and after it
  const B = BELT, h = B.h, w = 1.05, rail = (y0, y1) => { for (const s of [-1, 1]) { k.rbox('steel', X + s * (w + .1) - .06, X + s * (w + .1) + .06, y0, y1, h - .35, h + .12, .03); for (const y of [y0 + .4, y1 - .4]) { k.rbox('steel', X + s * w - .07, X + s * w + .07, y - .07, y + .07, .05, h - .3, .02); k.cyl('rubber', [X + s * w, y, 0], [X + s * w, y, .07], .12, .12, 10); } } }, rollers = (y0, y1) => { rail(y0, y1); for (let y = y0 + .2; y < y1 - .1; y += .3) k.cyl('steel', [X - w, y, h - .1], [X + w, y, h - .1], .1, .1, 10, { open: true }); };
  rollers(B.in0, B.y0); rollers(B.y1, B.out1 - .8); for (const [a, b] of [[B.y0, B.m0], [B.m1, B.y1]]) { rail(a, b); k.rbox('rubber', X - w, X + w, a, b, h - .22, h, .05); k.rbox('laminate', X - w + .1, X + w - .1, a + .5, b - .3, .3, h - .3, .06); } k.box('rubber', X - w, X + w, B.m0, B.m1, h - .2, h, { skip: 'd y- y+' });
  const o = 2.1, t = 3.98; k.rbox('laminate', X - o, X + o, B.m0, B.m1, .12, h - .25, .06, { den: .4 }); for (const s of [-1, 1]) { const a = s < 0 ? X - o : X + w + .06, b = s < 0 ? X - w - .06 : X + o; k.box('laminate', a, b, B.m0, B.m1, h - .25, t, { skip: 'd u', den: .4 }); } k.rbox('laminate', X - o, X + o, B.m0, B.m1, t, 5, .08, { den: .4 }); for (const y of [B.m0 - .02, B.m1 + .02]) { const f = y < 56 ? -1 : 1, a = Math.min(y, y + f * .06), b = Math.max(y, y + f * .06); k.box('navy', X - o + .1, X + o - .1, a, b, 4.25, 4.7); }
  k.box('navy', X + o - .001, X + o + .02, B.m0 + .1, B.m1 - .1, 1.1, 1.45, { skip: 'x-' }); k.box('navy', X - o - .02, X - o + .001, B.m0 + .1, B.m1 - .1, 1.1, 1.45, { skip: 'x+' }); k.solid(X - o, X + o, B.m0, B.m1, 0, 5); k.solid(X - w - .15, X + w + .15, B.in0, B.out1 - .8, 0, h + .3);
  // operator's desk with two screens
  k.rbox('laminate', X + o + .5, X + o + 2.7, 55, 58.6, 2.4, 2.52, .03); k.rbox('steel', X + o + 1.4, X + o + 1.7, 56.6, 57, .05, 2.4, .04); k.rbox('steel', X + o + .9, X + o + 2.2, 55.9, 57.7, 0, .06, .03); if (live) for (const y of [55.95, 57.65]) { k.rbox('blackgloss', X + o + .72, X + o + .84, y - .78, y + .78, 2.85, 3.95, .03); k.rbox('black', X + o + .7, X + o + 1, y - .1, y + .1, 2.52, 3, .02); } k.solid(X + o + .5, X + o + 2.7, 55, 58.6, 0, 3.9);
}
function podium(k, g, wood) { // counter beside a gate, posts that lead to the door, and the door itself
  k.push(g.door[0], g.door[1], g.turn * PI / 180); const s = g.id === 1 ? -1 : 1, c = s * 7.6;
  k.rbox(wood, c - 2.6, c + 2.6, -8.1, -6.2, .3, 3.5, .04, { den: .4 }); k.rbox('steel', c - 2.5, c + 2.5, -8, -6.3, 0, .3, .02); k.rbox('laminate', c - 2.8, c + 2.8, -8.35, -5.9, 3.5, 3.64, .04); k.rbox('blackgloss', c - 1.75, c - .45, -6.75, -6.62, 3.85, 4.75, .03); k.rbox('black', c - 1.3, c - .9, -6.8, -6.5, 3.64, 3.9, .02); k.rbox('black', c - 1.7, c - .5, -6.35, -6, 3.64, 3.7, .02); k.solid(c - 2.8, c + 2.8, -8.35, -5.9, 0, 3.7);
  // door in its steel frame, with a narrow window
  k.box('steel', -2.45, -2.15, -.42, -.3, 0, 7.9); k.box('steel', 2.15, 2.45, -.42, -.3, 0, 7.9); k.box('steel', -2.45, 2.45, -.42, -.3, 7.6, 7.9); const shut = k.solid(-2.4, 2.4, -.5, .3, 0, 8);
  for (const e of [-1, 1]) { const a = e < 0 ? -2.13 : .02, b = e < 0 ? -.02 : 2.13, id = k.doors.length; k.doors.push({ id, type: 'gate', gate: g.id, side: e, piv: k.T([e * 2.13, -.35, 0]), mid: k.T([0, -.35, 0]), t0: 0, open: false, solid: shut }); k.group = 'door' + id; k.rbox('navy', a, b, -.4, -.3, .05, 7.58, .02, { den: .4 }); for (const s of [-1, 1]) { const f = s < 0 ? -.415 : -.3, c = s < 0 ? -.56 : -.24; k.box('blackgloss', e * 1.05 - .28, e * 1.05 + .28, f, f + .015, 3.4, 6.6); k.rbox('steel', e * .32 - .05, e * .32 + .05, c, c + .1, 2.7, 4.1, .03); } k.group = 'static'; }
  k.lathe('steel', [-s * 2.9, -3.2, 0], [[.45, 0], [.45, .05], [.1, .1]]); k.cyl('steel', [-s * 2.9, -3.2, .05], [-s * 2.9, -3.2, 3.1], .09, .09, 14); k.tilt(-s * 2.9, -3.2, 3.05, -.5); k.rbox('black', -.3, .3, -.35, .35, 0, .25, .05); k.pop(); k.solid(-s * 2.9 - .3, -s * 2.9 + .3, -3.5, -2.9, 0, 3.4);
  k.pop(); const w = (u, v) => G(g, u, v); belt(k, w(s * 3.4, -4), w(s * 3.4, -10)); belt(k, w(-s * 4, -4), w(-s * 4, -10));
}
function lining(k, g) { // what someone sees who walks through the gate door: carpet, ribbed walls, lights, a rail
  const L = TUBE, w = 3.75, H = 8; k.push(g.door[0], g.door[1], g.turn * PI / 180); rect(k, 'carpet', -w, w, .3, L, .02); rect(k, 'ceiling', -w, w, .3, L, H, false, { den: .8 }); k.box('laminate', -w, w, L, L + .1, 0, H, { skip: 'd u x- x+ y+', den: .8 }); k.rbox('navy', -2.1, 2.1, L - .06, L + .02, 0, 7.3, .02, { den: .8, skip: 'd' }); k.box('steel', -.03, .03, L - .075, L - .05, 0, 7.3);
  for (const s of [-1, 1]) { k.box('laminate', s < 0 ? -w - .1 : w, s < 0 ? -w : w + .1, .3, L, 0, H, { skip: `d u y- y+ x${s < 0 ? '-' : '+'}`, den: .8 }); for (let v = 2.2; v < L - .5; v += 2.6) k.box('panel', s < 0 ? -w : w - .1, s < 0 ? -w + .1 : w, v, v + .34, 0, H, { skip: `d u x${s < 0 ? '-' : '+'}`, den: 1.2 }); k.cyl('steel', [s * (w - .3), .9, 3], [s * (w - .3), L - .4, 3], .07, .07, 10); k.box('mullion', s < 0 ? -w : w - .06, s < 0 ? -w + .06 : w, .3, L, 0, .5, { skip: `d y- y+ x${s < 0 ? '-' : '+'}` }); k.solid(s < 0 ? -w - .4 : w, s < 0 ? -w : w + .4, .3, L, -.5, 8.6); }
  for (const v of [4, 11.5, 19]) panelLight(k, 0, v, H, 1.2, 4, 3); k.solid(-4, 4, L, L + .5, -.5, 8.6); const p = G(g, -4, 0), q = G(g, 4, L + .3); k.floor(Math.min(p[0], q[0]), Math.max(p[0], q[0]), Math.min(p[1], q[1]), Math.max(p[1], q[1]), 0); k.pop();
}
function bridge(k, g) { // jet bridge: a straight tunnel out of the building, then a turn to the plane's front left door
  const [dx, dy] = g.door, a = g.turn * PI / 180, f = [-Math.sin(a), Math.cos(a)], r = [Math.cos(a), Math.sin(a)], port = [g.nose[0] + f[0] * 16.6 + r[0] * 6.7, g.nose[1] + f[1] * 16.6 + r[1] * 6.7], far = Math.hypot(dx - port[0], dy - port[1]);
  const elbow = [dx + f[0] * 30, dy + f[1] * 30], tube = (p, q, w, h0, h1, d0 = 0, open = false) => { const L = Math.hypot(q[0] - p[0], q[1] - p[1]); k.push(p[0], p[1], Math.atan2(q[1] - p[1], q[0] - p[0])); k.box('panel', d0, L, -w, w, h0, h1, { skip: open ? 'x-' : '' }); for (let u = d0 + 1; u < L - .5; u += 2) for (const s of [-1, 1]) k.box('panel', u, u + .5, s * w - (s < 0 ? .14 : 0), s * w + (s > 0 ? .14 : 0), h0 + .3, h1 - .3, { den: 2 }); k.box('mullion', d0, L, -w - .2, w + .2, h0 - .5, h0, { den: 1.5 }); k.box('blackgloss', d0 + 2, L - 2, w + .141, w + .16, h0 + 4.2, h0 + 6.4, { den: 2 }); k.box('blackgloss', d0 + 2, L - 2, -w - .16, -w - .141, h0 + 4.2, h0 + 6.4, { den: 2 }); k.pop(); };
  tube([dx + f[0] * .3, dy + f[1] * .3], elbow, 4, -.3, 8.6, 0, true); lining(k, g); k.cyl('panel', [...elbow, -1], [...elbow, 9.2], 5.6, 5.6, 28); k.cyl('mullion', [...elbow, APRON], [...elbow, -1], 1.1, 1.1, 18); k.cyl('concrete', [...elbow, APRON], [...elbow, APRON + .6], 3, 3, 24);
  const e = [port[0] + r[0] * 5.5, port[1] + r[1] * 5.5]; tube(elbow, e, 4, -2.4, 6.4); const L = Math.hypot(e[0] - elbow[0], e[1] - elbow[1]), m = [elbow[0] + (e[0] - elbow[0]) * .72, elbow[1] + (e[1] - elbow[1]) * .72]; void L; void far;
  k.push(e[0], e[1], a); k.box('panel', -5.4, 4.6, -5, 5, -2.9, 6.9); k.box('rubber', -6.2, -5.4, -4.6, 4.6, -2.7, 6.7); k.box('blackgloss', -5, 4, -5.02, -5, 1.6, 4.6); k.pop();
  k.push(m[0], m[1], Math.atan2(e[1] - elbow[1], e[0] - elbow[0])); for (const s of [-1, 1]) { k.box('mullion', -.5, .5, s * 5 - .5, s * 5 + .5, APRON + 2.6, 1); k.cyl('rubber', [-1.7, s * 5 - .5, APRON + 1.6], [-1.7, s * 5 + .5, APRON + 1.6], 1.6, 1.6, 20); k.cyl('rubber', [1.7, s * 5 - .5, APRON + 1.6], [1.7, s * 5 + .5, APRON + 1.6], 1.6, 1.6, 20); } k.box('orange', -2.4, 2.4, -5.6, 5.6, APRON + 1.9, APRON + 2.7); k.pop();
}
const WING = x => .6 * (1.4845 * Math.sqrt(x) - .63 * x - 1.758 * x * x + 1.4215 * x ** 3 - .518 * x ** 4) / .3; // half thickness of a wing section, 1 at its thickest
// Wing-like shape from root to tip. a, b: [u, v, h] of the front edge; c: depth front to back; t: thickness; side: thickness goes sideways (the fin).
function foil(k, mat, a, b, c0, c1, t0, t1, o = {}) { const L = (x, y, t) => x + (y - x) * t; k.surf(mat, 20, o.nv || 4, (s, t) => { const A = s * 2 * PI, x = .5 + .5 * Math.cos(A), c = L(c0, c1, t), y = (Math.sin(A) < 0 ? -1 : 1) * WING(x) * L(t0, t1, t) / 2, p = [L(a[0], b[0], t), L(a[1], b[1], t) + x * c, L(a[2], b[2], t)]; p[o.side ? 0 : 2] += y; return p; }, { gx: 9, gy: 8, ...o }); }
export function wings(k, fin, tint, H = JET.h, root = 0) { // root: how much of the inner end to leave out, 0 to 1
  // both wings with their engines, wheels and tailplane
  for (const s of [-1, 1]) { const f = { flip: s < 0 };
    foil(k, 'jet', [s * (4 + 16 * root), 42 + 10.5 * root, H - 3.4 + 1.7 * root], [s * 20, 52.5, H - 1.7], 29 - 12.5 * root, 16.5, 3.6 - 1.6 * root, 2, { ...f, col: [.86, .87, .88] }); foil(k, 'jet', [s * 20, 52.5, H - 1.7], [s * 55, 74, H + 2], 16.5, 5.4, 2, .6, { ...f, nv: 6, col: [.86, .87, .88] }); foil(k, 'jet', [s * 55, 74, H + 2], [s * 57.4, 78.5, H + 9.6], 5.4, 2.4, .6, .25, { ...f, nv: 2, ...tint(fin[0]) });
    foil(k, 'jet', [s * 1.5, 104, H + 3.4], [s * 23, 118.5, H + 5.6], 15, 5.2, 1.5, .5, { ...f, col: [.9, .9, .91] });
    // engine: cowl, polished lip, fan and cone
    const ex = s * 16.4, eh = H - 5.9, ring = (m, p, o = {}) => { for (let i = 1; i < p.length; i++) { const [r0, v0] = p[i - 1], [r1, v1] = p[i]; k.surf(m, 26, 1, (a, t) => { const A = a * 2 * PI, r = r0 + (r1 - r0) * t; return [ex - Math.sin(A) * r, v0 + (v1 - v0) * t, eh - Math.cos(A) * r]; }, { gx: 7, gy: 3, ...o }); } };
    ring('chrome', [[2.62, 38.5], [2.85, 38], [3.1, 38.25], [3.24, 39]]); ring('jet', [[3.24, 39], [3.44, 42], [3.36, 47], [2.75, 52.5]], fin ? { col: [.95, .95, .96] } : {}); ring('mullion', [[2.62, 38.5], [2.72, 41.4]], { flip: true }); ring('metal', [[2.1, 52.4], [1.5, 56], [.05, 58.6]]); ring('black', [[2.75, 52.5], [2.1, 52.4]]); ring('black', [[.75, 41.4], [2.72, 41.4]], { flip: true }); ring('whiteline', [[.02, 39.4], [.5, 40.3], [.75, 41.4]]);
    for (let i = 0; i < 20; i++) { const a = i / 20 * 2 * PI, A = a + .2, p = (t, r, v) => [ex - Math.sin(t) * r, v, eh - Math.cos(t) * r]; k.poly('metal', [p(a, .7, 41.2), p(a, 2.68, 41.2), p(A, 2.68, 40.75), p(A, .7, 40.9)].reverse(), { den: 9 }); }
    k.box('jet', ex - .35, ex + .35, 43, 56, eh + 3, H - 2.2, { col: [.86, .87, .88] });
    k.cyl('steel', [s * 9.4, 67, APRON + 1.9], [s * 8.8, 66, H - 3], .36, .42, 12); k.cyl('steel', [s * 9.4 - 1.4, 67, APRON + 1.9], [s * 9.4 + 1.4, 67, APRON + 1.9], .22, .22, 10); for (const d of [-1.05, 1.05]) { k.cyl('rubber', [s * 9.4 + d - .5, 67, APRON + 1.85], [s * 9.4 + d + .5, 67, APRON + 1.85], 1.85, 1.85, 22); k.cyl('steel', [s * 9.4 + d - .52, 67, APRON + 1.85], [s * 9.4 + d + .52, 67, APRON + 1.85], .85, .85, 16); } }
}
// A single-aisle jet, about 129 feet long, nose towards the building. Its side paint and windows are drawn in terminal.js.
export const JET = { length: 129, r: 6.2, h: -1.6 };
export function plane(k, g) {
  const { r: R, h: H, length: N } = JET, ease = x => Math.sqrt(1 - (1 - x) ** 2), rad = v => v < 20 ? R * ease(Math.min(1, v / 20)) ** 1.12 : v > 84 ? R * (1 - .87 * ((v - 84) / 45) ** 1.7) : R, mid = v => H + (v < 20 ? -1.7 * (1 - v / 20) ** 2 : v > 84 ? 4.1 * ((v - 84) / 45) ** 1.6 : 0);
  k.push(g.nose[0], g.nose[1], g.turn * PI / 180); const skin = (v0, v1, n, gy) => k.surf(g.livery, 32, n, (s, t) => { const v = v0 + (v1 - v0) * t, a = s * 2 * PI, r = Math.max(.02, rad(v)); return [-Math.sin(a) * r, v, mid(v) - Math.cos(a) * r]; }, { v0: v0 / N, rv: (v1 - v0) / N, gx: 17, gy }); skin(.05, 5, 8, 6); skin(5, 20, 8, 7); skin(20, 84, 4, 20); skin(84, N, 12, 14);
  const fin = { american: [[.05, .13, .42], [.62, .64, .68], [.55, .05, .06]], delta: [[.55, .03, .05], [.03, .06, .2], [.55, .03, .05]], united: [[.02, .07, .3], [.02, .07, .3], [.03, .12, .42]] }[g.livery], tint = c => ({ col: c.map((q, i) => q / [.72, .73, .74][i]) });
  const F0 = [0, 98, H + 5.4], F1 = [0, 120, H + 27], q = t => F0.map((f, i) => f + (F1[i] - f) * t), c = t => 24 - 14 * t, th = t => 2.1 - 1.3 * t; [[0, .36], [.36, .66], [.66, 1]].forEach(([a, b], i) => foil(k, 'jet', q(a), q(b), c(a), c(b), th(a), th(b), { side: 1, nv: 2, ...tint(fin[i]) })); foil(k, 'jet', [0, 88, H + 5.2], [0, 101, H + 8.6], 16, 1, .7, .3, { side: 1, nv: 2, ...tint(fin[0]) }); foil(k, 'jet', q(1), [0, 121.4, H + 27.35], 10, 8, .8, .05, { side: 1, nv: 1, ...tint(fin[2]) });
  wings(k, fin, tint, H);
  k.cyl('steel', [0, 15, APRON + 1.3], [0, 14.4, H - 4.6], .28, .34, 12); k.cyl('steel', [-.8, 15, APRON + 1.3], [.8, 15, APRON + 1.3], .16, .16, 8); for (const d of [-.62, .62]) { k.cyl('rubber', [d - .34, 15, APRON + 1.3], [d + .34, 15, APRON + 1.3], 1.3, 1.3, 20); k.cyl('steel', [d - .36, 15, APRON + 1.3], [d + .36, 15, APRON + 1.3], .6, .6, 14); } k.pop();
}
function stand(k, g) { // painted lines under the plane, cones and chocks
  k.push(g.nose[0], g.nose[1], g.turn * PI / 180); const h = APRON + .03, L = (m, x0, x1, y0, y1) => rect(k, m, x0, x1, y0, y1, h); L('yellowline', -.3, .3, -4, 230); L('yellowline', -4, 4, 13.8, 14.4); for (const s of [-1, 1]) { k.poly('redline', s > 0 ? [[24, -6, h], [24.6, -6, h], [66.6, 60, h], [66, 60, h]] : [[-24.6, -6, h], [-24, -6, h], [-66, 60, h], [-66.6, 60, h]]); L('whiteline', s * 66 - .3, s * 66 + .3, 60, 130); }
  for (const [x, y] of [[4, -3], [-5, -2], [18, 48], [-18, 48], [60, 66], [-60, 66]]) { k.box('rubber', x - .7, x + .7, y - .7, y + .7, APRON, APRON + .12); k.lathe('orange', [x, y, APRON + .1], [[.52, 0], [.36, .7]]); k.lathe('whiteline', [x, y, APRON + .1], [[.36, .7], [.24, 1.25]]); k.lathe('orange', [x, y, APRON + .1], [[.24, 1.25], [.1, 2], [0, 2.02]]); } k.pop();
}
function cart(k, x, y, deg, tow) { // luggage cart, or the little tractor that pulls them
  k.push(x, y, deg * PI / 180, APRON); for (const u of [-3, 3]) for (const v of [-1.9, 1.9]) k.cyl('rubber', [u, v - .3, .7], [u, v + .3, .7], .7, .7, 16); if (tow) { k.rbox('whiteline', -4.4, 4.4, -2.1, 2.1, .7, 2.9, .2, { den: 1 }); k.rbox('seat', -1.6, 0, -1.5, 1.5, 2.9, 3.3, .1); k.rbox('seat', -1.9, -1.5, -1.5, 1.5, 2.9, 5, .1); k.rbox('orange', .9, 1.4, -.2, .2, 2.9, 3.4, .05); } else { k.box('mullion', -4.6, 4.6, -2.4, 2.4, 1.2, 1.6); for (const u of [-4.5, 0, 4.5]) k.box('mullion', u - .08, u + .08, -2.4, 2.4, 1.6, 5.8); k.box('navy', -4.7, 4.7, -2.5, 2.5, 5.8, 6); for (const [u, w, h, m] of [[-3, 1.2, 2.2, 'navy'], [-1.4, 1.1, 2.8, 'black'], [1.4, 1.2, 1.9, 'redline'], [3.1, 1.1, 2.5, 'mullion']]) k.rbox(m, u - w, u + w * .8, -1.6, 1.4, 1.6, 1.6 + h, .15, { den: 1 }); } k.pop();
}

// What differs between this airport and the one in arrival.js. exit: the front doors work and there is a way out past security. more: adds to the outside.
export const PLAIN = { gates: GATES, planes: GATES, signs: SIGNS, vending: VENDING, wood: 'oak', carpet: 'carpet', exit: false, more: null };
export function build(v = PLAIN) {
  const k = new Kit(zoneAt), o6 = { den: .6 }, W = v.wood; k.swap = v.swap || {};
  // ---------- outside ----------
  for (const [a, b] of v.exit ? [[-700, -46], [-9, 30]] : [[-700, 30]]) rect(k, 'grass', -900, 940, a, b, ROAD - .1, true, { den: 24 }); rect(k, 'grass', -900, 940, 30, 1200, APRON - .1, true, { den: 24 }); rect(k, 'apron', -260, 300, 30, 420, APRON, true, { den: 5 }); k.poly('concrete', [[-900, 30, APRON - .1], [-14, 30, APRON - .1], [-14, 30, ROAD], [-900, 30, ROAD]].reverse(), { den: 6 }); k.poly('concrete', [[54, 30, APRON - .1], [940, 30, APRON - .1], [940, 30, ROAD], [54, 30, ROAD]].reverse(), { den: 6 });
  for (let x = -260; x <= 300; x += 20) rect(k, 'mullion', x - .07, x + .07, 31, 420, APRON + .012, true, { den: 30 }); for (let y = 50; y < 420; y += 20) rect(k, 'mullion', -260, 300, y - .07, y + .07, APRON + .014, true, { den: 30 });
  rect(k, 'asphalt', -900, 940, 560, 700, APRON - .05, true, { den: 24 }); for (let x = -880; x < 930; x += 200) rect(k, 'whiteline', x, x + 120, 628, 632, APRON, true, { den: 40 }); for (const y of [566, 692]) rect(k, 'whiteline', -900, 940, y, y + 3, APRON, true, { den: 60 }); rect(k, 'yellowline', -260, 300, 330, 331, APRON + .02, true, { den: 20 });
  rect(k, 'concrete', -60, 100, -9, 0, ROAD, true, { den: 1.5 }); rect(k, 'asphalt', -900, 940, -40, -9, ROAD - .45, true, { den: 4 }); k.poly('concrete', [[-60, -9, ROAD - .45], [100, -9, ROAD - .45], [100, -9, ROAD], [-60, -9, ROAD]], { den: 3 }); for (let x = -300; x < 340; x += 30) rect(k, 'whiteline', x, x + 10, -25, -24.6, ROAD - .43, true, { den: 9 }); rect(k, 'concrete', -900, 940, -46, -40, ROAD, true, { den: 8 });
  for (let x = -8; x <= 48; x += 8) { k.cyl('steel', [x, -7.4, ROAD], [x, -7.4, ROAD + 3], .32, .32, 16); k.cyl('steel', [x, -7.4, ROAD + 3], [x, -7.4, ROAD + 3.08], .32, .2, 16); }
  for (const g of v.gates) { bridge(k, g); stand(k, g); if (v.planes.includes(g)) plane(k, g); } cart(k, 34, 205, 80, true); cart(k, 32.5, 216, 80); cart(k, 31, 227, 80); cart(k, -66, 146, 15, true); cart(k, -77, 143, 15); cart(k, 118, 74, -160, true); cart(k, 129, 78, -160);

  // ---------- shells ----------
  for (const [n, x0, x1, y0, y1] of rooms) { k.floor(x0, x1, y0, y1, 0); void n; } k.floor(-60, 100, -9, 0, ROAD);
  rect(k, 'terrazzo', -14, 54, 0, 34, 0); rect(k, 'terrazzo', -4, 44, 34, 70, 0); const C = [[-19.5, 6, 88, 121], [2, 38, 124.5, 146.5], [34, 59.5, 97, 121]]; // carpets lie flush, with a metal edge
  rect(k, 'terrazzo', -22, 62, 70, 150, 0); for (const [a, b, c, d] of C) { rect(k, v.carpet, a, b, c, d, .02); for (const [e, f, g, h] of [[a - .1, b + .1, c - .1, c], [a - .1, b + .1, d, d + .1], [a - .1, a, c, d], [b, b + .1, c, d]]) rect(k, 'steel', e, f, g, h, .025); }
  rect(k, 'ceiling', -14, 54, 0, 34, 15, false, o6); rect(k, 'ceiltile', -4, 44, 34, 70, 10.5, false); { const s = SKY; for (const r of [[-22, s.x0, 70, 150], [s.x1, 62, 70, 150], [s.x0, s.x1, 70, s.y0], [s.x0, s.x1, s.y1, 150]]) rect(k, 'ceiling', ...r, 18, false, o6); }
  for (const [a, b, c, d, h] of [[-14.5, 54.5, -.6, 34.3, 15.8], [-4.5, 44.5, 34.3, 69.7, 11.4]]) rect(k, 'panel', a, b, c, d, h, true, { den: 5 }); for (const r of [[-22.5, SKY.x0 - .5, 69.7, 150.5], [SKY.x1 + .5, 62.5, 69.7, 150.5], [SKY.x0 - .5, SKY.x1 + .5, 69.7, SKY.y0 - .5], [SKY.x0 - .5, SKY.x1 + .5, SKY.y1 + .5, 150.5]]) rect(k, 'panel', ...r, 18.8, true, { den: 5 });
  // check-in hall
  facade(k, [-14, 0], [54, 0], 13.4, 15, v.exit ? [[29.8, 38.2, 'door']] : []); facade(k, [54, 0], [54, 34], 13.4, 15, [[0, 34, 'paint']]); facade(k, [-14, 34], [-14, 0], 13.4, 15, [[0, 34, W]]);
  for (const [a, b] of v.exit ? [[-14, -4.3], [-4.3, 12], [28, 44.3], [44.3, 54]] : [[-14, 12], [28, 54]]) wall(k, 'paint', a, b, 33.7, 34.3, 0, 15.8); // split where the outside begins, so no daylight blurs into the exit lane
  wall(k, 'paint', 12, 28, 33.7, 34.3, 8.6, 15.8); for (const [x, d] of [[12, 1], [28, -1]]) k.box('steel', Math.min(x, x + d * .06), Math.max(x, x + d * .06), 33.62, 34.38, 0, 8.6); k.box('steel', 12, 28, 33.62, 34.38, 8.54, 8.6);
  for (const [a, b, c, d] of [[-14, 12, 33.6, 33.7], [28, 54, 33.6, 33.7], [53.6, 53.7, 0, 34]]) k.box('mullion', a, b, c, d, 0, .4);
  // the entrance: sliding doors, shut behind the player
  if (v.exit) { k.rbox('steel', 11.8, 28.2, .44, .82, 7.9, 8.6, .04); k.rbox('steel', 18.4, 21.6, .82, 1.02, 8.05, 8.35, .06); } else { for (const x of [16, 20, 24]) k.rbox('steel', x - .11, x + .11, .3, .52, 0, 8, .03); k.rbox('steel', 15.8, 24.2, .28, .56, 7.9, 8.6, .04); k.rbox('steel', 18.4, 21.6, .56, .8, 8.05, 8.35, .06); } rect(k, 'rubber', 14.5, 25.5, .9, 6, .02);
  // security walls
  wall(k, 'paint', -4.6, -4, 34.3, 69.7, 0, 11.4); wall(k, 'paint', 44, 44.6, 34.3, 69.7, 0, 11.4); for (const [a, b] of [[-22.6, 12], [28, 62.6]]) wall(k, a < 0 ? 'paint' : 'paint', a, b, 69.7, 70.3, 0, 18.8); wall(k, W, 12, 28, 69.7, 70.3, 9.2, 18.8); for (const [x, d] of [[12, 1], [28, -1]]) k.box('steel', Math.min(x, x + d * .06), Math.max(x, x + d * .06), 69.62, 70.38, 0, 9.2);
  for (const [a, b, c, d] of [[-4, -3.9, 34.3, 69.7], [43.9, 44, 34.3, 69.7], [-4, 12, 69.6, 69.7], [28, 44, 69.6, 69.7], [-22, 12, 70.3, 70.4], [28, 62, 70.3, 70.4]]) k.box('mullion', a, b, c, d, 0, .4);
  // gate hall: glass on three sides, wood around each door
  facade(k, [62, 70], [62, 150], 16, 18, [[0, 6, 'paint'], [10, 26, W, true]]); facade(k, [62, 150], [-22, 150], 16, 18, [[10, 26, W, true]]); facade(k, [-22, 150], [-22, 70], 16, 18, [[12, 28, W, true], [74, 80, 'paint']]);
  { const { x0, x1, y0, y1, top } = SKY; k.box('ceiling', x0 - .5, x0, y0 - .5, y1 + .5, 18, top, { skip: 'd', den: .5 }); k.box('ceiling', x1, x1 + .5, y0 - .5, y1 + .5, 18, top, { skip: 'd', den: .5 }); k.box('ceiling', x0, x1, y0 - .5, y0, 18, top, { skip: 'd', den: .5 }); k.box('ceiling', x0, x1, y1, y1 + .5, 18, top, { skip: 'd', den: .5 }); k.poly('clearglass', [[x0, y0, top], [x1, y0, top], [x1, y1, top], [x0, y1, top]]); for (let y = y0; y <= y1 + .1; y += 7) k.box('ceiling', x0, x1, y - .22, y + .22, 19.6, top + .1, { den: .5 }); k.box('ceiling', 19.8, 20.2, y0, y1, 20.4, top + .1, { den: .5 }); }

  // ---------- light fittings ----------
  for (let x = -20.6; x < 61.5; x += 1.55) if (x < SKY.x0 - .8 || x > SKY.x1 + .8) k.box(W, x - .11, x + .11, 71.5, 148.5, 16.3, 17.2, { den: .9 });
  for (const x of [-16.7, -7.4, 1.9, 34.8, 45.7, 56.5]) for (const y of [77, 91, 105, 119, 133, 145]) panelLight(k, x, y, 17.95, .7, 9, 3.2); for (const x of [-6, 6, 20, 34, 46]) for (const y of [7, 17, 27]) panelLight(k, x, y, 15, 1, 7, 3); for (const x of [2, 12, 20, 28, 38]) for (const y of [39, 48, 57, 66]) panelLight(k, x, y, 10.5, 2, 4, 1.7);

  // ---------- furniture ----------
  for (const [x, y] of [[-2, 12], [42, 12], [6, 84], [34, 84], [6, 122.6], [34, 122.6]]) { const h = y < 34 ? 15 : 18; k.cyl('paint', [x, y, 0], [x, y, h], .95, .95, 30, { open: true, gy: 9, gx: 13 }); k.lathe('steel', [x, y, 0], [[1.03, 0], [1.03, .5], [.95, .52]], { seg: 30 }); k.solid(x - .85, x + .85, y - .85, y + .85, 0, h); }
  for (const y of [8, 15, 22, 29]) { k.rbox('laminate', -8.6, -6.4, y - 2.4, y + 2.4, .25, 3.4, .05, { den: .4 }); k.rbox('steel', -8.5, -6.5, y - 2.3, y + 2.3, 0, .25, .02); k.rbox(W, -8.9, -6, y - 2.6, y + 2.6, 3.4, 3.56, .04); k.rbox('blackgloss', -7.4, -7.27, y - .7, y + .7, 3.85, 4.75, .03); k.rbox('black', -7.5, -7.2, y - .2, y + .2, 3.56, 3.9, .02); k.solid(-8.9, -6, y - 2.6, y + 2.6, 0, 3.6); k.box('rubber', -13.6, -9.4, y + 2.7, y + 4.3, 0, .6, { skip: 'd' }); } k.rbox('steel', -13.6, -9.3, 4.6, 33.4, 0, .45, .05); k.solid(-13.6, -9.3, 4.6, 33.4, 0, 1);
  for (const y of [9, 14, 19]) { k.rbox('navy', 46.6, 47.7, y - .8, y + .8, 0, 3.4, .08); k.tilt(47.1, y, 3.4, 0); k.pop(); k.rbox('blackgloss', 46.75, 46.95, y - .85, y + .85, 3.5, 5, .05); k.rbox('navy', 46.95, 47.6, y - .9, y + .9, 3.4, 5.1, .08); k.solid(46.6, 47.7, y - .9, y + .9, 0, 5); }
  seats(k, 41, 27, 180, 5); seats(k, -1.5, 27, 180, 4);
  if (!v.exit) belt(k, [12.4, 36.5], [12.4, 43]); belt(k, [12.4, 43], [12.4, 49.5]); belt(k, [29, 36.5], [29, 43]); belt(k, [29, 43], [40, 43]);
  xray(k, BELT.x, true); xray(k, 35.6, false); for (let i = 0; i < 4; i++) k.rbox('tray', 18.2, 19.9, 39.6, 41.8, .02 + i * .34, .32 + i * .34, .05); k.solid(18.2, 19.9, 39.6, 41.8, 0, 1.4);
  // body scanner: round glass booth open towards both ends
  { const { x, y, r } = SCAN; k.lathe('laminate', [x, y, 7.3], [[r - .5, 0], [r + .22, 0], [r + .22, 1], [r - .5, 1], [r - .5, 0]], { seg: 40 }); rect(k, 'laminate', x - r + .4, x + r - .4, y - r + .4, y + r - .4, 8.28); for (const s of [-1, 1]) { const mid = s < 0 ? PI : 0, w = .94, arc = (R, h0, h1, mat, flip) => k.surf(mat, 18, 1, (q, t) => { const a = mid - w + q * 2 * w; return [x + Math.cos(a) * R, y + Math.sin(a) * R, h0 + (h1 - h0) * t]; }, { flip }); arc(r, .3, 7.3, 'clearglass'); arc(r + .1, 0, .34, 'steel'); arc(r - .1, 0, .34, 'steel', true); for (const e of [-w, w]) { const a = mid + e; k.cyl('laminate', [x + Math.cos(a) * r, y + Math.sin(a) * r, 0], [x + Math.cos(a) * r, y + Math.sin(a) * r, 7.4], .2, .2, 14); }
      for (let i = 0; i < 6; i++) { const a = mid - w + (i + .5) / 6 * 2 * w, [X, , Z] = toWorld(x + Math.cos(a) * r, y + Math.sin(a) * r); k.phys.addBox(X, Z, .1, r * w / 6 * FT + .02, a, 0, 2.3).glass = true; } } rect(k, 'rubber', x - 1.6, x + 1.6, y - 2.4, y + 2.4, .02); }
  // glass partition that joins the machines into one line across the room
  for (const [a, b] of [[v.exit ? 3.2 : -4, SCAN.x - SCAN.r - .1], [SCAN.x + SCAN.r + .1, BELT.x - 2.15], [35.6 + 2.15, 44]]) { const n = Math.max(1, Math.round((b - a) / 4.5)); for (let i = 0; i < n; i++) k.poly('clearglass', [[a + (b - a) * i / n, 56.5, .4], [a + (b - a) * (i + 1) / n, 56.5, .4], [a + (b - a) * (i + 1) / n, 56.5, 7], [a + (b - a) * i / n, 56.5, 7]]); for (let i = 0; i <= n; i++) k.rbox('steel', a + (b - a) * i / n - .08, a + (b - a) * i / n + .08, 56.4, 56.6, 0, 7, .02); k.box('steel', a, b, 56.4, 56.6, 0, .4); k.box('steel', a, b, 56.4, 56.6, 6.9, 7.05); k.solid(a, b, 56.35, 56.65, 0, 7).glass = true; } belt(k, [29.5, 54.9], [33.2, 54.9]); k.solid(26.5, 33.6, 54.8, 55, 0, 8); // staff only beside the machine
  for (const y of [62.4, 65.6]) { const e = v.exit ? 4.5 : 0; k.rbox('steel', 1 + e, 7 + e, y - .7, y + .7, 1.35, 1.5, .04); for (const x of [1.6 + e, 6.4 + e]) k.rbox('steel', x - .1, x + .1, y - .5, y + .5, 0, 1.36, .02); k.solid(1 + e, 7 + e, y - .7, y + .7, 0, 1.5); }
  for (const g of v.gates) podium(k, g, W);
  for (const [x, y] of [[-9, 92.5], [-9, 100.5], [-9, 108.5], [-9, 116.5]]) { seats(k, x, y - 1.05, 180, 6); seats(k, x, y + 1.05, 0, 6); } for (const x of [9.5, 22]) for (const y of [131, 140]) { seats(k, x, y - 1.05, 180, 5); seats(k, x, y + 1.05, 0, 5); } for (const y of [101, 109, 117]) { seats(k, 47, y - 1.05, 180, 6); seats(k, 47, y + 1.05, 0, 6); }
  for (const [x, y] of [[9.4, 78], [30.6, 78], [-19.8, 123.5], [49.5, 126]]) { k.rbox('steel', x - .7, x + .7, y - .7, y + .7, 0, 3.3, .08); k.rbox('black', x - .72, x + .72, y - .72, y + .72, 3.3, 3.5, .05); k.solid(x - .7, x + .7, y - .7, y + .7, 0, 3.5); }
  for (const m of v.vending) vend(k, m);
  for (const s of v.signs) { if (s.bare) continue; k.push(s.at[0], s.at[1], s.turn * PI / 180); k.rbox('black', -s.w / 2 - .12, s.w / 2 + .12, .02, .3, s.h - .12, s.h + s.t + .12, .04); if (s.hang) for (const u of [-s.w / 2 + .7, s.w / 2 - .7]) k.cyl('steel', [u, .16, s.h + s.t], [u, .16, s.hang], .04, .04, 8); k.pop(); }
  v.more?.(k); return k.finish();
}
export const SITE = { id: 'airport', zoneAt, roomAt, rooms, probes: PROBES, area: [-80, 220, 120, -45, APRON * FT], far: [0, -115 * FT, 130, 300], lamps: .19, tops: { 'Check-in': 15, Security: 10.5, Gates: 18 }, boxes: {}, spots: { 'Check-in': [20, 14], Security: [16, 48], Gates: [20, 108] } };
