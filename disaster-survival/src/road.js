// The drive north on screen: the two rivers, trees, power lines and signs, and the long bridge coming down. The place itself is in crossing.js, the rules in drive.js.
import { THREE, A, U, SKYFN, loadSite, lightAt, buildMeshes, captureRooms, enter, site } from './render.js';
import { toWorld, toPlan, FT } from './kit.js';
import * as PLACE from './crossing.js';
import { Car } from './car.js';
import { CAR } from './leaving.js';
import { grove } from './nature.js';
import { plate, paint, fill, say, fit, arrow, ex, AMBER } from './terminal.js';

const { SITE, NORTH, SOUTH, BREAK, POLES, ARMS, LIVE, SIGNS, X } = PLACE, PI = Math.PI, V = (x, y, z) => new THREE.Vector3(x, y, z), at = (x, y, h = 0) => V(...toWorld(x, y, h)), pause = () => new Promise(r => setTimeout(r)), R = (a, b) => a + Math.random() * (b - a), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// ---------- signs ----------
const GREEN = '#0b5a34', frame = (g, w, h, bg, ink = '#fff') => { fill(g, bg, 0, 0, w, h); g.strokeStyle = ink; g.lineWidth = h * .022; g.beginPath(); g.roundRect(h * .045, h * .045, w - h * .09, h * .91, h * .08); g.stroke(); };
const plane = (g, x, y, s, a, c) => { g.save(); g.translate(x, y); g.rotate(a); g.scale(s, s); g.fillStyle = c; g.beginPath(); g.moveTo(0, -1); g.bezierCurveTo(.13, -.9, .13, -.7, .13, -.35); g.lineTo(.95, .22); g.lineTo(.95, .42); g.lineTo(.13, .16); g.lineTo(.1, .62); g.lineTo(.36, .84); g.lineTo(.36, .98); g.lineTo(0, .87); g.lineTo(-.36, .98); g.lineTo(-.36, .84); g.lineTo(-.1, .62); g.lineTo(-.13, .16); g.lineTo(-.95, .42); g.lineTo(-.95, .22); g.lineTo(-.13, -.35); g.bezierCurveTo(-.13, -.7, -.13, -.9, 0, -1); g.fill(); g.restore(); };
const draw = {
  long(g, w, h) { frame(g, w, h, GREEN); fit(g, 'Long bridge', w * .08, h * .34, h * .25, w * .66); fit(g, 'Power lines cross here', w * .08, h * .7, h * .14, w * .66, '#dfeee5'); arrow(g, w * .88, h * .5, h * .2, 0, '#fff'); },
  short(g, w, h) { frame(g, w, h, GREEN); fit(g, 'Airport', w * .08, h * .34, h * .25, w * .46); fit(g, 'Over the short bridge', w * .08, h * .7, h * .14, w * .66, '#dfeee5'); plane(g, w * .66, h * .33, h * .17, .8, '#fff'); arrow(g, w * .88, h * .5, h * .2, 0, '#fff'); },
  airport(g, w, h) { frame(g, w, h, GREEN); fit(g, 'Quillwood Airport', w * .08, h * .34, h * .22, w * .68); fit(g, 'Rental car return', w * .08, h * .7, h * .15, w * .66, '#dfeee5'); plane(g, w * .88, h * .36, h * .15, .8, '#fff'); },
  warning(g, w, h) { frame(g, w, h, '#f2b01c', '#111'); g.fillStyle = '#111'; g.beginPath(); g.moveTo(w * .53, h * .08); g.lineTo(w * .4, h * .31); g.lineTo(w * .49, h * .31); g.lineTo(w * .45, h * .47); g.lineTo(w * .6, h * .23); g.lineTo(w * .51, h * .23); g.closePath(); g.fill(); fit(g, 'Storm damage', w / 2, h * .61, h * .16, w * .76, '#111', 'center'); fit(g, 'Bridge may be unsafe', w / 2, h * .81, h * .13, w * .76, '#111', 'center'); },
  closedroad(g, w, h) { fill(g, '#f6f7f4', 0, 0, w, h); g.strokeStyle = '#111'; g.lineWidth = h * .035; g.strokeRect(h * .06, h * .06, w - h * .12, h * .88); say(g, 'Road closed', w / 2, h * .38, h * .34, '#111', 'center', 700); say(g, 'Flooding ahead', w / 2, h * .74, h * .22, '#111', 'center'); },
};

