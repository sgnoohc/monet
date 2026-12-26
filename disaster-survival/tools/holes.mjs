// Looks around from the middle of every room for missing or inside-out surfaces.
// usage: node tools/holes.mjs [house, airport, arrival, depart or plane]
import { toWorld } from '../src/kit.js';
import { makeTracer } from './trace.mjs';
const P = ['airport', 'arrival', 'depart', 'plane'].includes(process.argv[2]) ? await import(`../src/${process.argv[2]}.js`) : { ...await import('../src/plan.js'), build: (await import('../src/house.js')).buildWorld };
const k = P.build(), { trace, hit, nr } = makeTracer(k); let total = 0;
for (const [n, x0, x1, y0, y1] of P.rooms) { const found = new Map(); let m = 0; for (const [a, b, h] of [[.5, .5, 5], [.25, .3, 3], [.75, .7, 7]]) { const w = toWorld(x0 + (x1 - x0) * a, y0 + (y1 - y0) * b, h); for (let i = 0; i < 6000; i++) { const z = 1 - 2 * (i + .5) / 6000, r = Math.sqrt(1 - z * z), t = i * 2.39996, d = [r * Math.cos(t), z, r * Math.sin(t)]; m++; if (!trace(...w, ...d, 400, false)) { if (d[1] > .3) found.set('sky', (found.get('sky') || 0) + 1); continue; } const o = hit.i * 3; if (nr[o] * d[0] + nr[o + 1] * d[1] + nr[o + 2] * d[2] > 0) { const p = w.map((v, j) => v + d[j] * hit.t), key = [p[0] / .3048 + 20, -p[2] / .3048, p[1] / .3048].map(v => Math.round(v * 2) / 2).join(','); found.set(key, (found.get(key) || 0) + 1); } } }
  const c = [...found.values()].reduce((a, b) => a + b, 0); total += c; if (c) console.log(n, `${c} of ${m}`, [...found].sort((a, b) => b[1] - a[1]).slice(0, 6).map(([q, v]) => `${q} x${v}`).join('  ')); }
console.log(total ? 'surfaces to check: ' + total : 'ok, no holes');
