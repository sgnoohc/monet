import { THREE, A, U, load, lightAt, buildMeshes, poseDoor, captureRooms, Mirrors, makeSky, enter, site, HOUSE } from './render.js';
import { buildWorld, toWorld, toPlan, FT } from './house.js';
import { GROUND } from './plan.js';
import { Player } from './player.js';
import { Input } from './input.js';
import { Post } from './post.js';
import { makeNature } from './nature.js';
import { Story, ROOMS } from './story.js';
import { Packing, ITEMS, KINDS, PLACE } from './packing.js';
import { Props } from './props.js';
import { nearestDoor } from './reach.js';
import { Storm } from './storm.js';
import { Lightning } from './lightning.js';
import { Sound } from './sound.js';
import { Car } from './car.js';
import { Trail } from './trail.js';
import { Leaving, PLACES, trail as way } from './leaving.js';
import { Terminal, SITE, START, AGAIN } from './terminal.js';
import { HURRICANE } from './airport.js';
import { Boarding, BELT_IN, STOPS } from './boarding.js';
import { BELT } from './airport.js';

const $ = (id) => document.getElementById(id), canvas = $('view'), query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.NoToneMapping; renderer.outputColorSpace = THREE.LinearSRGBColorSpace; renderer.info.autoReset = false;
const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(66, 1, .06, 700), post = new Post(renderer), low = query.has('low') || matchMedia('(pointer: coarse)').matches && !matchMedia('(any-pointer: fine)').matches; // phones and tablets
const bar = $('bar'), tick = () => new Promise(r => setTimeout(r));
await load(Math.min(8, renderer.capabilities.getMaxAnisotropy()), p => { bar.style.width = p * 80 + '%'; });
enter(HOUSE); const world = buildWorld(); bar.style.width = '86%'; await tick();
const { fans, mirrors, stale } = buildMeshes(world, scene); if (stale) document.body.dataset.stale = 1;
const sky = makeSky(scene), nature = makeNature(scene, world, low);

const sun = new THREE.DirectionalLight(new THREE.Color().setRGB(...A.sun.light), 1), SUN = new THREE.Vector3(...A.sun.sun); sun.castShadow = true; sun.shadow.mapSize.set(low ? 2048 : 4096, low ? 2048 : 4096); sun.shadow.bias = -.0002; sun.shadow.normalBias = .018;
const mid = toWorld(19.5, 30); sun.target.position.set(...mid); sun.position.set(...mid).addScaledVector(SUN, 40); Object.assign(sun.shadow.camera, { left: -19, right: 19, top: 21, bottom: -21, near: 5, far: 80 }); scene.add(sun, sun.target); sun.updateMatrixWorld(); sun.target.updateMatrixWorld(); renderer.shadowMap.autoUpdate = false; renderer.shadowMap.needsUpdate = true;

const at = (query.get('at') || '23.8,-24.5').split(',').map(Number), [sx, , sz] = toWorld(at[0], at[1]), player = new Player(scene, world.phys, { x: sx, z: sz, yaw: (at[2] ?? 4) * Math.PI / 180 }), input = new Input(canvas), glass = new Mirrors(mirrors, scene);
if (query.has('open')) world.doors.forEach(d => { d.open = true; d.t = 1; d.solid.on = false; if (d.leaf) d.leaf.on = true; poseDoor(d); });
player.body.visible = false; captureRooms(renderer, scene, [nature.near]); const packing = new Packing(), props = new Props(scene, world.phys), car = new Car(scene, world.phys, low), leaving = new Leaving(), trail = new Trail(scene, way(world.phys)), weather = new Storm(scene, renderer, [nature.near, sky, ...nature.plants], sun, low, HOUSE), lightning = new Lightning(scene, matchMedia('(prefers-reduced-motion: reduce)').matches), sound = new Sound(); bar.style.width = '100%';
const boarding = new Boarding(), terminal = new Terminal(renderer); renderer.shadowMap.low = low; let view = scene; // the scene on screen: the house, later the airport
const force = query.has('storm') ? +query.get('storm') : null; // ?storm=0..1 fixes the weather
const cam = query.get('cam')?.split(',').map(Number); // ?cam=x,y,h,yaw,pitch,fov in plan feet and degrees, for screenshots
if (cam) document.body.classList.add('playing', 'shot');

