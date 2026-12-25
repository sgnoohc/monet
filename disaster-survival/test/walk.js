// Checks the floor plan without a browser: with doors open every room can be walked to
// from the street; with doors closed the house is sealed.
import * as P from '../src/plan.js';
import { buildWorld, toWorld, FT } from '../src/house.js';
const k = buildWorld(), { phys, doors } = k;
const R = 0.22, STEP = 0.35; // feet
function flood() {
  const seen = new Set(), q = [[10, -20]], free = (x, y) => { const [X, , Z] = toWorld(x, y), f = phys.floorAt(X, Z), p = { x: X, z: Z }; return !phys.resolve(p, R, f + 0.35, f + 1.78); };
  const key = (x, y) => Math.round(x / STEP) + ',' + Math.round(y / STEP); seen.add(key(...q[0]));
  while (q.length) { const [x, y] = q.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + a * STEP, v = y + b * STEP, id = key(u, v);
    if (u < -12 || u > 52 || v < -25 || v > 98 || seen.has(id) || !free(u, v)) continue; seen.add(id); q.push([u, v]); } }
  const n = {}; for (const id of seen) { const [i, j] = id.split(',').map(Number), r = P.roomAt(i * STEP, j * STEP); n[r] = (n[r] || 0) + 1; } return n;
}
const rooms = [...new Set(P.rooms.map(r => r[0] === 'Shower' ? 'Primary bath' : r[0])), 'Pantry', 'Screened porch', 'Back yard', 'Front yard'];
const set = open => doors.forEach(d => { d.solid.on = !open; if (d.leaf) d.leaf.on = false; });
set(true); let n = flood(); const bad = rooms.filter(r => !n[r]);
console.log('doors open, reachable square feet:', Object.fromEntries(Object.entries(n).map(([a, v]) => [a, Math.round(v * STEP * STEP)])));
// doors as they stand at the start, with their open leaves in the way
doors.forEach(d => { d.solid.on = !d.open; if (d.leaf) d.leaf.on = d.open; }); doors.filter(d => !d.open).forEach(d => { d.solid.on = false; });
n = flood(); const stuck = rooms.filter(r => !n[r]);
set(false); n = flood();
const indoor = rooms.filter(r => !['Back yard', 'Front yard'].includes(r)), leaks = [...indoor, 'Back yard'].filter(r => n[r]);
const area = P.rooms.filter(r => r[0] !== 'Garage').reduce((s, r) => s + (r[2] - r[1]) * (r[4] - r[3]), 0);
const nan = [...k.parts.values()].filter(d => d.p.some(v => !Number.isFinite(v)) || d.l.some(v => !Number.isFinite(v) || v < 0 || v > 1)).map(d => d.group + '/' + d.mat);
const ceiling = phys.ray(...toWorld(31, 45, 5), 0, 1, 0, 9) < 5 * FT;
console.log('unreachable:', bad, ' blocked by open doors:', stuck, ' leaks when shut:', leaks, ' living area sq ft:', area.toFixed(0), ' solids:', phys.solids.length, ' bad geometry:', nan, ' light map:', k.atlasH, k.hash);
if (bad.length || stuck.length || leaks.length || nan.length || !ceiling) { console.error('FAIL'); process.exit(1); }
console.log('ok');
