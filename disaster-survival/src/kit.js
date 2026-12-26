// Geometry kit. Builds textured surfaces in plan feet and gives each one a patch ("chart")
// in a shared light map. The same code runs in the browser and in tools/bake.mjs, so the
// baked light always lines up with the geometry. Knows nothing about three.js.
import { Physics } from './physics.js';
import { zoneAt, W } from './plan.js';

export const FT = 0.3048;
export const toWorld = (x, y, h = 0) => [(x - 20) * FT, h * FT, -y * FT];
export const toPlan = (X, Z) => [X / FT + 20, -Z / FT];
export const ATLAS = 2048;

// [metres per texture repeat, light map spacing in feet, baked surface colour (linear)]
export const MAT = {
  paint: [.6, .24, [.67, .685, .665]], ceiling: [.6, .3, [.80, .80, .79]], trim: [1, .3, [.80, .80, .79]], extrim: [1, .5, [.80, .79, .76]],
  siding: [.6, .5, [.76, .75, .71]], shingle: [1.14, 1.2, [.045, .046, .054]], plank: [3.1, .22, [.47, .45, .42], 1], tile: [1.22, .24, [.78, .78, .78]], marble: [1.22, .24, [.78, .78, .78]],
  hex: [.65, .24, [.7, .7, .7]], mosaic: [.3, .3, [.2, .22, .23]], stone: [.55, .5, [.10, .10, .105]], concrete: [2.4, .5, [.50, .48, .44]], garagefloor: [2.4, .3, [.42, .41, .39]], asphalt: [3, 3, [.11, .11, .11]],
  grass: [1.7, 1.2, [.10, .115, .045]], mulch: [1.5, .8, [.055, .034, .024]], fence: [1.05, .6, [.34, .24, .14], 1], cabinet: [1, .24, [.80, .80, .78]], quartz: [1, .24, [.78, .77, .75]],
  porcelain: [1, .24, [.85, .85, .84]], steel: [1, .3, [.35, .35, .36]], chrome: [1, .4, [.6, .6, .6]], metal: [1, .5, [.35, .36, .36]], black: [1, .4, [.02, .02, .022]], blackgloss: [1, .4, [.015, .015, .015]], bronze: [1, .4, [.03, .025, .022]],
  walnut: [1, .4, [.05, .028, .019]], frontdoor: [1, .4, [.009, .010, .017]], garagedoor: [1, .4, [.78, .77, .74]], vinyl: [1, .4, [.82, .82, .81]], mirror: [1, .6, [.8, .82, .82]], wire: [1, .5, [.8, .8, .8]], grille: [1, .4, [.75, .75, .75]],
  lampglass: [1, .5, [.8, .75, .65]], filament: [1, 1, [.8, .7, .5]], glass: [1, 0, null], clearglass: [1, 0, null], tintglass: [1, 0, null], screen: [1, 0, null], darkglass: [1, .6, [.04, .045, .05]],
  // the airport
  terrazzo: [1.7, .35, [.56, .55, .54]], carpet: [1.3, .4, [.05, .062, .095]], ceiltile: [3.66, .5, [.72, .72, .70]], oak: [3.1, .5, [.40, .24, .125], 1], seat: [.6, .5, [.022, .023, .026]], panel: [2, .7, [.62, .63, .63]], mullion: [1, .7, [.085, .09, .095]], apron: [5, 7, [.31, .305, .29]],
  yellowline: [1, 9, [.58, .40, .03]], whiteline: [1, 9, [.7, .7, .68]], redline: [1, 9, [.45, .03, .02]], rubber: [1, .5, [.022, .022, .024]], laminate: [1, .35, [.52, .53, .54]], navy: [1, .4, [.022, .05, .11]], tray: [1, .5, [.2, .21, .23]], lightpanel: [1, .8, [.8, .8, .8]], orange: [1, .8, [.62, .16, .02]],
  pine: [3.1, .5, [.50, .39, .27], 1], moss: [1.3, .4, [.06, .10, .062]], brand: [1, .5, [.012, .15, .062]], sea: [.6, .24, [.30, .43, .52]],
  // the bridges: old green steel, wooden poles, broken concrete
  girder: [.9, .9, [.085, .125, .10]], timber: [1.05, .9, [.17, .145, .115], 1], galv: [.6, .6, [.36, .375, .38]], rubble: [2.4, 1, [.36, .345, .32]],
  // inside the plane: moulded plastic
  cabin: [1, .6, [.66, .655, .64]],
  jet: [1, 3, [.72, .73, .74]], american: [1, 3, [.6, .61, .63]], delta: [1, 3, [.7, .7, .71]], united: [1, 3, [.7, .7, .71]],
};
const FACES = { 'x-': 1, 'x+': 1, 'y-': 1, 'y+': 1, d: 1, u: 1 };

