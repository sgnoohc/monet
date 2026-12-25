// The player: body, walk animation, movement and the first/third person camera.
import { THREE } from './render.js';

const M = (color) => new THREE.MeshStandardMaterial({ color, roughness: .85 });
export class Player {
  constructor(scene, phys, start) {
    this.phys = phys; this.pos = new THREE.Vector3(start.x, 0, start.z); this.pos.y = phys.floorAt(start.x, start.z);
    this.yaw = start.yaw; this.pitch = -.08; this.face = start.yaw; this.vy = 0; this.speed = 0; this.phase = 0; this.grounded = true;
    this.first = false; this.dist = 3.4; this.radius = .28; this.eye = this.pos.y + 1.62;
    this.build(scene);
  }
  build(scene) {
    const g = this.body = new THREE.Group(); scene.add(g);
    const skin = M('#c98f6b'), shirt = M('#d9762b'), jeans = M('#33435c'), shoe = M('#26262a'), hair = M('#2b1f18'), pack = M('#3c5a4a');
    const cap = (r, l, m, p, x, y, z) => { const o = new THREE.Mesh(new THREE.CapsuleGeometry(r, l, 4, 12), m); o.position.set(x, y, z); o.castShadow = true; p.add(o); return o; };
    const ball = (r, m, p, x, y, z, s = [1, 1, 1]) => { const o = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), m); o.position.set(x, y, z); o.scale.set(...s); o.castShadow = true; p.add(o); return o; };
    cap(.165, .3, shirt, g, 0, 1.17, 0).scale.set(1.12, 1, .75); cap(.15, .06, jeans, g, 0, .93, 0).scale.set(1.12, 1, .8);
    cap(.05, .06, skin, g, 0, 1.47, 0);
    const head = this.head = new THREE.Group(); head.position.y = 1.62; g.add(head);
    ball(.115, skin, head, 0, 0, 0, [.9, 1.12, 1]); ball(.122, hair, head, 0, .035, .022, [.95, 1.05, 1]); for (const x of [-.04, .04]) ball(.014, shoe, head, x, .0, -.112); ball(.02, skin, head, 0, -.03, -.115);
    const b = new THREE.Mesh(new THREE.BoxGeometry(.3, .4, .15), pack); b.position.set(0, 1.2, .19); b.castShadow = true; g.add(b);
    const limb = (x, y, r, l, up, low, end) => { const a = new THREE.Group(); a.position.set(x, y, 0); g.add(a); cap(r, l, up, a, 0, -l / 2 - r * .4, 0); const k = new THREE.Group(); k.position.y = -l - r; a.add(k); cap(r * .86, l * .9, low, k, 0, -l / 2, 0); end(k, l); return [a, k]; };
    const hand = (k, l) => ball(.05, skin, k, 0, -l - .07, 0), foot = (k, l) => { const f = new THREE.Mesh(new THREE.BoxGeometry(.1, .08, .26), shoe); f.position.set(0, -l - .055, -.05); f.castShadow = true; k.add(f); };
    this.arms = [-.23, .23].map(x => limb(x, 1.4, .05, .22, shirt, skin, hand)); this.legs = [-.09, .09].map(x => limb(x, .9, .075, .33, jeans, jeans, foot));
  }
  update(dt, input) {
    this.yaw -= input.lookX; this.pitch = Math.max(-1.35, Math.min(1.3, this.pitch - input.lookY));
    let mx = input.moveX, mz = input.moveY; const len = Math.hypot(mx, mz); if (len > 1) { mx /= len; mz /= len; }
    const top = input.run ? 5 : 2.3, s = Math.sin(this.yaw), c = Math.cos(this.yaw);
    const vx = (mx * c + mz * s) * top, vz = (-mx * s + mz * c) * top;
    const k = 1 - Math.exp(-dt * 12); this.vx = (this.vx || 0) + (vx - (this.vx || 0)) * k; this.vz = (this.vz || 0) + (vz - (this.vz || 0)) * k;
    if (input.jump && this.grounded) { this.vy = 4.2; this.grounded = false; }
    const p = this.pos, x0 = p.x, z0 = p.z, n = Math.max(1, Math.ceil(Math.hypot(this.vx, this.vz) * dt / .1));
    for (let i = 0; i < n; i++) { p.x += this.vx * dt / n; p.z += this.vz * dt / n; this.phys.resolve(p, this.radius, p.y + .35, p.y + 1.78); }
    const f = this.phys.floorAt(p.x, p.z);
    if (this.grounded && p.y - f < .35) { p.y += (f - p.y) * (1 - Math.exp(-dt * 18)); this.vy = 0; }
    else { this.vy -= 12 * dt; p.y += this.vy * dt; this.grounded = false; if (p.y <= f) { p.y = f; this.vy = 0; this.grounded = true; } }
    this.speed = Math.hypot(p.x - x0, p.z - z0) / Math.max(dt, 1e-4);
    // body turns towards where it walks
    if (this.speed > .3) { const want = Math.atan2(-this.vx, -this.vz); let d = want - this.face; d = Math.atan2(Math.sin(d), Math.cos(d)); this.face += d * (1 - Math.exp(-dt * 10)); }
    this.phase += this.speed * dt * (this.speed > 3 ? 2.6 : 3.6);
    const a = Math.min(1, this.speed / 2) * (this.speed > 3 ? .85 : .5), w = Math.sin(this.phase);
    this.legs.forEach(([h, q], i) => { const v = i ? w : -w; h.rotation.x = v * a; q.rotation.x = -Math.max(0, Math.cos(this.phase) * (i ? -1 : 1)) * a * 1.5; });
    this.arms.forEach(([h, q], i) => { h.rotation.x = (i ? -w : w) * a * .8; h.rotation.z = i ? .1 : -.1; q.rotation.x = .15 + a * .7; });
    if (!this.grounded) this.legs.forEach(([h, q], i) => { h.rotation.x = i ? .5 : -.1; q.rotation.x = -.6; });
    this.body.position.copy(p); this.body.position.y += Math.abs(Math.cos(this.phase)) * .03 * a; this.body.rotation.y = this.face;
  }
  aim(cam, dt) {
    const p = this.pos, want = p.y + 1.62; this.eye += (want - this.eye) * (1 - Math.exp(-dt * 20));
    const cp = Math.cos(this.pitch), dx = -Math.sin(this.yaw) * cp, dy = Math.sin(this.pitch), dz = -Math.cos(this.yaw) * cp;
    let d = 0;
    if (!this.first) {
      // stop the camera before it goes through a wall, the ceiling or the ground
      const room = Math.max(0, this.phys.ray(p.x, this.eye, p.z, -dx, -dy, -dz, this.dist + .2) - .2);
      const ground = -dy < -1e-3 ? (this.eye - p.y - .15) / dy : 99;
      const max = Math.min(this.dist, room, ground); this.d = max < (this.d ?? 9) ? max : this.d + (max - this.d) * (1 - Math.exp(-dt * 5)); d = this.d;
    }
    this.body.visible = d > .7;
    cam.position.set(p.x - dx * d, this.eye - dy * d + (this.first ? 0 : Math.min(.12, d * .05)), p.z - dz * d); cam.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }
}
