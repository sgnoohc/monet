import { THREE, A, U, load, lightAt, buildMeshes, poseDoor, captureRooms, Mirrors, makeSky, enter, site, HOUSE } from './render.js';
import { buildWorld, toWorld, toPlan, FT } from './house.js';
import { GROUND } from './plan.js';
import { Player, FAST } from './player.js';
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
import { HURRICANE, GATES } from './airport.js';
import { Boarding, BELT_IN, STOPS } from './boarding.js';
import { BELT } from './airport.js';
import { LONGLEAF } from './longleaf.js';
import { CARS, TRAILS, CITY, START as LANDING } from './arrival.js';
import { Rental } from './rental.js';
import { Road } from './road.js';
import { Crossing, Return, Homeward, HOMES } from './drive.js';
import { Driver } from './driver.js';
import { START as CROSSROADS } from './crossing.js';
import { QUILLWOOD } from './quillwood.js';
import { path as toBay } from './depart.js';
import { Cabin, ABOARD } from './cabin.js';
import { DOOR as PLANE_DOOR } from './plane.js';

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

const at = (query.get('at') || '23.8,-24.5').split(',').map(Number), [sx, , sz] = toWorld(at[0], at[1]), player = new Player(scene, world.phys, { x: sx, z: sz, yaw: (at[2] ?? 4) * Math.PI / 180 }), input = new Input(canvas), glass = new Mirrors(mirrors, scene); player.boost = Math.max(1, Math.min(10, +query.get('speed') || FAST));
if (query.has('open')) world.doors.forEach(d => { d.open = true; d.t = 1; d.solid.on = false; if (d.leaf) d.leaf.on = true; poseDoor(d); });
player.body.visible = false; captureRooms(renderer, scene, [nature.near]); const packing = new Packing(), props = new Props(scene, world.phys), car = new Car(scene, world.phys, low), leaving = new Leaving(), trail = new Trail(scene, way(world.phys)), weather = new Storm(scene, renderer, [nature.near, sky, ...nature.plants], sun, low, HOUSE), lightning = new Lightning(scene, matchMedia('(prefers-reduced-motion: reduce)').matches), sound = new Sound(); bar.style.width = '100%';
const boarding = new Boarding(), terminal = new Terminal(renderer), second = new Terminal(renderer, LONGLEAF), rental = new Rental(), calm = matchMedia('(prefers-reduced-motion: reduce)').matches, road = new Road(renderer, calm), crossing = new Crossing(), last = new Terminal(renderer, QUILLWOOD), cabin = new Cabin(renderer), giving = new Return(), homeward = new Homeward(), driver = new Driver(); renderer.shadowMap.low = low; terminal.fetch(); let view = scene, here = null, path = null; // the scene on screen (the house, later an airport or the road), which one, and the trail to the rental car or its parking space
second.onSlide = last.onSlide = () => sound.slide();
const force = query.has('storm') ? +query.get('storm') : null; // ?storm=0..1 fixes the weather
const cam = query.get('cam')?.split(',').map(Number); // ?cam=x,y,h,yaw,pitch,fov in plan feet and degrees, for screenshots
if (cam) document.body.classList.add('playing', 'shot');

let sharp = +query.get('scale') || 1, slow = 0;
function size() { renderer.setPixelRatio(Math.min(devicePixelRatio, low ? 1 : 1.5) * sharp); renderer.setSize(innerWidth, innerHeight, false); const v = renderer.getDrawingBufferSize(new THREE.Vector2()); post.size(v.x, v.y); camera.aspect = innerWidth / innerHeight; camera.fov = cam?.[5] || (innerWidth < innerHeight ? 82 : 66); camera.updateProjectionMatrix(); }
addEventListener('resize', size); size();

