import { THREE, Batch, makeDoor, poseDoor, makeFan, makeTrees, makeSky, groundTexture } from './render.js';
import { buildWorld, toWorld, toPlan, FT } from './layout.js';
import { roomAt, GROUND } from './plan.js';
import { Player } from './player.js';
import { Input } from './input.js';

const $ = (id) => document.getElementById(id), canvas = $('view'), query = new URLSearchParams(location.search);
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap; renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
const scene = new THREE.Scene(); scene.fog = new THREE.Fog('#cfe2ec', 90, 420);
const camera = new THREE.PerspectiveCamera(70, 1, .05, 1000);

const batch = new Batch(), world = buildWorld(batch); batch.build(scene);
world.doors.forEach(d => { makeDoor(d, scene); d.solid.on = !d.open; });
const fans = world.fans.map(f => makeFan(f, scene)); makeTrees(world.trees, scene);
const sky = makeSky(scene);

const gt = groundTexture(); gt.repeat.set(450, 450);
const ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), new THREE.MeshStandardMaterial({ map: gt, roughness: 1 }));
ground.rotation.x = -Math.PI / 2; ground.position.y = GROUND * FT; ground.receiveShadow = true; scene.add(ground);

scene.add(new THREE.HemisphereLight('#e6f0f8', '#b9b2a6', 1.75));
const sun = new THREE.DirectionalLight('#fff0d8', 2.9), SUN = new THREE.Vector3(-26, 40, 30);
sun.castShadow = true; sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -.0004; sun.shadow.normalBias = .03;
Object.assign(sun.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 130 }); scene.add(sun, sun.target);
for (const [x, y, z] of world.lamps) { const l = new THREE.PointLight('#fff0dc', 2.6, 8, 1.1); l.position.set(x, y, z); scene.add(l); }

const [sx, , sz] = toWorld(23, -24), player = new Player(scene, world.phys, { x: sx, z: sz, yaw: .12 }), input = new Input(canvas);
const cam = query.get('cam')?.split(',').map(Number); // ?cam=x,y,h,yaw,pitch in plan feet and degrees, for screenshots
if (query.has('open')) world.doors.forEach(d => { d.open = true; d.t = 1; d.solid.on = false; poseDoor(d); });

if (cam) document.body.classList.add('playing');

function size() { renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5)); renderer.setSize(innerWidth, innerHeight, false); camera.aspect = innerWidth / innerHeight; camera.fov = innerWidth < innerHeight ? 85 : 70; camera.updateProjectionMatrix(); }
addEventListener('resize', size); size();

function toggle(d) { d.open = !d.open; if (d.twin) d.twin.open = d.open; }
function nearest() {
  let best = null, bd = 2.3; const fx = -Math.sin(player.yaw), fz = -Math.cos(player.yaw);
  for (const d of world.doors) { if (d.slave) continue; const dx = d.mx - player.pos.x, dz = d.mz - player.pos.z, l = Math.hypot(dx, dz), reach = d.type === 'garage' ? l * .6 : l;
    if (reach < bd && (l < .8 || (dx * fx + dz * fz) / l > .35)) { best = d; bd = reach; } } return best;
}
const setText = (el, t) => { if (el.textContent !== t) el.textContent = t; };
function start() { input.playing = true; document.body.classList.add('playing'); input.lock(canvas); }
function pause() { input.playing = false; input.keys.clear(); document.body.classList.remove('playing'); $('start').textContent = 'Keep walking'; }
$('start').onclick = start; document.addEventListener('pointerlockchange', () => { if (!document.pointerLockElement && input.device === 'keyboard') pause(); });
for (const b of document.querySelectorAll('[data-act]')) b.addEventListener('pointerdown', e => { e.preventDefault(); input.press(b.dataset.act); });
if ('ontouchstart' in window) document.body.classList.add('touch');

const clock = new THREE.Clock();
function frame() {
  const dt = Math.min(clock.getDelta(), .05), i = input.read(dt);
  if (i.start) input.playing ? pause() : start();
  if (!input.playing) Object.assign(i, { moveX: 0, moveY: 0, lookX: 0, lookY: 0, jump: false, use: false, view: false });
  if (i.view) { player.first = !player.first; }
  player.update(dt, i); player.aim(camera, dt);
  const near = nearest(); if (near && i.use) toggle(near);
  for (const d of world.doors) { const g = d.open ? 1 : 0; if (d.t !== g) { const s = dt / (d.type === 'garage' ? 2.6 : .55); d.t = g > d.t ? Math.min(g, d.t + s) : Math.max(g, d.t - s); poseDoor(d); d.solid.on = d.t < .6; } }
  fans.forEach(f => { f.rotation.y += dt * 4; }); sky.material.uniforms.time.value += dt;
  if (cam) { const [x, y, z] = toWorld(...cam); camera.position.set(x, y, z); camera.rotation.set((cam[4] || 0) * Math.PI / 180, (cam[3] || 0) * Math.PI / 180, 0, 'YXZ'); player.body.visible = !!query.get('body'); }
  sky.position.copy(camera.position);
  const c = cam ? camera.position : player.pos; sun.target.position.set(Math.round(c.x), 0, Math.round(c.z)); sun.position.copy(sun.target.position).add(SUN);
  setText($('place'), roomAt(...toPlan(player.pos.x, player.pos.z)));
  setText($('prompt'), near && input.playing ? `${{ gamepad: 'X', touch: 'Tap Use' }[input.device] || 'E'}: ${near.open ? 'close' : 'open'} ${near.name}` : '');
  renderer.render(scene, camera);
}
renderer.setAnimationLoop(frame);
window.game = { player, world, scene, renderer, input, toggle, camera };
document.body.classList.add('ready');
