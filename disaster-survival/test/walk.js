// Checks the floor plan without a browser: with doors open every room can be walked to
// from the street; with doors closed the house is sealed.
import * as P from '../src/plan.js';
import { buildWorld, nullSink, toWorld, FT } from '../src/layout.js';
const { phys, doors } = buildWorld(nullSink);
const R = 0.28, STEP = 0.4; // feet
function flood() {
  const seen = new Set(), q = [[10, -20]], free = (x, y) => { const [X, , Z] = toWorld(x, y), f = phys.floorAt(X, Z), p = { x: X, z: Z }; return !phys.resolve(p, R, f + 0.35, f + 1.78); };
  const key = (x, y) => Math.round(x / STEP) + ',' + Math.round(y / STEP);
  seen.add(key(...q[0]));
  while (q.length) { const [x, y] = q.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + a * STEP, v = y + b * STEP, id = key(u, v);
    if (u < -12 || u > 52 || v < -25 || v > 98 || seen.has(id) || !free(u, v)) continue; seen.add(id); q.push([u, v]); } }
  const n = {}; for (const id of seen) { const [i, j] = id.split(',').map(Number), r = P.roomAt(i * STEP, j * STEP); n[r] = (n[r] || 0) + 1; }
  return n;
}
const rooms = [...P.rooms.map(r => r[0]), 'Back yard', 'Front yard'];
doors.forEach(d => { d.solid.on = false; });
let n = flood(), bad = rooms.filter(r => !n[r]);
console.log('doors open, reachable square feet:', Object.fromEntries(Object.entries(n).map(([k, v]) => [k, Math.round(v * STEP * STEP)])));
doors.forEach(d => { d.solid.on = true; });
n = flood();
const leaks = P.rooms.map(r => r[0]).filter(r => r !== 'Front entry' && n[r]).concat(n['Back yard'] ? ['Back yard'] : []);
// living area = everything under the main roof except garage and front entry
const area = P.W * (P.D - 6) - 21 * 15 - 5.5 * 5;
console.log('unreachable:', bad, ' leaks when shut:', leaks, ' living area sq ft:', area, ' solids:', phys.solids.length);
const inBounds = phys.ray(...toWorld(29, 55, 5), 0, 0, -1, 50) < 7 * FT;
if (bad.length || leaks.length || !inBounds) { console.error('FAIL'); process.exit(1); }
console.log('ok');
