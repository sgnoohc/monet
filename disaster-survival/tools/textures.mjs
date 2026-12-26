// Builds the game's textures from CC0 scans plus generated patterns.
// usage: node tools/textures.mjs <folder with the source scans>   (needs ffmpeg and cwebp)
import { execFileSync } from 'node:child_process';
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const SRC = process.argv[2], only = process.argv[3]?.split(','), OUT = join(dirname(fileURLToPath(import.meta.url)), '../assets'), tmp = mkdtempSync(join(tmpdir(), 'tex-'));
const load = (f, s = 1024) => ({ s, d: execFileSync('ffmpeg', ['-v', 'error', '-i', join(SRC, f), '-vf', `scale=${s}:${s}:flags=area`, '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'], { maxBuffer: 1 << 28 }) });
const save = (name, s, d, q = 82) => { const p = join(tmp, name + '.ppm'); writeFileSync(p, Buffer.concat([Buffer.from(`P6\n${s} ${s}\n255\n`), Buffer.from(d.map(v => Math.max(0, Math.min(255, Math.round(v)))))]));
  execFileSync('cwebp', ['-quiet', '-q', String(q), '-m', '6', '-sharp_yuv', p, '-o', join(OUT, name + '.webp')]); console.log(name); };
let seed = 11; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;
// tiling value noise and fractal sum; p = period in cells
const H = (x, y, k) => { let n = Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(k, 2147483629) | 0; n = Math.imul(n ^ n >>> 13, 1274126177); return ((n ^ n >>> 16) >>> 0) / 4294967295; };
const noise = (x, y, p, k) => { const i = Math.floor(x), j = Math.floor(y), a = x - i, b = y - j, u = a * a * (3 - 2 * a), v = b * b * (3 - 2 * b), m = q => ((q % p) + p) % p, g = (s, t) => H(m(i + s), m(j + t), k); return (g(0, 0) * (1 - u) + g(1, 0) * u) * (1 - v) + (g(0, 1) * (1 - u) + g(1, 1) * u) * v; };
const fbm = (u, v, p, o, k) => { let s = 0, a = .5, t = 0; for (let i = 0; i < o; i++) { s += a * noise(u * p, v * p, p, k + i); t += a; a *= .5; p *= 2; } return s / t; };
const make = (s, f) => { const d = new Float32Array(s * s * 3); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const c = f(x, y); d.set(c, (y * s + x) * 3); } return d; };
const normalFrom = (s, h, k) => make(s, (x, y) => { const g = (a, b) => h[((b + s) % s) * s + (a + s) % s], dx = (g(x - 1, y) - g(x + 1, y)) * k, dy = (g(x, y + 1) - g(x, y - 1)) * k, l = Math.hypot(dx, dy, 1); return [127.5 + 127.5 * dx / l, 127.5 + 127.5 * dy / l, 127.5 + 127.5 / l]; });
const mean = (d) => { const m = [0, 0, 0]; for (let i = 0; i < d.length; i += 3) for (let c = 0; c < 3; c++) m[c] += d[i + c]; return m.map(v => v * 3 / d.length); };
// recolour a scan: keep its light/dark detail, move its average to `to`, `sat` keeps some original hue
const grade = (d, to, gain = 1, sat = .2) => { const m = mean(d), L = (m[0] + m[1] + m[2]) / 3, o = new Float32Array(d.length); for (let i = 0; i < d.length; i += 3) { const l = (d[i] + d[i + 1] + d[i + 2]) / 3; for (let c = 0; c < 3; c++) o[i + c] = to[c] * (1 + (l / L - 1) * gain) + sat * (d[i + c] - l - (m[c] - L)); } return o; };
const J = {
  plank() { // eight scanned rows become sixteen shuffled ones, so the floor repeats every 3 m instead of 1.5
    const s = 2048, C = load('laminate_floor_02_diff.jpg', s), N = load('laminate_floor_02_nor_gl.jpg', s), R = load('laminate_floor_02_rough.jpg', s), rows = Array.from({ length: 16 }, (_, i) => ({ r: (i * 3 + (i >> 3)) % 8, o: rnd() * s | 0, f: rnd() < .5, b: .93 + rnd() * .14 }));
    const pick = (A, x, y) => { const q = rows[y >> 7], yy = (128 + q.r * 256 + (y & 127) * 2) % s, xx = (((q.f ? s - 1 - x * 2 : x * 2) + q.o) % s + s) % s, xn = (xx + 1) % s, yn = (yy + 1) % s; return [0, 1, 2].map(c => (A.d[(yy * s + xx) * 3 + c] + A.d[(yy * s + xn) * 3 + c] + A.d[(yn * s + xx) * 3 + c] + A.d[(yn * s + xn) * 3 + c]) / 4); };
    const col = make(s, (x, y) => { const b = rows[y >> 7].b; return pick(C, x, y).map(v => v * b); });
    save('plank_c', s, grade(col, [182, 180, 176], 1.15, .1), 80); save('plank_n', s, make(s, (x, y) => { const n = pick(N, x, y); if (rows[y >> 7].f) n[0] = 255 - n[0]; return n; }), 80);
    save('plank_r', 1024, load('laminate_floor_02_rough.jpg', 1024).d, 70); },
  grass() { save('grass_c', 1024, grade(load('Grass004/Grass004_2K-JPG_Color.jpg').d, [90, 96, 59], 1.05, .4), 82); save('grass_n', 1024, load('Grass004/Grass004_2K-JPG_NormalGL.jpg').d, 78); },
  mulch() { save('mulch_c', 1024, grade(load('wood_chips_diff.jpg').d, [74, 54, 44], .95, .25), 80); save('mulch_n', 1024, load('wood_chips_nor_gl.jpg').d, 78); },
  concrete() { save('concrete_c', 1024, grade(load('Concrete034/Concrete034_2K-JPG_Color.jpg').d, [190, 186, 178], 1.1, .3), 80); save('concrete_n', 1024, load('Concrete034/Concrete034_2K-JPG_NormalGL.jpg').d, 78); },
  asphalt() { save('asphalt_c', 1024, grade(load('clean_asphalt_diff.jpg').d, [92, 92, 92], 1.1, .2), 78); save('asphalt_n', 512, load('clean_asphalt_nor_gl.jpg', 512).d, 78); },
  bark() { save('bark_c', 512, grade(load('pine_bark_diff.jpg', 512).d, [104, 88, 74], 1, .4), 80); save('bark_n', 512, load('pine_bark_nor_gl.jpg', 512).d, 80); },
  fence() { save('fence_c', 1024, grade(load('wood_planks_grey_diff.jpg').d, [168, 140, 106], 1, .1), 80); save('fence_n', 1024, load('wood_planks_grey_nor_gl.jpg').d, 80); },
  denim() { save('denim_c', 512, grade(load('denim_fabric_diff.jpg', 512).d, [70, 82, 104], .9, .5), 80); save('denim_n', 512, load('denim_fabric_nor_gl.jpg', 512).d, 80); },
  jersey() { save('jersey_c', 512, grade(load('cotton_jersey_diff.jpg', 512).d, [225, 225, 225], .8, 0), 80); save('jersey_n', 512, load('cotton_jersey_nor_gl.jpg', 512).d, 80); },
  rock() { save('rock_c', 1024, grade(load('rock_diff.jpg').d, [200, 199, 199], 1, .25), 80); save('rock_n', 1024, load('rock_nor_gl.jpg').d, 80); },
  // the airport (ambientCG, 1K)
  terrazzo() { save('terrazzo_c', 1024, grade(load('Terrazzo001/Terrazzo001_1K-JPG_Color.jpg').d, [203, 200, 195], .85, .3), 80); save('terrazzo_n', 512, load('Terrazzo001/Terrazzo001_1K-JPG_NormalGL.jpg', 512).d, 75); },
  carpet() { save('carpet_c', 1024, grade(load('Carpet012/Carpet012_1K-JPG_Color.jpg').d, [58, 67, 88], .8, .1), 74); save('carpet_n', 512, load('Carpet012/Carpet012_1K-JPG_NormalGL.jpg', 512).d, 75); },
  ceiltile() { save('ceiltile_c', 1024, grade(load('OfficeCeiling001/OfficeCeiling001_1K-JPG_Color.jpg').d, [222, 221, 217], 1.6, .2), 80); save('ceiltile_n', 1024, load('OfficeCeiling001/OfficeCeiling001_1K-JPG_NormalGL.jpg').d, 78); },
  leather() { save('leather_n', 512, load('Leather030/Leather030_1K-JPG_NormalGL.jpg', 512).d, 80); },
  shingle() { // laminated asphalt shingles: 8 courses of 5.6 inches per tile
    const s = 1024, n = 8, h = new Float32Array(s * s), t = new Float32Array(s * s), ch = s / n;
    for (let r = 0; r < n; r++) { const tabs = []; let x = 0; while (x < s - 60) { const w = 60 + rnd() * 150; tabs.push([x, Math.min(s, x + w), rnd() < .5, .93 + rnd() * .14]); x += w; } tabs[tabs.length - 1][1] = s; const sh = rnd() * s | 0;
      for (let y = 0; y < ch; y++) for (let x = 0; x < s; x++) { const q = tabs.find(a => x < a[1]), X = (x + sh) % s, i = (r * ch + y) * s + X, slant = Math.min(1, Math.min(x - q[0], q[1] - x) / 3), up = q[2] ? slant : 0; h[i] = (1 - y / ch) * -.5 + up * 2.2 + y / ch * 3; t[i] = q[3] * (up ? 1.06 : .9) * (y < 9 ? .55 + y * .05 : 1) * (y > ch - 3 ? 1.12 : 1); } }
    const g = new Float32Array(s * s).map(() => rnd()); for (let i = 0; i < s * s; i++) h[i] += g[i] * 1.6;
    save('shingle_c', s, make(s, (x, y) => { const i = y * s + x, l = t[i] * (.62 + g[i] * .76) * (.88 + .24 * fbm(x / s, y / s, 4, 3, 5)); return [60 * l, 61 * l, 67 * l]; }), 84); save('shingle_n', s, normalFrom(s, h, .42), 82); },
  marble() { // white porcelain with soft grey veins, cut into 12x24 inch tiles, joints every half tile
    const s = 1024, veins = (u, v, k) => { const a = u * .8 + v * .6, b = v * .8 - u * .6, w = fbm(u, v, 3, 5, k) - .5, r1 = Math.abs(Math.sin((a * 1.35 + w * 1.15 + fbm(u, v, 8, 4, k + 9) * .22) * Math.PI)), r2 = Math.abs(Math.sin((b * .5 + a * 2.6 + w * 2.1) * Math.PI)); return Math.exp(-r1 * 26) * (.35 + fbm(u, v, 5, 2, k + 20)) * .95 + Math.exp(-r2 * 34) * .3 + Math.exp(-r1 * 5) * .13; };
    const off = Array.from({ length: 8 }, () => [rnd() * 7, rnd() * 7, 1 + rnd() * 90 | 0]);
    const tile = (x, y) => { const r = y / 256 | 0, X = (x + (r % 2) * 256) % s, c = X / 512 | 0; return [r * 2 + c, X % 512, y % 256]; };
    const col = make(s, (x, y) => { const [i, tx, ty] = tile(x, y), e = Math.min(tx, 511 - tx, ty, 255 - ty), [ox, oy, k] = off[i], v = veins((ox + tx / 512 * .9) % 1 + 3, oy + ty / 512 * .9, k), b = 236 - 6 * fbm(x / s, y / s, 4, 3, 2) - 92 * Math.min(1, v); return e < 1.5 ? [186, 184, 181] : [b * .998, b, b * 1.006]; });
    save('marble_c', s, col, 86); const h = new Float32Array(s * s); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const [, tx, ty] = tile(x, y), e = Math.min(tx, 511 - tx, ty, 255 - ty); h[y * s + x] = Math.min(3, e) * 1; } save('marble_n', s, normalFrom(s, h, .35), 84); },
  hex() { // stretched hexagon marble backsplash, points left and right, every other column half a tile down
    const s = 1024, sx = 256, hh = 128, pt = 64, w = sx + pt, off = {}, h = new Float32Array(s * s);
    const cell = (x, y) => { let best = [-1e9]; const c0 = Math.floor(x / sx); for (let c = c0 - 1; c <= c0 + 1; c++) { const cx = (c + .5) * sx, sh = (c & 1) * hh / 2, r = Math.floor((y - sh) / hh), cy = sh + (r + .5) * hh, dx = Math.abs(x - cx), dy = Math.abs(y - cy), e = Math.min(hh / 2 - dy, (w / 2 - pt * dy / (hh / 2) - dx) * .707); if (e > best[0]) best = [e, (c + 4) % 4, (r + 8) % 8, x - cx, y - cy]; } return best; };
    const col = make(s, (x, y) => { const [e, c, r, lx, ly] = cell(x, y), k = c * 31 + r, [ox, oy, b] = off[k] ??= [rnd() * 5, rnd() * 5, 200 + rnd() * 18], u = ox + lx / 700, v = oy + ly / 700, a = Math.abs(Math.sin((u * 2 + v * 1.4 + fbm(u, v, 5, 5, 3) * 1.6) * Math.PI)), q = b - 40 * Math.exp(-a * 9) * fbm(u, v, 9, 3, 8) - 16 * fbm(u, v, 14, 4, 1); h[y * s + x] = Math.min(5, Math.max(0, e - 1)); return e < 2.4 ? [190, 188, 184] : [q, q, q * .995]; });
    save('hex_c', s, col, 86); save('hex_n', s, normalFrom(s, h, .3), 84); },
  plaster() { const s = 512, h = new Float32Array(s * s); for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) { const a = fbm(x / s, y / s, 48, 2, 4), b = fbm(x / s, y / s, 24, 3, 9); h[y * s + x] = Math.max(0, a - .42) * 5 + b * 2; } save('plaster_n', s, normalFrom(s, h, .55), 85); },
  mosaic() { const s = 512, n = 16, h = new Float32Array(s * s), tone = Array.from({ length: n * 8 }, () => rnd()); const col = make(s, (x, y) => { const r = y / 32 | 0, X = (x + (r % 2) * 32) % s, c = X >> 6, e = Math.min(X & 63, 63 - (X & 63), y & 31, 31 - (y & 31)), t = tone[r * 8 + c], g = 88 + t * 74 + 14 * fbm(x / s, y / s, 16, 3, 2); h[y * s + x] = Math.min(4, e); return e < 2 ? [150, 150, 148] : [g * .95, g, g * 1.03]; }); save('mosaic_c', s, col, 84); save('mosaic_n', s, normalFrom(s, h, .4), 84); },
};
for (const k of only || Object.keys(J)) J[k](); rmSync(tmp, { recursive: true });
