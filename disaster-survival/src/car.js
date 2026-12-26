// The car: one smooth body made of rings, with windows, seams, lights and trim drawn onto it, plus wheels, seats and a
// tailgate that opens. Sizes in metres, taken from photos. s runs from the nose (0) to the tail (5.1), y is height, x is sideways.
import { THREE, A, U, SKYFN, lightAt } from './render.js';
import { toWorld, toPlan } from './kit.js';
import { Prop, rbox, tube, lathe, print } from './props.js';
import { CAR, blockCar, midOf } from './leaving.js';

const PI = Math.PI, clamp = (v, a, b) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, ease = t => t * t * (3 - 2 * t), smooth = (a, b, v) => ease(clamp((v - a) / (b - a), 0, 1));
const curve = P => v => { let i = 0; while (i < P.length - 2 && v > P[i + 1][0]) i++; const [a, b] = [P[i], P[i + 1]], h = b[0] - a[0], t = clamp((v - a[0]) / h, 0, 1), m = k => { const p = P[Math.max(0, k - 1)], q = P[Math.min(P.length - 1, k + 1)]; return (q[1] - p[1]) / (q[0] - p[0]) * h; }, t2 = t * t, t3 = t2 * t; return a[1] * (2 * t3 - 3 * t2 + 1) + m(i) * (t3 - 2 * t2 + t) + b[1] * (3 * t2 - 2 * t3) + m(i + 1) * (t3 - t2); };
const LEN = 5.1, HALF = LEN / 2, AXLE = [.93, 4.005], HUB = .4325, BELT = 1.31, TOP = 1.8;
const width = curve([[.3, .9], [.36, .955], [.46, .985], [.62, .99], [.82, 1], [1, .996], [1.14, .982], [1.24, .966], [1.33, .95]]), front = curve([[.3, .2], [.4, .1], [.52, .035], [.64, .012], [.8, 0], [.96, .012], [1.05, .035], [1.15, .07]]), rear = curve([[.3, 4.88], [.42, 5], [.5, 5.085], [.64, 5.1], [.7, 5.07], [.9, 5.06], [1.1, 5.045], [1.2, 5.03], [1.33, 5]]);
const cabW = curve([[1.3, .918], [1.5, .888], [1.68, .842], [1.8, .8]]), cabF = curve([[1.3, 1.34], [1.55, 1.68], [1.8, 2.08]]), cabR = curve([[1.3, 4.985], [1.5, 4.93], [1.68, 4.84], [1.8, 4.75]]), hood = curve([[0, 1.06], [.12, 1.095], [.35, 1.165], [.75, 1.235], [1.15, 1.28], [1.5, BELT], [5.2, BELT]]);
const deck = (x, s) => hood(s) - .05 * smooth(1.5, .9, s) * (x / .95) ** 2, foot = s => .34 + .13 * smooth(4.35, 5.05, s) + .02 * smooth(.6, 0, s);

// ---------- half an outline seen from above, from the middle of the nose round to the middle of the tail ----------
const nF = 9, nC = 12, nS = 46, FLAT = .65, BACK = .72, bez = (a, b, c, d, t) => { const u = 1 - t; return a * u * u * u + 3 * b * u * u * t + 3 * c * u * t * t + d * t * t * t; };
const LOW = (y, q = 0) => ({ f: front(y) + q, r: rear(y) - q, w: width(y) - q, bf: .05, cz: .47, br: .03, rz: .3 }), CAB = (y, q = 0) => ({ f: cabF(y) + q, r: cabR(y) - q, w: cabW(y) - q, bf: .12, cz: .38, br: .045, rz: .22 });
const COUNT = nF + nC + nS + nC + nF + 1;
function spot(i, o) { // point i of the outline: [x, s, how far along the unrolled drawing]
  const end = (t, sgn, at, flat, bow, cz) => { const w = o.w, tx = w - flat, sl = 2 * bow / flat; return [bez(flat, flat + tx * .6, w, w, t), at + sgn * bez(bow, bow + tx * .6 * sl, cz - (cz - bow) * .6, cz, t)]; };
  if (i <= nF) { const x = i / nF * FLAT; return [x, o.f + o.bf * (x / FLAT) ** 2, x]; } i -= nF;
  if (i <= nC) { const t = i / nC, [x, s] = end(t, 1, o.f, FLAT, o.bf, o.cz); return [x, s, mix(FLAT, 1 + o.f + o.cz, t)]; } i -= nC;
  if (i <= nS) { const s = mix(o.f + o.cz, o.r - o.rz, i / nS); return [o.w, s, 1 + s]; } i -= nS;
  if (i <= nC) { const t = 1 - i / nC, [x, s] = end(t, -1, o.r, BACK, o.br, o.rz); return [x, s, mix(1 + LEN + 1 - BACK, 1 + o.r - o.rz, t)]; } i -= nC;
  const x = (1 - i / nF) * BACK; return [x, o.r - o.br * (x / BACK) ** 2, 2 + LEN - x];
}
function sideX(s, y) { const o = LOW(y); if (s >= o.f + o.cz) return o.w; let a = nF, b = nF + nC; for (let k = 0; k < 16; k++) { const m = (a + b) / 2; if (spot(m, o)[1] < s) a = m; else b = m; } return spot(a, o)[0]; }

