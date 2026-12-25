// Collision world: rotated boxes, floor heights, a walking cylinder and ray casts.
// Works in metres and knows nothing about three.js, so it also runs under Node.
export class Physics {
  constructor() { this.solids = []; this.floors = []; this.ground = 0; this.bounds = null; }

  // Box centred at (x,z), half sizes hx/hz, rotated by `rot` around Y, spanning y0..y1.
  addBox(x, z, hx, hz, rot, y0, y1) {
    const s = { x, z, hx, hz, c: Math.cos(rot), s: Math.sin(rot), y0, y1, r: Math.hypot(hx, hz), on: true };
    this.solids.push(s);
    return s;
  }
  addFloor(x0, x1, z0, z1, y) { this.floors.push({ x0, x1, z0, z1, y }); }

  floorAt(x, z) {
    let y = this.ground;
    for (const f of this.floors)
      if (f.y > y && x >= f.x0 && x <= f.x1 && z >= f.z0 && z <= f.z1) y = f.y;
    return y;
  }

  // Push a circle of radius r out of every solid that overlaps the y range lo..hi.
  resolve(p, r, lo, hi) {
    let hit = false;
    for (let pass = 0; pass < 4; pass++) {
      let moved = false;
      for (const b of this.solids) {
        if (!b.on || b.y1 <= lo || b.y0 >= hi) continue;
        const dx = p.x - b.x, dz = p.z - b.z, reach = b.r + r;
        if (dx * dx + dz * dz > reach * reach) continue;
        // into the box's frame (inverse of three's rotation.y)
        const lx = dx * b.c - dz * b.s, lz = dx * b.s + dz * b.c;
        const qx = Math.max(-b.hx, Math.min(b.hx, lx)), qz = Math.max(-b.hz, Math.min(b.hz, lz));
        let ex = lx - qx, ez = lz - qz;
        const d2 = ex * ex + ez * ez;
        if (d2 >= r * r - 1e-9) continue;
        if (d2 > 1e-10) {
          const d = Math.sqrt(d2), k = (r - d) / d;
          ex *= k; ez *= k;
        } else { // centre is inside: leave by the nearest face
          const px = b.hx - Math.abs(lx) + r, pz = b.hz - Math.abs(lz) + r;
          if (px < pz) { ex = lx < 0 ? -px : px; ez = 0; } else { ez = lz < 0 ? -pz : pz; ex = 0; }
        }
        p.x += ex * b.c + ez * b.s;
        p.z += -ex * b.s + ez * b.c;
        moved = hit = true;
      }
      if (!moved) break;
    }
    if (this.bounds) {
      p.x = Math.max(this.bounds.x0, Math.min(this.bounds.x1, p.x));
      p.z = Math.max(this.bounds.z0, Math.min(this.bounds.z1, p.z));
    }
    return hit;
  }

  // Distance along the unit ray to the first solid, or max. `through`: ignore windows and glass doors.
  ray(ox, oy, oz, dx, dy, dz, max, through) {
    let best = max;
    for (const b of this.solids) {
      if (!b.on || through && b.glass) continue;
      const rx = ox - b.x, rz = oz - b.z;
      const reach = b.r + max;
      if (rx * rx + rz * rz > reach * reach) continue;
      const o = [rx * b.c - rz * b.s, oy, rx * b.s + rz * b.c];
      const d = [dx * b.c - dz * b.s, dy, dx * b.s + dz * b.c];
      const lo = [-b.hx, b.y0, -b.hz], hi = [b.hx, b.y1, b.hz];
      let t0 = 0, t1 = best, miss = false;
      for (let i = 0; i < 3 && !miss; i++) {
        if (Math.abs(d[i]) < 1e-9) { if (o[i] < lo[i] || o[i] > hi[i]) miss = true; continue; }
        let a = (lo[i] - o[i]) / d[i], c = (hi[i] - o[i]) / d[i];
        if (a > c) [a, c] = [c, a];
        t0 = Math.max(t0, a); t1 = Math.min(t1, c);
        if (t0 > t1) miss = true;
      }
      if (!miss && t0 > 0) best = Math.min(best, t0);
    }
    return best;
  }
}
