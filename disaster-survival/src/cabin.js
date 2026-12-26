// The inside of the plane on screen: airline colours, signs, seat numbers, the people on board, and what happens from the seat.
// The cabin itself is in plane.js. It is put together while the screen is black, for the flight that was chosen.
import { THREE, A, U, buildMeshes, captureRooms, enter, site, loadSite, lightAt } from './render.js';
import { build, SITE, START, MINE, PASSENGERS, CREW, ROWS, FIRST, DOOR, rowY, seat, roomAt } from './plane.js';
import { paint, fill, say, fit, plate, screen, livery, ex, AMBER, INK } from './terminal.js';
import { toWorld, FT } from './kit.js';
import { Person } from './player.js';

const PI = Math.PI, pause = () => new Promise(r => setTimeout(r)), ease = t => t * t * (3 - 2 * t), clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const BRAND = { american: ['#0b2a5c', '#c8202f'], delta: ['#0c2340', '#c01933'], united: ['#0b2f7a', '#5b9bd5'] };
const EYE = [MINE.x, MINE.y - .45, 3.98], VIEW = PI + 1.2; // where the player's eyes are in B22, and the look out of the window
export const LEAVE = 7.4, STUCK = 6.6; // seconds in the seat before the screen darkens: the flight that leaves, and one that does not

// Someone in a seat. `does`: what they are busy with.
class Passenger extends Person {
  constructor(scene, phys, s, does, tint, n) { const [x, , z] = toWorld(s.x, s.y); super(scene, phys, { x, z, yaw: PI }, tint); this.face = PI; this.does = does; this.side = s.side; this.time = n * 1.7; this.amp = 0; this.n = n; this.pos.y = phys.floorAt(x, z);
    if (does === 'phone') { const p = this.phone = new THREE.Group(), body = new THREE.Mesh(new THREE.BoxGeometry(.074, .15, .009), new THREE.MeshBasicMaterial({ color: 0x030304, toneMapped: false })), face = new THREE.Mesh(new THREE.PlaneGeometry(.067, .14), screen(Passenger.app ||= paint(128, 268, (g, w, h) => { fill(g, '#e9eef2', 0, 0, w, h); fill(g, '#3b6ea5', 0, 0, w, 34); for (let i = 0; i < 5; i++) { fill(g, i % 2 ? '#c4d8e8' : '#fff', i % 2 ? 40 : 10, 48 + i * 42, 78, 32); } }), .5)); face.position.z = .0052; p.add(body, face); this.b.elbR.add(p); p.position.set(-.055, -.41, -.055); p.rotation.set(PI / 2 + .25, 0, 0); }
    this.sit(); }
  watch(dt, p) { if (this.does === 'sit') { super.watch(dt, p); } else { this.speed = 0; this.grounded = true; this.pitch = 0; this.yaw = this.face; this.pose(dt); } this.sit(); }
  sit() { // hips on the cushion, knees bent, and the arms and head for what they do
    const B = this.b, br = Math.sin(this.time * 1.1 + this.n) * .012, k = this.n % 3 * .05; this.body.position.set(this.pos.x, this.pos.y - .425, this.pos.z); this.body.rotation.y = this.face; B.hip.rotation.set(0, 0, 0); B.hip.position.y = this.hipY; B.chest.rotation.set(.13 + br, 0, 0);
    for (const [q, s] of [['L', -1], ['R', 1]]) { B['leg' + q].rotation.set(1.42, 0, s * (.07 + k)); B['knee' + q].rotation.set(-1.34 + (s < 0 ? k * 2 : -k), 0, 0); B['arm' + q].rotation.set(.3, 0, -s * .02); B['elb' + q].rotation.set(.95, 0, -s * .28); }
    const h = B.head.rotation; if (this.does === 'phone') { B.armR.rotation.set(.62, 0, -.1); B.elbR.rotation.set(1.18, 0, -.42); B.armL.rotation.set(.5, 0, .08); B.elbL.rotation.set(1.05, 0, .5); h.set(-.42, .06, 0); } else if (this.does === 'sleep') h.set(-.16 + br, this.side * -.25, this.side * .3); else if (this.does === 'window') h.set(-.05, this.side * (.95 + .12 * Math.sin(this.time * .23)), 0); else h.x = -.03;
  }
}
const RUST = [.24, .075, .03], INK2 = [.03, .035, .05], TOPS = [RUST, [.05, .17, .2], [.33, .32, .29], [.3, .05, .06], [.07, .13, .07], [.4, .36, .28], [.09, .07, .2], [.05, .06, .07], [.36, .2, .04], [.13, .2, .32], [.45, .44, .42], [.2, .04, .12], [.04, .09, .24], [.26, .22, .17], [.12, .12, .13]], LEGS = [[.05, .07, .12], INK2, [.2, .17, .12], [.09, .09, .1]], HAIR = [[.02, .014, .01], [.09, .045, .02], [.3, .29, .28], [.28, .17, .07], [.035, .02, .013]];