export class Kit {
  constructor(zone = zoneAt) {
    this.zoneAt = zone; this.eps = zone === zoneAt ? 0 : 1e-6; this.phys = new Physics(); this.parts = new Map(); this.charts = []; this.doors = []; this.fans = []; this.lamps = []; this.pads = [];
    this.group = 'static'; this.swap = {}; this.stack = []; this.o = [0, 0, 1, 0, 0]; this.rot = 0; this.seed = 5;
  }
  rnd() { return (this.seed = (this.seed * 16807) % 2147483647) / 2147483647; }

  // ---- local frames: (u, v, h) with u along `angle`, v to its left ----
  push(x, y, angle = 0, h = 0) { this.stack.push(this.o); const [ox, oy, c, s, oh] = this.o, C = Math.cos(angle), S = Math.sin(angle); this.o = [ox + x * c - y * s, oy + x * s + y * c, c * C - s * S, s * C + c * S, oh + h]; return this; }
  tilt(x, y, h, a) { this.push(x, y, 0, h); this.o = [...this.o, Math.cos(a), Math.sin(a)]; return this; } // leans back about the u axis; undo with pop
  pop() { this.o = this.stack.pop(); return this; }
  T(p, o = this.o) { const [ox, oy, c, s, oh, tc, ts] = o; if (tc !== undefined) p = [p[0], p[1] * tc - p[2] * ts, p[1] * ts + p[2] * tc]; return [ox + p[0] * c - p[1] * s, oy + p[0] * s + p[1] * c, p[2] + oh]; }

  part(mat, zone) { const id = this.group + '|' + zone + '|' + mat; let d = this.parts.get(id); if (!d) this.parts.set(id, d = { group: this.group, zone, mat, p: [], n: [], u: [], c: [], l: [], i: [] }); return d; }
  zone(c, n) { return this.group !== 'static' ? 'door' : this.zoneAt(c[0] + n[0] * .35, c[1] + n[1] * .35, c[2] + n[2] * .2); }

  // A light map patch covering the rectangle A, A+U, A+V (already in plan space).
  chart(A, U, V, N, den) {
    const lu = Math.hypot(...U), lv = Math.hypot(...V), c = { A, U, V, N, iu: 1 / (lu * lu || 1), iv: 1 / (lv * lv || 1), nx: Math.max(2, Math.min(500, Math.ceil(lu / den - this.eps) + 1)), ny: Math.max(2, Math.min(500, Math.ceil(lv / den - this.eps) + 1)), off: .06 };
    this.charts.push(c); return c;
  }
  static st(c, p) { if (c.fn) return p; const d = [p[0] - c.A[0], p[1] - c.A[1], p[2] - c.A[2]], k = (a, i) => Math.max(0, Math.min(1, (d[0] * a[0] + d[1] * a[1] + d[2] * a[2]) * i)); return [k(c.U, c.iu), k(c.V, c.iv)]; }

