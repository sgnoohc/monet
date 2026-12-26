// After landing: walk to the rental desk, pick a car, load the suitcases and drive away (no three.js).
import { toWorld } from './kit.js';
import { CARS, DESK } from './arrival.js';
import { atCar, LOAD } from './leaving.js';

const REACH = 2.1, DARK = .8, AWAY = 2.6; // metres, then seconds
const [dx, , dz] = toWorld(DESK.x, DESK.y);
export class Rental {
  // off: not there yet. find: go to the desk. choose: which car? haul: take the suitcases to it. load: they go in. ready: get in. drive: the screen goes black (and stays so while `hold`). done: on the road.
  constructor() { this.stage = 'off'; this.hold = false; this.t = 0; this.pick = 0; this.car = null; }
  go(stage) { this.stage = stage; this.t = 0; }
  target(p, yaw) { // what the use button does here
    if (this.car && this.stage === 'haul' && atCar(this.car, p, yaw)) return { stow: this.car }; if (this.stage === 'ready' && atCar(this.car, p, yaw)) return { away: this.car };
    if (this.stage !== 'find' && this.stage !== 'haul') return null; const x = Math.max(-1.5, Math.min(1.5, p.x - dx)) + dx - p.x, z = dz - p.z, l = Math.hypot(x, z) || 1; // anywhere along the counter
    return l < REACH && (x * -Math.sin(yaw) + z * -Math.cos(yaw)) / l > .3 ? { rent: true } : null;
  }
  move(by) { this.pick = Math.max(0, Math.min(CARS.length - 1, this.pick + by)); }
  choose() { this.car = CARS[this.pick]; this.go('haul'); return this.car; }
  get black() { return this.stage === 'drive' ? Math.min(1, this.t / DARK) : this.stage === 'done' ? Math.max(0, 1 - this.t / 1.2) : 0; }
  // Returns 'loaded' or 'done' at the moment that happens.
  update(dt) { this.t += dt; if (this.stage === 'load' && this.t >= LOAD) { this.go('ready'); return 'loaded'; } if (this.stage === 'drive' && this.t >= AWAY && !this.hold) { this.go('done'); return 'done'; } }
}