let sharp = +query.get('scale') || 1, slow = 0;
function size() { renderer.setPixelRatio(Math.min(devicePixelRatio, low ? 1 : 1.5) * sharp); renderer.setSize(innerWidth, innerHeight, false); const v = renderer.getDrawingBufferSize(new THREE.Vector2()); post.size(v.x, v.y); camera.aspect = innerWidth / innerHeight; camera.fov = cam?.[5] || (innerWidth < innerHeight ? 82 : 66); camera.updateProjectionMatrix(); }
addEventListener('resize', size); size();

world.doors.forEach(d => { d.first = d.open; });
function toggle(d) { d.open = !d.open; sound.door(d); if (d.leaf) d.leaf.on = false; if (d.twin) d.twin.open = d.open; }
// What the use button does right now, at the airport or at home. During the warning, things to take or pack and the car come before doors.
const aimAt = () => story.phase === 'there' ? boarding.target(player.pos, player.yaw) : story.phase === 'warning' && ((!packing.done && packing.target(world.phys, player.pos, player.yaw)) || leaving.target(player.pos, player.yaw)) || nearestDoor(world, player.pos, player.yaw);
function use(a) {
  if (a.door) toggle(a.door); if (a.take) { packing.take(a.take); props.take(a.take, player); sound.take(); }
  if (a.pack) { const list = packing.pack(), wait = props.pack(list, player, [...new Set(list.map(i => i.kind))].filter(k => packing.count('packed', k) === ITEMS.filter(i => i.kind === k).length)); sound.pack(list.length, new Set(list.map(i => i.kind)).size && KINDS.filter(k => list.some(i => i.kind === k) && packing.count('packed', k) === ITEMS.filter(i => i.kind === k).length).length); if (packing.done) { story.spare = story.clock; leaving.go('haul'); props.haul(player, wait); trail.show(true); } }
  if (a.load) { leaving.go('load'); props.load(car); trail.show(false); sound.load(); }
  if (a.drive) leaving.go('choose');
  if (a.belt) { boarding.go('body'); boarding.ride = 0; props.ride({ x: BELT_IN.x, y: BELT.h * FT, z: BELT_IN.z, stops: STOPS, speed: 1.4 }); sound.belt(); }
  if (a.collect) { boarding.go('gates'); props.lift(player); }
  if (a.board) boarding.board(a.board);
}
const says = a => a.door ? `${a.door.open ? 'close' : 'open'} ${a.door.name}` : a.take ? `take ${a.take.name}` : a.load ? 'put the suitcases in the car' : a.drive ? 'choose where to drive' : a.belt ? 'put the suitcases on the belt' : a.collect ? 'pick up the suitcases' : a.board ? `board ${a.board.short} to ${a.board.city}` : `pack ${a.pack} ${a.pack === 1 ? 'thing' : 'things'}`;
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };

const story = new Story(), storm = $('storm'), goalTitle = $('goal').querySelector('b'), goalText = $('goal').querySelector('p'), list = $('list');
const rows = KINDS.map(k => { const r = document.createElement('div'), n = document.createElement('span'), items = ITEMS.filter(i => i.kind === k), c = document.createElement('span'); n.textContent = k; r.append(n, ...items.map(() => document.createElement('i')), c); list.append(r); return { k, r, c, total: items.length }; });
// Where to drive: move up and down, then use. Touch can tap a place.
const chooser = $('choose'), options = PLACES.map((p, i) => { const b = document.createElement('button'); b.textContent = p.name; b.addEventListener('pointerdown', e => { e.preventDefault(); leaving.pick = i; depart(); }); chooser.querySelector('div').append(b); return b; }); let held = 0;
function depart() { const p = leaving.choose(); if (!p) return; story.leave(); leaving.hold = true; }
// The airport is put together once the screen is black.
function build() { terminal.prepare(camera, sky).then(() => { leaving.hold = false; }, e => { console.error(e); $('fade').classList.add('stuck'); }); }
function choosing(i) { const s = Math.abs(i.moveY) > .5 ? Math.sign(i.moveY) : 0; if (s && s !== held) leaving.move(s); held = s; if (i.use) depart(); }
// The screen is black now: a new place.
function stand(p) { const [x, , z] = toWorld(p.x, p.y); player.pos.set(x, player.phys.floorAt(x, z), z); player.yaw = player.face = p.yaw; player.pitch = -.03; player.vx = player.vz = player.vy = 0; player.eye = player.pos.y + 1.6; exposure = 0; moving = 2; }
function arrive() {
  story.arrive(); view = terminal.scene; enter(SITE); player.phys = terminal.world.phys; view.add(player.body); view.add(sky); weather.enter(view, renderer, [sky, player.body], SITE, force ?? story.storm); sun.shadow.map?.dispose(); sun.shadow.map = null; stand(START); props.move(view, player.phys, player); boarding.go('bags'); if (terminal.stale) document.body.dataset.stale = 1;
}
function again() { boarding.again(); stand(AGAIN); props.move(view, player.phys, player); } // back in front of the gates
$('retry').addEventListener('pointerdown', e => { e.preventDefault(); boarding.stage === 'lost' ? again() : location.reload(); });
function showEnd() { const s = boarding.stage, g = boarding.gate, end = $('end'); end.hidden = s !== 'lost' && s !== 'gone'; if (end.hidden) return; end.className = s; const lost = s === 'lost';
  setText(end.querySelector('h2'), lost ? 'You died.' : 'You got out in time'); setText($('reason'), lost ? 'Reason: failed departure' : `${g.airline} flight ${g.flight} to ${g.city} took off at ${g.time}, before the hurricane reached the airport.`);
  setText($('why'), lost ? `The ${g.short} flight was due out at ${g.time}. The hurricane reached the airport at ${HURRICANE}.` : 'To be continued'); setText($('retry'), `${{ gamepad: 'X: ', touch: '' }[input.device] ?? 'E: '}${lost ? 'try again' : 'play again'}`); }
