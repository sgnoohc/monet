// three.js side: canvas-drawn textures, merged geometry per material, doors, trees, sky.
import * as THREE from '../vendor/three.module.min.js';

let seed = 3; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
function canvas(size, draw) {
  const c = document.createElement('canvas'); c.width = c.height = size;
  draw(c.getContext('2d'), size);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = 8; t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
const grey = (v, a = 1) => `rgba(${v},${v},${v},${a})`;
const speckle = (g, s, n, lo, hi, a, r = 2) => { for (let i = 0; i < n; i++) { g.fillStyle = grey(lo + rnd() * (hi - lo) | 0, a); g.fillRect(rnd() * s, rnd() * s, r, r); } };

const draw = {
  siding(g, s) { // four lap boards per tile
    const n = 4, h = s / n;
    for (let i = 0; i < n; i++) { const y = i * h, l = g.createLinearGradient(0, y, 0, y + h);
      l.addColorStop(0, '#fff'); l.addColorStop(0.85, '#f3f3f3'); l.addColorStop(0.9, '#8d8d8d'); l.addColorStop(1, '#dcdcdc'); g.fillStyle = l; g.fillRect(0, y, s, h); }
  },
  shingle(g, s) {
    g.fillStyle = '#26272d'; g.fillRect(0, 0, s, s); const n = 8, h = s / n;
    for (let r = 0; r < n; r++) { let x = (r % 2) * -20; while (x < s) { const w = 18 + rnd() * 46, v = 44 + rnd() * 34 | 0; g.fillStyle = `rgb(${v},${v + 1},${v + 9})`; g.fillRect(x, r * h + 3, w - 2, h - 3); x += w; } }
    speckle(g, s, 5000, 20, 120, 0.25);
  },
  plank(g, s) {
    const n = 6, h = s / n;
    for (let r = 0; r < n; r++) { let x = -rnd() * s * 0.6; while (x < s) { const w = s * (0.55 + rnd() * 0.2), v = 138 + rnd() * 38; g.fillStyle = `rgb(${v | 0},${v * 0.965 | 0},${v * 0.92 | 0})`; g.fillRect(x, r * h, w, h);
      for (let i = 0; i < 16; i++) { g.fillStyle = grey(90 + rnd() * 60 | 0, 0.16); g.fillRect(x + rnd() * w, r * h + rnd() * h, 30 + rnd() * 110, 1.5); }
      g.fillStyle = 'rgba(50,46,42,.6)'; g.fillRect(x, r * h, 1.5, h); x += w; } g.fillStyle = 'rgba(50,46,42,.6)'; g.fillRect(0, r * h, s, 1.5); }
  },
  marble(g, s) {
    g.fillStyle = '#eeeeec'; g.fillRect(0, 0, s, s);
    for (let i = 0; i < 16; i++) { g.strokeStyle = `rgba(130,132,138,${0.1 + rnd() * 0.3})`; g.lineWidth = 1 + rnd() * 3; let x = rnd() * s, y = rnd() * s; g.beginPath(); g.moveTo(x, y); for (let j = 0; j < 6; j++) g.lineTo(x += 15 + rnd() * 50, y += 10 + rnd() * 50 - 12); g.stroke(); }
    g.strokeStyle = 'rgba(150,150,150,.8)'; g.lineWidth = 2; g.strokeRect(0, 0, s, s / 2); g.strokeRect(0, s / 2, s, s / 2);
  },
  stone(g, s) {
    g.fillStyle = '#1d1d20'; g.fillRect(0, 0, s, s); const n = 9, h = s / n;
    for (let r = 0; r < n; r++) { let x = -rnd() * 40; while (x < s) { const w = 30 + rnd() * 90, v = 58 + rnd() * 62; g.fillStyle = `rgb(${v | 0},${v * 0.97 | 0},${v * 0.98 | 0})`; g.fillRect(x + 1, r * h + 1, w - 3, h - 3); g.fillStyle = 'rgba(255,255,255,.09)'; g.fillRect(x + 1, r * h + 1, w - 3, 4); x += w; } }
    speckle(g, s, 5000, 20, 170, 0.18, 3);
  },
  concrete(g, s) { g.fillStyle = '#c9c7c1'; g.fillRect(0, 0, s, s); speckle(g, s, 7000, 140, 230, 0.2); g.fillStyle = 'rgba(90,88,84,.45)'; g.fillRect(0, 0, s, 2); g.fillRect(0, 0, 2, s); },
  asphalt(g, s) { g.fillStyle = '#56575a'; g.fillRect(0, 0, s, s); speckle(g, s, 12000, 40, 150, 0.3); },
  grass(g, s) { g.fillStyle = '#6d8a45'; g.fillRect(0, 0, s, s); for (let i = 0; i < 15000; i++) { const v = rnd(); g.fillStyle = `rgba(${70 + v * 80 | 0},${100 + v * 70 | 0},${40 + v * 35 | 0},.45)`; g.fillRect(rnd() * s, rnd() * s, 1.5, 3 + rnd() * 5); } },
  mulch(g, s) { g.fillStyle = '#4a2c20'; g.fillRect(0, 0, s, s); for (let i = 0; i < 3500; i++) { const v = 0.6 + rnd() * 0.9; g.save(); g.translate(rnd() * s, rnd() * s); g.rotate(rnd() * 3); g.fillStyle = `rgb(${84 * v | 0},${50 * v | 0},${36 * v | 0})`; g.fillRect(0, 0, 4 + rnd() * 14, 3); g.restore(); } },
  fence(g, s) { const n = 8, w = s / n; for (let i = 0; i < n; i++) { const v = 0.85 + rnd() * 0.25; g.fillStyle = `rgb(${176 * v | 0},${141 * v | 0},${100 * v | 0})`; g.fillRect(i * w, 0, w, s); for (let j = 0; j < 12; j++) { g.fillStyle = 'rgba(90,60,30,.15)'; g.fillRect(i * w + rnd() * w, 0, 1.5, s); } g.fillStyle = 'rgba(40,25,12,.75)'; g.fillRect(i * w, 0, 3, s); } },
};

// name: [colour, metres per texture tile, options, texture]
const DEF = {
  siding: ['#f1eee7', 0.72, { roughness: .85 }, 'siding'], sage: ['#76806f', 0.72, {}, 'siding'], slate: ['#5b6263', 0.72, {}, 'siding'],
  greige: ['#b9b1a3', 0.72, {}, 'siding'], bluegray: ['#8c9cab', 0.72, {}, 'siding'], sand: ['#d8cbb0', 0.72, {}, 'siding'],
  paint: ['#d3d5d1'], ceiling: ['#f4f4f2'], trim: ['#fbfbf9', 1, { roughness: .6 }],
  shingle: ['#ffffff', 1.6, { roughness: 1 }, 'shingle'], plank: ['#ffffff', 1.25, { roughness: .55 }, 'plank'], tile: ['#e9e8e6', 1.2, { roughness: .4 }, 'marble'], marble: ['#ffffff', 1.2, { roughness: .3 }, 'marble'],
  stone: ['#ffffff', 0.95, { roughness: 1 }, 'stone'], stonecap: ['#6b6968'], concrete: ['#ffffff', 2.4, { roughness: .95 }, 'concrete'], asphalt: ['#ffffff', 3, { roughness: 1 }, 'asphalt'],
  mulch: ['#ffffff', 1.4, { roughness: 1 }, 'mulch'], fence: ['#ffffff', 1.15, { roughness: 1 }, 'fence'], line: ['#e9e6d8'],
  cabinet: ['#f7f7f5', 1, { roughness: .45 }], quartz: ['#eceae7', 1, { roughness: .2 }], porcelain: ['#fdfdfd', 1, { roughness: .18 }], steel: ['#a9adb1', 1, { roughness: .35, metalness: .6 }], metal: ['#8a8e90', 1, { roughness: .6, metalness: .3 }],
  black: ['#1b1b1d', 1, { roughness: .5 }], garagedoor: ['#f5f4f0'], darkglass: ['#1d252b', 1, { roughness: .15, metalness: .4 }], mirror: ['#b9c4c9', 1, { roughness: .08, metalness: .75 }],
  lamp: ['#fff3da', 1, { emissive: '#ffe2ad', emissiveIntensity: 1.1 }], bush: ['#4f6d3a', 1, { roughness: 1, flatShading: true }],
  glass: ['#bcd4de', 1, { transparent: true, opacity: .2, roughness: .06, depthWrite: false }], screen: ['#22262a', 1, { transparent: true, opacity: .26, depthWrite: false }],
};
const texCache = {}, tex = (n) => texCache[n] ??= canvas(512, draw[n]);
export const mats = {};
for (const [k, [color, tile = 1, opt = {}, map]] of Object.entries(DEF)) {
  mats[k] = new THREE.MeshStandardMaterial({ color, roughness: .9, side: THREE.DoubleSide, ...opt, map: map ? tex(map) : null });
  mats[k].userData.tile = tile;
}
mats.shingle.shadowSide = THREE.DoubleSide;

// Collects boxes/polygons and merges them into one mesh per material and region.
export class Batch {
  constructor() { this.b = {}; }
  get(mat, X) { const id = mat + '|' + Math.round(X / 60); return this.b[id] ??= { mat, p: [], n: [], u: [], i: [] }; }
  quad(d, P, N, U) { const s = d.p.length / 3; for (let i = 0; i < P.length; i++) { d.p.push(...P[i]); d.n.push(...N); d.u.push(...U[i]); } for (let i = 2; i < P.length; i++) d.i.push(s, s + i - 1, s + i); }
  box(mat, X, Y, Z, w, h, l, rot) {
    // three's rotation.y: local x -> (c,0,-s), local z -> (s,0,c)
    const d = this.get(mat, X), c = Math.cos(rot), s = Math.sin(rot), t = mats[mat].userData.tile, a = w / 2, b = h / 2, e = l / 2;
    const P = (x, y, z) => [X + x * c + z * s, Y + y, Z - x * s + z * c];
    const along = (x, z) => (x * c + z * s + X) * c - (Z - x * s + z * c) * s, across = (x, z) => (x * c + z * s + X) * s + (Z - x * s + z * c) * c;
    const f = (cs, N, uv) => this.quad(d, cs.map(q => P(...q)), [N[0] * c + N[2] * s, N[1], -N[0] * s + N[2] * c], cs.map(q => uv(...q).map(v => v / t)));
    const U = (x, y, z) => [along(x, z), Y + y], V = (x, y, z) => [across(x, z), Y + y], T = mat === 'plank' ? (x, y, z) => [across(x, z), along(x, z)] : (x, y, z) => [along(x, z), across(x, z)];
    f([[-a, -b, e], [a, -b, e], [a, b, e], [-a, b, e]], [0, 0, 1], U); f([[a, -b, -e], [-a, -b, -e], [-a, b, -e], [a, b, -e]], [0, 0, -1], U);
    f([[a, -b, e], [a, -b, -e], [a, b, -e], [a, b, e]], [1, 0, 0], V); f([[-a, -b, -e], [-a, -b, e], [-a, b, e], [-a, b, -e]], [-1, 0, 0], V);
    f([[-a, b, e], [a, b, e], [a, b, -e], [-a, b, -e]], [0, 1, 0], T); f([[-a, -b, -e], [a, -b, -e], [a, -b, e], [-a, -b, e]], [0, -1, 0], T);
  }
  poly(mat, pts) {
    const v = pts.map(p => new THREE.Vector3(...p)), n = v[1].clone().sub(v[0]).cross(v[2].clone().sub(v[0]));
    if (n.lengthSq() < 1e-9) return; n.normalize();
    const up = mat === 'trim' ? (Math.abs(n.y) > .5 ? -1 : 0) : 1; // shingles face up, soffits down
    if (up && n.y * up < -1e-6) { v.reverse(); n.negate(); } else if (Math.abs(n.y) < 1e-6 && mat !== 'trim' && n.z < 0 === pts[0][2] > -20) { v.reverse(); n.negate(); }
    const t = mats[mat].userData.tile, flat = Math.abs(n.y) < 1e-3;
    const side = flat ? new THREE.Vector3(Math.abs(n.z), 0, Math.abs(n.x)) : new THREE.Vector3(0, 1, 0).cross(n).normalize(), rise = flat ? new THREE.Vector3(0, 1, 0) : n.clone().cross(side);
    this.quad(this.get(mat, pts[0][0]), v.map(p => p.toArray()), n.toArray(), v.map(p => [p.dot(side) / t, p.dot(rise) / t]));
  }
  shape(kind, mat, X, Y, Z, a, b, c) {
    const key = kind === 'bush' ? 'bush' : 'cyl';
    const g = Batch.geo[key] ??= key === 'bush' ? new THREE.IcosahedronGeometry(1, 1) : new THREE.CylinderGeometry(1, 1, 1, 16).toNonIndexed();
    const d = this.get(mat, X), p = g.attributes.position, n = g.attributes.normal, s = d.p.length / 3;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i), z = p.getZ(i), nx = n.getX(i), ny = n.getY(i), nz = n.getZ(i);
      if (kind === 'cylz') { [y, z] = [-z, y]; [ny, nz] = [-nz, ny]; d.p.push(X + x * a, Y + y * c, Z + z * b); }
      else { const w = kind === 'bush' ? 1 + .12 * Math.sin(x * 9 + y * 7 + z * 11 + X) : 1; d.p.push(X + x * a * w, Y + y * b * w, Z + z * c * w); }
      d.n.push(nx, ny, nz); d.u.push(0, 0); d.i.push(s + i);
    }
  }
  build(scene) {
    for (const d of Object.values(this.b)) {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(d.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(d.u, 2)); g.setIndex(d.i);
      const m = new THREE.Mesh(g, mats[d.mat]); m.castShadow = !['glass', 'screen', 'lamp', 'asphalt', 'line', 'mulch'].includes(d.mat); m.receiveShadow = d.mat !== 'glass'; if (d.mat === 'glass') m.renderOrder = 2;
      m.matrixAutoUpdate = false; scene.add(m);
    }
  }
}
Batch.geo = {};

