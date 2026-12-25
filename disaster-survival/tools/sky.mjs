// Turns an HDR sky photo into what the game needs: a compact background picture, a small
// light map of the sky without the sun, and the sun's direction and strength.
// usage: node tools/sky.mjs <sky.hdr>
import { readFileSync, writeFileSync, rmSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
const OUT = join(dirname(fileURLToPath(import.meta.url)), '../assets'), AIM = Math.atan2(.76, .65); // where the sun should stand: front right of the house
function readHDR(f) { const b = readFileSync(f); let p = 0; const line = () => { let s = ''; while (b[p] !== 10) s += String.fromCharCode(b[p++]); p++; return s; }; while (line() !== ''); const m = line().match(/-Y (\d+) \+X (\d+)/), h = +m[1], w = +m[2], out = new Float32Array(w * h * 3), row = new Uint8Array(w * 4);
  for (let y = 0; y < h; y++) { p += 4; for (let c = 0; c < 4; c++) { let x = 0; while (x < w) { let n = b[p++]; if (n > 128) { n -= 128; const v = b[p++]; while (n--) row[c * w + x++] = v; } else while (n--) row[c * w + x++] = b[p++]; } } for (let x = 0; x < w; x++) { const e = row[3 * w + x], s = e ? 2 ** (e - 136) : 0, o = (y * w + x) * 3; for (let c = 0; c < 3; c++) out[o + c] = row[c * w + x] * s; } } return { w, h, d: out }; }
const { w, h, d } = readHDR(process.argv[2]), CAP = 14; let sx = 0, sy = 0, sw = 0; const E = [0, 0, 0];
for (let y = 0; y < h; y++) { const sa = Math.cos(Math.PI * (.5 - (y + .5) / h)) * (Math.PI / h) * (2 * Math.PI / w); for (let x = 0; x < w; x++) { const o = (y * w + x) * 3, L = Math.max(d[o], d[o + 1], d[o + 2]); if (L <= CAP) continue; const k = 1 - CAP / L; for (let c = 0; c < 3; c++) E[c] += d[o + c] * k * sa; if (L > 5000) { sx += x * L; sy += y * L; sw += L; } } }
const el = Math.PI * (.5 - (sy / sw + .5) / h), az = ((sx / sw + .5) / w - .5) * 2 * Math.PI, shift = Math.round((AIM - az) / (2 * Math.PI) * w), dir = [Math.cos(el) * Math.cos(AIM), Math.sin(el), Math.cos(el) * Math.sin(AIM)];
const at = (x, y, c) => d[(y * w + ((x - shift) % w + w) % w) * 3 + c];
const EW = 256, EH = 128, q = w / EW, env = new Float32Array(EW * EH * 3); for (let y = 0; y < EH; y++) for (let x = 0; x < EW; x++) for (let c = 0; c < 3; c++) { let s = 0; for (let j = 0; j < q; j++) for (let i = 0; i < q; i++) { const X = x * q + i, Y = y * q + j, L = Math.max(at(X, Y, 0), at(X, Y, 1), at(X, Y, 2)); s += at(X, Y, c) * Math.min(1, CAP / L); } env[(y * EW + x) * 3 + c] = s / q / q; }
writeFileSync(join(OUT, 'env.bin'), Buffer.from(env.buffer)); writeFileSync(join(OUT, 'sky.json'), JSON.stringify({ sun: dir.map(v => +v.toFixed(5)), light: E.map(v => +v.toFixed(4)), env: [EW, EH], low: -45 }));
const BW = 6144, BH = BW / 2 * .75, r = w / BW, buf = Buffer.alloc(BW * BH * 3); for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) for (let c = 0; c < 3; c++) { let s = 0, n = 0; for (let Y = Math.floor(y * r); Y < (y + 1) * r - .01; Y++) for (let X = Math.floor(x * r); X < (x + 1) * r - .01; X++) { s += Math.min(60, at(X, Y, c)); n++; } const L = s / n; buf[(y * BW + x) * 3 + c] = Math.round(255 * Math.sqrt(L / (1 + L))); }
const tmp = join(OUT, 'sky.ppm'); writeFileSync(tmp, Buffer.concat([Buffer.from(`P6\n${BW} ${BH}\n255\n`), buf])); execFileSync('cwebp', ['-quiet', '-q', '84', '-m', '6', '-sharp_yuv', tmp, '-o', join(OUT, 'sky.webp')]); rmSync(tmp);
console.log('sun elevation', (el * 57.3).toFixed(1), 'direction', dir, 'irradiance', E);
