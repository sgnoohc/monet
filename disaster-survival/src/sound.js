// Every sound in the game, made from filtered noise and a few tones; there are no recordings.
// Wind follows the same gusts that bend the trees, walls muffle the storm, and thunder comes later the further away the lightning was.
const clamp = (v, a = 0, b = 1) => Math.max(a, Math.min(b, v)), mix = (a, b, t) => a + (b - a) * t, R = (a, b) => a + Math.random() * (b - a);
let seed = 5; const rnd = () => (seed = (seed * 48271) % 2147483647) / 2147483647;

// ---------- building blocks ----------
function stereo(ctx, secs, fill, rate = ctx.sampleRate) { const n = Math.floor(secs * rate), b = ctx.createBuffer(2, n, rate); for (const c of [0, 1]) fill(b.getChannelData(c), n, rate); return b; }
function noise(ctx, secs, brown) { return stereo(ctx, secs, (d, n) => { // pink, or brown for rumble; the end fades into the beginning, so the loop has no seam
  const f = Math.floor(n * .08), x = new Float32Array(n + f); let a = 0, b = 0, c = 0, y = 0, max = 0; for (let i = 0; i < n + f; i++) { const w = rnd() * 2 - 1; if (brown) { y = y * .995 + w * .05; x[i] = y; } else { a = .99765 * a + w * .099046; b = .963 * b + w * .2965164; c = .57 * c + w * 1.0526913; x[i] = (a + b + c + w * .1848) * .18; } }
  for (let i = 0; i < n; i++) { const t = i / f; d[i] = i < f ? x[i] * Math.sqrt(t) + x[n + i] * Math.sqrt(1 - t) : x[i]; max = Math.max(max, Math.abs(d[i])); } for (let i = 0; i < n; i++) d[i] *= .9 / max; }); }
function drops(ctx, secs, rate, f0, f1, ms0, ms1) { return stereo(ctx, secs, (d, n, sr) => { // single raindrops: short ringing clicks, a few loud, most soft
  let max = 0; for (let i = 0; i < secs * rate; i++) { const at = Math.floor(rnd() * n), f = f0 * (f1 / f0) ** rnd() / sr * 2 * Math.PI, len = mix(ms0, ms1, rnd()) / 1000 * sr, a = .1 + .9 * rnd() ** 5; for (let j = 0; j < len * 4; j++) d[(at + j) % n] += a * Math.exp(-j / len) * (Math.sin(f * j) * .7 + (rnd() - .5) * .6); }
  for (let i = 0; i < n; i++) max = Math.max(max, Math.abs(d[i])); for (let i = 0; i < n; i++) d[i] *= .9 / max; }); }
function thunder(ctx, near) { const claps = [[0, 1, near ? .16 : .5, near ? .004 : .12]]; for (let i = 0; i < 9; i++) { const t = .12 + rnd() * rnd() * 5; claps.push([t, (.35 + .5 * rnd()) * Math.exp(-t / 3), .14 + .55 * rnd(), .015 + .09 * rnd()]); } // [when, how loud, how long, how sudden]
  return stereo(ctx, 8.5, (d, n, sr) => { let a = 0, b = 0, max = 0; for (let i = 0; i < n; i++) { const t = i / sr, fc = 120 + (near ? 2600 : 500) * Math.exp(-t / .45) + 300 * Math.exp(-t / 2.2), k = 1 - Math.exp(-2 * Math.PI * fc / sr); a += (rnd() * 2 - 1 - a) * k; b += (a - b) * k; let e = .05 * Math.min(1, t * 4); for (const [w, l, s, q] of claps) if (t > w) e += l * Math.exp(-(t - w) / s) * Math.min(1, (t - w) / q); d[i] = Math.tanh(b * e * Math.sqrt(sr / fc) * .55) * Math.min(1, (8.5 - t) / 1.5); max = Math.max(max, Math.abs(d[i])); } for (let i = 0; i < n; i++) d[i] *= .95 / max; }, 24000); }