world.doors.forEach(d => { d.first = d.open; });
function toggle(d) { d.open = !d.open; sound.door(d); if (d.leaf) d.leaf.on = false; if (d.twin) d.twin.open = d.open; }
// What the use button does right now, at the airport or at home. During the warning, things to take or pack and the car come before doors.
const aimAt = () => story.phase === 'landed' ? rental.target(player.pos, player.yaw) : story.phase === 'back' && giving.stage !== 'done' ? giving.parked ? { park: true } : null : ['road', 'home'].includes(story.phase) ? null : ['there', 'back'].includes(story.phase) ? boarding.target(player.pos, player.yaw) : story.phase === 'warning' && ((!packing.done && packing.target(world.phys, player.pos, player.yaw)) || leaving.target(player.pos, player.yaw)) || nearestDoor(world, player.pos, player.yaw);
function use(a) {
  if (a.door) toggle(a.door); if (a.take) { packing.take(a.take); props.take(a.take, player); sound.take(); }
  if (a.pack) { const list = packing.pack(), wait = props.pack(list, player, [...new Set(list.map(i => i.kind))].filter(k => packing.count('packed', k) === ITEMS.filter(i => i.kind === k).length)); sound.pack(list.length, new Set(list.map(i => i.kind)).size && KINDS.filter(k => list.some(i => i.kind === k) && packing.count('packed', k) === ITEMS.filter(i => i.kind === k).length).length); if (packing.done) { story.spare = story.clock; leaving.go('haul'); props.haul(player, wait); trail.show(true); } }
  if (a.load) { leaving.go('load'); props.load(car); trail.show(false); sound.load(); }
  if (a.drive) { leaving.go('choose'); ask('Where do you want to drive?', PLACES, leaving, depart); }
  if (a.belt) { boarding.go('body'); boarding.ride = 0; props.ride({ x: BELT_IN.x, y: BELT.h * FT, z: BELT_IN.z, stops: STOPS, speed: 1.4 }); sound.belt(); }
  if (a.collect) { boarding.go('gates'); props.lift(player); }
  if (a.board) { boarding.board(a.board); sound.door({ open: true }); cabin.fetch(); }
  if (a.sit) { boarding.sit(); boarding.hold = boarding.gate.leaves; cabin.sit(camera, player); sound.sit(); sound.chime(); }
  if (a.rent) { rental.go('choose'); ask('Which car do you want?', CARS, rental, hire); }
  if (a.stow) { rental.go('load'); props.load(second.cars[CARS.indexOf(rental.car)]); path?.show(false); sound.load(); }
  if (a.away) { rental.go('drive'); rental.hold = true; }
  if (a.park) { giving.go('out'); path?.show(false); sound.park(); }
}
const says = a => a.door ? `${a.door.open ? 'close' : 'open'} ${a.door.name}` : a.take ? `take ${a.take.name}` : a.load ? 'put the suitcases in the car' : a.drive ? 'choose where to drive' : a.belt ? 'put the suitcases on the belt' : a.collect ? 'pick up the suitcases' : a.board ? `board ${a.board.short} to ${a.board.city}` : a.sit ? 'sit down in seat B22' : a.rent ? rental.car ? 'choose another car' : 'rent a car' : a.stow ? 'put the suitcases in the car' : a.away ? 'drive away' : a.park ? 'return the car' : `pack ${a.pack} ${a.pack === 1 ? 'thing' : 'things'}`;
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };

