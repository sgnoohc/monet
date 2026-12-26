// At the airport: suitcases through the x-ray machine, the player through the body scanner, then one of three flights: through
// the gate door, down the jet bridge and to seat B22 (no three.js).
import { toWorld, toPlan } from './kit.js';
import { MINE } from './plane.js';
import { GATES, BELT, SCAN } from './airport.js';

const REACH = 1.9, STILL = .42, HOLD = 1.6, RIDE = 6.2, DARK = .7, END = 2.2, LIGHT = 1.2, INSIDE = 2.6, LEAVE = 7.4, STUCK = 6.6; // metres, metres, then seconds
const at = (x, y) => { const [X, , Z] = toWorld(x, y); return { x: X, z: Z }; };
export const BELT_IN = at(BELT.x, BELT.in0 + 1.6), STOPS = [68, 65.4, 62.8].map(y => at(BELT.x, y).z), BELT_OUT = at(BELT.x, 66.5), SCANNER = at(SCAN.x, SCAN.y);
export class Boarding {
  // off: not at the airport. bags: suitcases go on the belt. body: walk into the scanner. scan: stand still in it. collect: pick the
  // suitcases up. gates: pick a flight. open: its door is open. enter: the player walked through and the screen goes dark. aboard: inside the
  // plane, on the way to the seat. seated: in it. board: the screen goes dark again. gone: the right flight got away and lands somewhere else. lost: the wrong one could not.
  constructor() { this.stage = 'off'; this.hold = false; this.t = 0; // hold: stay dark until the next airport is ready
    this.ride = 0; this.gate = null; this.tries = 0; this.gates = GATES; }
  start(gates = GATES) { this.gates = gates; this.gate = null; this.ride = 0; this.hold = false; this.go('bags'); } // at an airport: from its security checkpoint on
  go(stage) { this.stage = stage; this.t = 0; }
  get way() { return { in: ['body', 'scan'].includes(this.stage), out: ['collect', 'gates', 'open', 'enter', 'board', 'gone', 'lost'].includes(this.stage) }; } // which scanner doors are open
  get bagsOut() { return this.ride >= RIDE; }
  target(p, yaw) { // what the use button does here
    const near = (q, r) => { const dx = q.x - p.x, dz = q.z - p.z, l = Math.hypot(dx, dz) || 1; return l < r && (l < .5 || (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / l > .25); };
    if (this.stage === 'bags') return near(BELT_IN, REACH) ? { belt: true } : null;
    if (this.stage === 'collect') return this.bagsOut && p.z < SCANNER.z && near(BELT_OUT, REACH) ? { collect: true } : null;
    if (this.stage === 'gates') { const g = this.gates.find(g => g.status !== 'Cancelled' && near(at(...g.door), 2.6)); return g ? { board: g } : null; }
    if (this.stage === 'aboard') { const [x, y] = toPlan(p.x, p.z); return Math.abs(y - MINE.y + .3) < 1.9 && Math.abs(x) < 1.2 ? { sit: true } : null; }
    return null;
  }
  board(g) { if (this.stage !== 'gates') return; this.gate = g; this.go('open'); }
  sit() { if (this.stage === 'aboard') this.go('seated'); }
  past(p) { const g = this.gate, [x, y] = toPlan(p.x, p.z), a = g.turn * Math.PI / 180; return [(y - g.door[1]) * Math.cos(a) - (x - g.door[0]) * Math.sin(a), Math.hypot(x - g.door[0], y - g.door[1])]; } // feet beyond the gate door, and from it
  again() { if (this.stage !== 'lost') return; this.tries++; this.gate = null; this.go('gates'); }
  get black() { return this.stage === 'enter' ? Math.min(1, this.t / DARK) : this.stage === 'aboard' ? Math.max(0, 1 - this.t / LIGHT) : this.stage === 'board' ? Math.min(1, this.t / DARK) : this.stage === 'gone' ? Math.max(0, 1 - this.t / LIGHT) : 0; }
  // Returns 'scanned', 'enter', 'aboard', 'board', 'gone' or 'lost' at the moment that happens.
  update(dt, p) {
    this.t += dt; if (['body', 'scan', 'collect'].includes(this.stage)) this.ride += dt;
    const inside = Math.hypot(p.x - SCANNER.x, p.z - SCANNER.z) < STILL;
    if (this.stage === 'body' && inside) this.go('scan'); else if (this.stage === 'scan') { if (!inside) this.go('body'); else if (this.t >= HOLD) { this.go('collect'); return 'scanned'; } }
    if (this.stage === 'open') { const [v, d] = this.past(p); if (v > INSIDE) { this.go('enter'); return 'enter'; } if (v < 0 && d > 16) { this.gate = null; this.go('gates'); } } // walked away: the door closes
    if (this.stage === 'enter' && this.t >= DARK + .5 && !this.hold) { this.go('aboard'); return 'aboard'; }
    if (this.stage === 'seated' && this.t >= (this.gate.leaves ? LEAVE : STUCK)) { this.go('board'); return 'board'; }
    if (this.stage === 'board' && this.t >= END && !this.hold) { this.go(this.gate.leaves ? 'gone' : 'lost'); return this.stage; }
  }
}
