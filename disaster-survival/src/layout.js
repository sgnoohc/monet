// Turns the plan into primitives (boxes, polygons, doors, fans) plus collisions.
// `sink` receives the visible pieces; pass a do-nothing sink to get collisions only.
import * as P from './plan.js';
import { Physics } from './physics.js';

export const FT = 0.3048;
export const toWorld = (x, y, h = 0) => [(x - 20) * FT, h * FT, -y * FT];
export const toPlan = (X, Z) => [X / FT + 20, -Z / FT];

export class Kit {
  constructor(sink, physics) {
    this.sink = sink; this.phys = physics; this.doors = []; this.fans = []; this.lamps = [];
    this.at(0, 0, false);
  }
  // Following pieces are placed at (ox,oy), turned half way round if `flip`.
  at(ox, oy, flip) { this.ox = ox; this.oy = oy; this.flip = flip; return this; }
  pt(x, y) { return this.flip ? [this.ox + P.W - x, this.oy - y] : [this.ox + x, this.oy + y]; }

  // Box with centre (cx,cy) in plan, u length along angle `rot`, v thickness, heights h0..h1.
  slab(mat, cx, cy, u, v, h0, h1, rot = 0, solid = false) {
    const [px, py] = this.pt(cx, cy), a = rot + (this.flip ? Math.PI : 0);
    const [X, , Z] = toWorld(px, py);
    if (mat) this.sink.box(mat, X, (h0 + h1) / 2 * FT, Z, u * FT, (h1 - h0) * FT, v * FT, a);
    if (solid) return this.phys.addBox(X, Z, u / 2 * FT, v / 2 * FT, a, h0 * FT, h1 * FT);
  }
  box(mat, x0, x1, y0, y1, h0, h1, solid = false) {
    return this.slab(mat, (x0 + x1) / 2, (y0 + y1) / 2, x1 - x0, y1 - y0, h0, h1, 0, solid);
  }
  poly(mat, pts) { this.sink.poly(mat, pts.map(([x, y, h]) => toWorld(...this.pt(x, y), h))); }
  shape(kind, mat, x, y, h, a, b, c) {
    const [px, py] = this.pt(x, y), [X, Y, Z] = toWorld(px, py, h);
    this.sink.shape(kind, mat, X, Y, Z, a * FT, b * FT, c * FT);
  }
  floor(x0, x1, y0, y1, h) {
    const [ax, ay] = this.pt(x0, y0), [bx, by] = this.pt(x1, y1);
    const A = toWorld(ax, ay), B = toWorld(bx, by);
    this.phys.addFloor(Math.min(A[0], B[0]), Math.max(A[0], B[0]), Math.min(A[2], B[2]), Math.max(A[2], B[2]), h * FT);
  }
  pad(mat, x0, x1, y0, y1, h) { this.box(mat, x0, x1, y0, y1, P.GROUND - 0.3, h); this.floor(x0, x1, y0, y1, h); }

  // A thick roof plane: shingles on top, white soffit and fascia.
  roof(pts, mat = 'shingle') {
    const low = pts.map(([x, y, h]) => [x, y, h - 0.5]);
    this.poly(mat, pts); this.poly('trim', low);
    pts.forEach((p, i) => { const j = (i + 1) % pts.length; this.poly('trim', [p, pts[j], low[j], low[i]]); });
  }
}