const story = new Story(), storm = $('storm'), goalTitle = $('goal').querySelector('b'), goalText = $('goal').querySelector('p'), list = $('list');
const rows = KINDS.map(k => { const r = document.createElement('div'), n = document.createElement('span'), items = ITEMS.filter(i => i.kind === k), c = document.createElement('span'); n.textContent = k; r.append(n, ...items.map(() => document.createElement('i')), c); list.append(r); return { k, r, c, total: items.length }; });
// A question with a list of answers (where to drive, which car): move up and down, then use. Touch can tap one. `who` keeps the choice.
const chooser = $('choose'); let options = [], held = 0, act = null;
function ask(title, list, who, then) { setText(chooser.querySelector('b'), title); chooser.setAttribute('aria-label', title); act = then; options = list.map((p, i) => { const b = document.createElement('button'); b.textContent = p.name[0].toUpperCase() + p.name.slice(1); b.addEventListener('pointerdown', e => { e.preventDefault(); who.pick = i; then(); }); return b; }); chooser.querySelector('div').replaceChildren(...options); }
const asking = () => leaving.stage === 'choose' ? leaving : rental.stage === 'choose' ? rental : homeward.stage === 'choose' ? homeward : null;
function guide(pts, wide) { if (path) { path.mesh.removeFromParent(); path.mesh.geometry.dispose(); } path = new Trail(view, pts, wide); path.show(true); }
function hire() { const c = rental.choose(); guide(way(player.phys, TRAILS[CARS.indexOf(c)])); sound.take(); }
function depart() { const p = leaving.choose(); if (!p) return; story.leave(); leaving.hold = true; }
// The airport is put together once the screen is black.
function build() { terminal.prepare(camera, sky).then(() => { leaving.hold = false; }, e => { console.error(e); $('fade').classList.add('stuck'); }); }
function choosing(i, who) { const s = Math.abs(i.moveY) > .5 ? Math.sign(i.moveY) : 0; if (s && s !== held) who.move(s); held = s; if (i.use) act(); }
// The same for the places after that: the airport the flight goes to, the road, and the last airport. `who` waits on the black screen.
function ready(place, who, extra) { place.prepare(camera, sky, extra).then(() => { who.hold = false; }, e => { console.error(e); $('fade').classList.add('stuck'); }); }
// The screen is black now: a new place.
function stand(p) { const [x, , z] = toWorld(p.x, p.y); player.pos.set(x, player.phys.floorAt(x, z), z); player.yaw = player.face = p.yaw; player.pitch = -.03; player.vx = player.vz = player.vy = 0; player.eye = player.pos.y + 1.6; exposure = 0; moving = 2; }
function visit(t, p) { here = t; view = t.scene; enter(t.plan.SITE); player.phys = t.world.phys; view.add(player.body); view.add(sky); weather.enter(view, renderer, [sky, player.body, ...(t.car ? [t.car.g] : [])], t.plan.SITE, force ?? story.storm); sun.shadow.map?.dispose(); sun.shadow.map = null; stand(p); props.move(view, player.phys, player); if (t.stale) document.body.dataset.stale = 1; if (path) { path.mesh.removeFromParent(); path = null; } }
function stowed() { props.rolling = []; for (const c of props.cases.values()) c.g.visible = c.blob.visible = false; player.body.visible = false; } // everything is in the car
function arrive() { story.arrive(); visit(terminal, START); boarding.go('bags'); second.fetch(); }
// Through the gate door and into the plane. The suitcases wait beside the plane's door, for the hold.
function board() { visit(cabin, ABOARD); props.rolling.forEach((c, n) => { c.at.set(...toWorld(8.8 + n * 1.5, PLANE_DOOR.y - 2.9)); c.dir.set(0, 0, 1); props.stand(c); c.p.light(); }); props.rolling = []; }
// What boarding.js says happened at an airport that has flights.
function flying(dt, next) { if (boarding.hold && boarding.black === 1) { if (boarding.stage === 'enter') ready(cabin, boarding, boarding.gate); else if (next) ready(next, boarding); } const e = boarding.update(dt, player.pos); if (e === 'enter') boarding.hold = true; if (e === 'aboard') board(); return e; }
function land() { story.land(); visit(second, LANDING); rental.go('find'); road.fetch(); if (terminal.scene) terminal.dispose(); if (cabin.scene) cabin.dispose(); }
// Driving north, to the intersection between the two bridges.
function drive() { story.drive(); visit(road, CROSSROADS); stowed(); crossing.start(road.world.phys); road.place(crossing); driver.reset(CROSSROADS.yaw); last.fetch(); if (second.scene) second.dispose(); }
// Over the short bridge: the last airport. The rental car has to go back into its empty space first.
function cross() { story.cross(); visit(last, last.plan.START); stowed(); const n = CARS.indexOf(rental.car), c = last.cars[n]; c.block.forEach(b => { b.on = false; }); giving.start(last.world.phys, last.plan.START, CARS[n]); driver.reset(last.plan.START.yaw); guide(way(player.phys, toBay(CARS[n])), 2.6); if (road.scene) road.dispose(); }
function getOut() { const n = CARS.indexOf(rental.car), b = CARS[n], c = last.cars[n], [x, , z] = toWorld(b.x, b.nose), y = player.phys.floorAt(x, z + 2.55), ahead = Math.cos(giving.car.yaw) > 0; c.place({ x, y, z: z - 2.55, yaw: ahead ? 0 : Math.PI }); c.block.forEach(q => { q.on = true; }); stand({ x: b.x + 6, y: -58, yaw: -.12 }); props.move(view, player.phys, player); boarding.start(last.plan.GATES); }
// Landed in Florida: the last choice, still on the black screen, and then home on a fine day.
function flown() { homeward.go('choose'); ask('You landed in Florida. Where do you want to drive?', HOMES, homeward, () => homeward.choose()); }
function home() { story.home(); boarding.t = 9; here = null; view = scene; enter(HOUSE); player.phys = world.phys; scene.add(player.body, sky); weather.enter(scene, renderer, [nature.near, sky, player.body, ...nature.plants], HOUSE, 0); sun.shadow.map?.dispose(); sun.shadow.map = null; car.gate(0); trail.show(false); stand({ x: 22.6, y: -16, yaw: .12 }); props.move(scene, world.phys, player); if (last.scene) last.dispose(); if (cabin.scene) cabin.dispose(); }
// Caught by the hurricane: back into the great room with the full countdown and everything where it was.
function restart() { story.again(); packing.reset(); props.reset(); leaving.reset(); trail.show(false); car.gate(0); stand({ x: 28.5, y: 50, yaw: -.7 }); }
function again() { boarding.again(); visit(terminal, AGAIN); } // back in front of the gates
// How it ended: caught at the house, lost at the gates, electrocuted on the bridge, or home again.
const ended = () => story.caught ? 'caught' : boarding.stage === 'lost' ? 'lost' : crossing.stage === 'dead' ? 'shock' : story.won ? 'won' : null; let since = 0;
function next() { const e = ended(); since = 0; if (e === 'caught') restart(); else if (e === 'lost') again(); else if (e === 'shock') { crossing.again(); road.reset(); road.place(crossing); driver.reset(CROSSROADS.yaw); exposure = 0; } else if (e) location.href = location.pathname; }
$('retry').addEventListener('pointerdown', e => { e.preventDefault(); next(); });
function showEnd() { const s = ended(), g = boarding.gate, end = $('end'); end.hidden = !s; if (!s) return; const dead = s !== 'won'; end.className = dead ? 'lost' : 'won';
  setText(end.querySelector('h2'), dead ? 'You died.' : 'You beat the game!'); setText($('reason'), { caught: 'Reason: the hurricane reached you', lost: 'Reason: failed departure', shock: 'Reason: electric shock', won: 'You survived the hurricane and made it home.' }[s]);
  setText($('why'), { caught: `You were still at the house when the time ran out, with ${packing.count('packed')} of ${ITEMS.length} things packed.`, lost: g && `The ${g.short} flight was due out at ${g.time}. The hurricane reached the airport at ${HURRICANE}.`, shock: 'The long bridge snapped and pulled down a power line. It hit your car before the car could fall.', won: '' }[s]); setText($('retry'), `${{ gamepad: 'X: ', touch: '' }[input.device] ?? 'E: '}${dead ? 'try again' : 'play again'}`); }