const part = (parent, mat, w, h, l, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, l), mats[mat]); m.position.set(x, y, z); m.castShadow = mat !== 'glass'; m.receiveShadow = true; parent.add(m); return m; };

// Door leaves are separate meshes so they can move. The leaf runs along +x from its hinge.
export function makeDoor(d, scene) {
  const g = new THREE.Group(); g.position.set(d.X, d.base || 0, d.Z); g.rotation.y = d.rot; scene.add(g);
  const { w, h } = d, leaf = new THREE.Group(); g.add(leaf); d.leaf = leaf; d.t = d.open ? 1 : 0;
  if (d.type === 'swing') {
    const s = d.dir, cx = s * w / 2;
    if (d.style === 'gate') { part(leaf, 'fence', w, h, .05, cx, h / 2, 0); part(leaf, 'black', .12, .04, .12, s * (w - .1), 1.1, 0); }
    else if (d.style === 'screen') { for (const x of [.04, w - .04]) part(leaf, 'trim', .08, h, .04, s * x, h / 2, 0); for (const y of [.06, .95, h - .04]) part(leaf, 'trim', w, .09, .04, cx, y, 0); part(leaf, 'screen', w - .1, h - .1, .01, cx, h / 2, 0).castShadow = false; part(leaf, 'black', .1, .03, .14, s * (w - .08), 1.02, 0); }
    else {
      const m = d.style === 'front' ? 'black' : 'cabinet'; const front = m === 'black';
      part(leaf, m, w, h, .042, cx, h / 2, 0);
      for (const z of [.024, -.024]) {
        if (front) { part(leaf, 'lamp', w * .62, h * .13, .008, cx, h * .86, z); for (const q of [-.1, .1]) part(leaf, m, .02, h * .13, .014, cx + q * w * 1.05, h * .86, z); part(leaf, m, w * .8, .03, .03, cx, h * .76, z); part(leaf, m, .02, h * .62, .014, cx, h * .4, z); }
        else for (const [y, ph] of [[h * .28, h * .4], [h * .74, h * .4]]) { for (const x of [-1, 1]) part(leaf, 'trim', .02, ph, .012, cx + x * w * .34, y, z); for (const q of [-1, 1]) part(leaf, 'trim', w * .7, .02, .012, cx, y + q * ph / 2, z); }
      }
      for (const z of [.06, -.06]) part(leaf, 'black', .12, .02, .02, s * (w - .13), .98, z);
      part(leaf, 'black', .03, .03, .14, s * (w - .08), .98, 0);
    }
  } else if (d.type === 'slide') {
    part(leaf, 'glass', w - .1, h - .1, .015, w / 2, h / 2, .02);
    for (const x of [.03, w - .03]) part(leaf, 'trim', .07, h, .05, x, h / 2, .02); for (const y of [.04, h - .04]) part(leaf, 'trim', w, .08, .05, w / 2, y, .02); part(leaf, 'black', .03, .3, .1, .1, 1, .02);
  } else { // sectional garage door
    d.sections = []; const n = 4, sh = h / n;
    for (let i = 0; i < n; i++) { const s = new THREE.Group(); leaf.add(s); d.sections.push(s); part(s, 'garagedoor', w, sh - .01, .05, w / 2, 0, 0);
      for (let j = 0; j < 4; j++) { const cx = w * (j + .5) / 4; if (i === 3) { part(s, 'darkglass', w / 4 - .16, sh * .5, .06, cx, .02, 0); for (const q of [-.25, 0, .25]) part(s, 'garagedoor', .025, sh * .5, .068, cx + q * (w / 4 - .1), .02, 0); part(s, 'garagedoor', w / 4 - .16, .025, .068, cx, .02, 0); } }
      if (i % 2 === 0) for (const x of [.02, w - .02]) part(s, 'black', .45, .05, .06, x < 1 ? .28 : w - .28, 0, .002);
      if (i === 1) for (const x of [-.1, .1]) part(s, 'black', .03, .26, .08, w / 2 + x, 0, .01); }
  }
  poseDoor(d);
}
export function poseDoor(d) {
  const e = d.t * d.t * (3 - 2 * d.t);
  if (d.type === 'swing') d.leaf.rotation.y = d.side * d.dir * e * 1.62;
  else if (d.type === 'slide') d.leaf.position.x = e * (d.w - .08);
  else { const n = 4, sh = d.h / n; d.sections.forEach((s, i) => { // straight track, then back along the ceiling
    const c = (i + .5) * sh + e * (d.h - .06), over = c - d.h; if (over < 0) { s.position.set(0, c, 0); s.rotation.x = 0; }
    else { s.position.set(0, d.h + .1, -over - .1); s.rotation.x = -Math.PI / 2; } }); }
}

