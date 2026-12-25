// The story so far: look around the whole house, then a one-minute warning, then the hurricane.
// Only rules and time live here; the page shows them, and sky and sound can follow `phase` later.
import { rooms } from './plan.js';

// Every room counts except halls and closets.
export const ROOMS = [...new Set(rooms.map(r => r[0]))].filter(n => !/hall|closet|shower/i.test(n));
export const WARNING = 60; // seconds between the last room and the hurricane

export class Story {
  constructor() { this.phase = 'explore'; this.seen = new Set(); this.left = WARNING; } // explore, warning, hurricane
  get unseen() { return ROOMS.filter(n => !this.seen.has(n)); }
  update(dt, room) { // call only while playing, so pausing also stops the clock
    if (this.phase === 'explore') { if (ROOMS.includes(room)) this.seen.add(room); if (!this.unseen.length) this.phase = 'warning'; }
    else if (this.phase === 'warning') { this.left = Math.max(0, this.left - dt); if (!this.left) this.phase = 'hurricane'; }
  }
  get clock() { const s = Math.ceil(this.left); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
}