function wall(k, w, ext) {
  const [ax, ay] = w.a, [bx, by] = w.b, L = Math.hypot(bx - ax, by - ay);
  const ux = (bx - ax) / L, uy = (by - ay) / L, rot = Math.atan2(uy, ux);
  const t = ext ? 0.5 : 0.4, H = ext ? 9.4 : P.CEIL;
  // piece in wall coordinates: u0..u1 along, v0..v1 across (positive v = left = inside)
  const put = (mat, u0, u1, v0, v1, h0, h1, solid) => {
    const u = (u0 + u1) / 2, v = (v0 + v1) / 2;
    return k.slab(mat, ax + ux * u - uy * v, ay + uy * u + ux * v, u1 - u0, v1 - v0, h0, h1, rot, solid);
  };
  const piece = (u0, u1, h0, h1) => {
    if (u1 - u0 < 0.01 || h1 - h0 < 0.01) return;
    if (ext) { put('siding', u0, u1, -t / 2, 0, h0, h1); put('paint', u0, u1, 0, t / 2, h0, h1); }
    else put('paint', u0, u1, -t / 2, t / 2, h0, h1);
    put(null, u0, u1, -t / 2, t / 2, h0, h1, true);
    const lo = ext ? 0 : -t / 2 - 0.05;
    if (h0 === 0) put('trim', u0, u1, lo, t / 2 + 0.05, 0, 0.45);
    if (h1 === H) put('trim', u0, u1, ext ? 0 : -t / 2 - 0.15, t / 2 + 0.15, P.CEIL - 0.3, P.CEIL);
  };
  let u = ext ? -t / 2 : 0;
  for (const o of w.openings || []) {
    piece(u, o.u, 0, H);
    if (o.sill) piece(o.u, o.u + o.w, 0, o.sill);
    piece(o.u, o.u + o.w, o.top, H);
    u = o.u + o.w;
    // casing on both faces
    const a = o.u, b = u, m = t / 2 + 0.07, e = 0.3;
    put('trim', a - e, a + 0.06, -m, m, Math.max(0, o.sill - e), o.top + e);
    put('trim', b - 0.06, b + e, -m, m, Math.max(0, o.sill - e), o.top + e);
    put('trim', a - e, b + e, -m, m, o.top - 0.06, o.top + e);
    const at = (uu) => k.pt(ax + ux * uu, ay + uy * uu);
    const ang = rot + (k.flip ? Math.PI : 0);
    const leaf = (hu, width, dir, type, extra) => {
      const [hx, hy] = at(hu), [X, , Z] = toWorld(hx, hy);
      const solid = put(null, a, b, -0.12, 0.12, 0, o.top, true);
      const [mx, my] = at((a + b) / 2), M = toWorld(mx, my);
      return { X, Z, mx: M[0], mz: M[2], rot: ang, w: width * FT, h: (o.top - 0.06) * FT, dir, side: o.side ?? 1, type,
        style: o.style, name: o.name || 'door', open: !!o.open, solid, ...extra };
    };
    if (o.kind === 'window') {
      put('trim', a - e, b + e, -m - 0.08, m + 0.08, o.sill - e, o.sill + 0.06);
      put('glass', a, b, -0.03, 0.03, o.sill, o.top);
      put(null, a, b, -0.1, 0.1, o.sill, o.top, true);
      const mid = (o.sill + o.top) / 2, c = (a + b) / 2;
      if (!o.fixed) put('trim', a, b, -0.1, 0.1, mid - 0.08, mid + 0.08);
      if (o.double) { put('trim', c - 0.12, c + 0.12, -0.12, 0.12, o.sill, o.top);
        for (const q of [a + o.w / 4, b - o.w / 4]) put('trim', q - 0.04, q + 0.04, -0.06, 0.06, mid, o.top); }
    } else if (o.kind === 'door') {
      k.doors.push(leaf(a + 0.06, o.w - 0.12, 1, 'swing'));
    } else if (o.kind === 'pair') {
      const d1 = leaf(a + 0.06, o.w / 2 - 0.08, 1, 'swing', { name: 'closet doors' });
      const d2 = { ...leaf(b - 0.06, o.w / 2 - 0.08, -1, 'swing', { name: 'closet doors' }), slave: true };
      d1.twin = d2; k.doors.push(d1, d2);
    } else if (o.kind === 'slider') {
      k.doors.push(leaf(a, o.w / 2, 1, 'slide'));
      put('glass', (a + b) / 2, b, -0.14, -0.08, 0.15, o.top);           // fixed half
      for (const q of [(a + b) / 2, b - 0.2]) put('trim', q, q + 0.2, -0.18, -0.04, 0, o.top);
      put('trim', (a + b) / 2, b, -0.18, -0.04, 0, 0.2);
      put(null, (a + b) / 2, b, -0.2, 0.1, 0, o.top, true);
    } else if (o.kind === 'garage') {
      k.doors.push(leaf(a, o.w, 1, 'garage', { name: 'garage door' }));
    }
  }
  piece(u, L + (ext ? t / 2 : 0), 0, H);
}

// Cut rectangular holes out of a rectangle.
function cut(r, holes) {
  let list = [r];
  for (const [hx0, hx1, hy0, hy1] of holes) list = list.flatMap(([x0, x1, y0, y1]) => {
    if (hx1 <= x0 || hx0 >= x1 || hy1 <= y0 || hy0 >= y1) return [[x0, x1, y0, y1]];
    const a = Math.max(x0, hx0), b = Math.min(x1, hx1), c = Math.max(y0, hy0), d = Math.min(y1, hy1);
    return [[x0, x1, y0, c], [x0, x1, d, y1], [x0, a, c, d], [b, x1, c, d]].filter(q => q[1] - q[0] > 1e-6 && q[3] - q[2] > 1e-6);
  });
  return list;
}

const O = 1.3, HW = 9.9, EAVE = HW - O / 2;      // roof overhang, height over the wall, 6:12 pitch

function mainRoof(k) {
  const { W, D } = P, r = HW + W / 4, f = 6 - O, hy = D - W / 2;
  k.roof([[-O, f, EAVE], [20, f, r], [20, hy, r], [-O, D + O, EAVE]]);
  k.roof([[20, f, r], [W + O, f, EAVE], [W + O, D + O, EAVE], [20, hy, r]]);
  k.roof([[-O, D + O, EAVE], [20, hy, r], [W + O, D + O, EAVE]]);
  const g = HW + 5.25;                            // garage gable
  k.roof([[-O, -O, EAVE], [10.5, -O, g], [10.5, f, g], [-O, f, EAVE]]);
  k.roof([[10.5, -O, g], [21 + O, -O, EAVE], [21 + O, 6, EAVE], [10.5, 6, g]]);
  k.poly('siding', [[-0.25, 5.75, 9.3], [40.25, 5.75, 9.3], [20, 5.75, r - 0.3]]);
  k.poly('siding', [[-0.25, -0.25, 9.3], [21.25, -0.25, 9.3], [10.5, -0.25, g - 0.3]]);
}

