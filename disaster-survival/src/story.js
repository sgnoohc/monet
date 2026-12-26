// The story so far: look around the whole house, then a minute and a half of warning, then the hurricane, unless they drive away first.
// Only rules and time live here; the page shows them, and sky and sound can follow `phase` later.
import { rooms } from './plan.js';

// Every room counts except halls and closets.
export const ROOMS = [...new Set(rooms.map(r => r[0]))].filter(n => !/hall|closet|shower/i.test(n));
export const WARNING = 90; // seconds between the last room and the hurricane
export const LIGHTNING = 30; // lightning starts this many seconds before it arrives
export const AIRPORT = .5; // the weather at the airport, on the edge of the storm: some rain and wind

export class Story {
  constructor() { this.phase = 'explore'; this.seen = new Set(); this.left = WARNING; } // explore, warning, then hurricane, or away (driving) and there (at the airport; boarding.js takes over)
  get unseen() { return ROOMS.filter(n => !this.seen.has(n)); }
  update(dt, room) { // call only while playing, so pausing also stops the clock
    if (this.phase === 'explore') { if (ROOMS.includes(room)) this.seen.add(room); if (!this.unseen.length) this.phase = 'warning'; }
    else if (this.phase === 'warning') { this.left = Math.max(0, this.left - dt); if (!this.left) this.phase = 'hurricane'; }
  }
  leave() { if (this.phase === 'warning') this.phase = 'away'; } // stops the clock
  arrive() { if (this.phase === 'away') this.phase = 'there'; }
  get storm() { return this.phase === 'explore' ? 0 : this.phase === 'there' ? AIRPORT : 1 - this.left / WARNING; } // how far the storm has come, 0 to 1
  get lightning() { return this.phase === 'hurricane' || this.phase === 'warning' && this.left <= LIGHTNING ? Math.max(.001, 1 - this.left / LIGHTNING) : 0; } // 0: none, then from far away to 1: close by
  get clock() { const s = Math.ceil(this.left); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
}
