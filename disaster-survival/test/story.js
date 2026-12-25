// Checks the story rules without a browser: every room must be seen, then exactly one minute passes.
import { Story, ROOMS } from '../src/story.js';
import { rooms, roomAt } from '../src/plan.js';
let bad = 0; const check = (name, ok) => { console.log(ok ? 'pass' : 'FAIL', name); if (!ok) bad++; };
console.log(ROOMS.length, 'rooms:', ROOMS.join(', '));
check('every listed room can be stood in', ROOMS.every(n => rooms.some(r => r[0] === n && roomAt((r[1] + r[2]) / 2, (r[3] + r[4]) / 2) === n)));
const s = new Story(); for (let i = 0; i < 100; i++) s.update(1, 'Hall'); check('halls and waiting do not start the clock', s.phase === 'explore' && s.seen.size === 0);
for (const n of ROOMS.slice(1)) { s.update(.02, n); s.update(.02, n); } check('one room missing: still exploring', s.phase === 'explore' && s.unseen.join() === ROOMS[0]);
s.update(.02, ROOMS[0]); check('last room starts the clock at 1:00', s.phase === 'warning' && s.clock === '1:00');
for (let i = 0; i < 590; i++) s.update(.1, 'Hall'); check('one second left after 59', s.phase === 'warning' && s.clock === '0:01');
for (let i = 0; i < 12; i++) s.update(.1, 'Hall'); check('the hurricane arrives after 60', s.phase === 'hurricane' && s.clock === '0:00');
s.update(5, ROOMS[0]); check('and stays', s.phase === 'hurricane'); process.exit(bad ? 1 : 0);