function showLeaving() {
  const s = leaving.stage; chooser.hidden = s !== 'choose'; if (s === 'choose') { options.forEach((b, i) => b.classList.toggle('on', i === leaving.pick)); setText(chooser.querySelector('p'), { gamepad: 'Stick or D-pad to move, X to choose', touch: 'Tap a place' }[input.device] || 'W and S to move, E to choose'); }
  $('fade').style.opacity = Math.max(leaving.black, boarding.black); if (s === 'drive') setText($('fade'), $('fade').classList.contains('stuck') ? `The ${leaving.place.name.toLowerCase()} could not be loaded. Refresh the page to try again.` : `Driving to the ${leaving.place.name.toLowerCase()}…`); if (boarding.stage === 'board') setText($('fade'), `Boarding ${boarding.gate.short} flight ${boarding.gate.flight} to ${boarding.gate.city}…`);
}
function showStory() {
  const exploring = story.phase === 'explore', here = story.phase === 'hurricane', gone = story.phase === 'away' || story.phase === 'there'; list.hidden = exploring || gone; storm.hidden = exploring || gone;
  if (gone) { const [t, p] = { bags: ['You made it to the airport', 'Go through security. First put your suitcases on the belt.'], body: ['Go through security', 'Walk into the body scanner and stand still.'], scan: ['Go through security', 'Stand still…'], collect: ['Go through security', boarding.bagsOut ? 'You are clear. Pick up your suitcases at the end of the belt.' : 'You are clear. Your suitcases are still in the x-ray machine.'] }[boarding.stage] || ['Catch a flight', `Three flights are boarding, but the hurricane gets here at ${HURRICANE}. Read the signs at the gates and board the right one.`]; setText(goalTitle, t); setText(goalText, p); return; }
  if (exploring) { setText(goalTitle, `Rooms visited: ${story.seen.size} of ${ROOMS.length}`); setText(goalText, `Still to see: ${story.unseen.join(', ')}`); return; }
  const held = packing.count('held'), packed = packing.count('packed'); setText(goalTitle, here ? `You packed ${packed} of ${ITEMS.length}` : packing.done ? `All packed with ${story.spare} to spare` : 'Pack the suitcases');
  setText(goalText, here ? 'You did not get away in time. Refresh the page to try again.' : packing.done ? { haul: 'Follow the green trail to the car. The suitcases roll along behind you.', load: 'Loading the suitcases…' }[leaving.stage] || 'Get in the car and choose where to drive.' : held ? `Carrying ${held}. Take ${held === 1 ? 'it' : 'them'} to the suitcases in the ${PLACE}.` : 'Find these around the house, then bring them to the suitcases in the ' + PLACE + '.');
  for (const { k, r, c, total } of rows) { const p = packing.count('packed', k), h = packing.count('held', k); r.querySelectorAll('i').forEach((e, i) => { e.className = i < p ? 'in' : i < p + h ? 'held' : ''; }); setText(c, `${p} of ${total}`); }
  setText(storm.firstChild, here ? 'The hurricane is here' : 'Hurricane arrives in'); setText(storm.lastChild, here ? '' : story.clock); storm.classList.toggle('soon', here || story.left <= 10);
}
function start() { input.playing = true; sound.start(); document.body.classList.add('playing'); input.lock(canvas); }
const quiet = $('sound'), showSound = () => { quiet.textContent = sound.on ? 'Sound on' : 'Sound off'; quiet.setAttribute('aria-pressed', sound.on); }; quiet.onclick = () => { sound.toggle(); showSound(); }; addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat) { sound.toggle(); showSound(); } }); showSound();
// What is underfoot, for the sound of steps: floorboards, something hard, or grass.
function ground(x, y) { if (site !== HOUSE) return 'hard'; const r = HOUSE.rooms.find(r => x >= r[1] && x < r[2] && y >= r[3] && y < r[4]); return r ? r[5] === 'plank' ? 'plank' : 'hard' : nature.lawn(x, y) ? 'grass' : 'hard'; }
function pause() { sound.pause(); input.playing = false; input.keys.clear(); document.body.classList.remove('playing'); $('start').textContent = 'Keep walking'; }
$('start').onclick = start; document.addEventListener('visibilitychange', () => { if (document.hidden && input.playing) pause(); }); for (const e of ['pointerdown', 'keydown']) addEventListener(e, () => { if (input.playing) sound.start(); }); // a gamepad alone may not be allowed to turn sound on
 document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && input.device === 'keyboard') pause(); });
