// The view while driving: a camera that follows the car and can look around it, or the view over the hood.
const wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), BACK = 6.9, LOW = -.19;
export class Driver {
  constructor() { this.reset(0); }
  reset(yaw) { this.yaw = yaw; this.turn = 0; this.tilt = 0; this.idle = 9; this.d = BACK; this.shake = 0; this.hood = false; }
  // car: { x, y, z, yaw, pitch }. v: its speed. Without looking around for a moment, the view swings back behind the car.
  update(dt, car, v, i, cam, phys, time = 0) {
    if (i.view) this.hood = !this.hood; if (i.lookX || i.lookY) this.idle = 0; else this.idle += dt; this.turn = wrap(this.turn - i.lookX); this.tilt = clamp(this.tilt - i.lookY, -.75, .8); if (this.idle > 1.3 && Math.abs(v) > 1) { const k = Math.exp(-dt * 2); this.turn *= k; this.tilt *= k; }
    this.yaw += wrap(car.yaw - this.yaw) * (1 - Math.exp(-dt * 5)); this.shake *= Math.exp(-dt * 2.2); const s = this.shake, sx = s * Math.sin(time * 31), sy = s * Math.sin(time * 37 + 1);
    if (this.hood) { const f = 1.02, a = car.yaw + this.turn; cam.position.set(car.x - Math.sin(car.yaw) * f + sx, car.y + 1.62 + Math.sin(car.pitch) * f + sy, car.z - Math.cos(car.yaw) * f); cam.rotation.set(car.pitch - .06 + this.tilt, a, 0, 'YXZ'); return; }
    const a = this.yaw + this.turn, p = clamp(LOW + this.tilt, -1.2, .16), c = Math.cos(p), dx = -Math.sin(a) * c, dy = Math.sin(p), dz = -Math.cos(a) * c, y = car.y + 1.42, room = phys.ray(car.x, y, car.z, -dx, -dy, -dz, BACK + .3) - .3, d = Math.max(5.4, Math.min(BACK, room, dy > 1e-3 ? (y - car.y - .4) / dy : 99)); this.d = d < this.d ? d : this.d + (d - this.d) * (1 - Math.exp(-dt * 3));
    cam.position.set(car.x - dx * this.d + sx, y - dy * this.d + sy, car.z - dz * this.d); cam.rotation.set(p, a, 0, 'YXZ');
  }
}