export function buildHouse(k) {
  k.at(0, 0, false);
  const { W, D, CEIL } = P;
  P.outside.forEach(w => wall(k, w, true));
  P.inside.forEach(w => wall(k, w, false));

  // floors
  k.box('concrete', -0.25, 40.25, 11, D + 0.25, P.GROUND - 0.3, -0.06);
  k.box('concrete', -0.25, 21.25, -0.25, 11, P.GROUND - 0.3, -0.06);
  k.box('concrete', 26.25, 40.25, 5.75, 11, P.GROUND - 0.3, -0.06);
  for (const [name, x0, x1, y0, y1, mat] of P.rooms) {
    if (!mat || name === 'Front entry' || name === 'Screened porch') continue;
    if (name === 'Great room') { k.box(mat, 15, 40, 38, 61, -0.06, 0); k.box(mat, 15, 21, 36, 38, -0.06, 0); }
    else k.box(mat, x0, x1, y0, y1, -0.06, 0);
  }
  k.floor(-0.25, 21.25, -0.25, D, 0); k.floor(21, 40.25, 10.75, D + 0.25, 0); k.floor(26.25, 40.25, 5.75, D, 0);
  k.floor(-0.25, 21.25, D - 1, D + 0.25, 0);

  // ceilings, with raised trays in the great room and primary bedroom
  const lids = [[0, 21, 0, 11], [21, 40, 6, 11], [0, 40, 11, D]];
  for (const r of lids) for (const [x0, x1, y0, y1] of cut(r, P.trays)) k.box('ceiling', x0, x1, y0, y1, CEIL, CEIL + 0.3, true);
  for (const [x0, x1, y0, y1] of P.trays) {
    k.box('ceiling', x0, x1, y0, y1, 9.9, 10.0, true);
    for (const e of [[x0 - 0.1, x0, y0, y1], [x1, x1 + 0.1, y0, y1], [x0, x1, y0 - 0.1, y0], [x0, x1, y1, y1 + 0.1]]) k.box('trim', ...e, CEIL - 0.02, 10);
    for (const e of [[x0, x0 + 0.3, y0, y1], [x1 - 0.3, x1, y0, y1], [x0, x1, y0, y0 + 0.3], [x0, x1, y1 - 0.3, y1]]) k.box('trim', ...e, 9.65, 9.9);
  }
  mainRoof(k);

  // front: header over the entry, corner boards, dark stone below the windows
  k.box('siding', 21, 26.5, 5.75, 6.25, 8.2, 9.4, true);
  for (const [x, y] of [[0, 0], [21, 0], [40, 6], [40, 61], [0, 61]]) k.box('trim', x - 0.32, x + 0.32, y - 0.32, y + 0.32, -0.3, 9.4);
  const stone = (x0, x1, y0, y1) => { k.box('stone', x0, x1, y0, y1, P.GROUND, 2.6); k.box('stonecap', x0 - 0.06, x1 + 0.06, y0 - 0.08, y1 + 0.06, 2.6, 2.75); };
  stone(-0.45, 2.2, -0.5, -0.2); stone(18.8, 21.45, -0.5, -0.2);
  stone(-0.5, -0.2, -0.5, 2); stone(21.2, 21.5, -0.5, 5.6);
  stone(26.1, 40.45, 5.5, 5.8); stone(40.2, 40.5, 5.5, 8);
  for (const x of [1.2, 19.9]) lantern(k, x, -0.3, 6);

  // roof vents, plumbing stack
  for (const y of [14, 20, 26, 32]) k.box('metal', 16.2, 18.2, y, y + 2.6, HW + 7.9, HW + 9.4);
  k.shape('cyl', 'trim', 12, 30, HW + 6.8, 0.2, 2.4, 0.2);
  // left side: air conditioner, meter
  k.box('concrete', -4.4, -1, 29.5, 32.9, P.GROUND, -0.25, true);
  k.box('metal', -4.1, -1.3, 29.8, 32.6, -0.25, 2.6, true);
  k.shape('cyl', 'black', -2.7, 31.2, 2.65, 1.15, 0.12, 1.15);
  k.box('metal', -0.7, -0.25, 23.4, 24.8, 3.4, 5.6); k.shape('cyl', 'glass', -0.8, 24.1, 5, 0.35, 0.5, 0.35);

  kitchen(k); baths(k); laundry(k); lights(k); porch(k);
  for (const f of P.fans) k.fans.push(toWorld(...f));
  yard(k);
}