// ---------- the drawing: colour, finish and relief of the unrolled sides (top half) and of hood and roof (bottom half) ----------
const TW = 4096, TH = 2048, PX = TW / (2 + LEN), YT = 1.975, side = (u, y) => [u * PX, (YT - y) * PX], above = (s, x) => [s * PX, 1032 + Math.abs(x) * PX], PAINT = '#234f7b';
function artwork(low) {
  const k = low ? .5 : 1, [C, F, H] = [0, 1, 2].map(() => { const c = document.createElement('canvas'); c.width = TW * k; c.height = TH * k; const g = c.getContext('2d', { willReadFrequently: true }); g.scale(k, k); g.lineJoin = g.lineCap = 'round'; return g; });
  // look: c colour, r roughness, p paint, g glass (.5 dark, 1 clear), h relief (.5 is flush), e glows, a shade in gaps
  const all = (o, fn) => { const n = v => Math.round(v * 255); if (o.c) { C.fillStyle = C.strokeStyle = o.c; fn(C); } if (o.r !== undefined) { F.fillStyle = F.strokeStyle = `rgb(${n(o.r)},${n(o.p || 0)},${n(o.g || 0)})`; fn(F); } if (o.h !== undefined) { H.fillStyle = H.strokeStyle = `rgb(${n(o.h)},${n(o.e || 0)},${n(o.a ?? 1)})`; fn(H); } };
  const path = (pts, r = 0, map = side, open = false) => { const q = pts.map(p => map(...p)), p = new Path2D(), n = q.length, m = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; if (open) { p.moveTo(...q[0]); for (let i = 1; i < n - 1; i++) r ? p.arcTo(...q[i], ...q[i + 1], r * PX) : p.lineTo(...q[i]); p.lineTo(...q[n - 1]); return p; } p.moveTo(...m(q[n - 1], q[0])); for (let i = 0; i < n; i++) p.arcTo(...q[i], ...m(q[i], q[(i + 1) % n]), r * PX), p.lineTo(...m(q[i], q[(i + 1) % n])); p.closePath(); return p; };
  const area = (o, pts, r, map) => { const p = path(pts, r, map); all(o, g => g.fill(p)); }, line = (o, pts, w, r = .05, map = side) => { const p = path(pts, r, map, true); all(o, g => { g.lineWidth = w * PX; g.stroke(p); }); }, box = (u0, u1, y0, y1) => [[u0, y0], [u0, y1], [u1, y1], [u1, y0]];
  const S = s => 1 + s, B = x => 2 + LEN - x, E = 2 + LEN + .1;
  const paint = { c: PAINT, r: .3, p: 1, h: .5 }, plastic = { c: '#26282a', r: .72, h: .56 }, gloss = { c: '#08090a', r: .06, h: .5 }, dark = { c: '#050506', r: .06, g: .5, h: .47 }, clear = { c: '#050606', r: .04, g: 1, h: .47 }, seam = { c: '#04070b', r: .8, h: .12, a: .25 }, bright = { c: '#b9bec4', r: .28, h: .6 };
  all(paint, g => g.fillRect(0, 0, TW, TH));
  // seams of doors, fender and hood; door handles; charge flap
  line(seam, [[S(1.705), BELT], [S(1.67), 1.1], [S(1.6), .78], [S(1.56), .3]], .0055, .2); line(seam, [[S(2.725), BELT], [S(2.715), .9], [S(2.7), .3]], .0055, .2); line(seam, [[S(3.6), BELT], [S(3.57), 1.13], [S(3.47), .98], [S(3.425), .8], [S(3.41), .3]], .0055, .16);
  line(seam, [[S(.33), .985], [S(.43), 1.03], [S(.56), 1.1], [S(.7), 1.25]], .0055, .1); for (const s of [2.47, 3.3]) { area({ ...paint, h: .7 }, box(S(s), S(s + .17), 1.125, 1.158), .014); const p = path(box(S(s - .004), S(s + .174), 1.121, 1.162), .017); all(seam, g => { g.lineWidth = 2.4; g.stroke(p); }); }
  // black plastic along the sills, around the wheels and on both bumpers
  area(plastic, [[S(1.2), .2], [S(1.2), .5], [S(3.7), .53], [S(3.7), .2]], 0); for (const a of AXLE) { const [x, y] = side(S(a), .45); all(plastic, g => { g.beginPath(); g.arc(x, y, .565 * PX, 0, 7); g.fill(); }); }
  area(plastic, [[S(4.3), .2], [S(4.3), .6], [S(4.62), .645], [E, .665], [E, .2]], 0); area(plastic, [[-.1, .2], [-.1, .625], [S(.05), .625], [S(.6), .6], [S(.6), .2]], 0); line({ c: '#070708', h: .2, a: .3 }, [[S(4.55), .647], [B(.8), .668], [E, .668]], .006, .02);
  // front: light bar and round-ended headlights, grille, tow hooks, skid plate, side marker
  area({ c: '#a5abb0', r: .4, h: .4 }, box(-.2, .53, .675, .86), .05); area(paint, box(-.2, .515, .69, .85), .045); area(gloss, [[-.1, .875], [-.1, .997], [S(.36), .995], [S(.31), .9], [S(.1), .875]], .012); area({ c: '#e6ecf2', r: .2, h: .52, e: .35 }, [[-.1, .893], [-.1, .98], [S(.335), .978], [S(.295), .914], [S(.1), .893]], .01);
  area(gloss, box(.565, .745, .655, 1.045), .09); { const p = path(box(.585, .725, .675, 1.025), .07); all({ c: '#f2f6fa', r: .2, h: .6, e: .9 }, g => { g.lineWidth = 11; g.stroke(p); }); } for (const y of [.75, .85, .95]) area({ c: '#8d979f', r: .08, h: .7, e: .1 }, box(.625, .685, y - .032, y + .032), .012);
  area(gloss, [[-.1, .5], [-.1, .612], [.8, .612], [1.05, .58], [1.0, .5]], .01); for (let y = .515; y < .6; y += .02) line({ c: '#1d1f21', h: .7 }, [[-.1, y], [.55, y]], .006); for (let x = .02; x < .55; x += .04) line({ c: '#1d1f21', h: .7 }, [[x, .505], [x, .605]], .005); area({ c: '#d8dde2', r: .1, h: .55, e: .1 }, box(.66, .95, .555, .598), .008);
  area(gloss, box(.3, .56, .425, .495), .02); area(bright, box(.37, .49, .445, .475), .014); area({ c: '#7d8186', r: .42, h: .62 }, [[-.1, .3], [-.1, .415], [.5, .415], [.72, .33], [.72, .3]], .01); area({ c: '#c4580a', r: .2, h: .6, e: .15 }, [[S(.385), .8], [S(.41), .89], [S(.432), .89], [S(.405), .8]], .004);
  // rear: light bar, tailgate seams, plate recess, bumper trim and reflectors
  area(gloss, [[S(4.7), 1.105], [S(4.7), 1.21], [E, 1.218], [E, 1.098]], .012); area({ c: '#980b10', r: .14, h: .54, e: 1 }, [[S(4.715), 1.12], [S(4.715), 1.196], [B(.75), 1.2], [B(.75), 1.115]], .008); area({ c: '#a00b10', r: .14, h: .54, e: 1 }, [[B(.73), 1.128], [B(.73), 1.188], [E, 1.188], [E, 1.128]], .008); area({ c: '#4a0608', r: .14, h: .46, e: .35 }, box(S(4.72), B(.8), 1.153, 1.163), 0);
  line(seam, [[B(.74), BELT], [B(.74), .672]], .007); line(seam, [[B(.74), 1.092], [E, 1.092]], .005); area({ ...paint, h: .36, a: .8 }, box(B(.2), E, .8, .965), .02); area({ c: '#83888d', r: .4, h: .62 }, [[B(.8), .545], [B(.76), .59], [E, .59], [E, .56], [B(.68), .52]], .01); area(gloss, [[B(.66), .505], [B(.66), .545], [E, .55], [E, .47], [B(.5), .47]], .01); for (const x of [.6]) area({ c: '#a80c10', r: .12, h: .6, e: .25 }, box(B(x), B(x - .13), .485, .515), .006);
  // cabin: glossy black all round, then glass, the painted pillar and the bright line that frames the windows
  all(gloss, g => g.fillRect(0, 0, TW, (YT - BELT) * PX)); const post = (y, t) => { const o = CAB(y); return mix(FLAT, 1 + o.f + o.cz, t); };
  area(clear, [[-.2, 1.2], [-.2, 1.765], [post(1.765, .42), 1.765], [post(1.6, .4), 1.6], [post(1.45, .38), 1.45], [post(1.2, .36), 1.2]], .01); all({ c: '#050506', r: .08, g: .5 }, g => g.fillRect(0, (YT - 1.79) * PX, 1.4 * PX, .06 * PX));
  area(clear, [[S(1.83), 1.338], [S(2.36), 1.742], [S(2.665), 1.747], [S(2.665), 1.338]], .025); line(gloss, [[S(2.0), 1.3], [S(2.0), 1.5]], .02); area(dark, [[S(2.765), 1.338], [S(2.765), 1.748], [S(3.3), 1.748], [S(3.33), 1.338]], .02); area(dark, [[S(3.355), 1.338], [S(3.325), 1.748], [S(3.49), 1.748], [S(3.525), 1.338]], .02); area(paint, [[S(3.565), 1.3], [S(3.535), 1.775], [S(3.765), 1.775], [S(3.8), 1.3]], .004);
  area(dark, [[S(3.835), 1.338], [S(3.8), 1.748], [S(4.5), 1.742], [S(4.66), 1.338]], .055); line({ ...paint, h: .62 }, [[S(2.3), 1.762], [S(2.7), 1.772], [S(4.56), 1.768], [S(4.735), 1.3]], .017, .1); line(seam, [[S(3.55), 1.3], [S(3.52), 1.77]], .004); area(dark, [[B(.69), 1.355], [B(.63), 1.712], [E, 1.722], [E, 1.345]], .05);
  // hood and roof from above
  line(seam, [[.55, 1], [.85, .885], [1.5, .86], [1.78, .9]], .006, .2, above); line({ ...paint, h: .56 }, [[.25, .5], [1.3, .62]], .05, 0, above); all({ c: '#0b0c0d', r: .6, h: .3, a: .5 }, g => { g.lineWidth = .075 * PX; g.beginPath(); for (let x = 0; x <= .9; x += .05) { const o = CAB(BELT), s = x < FLAT ? o.f + o.bf * (x / FLAT) ** 2 : o.f + o.bf + (o.cz - o.bf) * ((x - FLAT) / (o.w - FLAT)) ** 2; const [a, b] = above(s - .03, x); x ? g.lineTo(a, b) : g.moveTo(a, b); } g.stroke(); });
  all(gloss, g => g.fillRect(1.98 * PX, 1024, 2.86 * PX, .87 * PX)); for (const s of [2.42, 3.5]) line({ c: '#030303', h: .3, a: .6 }, [[s, 0], [s, .7]], .008, 0, above); line({ c: '#030303', h: .35, a: .7 }, [[2.2, .72], [4.6, .72]], .006, 0, above); all({ c: '#0b0b0c', r: .9, h: .5, a: .35 }, g => g.fillRect(3700, 1900, 396, 148)); all(paint, g => g.fillRect(3300, 1900, 300, 148));
  const tex = (g, srgb) => { const t = new THREE.CanvasTexture(g.canvas); if (srgb) t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; t.wrapS = THREE.ClampToEdgeWrapping; return t; };
  // relief to a normal map (1 = 8 mm above 0)
  const w = TW * k, h = TH * k, src = H.getImageData(0, 0, w, h), d = src.data, a = new Float32Array(w * h), b = new Float32Array(w * h); for (let i = 0; i < a.length; i++) a[i] = d[i * 4] / 255; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; b[i] = (a[i] * 4 + (a[i - 1] + a[i + 1] + a[i - w] + a[i + w]) * 2 + a[i - w - 1] + a[i - w + 1] + a[i + w - 1] + a[i + w + 1]) / 16; } for (let y = 0; y < h; y++) { b[y * w] = b[y * w + 1]; b[y * w + w - 1] = b[y * w + w - 2]; }
  const c = document.createElement('canvas'); c.width = w; c.height = h; const g = c.getContext('2d'), out = g.createImageData(w, h), n = out.data, sl = 8 / (1000 / PX) * k / 2; for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x, u = (b[i - 1] - b[i + 1]) * sl, v = (b[i + w] - b[i - w]) * sl, l = Math.hypot(u, v, 1); n[i * 4] = 127.5 + 127.5 * u / l; n[i * 4 + 1] = 127.5 + 127.5 * v / l; n[i * 4 + 2] = 127.5 + 127.5 / l; n[i * 4 + 3] = 255; } for (let y = 0; y < h; y++) for (const [to, from] of [[0, 1], [w - 1, w - 2]]) for (let e = 0; e < 4; e++) n[(y * w + to) * 4 + e] = y && y < h - 1 ? n[(y * w + from) * 4 + e] : [127, 127, 255, 255][e]; for (let x = 0; x < w; x++) for (const y of [0, h - 1]) for (let e = 0; e < 4; e++) n[(y * w + x) * 4 + e] = [127, 127, 255, 255][e]; g.putImageData(out, 0, 0);
  return { colour: tex(C, true), finish: tex(F), relief: tex(H), normal: tex(g) };
}
const uvSide = (u, y) => [u * PX / TW, 1 - (YT - y) * PX / TH], uvTop = (s, x) => [s * PX / TW, 1 - (1032 + Math.abs(x) * PX) / TH], uvDark = [3900 / TW, 1 - 1975 / TH], uvPaint = [3450 / TW, 1 - 1975 / TH];

