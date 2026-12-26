// Checks the second airport without a browser: the way from the plane to the rental cars is open, nobody can leave the lot on foot, and the rules for renting.
import { build, START, DOOR, DESK, CARS, TRAILS, GATES, SCAN, VENDING, CITY, roomAt } from '../src/arrival.js';
import { GATES as FLIGHTS, VENDING as FIRST, scannerDoors } from '../src/airport.js';
import { Rental } from '../src/rental.js';
import { blockCar, trail } from '../src/leaving.js';
import { toWorld, toPlan } from '../src/kit.js';
let bad = 0; const check = (name, ok, more = '') => { console.log(ok ? 'pass' : 'FAIL', name, more); if (!ok) bad++; };
const { phys } = build(), [way, out] = scannerDoors(phys), R = .22, D = .1; way.on = out.on = true; CARS.forEach(c => blockCar(phys, c));
function reach([x, y], up = 0) { const [X, , Z] = toWorld(x, y), seen = new Map(), todo = [[0, 0]]; seen.set('0,0', [X, Z]); while (todo.length) { const [i, j] = todo.pop(); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const k = (i + a) + ',' + (j + b); if (seen.has(k)) continue; const p = { x: X + (i + a) * D, y: up, z: Z + (j + b) * D }, q = { ...p }; phys.resolve(q, R, up + .35, up + 1.78); if (Math.hypot(q.x - p.x, q.z - p.z) > .015) { seen.set(k, null); continue; } seen.set(k, [p.x, p.z]); todo.push([i + a, j + b]); } } return [...seen.values()].filter(Boolean).map(([a, b]) => toPlan(a, b)); }
const near = (list, q, r = 1.2) => list.some(p => Math.hypot(p[0] - q[0], p[1] - q[1]) < r), all = reach([START.x, START.y]);
check('the exit lane leads past the closed security', near(all, [0, 40]) && near(all, [20, 20])); check('the closed scanner cannot be used', !near(all, [SCAN.x, SCAN.y], .4));
check('the front doors lead outside', near(all, [DOOR.x, -6])); check('the street can be crossed', near(all, [20, -28])); check('the rental desk can be reached', near(all, [DESK.x, DESK.y + 3], .8));
const back = c => TRAILS[CARS.indexOf(c)].at(-1); for (const c of CARS) check(`the back of the ${c.name} can be reached`, near(all, back(c), 1.5));
const edge = l => l.filter(([x, y]) => y < -113 || x < -40 || x > 80 || (y < 0 && y > -46 && (x < -38 || x > 78)) || (y > .6 && roomAt(x, y) === 'Outside')); check('nobody can walk off the lot, or onto the runway', !edge(all).length, edge(all).slice(0, 3).join(' | '));
{ const high = edge(reach([START.x, START.y], .55)); check('not even by jumping', !high.length, high.slice(0, 3).join(' | ')); }
for (const v of VENDING) { const a = v.turn * Math.PI / 180; check(`the ${v.sells} machine at ${v.x}, ${v.y} is not walled off`, near(all, [v.x - Math.sin(a) * 4.4, v.y + Math.cos(a) * 4.4], 1.6)); }
check('more vending machines than at the first airport', VENDING.length > FIRST.length * 2, `${VENDING.length} against ${FIRST.length}`);
check('it is outside Florida, and it is where the American flight goes', !/Florida/.test(CITY) && CITY.startsWith(FLIGHTS.find(g => g.leaves).city)); check('nothing leaves from here', GATES.every(g => !g.leaves || g.status === 'Arrived') && GATES.filter(g => g.status === 'Cancelled').length === 2);
for (const c of CARS) { const p = trail(phys, TRAILS[CARS.indexOf(c)], .1); check(`the green trail to the ${c.name} is free`, p.every(q => { const [x, y] = toPlan(q.x ?? q[0], q.z ?? q[2]); return near(all, [x, y], .5); })); }
// the rules
const at = (x, y) => { const [X, , Z] = toWorld(x, y); return { x: X, y: 0, z: Z }; }, desk = at(DESK.x, DESK.y + 3), r = new Rental(), end = at(...back(CARS[1])), other = at(...back(CARS[0])); check('nothing happens before landing', !r.target(desk, 0)); r.go('find');
check('a car can be rented at the desk', [Math.PI, 0].filter(a => r.target(desk, a)?.rent).length === 1); const face = r.target(desk, Math.PI) ? Math.PI : 0; check('not from across the lot', !r.target(at(20, -50), face) && !r.target(end, face)); check('cars are locked until then', [0, 1, 2, 3].every(q => !r.target(end, q * Math.PI / 2)));
r.go('choose'); r.move(-1); check('the list stops at the ends', r.pick === 0); r.move(1); check('choosing takes that car', r.choose() === CARS[1] && r.stage === 'haul'); const turn = [0, 1, 2, 3].map(q => q * Math.PI / 2), hit = p => turn.map(q => r.target(p, q)).find(Boolean);
check('the suitcases go in that car', hit(end)?.stow === CARS[1]); check('and in no other', !hit(other)?.stow); check('another car can still be picked at the desk', r.target(desk, face)?.rent); r.go('load'); check('cannot drive while loading', !hit(end)); let e, t = 0; while (!(e = r.update(.05)) && t < 9) t += .05; check('loading ends', e === 'loaded' && r.stage === 'ready', t.toFixed(1) + ' s');
check('then it can drive away', hit(end)?.away === CARS[1] && !hit(other) && !r.target(desk, face)); r.go('drive'); let n = 0, dark = 0; for (let i = 0; i < 200; i++) if (r.update(.02) === 'done') { n++; dark = r.black; } check('the screen is black when it ends, once', n === 1 && dark === 1 && r.stage === 'done');
process.exit(bad ? 1 : 0);