function lantern(k, x, y, h) {
  k.box('black', x - 0.12, x + 0.12, y - 0.1, y + 0.1, h - 0.2, h + 0.9);
  k.box('lamp', x - 0.22, x + 0.22, y - 0.62, y - 0.18, h - 0.35, h + 0.45);
  k.box('black', x - 0.3, x + 0.3, y - 0.7, y - 0.1, h + 0.45, h + 0.6);
  k.box('black', x - 0.26, x + 0.26, y - 0.66, y - 0.14, h - 0.45, h - 0.35);
}

// Row of cabinets. `face` is the side the doors are on: 'y+','y-','x+','x-'.
function cabinets(k, x0, x1, y0, y1, h0, h1, face) {
  k.box('cabinet', x0, x1, y0, y1, h0, h1, true);
  const alongX = face[0] === 'y', len = alongX ? x1 - x0 : y1 - y0, n = Math.max(1, Math.round(len / 1.4));
  for (let i = 0; i < n; i++) {
    const a = (alongX ? x0 : y0) + len * i / n + 0.05, b = (alongX ? x0 : y0) + len * (i + 1) / n - 0.05;
    const f = { 'y+': y1, 'y-': y0 - 0.07, 'x+': x1, 'x-': x0 - 0.07 }[face];
    const put = (m, u0, u1, d0, d1, z0, z1) => alongX ? k.box(m, u0, u1, f + d0, f + d1, z0, z1) : k.box(m, f + d0, f + d1, u0, u1, z0, z1);
    const rail = 0.18, out = face[1] === '+';
    put('cabinet', a, b, 0, 0.07, h0 + 0.08, h1 - 0.08);
    const r0 = out ? 0.07 : -0.03, r1 = out ? 0.1 : 0;
    put('trim', a, a + rail, r0, r1, h0 + 0.08, h1 - 0.08); put('trim', b - rail, b, r0, r1, h0 + 0.08, h1 - 0.08);
    put('trim', a, b, r0, r1, h0 + 0.08, h0 + 0.08 + rail); put('trim', a, b, r0, r1, h1 - 0.08 - rail, h1 - 0.08);
    const hx = i % 2 ? a + 0.12 : b - 0.12, hz = h0 > 3 ? h0 + 0.3 : h1 - 1.0;
    put('black', hx - 0.03, hx + 0.03, out ? 0.1 : -0.12, out ? 0.19 : -0.03, hz, hz + 0.6);
  }
}
const faucet = (k, x, y, h, dx, dy) => {
  k.shape('cyl', 'black', x, y, h + 0.45, 0.05, 0.9, 0.05);
  k.box('black', Math.min(x, x + dx) - 0.05, Math.max(x, x + dx) + 0.05, Math.min(y, y + dy) - 0.05, Math.max(y, y + dy) + 0.05, h + 0.82, h + 0.92);
};
function toilet(k, x, y, dx, dy) { // tank at (x,y), bowl towards (dx,dy)
  const a = Math.abs(dx) > 0;
  k.box('porcelain', x - (a ? 0.35 : 0.75), x + (a ? 0.35 : 0.75), y - (a ? 0.75 : 0.35), y + (a ? 0.75 : 0.35), 1.2, 2.5, true);
  const bx = x + dx * 1.1, by = y + dy * 1.1;
  k.box('porcelain', bx - (a ? 0.85 : 0.35), bx + (a ? 0.85 : 0.35), by - (a ? 0.35 : 0.85), by + (a ? 0.35 : 0.85), 0, 1.1, true);
  k.shape('cyl', 'porcelain', bx, by, 1.3, a ? 0.95 : 0.62, 0.25, a ? 0.62 : 0.95);
}

