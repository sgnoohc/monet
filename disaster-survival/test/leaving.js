// Checks the way out without a browser: the trail can be walked, the car can be used, and there is time to leave.
import { buildWorld, toWorld, FT } from '../src/house.js';
import { zoneAt } from '../src/plan.js';
import { WARNING, Story } from '../src/story.js';
import { block, SUITCASES } from '../src/packing.js';
import { Leaving, CAR, PLACES, TRAIL, blockCar, trail } from '../src/leaving.js';
let bad = 0; const check = (name, ok, more = '') => { console.log(ok ? 'pass' : 'FAIL', name, more); if (!ok) bad++; };
const { phys, doors } = buildWorld(); block(phys); blockCar(phys); const pts = trail(phys), end = pts[pts.length - 1], hits = () => pts.filter(p => phys.resolve({ ...p }, .28, p.y + .35, p.y + 1.78));
const shut = hits(); doors.forEach(d => { d.solid.on = false; if (d.leaf) d.leaf.on = true; }); const blocked = hits(); check('nothing stands on the trail', !blocked.length, blocked.slice(0, 3).map(p => `${(p.x / FT + 20).toFixed(1)},${(-p.z / FT).toFixed(1)}`).join(' '));
check('the front door is the only door in the way', shut.length > 0 && shut.every(p => Math.abs(-p.z / FT - 11.05) < 2), shut.length); check('no gaps and no big steps', pts.every((p, i) => !i || Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z) < .2 && Math.abs(p.y - pts[i - 1].y) < .3));
const near = (p, [x, y]) => { const [X, , Z] = toWorld(x, y); return Math.hypot(p.x - X, p.z - Z); }; check('it starts at the suitcases', SUITCASES.some(s => near(pts[0], s.at) < 1.5)); console.log(`   trail: ${end.d.toFixed(1)} m, ${(end.d / 4.6).toFixed(0)} s at a run`);
// the car
const [cx, , cz] = toWorld(CAR.x, CAR.nose), at = (dx, dz) => ({ x: cx + dx, y: 0, z: cz + dz }), yawTo = p => Math.atan2(-(cx - p.x), -(cz + CAR.length / 2 - p.z)), l = new Leaving();
check('it fits on the driveway', CAR.x * FT - CAR.width / 2 > 2.4 * FT && CAR.x * FT + CAR.width / 2 < 18.8 * FT && CAR.nose < -1 && CAR.nose * FT - CAR.length > -22.4 * FT); check('it does nothing before packing is done', !l.target(end, yawTo(end)));
l.go('haul'); check('it can be loaded from the end of the trail', l.target(end, yawTo(end))?.load); check('and from either side', [-1.5, 1.5].every(d => l.target(at(d, 3), yawTo(at(d, 3)))?.load)); check('not from afar, facing away or from inside the garage', !l.target(at(0, CAR.length + 3), 0) && !l.target(end, yawTo(end) + Math.PI) && !l.target(at(0, -1.2), Math.PI) && zoneAt(CAR.x, .5) !== 'out');
l.go('load'); check('cannot drive while loading', !l.target(end, yawTo(end))); let said = null, t = 0; while (!said && t < 9) { said = l.update(.05); t += .05; } check('loading ends', said === 'loaded' && l.stage === 'ready', t.toFixed(1) + ' s'); check('then the car asks where to', l.target(end, yawTo(end))?.drive);
l.go('choose'); check('the airport comes first', PLACES[l.pick].id === 'airport'); l.move(1); l.move(9); check('staying goes back to the car', l.choose() === null && l.stage === 'ready'); l.go('choose'); l.move(-1); check('the airport starts the drive', l.choose()?.id === 'airport' && l.stage === 'drive' && l.black === 0);
let dark = 0, arrived = 0; for (let i = 0; i < 200; i++) { const e = l.update(.02); if (e === 'arrive') { arrived++; dark = l.black; } } check('it arrives once, while the screen is black', arrived === 1 && dark > .99); check('and the picture comes back', l.stage === 'there' && l.black === 0);
const s = new Story(); s.phase = 'warning'; s.update(30, ''); s.leave(); s.update(30, ''); check('leaving stops the clock and holds the storm', s.left === WARNING - 30 && Math.abs(s.storm - 30 / WARNING) < 1e-9); s.arrive(); check('the airport is on the edge of the storm', s.storm === .5 && s.lightning === 0 && s.phase === 'there'); const late = new Story(); late.phase = 'warning'; late.update(WARNING, ''); late.leave(); check('too late once the hurricane is here', late.phase === 'hurricane');
check('a perfect packing run leaves time for the way out', 25 + end.d / 4.6 + 3 + 3 < WARNING * 2 / 3);
process.exit(bad ? 1 : 0);
