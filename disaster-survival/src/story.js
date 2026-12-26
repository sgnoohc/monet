// The story so far: look around the whole house, then a minute and a half of warning, then the hurricane.
// Whoever is still at the house by then dies; whoever drives away in time goes on to the airport, and from there to another one.
// Only rules and time live here; the page shows them, and sky and sound can follow `phase` later.
import { rooms } from './plan.js';

// Every room counts except halls and closets.
export const ROOMS = [...new Set(rooms.map(r => r[0]))].filter(n => !/hall|closet|shower/i.test(n));
export const WARNING = 90; // seconds between the last room and the hurricane
export const LIGHTNING = 30; // lightning starts this many seconds before it arrives
export const AIRPORT = .5; // the weather at the airport, on the edge of the storm: some rain and wind
export const LANDED = .66; // and where the flight lands: the hurricane is close
const HERE = 1.8, DARK = .8, DEAD = 3; // after it reaches the house: seconds until the screen darkens, how long that takes, and when the end shows

export class Story {
  constructor() { this.phase = 'explore'; this.seen = new Set(); this.left = WARNING; this.over = 0; } // explore, warning, then hurricane; or away (driving), there (at the airport; boarding.js takes over) and landed (at the next one; rental.js does)
  get unseen() { return ROOMS.filter(n => !this.seen.has(n)); }
  update(dt, room) { // call only while playing, so pausing also stops the clock
    if (this.phase === 'explore') { if (ROOMS.includes(room)) this.seen.add(room); if (!this.unseen.length) this.phase = 'warning'; }
    else if (this.phase === 'warning') { this.left = Math.max(0, this.left - dt); if (!this.left) this.phase = 'hurricane'; }
    else if (this.phase === 'hurricane') this.over += dt;
  }
  leave() { if (this.phase === 'warning') this.phase = 'away'; } // stops the clock
  arrive() { if (this.phase === 'away') this.phase = 'there'; }
  land() { if (this.phase === 'there') this.phase = 'landed'; }
  get caught() { return this.phase === 'hurricane' && this.over >= DEAD; } // the hurricane reached them at the house
  get black() { return this.phase === 'hurricane' ? Math.max(0, Math.min(1, (this.over - HERE) / DARK)) : 0; }
  again() { if (this.phase !== 'hurricane') return; this.phase = 'warning'; this.left = WARNING; this.over = 0; } // the rooms stay seen; the countdown starts over
  get storm() { return this.phase === 'explore' ? 0 : this.phase === 'there' ? AIRPORT : this.phase === 'landed' ? LANDED : 1 - this.left / WARNING; } // how far the storm has come, 0 to 1
  get lightning() { return this.phase === 'hurricane' || this.phase === 'warning' && this.left <= LIGHTNING ? Math.max(.001, 1 - this.left / LIGHTNING) : 0; } // 0: none, then from far away to 1: close by
  get clock() { const s = Math.ceil(this.left); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
}