export function makeFan([x, y, z], scene) {
  const g = new THREE.Group(); g.position.set(x, y, z); scene.add(g); part(g, 'black', .05, .3, .05, 0, -.15, 0); part(g, 'black', .2, .12, .2, 0, -.34, 0);
  const l = new THREE.Mesh(new THREE.SphereGeometry(.11, 12, 8), mats.lamp); l.position.y = -.43; g.add(l);
  const r = new THREE.Group(); r.position.y = -.34; g.add(r); for (let i = 0; i < 5; i++) { const a = new THREE.Group(); a.rotation.y = i * Math.PI * .4; r.add(a); const b = part(a, 'black', .52, .012, .13, .38, 0, 0); b.rotation.x = .18; } return r;
}

export function makeTrees(list, scene) {
  const trunk = new THREE.CylinderGeometry(.6, 1, 1, 6).translate(0, .5, 0), blob = new THREE.IcosahedronGeometry(1, 1);
  const bark = new THREE.MeshStandardMaterial({ color: '#6b5240', roughness: 1 }), needle = new THREE.MeshStandardMaterial({ color: '#3d5a37', roughness: 1, flatShading: true }), leaf = new THREE.MeshStandardMaterial({ color: '#557a3a', roughness: 1, flatShading: true });
  const M = new THREE.Matrix4(), Q = new THREE.Quaternion(), V = new THREE.Vector3(), S = new THREE.Vector3(), Y = new THREE.Vector3(0, 1, 0);
  const inst = (g, m, items) => { const im = new THREE.InstancedMesh(g, m, items.length); items.forEach(([x, y, z, a, b, c, r], i) => im.setMatrixAt(i, M.compose(V.set(x, y, z), Q.setFromAxisAngle(Y, r), S.set(a, b, c)))); im.castShadow = true; im.receiveShadow = true; im.frustumCulled = false; scene.add(im); };
  const pines = list.filter(t => t.kind === 'pine'), oaks = list.filter(t => t.kind === 'oak');
  inst(trunk, bark, list.map(t => t.kind === 'pine' ? [t.X, t.Y, t.Z, .2 * t.s, 12 * t.s, .2 * t.s, t.a] : [t.X, t.Y, t.Z, .16 * t.s, 3.2 * t.s, .16 * t.s, t.a]));
  // longleaf and slash pines: a tall bare trunk with loose tufts at the top
  inst(blob, needle, pines.flatMap(t => [[0, 12.4, 0, 1.7, 1.5], [1.2, 10.7, .4, 1.6, .9], [-1.1, 9.6, .8, 1.5, .8], [.1, 8.5, -1.2, 1.4, .7]].map(([x, y, z, r, h]) => [t.X + (x * Math.cos(t.a) + z * Math.sin(t.a)) * t.s, t.Y + y * t.s, t.Z + (z * Math.cos(t.a) - x * Math.sin(t.a)) * t.s, r * t.s, h * t.s, r * t.s, t.a + y])));
  inst(blob, leaf, oaks.flatMap(t => [[0, 4.3, 0, 1.9], [1.1, 3.8, .5, 1.3], [-1, 3.9, -.6, 1.4]].map(([x, y, z, r]) => [t.X + x * t.s, t.Y + y * t.s, t.Z + z * t.s, r * t.s, r * .85 * t.s, r * t.s, t.a])));
}

export function makeSky(scene) {
  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color('#3f86cf') }, low: { value: new THREE.Color('#cfe2ec') }, time: { value: 0 }, cloud: { value: .48 } },
    vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
    fragmentShader: `varying vec3 d; uniform vec3 top, low; uniform float time, cloud;
      float h(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float n(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f); return mix(mix(h(i), h(i+vec2(1,0)), f.x), mix(h(i+vec2(0,1)), h(i+vec2(1,1)), f.x), f.y); }
      void main(){ vec3 v = normalize(d); float y = max(v.y, 0.); vec3 c = mix(low, top, pow(y, .55));
        vec2 p = v.xz / (y + .12) * 1.6 + time * .008; float f = n(p)*.5 + n(p*2.1)*.27 + n(p*4.3)*.15 + n(p*9.)*.08;
        c = mix(c, vec3(1.), smoothstep(cloud, cloud + .3, f) * smoothstep(.02, .25, y) * .85); gl_FragColor = vec4(c, 1.);
        #include <colorspace_fragment>
      }` }));
  scene.add(sky); return sky;
}
export const groundTexture = () => tex('grass');
export { THREE };
