// What the player can use from where they stand (no three.js). Smaller is easier to reach; Infinity is
// too far away, behind them, or on the other side of a wall or window.
const clear = (phys, p, dx, dy, dz, slack) => { const d = Math.hypot(dx, dy, dz) || 1; return phys.ray(p.x, p.y + 1.5, p.z, dx / d, dy / d, dz / d, d) >= d - slack; };
export function reach(phys, p, yaw, [x, y, z], max, slack = .12) { // a point in world metres
  const dx = x - p.x, dz = z - p.z, l = Math.hypot(dx, dz); if (l > max) return Infinity;
  const facing = l < .3 ? 1 : (dx * -Math.sin(yaw) + dz * -Math.cos(yaw)) / l; if (l >= .8 && facing < .35) return Infinity;
  return clear(phys, p, dx, y - p.y - 1.5, dz, slack) ? l * (1.5 - .5 * facing) : Infinity;
}
// The door someone at `p` would open or close: { door, score }, or null.
export function nearestDoor({ phys, doors }, p, yaw) {
  let best = null;
  for (const d of doors) {
    if (d.slave) continue; const own = [d.solid, d.leaf, d.twin?.solid, d.twin?.leaf].filter(Boolean), was = own.map(s => s.on); own.forEach(s => { s.on = false; }); // a door does not hide itself
    const wide = d.type === 'garage', score = reach(phys, p, yaw, [d.mx, p.y + 1.2, d.mz], wide ? 3.8 : 2.3, .3) * (wide ? .6 : 1); own.forEach((s, i) => { s.on = was[i]; });
    if (score < (best?.score ?? Infinity)) best = { door: d, score };
  } return best;
}