export class Cabin {
  constructor(renderer) { this.renderer = renderer; this.plan = { SITE, START }; this.gate = null; this.out = []; this.people = []; }
  fetch() { if (!this.files) { this.files = loadSite(SITE, [], 8); this.files.catch(() => { this.files = null; }); } return this.files; }
  prepare(camera, sky, gate) { if (this.gate !== gate) { if (this.scene) this.dispose(); this.gate = gate; this.made = null; } return this.made ||= this.make(camera, sky, gate); }
  async make(camera, sky, gate) {
    await this.fetch(); const scene = this.scene = new THREE.Scene(), near = gate.livery === 'delta' ? 'united' : 'delta'; if (!A.tex[near + '_c']) { A.tex[near + '_c'] = livery({ livery: near }); await pause(); } const world = this.world = build(gate.livery), was = site; await pause();
    this.stale = buildMeshes(world, scene, SITE).stale; this.out = world.doors.map(d => d.g); this.base = this.out.map(g => g.position.z); await pause();
    const sun = this.sun = new THREE.DirectionalLight(new THREE.Color().setRGB(...A.sun.light), 1), low = this.renderer.shadowMap.low, mid = toWorld(6, 48, 0); sun.castShadow = true; sun.shadow.mapSize.set(low ? 1024 : 4096, low ? 1024 : 4096); sun.shadow.bias = -.0003; sun.shadow.normalBias = .02; sun.target.position.set(...mid); sun.position.set(...mid).addScaledVector(new THREE.Vector3(...A.sun.sun), 60); Object.assign(sun.shadow.camera, { left: -26, right: 26, top: 26, bottom: -26, near: 5, far: 120 }); scene.add(sun, sun.target); sun.updateMatrixWorld(); sun.target.updateMatrixWorld();
    this.signs(scene, gate); await pause();
    enter(SITE); const skins = [[.45, .27, .18], [.2, .11, .065], [.36, .2, .125], [.16, .09, .058], [.5, .31, .22]]; this.people = PASSENGERS.map(([s, does], i) => new Passenger(scene, world.phys, seat(s), does, { skin: skins[(i * 3 + 1) % 5], shirt: TOPS[i % TOPS.length], jeans: LEGS[i % 4], shoe: [.05, .05, .05], hair: HAIR[(i * 2 + (i > 7)) % 5], plain: i % 4 > 0 }, i));
    { const [x, , z] = toWorld(CREW.x, CREW.y), q = new Person(scene, world.phys, { x, z, yaw: CREW.yaw }, { skin: skins[2], shirt: gate.livery === 'delta' ? [.13, .02, .06] : [.03, .06, .15], jeans: [.03, .035, .06], shoe: [.02, .02, .02], hair: HAIR[1], plain: true }); q.face = CREW.yaw; q.time = 2; q.amp = 0; q.pose(0); world.phys.addBox(x, z, .2, .2, 0, -.2, 1.8); this.people.push(q); } await pause();
    this.lit(); ex.value = .5; scene.add(sky); const bodies = this.people.map(p => p.body); bodies.forEach(b => { b.visible = false; }); this.renderer.shadowMap.needsUpdate = true; captureRooms(this.renderer, scene, [], SITE, 128); bodies.forEach(b => { b.visible = true; }); await pause();
    if (this.renderer.extensions.has('KHR_parallel_shader_compile')) await this.renderer.compileAsync(scene, camera); else this.renderer.compile(scene, camera); if (was !== SITE) enter(was); this.ready = true; this.doom = 0; return this;
  }
  signs(scene, gate) {
    const [dark, accent] = BRAND[gate.livery], quads = (map, level, list) => { const P = [], T = [], I = []; list.forEach(([c, [u0, v0, u1, v1]], i) => { c.forEach(q => P.push(...toWorld(...q))); T.push(u0, v0, u1, v0, u1, v1, u0, v1); I.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); }); const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(I); const m = new THREE.Mesh(g, screen(map, level)); m.frustumCulled = false; scene.add(m); return m; };
    // row numbers: small flags under the bins that face whoever comes down the aisle; row 22 on the left is the player's
    const W = 256, H = 72, tags = paint(W * 2, H * ROWS, (g) => { for (let r = 1; r <= ROWS; r++) for (const s of [0, 1]) { const x = s * W, y = (r - 1) * H, own = r === MINE.row && !s; fill(g, own ? '#1f9d4c' : '#eef1f2', x, y, W, H); fill(g, own ? '#fff' : dark, x, y + H - 7, W, 7); const c = own ? '#fff' : '#15202b', big = r <= FIRST; say(g, String(r), x + 14, y + H * .47, 56, c, 'left', 700); say(g, big ? (s ? 'D  F' : 'A  C') : s ? 'D E F' : 'A B C', x + W - 14, y + H * .48, 38, c, 'right', 600); } });
    this.tags = quads(tags, .5, [...Array(ROWS * 2)].map((_, i) => { const r = (i >> 1) + 1, s = i % 2, x0 = s ? -2.62 : 1.72, y = rowY(r) - .95, h = 5.08; return [[[x0, y, h], [x0 + .9, y, h], [x0 + .9, y, h + .253], [x0, y, h + .253]], [s * .5, 1 - r / ROWS, s * .5 + .5, 1 - (r - 1) / ROWS]]; }));
    this.tagBacks = quads(paint(8, 8, (g, w, h) => fill(g, '#c9ced1', 0, 0, w, h)), .3, [...Array(ROWS * 2)].map((_, i) => { const r = (i >> 1) + 1, s = i % 2, x0 = s ? -2.62 : 1.72, y = rowY(r) - .94, h = 5.08; return [[[x0 + .9, y, h], [x0, y, h], [x0, y, h + .253], [x0 + .9, y, h + .253]], [0, 0, 1, 1]]; }));
    // the screens in the seat backs
    const show = paint(512, 640, (g, w, h) => { const top = h / 2; fill(g, dark, 0, 0, w, top); const sky = g.createLinearGradient(0, 0, 0, top); sky.addColorStop(0, '#2c5f96'); sky.addColorStop(1, '#a9c9de'); g.fillStyle = sky; g.fillRect(0, 0, w, top); g.fillStyle = '#ffffffcc'; for (const [x, y, r] of [[90, 210, 60], [170, 225, 80], [300, 235, 70], [410, 215, 85]]) { g.beginPath(); g.ellipse(x, y, r, r * .42, 0, 0, 7); g.fill(); } fill(g, dark, 0, top - 70, w, 70); fill(g, accent, 0, top - 74, w, 5); say(g, 'Welcome aboard', 22, top - 35, 38);
      fill(g, '#0d2233', 0, top, w, top); g.strokeStyle = '#6fd08c'; g.lineWidth = 6; g.setLineDash([14, 10]); g.beginPath(); g.moveTo(110, h - 70); g.quadraticCurveTo(230, top + 60, 400, top + 90); g.stroke(); g.setLineDash([]); for (const [x, y] of [[110, h - 70], [400, top + 90]]) { g.fillStyle = '#fff'; g.beginPath(); g.arc(x, y, 9, 0, 7); g.fill(); } fit(g, `${gate.short} ${gate.flight}`, 22, top + 34, 32, 200, '#fff'); fit(g, `To ${gate.city}`, w - 22, h - 34, 34, 330, '#fff', 'right'); });
    const a = -.17, cs = Math.cos(a), sn = Math.sin(a), at = (s, u, v, h) => [s.x + u, s.y + .5 + v * cs - h * sn, 1.42 + v * sn + h * cs], list = []; for (let r = 1; r <= ROWS; r++) for (const l of 'ABCDEF') { const s = seat(l + r); if (!s || (r * 7 + l.charCodeAt(0) * 3) % 11 === 0) continue; const big = r <= FIRST, H1 = (big ? 2.95 : 2.62) * .66 + .06, b = (big ? .15 : .115) + .035 + .0305, q = (r + l.charCodeAt(0)) % 3 ? 0 : .5; list.push([[at(s, .38, b, H1), at(s, -.38, b, H1), at(s, -.38, b, H1 + .44), at(s, .38, b, H1 + .44)], [0, q ? 0 : .5, 1, q ? .5 : 1]]); } this.screens = quads(show, .3, list);
    // signs
    plate(scene, 6.4, 3.1, paint(1024, 496, (g, w, h) => { fill(g, dark, 0, 0, w, h); fill(g, accent, 0, h - 26, w, 26); say(g, 'Welcome aboard', 54, h * .2, 84); fit(g, `${gate.airline} flight ${gate.flight} to ${gate.city}`, 54, h * .45, 58, w - 108, '#dfe7ee', 'left', 500); say(g, 'First class: rows 1 to 4', 54, h * .66, 46, '#b9c8d6', 'left', 500); say(g, 'Economy: rows 5 to 28', 54, h * .81, 46, '#b9c8d6', 'left', 500); }), 17, DOOR.y + 3.56, 5.6, 0, .42);
    plate(scene, 2.1, .46, paint(512, 112, (g, w, h) => { fill(g, INK, 0, 0, w, h); say(g, 'Economy', 26, h * .53, 56); say(g, '5–28', w - 26, h * .53, 56, AMBER, 'right'); }), 0, 21.46, 6.52, 0, .5); plate(scene, 2.1, .46, paint(512, 112, (g, w, h) => { fill(g, INK, 0, 0, w, h); say(g, 'First class', 26, h * .53, 52); say(g, '1–4', w - 26, h * .53, 56, AMBER, 'right'); }), 0, 7.16, 6.52, 0, .5);
    for (const [x, y, t] of [[0, 85.8, 0], [0, 7.44, 180], [0, 21.74, 180]]) plate(scene, .95, .36, paint(256, 96, (g, w, h) => { fill(g, '#f4f6f5', 0, 0, w, h); say(g, 'EXIT', w / 2, h * .54, 66, '#c01f22', 'center', 800); }), x, y, 6.55, t, .5);
  }
  lit() { this.people.forEach(p => p.light(lightAt, U)); }
  // The player sits down: the view glides from where the camera was to the seat.
  sit(camera, player) { this.t = 0; this.from = camera.position.clone(); this.pitch0 = player.pitch; const d = Math.atan2(Math.sin(player.yaw - VIEW), Math.cos(player.yaw - VIEW)); this.yaw = VIEW + d; this.turn = d; this.look = [0, 0]; }
  view(dt, input, camera, calm) { // sitting in B22
    this.t += dt; const k = ease(Math.min(1, this.t / 1.3)), [x, y, z] = toWorld(...EYE), L = this.look; L[0] = clamp(L[0] - input.lookX, -1.5, 2.4); L[1] = clamp(L[1] - input.lookY, -.9, .8); const s = calm ? 0 : (this.speed || 0) * .0011; camera.position.set(x, y, z).lerp(this.from, 1 - k); camera.position.y += Math.sin(this.t * 31) * s + Math.sin(this.t * 47) * s * .6; camera.rotation.set(this.pitch0 * (1 - k) + (L[1] - .04) * k, VIEW + this.turn * (1 - k) + L[0], 0, 'YXZ');
  }
  // The flight that leaves rolls back from the gate; for another one the storm arrives and the lights fail.
  update(dt, boarding, player, exposure) {
    ex.value = Math.max(1e-3, exposure); this.sun.intensity = U.sunLevel.value; const sat = ['seated', 'board'].includes(boarding.stage), t = !sat ? 0 : boarding.stage === 'board' ? 99 : boarding.t, go = sat && boarding.gate?.leaves; this.doom = sat && !boarding.gate?.leaves ? Math.min(1, Math.max(0, t - .8) / 3.6) : 0;
    const q = go ? Math.max(0, Math.min(t, LEAVE + 1) - 2) : 0; this.speed = .55 * q; this.out.forEach((g, i) => { g.position.z = this.base[i] + .275 * q * q; }); const lamp = SITE.lamps * (1 - .82 * ease(Math.min(1, this.doom * 1.4))); if (U.lampLevel.value !== lamp) { U.lampLevel.value = lamp; this.dim = true; } if (this.dim || this.day !== U.dayLevel.value) { this.day = U.dayLevel.value; this.dim = false; this.lit(); } const on = 1 - .75 * this.doom; this.screens.material.uniforms.level.value = .3 * on; this.tags.material.uniforms.level.value = .5 * (1 - .5 * this.doom);
    for (const p of this.people) if (Math.abs(p.pos.z - player.pos.z) < 9) p.watch(dt, player.pos); return q > 0 && q < 7;
  }
  dispose() { this.scene.traverse(o => { if (o.isMesh) o.geometry.dispose(); }); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null; this.scene = null; this.made = null; this.gate = null; this.people = []; this.ready = false; }
}
export { START as ABOARD, roomAt };
