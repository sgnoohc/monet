// Driving a car with W, A, S and D, what happens on the two bridges, and parking the rental car (no three.js).
import { toWorld, toPlan, FT } from './kit.js';
import { START, BREAK, ACROSS } from './crossing.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), HALF = 2.55, FRONT = 1.62, REAR = 1.455, BASE = FRONT + REAR; // metres: half the car, its axles from the middle
export const TOP = 16, SLOW = 6; // top speed on the road and at the rental lot, metres a second
// The car: x and z of its middle, yaw like the player's (0 looks along +y in the plan), v along the way it points.
export class Drive {
  constructor(phys, { x, y, yaw }, top = TOP) { const [X, , Z] = toWorld(x, y); Object.assign(this, { phys, x: X, z: Z, yaw, top, v: 0, steer: 0, roll: 0, bump: 0, y: 0, pitch: 0 }); this.settle(); }
  get plan() { return toPlan(this.x, this.z); }
  get forward() { return [-Math.sin(this.yaw), -Math.cos(this.yaw)]; }
  // moveY -1 drives forwards, 1 brakes and then reverses; moveX 1 turns right.
  update(dt, { moveX = 0, moveY = 0 }) {
    const gas = clamp(-moveY, -1, 1), v = this.v, turn = clamp(moveX, -1, 1) * (.68 - .57 * clamp(Math.abs(v) / 16, 0, 1)); this.bump = 0;
    if (gas && gas * v < -.05) this.v = v > 0 ? Math.max(0, v - 9 * dt) : Math.min(0, v + 9 * dt); // the other way: brake first
    else if (gas) this.v = clamp(v + gas * 4.6 * Math.max(0, 1 - (v / this.top) ** 2) * dt, -4, this.top); else { const d = (1.1 + .02 * v * v) * dt; this.v = Math.abs(v) < d ? 0 : v - Math.sign(v) * d; }
    this.v -= Math.sign(this.v) * Math.min(Math.abs(this.v), Math.min(7, .13 * v * v) * Math.abs(clamp(moveX, -1, 1)) * dt); // turning slows it down, so holding W and A together still makes a tight turn
    this.steer += clamp(turn - this.steer, -2.4 * dt, 2.4 * dt); const n = Math.max(1, Math.ceil(Math.abs(this.v) * dt / .12)); for (let i = 0; i < n; i++) this.step(dt / n); this.settle(); this.roll += this.v * dt / .4325;
  }
  step(dt) {
    if (!this.v) return; let [fx, fz] = this.forward; const rx = this.x - fx * REAR + fx * this.v * dt, rz = this.z - fz * REAR + fz * this.v * dt; this.yaw -= this.v / BASE * Math.tan(this.steer) * dt; [fx, fz] = this.forward; this.x = rx + fx * REAR; this.z = rz + fz * REAR;
    for (const o of [1.6, 0, -1.6]) { [fx, fz] = this.forward; const p = { x: this.x + fx * o, z: this.z + fz * o }, a = p.x, b = p.z; if (!this.phys.resolve(p, .98, this.y + .35, this.y + 1.7)) continue; const dx = p.x - a, dz = p.z - b, along = dx * fx + dz * fz, side = -dx * fz + dz * fx, k = o * o / (o * o + 1.2); // pushed off something: turn away from it and lose speed
      this.x += dx * (1 - k * .5); this.z += dz * (1 - k * .5); if (o) this.yaw -= side * k / o; const hit = -along * Math.sign(this.v) / dt; if (hit > 0) { const w = Math.min(Math.abs(this.v), hit); this.bump = Math.max(this.bump, w); this.v -= Math.sign(this.v) * w; } this.v *= 1 - Math.min(.5, dt * 1.6); }
  }
  settle() { const [fx, fz] = this.forward, a = this.phys.floorAt(this.x + fx * FRONT, this.z + fz * FRONT), b = this.phys.floorAt(this.x - fx * REAR, this.z - fz * REAR); this.y = (a + b) / 2; this.pitch = Math.atan2(a - b, BASE); }
  // How far north its foremost corner is (plan feet).
  get reach() { const [fx, fz] = this.forward; return toPlan(0, this.z + -Math.abs(fz) * HALF - Math.abs(fx) * .95)[1]; }
}