export class Sound {
  constructor() { this.on = true; try { this.on = localStorage.getItem('sound') !== 'off'; } catch { /* private window */ } this.now = {}; this.half = 0; this.doors = new Map(); this.bolts = []; this.count = {}; }
  // Browsers only allow sound after a click or key press, so this runs when the player starts.
  start(ctx) {
    if (this.ctx) { if (this.on) this.ctx.resume?.(); return; } const AC = globalThis.AudioContext || globalThis.webkitAudioContext; if (!ctx && !AC) return; const c = this.ctx = ctx || new AC();
    const gain = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; }, filter = (type, f, q, to) => { const b = c.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; }, loop = (buf, to, at = 0) => { const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.connect(to); s.start(0, at); return s; };
    const limit = c.createDynamicsCompressor(); limit.threshold.value = -12; limit.ratio.value = 8; limit.attack.value = .004; limit.release.value = .25; limit.connect(gain(.58, c.destination)); this.main = gain(this.on ? 1 : 0, limit); this.near = gain(1, this.main);
    this.walls = filter('lowpass', 16000, .4, this.main); // everything outdoors is heard through this
    const pink = this.pink = noise(c, 7), brown = noise(c, 9, true); const N = this.n = {};
    N.rumble = gain(0, this.walls); loop(brown, filter('lowpass', 160, .5, N.rumble)); N.body = gain(0, this.walls); N.bodyF = filter('bandpass', 420, .6, N.body); loop(pink, N.bodyF); N.hiss = gain(0, this.walls); loop(pink, filter('bandpass', 2400, .5, N.hiss), 3);
    N.howl = gain(0, this.near); N.h1 = filter('bandpass', 430, 16, N.howl); N.h2 = filter('bandpass', 700, 20, N.howl); loop(pink, N.h1, 1); loop(pink, N.h2, 5); // whistling through gaps, indoors
    N.rain = gain(0, this.walls); const wash = filter('highpass', 1500, .4, N.rain); loop(pink, wash, 2); N.drops = gain(0, this.walls); loop(drops(c, 5, 420, 1400, 6500, .6, 2.4), N.drops); N.roof = gain(0, this.near); loop(drops(c, 6, 300, 160, 620, 3, 10), filter('lowpass', 1300, .5, N.roof));
    N.roll = gain(0, this.near); loop(brown, filter('bandpass', 190, .7, N.roll), 4); N.motor = gain(0, this.near); const saw = c.createOscillator(); saw.type = 'sawtooth'; saw.frequency.value = 88; saw.connect(filter('lowpass', 420, 1, N.motor)); saw.start();
    this.claps = []; const make = () => { this.claps.push(thunder(c, this.claps.length < 2)); if (this.claps.length < 4) ctx ? make() : setTimeout(make, 60); }; ctx ? make() : setTimeout(make, 400);
  }
  pause() { this.ctx?.suspend?.(); }
  toggle() { this.on = !this.on; try { localStorage.setItem('sound', this.on ? 'on' : 'off'); } catch { /* not kept then */ } if (this.ctx) { this.main.gain.setTargetAtTime(this.on ? 1 : 0, this.ctx.currentTime, .05); if (this.on) this.ctx.resume?.(); } return this.on; }
  // gale and rain: 0 to 1; blow: the wind's own clock; inside: under a roof; roll: speed of the suitcases; motor: the garage door moves
  update({ gale, rain, blow, inside, roll = 0, motor = false }) {
    if (!this.ctx) return; const c = this.ctx, t = c.currentTime, N = this.n, set = (p, v, s = .09) => p.setTargetAtTime(v, t, s), gust = clamp(.6 + .28 * Math.sin(blow * .8) + .2 * Math.sin(blow * 2.1) + .09 * Math.sin(blow * 5.3), .1, 1.2), w = gale * mix(.45, 1.15, gust), calm = .1;
    if (t - (this.last ?? -1) < .04) return; this.last = t; Object.assign(this.now, { gale, rain, inside, gust });
    set(this.walls.frequency, inside ? 620 : 15000, .18); set(N.rumble.gain, .75 * w * w * (inside ? .55 : 1)); set(N.body.gain, (calm + .85 * w ** 1.4) * (inside ? .8 : 1)); set(N.bodyF.frequency, 300 + 420 * w); set(N.hiss.gain, .012 + .22 * w * w * (inside ? .4 : 1)); set(N.howl.gain, (inside ? 1.15 : .5) * Math.max(0, w - .25) ** 1.8); set(N.h1.frequency, 330 + 230 * gust); set(N.h2.frequency, 560 + 330 * gust, .2);
    set(N.rain.gain, .5 * rain ** .8 * (inside ? .6 : 1)); set(N.drops.gain, .34 * Math.sqrt(rain)); set(N.roof.gain, inside ? .3 * rain ** .7 : 0); set(N.roll.gain, .5 * clamp(roll / 4)); set(N.motor.gain, motor ? .05 : 0, .05);
  }
  // One short sound: filtered noise that dies away in `len` seconds; `tone` adds a falling thump.
  hit({ f = 1000, q = .8, type = 'bandpass', len = .06, g = .2, wait = 0, tone = 0, soft = .002, pan = 0 }) {
    if (!this.ctx || !this.on) return; const c = this.ctx, t = c.currentTime + wait + .005, out = c.createGain(), p = c.createStereoPanner?.(); if (p) { p.pan.value = pan; out.connect(p).connect(this.near); } else out.connect(this.near);
    out.gain.setValueAtTime(0, t); out.gain.linearRampToValueAtTime(g, t + soft); out.gain.exponentialRampToValueAtTime(.0004, t + soft + len); const s = c.createBufferSource(), b = c.createBiquadFilter(); s.buffer = this.pink; b.type = type; b.frequency.value = f; b.Q.value = q; const k = c.createGain(); k.gain.value = 2.4 * Math.sqrt(q); s.connect(b).connect(k).connect(out); s.start(t, R(0, 5), len + soft + .05);
    if (tone) { const o = c.createOscillator(), k = c.createGain(); o.frequency.setValueAtTime(tone, t); o.frequency.exponentialRampToValueAtTime(tone * .55, t + len); k.gain.setValueAtTime(0, t); k.gain.linearRampToValueAtTime(g * 1.3, t + .004); k.gain.exponentialRampToValueAtTime(.0004, t + len * 1.6); o.connect(k).connect(this.near); o.start(t); o.stop(t + len * 1.7); }
  }
  thunder({ distance, side }) { // the flash comes first, then the sound at 343 metres a second
    if (!this.ctx || !this.claps.length) return; const c = this.ctx, wait = distance / 343, near = clamp((560 - distance) / 320), pool = this.claps.length > 2 ? (near > .4 ? this.claps.slice(0, 2) : this.claps.slice(2)) : this.claps, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), p = c.createStereoPanner?.(); s.buffer = pool[Math.floor(Math.random() * pool.length)]; s.playbackRate.value = R(.85, 1.12);
    f.type = 'lowpass'; f.frequency.value = (this.now.inside ? 1100 : 7000) * mix(.35, 1, near); g.gain.value = mix(.55, 1.15, near) * (this.now.inside ? .85 : 1); s.connect(f).connect(g); if (p) { p.pan.value = clamp(side, -1, 1) * .6; g.connect(p).connect(this.main); } else g.connect(this.main); s.start(c.currentTime + wait); this.count.thunder = (this.count.thunder || 0) + 1; this.lastWait = wait;
  }
  // ---------- things people do ----------
  steps(player, ground) { const h = Math.floor(player.phase / Math.PI); if (h === this.half) return; const first = this.half === 0; this.half = h; if (first || !player.grounded || player.speed < .3) return; const run = player.speed > 3, g = (run ? .3 : .17) * R(.8, 1.15), pan = (h % 2 ? 1 : -1) * .08; this.count.steps = (this.count.steps || 0) + 1; this.ground = ground;
    if (ground === 'grass') { this.hit({ f: R(900, 1500), q: .5, len: .16, g: g * 2.4, soft: .025, pan }); this.hit({ f: 300, len: .07, g: g * .5, tone: 70, pan }); } else if (ground === 'hard') { this.hit({ f: R(1500, 2100), q: 1, len: .045, g: g * .9, tone: 120, pan }); this.hit({ f: 3200, len: .05, g: g * .3, wait: .05, soft: .012, pan }); } else this.hit({ f: R(480, 680), q: 1.1, len: .07, g: g * 1.2, tone: 95, pan }); if (ground !== 'plank' && !this.now.inside && this.now.rain > .1) this.hit({ f: 3800, q: .5, len: .12, g: g * .7 * this.now.rain, wait: .01, soft: .015, pan }); }
  door(d) { const big = d.type === 'garage'; if (d.open) { this.hit({ f: 2600, q: 3, len: .035, g: .55 }); this.hit({ f: 1500, q: 2, len: .04, g: .45, wait: .07 }); this.hit({ f: 420, q: .7, len: .4, g: .13, wait: .08, soft: .12 }); } else { const w = big ? 2.5 : .5; this.hit({ f: 420, q: .7, len: .3, g: .04, soft: .15 }); this.hit({ f: 600, q: .7, len: .1, g: .42, tone: big ? 55 : 78, wait: w }); this.hit({ f: 2300, q: 3, len: .025, g: .2, wait: w + .04 }); } this.count.doors = (this.count.doors || 0) + 1; }
  take() { this.hit({ f: 1900, q: .6, len: .14, g: .16, soft: .03 }); this.hit({ f: 520, len: .06, g: .12, tone: 130, wait: .03 }); }
  pack(n, closed) { for (let i = 0; i < n; i++) this.hit({ f: R(380, 620), q: .8, len: .09, g: .22, tone: R(85, 120), wait: .36 + i * .07 }); const w = n * .07 + .45 + .66; for (let i = 0; i < closed; i++) { this.hit({ f: 700, len: .09, g: .32, tone: 90, wait: w + i * .02 }); this.hit({ f: 2900, q: 4, len: .02, g: .24, wait: w + .1 + i * .06 }); } }
  load() { this.hit({ f: 1700, q: 2, len: .04, g: .25 }); for (let i = 0; i < 3; i++) this.hit({ f: 420, len: .12, g: .34, tone: 72, wait: 1 + i * .38 }); this.hit({ f: 480, q: .6, len: .16, g: .55, tone: 58, wait: 2.78 }); this.hit({ f: 1900, q: 3, len: .03, g: .2, wait: 2.82 }); }
  slide() { this.hit({ f: 900, q: .5, len: .55, g: .16, soft: .12 }); this.hit({ f: 420, q: .8, len: .08, g: .2, tone: 70, wait: .66 }); this.count.slide = (this.count.slide || 0) + 1; }
  belt() { for (let i = 0; i < 3; i++) this.hit({ f: 450, len: .12, g: .3, tone: 80, wait: .48 + i * .62 }); }
}
