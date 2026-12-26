// Checks the story rules without a browser: every room must be seen, then exactly the warning time passes.
import { Story, ROOMS, WARNING, LIGHTNING } from '../src/story.js';
import { rooms, roomAt } from '../src/plan.js';
let bad = 0; const check = (name, ok) => { console.log(ok ? 'pass' : 'FAIL', name); if (!ok) bad++; };
console.log(ROOMS.length, 'rooms:', ROOMS.join(', '));
check('every listed room can be stood in', ROOMS.every(n => rooms.some(r => r[0] === n && roomAt((r[1] + r[2]) / 2, (r[3] + r[4]) / 2) === n)));
const s = new Story(); for (let i = 0; i < 100; i++) s.update(1, 'Hall'); check('halls and waiting do not start the clock', s.phase === 'explore' && s.seen.size === 0);
for (const n of ROOMS.slice(1)) { s.update(.02, n); s.update(.02, n); } check('one room missing: still exploring', s.phase === 'explore' && s.unseen.join() === ROOMS[0]);
s.update(.02, ROOMS[0]); check('last room starts the clock at 1:30', s.phase === 'warning' && s.clock === '1:30' && s.storm === 0);
for (let i = 0; i < 5 * WARNING; i++) s.update(.1, 'Hall'); check('the storm is half way at half time', Math.abs(s.storm - .5) < .001);
{ const q = new Story(); let none = true, first = 0; none = q.lightning === 0; q.phase = 'warning'; while (q.phase === 'warning') { q.update(.1, 'Hall'); if (q.lightning && !first) first = q.left; if (q.left > LIGHTNING + .01 && q.lightning) none = false; } check('lightning only in the last 30 seconds, and it stays', none && Math.abs(first - 30) < .11 && q.lightning === 1); q.phase = 'there'; check('none at the airport, just some rain and wind', q.lightning === 0 && q.storm > .3 && q.storm < .6); }
for (let i = 0; i < 5 * WARNING - 9; i++) s.update(.1, 'Hall'); check('one second left after 89', s.phase === 'warning' && s.clock === '0:01');
for (let i = 0; i < 12; i++) s.update(.1, 'Hall'); check('the hurricane arrives after 90', s.phase === 'hurricane' && s.clock === '0:00' && s.storm === 1);
check('not dead at once', !s.caught && s.black === 0); s.update(5, ROOMS[0]); check('and it reaches whoever is still at the house', s.phase === 'hurricane' && s.caught && s.black === 1);
s.again(); check('trying again gives the full time back', s.phase === 'warning' && s.clock === '1:30' && s.storm === 0 && !s.caught && s.black === 0 && s.unseen.length === 0);
s.update(9, 'Hall'); s.leave(); s.update(200, 'Hall'); check('whoever drives off in time is safe', !s.caught && s.phase === 'away'); s.again(); check('and cannot start over', s.phase === 'away'); const fair = s.arrive() ?? s.storm; s.land(); check('the storm is worse where the flight lands', s.phase === 'landed' && s.storm > fair && s.storm < 1 && s.lightning === 0 && !s.caught);
process.exit(bad ? 1 : 0);