const STUCK = 'The next place could not be loaded. Refresh the page to try again.', blackness = () => Math.max(leaving.black, boarding.black, rental.black, story.black, crossing.black, giving.black, homeward.black);
function showLeaving() {
  const s = leaving.stage, q = asking(); chooser.hidden = !q; if (q) { options.forEach((b, i) => b.classList.toggle('on', i === q.pick)); setText(chooser.querySelector('p'), options.length < 2 ? { gamepad: 'X to choose', touch: 'Tap it' }[input.device] || 'E to choose' : { gamepad: 'Stick or D-pad to move, X to choose', touch: 'Tap one' }[input.device] || 'W and S to move, E to choose'); }
  $('fade').style.opacity = blackness(); if (story.phase === 'hurricane') setText($('fade'), ''); if (rental.stage === 'drive') setText($('fade'), $('fade').classList.contains('stuck') ? STUCK : 'Driving north…'); if (['snap', 'dead'].includes(crossing.stage) || giving.stage === 'out' || homeward.stage === 'choose') setText($('fade'), ''); if (crossing.stage === 'across') setText($('fade'), $('fade').classList.contains('stuck') ? STUCK : 'Driving to the airport…'); if (homeward.stage === 'drive') setText($('fade'), 'Driving home…'); if (s === 'drive') setText($('fade'), $('fade').classList.contains('stuck') ? `The ${leaving.place.name.toLowerCase()} could not be loaded. Refresh the page to try again.` : `Driving to the ${leaving.place.name.toLowerCase()}…`); if (boarding.stage === 'board') setText($('fade'), $('fade').classList.contains('stuck') ? 'The next airport could not be loaded. Refresh the page to try again.' : !boarding.gate.leaves ? `The ${boarding.gate.short} flight cannot take off.` : story.phase === 'back' ? 'Flying home to Florida…' : `Flying to ${CITY}…`); if (boarding.stage === 'enter') setText($('fade'), $('fade').classList.contains('stuck') ? 'The plane could not be loaded. Refresh the page to try again.' : `Boarding ${boarding.gate.short} flight ${boarding.gate.flight} to ${boarding.gate.city}…`);
}
function showStory() {
  const exploring = story.phase === 'explore', here = story.phase === 'hurricane', gone = ['away', 'there', 'landed', 'road', 'back', 'home'].includes(story.phase); $('goal').hidden = $('place').hidden = story.phase === 'home'; list.hidden = exploring || gone; storm.hidden = exploring || gone;
  if (story.phase === 'landed') { const name = rental.car?.name, [t, p] = { haul: [`You rented the ${name}`, 'Follow the green trail and put your suitcases in the car.'], load: [`You rented the ${name}`, 'Loading the suitcases…'] }[rental.stage] || (['ready', 'drive', 'done'].includes(rental.stage) ? [`You rented the ${name}`, 'Get in and drive north, away from the hurricane.'] : ['You landed in North Carolina', view === second.scene && player.pos.z > 0 ? 'The rental cars are across the street. Ask at the desk.' : 'The hurricane is moving up the coast and it is close. All flights are cancelled. Follow the signs out of the airport and rent a car.']); setText(goalTitle, t); setText(goalText, p); return; }
  const keys = { gamepad: 'Use the left stick to drive.', touch: 'Drag on the left side to drive.' }[input.device] || 'Drive with W, A, S and D.';
  if (story.phase === 'road') { const [t, p] = { snap: ['The bridge is breaking!', ''], dead: ['The bridge is breaking!', ''] }[crossing.stage] || ['Two bridges', `${keys} There is an airport across one of the rivers. ${Math.cos(crossing.car?.yaw || 0) > 0 ? 'The long bridge is ahead of you and the short one is behind you.' : 'The short bridge is ahead of you and the long one is behind you.'} Read the road signs and pick one.`]; setText(goalTitle, t); setText(goalText, p); return; }
  if (story.phase === 'back' && giving.stage !== 'done') { setText(goalTitle, 'Return the rental car'); setText(goalText, giving.parked ? 'You are in the space. Return the car.' : `Follow the green trail into the empty space and stop there. ${keys}`); return; }
  if (gone && boarding.gate && ['open', 'enter', 'aboard', 'seated', 'board'].includes(boarding.stage)) { const g = boarding.gate, [t, p] = boarding.stage === 'open' || boarding.stage === 'enter' ? [`Boarding ${g.short} to ${g.city}`, 'The gate door is open. Walk through it to your plane.'] : boarding.stage === 'aboard' ? ['Head to your economy seat, B22.', site.zoneAt(...toPlan(player.pos.x, player.pos.z)) === 'Jet bridge' ? 'Walk down the jet bridge and into the plane. Your suitcases go in the hold.' : 'The row numbers are on the signs under the overhead bins. You are in row 22.'] : g.leaves ? ['You are in your seat, B22.', 'The doors are closed. The plane is leaving the gate.'] : ['You are in your seat, B22.', boarding.t < 2.2 && boarding.stage === 'seated' ? 'The doors are closed.' : 'The captain says the hurricane has reached the airport. The plane cannot take off.']; setText(goalTitle, t); setText(goalText, p); return; }
  if (gone) { const [t, p] = { ...(story.phase === 'back' ? { gates: ['Fly home', 'Two flights are cancelled. Take the Delta flight to Florida at gate 2.'], board: ['Fly home', 'Take the Delta flight to Florida at gate 2.'], bags: ['You returned the car', 'Go into the airport and through security. First put your suitcases on the belt.'] } : { bags: ['You made it to the airport', 'Go through security. First put your suitcases on the belt.'] }), body: ['Go through security', 'Walk into the body scanner and stand still.'], scan: ['Go through security', 'Stand still…'], collect: ['Go through security', boarding.bagsOut ? 'You are clear. Pick up your suitcases at the end of the belt.' : 'You are clear. Your suitcases are still in the x-ray machine.'] }[boarding.stage] || ['Catch a flight', `Three flights are boarding, but the hurricane gets here at ${HURRICANE}. Read the signs at the gates and board the right one.`]; setText(goalTitle, t); setText(goalText, p); return; }
  if (exploring) { setText(goalTitle, `Rooms visited: ${story.seen.size} of ${ROOMS.length}`); setText(goalText, `Still to see: ${story.unseen.join(', ')}`); return; }
  const held = packing.count('held'), packed = packing.count('packed'); setText(goalTitle, here ? `You packed ${packed} of ${ITEMS.length}` : packing.done ? `All packed with ${story.spare} to spare` : 'Pack the suitcases');
  setText(goalText, here ? 'You did not get away in time.' : packing.done ? { haul: 'Follow the green trail to the car. The suitcases roll along behind you.', load: 'Loading the suitcases…' }[leaving.stage] || 'Get in the car and choose where to drive.' : held ? `Carrying ${held}. Take ${held === 1 ? 'it' : 'them'} to the suitcases in the ${PLACE}.` : 'Find these around the house, then bring them to the suitcases in the ' + PLACE + '.');
  for (const { k, r, c, total } of rows) { const p = packing.count('packed', k), h = packing.count('held', k); r.querySelectorAll('i').forEach((e, i) => { e.className = i < p ? 'in' : i < p + h ? 'held' : ''; }); setText(c, `${p} of ${total}`); }
  setText(storm.firstChild, here ? 'The hurricane is here' : 'Hurricane arrives in'); setText(storm.lastChild, here ? '' : story.clock); storm.classList.toggle('soon', here || story.left <= 10);
}
function start() { input.playing = true; sound.start(); document.body.classList.add('playing'); input.lock(canvas); }
const quiet = $('sound'), showSound = () => { quiet.textContent = sound.on ? 'Sound on' : 'Sound off'; quiet.setAttribute('aria-pressed', sound.on); }; quiet.onclick = () => { sound.toggle(); showSound(); }; addEventListener('keydown', e => { if (e.code === 'KeyM' && !e.repeat) { sound.toggle(); showSound(); } }); showSound();
// What is underfoot, for the sound of steps: floorboards, something hard, or grass.
function ground(x, y) { if (here === cabin) return x < 6.4 && y > 7.3 && y < 86 ? 'plank' : 'hard'; if (site !== HOUSE) return 'hard'; const r = HOUSE.rooms.find(r => x >= r[1] && x < r[2] && y >= r[3] && y < r[4]); return r ? r[5] === 'plank' ? 'plank' : 'hard' : nature.lawn(x, y) ? 'grass' : 'hard'; }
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
  const E = Math.exp(s / 3), want = Math.min(80, 2.9 / E ** .9) * weather.dim(site.zoneAt(...toPlan(c.x, c.z), h) !== 'out') * (here === cabin ? 1 - .74 * cabin.doom : 1), k = 1 - Math.exp(-dt * 2.2), wb = v => Math.max(.7, Math.min(1.5, v)) ** -.42; exposure = exposure ? exposure * Math.exp(Math.log(want / exposure) * k) : want; one.set(wb(seen.x), wb(seen.y), wb(seen.z)); one.multiplyScalar(3 / (one.x + one.y + one.z)); white.lerp(one, k);
}