for (const b of document.querySelectorAll('[data-act]')) b.addEventListener('pointerdown', e => { e.preventDefault(); input.press(b.dataset.act); });
if ('ontouchstart' in window) document.body.classList.add('touch');

// Exposure follows how much light reaches the spots just ahead of the camera, like an eye adjusting.
let exposure = 0; const dir = new THREE.Vector3(), white = new THREE.Vector3(1, 1, 1), seen = new THREE.Vector3(), one = new THREE.Vector3();
function expose(dt) { // also shifts white balance part of the way, so warm lamps look warm but not orange
  camera.getWorldDirection(dir); let s = 0; const h = (camera.position.y - .1) / FT, flat = Math.hypot(dir.x, dir.z) || 1, c = camera.position, open = Math.max(0, player.phys.ray(c.x, c.y, c.z, dir.x / flat, 0, dir.z / flat, 3, true) - .2) / flat; seen.set(0, 0, 0);
  for (let r of [0, 1.2, 2.6]) { r = Math.min(r, open); // walls block the view, windows do not
    const [x, y] = toPlan(camera.position.x + dir.x * r, camera.position.z + dir.z * r), [d, l] = lightAt(x, y, h); one.set(.004, .004, .004); const D = weather.day / 6, L = U.lampLevel.value / 6; for (let i = 0; i < 18; i += 3) one.set(one.x + d[i] * D + l[i] * L, one.y + d[i + 1] * D + l[i + 1] * L, one.z + d[i + 2] * D + l[i + 2] * L); if (site.zoneAt(x, y, h) === 'out') one.addScalar(1.4 * U.sunLevel.value); const m = (one.x + one.y + one.z) / 3; s += Math.log(m); seen.addScaledVector(one, 1 / m / 3); }
  const E = Math.exp(s / 3), want = Math.min(80, 2.9 / E ** .9) * weather.dim(site.zoneAt(...toPlan(c.x, c.z), h) !== 'out'), k = 1 - Math.exp(-dt * 2.2), wb = v => Math.max(.7, Math.min(1.5, v)) ** -.42; exposure = exposure ? exposure * Math.exp(Math.log(want / exposure) * k) : want; one.set(wb(seen.x), wb(seen.y), wb(seen.z)); one.multiplyScalar(3 / (one.x + one.y + one.z)); white.lerp(one, k);
}

// Draws fewer pixels when the graphics chip cannot keep up (under about 45 frames a second for two seconds).
function keepUp(raw) { slow = raw > .022 && raw < .3 ? slow + raw : Math.max(0, slow - raw * 2); if (slow > 2 && sharp > .62 && !cam) { sharp *= .85; slow = 0; size(); } }

