// Checks the floor plan without a browser: with doors open every room can be walked to
// from the street; with doors closed the house is sealed.
import * as P from '../src/plan.js';
import { buildWorld, toWorld, FT } from '../src/house.js';
import { nearestDoor } from '../src/reach.js';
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
// every door can be opened and closed from both sides, and never from a room it does not lead to
const oddDoors = []; doors.forEach(d => { d.mx = toWorld(...d.mid)[0]; d.mz = toWorld(...d.mid)[2]; });
for (const d of doors) if (!d.slave) for (const open of [false, true]) {
  doors.forEach(e => { const o = e === d || e === d.twin ? open : e.open; e.solid.on = !o; if (e.leaf) e.leaf.on = o; }); const use = {}, [mx, my] = d.mid;
  for (let x = mx - 7; x <= mx + 7; x += .5) for (let y = my - 7; y <= my + 7; y += .5) { const [X, , Z] = toWorld(x, y), q = { x: X, y: phys.floorAt(X, Z), z: Z }; if (phys.resolve({ ...q }, R, q.y + .35, q.y + 1.78)) continue; const yaw = Math.atan2(-(d.mx - X), -(d.mz - Z)); if (nearestDoor(k, q, yaw)?.door === d) { const r = P.roomAt(x, y); use[r] = (use[r] || 0) + 1; } }
  const sides = Object.keys(use); if (process.argv[2]) console.log(d.name, open ? 'open' : 'shut', mx.toFixed(1), my.toFixed(1), use);
  const inner = d.name !== 'front door' && d.name !== 'garage door' && d.name !== 'gate' && sides.some(r => /Front|Side yard|Street/.test(r)); if (inner || sides.length < (d.name === 'shower door' ? 1 : 2)) oddDoors.push(`${d.name} ${open ? 'open' : 'shut'} at ${mx.toFixed(0)},${my.toFixed(0)}: ${sides.join(', ')}`);
}
if (oddDoors.length) console.log('doors:', oddDoors);
const area = P.rooms.filter(r => r[0] !== 'Garage').reduce((s, r) => s + (r[2] - r[1]) * (r[4] - r[3]), 0);
const nan = [...k.parts.values()].filter(d => d.p.some(v => !Number.isFinite(v)) || d.l.some(v => !Number.isFinite(v) || v < 0 || v > 1)).map(d => d.group + '/' + d.mat);
const ceiling = phys.ray(...toWorld(31, 45, 5), 0, 1, 0, 9) < 5 * FT;
console.log('unreachable:', bad, ' blocked by open doors:', stuck, ' leaks when shut:', leaks, ' living area sq ft:', area.toFixed(0), ' solids:', phys.solids.length, ' bad geometry:', nan, ' light map:', k.atlasH, k.hash);
if (bad.length || stuck.length || leaks.length || nan.length || !ceiling || oddDoors.length) { console.error('FAIL'); process.exit(1); }
console.log('ok');
