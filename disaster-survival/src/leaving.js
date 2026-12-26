// Getting away: where the car stands, the way to it, where it can go, and what happens when (no three.js).
import { toWorld, FT } from './kit.js';

// A 2022 Rivian R1S, nose to the garage. x: middle of the car, nose: how far its front is from the house (plan feet).
export const CAR = { name: 'Rivian R1S', x: 9.6, nose: -2.7, length: 5.1, width: 2.02, height: 1.89 }; // sizes in metres
// The green trail: from the suitcases, through the hall and the front door, round to the back of the car (plan feet).
export const TRAIL = [[34.2, 56.4], [25.3, 47], [23.9, 42], [23.9, 13], [23.9, -3.4], [22.3, -5.6], [17.6, -6.2], [15.9, -8.2], [15.6, -18.4], [13.9, -21.4], [10.4, -21.6]];
export const PLACES = [{ id: 'airport', name: 'Airport' }, { id: null, name: 'Stay here' }]; // more places go here

export const LOAD = 2.9; const NEAR = 2, DARK = .8, ARRIVE = 2.3, LIGHT = 3.4; // metres; seconds
// Is someone at `p`, facing `yaw`, next to the car and looking at it? A car with turn 180 points the other way.
export const midOf = c => { const [x, , z] = toWorld(c.x, c.nose); return [x, z + (c.turn ? -1 : 1) * c.length / 2]; };
export function atCar(c, p, yaw) {
  const [x, mid] = midOf(c), z0 = mid - c.length / 2, z1 = mid + c.length / 2, h = c.width / 2, dx = Math.max(x - h, Math.min(x + h, p.x)) - p.x, dz = Math.max(z0, Math.min(z1, p.z)) - p.z, l = Math.hypot(dx, dz);
  const mx = x - p.x, mz = Math.max(z0 + 1, Math.min(z1 - 1, p.z)) - p.z, m = Math.hypot(mx, mz) || 1; return l <= NEAR && (mx * -Math.sin(yaw) + mz * -Math.cos(yaw)) / m >= .2;
}
export class Leaving {
  // packing: not yet. haul: suitcases roll behind the player. load: they go in. ready: get in. choose: where to? drive: the screen goes black. there: arrived.
  constructor() { this.reset(); }
  reset() { this.stage = 'packing'; this.t = 0; this.pick = 0; this.place = null; this.hold = false; } // hold: stay dark until the next place is ready
  go(stage) { this.stage = stage; this.t = 0; }
  // What the use button does at the car, or null when out of reach, facing away or behind the garage door.
  target(p, yaw) {
    if (this.stage !== 'haul' && this.stage !== 'ready' || p.z < 0 || !atCar(CAR, p, yaw)) return null;
    return this.stage === 'haul' ? { load: true } : { drive: true };
  }
  move(by) { this.pick = Math.max(0, Math.min(PLACES.length - 1, this.pick + by)); }
  choose() { const p = PLACES[this.pick]; this.pick = 0; if (!p.id) { this.go('ready'); return null; } this.place = p; this.go('drive'); return p; }
  get black() { return this.stage !== 'drive' ? 0 : Math.min(1, this.t / DARK, Math.max(0, (LIGHT - this.t) / (LIGHT - ARRIVE))); } // 0 clear, 1 black
  // Returns 'loaded' or 'arrive' at the moment that happens.
  update(dt) {
    const was = this.t; this.t += dt; if (this.stage === 'drive' && this.hold) this.t = Math.min(this.t, ARRIVE - .01);
    if (this.stage === 'load' && this.t >= LOAD) { this.go('ready'); return 'loaded'; }
    if (this.stage === 'drive') { if (was < ARRIVE && this.t >= ARRIVE) return 'arrive'; if (this.t >= LIGHT) this.go('there'); }
  }
}
// Keeps people from walking through the car: a tall box for the cabin, a lower one for the hood.
export function blockCar(phys, c = CAR) { const [x, , z] = toWorld(c.x, c.nose), s = c.turn ? -1 : 1, h = c.width / 2 - .02, y = -.6; return [phys.addBox(x, z + .75 * s, h - .06, .72, 0, y, 1.1), phys.addBox(x, z + 3.25 * s, h, 1.82, 0, y, 1.7)]; }
// The trail as evenly spaced points with rounded corners, in world metres, each with its distance from the start.
export function trail(phys, path = TRAIL, step = .12) {
  const pts = [], N = path.length, at = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t], raw = [path[0]];
  for (let i = 1; i < N - 1; i++) { const p = path[i], near = q => { const l = Math.hypot(q[0] - p[0], q[1] - p[1]); return at(p, q, Math.min(.45, 2.2 / l)); }, a = near(path[i - 1]), b = near(path[i + 1]); for (let k = 0; k <= 8; k++) raw.push(at(at(a, p, k / 8), at(p, b, k / 8), k / 8)); }
  raw.push(path[N - 1]); let along = 0, next = 0;
  for (let i = 1; i < raw.length; i++) { const l = Math.hypot(raw[i][0] - raw[i - 1][0], raw[i][1] - raw[i - 1][1]) * FT; while (next <= along + l) { const [x, y] = at(raw[i - 1], raw[i], l ? (next - along) / l : 0), [X, , Z] = toWorld(x, y); pts.push({ x: X, y: phys.floorAt(X, Z), z: Z, d: next }); next += step; } along += l; }
  return pts;
}