function kitchen(k) {
  const y = 38.2;
  cabinets(k, 27, 29.6, y, y + 2, 0.3, 2.9, 'y+'); cabinets(k, 32.1, 34.3, y, y + 2, 0.3, 2.9, 'y+');
  k.box('black', 27, 34.3, y, y + 1.8, 0, 0.3);
  k.box('quartz', 26.7, 29.6, y, y + 2.15, 2.9, 3.05); k.box('quartz', 32.1, 34.6, y, y + 2.15, 2.9, 3.05);
  k.box('marble', 26.7, 34.4, y, y + 0.05, 3.05, 4.6);
  k.box('steel', 29.6, 32.1, y, y + 2.15, 0.1, 3, true); k.box('black', 29.6, 32.1, y, y + 2.18, 3, 3.08);
  k.box('black', 29.85, 31.85, y + 2.15, y + 2.2, 0.8, 2.3); k.box('steel', 29.8, 31.9, y + 2.2, y + 2.3, 2.42, 2.5);
  k.box('black', 29.6, 32.1, y, y + 0.25, 3.08, 3.8);
  cabinets(k, 26.8, 29.6, y, y + 1.1, 4.6, 7.8, 'y+'); cabinets(k, 32.1, 34.2, y, y + 1.1, 4.6, 7.8, 'y+');
  k.box('steel', 29.6, 32.1, y, y + 1.3, 4.7, 6.1, true); k.box('black', 29.75, 31.4, y + 1.3, y + 1.33, 4.85, 5.95);
  cabinets(k, 29.6, 32.1, y, y + 1.15, 6.1, 8.4, 'y+');
  // side wall: small counter next to the pantry, then the refrigerator alcove
  cabinets(k, 37.8, 39.8, 44.2, 46.2, 0.3, 2.9, 'x-'); k.box('quartz', 37.65, 39.8, 44.2, 46.2, 2.9, 3.05);
  k.box('marble', 39.75, 39.8, 44.2, 46.2, 3.05, 4.6); cabinets(k, 38.7, 39.8, 44.2, 46.2, 4.6, 7.8, 'x-');
  for (const q of [46.2, 49.9]) k.box('cabinet', 37.3, 39.8, q, q + 0.15, 0, 7.8, true);
  cabinets(k, 37.5, 39.8, 46.35, 49.9, 6.2, 7.8, 'x-');
  k.box('steel', 37.3, 39.7, 46.6, 49.65, 0.1, 5.9, true);
  k.box('black', 37.27, 37.31, 48.1, 48.14, 0.2, 5.9); for (const q of [47.95, 48.3]) k.box('black', 37.12, 37.2, q - 0.04, q + 0.04, 2.4, 4.9);
  // island: sink and dishwasher face the range, bar top faces the great room
  cabinets(k, 27.5, 34.3, 44.3, 46.5, 0.3, 2.9, 'y-'); k.box('black', 27.5, 34.3, 44.6, 46.4, 0, 0.3);
  k.box('quartz', 27.2, 34.6, 44, 47.6, 2.9, 3.08, true);
  k.box('steel', 28, 29.9, 44.05, 44.2, 0.4, 2.8); k.box('steel', 30.4, 32.8, 44.5, 46, 3.05, 3.1); faucet(k, 31.6, 46.25, 3.08, 0, -0.8);
  // pantry shelves
  for (const h of [1.5, 3, 4.4, 5.8]) { k.box('trim', 38.7, 39.8, 38.2, 41.6, h, h + 0.06); k.box('trim', 36, 38.7, 38.2, 39, h, h + 0.06); }
}

function vanity(k, x0, x1, y0, y1, face, sinks) {
  cabinets(k, x0, x1, y0, y1, 0.3, 2.8, face); k.box('quartz', x0, x1, y0, y1, 2.8, 2.95, true);
  const alongX = face[0] === 'y';
  for (const s of sinks) {
    if (alongX) { k.box('porcelain', s - 0.7, s + 0.7, y0 + 0.4, y1 - 0.35, 2.93, 2.97); faucet(k, s, y0 + 0.25, 2.95, 0, 0.5); }
    else { k.box('porcelain', x0 + 0.4, x1 - 0.35, s - 0.7, s + 0.7, 2.93, 2.97); faucet(k, x0 + 0.25, s, 2.95, 0.5, 0); }
  }
  if (alongX) { k.box('mirror', x0 + 0.2, x1 - 0.2, y0, y0 + 0.05, 3.3, 6.6); k.box('black', (x0 + x1) / 2 - 1, (x0 + x1) / 2 + 1, y0, y0 + 0.2, 7.1, 7.25);
    for (const q of [-0.7, 0, 0.7]) k.shape('cyl', 'lamp', (x0 + x1) / 2 + q, y0 + 0.35, 7, 0.14, 0.45, 0.14); }
  else { k.box('mirror', x0, x0 + 0.05, y0 + 0.2, y1 - 0.2, 3.3, 6.6);
    for (const s of sinks) { k.box('black', x0, x0 + 0.2, s - 0.9, s + 0.9, 7.1, 7.25); for (const q of [-0.6, 0, 0.6]) k.shape('cyl', 'lamp', x0 + 0.35, s + q, 7, 0.14, 0.45, 0.14); } }
}