// ---------- lines: wires and electric arcs, as ribbons that always face the camera and never get thinner than a pixel ----------
class Lines {
  constructor(scene, count, { w, glow = 0, color = [0, 0, 0] }) { // count: points in all lines together
    const g = this.g = new THREE.BufferGeometry(); this.P = new Float32Array(count * 6); this.T = new Float32Array(count * 6); const s = new Float32Array(count * 2).map((_, i) => i % 2 ? 1 : -1); g.setAttribute('position', new THREE.BufferAttribute(this.P, 3)); g.setAttribute('way', new THREE.BufferAttribute(this.T, 3)); g.setAttribute('side', new THREE.BufferAttribute(s, 1)); this.max = count;
    this.u = { px: U.px, w: { value: w }, c: { value: V(...color) }, ex, power: { value: 1 }, haze: U.haze, hazeCol: U.hazeCol };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, defines: glow ? { GLOW: 1 } : {}, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, ...(glow ? { blending: THREE.AdditiveBlending } : {}),
      vertexShader: 'attribute vec3 way; attribute float side; uniform float px, w; varying float a, x, far; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.); vec3 t = (modelViewMatrix * vec4(way, 0.)).xyz, s = normalize(cross(t, p.xyz) + vec3(1e-6)); float z = max(.05, -p.z), W = max(w, z * px); p.xyz += s * side * W; a = min(1., w / W * 1.3); x = side; far = z; gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform vec3 c, hazeCol; uniform float ex, power, haze; varying float a, x, far; void main(){
        #ifdef GLOW
          float s = x * x; gl_FragColor = vec4((vec3(1.) * exp(-s * 60.) * 3.2 + c * exp(-s * 4.) * 1.1 * (1. - s)) * power / ex, 1.);
        #else
          gl_FragColor = vec4(mix(c, hazeCol, 1. - exp(-far * haze)), a * smoothstep(1., .6, abs(x)));
        #endif
      }` })); this.mesh.frustumCulled = false; this.mesh.renderOrder = glow ? 5 : 2; scene.add(this.mesh);
  }
  set(lines) { let n = 0; const ix = []; for (const l of lines) { if (l.length < 2) continue; for (let i = 0; i < l.length && n < this.max; i++) { const p = l[i], a = l[Math.max(0, i - 1)], b = l[Math.min(l.length - 1, i + 1)]; for (const e of [0, 3]) { this.P[n * 6 + e] = p.x; this.P[n * 6 + e + 1] = p.y; this.P[n * 6 + e + 2] = p.z; this.T[n * 6 + e] = b.x - a.x; this.T[n * 6 + e + 1] = b.y - a.y; this.T[n * 6 + e + 2] = b.z - a.z; } if (i) { const o = n * 2; ix.push(o - 2, o - 1, o, o, o - 1, o + 1); } n++; } }
    this.g.attributes.position.needsUpdate = this.g.attributes.way.needsUpdate = true; this.g.setIndex(ix); }
}
const hang = (a, b, sag, n = 18) => Array.from({ length: n + 1 }, (_, i) => { const t = i / n, p = a.clone().lerp(b, t); p.y -= 4 * sag * t * (1 - t); return p; });
// A loose wire: points kept at equal distances, falling and swinging. Fixed at the first point; `pull` drags the last one along.
class Rope {
  constructor(pts, len) { this.p = pts.map(p => p.clone()); this.q = pts.map(p => p.clone()); this.l = len / (pts.length - 1); }
  step(dt, ground, pull) { const { p, q, l } = this, n = p.length; for (let i = 1; i < n; i++) { const vx = (p[i].x - q[i].x) * .994, vy = (p[i].y - q[i].y) * .994, vz = (p[i].z - q[i].z) * .994; q[i].copy(p[i]); p[i].x += vx - 2.2 * dt * dt; p[i].y += vy - 9.8 * dt * dt; p[i].z += vz + .9 * dt * dt; const f = ground(p[i]); if (p[i].y < f) { p[i].y = f; q[i].x += (p[i].x - q[i].x) * .5; q[i].z += (p[i].z - q[i].z) * .5; q[i].y = f; } } if (pull) p[n - 1].copy(pull);
    for (let k = 0; k < 14; k++) for (let i = 1; i < n; i++) { const a = p[i - 1], b = p[i], dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, d = Math.hypot(dx, dy, dz) || 1, e = (d - l) / d, wa = i === 1 ? 0 : 1, wb = pull && i === n - 1 ? 0 : 1, s = wa + wb; if (!s) continue; const u = e * wa / s, v = e * wb / s; a.x += dx * u; a.y += dy * u; a.z += dz * u; b.x -= dx * v; b.y -= dy * v; b.z -= dz * v; } }
}

// ---------- flying bits: sparks and spray, thrown from one place and falling again ----------
class Burst {
  constructor(scene, n, { size, color, glow, up, out, g = 9.8, life, wide = .1 }) { // glow: sparks; otherwise drops of water. life: seconds; sparks start over again
    const geo = new THREE.InstancedBufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], 3)); geo.setIndex([0, 1, 2, 1, 3, 2]); const v = new Float32Array(n * 4), k = new Float32Array(n * 4); for (let i = 0; i < n; i++) { const a = R(0, 2 * PI), r = R(...out); v.set([Math.cos(a) * r, R(...up), Math.sin(a) * r, Math.random()], i * 4); k.set([R(-wide, wide), R(.5, 1.4), R(-wide, wide) * .6, R(0, 1)], i * 4); } geo.setAttribute('vel', new THREE.InstancedBufferAttribute(v, 4)); geo.setAttribute('k', new THREE.InstancedBufferAttribute(k, 4)); geo.instanceCount = n;
    this.u = { t: { value: -1 }, at: { value: V(0, 0, 0) }, ex, power: { value: 1 }, px: U.px, c: { value: V(...color) }, hazeCol: U.hazeCol };
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, ...(glow ? { blending: THREE.AdditiveBlending } : {}),
      vertexShader: `attribute vec4 vel, k; uniform float t, px; uniform vec3 at; varying vec2 q; varying float a; void main(){ float L = ${life.toFixed(2)} * (.5 + .5 * k.w), s = ${glow ? 't + vel.w * L' : 't - vel.w * .25'}, u = ${glow ? 'mod(s, L)' : 's'}, f = u / L; q = position.xy; a = 1. - f; gl_Position = vec4(2., 2., 2., 1.); if (t < 0. || u < 0. || f > 1.${glow ? ' || t < u' : ''}) return;
        vec3 w = vel.xyz * exp(-u * .5), p = at + vec3(k.x, 0., k.z) + vel.xyz * u + vec3(0., -${(g / 2).toFixed(2)} * u * u, 0.); w.y -= ${g.toFixed(2)} * u; vec4 A = viewMatrix * vec4(p, 1.), B = viewMatrix * vec4(p - w * ${glow ? '.028' : '.012'} - normalize(w) * ${(size * .8).toFixed(4)}, 1.); float z = max(.05, -A.z), r = max(${size.toFixed(4)} * k.y${glow ? '' : ' * (1. + 1.6 * f)'}, z * px); vec3 n = normalize(cross(B.xyz - A.xyz, A.xyz) + 1e-6); vec4 v = mix(A, B, position.y); v.xyz += n * position.x * r; a *= min(1., ${size.toFixed(4)} * k.y / r * 1.5); gl_Position = projectionMatrix * v; }`,
      fragmentShader: glow ? 'uniform vec3 c; uniform float ex, power; varying vec2 q; varying float a; void main(){ gl_FragColor = vec4(mix(c, vec3(1.), .5 * a) * exp(-q.x * q.x * 5.) * a * 2.2 * power / ex, 1.); }' : 'uniform vec3 hazeCol; varying vec2 q; varying float a; void main(){ gl_FragColor = vec4(hazeCol * 1.7, smoothstep(1., .2, length(q * vec2(1., 2.) - vec2(0., 1.))) * a * .34); }' })); this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 6; scene.add(this.mesh);
  }
  go(p) { this.u.at.value.copy(p); this.u.t.value = 0; this.mesh.visible = true; } stop() { this.u.t.value = -1; this.mesh.visible = false; } update(dt) { if (this.u.t.value >= 0) this.u.t.value += dt; }
}

// ---------- the flooded rivers ----------
function water(scene, river, piers, light) {
  const [y0, y1] = [river.b, river.c].sort((a, b) => a - b), pad = 5, a = at(-900, y1 + pad, river.water), b = at(940, y0 - pad, river.water), g = new THREE.PlaneGeometry(b.x - a.x, b.z - a.z).rotateX(-PI / 2), P = piers.map(p => { const w = at(...p); return new THREE.Vector4(w.x, w.z, p[2] * FT, p[3] * FT); }); while (P.length < 8) P.push(new THREE.Vector4(1e5, 0, 1, 1));
  const u = { ...U, light: { value: light }, piers: { value: P }, edge: { value: new THREE.Vector2(a.z, b.z) }, hit: { value: new THREE.Vector4(0, 0, -1, 0) } }, m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: u, toneMapped: false, vertexShader: 'varying vec3 w; void main(){ vec4 p = modelMatrix * vec4(position, 1.); w = p.xyz; gl_Position = projectionMatrix * viewMatrix * p; }', fragmentShader: `
    uniform vec3 light; uniform float haze, rain; uniform vec4 piers[8], hit; uniform vec2 edge; varying vec3 w; ${SKYFN}
    float n(vec2 p, float r){ return textureLod(tCloud, p, r).r; }
    float hgt(vec2 p, float l){ float t = time; return n(p * vec2(.021, .034) - vec2(t * .042, 0.), l) * 1.3 + n(p * vec2(.063, .085) - vec2(t * .15, t * .011), l + .6) * .55 + n(p * vec2(.17, .21) - vec2(t * .36, -t * .05), l + 1.4) * .2; }
    void main(){ vec3 d = w - cameraPosition; float D = length(d); d /= D; vec2 p = w.xz; float l = log2(max(1., D * .16)), e = .16 + D * .012; vec2 g = vec2(hgt(p + vec2(e, 0.), l) - hgt(p - vec2(e, 0.), l), hgt(p + vec2(0., e), l) - hgt(p - vec2(0., e), l)) / (2. * e);
      float drop = 0.; if (rain > .02 && D < 26.) { vec2 q = p * 3.1, id = floor(q), f = fract(q) - .5; float h = fract(sin(dot(id, vec2(127.1, 311.7))) * 43758.5), t = fract(time * 1.4 + h * 7.), r = length(f) - t * .42; if (fract(h * 9.7 + floor(time * 1.4 + h * 7.) * .37) < rain * .7) { drop = exp(-r * r * 500.) * (1. - t) * (1. - D / 26.); g += normalize(f + 1e-4) * drop * .6; } }
      // foam: streaks along the current, white water round the piers and along the banks
      float s = n(p * vec2(.012, .05) - vec2(time * .024, 0.), l) , k = n(p * vec2(.11, .23) - vec2(time * .24, 0.), l), foam = smoothstep(.62, .95, s * .62 + k * .4) * .5; for (int i = 0; i < 8; i++) { vec2 q = (p - piers[i].xy) / piers[i].zw; float wake = smoothstep(-1.6, -.6, q.x) * exp(-max(0., q.x) * .16) * smoothstep(1.25 + max(0., q.x) * .11, .3, abs(q.y)); foam = max(foam, wake * smoothstep(.3, .75, k * .7 + .42 * exp(-max(0., length(q) - 1.) * 1.7))); }
      float bank = min(abs(p.y - edge.x), abs(p.y - edge.y)) - 1.5; foam = max(foam, .75 * smoothstep(1.3, .0, bank + .9 * (k - .5)));
      if (hit.z > 0.) { float r = length((p - hit.xy) * vec2(1., 1.25)), T = hit.z, o = r - 2. - 5.5 * T; foam = max(foam, exp(-T * .35) * max(smoothstep(1.8, 0., abs(o)), .9 * step(o, 0.) * smoothstep(.25, .7, k + .1))); g += normalize(p - hit.xy + 1e-4) * exp(-o * o * .5) * .4 * exp(-T); }
      vec3 N = normalize(vec3(-g.x, 1., -g.y)), v = reflect(d, N); v.y = abs(v.y) + .02 + .3 * smoothstep(8., 60., D); float F = .02 + .98 * pow(1. - max(0., dot(-d, N)), 5.); F *= mix(.7, .34, smoothstep(6., 50., D)); vec3 L = light * dayLevel * .318, mud = vec3(.115, .088, .055) * L * (.8 + .5 * k), c = mix(mud, skyAt(normalize(v)), F) ; c = mix(c, vec3(.52, .49, .43) * L, clamp(foam, 0., 1.) * .8) + hazeCol * drop * .25;
      c = mix(c, hazeCol, 1. - exp(-D * haze)); c = mix(c, skyAt(normalize(vec3(d.x, .03, d.z))), smoothstep(150., 285., D)); gl_FragColor = vec4(c, 1.); }` }));
  m.position.set((a.x + b.x) / 2, a.y, (a.z + b.z) / 2); m.updateMatrixWorld(); scene.add(m); return u;
}

export class Road {
  constructor(renderer, calm) { this.renderer = renderer; this.calm = calm; this.plan = PLACE; this.cars = []; } // calm: someone asked for less motion
  fetch() { if (!this.files) { this.files = loadSite(SITE, [], 8); this.files.catch(() => {}); } return this.files; }
  prepare(camera, sky, model) { return this.made ||= this.make(camera, sky, model); }
  // model: the rental car that was chosen
  async make(camera, sky, model) {
    await this.fetch(); const scene = this.scene = new THREE.Scene(), world = this.world = PLACE.build(), was = site, low = this.renderer.shadowMap.low; await pause(); this.stale = buildMeshes(world, scene, SITE).stale; this.halves = world.doors.map(d => d.g); await pause(); enter(SITE);
    const [day] = lightAt(X, 0, 4), up = V(day[12], day[13], day[14]), piers = [250, 370, 490, 610].flatMap(y => [[X - 11, y, 2.6, 2.6], [X + 11, y, 2.6, 2.6]]); this.rivers = [water(scene, NORTH, piers, up), water(scene, SOUTH, [[X, (SOUTH.a + SOUTH.d) / 2, 17, 2.2]], up)]; this.trees = grove(scene, PLACE.TREES, low); await pause();
    for (const s of SIGNS) { const a = s.turn * PI / 180, H = 512, W = Math.round(H * s.w / s.t); plate(scene, s.w - .1, s.t - .1, paint(W, H, draw[s.id]), s.at[0] + Math.sin(a) * .02, s.at[1] - Math.cos(a) * .02, s.h + s.t / 2, s.turn, .4); } this.lamps(scene);
    // wires: every stretch but the one over the span that breaks hangs still; that one is loose
    const top = (i, u) => at(POLES[i][0] + u, POLES[i][1], POLES[i][2]), still = []; for (let i = 1; i < POLES.length; i++) if (i !== LIVE + 1) for (const u of ARMS) still.push(hang(top(i - 1, u), top(i, u), .8)); for (const u of ARMS) { still.push(hang(top(0, u), top(0, u).add(V(0, .4, 60)), 1.6)); still.push(hang(top(POLES.length - 1, u), top(POLES.length - 1, u).add(V(0, .4, -60)), 1.6)); }
    new Lines(scene, still.length * 19, { w: .016, color: [.006, .006, .007] }).set(still); this.whole = ARMS.map(u => hang(top(LIVE, u), top(LIVE + 1, u), 1, 40)); this.wires = new Lines(scene, 6 * 21 + 8, { w: .017, color: [.006, .006, .007] });
    this.arcs = new Lines(scene, 700, { w: .085, glow: 1, color: [.16, .42, 1.5] }); this.arcs.mesh.visible = false; this.sparks = new Burst(scene, low ? 90 : 220, { size: .009, color: [1, .55, .16], glow: 1, up: [.5, 4.6], out: [.4, 4.2], life: .8, wide: .12 }); this.spray = new Burst(scene, low ? 160 : 420, { size: .2, color: [1, 1, 1], up: [3, 11.5], out: [.5, 5.5], life: 2.6, wide: 5 }); this.dust = new Burst(scene, 90, { size: .1, color: [1, 1, 1], up: [-1, 2.6], out: [.2, 2.2], life: 1.1, wide: 5 }); this.glow = new THREE.PointLight(new THREE.Color(.36, .62, 1), 0, 45, 1.6); scene.add(this.glow);
    const car = this.car = new Car(scene, world.phys, low, { ...CAR, x: PLACE.START.x, nose: PLACE.START.y - 8, tint: model.tint, loose: true, road: true }); this.cars.push(car); scene.add(sky); captureRooms(this.renderer, scene, [], SITE, 64); car.mirrors(A.outEnv); this.reset(); await pause(); if (this.renderer.extensions.has('KHR_parallel_shader_compile')) await this.renderer.compileAsync(scene, camera); else this.renderer.compile(scene, camera); if (was !== SITE) enter(was); this.ready = true; return this;
  }
  lamps(scene) { const m = (c, l) => new THREE.ShaderMaterial({ uniforms: { c: { value: V(...c).multiplyScalar(l) }, ex }, toneMapped: false, vertexShader: 'varying vec2 v; void main(){ v = uv * 2. - 1.; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform vec3 c; uniform float ex; varying vec2 v; void main(){ gl_FragColor = vec4(c * (1.1 - .5 * dot(v, v)) / ex, 1.); }' }), off = [m([.05, .1, .06], .5), m([1, .55, .05], 1), m([.12, .03, .03], .5)], disc = new THREE.CircleGeometry(.42 * FT, 20); for (const [x, y, d] of [[X + 33, 35, -1], [X - 33, -35, 1]]) for (const u of [14, 25]) for (let i = 0; i < 3; i++) for (const f of [-1, 1]) { const q = new THREE.Mesh(disc, off[i]); q.position.copy(at(x + d * u, y + f * .52, 16.35 + i * 1.12)); q.rotation.y = f < 0 ? 0 : PI; scene.add(q); } }
  // The bridge whole again.
  reset() { this.pose = null; this.broken = false; this.zap = 0; this.halves.forEach(g => { g.rotation.x = 0; }); this.wires.set(this.whole); this.arcs.mesh.visible = false; this.sparks.stop(); this.spray.stop(); this.dust.stop(); this.rivers[0].hit.value.z = -1; this.glow.intensity = 0; }
  // Where the car is, also while the deck under it tips over.
  place(game) { const c = game.car, [a] = game.deck, p = { x: c.x, y: c.y, z: c.z, yaw: c.yaw, pitch: c.pitch, steer: c.steer, roll: c.roll, lean: 0 }; if (a) { const z0 = toWorld(0, BREAK.from)[2], L = z0 - c.z + game.slide; p.z = z0 - L * Math.cos(a); p.y = -L * Math.sin(a); p.lean = -a; } this.car.place(p); return this.pose = { ...p, pitch: p.pitch - a * Math.cos(p.yaw) }; }
  // At the moment the bridge breaks, and when the wire touches the car.
  snap() { this.broken = true; this.dust.go(at(X, BREAK.mid, 0)); this.left = 0; const cut = 20, len = this.whole[0].reduce((s, p, i, l) => s + (i ? p.distanceTo(l[i - 1]) : 0), 0) / 2; this.ropes = this.whole.flatMap(l => [new Rope(l.slice(0, cut + 1), len), new Rope(l.slice(cut).reverse(), len)]); this.tip = this.ropes[0].p.at(-1).clone(); }
  splash() { const p = at(X, BREAK.to - 34, NORTH.water); this.spray.go(p); this.rivers[0].hit.value.set(p.x, p.z, .01, 0); }
  get touch() { return this.car.g.localToWorld(V(.34, 1.86, -.12)); }
  shock() { this.sparks.go(this.touch); this.arcs.mesh.visible = true; this.zap = 0; }
  bolts(from) { // sparks jumping over the car and down to the wet deck
    const l = [], hop = (a, b, n, j) => { const p = [a]; for (let i = 1; i < n; i++) { const t = i / n, q = a.clone().lerp(b, t), w = j * Math.sin(t * PI) + .02; p.push(q.add(V(R(-w, w), R(-w, w) + j * .5 * Math.sin(t * PI), R(-w, w)))); } p.push(b); return p; }, on = (x, y, z) => this.car.g.localToWorld(V(x, y, z));
    for (let i = 0; i < 8; i++) { const s = i % 2 ? -1 : 1, z = R(-2.1, 2.3), a = on(s * R(.86, 1.02), R(1.0, 1.4), z); l.push(hop(from, a, 13, .3)); l.push(hop(a, on(s * R(1.15, 1.9), .02, z + R(-.5, .5)), 11, .2)); } for (let i = 0; i < 3; i++) { const a = on(R(-.7, .7), R(1.3, 1.75), 2.42); l.push(hop(from, a, 11, .25)); l.push(hop(a, on(R(-1, 1), .02, R(2.8, 3.5)), 12, .22)); } for (let i = 0; i < 3; i++) l.push(hop(on(R(-.8, .8), 1.25, R(-2.3, -1.4)), on(R(-1, 1), 1.2, R(-2.4, -1.2)), 8, .12)); return l;
  }
  update(dt, game, exposure, lit) { // game: the Crossing
    ex.value = Math.max(1e-3, exposure); const c = game.car; if (!c) return; if (game.stage === 'drive' && this.broken) this.reset(); this.place(game); this.car.update(dt, false, lit); for (const b of [this.sparks, this.spray, this.dust]) b.update(dt); const hit = this.rivers[0].hit.value; if (hit.z > 0) hit.z += dt;
    if (!this.broken) return; const [a, b] = game.deck; this.halves[0].rotation.x = -a; this.halves[1].rotation.x = b; if (game.stage !== 'snap') return;
    // wires: one end of the nearest one is blown onto the roof of the car
    const z0 = toWorld(0, BREAK.from)[2], floor = p => { const L = z0 - p.z, x = toPlan(p.x, 0)[0]; return Math.abs(x - X) < 18 && L < 60 * FT * Math.cos(a) ? .03 - L * Math.tan(a) : NORTH.water * FT; }, T = clamp((game.t - .35) / 1.1, 0, 1), e = T * T * (3 - 2 * T), goal = this.touch, tip = this.tip.clone().lerp(goal, e); tip.y += Math.sin(T * PI) * 1.2 - (1 - T) * T * 6; this.left = Math.min(.1, this.left + dt); while (this.left > 1 / 120) { this.left -= 1 / 120; this.ropes.forEach((r, i) => r.step(1 / 120, floor, i ? null : tip)); } this.wires.set(this.ropes.map(r => r.p));
    const on = game.shock; if (on) { this.sparks.u.at.value.copy(goal); this.zap -= dt; if (this.zap <= 0) { this.zap = this.calm ? .8 : .07; this.arcs.set(this.bolts(goal)); } this.arcs.u.power.value = this.sparks.u.power.value = on * (this.calm ? .5 : 1); this.glow.position.copy(goal).y += .5; this.glow.intensity = on * (this.calm ? 7 : 17); }
  }
  dispose() { this.scene.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); for (const t of ['day', 'lamp']) SITE.light[t].dispose(); }
}
