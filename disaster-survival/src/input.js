// Keyboard and mouse, gamepad (Steam Deck included) and touch, merged into one state.
export class Input {
  constructor(el) {
    this.keys = new Set(); this.dx = this.dy = 0; this.tap = {}; this.pad = {}; this.stick = null; this.look = null; this.playing = false; this.device = 'keyboard';
    addEventListener('keydown', e => { if (!this.playing) return; if (['Space', 'ArrowUp', 'ArrowDown'].includes(e.code)) e.preventDefault(); if (!e.repeat) this.press({ KeyE: 'use', KeyV: 'view', Space: 'jump' }[e.code]); this.keys.add(e.code); this.device = 'keyboard'; });
    addEventListener('keyup', e => this.keys.delete(e.code)); addEventListener('blur', () => this.keys.clear());
    let drag = false; el.addEventListener('mousedown', () => { drag = true; if (this.playing) this.lock(el); }); addEventListener('mouseup', () => { drag = false; });
    addEventListener('mousemove', e => { if (this.playing && (document.pointerLockElement === el || drag)) { this.dx += e.movementX * .0023; this.dy += e.movementY * .0023; } });
    const T = (e, f) => { for (const t of e.changedTouches) f(t); if (e.cancelable) e.preventDefault(); this.device = 'touch'; };
    el.addEventListener('touchstart', e => T(e, t => { const v = { id: t.identifier, x: t.clientX, y: t.clientY, cx: t.clientX, cy: t.clientY }; if (t.clientX < innerWidth * .45 && !this.stick) this.stick = v; else if (!this.look) this.look = v; }), { passive: false });
    el.addEventListener('touchmove', e => T(e, t => { if (this.stick?.id === t.identifier) { this.stick.cx = t.clientX; this.stick.cy = t.clientY; } else if (this.look?.id === t.identifier) { this.dx += (t.clientX - this.look.cx) * .005; this.dy += (t.clientY - this.look.cy) * .005; this.look.cx = t.clientX; this.look.cy = t.clientY; } }), { passive: false });
    const end = e => T(e, t => { if (this.stick?.id === t.identifier) this.stick = null; if (this.look?.id === t.identifier) this.look = null; }); el.addEventListener('touchend', end); el.addEventListener('touchcancel', end);
  }
  lock(el) { try { el.requestPointerLock?.()?.catch?.(() => {}); } catch { /* drag still works */ } }
  press(a) { if (a) this.tap[a] = true; }
  read(dt) {
    const k = this.keys, on = (...c) => c.some(x => k.has(x)) ? 1 : 0;
    const o = { moveX: on('KeyD', 'ArrowRight') - on('KeyA', 'ArrowLeft'), moveY: on('KeyS', 'ArrowDown') - on('KeyW', 'ArrowUp'), run: !!on('ShiftLeft', 'ShiftRight'), lookX: this.dx, lookY: this.dy };
    this.dx = this.dy = 0;
    if (this.stick) { const c = v => Math.max(-1, Math.min(1, v / 55)); o.moveX = c(this.stick.cx - this.stick.x); o.moveY = c(this.stick.cy - this.stick.y); o.run = Math.hypot(o.moveX, o.moveY) > .97; }
    const g = [...(navigator.getGamepads?.() || [])].find(p => p?.connected && p.mapping === 'standard');
    if (g) { const z = v => Math.abs(v) < .15 ? 0 : (v - Math.sign(v) * .15) / .85, [lx, ly, rx, ry] = g.axes.map(z);
      if (lx || ly) { o.moveX = lx; o.moveY = ly; this.device = 'gamepad'; } o.lookX += rx * Math.abs(rx) * 3.2 * dt; o.lookY += ry * Math.abs(ry) * 2.2 * dt;
      const b = i => g.buttons[i]?.pressed; if (b(10) || b(7)) o.run = true; if (b(12) || b(13)) { o.moveY = b(12) ? -1 : 1; this.device = 'gamepad'; }
      for (const [i, a] of [[0, 'jump'], [2, 'use'], [3, 'view'], [9, 'start']]) { if (b(i) && !this.pad[i]) { this.press(a); this.device = 'gamepad'; } this.pad[i] = b(i); } }
    Object.assign(o, this.tap); this.tap = {}; return o;
  }
}