const DEG = Math.PI / 180, ease = t => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
export const SHOCK = 1.45, FADE = 3, OVER = 3.9; // seconds after the bridge snaps: the live wire lands on the car, the screen goes dark, the end shows
const DARK = .8, AWAY = 2.4, LIGHT = 1.2;
// off: not there. drive: anywhere on the road. snap: the long bridge breaks and the wires come down. dead: electrocuted. across: over the short bridge, the screen goes black (and stays so while `hold`). gone: at the airport.
export class Crossing {
  constructor() { this.stage = 'off'; this.t = 0; this.tries = 0; this.car = null; this.hold = false; }
  go(stage) { this.stage = stage; this.t = 0; }
  start(phys) { this.phys = phys; this.car = new Drive(phys, START); this.slide = 0; this.go('drive'); }
  again() { if (this.stage === 'dead') { this.tries++; this.start(this.phys); } }
  // How far the two broken halves hang down, in radians. The near one holds on; the far one drops into the river.
  get deck() { if (this.stage === 'dead') return [16.5 * DEG, 64 * DEG]; if (this.stage !== 'snap') return [0, 0]; const t = this.t; return [(3.6 * ease((t - .12) / .3) + .5 * Math.sin(t * 17) * Math.exp(-Math.max(0, t - .4) * 5) * (t > .4 ? 1 : 0) + 12.9 * ease((t - .75) / 1.9)) * DEG, (5 * ease((t - .12) / .3) + 59 * clamp((t - .5) / 1.05, 0, 1) ** 2) * DEG]; }
  get shock() { return this.stage === 'snap' ? clamp((this.t - SHOCK) / .12, 0, 1) : 0; } // current through the car
  get black() { return this.stage === 'snap' ? clamp((this.t - FADE) / .6, 0, 1) : this.stage === 'dead' ? 1 : this.stage === 'across' ? Math.min(1, this.t / DARK) : this.stage === 'gone' ? Math.max(0, 1 - this.t / LIGHT) : 0; }
  // Returns 'snap', 'splash', 'shock', 'dead', 'across' or 'arrived' at the moment that happens.
  update(dt, input) {
    const was = this.t, c = this.car; this.t += dt; const now = s => was < s && this.t >= s;
    if (this.stage === 'drive') { c.update(dt, input); if (c.reach >= BREAK.at && c.plan[1] > BREAK.from - 24) { this.v0 = c.v; this.brake = Math.max(6, c.v * c.v / (2 * Math.max(3, (BREAK.stop - c.reach) * FT))); this.go('snap'); return 'snap'; } if (c.plan[1] <= ACROSS) { this.go('across'); return 'across'; } }
    if (this.stage === 'across') { c.update(dt, { moveY: this.t > DARK ? 0 : c.v < 0 ? 1 : -1 }); if (this.t >= AWAY && !this.hold) { this.go('gone'); return 'arrived'; } }
    if (this.stage === 'snap') { // tyres lock, then the car slowly slides on the tilting deck, but never reaches the edge
      c.v = Math.sign(c.v) * Math.max(0, Math.abs(c.v) - this.brake * dt); c.steer *= Math.exp(-dt * 3); c.step(dt); c.roll += c.v * dt * .1; this.slide = 1.1 * ease((this.t - 1.2) / 2.4);
      if (now(1.3)) return 'splash'; if (now(SHOCK)) return 'shock'; if (this.t >= OVER) { this.go('dead'); return 'dead'; } }
  }
}

// Bringing the rental car back: drive it into the marked space, then unload. park: on the way. out: getting out, the screen goes dark. done: on foot.
export const PARKED = { y: -71.4 }, OUT = 1.1;
export class Return {
  constructor() { this.stage = 'off'; this.t = 0; this.car = null; this.bay = null; }
  go(stage) { this.stage = stage; this.t = 0; }
  start(phys, from, bay) { this.bay = bay; this.car = new Drive(phys, from, SLOW); this.go('park'); }
  get parked() { if (this.stage !== 'park') return false; const [x, y] = this.car.plan; return Math.abs(x - this.bay.x) < 3.6 && Math.abs(y - PARKED.y) < 5 && Math.abs(this.car.forward[1]) > .9 && Math.abs(this.car.v) < .6; }
  get black() { return this.stage === 'out' ? Math.min(1, this.t / .6) : this.stage === 'done' ? Math.max(0, 1 - this.t / LIGHT) : 0; }
  update(dt, input) { this.t += dt; if (this.stage === 'park') this.car.update(dt, input); if (this.stage === 'out' && this.t >= OUT) { this.go('done'); return 'done'; } }
}

// The last step: the plane has landed, choose where to drive, and be home. choose and drive happen on a black screen.
export const HOMES = [{ id: 'home', name: 'home' }];
export class Homeward {
  constructor() { this.stage = 'off'; this.t = 0; this.pick = 0; }
  go(stage) { this.stage = stage; this.t = 0; }
  move(by) { this.pick = Math.max(0, Math.min(HOMES.length - 1, this.pick + by)); }
  choose() { if (this.stage === 'choose') this.go('drive'); }
  get black() { return this.stage === 'choose' || this.stage === 'drive' ? 1 : this.stage === 'done' ? Math.max(0, 1 - this.t / LIGHT) : 0; }
  update(dt) { this.t += dt; if (this.stage === 'drive' && this.t >= AWAY) { this.go('done'); return 'home'; } }
}