function baths(k) {
  // hall bath: vanity on the right as you enter, tub across the end under the high window
  vanity(k, 29.8, 33.6, 20.4, 22.3, 'y+', [31.7]); toilet(k, 35.4, 20.85, 0, 1);
  k.box('marble', 39.7, 39.78, 20.4, 26, 1.5, 5.4); k.box('marble', 37.2, 39.8, 20.4, 20.48, 1.5, 8.98); k.box('marble', 37.2, 39.8, 25.92, 26, 1.5, 8.98);
  k.box('porcelain', 37.2, 37.5, 20.4, 26, 0, 1.6, true); k.box('porcelain', 37.5, 39.75, 20.4, 26, 0, 0.5, true);
  k.box('porcelain', 39.5, 39.75, 20.4, 26, 0, 1.6); k.box('black', 37.3, 37.38, 20.4, 26, 6.9, 6.98);
  k.box('black', 38.4, 38.7, 20.45, 20.9, 6.5, 6.7);
  // half bath
  toilet(k, 16, 31.5, 0, -1); vanity(k, 15.2, 17, 27.4, 29.2, 'x+', [28.3]);
  // primary bath: double vanity, framed glass shower
  vanity(k, 0.25, 2.2, 32.8, 39.6, 'x+', [34.6, 37.8]); toilet(k, 8.4, 40.5, -1, 0);
  k.box('marble', 5.2, 8.8, 32.2, 32.28, 0, 8.98); k.box('marble', 8.72, 8.8, 32.2, 37.2, 0, 8.98); k.box('tile', 5.2, 8.8, 32.2, 37.2, 0, 0.12);
  k.box('glass', 5.2, 5.26, 32.2, 37.2, 0.1, 6.8, true); k.box('glass', 7.7, 8.8, 37.14, 37.2, 0.1, 6.8, true);
  for (const e of [[5.15, 5.31, 32.2, 32.35], [5.15, 5.31, 37.05, 37.25], [7.6, 7.75, 37.08, 37.26]]) k.box('black', ...e, 0, 6.8);
  k.box('black', 5.15, 5.31, 32.2, 37.25, 6.75, 6.9); k.box('black', 5.15, 8.8, 37.08, 37.26, 6.75, 6.9); k.box('black', 7, 7.3, 32.3, 32.9, 6.4, 6.6);
  // closet shelves and rods
  for (const [x0, x1, y0, y1] of [[13.6, 14.8, 32.3, 44], [9.2, 10.4, 32.3, 41], [27, 39.7, 18.25, 19.4], [27, 39.7, 26.45, 27.5]]) k.box('trim', x0, x1, y0, y1, 5.6, 5.66);
}

function laundry(k) {
  for (const x of [13.35, 15.65]) { k.box('porcelain', x, x + 2.2, 21.25, 23.5, 0, 3.2, true); k.shape('cylz', 'black', x + 1.1, 23.52, 1.7, 0.7, 0.08, 0.7); }
  cabinets(k, 13.3, 17.9, 21.2, 22.3, 5, 7.6, 'y+');
}

function lights(k) {
  // recessed cans in the kitchen, pendants over the island, flush domes elsewhere
  for (const [x, y] of [[28.5, 41.5], [31, 41.5], [33.5, 41.5], [36, 45.5], [24, 41], [24, 46]]) k.shape('cyl', 'lamp', x, y, 8.98, 0.25, 0.05, 0.25);
  for (const x of [29, 32.8]) { k.shape('cyl', 'steel', x, 45.8, 7.9, 0.03, 2.2, 0.03); k.shape('cyl', 'lamp', x, 45.8, 6.6, 0.1, 0.4, 0.1); k.shape('cyl', 'glass', x, 45.8, 6.5, 0.28, 0.9, 0.28); }
  for (const [x, y] of [[23.7, 15], [23.7, 30], [17, 24.5], [18, 29.5], [12, 38], [6, 42], [33, 23], [7, 11], [14, 11], [18, 34], [23.7, 8.5]]) k.shape('cyl', 'lamp', x, y, 8.88, 0.5, 0.22, 0.5);
  // dining chandelier
  k.shape('cyl', 'black', 20.5, 45, 8.2, 0.04, 1.6, 0.04); k.box('black', 19.5, 21.5, 44.95, 45.05, 7.35, 7.45); k.box('black', 20.45, 20.55, 44, 46, 7.35, 7.45);
  for (const [a, b] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) k.shape('cyl', 'lamp', 20.5 + a, 45 + b, 7.15, 0.16, 0.5, 0.16);
  for (const p of [[29, 49, 5.5], [23.7, 24, 5.5], [7, 50, 5.5], [33, 14, 5.5], [10, 12, 5.5], [6, 39, 5.5]]) k.lamps.push(toWorld(...p));
}