// Draws fewer pixels when the graphics chip cannot keep up (under about 45 frames a second for two seconds).
function keepUp(raw) { slow = raw > .022 && raw < .3 ? slow + raw : Math.max(0, slow - raw * 2); if (slow > 2 && sharp > .62 && !cam) { sharp *= .85; slow = 0; size(); } }

const SHUT = { stage: 'off', way: { in: false, out: false }, t: 0 }; // the body scanner where the flight lands is closed
const clock = new THREE.Clock(), before = new THREE.Vector3(); let moving = 2, frames = 0;
function frame() {
  const raw = clock.getDelta(), dt = Math.min(raw, .05), i = input.read(dt); keepUp(raw);
  if (i.start) input.playing ? pause() : start();
  if (!input.playing) Object.assign(i, { moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, use: false, view: false });
  if (leaving.stage === 'choose' && story.phase === 'hurricane') leaving.go('ready'); // too late
  if (asking() && input.playing) { choosing(i, asking()); Object.assign(i, { moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, use: false, view: false }); }
  if (leaving.stage === 'drive' || rental.stage === 'drive' || boarding.stage === 'board' || giving.stage === 'out' || homeward.stage !== 'off' && !ended()) Object.assign(i, { moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, use: false, view: false });
  if (ended()) { since += dt; if (i.use && since > .8) next(); Object.assign(i, { moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, use: false, view: false }); }
  // Behind the wheel: the car moves instead of the player, who is still wherever the car is.
  const wheel = story.phase === 'road' ? crossing : story.phase === 'back' && giving.stage !== 'done' ? giving : null;
  if (wheel) {
    if (input.playing) { const e = wheel.update(dt, i); if (e === 'snap') { road.snap(); sound.snap(); driver.shake = calm ? 0 : .09; } if (e === 'splash') { road.splash(); sound.splash(); } if (e === 'shock') { road.shock(); sound.shock(); driver.shake = calm ? 0 : .05; } if (e === 'across') crossing.hold = true; if (e === 'arrived') cross(); if (e === 'done') getOut(); if (wheel.car.bump > 1.2) sound.bump(wheel.car.bump); if (crossing.hold && crossing.black === 1) ready(last, crossing); }
    if (wheel === crossing && here === road) { road.update(dt, crossing, exposure, true); driver.update(dt, road.pose, crossing.car.v, i, camera, player.phys, U.time.value); player.pos.set(road.pose.x, road.pose.y, road.pose.z); } else if (giving.car && giving.stage !== 'done') { const c = giving.car; last.cars[CARS.indexOf(rental.car)].place(c); driver.update(dt, c, c.v, i, camera, player.phys, U.time.value); player.pos.set(c.x, c.y, c.z); }
  } if (crossing.stage === 'gone') crossing.t += dt; if (giving.stage === 'done') giving.t += dt;
  const driving = !!wheel && giving.stage !== 'done' && (story.phase === 'road' || story.phase === 'back');
  const sitting = here === cabin && ['seated', 'board', 'gone', 'lost'].includes(boarding.stage); if (here === cabin) i.jump = false; // the ceiling is low
  if (sitting) { if (input.playing) cabin.view(dt, i, camera, calm); player.speed = 0; player.body.visible = false; } else if (!driving) { if (i.view) player.first = !player.first; player.update(dt, i); player.aim(camera, dt); } else player.speed = 0;
  if (story.phase === 'home') { const t = Math.min(1, story.over / 14), k = t * (2 - t); camera.position.set(...toWorld(9 - 5 * k, -47 + 5 * k, 6.6 + k)); camera.lookAt(...toWorld(21.5, 2, 6.2)); player.body.visible = true; }
  const aim = asking() || ended() || homeward.stage !== 'off' || giving.stage === 'out' || leaving.stage === 'drive' || boarding.stage === 'board' || rental.stage === 'drive' ? null : aimAt(); if (aim && i.use) use(aim); if (props.update(dt, input.playing && aim)) moving = 2;
  if (props.rolling.length && props.roll(dt, player)) moving = 2; if (input.playing) { if (leaving.stage === 'drive' && leaving.black === 1) build(); if (leaving.update(dt) === 'arrive') arrive(); if (story.phase === 'back' && giving.stage === 'done') { if (boarding.stage === 'board') boarding.hold = boarding.t < 3.4; if (homeward.stage === 'off' && flying(dt) === 'gone') flown(); } else if (story.phase === 'there' || story.phase === 'landed' && boarding.stage === 'gone') { if (flying(dt, second) === 'gone') land(); } if (story.phase === 'landed' || story.phase === 'road') { if (rental.hold && rental.black === 1) ready(road, rental, rental.car); if (rental.update(dt) === 'done') drive(); } if (homeward.update(dt) === 'home') home(); } if (here && here !== road && here.update(dt, here === second ? SHUT : boarding, player, exposure)) moving = 2;
  if (here === last) last.cars.forEach((c, n) => c.update(dt, input.playing && !!aim?.park && rental.car === CARS[n], rental.car === CARS[n] && giving.stage === 'park')); else if (here === second) second.cars.forEach((c, n) => c.update(dt, input.playing && (aim?.stow || aim?.away) === CARS[n], rental.car === CARS[n] && rental.stage !== 'choose')); path?.update(dt, exposure);
  car.update(dt, input.playing && (aim?.load || aim?.drive), ['ready', 'choose', 'drive'].includes(leaving.stage)); trail.update(dt, exposure); showLeaving(); showEnd();
  for (const d of world.doors) { const g = d.open ? 1 : 0; if (d.t !== g) { const s = dt / (d.type === 'garage' ? 2.6 : .55); d.t = g > d.t ? Math.min(g, d.t + s) : Math.max(g, d.t - s); poseDoor(d); d.solid.on = d.t < .6; if (d.leaf && d.t === 1) d.leaf.on = true; moving = 2; } }
  fans.forEach(f => { if (f) f.rotation.y += dt * 3.4; }); U.time.value += dt;
  if (cam) { cam.length = Math.max(cam.length, 3); const [x, y, z] = toWorld(...cam); camera.position.set(x, y, z); camera.rotation.set((cam[4] || 0) * Math.PI / 180, (cam[3] || 0) * Math.PI / 180, 0, 'YXZ'); player.body.visible = query.has('body'); }
  camera.updateMatrixWorld(); weather.wide = site !== HOUSE && site.zoneAt(...toPlan(camera.position.x, camera.position.z)) !== 'out'; { const on = view !== scene || leaving.stage === 'drive' ? 0 : force !== null ? (force < 2 / 3 ? 0 : Math.max(.001, force * 3 - 2)) : story.lightning, hit = lightning.update(input.playing || cam ? dt : 0, on, camera, exposure); if (hit) sound.thunder(hit); weather.flash = view === scene ? lightning.flash : 0; }
  U.px.value = 1.1 * Math.tan(camera.fov * Math.PI / 360) / (innerHeight * renderer.getPixelRatio()); weather.update(cam ? 9 : dt, force ?? Math.max(story.storm, here === cabin ? cabin.doom : 0), camera, innerHeight * renderer.getPixelRatio()); sky.position.copy(camera.position); nature.update(camera);
  if (player.pos.distanceToSquared(before) > 1e-7 || player.speed > .05) { before.copy(player.pos); if (here !== road) moving = 2; }
  if (moving > 0) { renderer.shadowMap.needsUpdate = true; moving--; }
  player.light(lightAt, U); expose(cam ? 9 : dt); if (input.playing) { const [x, y] = toPlan(player.pos.x, player.pos.z); sound.steps(player, ground(x, y)); sound.update({ gale: U.gale.value, rain: U.rain.value, blow: U.blow.value, inside: leaving.stage === 'drive' || driver.hood && driving || site.zoneAt(x, y) !== 'out', drive: driving ? wheel.car.v : null, skid: crossing.stage === 'snap' && wheel.car.v > .5, roll: props.rolling.length ? player.speed : 0, jet: here === cabin && blackness() < 1 ? Math.max(0, .34 + (cabin.speed || 0) * .22) * (1 - .9 * cabin.doom) : boarding.stage === 'board' && boarding.gate?.leaves ? 1 : 0, motor: world.doors.some(d => d.type === 'garage' && d.t !== (d.open ? 1 : 0)) }); }
  const room = site.roomAt(...toPlan(player.pos.x, player.pos.z)); setText($('place'), here ? here === road || here === cabin ? room : `${here === second ? 'Longleaf airport' : here === last ? 'Quillwood airport' : 'Airport'}, ${room.toLowerCase()}` : room); if (input.playing) story.update(Math.min(raw, .25), room); showStory();
  setText($('prompt'), aim && input.playing ? `${{ gamepad: 'X', touch: 'Tap Use' }[input.device] || 'E'}: ${says(aim)}` : '');
  renderer.info.reset(); if (blackness() < 1 || cam) { if (view === scene) glass.draw(renderer, camera, nature.near); renderer.setRenderTarget(post.main); renderer.render(view, camera); post.finish(exposure, U.time.value, white); }
  if (++frames === 3) document.body.classList.add('ready');
}
if (query.has('airport')) { await terminal.prepare(camera, sky); story.phase = 'away'; leaving.place = PLACES[0]; leaving.stage = 'there'; arrive(); if (query.get('airport') === 'gates') { boarding.go('gates'); stand(AGAIN); props.move(view, player.phys, player); } } // ?airport or ?airport=gates starts there
if (query.has('plane')) { story.phase = 'away'; leaving.place = PLACES[0]; leaving.stage = 'there'; await terminal.prepare(camera, sky); arrive(); boarding.gate = GATES[(+query.get('plane') || 1) - 1] || GATES[0]; await cabin.prepare(camera, sky, boarding.gate); boarding.go('aboard'); boarding.t = 9; board(); } // ?plane=1, 2 or 3 starts in the jet bridge of that gate's plane
if (query.has('arrival')) { await second.prepare(camera, sky); story.phase = 'there'; leaving.stage = 'there'; boarding.stage = 'gone'; boarding.t = 9; land(); if (query.get('arrival') === 'cars') { stand({ x: 20, y: -30, yaw: Math.PI }); props.move(view, player.phys, player); } } // ?arrival or ?arrival=cars starts where the flight lands
if (['road', 'final', 'home'].some(q => query.has(q))) { rental.car = CARS[+query.get('car') || 0]; rental.stage = 'done'; rental.t = leaving.t = boarding.t = 9; leaving.stage = 'there'; story.phase = 'landed'; } // ?road, ?final, ?final=inside, ?final=gates and ?home start later still; car=0..2 picks the car
if (query.has('road')) { await road.prepare(camera, sky, rental.car); drive(); }
if (query.has('final')) { await last.prepare(camera, sky); story.phase = 'road'; crossing.stage = 'gone'; crossing.t = 9; cross(); const g = query.get('final'); if (g) { giving.stage = 'done'; giving.t = 9; getOut(); if (g === 'gates') { boarding.go('gates'); stand({ x: 40, y: 128, yaw: 0 }); props.move(view, player.phys, player); } } }
if (query.has('home')) { story.phase = 'back'; giving.stage = 'done'; giving.t = 9; homeward.stage = 'done'; homeward.t = 9; home(); }
renderer.setAnimationLoop(frame);
window.game = { cabin, second, rental, road, crossing, last, giving, homeward, driver, get path() { return path; }, get ended() { return ended(); }, restart, lightning, sound, boarding, terminal, get view() { return view; }, car, leaving, trail, story, weather, packing, props, post, player, world, scene, renderer, input, toggle, camera, U, get exposure() { return exposure; }, get frames() { return frames; }, get sharp() { return sharp; }, GROUND };
