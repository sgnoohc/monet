// Checks the packing job without a browser: everything can be reached, and there is time to do it.
import { buildWorld, toWorld, FT } from '../src/house.js';
import { roomAt } from '../src/plan.js';
import { ROOMS, WARNING } from '../src/story.js';
import { rooms } from '../src/plan.js';
import { Packing, ITEMS, KINDS, SUITCASES, LUGGAGE, block } from '../src/packing.js';
let bad = 0; const check = (name, ok, more = '') => { console.log(ok ? 'pass' : 'FAIL', name, more); if (!ok) bad++; };
const { phys, doors } = buildWorld(); block(phys); doors.forEach(d => { d.solid.on = false; if (d.leaf) d.leaf.on = true; });
check('three of each kind, one suitcase each', KINDS.every(k => ITEMS.filter(i => i.kind === k).length === 3 && SUITCASES.filter(s => s.kind === k).length === 1));
console.log('  ', ITEMS.map(i => `${i.name}: ${roomAt(i.at[0], i.at[1])}`).join(', '));
check('suitcases and bags are in the great room', [...SUITCASES, ...LUGGAGE].every(s => roomAt(s.at[0], s.at[1]) === 'Great room'));

// walking grid over the house, with doors open
const S = .4, NX = 104, NY = 164, R = .22, at = (i, j) => [i * S - 1, j * S - .5], pos = (x, y) => { const [X, , Z] = toWorld(x, y); return { x: X, y: phys.floorAt(X, Z), z: Z }; };
const free = new Uint8Array(NX * NY); for (let j = 0; j < NY; j++) for (let i = 0; i < NX; i++) { const p = pos(...at(i, j)); free[j * NX + i] = phys.resolve({ ...p }, R, p.y + .35, p.y + 1.78) ? 0 : 1; }
function walk(from) { // distance in metres from a set of cells to everywhere
  const d = new Float32Array(NX * NY).fill(1e9), q = [...from]; q.forEach(c => { d[c] = 0; }); const buckets = [q];
  for (let b = 0; b < buckets.length; b++) for (const c of buckets[b] || []) { if (Math.round(d[c] / FT / S * 5) !== b) continue; const x = c % NX, y = c / NX | 0; for (let a = -1; a < 2; a++) for (let e = -1; e < 2; e++) { const u = x + a, v = y + e, n = v * NX + u; if (!a && !e || u < 0 || v < 0 || u >= NX || v >= NY || !free[n] || !free[y * NX + u] || !free[v * NX + x]) continue; const k = b + (a && e ? 7 : 5), m = k / 5 * S * FT; if (m < d[n] - 1e-6) { d[n] = m; (buckets[k] ??= []).push(n); } } }
  return d;
}
const spots = test => { const out = []; for (let c = 0; c < free.length; c++) if (free[c]) { const p = pos(...at(c % NX, c / NX | 0)); for (let a = 0; a < 8; a++) if (test(p, a * Math.PI / 4)) { out.push(c); break; } } return out; };
const near = (x, y) => (p) => { const [X, , Z] = toWorld(x, y); return Math.hypot(p.x - X, p.z - Z) < 2.2; };
const job = new Packing(), stand = ITEMS.map(i => { const n = near(...i.at); return spots((p, a) => n(p) && job.target(phys, p, a)?.take === i); });
ITEMS.forEach(i => job.take(i)); const drop = spots((p, a) => SUITCASES.some(s => near(...s.at)(p)) && job.target(phys, p, a)?.pack === ITEMS.length);
const home = walk(drop), inside = walk([Math.round((45 + .5) / S) * NX + Math.round((24 + 1) / S)]);
const reachAll = ITEMS.filter((i, n) => !stand[n].some(c => inside[c] < 1e8)); check('everything can be reached and taken', !reachAll.length, reachAll.map(i => i.name).join(', ')); check('the suitcases can be reached', drop.some(c => inside[c] < 1e8));

// shortest trip from each possible last room, past everything, to the suitcases, at running speed plus half a second for every stop
const N = ITEMS.length, RUN = 4.6, away = (c, i) => { const [x, y] = at(c % NX, c / NX | 0); return Math.hypot(x - i.at[0], y - i.at[1]); };
const stop = ITEMS.map((i, n) => stand[n].filter(c => inside[c] < 1e8).reduce((a, b) => away(b, i) < away(a, i) ? b : a)), fromStop = stop.map(c => walk([c])), D = fromStop.map(d => stop.map(c => d[c])), H = stop.map(c => home[c]); // one real place to stand for each thing
const tail = Array.from({ length: 1 << N }, () => new Float32Array(N).fill(1e9)); for (let n = 0; n < N; n++) tail[(1 << N) - 1][n] = H[n];
for (let m = (1 << N) - 2; m > 0; m--) for (let a = 0; a < N; a++) if (m >> a & 1) for (let b = 0; b < N; b++) if (!(m >> b & 1)) tail[m][a] = Math.min(tail[m][a], D[a][b] + tail[m | 1 << b][b]);
const trips = ROOMS.map(r => { const q = rooms.find(o => o[0] === r), c = spots(near((q[1] + q[2]) / 2, (q[3] + q[4]) / 2)).filter(c => { const [x, y] = at(c % NX, c / NX | 0); return roomAt(x, y) === r; }), d = walk(c); return [r, Math.min(...stop.map((s, n) => d[s] + tail[1 << n][n]))]; }).map(([r, m]) => [r, m, m / RUN + (N + 1) * .5]);
const worst = trips.reduce((a, b) => a[2] > b[2] ? a : b), best = trips.reduce((a, b) => a[2] < b[2] ? a : b); console.log(`   best possible time: ${best[2].toFixed(0)} s starting in the ${best[0]}, ${worst[2].toFixed(0)} s (${worst[1].toFixed(0)} m) in the ${worst[0]}`);
check('a perfect run leaves at least a third of the minute spare', worst[2] < WARNING * 2 / 3);

// rules
const g = new Packing(); check('packing with empty hands does nothing', g.pack().length === 0 && g.count('packed') === 0); g.take(ITEMS[0]); g.take(ITEMS[0]); check('taking counts once', g.count('held') === 1 && g.count('held', ITEMS[0].kind) === 1);
g.pack(); check('packed things cannot be taken again', (g.take(ITEMS[0]), g.count('held') === 0 && g.count('packed') === 1 && !g.done)); ITEMS.forEach(i => g.take(i)); g.pack(); check('all nine packed is done', g.done);
check('nothing can be taken through a wall', new Packing().target(phys, pos(22, 33.2), Math.PI / 2)?.take?.id !== 'jug');
g.reset(); check('starting over puts everything back', g.count('packed') === 0 && g.count('held') === 0 && !g.done);
process.exit(bad ? 1 : 0);