// ---------- the body: rings stacked from the underside to the roof ----------
function shell() {
  const rows = [], row = fn => { const r = []; for (let i = 0; i < COUNT; i++) r.push(fn(i)); rows.push(r); }, round = [0, .3, .6, .85, 1].map(v => v * PI / 2);
  const wall = (i, t, q = 0, up = 0) => { let y = mix(.36, 1.1, t), p; for (let k = 0; k < 4; k++) { p = spot(i, LOW(y, q)); y = mix(foot(p[1]), deck(p[0], p[1]) - .055, t); } return [p[0], y + up, p[1], ...uvSide(p[2], y + up)]; };
  for (const k of [0, .5, .9]) row(i => { const p = wall(i, 0); return [p[0] * k, .33, mix(clamp(p[2], .8, 4.3), p[2], k), ...uvDark]; }); row(i => { const p = wall(i, 0, .03); return [p[0], p[1] - .02, p[2], ...uvDark]; });
  for (let j = 0; j <= 26; j++) row(i => wall(i, j / 26)); for (const a of round.slice(1)) row(i => wall(i, 1, .055 * (1 - Math.cos(a)), .055 * Math.sin(a)));
  const lip = i => wall(i, 1, .055, .055), sill = i => { const p = spot(i, CAB(BELT)); return [p[0], deck(p[0], p[1]), p[1], p[2]]; };
  for (const k of [0, .04, .1, .18, .28, .4, .52, .64, .75, .85, .93, .98, 1]) row(i => { const a = lip(i), b = sill(i), x = mix(a[0], b[0], k), s = mix(a[2], b[2], k); return [x, k ? mix(a[1], deck(x, s), Math.min(1, k * 8)) : a[1], s, ...uvTop(s, x)]; });
  for (const t of [0, .015, .08, .2, .32, .44, .56, .68, .8, .9, 1]) row(i => { const b = sill(i), y = mix(b[1], TOP - .01, t), p = spot(i, CAB(y)); return [p[0], y, p[1], ...uvSide(p[2], y)]; });
  const edge = (i, a) => { const p = spot(i, CAB(TOP - .01, .05 * (1 - Math.cos(a)))); return [p[0], TOP - .01 + .045 * Math.sin(a), p[1], ...uvTop(p[1], p[0])]; }; for (const a of round) row(i => edge(i, a));
  for (const k of [.95, .85, .7, .5, .3, .12, 0]) row(i => { const p = edge(i, PI / 2), x = p[0] * k, s = mix(clamp(p[2], 2.7, 4.2), p[2], k); return [x, p[1] + .05 * (1 - k * k), s, ...uvTop(s, x)]; });
  const P = [], T = [], ix = [], n = COUNT * 2; for (const r of rows) for (const sgn of [1, -1]) for (const p of r) { P.push(p[0] * sgn, p[1], p[2] - HALF); T.push(p[3], p[4]); }
  for (let j = 0; j < rows.length - 1; j++) for (const o of [0, COUNT]) for (let i = 0; i < COUNT - 1; i++) { const a = j * n + o + i, b = a + n; o ? ix.push(a, a + 1, b, b, a + 1, b + 1) : ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(ix); weld(g); g.setAttribute('rest', g.attributes.position.clone()); return g;
}
function weld(g) { g.computeVertexNormals(); const P = g.attributes.position, N = g.attributes.normal, m = new Map(), id = i => `${Math.round(P.getX(i) * 4e3)},${Math.round(P.getY(i) * 4e3)},${Math.round(P.getZ(i) * 4e3)}`; for (let i = 0; i < P.count; i++) { const k = id(i), v = m.get(k) || m.set(k, new THREE.Vector3()).get(k); v.x += N.getX(i); v.y += N.getY(i); v.z += N.getZ(i); } for (const v of m.values()) v.normalize(); for (let i = 0; i < P.count; i++) { const v = m.get(id(i)); N.setXYZ(i, v.x, v.y, v.z); } return g; }

// ---------- paint and glass ----------
const HINGE = { up: [0, 1.775, 4.74 - HALF], low: [0, .69, 5.04 - HALF] };
const LOT = 12 - .5; // feet: the underside of the roof over the rental cars
function look(tex, u, part, glass, lot, road) { // part: 0 body, 1 upper gate, 2 lower gate, 3 loose painted bits
  const m = new THREE.MeshStandardMaterial({ map: tex.colour, normalMap: tex.normal, roughness: 1, metalness: 1, side: THREE.DoubleSide, envMap: A.outEnv }); m.defines = { ...m.defines, PART: part, ...(glass ? { PANE: 1 } : {}), ...(lot ? { LOT: 1 } : {}), ...(road ? { ROADWAY: 1 } : {}) };
  if (glass) Object.assign(m, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor });
  m.onBeforeCompile = s => { Object.assign(s.uniforms, U, u, { tFinish: { value: tex.finish }, tRelief: { value: tex.relief } });
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 rest; varying vec3 vRest, vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvRest = rest; vW = (modelMatrix * vec4(transformed, 1.)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
      varying vec3 vRest, vW; uniform sampler2D tFinish, tRelief; uniform vec3 six[6], sunCol, sunDir; uniform vec4 tint; uniform float glow, lights, envLevel, sunLevel, rain; ${SKYFN}
      float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      // what the paint and windows mirror: sky, house front, driveway and grass
      #ifdef ROADWAY // out on the road: wet asphalt below, sky above
      vec3 around(vec3 p, vec3 d){ if (d.y > -.02) return skyAt(d); return mix(vec3(.09) * six[4] * .318, skyAt(vec3(d.x, .03, d.z)), smoothstep(6., 45., p.y / -d.y)); }
      #elif defined(LOT) // at the airport: asphalt below, the lit roof above, sky beyond it
      vec3 around(vec3 p, vec3 d){ vec3 c = d.y > -.02 ? skyAt(d) : vec3(0.); float t = 1e4;
        if (d.y < 0.) { t = (p.y + .15) / -d.y; c = mix(vec3(.1) * six[4] * .318, skyAt(vec3(d.x, .03, d.z)), smoothstep(9., 45., t)); }
        else { t = (${(LOT * .3048).toFixed(3)} - p.y) / max(d.y, .001); vec2 h = p.xz + d.xz * t, a = h - vec2(${toWorld(-18, 0)[0].toFixed(3)}, ${toWorld(0, -50)[2].toFixed(3)}), b = vec2(${toWorld(50, 0)[0].toFixed(3)}, ${toWorld(0, -86)[2].toFixed(3)}) - h; if (min(min(a.x, a.y), min(b.x, b.y)) > 0.) { c = vec3(.62) * six[5] * .318; vec2 q = vec2(mod(h.x - ${toWorld(2, 0)[0].toFixed(3)} + 1.829, 3.658) - 1.829, mod(h.y - ${toWorld(0, -57.5)[2].toFixed(3)} + 1.6, 3.2) - 1.6); c += vec3(2.4, 2.5, 2.5) * smoothstep(.22, .16, abs(q.x)) * smoothstep(.8, .72, abs(q.y)); } }
        return c; }
      #else
      vec3 around(vec3 p, vec3 d){ float t = 1e4; vec3 c = d.y > -.02 ? skyAt(d) : vec3(0.), sun = sunCol * sunLevel * .318;
        if (d.y < 0.) { t = (p.y + .1) / -d.y; vec2 h = p.xz + d.xz * t; float drive = smoothstep(.05, -.05, abs(h.x + 2.87) - 2.5) * step(h.y, 9.7), under = smoothstep(1.35, .85, abs(h.x - ${toWorld(CAR.x, 0)[0].toFixed(3)})) * smoothstep(3.1, 2.4, abs(h.y - ${(toWorld(0, CAR.nose)[2] + HALF).toFixed(3)})); c = mix(vec3(.045, .075, .018), vec3(.4, .39, .37), drive) * (six[4] * .318 + sun * sunDir.y) * (1. - .85 * under); c = mix(c, skyAt(vec3(d.x, .03, d.z)), smoothstep(12., 60., t)); }
        if (d.z < 0.) { float k = p.z / -d.z; vec3 h = p + d * k; float g = abs(h.x + 2.88), door = step(g, 2.44) * step(h.y, 2.13); if (k < t && h.y < 2.75 + max(0., 3.35 - g) * .47 && g < 3.35) c = vec3(.72) * six[3] * .318 * mix(.86 + .14 * step(.12, fract(h.y * 5.6)), 1., door) * mix(1., .5, step(2.2, h.y) * step(h.y, 2.3)); }
        return c; }
      #endif`)
    .replace('#include <map_fragment>', `vec4 finish = texture2D(tFinish, vMapUv), relief = texture2D(tRelief, vMapUv); vec3 q = vRest + vec3(0., 0., ${HALF.toFixed(3)});
      #if PART < 3
        bool gate = abs(q.x) < .742 && q.y > .67 && q.z > 4.4 && q.y < 1.775, hi = q.y > 1.094;
        #if PART == 0
          if (gate) discard; for (int i = 0; i < 2; i++) { vec2 a = vec2(q.z - (i == 0 ? ${AXLE[0]} : ${AXLE[1]}), max(0., q.y - .45)); if (abs(q.x) > .55 && length(a) < .49) discard; }
        #elif PART == 1
          if (!gate || !hi) discard;
        #else
          if (!gate || hi) discard;
        #endif
      #endif
      #ifdef PANE
        if (finish.b < .25) discard;
      #else
        if (finish.b >= .25) discard;
      #endif
      #include <map_fragment>
      if (tint.a > .5) diffuseColor.rgb = mix(diffuseColor.rgb, tint.rgb * min(1.2, dot(diffuseColor.rgb, vec3(1.)) / .287), smoothstep(.4, .6, finish.g)); // another colour of paint
      float inner = gl_FrontFacing ? 0. : 1.; if (inner > .5) { diffuseColor.rgb = vec3(.075); finish = vec4(.85, 0., finish.b, 1.); }`)
    .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = finish.r;').replace('#include <metalnessmap_fragment>', 'float metalnessFactor = finish.g * .55;')
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      if (rain > .01 && inner < .5) { vec3 up = normalize((vec4(nonPerturbedNormal, 0.) * viewMatrix).xyz); vec2 g = (abs(up.y) > .6 ? vW.xz : vec2(vW.x + vW.z, vW.y)) * 70., id = floor(g); float a = hash(id), z = .46 * hash(id + 3.3); vec2 f = fract(g) - .5; float l = length(f); if (a < .5 * rain && l < z) normal = normalize(normal + (viewMatrix * vec4(abs(up.y) > .6 ? vec3(f.x, 0., f.y) : vec3(f.x, f.y, f.x), 0.)).xyz / z * .7 * smoothstep(1.2, .3, fwidth(g.x) + fwidth(g.y))); }`)
    .replace('#include <lights_fragment_maps>', `vec3 wn = normalize((vec4(geometryNormal, 0.) * viewMatrix).xyz), n2 = wn * wn; float low = mix(.3, 1., smoothstep(.15, .75, q.y)), ao = relief.b * mix(low, 1., clamp(wn.y, 0., 1.)) * (1. - .6 * inner);
      irradiance = (n2.x * (wn.x > 0. ? six[0] : six[1]) + n2.z * (wn.z < 0. ? six[2] : six[3]) + n2.y * (wn.y > 0. ? six[4] : six[5])) * ao;
      vec3 rv = normalize((vec4(reflect(-geometryViewDir, geometryNormal), 0.) * viewMatrix).xyz); vec3 mirror = around(vW, rv) * relief.b * (1. - inner);
      radiance += finish.g > .5 ? mix(mirror, six[4] * .318 * (.55 + .45 * rv.y), .68) * ao : getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * envLevel * ao * .6 * smoothstep(-.35, .25, rv.y);`)
    .replace('#include <opaque_fragment>', `float facing = abs(dot(normalize(vViewPosition), normal)), coat = smoothstep(.45, .2, finish.r) * (1. - inner), F = coat * (.045 + .955 * pow(1. - facing, 5.)); vec3 shine = min(mirror, vec3(12.)) * F + (inner > .5 ? vec3(0.) : reflectedLight.directSpecular * .3 * coat);
      #ifdef PANE
        float tint = finish.b > .75 ? .5 : .9; F = .05 + .95 * pow(1. - facing, 5.); outgoingLight = (inner > .5 ? vec3(0.) : min(mirror, vec3(12.)) * F * 1.5); diffuseColor.a = inner > .5 ? tint * .6 : clamp(tint + F, 0., 1.);
      #else
        outgoingLight = outgoingLight * (1. - F) + shine + diffuseColor.rgb * relief.g * lights * (1. - inner);
      #endif
      outgoingLight += glow * (.006 + .08 * pow(1. - facing, 2.)) * dot(six[0] + six[1] + six[2] + six[3] + six[4], vec3(.06)) * vec3(.35, 1., .45);
      #include <opaque_fragment>`); };
  m.customProgramCacheKey = () => `car${part}${glass ? 'g' : ''}${lot ? 'l' : ''}${road ? 'r' : ''}`; return m;
}

// ---------- wheels, trim and inside ----------
const indexed = g => { if (!g.index) g.setIndex([...Array(g.attributes.position.count).keys()]); return g; };
const TREAD = () => print('tread', 512, 128, (g, w, h) => { const d = g.createImageData(w, h), H = new Float32Array(w * h); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const u = x / w * 8, v = y / h * 5, r = Math.floor(v), f = v - r, e = (u + r * .37 + (r % 2 ? f : -f) * .3) % 1, zig = Math.min(f, 1 - f) * 5, blk = Math.min(e, 1 - e) * 7; H[y * w + x] = clamp(Math.min(zig, blk) * 1.6 - .5, 0, 1); } for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, a = H[y * w + (x + w - 1) % w] - H[y * w + (x + 1) % w], b = H[(y + 1) % h * w + x] - H[(y + h - 1) % h * w + x], l = Math.hypot(a, b, .6); d.data.set([127 + 127 * a / l, 127 + 127 * b / l, 127 + 127 * .6 / l, 255], i * 4); } g.putImageData(d, 0, 0); }, { data: 1 });
function wheel(p, group, out, hub) { // centred on the hub, `out` is +1 or -1 for the side facing outwards
  const still = p.add.bind(p), turn = g => g.rotateZ(-PI / 2 * out), rubber = { col: [.018, .018, .019], r: .88 }, tread = { ...rubber, n: TREAD(), ns: 1.6 }, black = { col: [.022, .023, .025], r: .32, m: .5 }, cut = { col: [.5, .51, .53], r: .34, m: .3 }, add = (o, g, at = 0) => p.add(o, g, [at * out, 0, 0], [0, 0, 0], group), R = HUB, W = .1375;
  const t = lathe([[R - .012, -W + .03], [R - .002, -W * .55], [R, 0], [R - .002, W * .55], [R - .012, W - .03]], 72), T = t.attributes.uv; for (let i = 0; i < T.count; i++) T.setX(i, T.getX(i) * 9); add(tread, turn(t));
  add(rubber, turn(lathe([[R - .012, W - .03], [R - .03, W - .008], [R - .07, W + .002], [R - .11, W - .002], [.292, W - .012], [.272, W - .022], [.262, W - .03]], 72))); add(rubber, turn(lathe([[.26, -W + .02], [R - .07, -W], [R - .03, -W + .008], [R - .012, -W + .03]], 48)));
  add(black, turn(lathe([[.272, W - .022], [.268, W - .012], [.256, W - .02], [.25, .02], [.24, -W + .02]], 60))); add(cut, turn(lathe([[.2735, W - .021], [.27, W - .009], [.262, W - .012]], 72)));
  // five pairs of spokes, cut from a disc
  const pt = (r, a) => [Math.cos(a) * r, Math.sin(a) * r], disc = new THREE.Shape(); disc.absarc(0, 0, .262, 0, PI * 2); const cutOut = q => { const h = new THREE.Path(); h.moveTo(...q[0]); q.slice(1).forEach(v => h.lineTo(...v)); h.closePath(); disc.holes.push(h); };
  for (let i = 0; i < 5; i++) { const a = PI / 2 + i * PI * .4, m = a + PI * .2; cutOut([pt(.088, m - .22), pt(.17, m - .36), pt(.243, m - .37), ...[-.2, 0, .2].map(v => pt(.246, m + v)), pt(.243, m + .37), pt(.17, m + .36), pt(.088, m + .22)]); cutOut([pt(.1, a - .045), pt(.165, a - .085), pt(.24, a - .135), pt(.245, a), pt(.24, a + .135), pt(.165, a + .085), pt(.1, a + .045)]); }
  const face = new THREE.ExtrudeGeometry(disc, { depth: .03, bevelEnabled: true, bevelThickness: .006, bevelSize: .005, bevelSegments: 2, curveSegments: 40 }), at = new THREE.BufferGeometry(), un = new THREE.BufferGeometry(), N = face.attributes.normal, sets = [[], []]; for (let i = 0; i < N.count; i += 3) sets[N.getZ(i) > .95 && N.getZ(i + 1) > .95 ? 0 : 1].push(i, i + 1, i + 2);
  [at, un].forEach((g, k) => { for (const n of ['position', 'normal', 'uv']) { const q = face.attributes[n], v = []; for (const i of sets[k]) for (let c = 0; c < q.itemSize; c++) v.push(q.array[i * q.itemSize + c]); g.setAttribute(n, new THREE.Float32BufferAttribute(v, q.itemSize)); } indexed(g); g.rotateY(PI / 2 * out); });
  add(cut, at, W - .062); add(black, un, W - .062); add(black, turn(new THREE.CylinderGeometry(.034, .04, .014, 24)), W - .018); for (let i = 0; i < 5; i++) { const [y, z] = pt(.062, i * PI * .4 + .3); add(black, turn(new THREE.CylinderGeometry(.009, .009, .016, 8)).translate(0, y, z), W - .02); }
  add({ col: [.32, .31, .3], r: .3, m: .9 }, turn(new THREE.CylinderGeometry(.18, .18, .03, 40)), .015); still({ col: [.62, .36, .02], r: .35 }, rbox(.075, .2, .09, .02).translate(0, -.1, .165), [.025 * out, 0, 0], [0, 0, 0], hub); // the brake does not turn with the wheel
}
function flare(ax, sgn) { // plastic lip around a wheel opening
  const rows = [], prof = [[.566, -.004], [.556, .012], [.51, .02], [.484, .014], [.476, 0], [.47, -.03], [.47, -.13]], way = []; for (let y = .33; y < .45; y += .04) way.push([-1, y]); for (let i = 0; i <= 40; i++) way.push([PI - i / 40 * PI, .45]); for (let y = .42; y > .32; y -= .04) way.push([1, y]);
  for (const [a, y0] of way) rows.push(prof.map(([r, d]) => { const s = ax + (y0 === .45 ? Math.cos(a) * r : a * r), y = y0 === .45 ? .45 + Math.sin(a) * r : y0, e = y0 === .45 ? .56 : .56; const ss = ax + (y0 === .45 ? Math.cos(a) * e : a * e), yy = y0 === .45 ? .45 + Math.sin(a) * e : y0; return [(sideX(clamp(mix(s, ss, .5), .06, 4.9), Math.max(yy, .36)) + d) * sgn, y, s - HALF]; }));
  const n = prof.length, P = rows.flat(2), ix = [], T = []; for (let j = 0; j < rows.length; j++) for (let i = 0; i < n; i++) T.push(j * .1, i * .1); for (let j = 0; j < rows.length - 1; j++) for (let i = 0; i < n - 1; i++) { const a = j * n + i, b = a + n; sgn > 0 ? ix.push(a, a + 1, b, b, a + 1, b + 1) : ix.push(a, b, a + 1, b, b + 1, a + 1); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(ix); g.computeVertexNormals(); return g;
}
const plate = () => print('plate', 512, 256, (g, w, h) => { g.fillStyle = '#eef0ec'; g.fillRect(0, 0, w, h); const q = g.createLinearGradient(0, h, 0, h * .4); q.addColorStop(0, '#f0a04a'); q.addColorStop(1, '#eef0ec'); g.fillStyle = q; g.fillRect(0, h * .4, w, h * .6); g.strokeStyle = '#20303a'; g.lineWidth = 6; g.strokeRect(8, 8, w - 16, h - 16); g.fillStyle = '#17324a'; g.font = '700 34px system-ui, Arial, sans-serif'; g.fillText('SURVIVAL', w / 2, 36); g.font = '700 128px "Arial Narrow", system-ui, sans-serif'; g.fillText('ESC 4PE', w / 2, 146, 450); });

const E = new THREE.Euler(), Q = new THREE.Quaternion(), XAXIS = new THREE.Vector3(1, 0, 0);
let ART; // every car shares one drawing
export class Car {
  constructor(scene, phys, low, spot = CAR) {
    const turned = spot.turn ? -1 : 1, [x, mid] = midOf(spot), z = mid - HALF, a = phys.floorAt(x, z + AXLE[0]), b = phys.floorAt(x, z + AXLE[1]), tex = ART ||= artwork(low), body = shell(), g = this.g = new THREE.Group(), at = s => s - HALF; this.block = spot.loose ? [] : blockCar(phys, spot); this.wheels = []; scene.add(g); // loose: it gets driven
    this.six = { value: Array.from({ length: 6 }, () => new THREE.Vector3()) }; this.glow = { value: 0 }; this.lights = { value: .05 }; this.open = 0; this.level = '';
    const u = { tint: { value: new THREE.Vector4(...(spot.tint || [0, 0, 0]), spot.tint ? 1 : 0) }, six: this.six, glow: this.glow, lights: this.lights, sunCol: { value: new THREE.Color().setRGB(...A.sun.light) }, sunDir: { value: new THREE.Vector3(...A.sun.sun) } }, tail = body.clone(), ix = []; { const I = body.index.array, P = body.attributes.position; for (let i = 0; i < I.length; i += 3) if ([0, 1, 2].every(k => P.getZ(I[i + k]) > at(4.4) && P.getY(I[i + k]) > .5)) ix.push(I[i], I[i + 1], I[i + 2]); tail.setIndex(ix); }
    const put = (geo, part, group) => [false, true].forEach(glass => { if (part === 3 && glass) return; const m = new THREE.Mesh(geo, look(tex, u, part, glass, !!spot.tint, spot.road)); m.castShadow = !glass; m.receiveShadow = !glass; m.renderOrder = glass ? 3 : 0; group.add(m); });
    put(body, 0, g); this.gates = {}; for (const [n, part] of [['up', 1], ['low', 2]]) { const h = HINGE[n], q = this.gates[n] = new THREE.Group(); q.position.set(...h); g.add(q); put(tail.clone().translate(-h[0], -h[1], -h[2]), part, q); }
    const paintBit = geo => { indexed(geo); const T = geo.attributes.uv; for (let i = 0; i < T.count; i++) T.setXY(i, ...uvPaint); geo.setAttribute('rest', geo.attributes.position.clone()); put(geo, 3, g); };
    // outside parts and the cabin use the same light as the other loose things; the cabin gets less of it
    const o = this.outer = new Prop(g), c = this.cabin = new Prop(g), up = this.gates.up, dn = this.gates.low, plastic = { col: [.02, .021, .023], r: .7 }, gloss = { col: [.004, .004, .005], r: .12 }, bright = { col: [.5, .52, .54], r: .3, m: .9 };
    for (const s of AXLE) for (const sgn of [1, -1]) { const hub = new THREE.Group(), q = new THREE.Group(), base = s * 2.1 + sgn; hub.position.set(sgn * .845, HUB, at(s)); q.rotation.x = base; hub.add(q); g.add(hub); this.wheels.push({ hub, q, base, front: s < 2 }); wheel(o, q, sgn, hub); o.add(plastic, flare(s, sgn)); const well = { col: [.008, .008, .008], r: 1 }; c.add(well, new THREE.CylinderGeometry(.497, .497, .44, 40, 1, true, 0, PI).rotateX(-PI / 2).rotateY(PI / 2).rotateX(PI / 2), [sgn * .765, .45, at(s)]); c.add(well, new THREE.CircleGeometry(.497, 40, 0, PI).rotateY(PI / 2), [sgn * .56, .45, at(s)]); }
    for (const sgn of [1, -1]) { paintBit(rbox(.2, .115, .11, .045, { s: 5 }).translate(sgn * 1.09, 1.4, at(1.9))); o.add(gloss, rbox(.19, .05, .1, .022), [sgn * 1.085, 1.372, at(1.9)]); o.add(gloss, rbox(.12, .035, .06, .015), [sgn * .97, 1.355, at(1.9)]); o.add({ col: [.8, .82, .84], r: .04, m: 1 }, new THREE.PlaneGeometry(.155, .085), [sgn * 1.09, 1.458, at(1.957)]); }
    o.add(gloss, bendFin(), [0, 1.875, at(4.42)]); o.add(gloss, rbox(1.18, .022, .1, .01), [0, 1.782, at(4.79)], [.12, 0, 0]); o.add(plastic, tube([[0, 1.36, 5.0 - HALF - HINGE.up[2] - .0 + HINGE.up[2]], [-.12, 1.375, at(5.0)], [-.4, 1.385, at(4.985)]].map(v => [v[0], v[1] - HINGE.up[1], v[2] - HINGE.up[2]]), .008, 12, 6), [0, 0, 0], [0, 0, 0], up); for (const v of [[[-.55, 1.325, 1.5], [.05, 1.345, 1.375]], [[.02, 1.33, 1.365], [.62, 1.35, 1.49]]]) o.add(plastic, tube([v[0], v[0].map((q, i) => (q + v[1][i]) / 2 + (i === 2 ? -.02 : .004)), v[1]].map(q => [q[0], q[1], at(q[2])]), .008, 10, 6));
    o.add({ map: plate(), r: .5 }, new THREE.PlaneGeometry(.305, .152), [0, .882 - HINGE.low[1], at(5.068) - HINGE.low[2]], [.03, 0, 0], dn); o.add(gloss, rbox(.36, .02, .03, .008), [0, .965 - HINGE.low[1], at(5.055) - HINGE.low[2]], [0, 0, 0], dn);
    const cloth = { col: [.3, .27, .22], r: .7 }, wood = { col: [.1, .06, .035], r: .5 }, soft = { col: [.085, .085, .088], r: .85 }, rug = { col: [.1, .1, .103], r: 1 }, screen = { col: [.004, .004, .005], r: .12 };
    const seat = (sx, s, w) => { c.add(cloth, rbox(w, .17, .52, .06), [sx, .72, at(s)]); c.add(cloth, rbox(w, .66, .16, .06, { s: 4 }), [sx, .84, at(s + .3)], [.2, 0, 0]); for (const h of w > 1 ? [-.4, 0, .4] : [0]) c.add(cloth, rbox(.26, .17, .1, .04), [sx + h, 1.48, at(s + .44)], [.12, 0, 0]); };
    seat(-.42, 2.3, .5); seat(.42, 2.3, .5); seat(0, 3.2, 1.36); c.add(soft, rbox(1.62, .3, .5, .08), [0, .92, at(1.62)]); c.add(wood, rbox(1.56, .05, .06, .02), [0, 1.08, at(1.88)]); c.add(screen, rbox(.4, .22, .02, .008), [0, 1.08, at(1.92)], [-.12, 0, 0]); c.add(screen, rbox(.3, .12, .02, .008), [-.42, 1.17, at(1.9)], [-.12, 0, 0]); c.add(soft, new THREE.TorusGeometry(.18, .016, 10, 40), [-.42, 1.1, at(2.0)], [-.4, 0, 0]); c.add(soft, rbox(.1, .09, .05, .02), [-.42, 1.06, at(1.99)], [-.4, 0, 0]); c.add(soft, rbox(.26, .3, .9, .05), [0, .6, at(2.3)]);
    c.add(rug, rbox(1.36, .04, 1.2, .01), [0, .7, at(4.36)]); c.add(rug, rbox(1.7, .04, 2.4, .01), [0, .42, at(2.5)]); for (const sgn of [1, -1]) c.add(soft, rbox(.2, .5, .9, .05), [sgn * .8, .72, at(4.2)]); c.add(rug, rbox(1.4, .5, .05, .02), [0, .72, at(3.72)], [.1, 0, 0]);
    // where the ground blocks the light
    const S = document.createElement('canvas'); S.width = 128; S.height = 256; { const q = S.getContext('2d'), d = q.createImageData(128, 256), f = (v, e) => ease(clamp((1 - Math.abs(v)) / e, 0, 1)); for (let i = 0; i < 128; i++) for (let j = 0; j < 256; j++) d.data[(j * 128 + i) * 4 + 3] = 255 * f(i / 63.5 - 1, .42) * f(j / 127.5 - 1, .2); q.putImageData(d, 0, 0); } const shade = new THREE.Mesh(new THREE.PlaneGeometry(2.5, 5.7).rotateX(-PI / 2), new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(S), color: 0, transparent: true, opacity: .86, depthWrite: false })); shade.position.y = .008; shade.renderOrder = 1; g.add(shade);
    for (const p of [o, c]) { p.build(); p.blob.visible = false; } g.position.set(x, 0, z + HALF); const pitch = Math.atan2(a - b, AXLE[1] - AXLE[0]); g.rotation.x = pitch; g.position.y = (a + b) / 2 - ((AXLE[0] + AXLE[1]) / 2 - HALF) * -Math.sin(pitch) * -1; g.rotation.y = turned < 0 ? PI : 0; g.updateMatrixWorld(true); this.light();
  }
  light() { const p = this.g.position, [x, y] = toPlan(p.x, p.z), [d, l] = lightAt(x, y, 3.6), D = U.dayLevel.value, L = U.lampLevel.value; for (let i = 0; i < 6; i++) { const v = this.six.value[i]; v.set(d[i * 3] * D + l[i * 3] * L, d[i * 3 + 1] * D + l[i * 3 + 1] * L, d[i * 3 + 2] * D + l[i * 3 + 2] * L); this.outer.six.value[i].copy(v); this.cabin.six.value[i].copy(v).multiplyScalar(i === 5 ? .16 : .42); } for (const m of this.cabin.mats.values()) m.envMapIntensity = 0; }
  // Puts it somewhere else while it is driven. lean: how far the ground under it has tipped around the x axis.
  place({ x, y, z, yaw, pitch = 0, lean = 0, steer = 0, roll = 0 }) { const g = this.g; g.position.set(x, y, z); g.quaternion.setFromEuler(E.set(pitch, yaw, 0, 'YXZ')); if (lean) g.quaternion.premultiply(Q.setFromAxisAngle(XAXIS, lean)); for (const w of this.wheels) { w.q.rotation.x = w.base - roll; if (w.front) w.hub.rotation.y = -steer; } g.updateMatrixWorld(true); this.light(); }
  mirrors(env) { for (const m of this.outer.mats.values()) m.envMap = env; } // what its metal parts reflect
  // t: 0 shut to 1 open. The glass half swings up, the lower half folds down flat.
  gate(t) { this.open = t; const e = ease(t); this.gates.up.rotation.x = -1.42 * e; this.gates.low.rotation.x = 1.5 * e; }
  update(dt, aimed, lit) { const k = U.dayLevel.value + '|' + U.lampLevel.value; if (k !== this.level) { this.level = k; this.light(); } this.glow.value += ((aimed ? 1 : 0) - this.glow.value) * Math.min(1, dt * 10); this.lights.value += ((lit ? 1.2 : .05) - this.lights.value) * Math.min(1, dt * 6); }
}
function bendFin() { const g = rbox(.05, .07, .2, .02, { s: 4, mid: 4 }), P = g.attributes.position; for (let i = 0; i < P.count; i++) { const y = P.getY(i) / .07; P.setX(i, P.getX(i) * (1 - .6 * y)); P.setZ(i, P.getZ(i) * (1 - .6 * y) + .05 * y); } g.computeVertexNormals(); return g; }