const clock = new THREE.Clock(), last = new THREE.Vector3(); let moving = 2, frames = 0;
function frame() {
  const raw = clock.getDelta(), dt = Math.min(raw, .05), i = input.read(dt); keepUp(raw);
  if (i.start) input.playing ? pause() : start();
  if (!input.playing) Object.assign(i, { moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, use: false, view: false });
  if (leaving.stage === 'choose' && story.phase === 'hurricane') leaving.go('ready'); // too late
  if (leaving.stage === 'choose' && input.playing) { choosing(i); Object.assign(i, { moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, use: false, view: false }); }
  if (leaving.stage === 'drive') Object.assign(i, { moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, use: false, view: false });
  if (['board', 'gone', 'lost'].includes(boarding.stage)) { if (i.use && boarding.t > .8 && boarding.stage !== 'board') boarding.stage === 'lost' ? again() : location.reload(); Object.assign(i, { moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, use: false, view: false }); }
  if (i.view) player.first = !player.first;
  player.update(dt, i); player.aim(camera, dt);
  const aim = leaving.stage === 'choose' || leaving.stage === 'drive' ? null : aimAt(); if (aim && i.use) use(aim); if (props.update(dt, input.playing && aim)) moving = 2;
  if (props.rolling.length && props.roll(dt, player)) moving = 2; if (input.playing) { if (leaving.stage === 'drive' && leaving.black === 1) build(); if (leaving.update(dt) === 'arrive') arrive(); if (story.phase === 'there') boarding.update(dt, player.pos); } if (view !== scene && terminal.update(dt, boarding, player, exposure)) moving = 2;
  car.update(dt, input.playing && (aim?.load || aim?.drive), ['ready', 'choose', 'drive'].includes(leaving.stage)); trail.update(dt, exposure); showLeaving(); showEnd();
  for (const d of world.doors) { const g = d.open ? 1 : 0; if (d.t !== g) { const s = dt / (d.type === 'garage' ? 2.6 : .55); d.t = g > d.t ? Math.min(g, d.t + s) : Math.max(g, d.t - s); poseDoor(d); d.solid.on = d.t < .6; if (d.leaf && d.t === 1) d.leaf.on = true; moving = 2; } }
  fans.forEach(f => { if (f) f.rotation.y += dt * 3.4; }); U.time.value += dt;
  if (cam) { const [x, y, z] = toWorld(...cam); camera.position.set(x, y, z); camera.rotation.set((cam[4] || 0) * Math.PI / 180, (cam[3] || 0) * Math.PI / 180, 0, 'YXZ'); player.body.visible = query.has('body'); }
  camera.updateMatrixWorld(); { const on = view !== scene || leaving.stage === 'drive' ? 0 : force !== null ? (force < 2 / 3 ? 0 : Math.max(.001, force * 3 - 2)) : story.lightning, hit = lightning.update(input.playing || cam ? dt : 0, on, camera, exposure); if (hit) sound.thunder(hit); weather.flash = view === scene ? lightning.flash : 0; }
  weather.update(cam ? 9 : dt, force ?? story.storm, camera, innerHeight * renderer.getPixelRatio()); sky.position.copy(camera.position); nature.update(camera);
  if (player.pos.distanceToSquared(last) > 1e-7 || player.speed > .05) { last.copy(player.pos); moving = 2; }
  if (moving > 0) { renderer.shadowMap.needsUpdate = true; moving--; }
  player.light(lightAt, U); expose(cam ? 9 : dt); if (input.playing) { const [x, y] = toPlan(player.pos.x, player.pos.z); sound.steps(player, ground(x, y)); sound.update({ gale: U.gale.value, rain: U.rain.value, blow: U.blow.value, inside: leaving.stage === 'drive' || site.zoneAt(x, y) !== 'out', roll: props.rolling.length ? player.speed : 0, motor: world.doors.some(d => d.type === 'garage' && d.t !== (d.open ? 1 : 0)) }); }
  const room = site.roomAt(...toPlan(player.pos.x, player.pos.z)); setText($('place'), story.phase === 'there' ? `Airport, ${room.toLowerCase()}` : room); if (input.playing) story.update(Math.min(raw, .25), room); showStory();
  setText($('prompt'), aim && input.playing ? `${{ gamepad: 'X', touch: 'Tap Use' }[input.device] || 'E'}: ${says(aim)}` : '');
  renderer.info.reset(); if (leaving.stage !== 'drive' || leaving.black < 1) { if (view === scene) glass.draw(renderer, camera, nature.near); renderer.setRenderTarget(post.main); renderer.render(view, camera); post.finish(exposure, U.time.value, white); }
  if (++frames === 3) document.body.classList.add('ready');
}
if (query.has('airport')) { await terminal.prepare(camera, sky); story.phase = 'away'; leaving.place = PLACES[0]; leaving.stage = 'there'; arrive(); if (query.get('airport') === 'gates') { boarding.go('gates'); stand(AGAIN); props.move(view, player.phys, player); } } // ?airport or ?airport=gates starts there
renderer.setAnimationLoop(frame);
window.game = { lightning, sound, boarding, terminal, get view() { return view; }, car, leaving, trail, story, weather, packing, props, post, player, world, scene, renderer, input, toggle, camera, U, get exposure() { return exposure; }, get frames() { return frames; }, get sharp() { return sharp; }, GROUND };