  // Flat polygon, corners counter-clockwise from the front, in local coordinates.
  // o.chart: share another surface's light patch; o.col: per-corner or single tint; o.uv: explicit texture coordinates (metres)
  poly(mat, pts, o = {}) {
    mat = this.swap[mat] || mat; // `swap` paints a whole building in another finish
    const P = o.raw ? pts : pts.map(p => this.T(p)), a = P[0], b = P[1], c = P[2], e1 = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], e2 = [c[0] - a[0], c[1] - a[1], c[2] - a[2]];
    let n = [e1[1] * e2[2] - e1[2] * e2[1], e1[2] * e2[0] - e1[0] * e2[2], e1[0] * e2[1] - e1[1] * e2[0]]; const L = Math.hypot(...n); if (L < 1e-9) return; n = n.map(v => v / L);
    const m = MAT[mat]; let t, s; if (Math.abs(n[2]) > .999) { t = [1, 0, 0]; s = [0, 1, 0]; } else { const q = Math.hypot(n[0], n[1]); t = [-n[1] / q, n[0] / q, 0]; s = [n[1] * t[2] - n[2] * t[1], n[2] * t[0] - n[0] * t[2], n[0] * t[1] - n[1] * t[0]]; }
    if (m[3]) [t, s] = [s, t];
    const k = FT / m[0], cen = P.reduce((q, p) => [q[0] + p[0] / P.length, q[1] + p[1] / P.length, q[2] + p[2] / P.length], [0, 0, 0]);
    let ch = o.chart; if (!ch && m[1]) { // bounding rectangle in the polygon's own plane
      let u = e1, l = Math.hypot(...u); u = u.map(v => v / l); const v = [n[1] * u[2] - n[2] * u[1], n[2] * u[0] - n[0] * u[2], n[0] * u[1] - n[1] * u[0]]; let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9;
      for (const p of P) { const d = [p[0] - a[0], p[1] - a[1], p[2] - a[2]], q = d[0] * u[0] + d[1] * u[1] + d[2] * u[2], r = d[0] * v[0] + d[1] * v[1] + d[2] * v[2]; x0 = Math.min(x0, q); x1 = Math.max(x1, q); y0 = Math.min(y0, r); y1 = Math.max(y1, r); }
      ch = this.chart([0, 1, 2].map(i => a[i] + u[i] * x0 + v[i] * y0), u.map(q => q * (x1 - x0)), v.map(q => q * (y1 - y0)), n, o.den || m[1]); }
    const d = this.part(mat, o.zone || this.zone(cen, n)), base = d.p.length / 3, off = o.shift || [0, 0];
    P.forEach((p, i) => { d.p.push(...toWorld(...p)); const q = o.nor ? o.nor[i] : n; d.n.push(q[0], q[2], -q[1]); const w = o.uv ? [o.uv[i][0] / m[0], o.uv[i][1] / m[0]] : [(p[0] * t[0] + p[1] * t[1] + p[2] * t[2]) * k + off[0], (p[0] * s[0] + p[1] * s[1] + p[2] * s[2]) * k + off[1]]; d.u.push(...w);
      const g = o.col ? (Array.isArray(o.col[0]) ? o.col[i] : o.col) : [1, 1, 1]; d.c.push(...g); d.l.push(ch || null, ...(ch ? Kit.st(ch, p) : [0, 0])); });
    for (let i = 2; i < P.length; i++) d.i.push(base, base + i - 1, base + i);
    return ch;
  }
  // Axis aligned box in the local frame. o.skip lists hidden faces, e.g. 'd y-'.
  box(mat, x0, x1, y0, y1, h0, h1, o = {}) {
    if (x1 - x0 < 1e-5 || y1 - y0 < 1e-5 || h1 - h0 < 1e-5) return; const s = o.skip ? o.skip.split(' ') : [], f = k => FACES[k] && !s.includes(k), q = (...p) => this.poly(mat, p, o);
    if (f('y-')) q([x0, y0, h0], [x1, y0, h0], [x1, y0, h1], [x0, y0, h1]); if (f('y+')) q([x1, y1, h0], [x0, y1, h0], [x0, y1, h1], [x1, y1, h1]);
    if (f('x-')) q([x0, y1, h0], [x0, y0, h0], [x0, y0, h1], [x0, y1, h1]); if (f('x+')) q([x1, y0, h0], [x1, y1, h0], [x1, y1, h1], [x1, y0, h1]);
    if (f('u')) q([x0, y0, h1], [x1, y0, h1], [x1, y1, h1], [x0, y1, h1]); if (f('d')) q([x0, y1, h0], [x1, y1, h0], [x1, y0, h0], [x0, y0, h0]);
    if (o.solid) this.solid(x0, x1, y0, y1, h0, h1);
  }
  // Box with small rounded edges, which catch the light like real manufactured parts.
  rbox(mat, x0, x1, y0, y1, h0, h1, r = .03, o = {}) {
    const X = [x0, x1], Y = [y0, y1], Z = [h0, h1], lo = [x0, y0, h0], hi = [x1, y1, h1], s = o.skip ? o.skip.split(' ') : [], ch = {}, r3 = [Math.min(r, (x1 - x0) / 2.01), Math.min(r, (y1 - y0) / 2.01), Math.min(r, (h1 - h0) / 2.01)];
    const pt = (ax, sg, a, b) => { const p = [0, 0, 0], A = (ax + 1) % 3, B = (ax + 2) % 3; p[ax] = sg ? hi[ax] : lo[ax]; p[A] = a ? hi[A] - r3[A] : lo[A] + r3[A]; p[B] = b ? hi[B] - r3[B] : lo[B] + r3[B]; return p; };
    const nm = (ax, sg) => { const n = [0, 0, 0]; n[ax] = sg ? 1 : -1; const [, , c, q, , tc, ts] = this.o; if (tc !== undefined) [n[1], n[2]] = [n[1] * tc - n[2] * ts, n[1] * ts + n[2] * tc]; return [n[0] * c - n[1] * q, n[0] * q + n[1] * c, n[2]]; }, key = ['x', 'y', 'h'], hid = (ax, sg) => s.includes(ax === 2 ? (sg ? 'u' : 'd') : key[ax] + (sg ? '+' : '-'));
    for (let ax = 0; ax < 3; ax++) for (let sg = 0; sg < 2; sg++) if (!hid(ax, sg)) { const q = sg ? [pt(ax, 1, 0, 0), pt(ax, 1, 1, 0), pt(ax, 1, 1, 1), pt(ax, 1, 0, 1)] : [pt(ax, 0, 0, 0), pt(ax, 0, 0, 1), pt(ax, 0, 1, 1), pt(ax, 0, 1, 0)]; ch[ax * 2 + sg] = this.poly(mat, q, { ...o, solid: 0 }); }
    for (let ax = 0; ax < 3; ax++) { const A = (ax + 1) % 3, B = (ax + 2) % 3; for (const sa of [0, 1]) for (const sb of [0, 1]) { // edge running along ax between face A/sa and face B/sb
      const cA = ch[A * 2 + sa], cB = ch[B * 2 + sb]; if (!cA && !cB) continue; const p = (e, face) => { const v = [0, 0, 0]; v[ax] = e ? hi[ax] - r3[ax] : lo[ax] + r3[ax]; v[A] = face === 'A' ? (sa ? hi[A] : lo[A]) : (sa ? hi[A] - r3[A] : lo[A] + r3[A]); v[B] = face === 'B' ? (sb ? hi[B] : lo[B]) : (sb ? hi[B] - r3[B] : lo[B] + r3[B]); return v; };
      let q = [p(0, 'A'), p(1, 'A'), p(1, 'B'), p(0, 'B')], nn = [nm(A, sa), nm(A, sa), nm(B, sb), nm(B, sb)]; if (sa === sb) { q.reverse(); nn.reverse(); } this.poly(mat, q, { ...o, solid: 0, nor: nn, chart: cA || cB }); } }
    for (const a of [0, 1]) for (const b of [0, 1]) for (const c of [0, 1]) { const cc = ch[a] || ch[2 + b] || ch[4 + c]; if (!cc) continue; const e = [a, b, c], base = [0, 1, 2].map(i => e[i] ? hi[i] - r3[i] : lo[i] + r3[i]), v = [0, 1, 2].map(i => { const p = base.slice(); p[i] = e[i] ? hi[i] : lo[i]; return p; }), nn = [0, 1, 2].map(i => nm(i, e[i])); if ((a + b + c) % 2 === 0) { v.reverse(); nn.reverse(); } this.poly(mat, v, { ...o, solid: 0, nor: nn, chart: cc }); }
    if (o.solid) this.solid(x0, x1, y0, y1, h0, h1); void X; void Y; void Z;
  }
  // Curved surface f(s, t) -> [u, v, h]; s runs around, t runs along; the outside is on the ds x dt side.
  surf(mat, nu, nv, f, o = {}) {
    mat = this.swap[mat] || mat;
    const m = MAT[mat], at = this.o, F = (s, t) => this.T(f(s, t), at), nrm = (s, t) => { const e = 1e-3, t0 = Math.max(e * 2, Math.min(1 - e * 2, t)), a = F(s - e, t0), b = F(s + e, t0), c = F(s, t0 - e), d = F(s, t0 + e), p = b.map((v, i) => v - a[i]), q = d.map((v, i) => v - c[i]); let n = [p[1] * q[2] - p[2] * q[1], p[2] * q[0] - p[0] * q[2], p[0] * q[1] - p[1] * q[0]]; const l = Math.hypot(...n) || 1; return n.map(v => v / l * (o.flip ? -1 : 1)); };
    let ch = null; if (m[1]) { const gx = o.gx || Math.max(3, Math.min(9, nu + 1)), gy = o.gy || Math.max(2, Math.min(6, nv + 1)); ch = { fn: (s, t) => [F(s, t), nrm(s, t)], nx: gx, ny: gy, off: o.off || .03, ins: o.ins || .03 }; this.charts.push(ch); }
    const cen = F(.25, .5), c2 = F(.75, .5), d = this.part(mat, o.zone || this.zone(cen.map((v, i) => (v + c2[i]) / 2), [0, 0, 0])), base = d.p.length / 3, col = o.col || [1, 1, 1];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const s = i / nu, t = j / nv, p = F(s, t), n = nrm(s, t); d.p.push(...toWorld(...p)); d.n.push(n[0], n[2], -n[1]); d.u.push(s * (o.ru || 1), (o.v0 || 0) + t * (o.rv || 1)); d.c.push(...col); d.l.push(ch, s, t); }
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, e = c + 1; o.flip ? d.i.push(a, c, b, b, c, e) : d.i.push(a, b, e, a, e, c); }
  }
  // Straight round bar or disc stack from a to b.
  cyl(mat, a, b, r0, r1 = r0, seg = 12, o = {}) {
    const d = b.map((v, i) => v - a[i]), L = Math.hypot(...d), w = d.map(v => v / L), h = Math.abs(w[2]) < .9 ? [0, 0, 1] : [1, 0, 0]; let u = [h[1] * w[2] - h[2] * w[1], h[2] * w[0] - h[0] * w[2], h[0] * w[1] - h[1] * w[0]]; const l = Math.hypot(...u); u = u.map(v => v / l); const v = [w[1] * u[2] - w[2] * u[1], w[2] * u[0] - w[0] * u[2], w[0] * u[1] - w[1] * u[0]];
    const ring = (s, r, k) => { const A = s * Math.PI * 2, c = Math.cos(A) * r, q = Math.sin(A) * r; return [0, 1, 2].map(i => a[i] + d[i] * k + u[i] * c + v[i] * q); };
    this.surf(mat, seg, 1, (s, t) => ring(s, r0 + (r1 - r0) * t, t), o);
    const cap = (r, k, rev) => { const p = []; for (let i = 0; i < seg; i++) p.push(ring(i / seg, r, k)); if (rev) p.reverse(); this.poly(mat, p, { ...o, den: 9 }); }; if (!o.open) { if (r1 > .001) cap(r1, 1, false); if (r0 > .001) cap(r0, 0, true); }
  }
  ball(mat, c, r, o = {}) { const [a, b, h] = Array.isArray(r) ? r : [r, r, r], t0 = o.t0 ?? 0, t1 = o.t1 ?? 1, seg = o.seg || 14; this.surf(mat, seg, Math.max(4, Math.round(seg * .6 * (t1 - t0) + 2)), (s, t) => { const A = s * Math.PI * 2, B = (t0 + (t1 - t0) * t - .5) * Math.PI, q = Math.cos(B); return [c[0] + Math.cos(A) * q * a, c[1] + Math.sin(A) * q * b, c[2] + Math.sin(B) * h]; }, o); }
  // Profile [[radius, height], ...] spun around a vertical axis; each segment keeps a crisp edge unless o.smooth.
  lathe(mat, c, prof, o = {}) {
    const seg = o.seg || 18, [ex, ey] = o.oval || [1, 1], at = (s, r, h) => [c[0] + Math.cos(s * 6.2831853) * r * ex, c[1] + Math.sin(s * 6.2831853) * r * ey, c[2] + h];
    if (o.smooth) { const n = prof.length - 1, C = (t) => { const x = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(x), f = x - i, g = k => prof[Math.max(0, Math.min(n, k))], q = j => { const a = g(i - 1)[j], b = g(i)[j], d = g(i + 1)[j], e = g(i + 2)[j]; return .5 * (2 * b + (d - a) * f + (2 * a - 5 * b + 4 * d - e) * f * f + (3 * b - a - 3 * d + e) * f * f * f); }; return [Math.max(0, q(0)), q(1)]; }; this.surf(mat, seg, n * 3, (s, t) => at(s, ...C(t)), { gy: Math.min(8, n * 2), ...o }); }
    else for (let i = 1; i < prof.length; i++) { const [r0, h0] = prof[i - 1], [r1, h1] = prof[i]; this.surf(mat, seg, 1, (s, t) => at(s, r0 + (r1 - r0) * t, h0 + (h1 - h0) * t), o); }
  }
  // Round tube through points (smoothed).
  tube(mat, pts, r, o = {}) {
    const n = pts.length - 1, at = t => { const x = Math.min(n - 1e-6, Math.max(0, t * n)), i = Math.floor(x), f = x - i, g = k => pts[Math.max(0, Math.min(n, k))]; if (o.straight) return g(i).map((v, j) => v + (g(i + 1)[j] - v) * f); return [0, 1, 2].map(j => { const a = g(i - 1)[j], b = g(i)[j], c = g(i + 1)[j], d = g(i + 2)[j]; return .5 * (2 * b + (c - a) * f + (2 * a - 5 * b + 4 * c - d) * f * f + (3 * b - a - 3 * c + d) * f * f * f); }); };
    const ref = o.ref || [.31, .17, .93], fr = t => { const e = 1e-3, a = at(Math.max(0, t - e)), b = at(Math.min(1, t + e)), w = b.map((v, i) => v - a[i]), L = Math.hypot(...w) || 1, d = w.map(v => v / L); let u = [ref[1] * d[2] - ref[2] * d[1], ref[2] * d[0] - ref[0] * d[2], ref[0] * d[1] - ref[1] * d[0]]; const l = Math.hypot(...u) || 1; u = u.map(v => v / l); return [u, [d[1] * u[2] - d[2] * u[1], d[2] * u[0] - d[0] * u[2], d[0] * u[1] - d[1] * u[0]]]; };
    const R = typeof r === 'function' ? r : () => r; this.surf(mat, o.seg || 8, o.nv || n * (o.straight ? 1 : 5), (s, t) => { const p = at(t), [u, v] = fr(t), A = s * 6.2831853, c = Math.cos(A) * R(t), q = Math.sin(A) * R(t); return p.map((x, i) => x + u[i] * c + v[i] * q); }, { gx: 4, gy: Math.min(8, n + 2), ...o });
    if (!o.open) for (const e of [0, 1]) { const p = [], [u, v] = fr(e), c = at(e); for (let i = 0; i < 8; i++) { const A = i / 8 * 6.2831853; p.push(c.map((x, j) => x + (u[j] * Math.cos(A) + v[j] * Math.sin(A)) * R(e))); } if (!e) p.reverse(); this.poly(mat, p, { ...o, den: 9 }); }
  }
  // Panelled face on the plane v = y, looking along `dir` (+1: faces +v). panels: [[u0,u1,h0,h1], ...]
  panels(mat, x0, x1, h0, h1, y, dir, panels, depth = .035, bevel = .05, o = {}) {
    const P = (u, h, d = 0) => [u, y - dir * d, h], q = (a, b, c, d, e) => this.poly(mat, dir < 0 ? [a, b, c, d] : [b, a, d, c], e); // corners given left-to-right as seen from -v
    const A = this.T(dir < 0 ? [x0, y, h0] : [x1, y, h0]), B = this.T(dir < 0 ? [x1, y, h0] : [x0, y, h0]), C = this.T(dir < 0 ? [x0, y, h1] : [x1, y, h1]), n0 = this.T([0, 0, 0]), n1 = this.T([0, dir, 0]);
    const ch = o.chart || this.chart(A, B.map((v, i) => v - A[i]), C.map((v, i) => v - A[i]), n1.map((v, i) => v - n0[i]), o.den || MAT[mat][1]), e = { ...o, chart: ch };
    const xs = [...new Set([x0, x1, ...panels.flatMap(p => [p[0], p[1]])])].sort((a, b) => a - b), hs = [...new Set([h0, h1, ...panels.flatMap(p => [p[2], p[3]])])].sort((a, b) => a - b);
    for (let i = 1; i < xs.length; i++) for (let j = 1; j < hs.length; j++) { const a = xs[i - 1], b = xs[i], c = hs[j - 1], d = hs[j], cx = (a + b) / 2, ch2 = (c + d) / 2; if (panels.some(p => cx > p[0] && cx < p[1] && ch2 > p[2] && ch2 < p[3])) continue; q(P(a, c), P(b, c), P(b, d), P(a, d), e); }
    for (const [a, b, c, d] of panels) { const w = Math.max(bevel, .002), i = [a + w, b - w, c + w, d - w], dk = { ...e, col: [.86, .86, .86] }; q(P(i[0], i[2], depth), P(i[1], i[2], depth), P(i[1], i[3], depth), P(i[0], i[3], depth), e);
      q(P(a, c), P(b, c), P(i[1], i[2], depth), P(i[0], i[2], depth), e); q(P(i[0], i[3], depth), P(i[1], i[3], depth), P(b, d), P(a, d), { ...e, col: [.7, .7, .7] }); q(P(a, c), P(i[0], i[2], depth), P(i[0], i[3], depth), P(a, d), dk); q(P(i[1], i[2], depth), P(b, c), P(b, d), P(i[1], i[3], depth), dk); }
    return ch;
  }

  // ---- collisions ----
  solid(x0, x1, y0, y1, h0, h1) { const [X, , Z] = toWorld(...this.T([(x0 + x1) / 2, (y0 + y1) / 2, 0])), oh = this.o[4]; return this.phys.addBox(X, Z, (x1 - x0) / 2 * FT, (y1 - y0) / 2 * FT, Math.atan2(this.o[3], this.o[2]), (h0 + oh) * FT, (h1 + oh) * FT); }
  floor(x0, x1, y0, y1, h) { const A = toWorld(x0, y0), B = toWorld(x1, y1); this.phys.addFloor(A[0], B[0], B[2], A[2], h * FT); }

  // Pack every chart into the light map and turn (chart, s, t) into texture coordinates.
  finish() {
    const list = this.charts.map((c, i) => { c.flip = c.ny > c.nx; c.w = c.flip ? c.ny : c.nx; c.h = c.flip ? c.nx : c.ny; c.id = i; return c; }).sort((a, b) => b.h - a.h || b.w - a.w || a.id - b.id);
    let x = 0, y = 0, row = 0; for (const c of list) { if (x + c.w > ATLAS) { x = 0; y += row; row = 0; } c.x = x; c.y = y; x += c.w; row = Math.max(row, c.h); } this.atlasH = Math.ceil((y + row) / 4) * 4;
    for (const d of this.parts.values()) { const l = new Float32Array(d.l.length / 3 * 2); for (let i = 0, j = 0; i < d.l.length; i += 3, j += 2) { const c = d.l[i]; if (!c) continue; const s = d.l[i + 1], t = d.l[i + 2], a = c.flip ? t : s, b = c.flip ? s : t; l[j] = (c.x + .5 + a * (c.w - 1)) / ATLAS; l[j + 1] = (c.y + .5 + b * (c.h - 1)) / this.atlasH; } d.l = l; }
    let h = 7; for (const c of list) h = (Math.imul(h, 31) + c.w * 911 + c.h * 7 + c.x) | 0; this.hash = (h >>> 0).toString(36) + '-' + this.charts.length; return this;
  }
}
void W;