function porch(k) {
  const { x0, x1, y0, y1 } = P.porch, xm = (x0 + x1) / 2, half = (x1 - x0) / 2, r = HW + half / 2;
  k.pad('concrete', x0 - 0.3, x1 + 0.3, y0, y1 + 0.3, -0.12);
  k.box('trim', x0, x1, y0 + 0.25, y1, 9, 9.15, true);
  for (const e of [[x0, x0 + 0.5, y0 + 0.3, y1], [x1 - 0.5, x1, y0 + 0.3, y1], [x0, x1, y1 - 0.5, y1]]) k.box('trim', ...e, 8.1, 9.4);
  for (const x of [x0 + 0.05, x1 - 0.65]) k.box('trim', x, x + 0.6, y1 - 0.65, y1 - 0.05, -0.12, 8.2, true);
  const a = x0 - O, b = x1 + O, back = y1 + O, tip = back - half - O, into = y1 - 10 + 1e-6 - half;
  k.roof([[a, back, EAVE], [xm, tip, r], [xm, into, r], [a, y0 + O, EAVE]]);
  k.roof([[xm, tip, r], [b, back, EAVE], [b, y0 + O, EAVE], [xm, into, r]]);
  k.roof([[a, back, EAVE], [xm, tip, r], [b, back, EAVE]]);
  // screens, with a door out to the yard
  const post = (x, y) => k.box('trim', x - 0.1, x + 0.1, y - 0.1, y + 0.1, -0.12, 8.2);
  k.box('screen', x0 + 0.27, x0 + 0.3, y0 + 0.3, y1 - 0.4, -0.1, 8.1); k.box(null, x0 + 0.2, x0 + 0.4, y0, y1, -0.1, 8.1, true);
  k.box('screen', x1 - 0.3, x1 - 0.27, y0 + 0.3, y1 - 0.4, -0.1, 8.1); k.box(null, x1 - 0.4, x1 - 0.2, y0, y1, -0.1, 8.1, true);
  for (const [p, q] of [[x0 + 0.4, xm - 1.5], [xm + 1.5, x1 - 0.4]]) { k.box('screen', p, q, y1 - 0.3, y1 - 0.27, -0.1, 8.1); k.box(null, p, q, y1 - 0.4, y1 - 0.2, -0.1, 8.1, true); }
  k.box('screen', xm - 1.5, xm + 1.5, y1 - 0.3, y1 - 0.27, 6.9, 8.1);
  for (const x of [xm - 1.6, xm + 1.6]) post(x, y1 - 0.3);
  for (const x of [x0 + 0.3, x1 - 0.3]) post(x, (y0 + y1) / 2);
  k.box('trim', xm - 1.5, xm + 1.5, y1 - 0.38, y1 - 0.2, 6.8, 6.95);
  const [X, , Z] = toWorld(xm - 1.45, y1 - 0.28), M = toWorld(xm, y1 - 0.28);
  k.doors.push({ X, Z, mx: M[0], mz: M[2], rot: 0, w: 2.9 * FT, h: 6.75 * FT, dir: 1, side: 1, type: 'swing', style: 'screen', name: 'screen door', open: false,
    solid: k.box(null, xm - 1.5, xm + 1.5, y1 - 0.4, y1 - 0.2, 0, 6.8, true) });
}

function yard(k) {
  const g = P.GROUND, L = P.lot;
  k.pad('concrete', 2.2, 18.8, -32, 0, -0.2);
  k.pad('concrete', 18.8, 26.3, -8, -4, -0.24);
  k.pad('concrete', 21.2, 26.3, -4, 11, -0.14);
  k.box('mulch', 26.4, 42, -5, 5.6, g - 0.1, g + 0.12); k.box('mulch', 18.9, 21.1, -3.9, -0.3, g - 0.1, g + 0.12);
  k.box('mulch', -3.4, -0.3, 0, 29, g - 0.1, g + 0.1);
  const bush = [[28, 4, 1], [30.5, 3.8, .8], [33.5, 4, .9], [36.5, 3.9, 1], [39, 3.6, 1.1], [29, 0, .7], [32, -2, .8], [35, 0.5, .7], [38, -2.5, .8], [40, 0, .9], [20, -2, .7], [-2, 4, .8], [-2, 9, .7], [-2, 14, .8]];
  for (const [x, y, s] of bush) k.shape('bush', 'bush', x, y, g + s * 0.75, s, s, s);
  // six-foot fence round the back yard, gate on the left
  const F = (x0, x1, y0, y1) => k.box('fence', x0, x1, y0, y1, g, 5.6, true);
  F(L.x0, L.x0 + 0.2, L.fence0, L.y1); F(L.x1 - 0.2, L.x1, L.fence0, L.y1); F(L.x0, L.x1, L.y1 - 0.2, L.y1);
  F(40.25, L.x1, L.fence0, L.fence0 + 0.2); F(L.x0, -4.2, L.fence0, L.fence0 + 0.2); F(-0.9, -0.25, L.fence0, L.fence0 + 0.2);
  const [X, , Z] = toWorld(-4.2, L.fence0 + 0.1), M = toWorld(-2.55, L.fence0 + 0.1);
  k.doors.push({ X, Z, mx: M[0], mz: M[2], rot: 0, w: 3.3 * FT, h: 6 * FT, base: g * FT, dir: 1, side: 1, type: 'swing', style: 'gate', name: 'gate', open: false,
    solid: k.box(null, -4.2, -0.9, L.fence0, L.fence0 + 0.2, g, 5.6, true) });
}

// Exterior-only version of the same builder's style, for the rest of the street.
function neighbor(k, ox, oy, flip, skin) {
  k.at(ox, oy, flip);
  const real = k.sink; // same shell, another siding colour
  k.sink = { box: (m, ...a) => real.box(m === 'siding' ? skin : m, ...a), poly: (m, p) => real.poly(m === 'siding' ? skin : m, p), shape: (...a) => real.shape(...a) };
  k.box('siding', 0, 40, 6, 61, P.GROUND, 9.4, true); k.box('siding', 0, 21, 0, 6, P.GROUND, 9.4, true);
  mainRoof(k);
  k.box('stone', 26.6, 40.2, 5.7, 6, P.GROUND, 2.6); k.box('stone', -0.2, 2.2, -0.3, 0, P.GROUND, 2.6); k.box('stone', 18.8, 21.2, -0.3, 0, P.GROUND, 2.6);
  k.box('trim', 2, 19, -0.12, 0, -0.3, 7.7); k.box('garagedoor', 2.5, 18.5, -0.18, 0, -0.3, 7.3);
  k.box('trim', 22, 25.8, 5.85, 6, -0.1, 7.1); k.box('black', 22.4, 25.4, 5.8, 6, -0.1, 6.8);
  const w = (x0, x1, y0, y1) => { const e = 0.3, sx = y1 - y0 > 1; k.box('trim', x0 - (sx ? 0.05 : e), x1 + (sx ? 0.05 : e), y0 - (sx ? e : 0.05), y1 + (sx ? e : 0.05), 2.6, 7.2); k.box('darkglass', x0 - (sx ? 0.09 : 0), x1 + (sx ? 0.09 : 0), y0 - (sx ? 0 : 0.09), y1 + (sx ? 0 : 0.09), 2.9, 6.9); };
  w(30.5, 36.5, 5.9, 6.1); for (const y of [12, 32, 53]) { w(-0.1, 0.1, y, y + 3); w(39.9, 40.1, y, y + 3); }
  w(4, 10, 60.9, 61.1); w(20, 28, 60.9, 61.1);
  k.pad('concrete', 2.2, 18.8, -32, 0, -0.3); k.pad('concrete', 18.8, 26, -4, 6, -0.3);
  k.box('mulch', 26.4, 41, 0, 5.6, P.GROUND - 0.1, P.GROUND + 0.1);
  for (const x of [28, 31, 34, 37, 39.5]) k.shape('bush', 'bush', x, 3.5, P.GROUND + 0.65, 0.9, 0.9, 0.9);
  k.sink = real; k.at(0, 0, false);
}

export const TREES = [];
export function buildNeighborhood(k, full = true) {
  const g = P.GROUND;
  k.at(0, 0, false);
  // street with sidewalks and curbs
  k.box('asphalt', -420, 460, -56, -32, g - 0.4, g + 0.03);
  for (const y of [-32, -57]) k.box('concrete', -420, 460, y, y + 1, g - 0.4, g + 0.25);
  for (const [y0, y1] of [[-27, -22], [-66, -61]]) k.pad('concrete', -420, 460, y0, y1, g + 0.12);
  for (let x = -410; x < 455; x += 20) k.box('line', x, x + 8, -44.2, -43.8, g, g + 0.05);
  const skins = ['sage', 'greige', 'bluegray', 'siding', 'sand'];
  for (let i = -6; i <= 6; i++) {
    if (i) neighbor(k, i * 50, 0, false, i === 1 ? 'slate' : skins[(i * 2 + 17) % 5]);
    neighbor(k, i * 50, -88, true, skins[(i + 11) % 5]);
  }
  for (let x = -402; x < 420; x += 100) { // street lights
    k.shape('cyl', 'black', x, -29.5, 7, 0.18, 15, 0.18); k.box('black', x - 0.15, x + 0.15, -33, -29.4, 14.4, 14.6); k.box('lamp', x - 0.3, x + 0.3, -33.4, -32, 14.2, 14.4);
    k.box(null, x - 0.3, x + 0.3, -29.8, -29.2, g, 15, true);
  }
  // trees: young ones in the front yards, pine woods all round
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  TREES.length = 0;
  const tree = (x, y, s, kind) => { const [X, Y, Z] = toWorld(x, y, g); TREES.push({ X, Y, Z, s, kind, a: rnd() * 6.3 });
    k.phys.addBox(X, Z, 0.16 * s, 0.16 * s, 0, Y, Y + 6); };
  for (let i = -6; i <= 6; i++) { tree(i * 50 + (i ? 34 : 43), -14, 0.55, 'oak'); tree(i * 50 + 8, -74, 0.55, 'oak'); }
  tree(4, 86, 0.9, 'oak');
  if (full) for (let i = 0; i < 1500; i++) {
    const x = -420 + rnd() * 880, y = -330 + rnd() * 630;
    if (y > -205 && y < 135 && x > -330 && x < 372) continue;
    tree(x, y, 0.8 + rnd() * 0.7, rnd() < 0.85 ? 'pine' : 'oak');
  }
}

export function buildWorld(sink) {
  const phys = new Physics(); phys.ground = P.GROUND * FT;
  const k = new Kit(sink, phys);
  buildHouse(k); buildNeighborhood(k);
  const a = toWorld(-400, 290), b = toWorld(440, -320);
  phys.bounds = { x0: a[0], x1: b[0], z0: a[2], z1: b[2] };
  return { phys, doors: k.doors, fans: k.fans, lamps: k.lamps, trees: TREES };
}
export const nullSink = { box() {}, poly() {}, shape() {} };
