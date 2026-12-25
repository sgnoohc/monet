// three.js side: loads scans and baked light, makes the materials, turns the kit's parts into
// meshes, and captures a reflection probe for every room.
import * as THREE from '../vendor/three.module.min.js';
import { MAT, ATLAS, FT, toWorld } from './kit.js';
import { PROBES } from './probes.js';
import * as P from './plan.js';
export { THREE };

const url = f => new URL('../assets/' + f, import.meta.url).href;
export const A = { tex: {} }; // everything that is loaded

const NAMES = { plank: 'cnr', grass: 'cn', mulch: 'cn', concrete: 'cn', asphalt: 'cn', fence: 'cn', rock: 'cn', shingle: 'cn', marble: 'cn', hex: 'cn', mosaic: 'cn', plaster: 'n', bark: 'cn', denim: 'cn', jersey: 'cn' };
export async function load(aniso, progress) {
  const L = new THREE.TextureLoader(), jobs = []; let done = 0, total = 0; const track = p => { total++; jobs.push(p.then(v => { progress(++done / total); return v; })); };
  for (const [n, k] of Object.entries(NAMES)) for (const c of k) track(L.loadAsync(url(`${n}_${c}.webp`)).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (c === 'c') t.colorSpace = THREE.SRGBColorSpace; A.tex[n + '_' + c] = t; }));
  track(L.loadAsync(url('sky.webp')).then(t => { t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; A.sky = t; }));
  track(Promise.all([fetch(url('sky.json')).then(r => r.json()), fetch(url('env.bin')).then(r => r.arrayBuffer())]).then(([j, b]) => { A.sun = j; const [w, h] = j.env, s = new Float32Array(b), d = new Float32Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4, o = (y * w + x) * 3; d[i] = s[o]; d[i + 1] = s[o + 1]; d[i + 2] = s[o + 2]; d[i + 3] = 1; } const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; A.env = t; }));
  track(fetch(url('light.bin.gz')).then(r => { if (!r.ok) throw Error('light map missing'); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then(unpackLight));
  await Promise.all(jobs);
}
// The baked file: log brightness and two colour ratios per texel, delta coded; then the probes.
function unpackLight(buf) {
  const b = new Uint8Array(buf), nl = b.indexOf(10), head = JSON.parse(new TextDecoder().decode(b.subarray(0, nl))), N = head.w * head.h; let p = nl + 1;
  const pow = new Float32Array(1024).map((_, i) => 2 ** (i / 64 - 14)), tex = unit => { const lo = b.subarray(p, p + N), hi = b.subarray(p + N, p + 2 * N), ca = b.subarray(p + 2 * N, p + 3 * N), cb = b.subarray(p + 3 * N, p + 4 * N), d = new Uint32Array(N); p += 4 * N; let y = 0, r = 0, u = 0; for (let i = 0; i < N; i++) { y = (y + lo[i] + (hi[i] << 8)) & 65535; r = (r + ca[i]) & 255; u = (u + cb[i]) & 255; if (!y) continue; const s = pow[y] * unit * 3, R = s * r / 255, B = s * u / 255, G = Math.max(0, s - R - B), m = Math.max(R, G, B, 1e-9), e = Math.max(-15, Math.floor(Math.log2(m)) + 1), k = 512 / 2 ** e; d[i] = ((Math.min(511, R * k + .5)) | (Math.min(511, G * k + .5) << 9) | (Math.min(511, B * k + .5) << 18) | ((e + 15) << 27)) >>> 0; }
    const t = new THREE.DataTexture(d, head.w, head.h, THREE.RGBFormat, THREE.UnsignedInt5999Type); t.internalFormat = 'RGB9_E5'; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  A.day = tex(head.units[0]); A.lamp = tex(head.units[1]); A.probe = new Float32Array(buf.slice(p, p + head.probes * 36 * 4)); A.hash = head.hash;
}

// Light at a point from six directions (blended from the probe grid): out = [+x,-x,+y,-y,+h,-h] rgb
const sixD = new Float32Array(18), sixL = new Float32Array(18);
export function lightAt(x, y, h) {
  const { x0, y0, nx, ny, nh, step, hs } = PROBES, gx = Math.max(0, Math.min(nx - 1.001, (x - x0) / step)), gy = Math.max(0, Math.min(ny - 1.001, (y - y0) / step)), gh = Math.max(0, Math.min(.999, (h - hs[0]) / (hs[1] - hs[0]))), ix = gx | 0, iy = gy | 0, z = P.zoneAt(x, y); sixD.fill(0); sixL.fill(0); let sum = 0;
  for (let c = 0; c < 8; c++) { const a = ix + (c & 1), b = iy + (c >> 1 & 1), d = Math.min(nh - 1, c >> 2), px = x0 + a * step, py = y0 + b * step; let w = Math.abs(1 - (c & 1) - (gx - ix)) * Math.abs(1 - (c >> 1 & 1) - (gy - iy)) * Math.abs(1 - (c >> 2) - gh); w = w * w * (3 - 2 * w) + 1e-4; if (P.zoneAt(px, py) !== z) w *= .02; const o = ((d * ny + b) * nx + a) * 36; if (A.probe[o] < 0) w = 0; sum += w; for (let f = 0; f < 6; f++) for (let e = 0; e < 3; e++) { sixD[f * 3 + e] += A.probe[o + f * 6 + e] * w; sixL[f * 3 + e] += A.probe[o + f * 6 + e + 3] * w; } }
  if (sum) for (let i = 0; i < 18; i++) { sixD[i] /= sum; sixL[i] /= sum; } return [sixD, sixL];
}

// ---------- materials ----------
export const U = { tDay: { value: null }, tLamp: { value: null }, tSky: { value: null }, dayLevel: { value: 1 }, lampLevel: { value: .04 }, sunLevel: { value: 1 }, time: { value: 0 }, wind: { value: .35 } };
const LOOK = {
  paint: { n: 'plaster', ns: .22, r: .82 }, ceiling: { n: 'plaster', ns: .5, r: .95 }, trim: { r: .42 }, extrim: { r: .6 }, siding: { n: 'plaster', ns: .12, r: .72 }, shingle: { c: 'shingle', n: 'shingle', ns: 1, r: .94 }, plank: { c: 'plank', n: 'plank', ns: .9, rm: 'plank', r: 1 },
  tile: { c: 'marble', n: 'marble', ns: .5, r: .22 }, marble: { c: 'marble', n: 'marble', ns: .5, r: .16 }, hex: { c: 'hex', n: 'hex', ns: .6, r: .2 }, mosaic: { c: 'mosaic', n: 'mosaic', ns: .8, r: .25 }, stone: { c: 'rock', n: 'rock', ns: 1.1, r: .85, tint: [.21, .205, .21] }, concrete: { c: 'concrete', n: 'concrete', ns: .7, r: .9 }, garagefloor: { c: 'concrete', n: 'concrete', ns: .5, r: .62, tint: [.72, .72, .73] }, asphalt: { c: 'asphalt', n: 'asphalt', ns: 1, r: .92, far: 1 },
  grass: { c: 'grass', n: 'grass', ns: .8, r: .95, far: 1 }, mulch: { c: 'mulch', n: 'mulch', ns: 1.2, r: .95 }, fence: { c: 'fence', n: 'fence', ns: .8, r: .85 }, cabinet: { r: .36 }, quartz: { r: .14 }, porcelain: { r: .08 }, steel: { r: .3, m: 1, col: [.42, .42, .43] }, chrome: { r: .1, m: 1, col: [.75, .75, .76] }, metal: { r: .5, m: .3 }, black: { r: .38 }, blackgloss: { r: .06 }, bronze: { r: .35, m: .6, col: [.05, .04, .035] }, walnut: { r: .5 }, frontdoor: { r: .32 }, garagedoor: { n: 'plaster', ns: .15, r: .5 }, vinyl: { r: .35 }, mirror: { r: .02, m: 1, col: [.88, .9, .9] }, wire: { r: .4 }, grille: { r: .5 },
  lampglass: { r: .4, e: 1 }, filament: { r: .5, e: 1 }, darkglass: { r: .04 }, glass: { glass: 1, r: .02 }, clearglass: { glass: 2, r: .03 }, screen: { screen: 1, r: .9 },
};
const VERT = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uvl; centroid varying vec2 vL; varying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvL = uvl; vW = (modelMatrix * vec4(transformed, 1.)).xyz;'); };
export const SKYFN = `uniform sampler2D tSky; vec3 skyAt(vec3 d){ vec2 u = vec2(atan(d.z, d.x) * .15915494 + .5, 1. - (.5 - asin(clamp(d.y, -1., 1.)) * .31830989) / .75); vec3 c = texture2D(tSky, vec2(u.x, max(u.y, .002))).rgb; c *= c; c = min(c / max(1. - c, .012), 40.); float g = smoothstep(.0, -.03, d.y); return c * mix(vec3(1.), vec3(.9, 1.12, .72), g); }`;
export function patch(m, o = {}) { // baked light instead of ambient, room-shaped reflections
  m.userData.u = { boxA: { value: new THREE.Vector3() }, boxB: { value: new THREE.Vector3() }, boxC: { value: new THREE.Vector3() }, boxOn: { value: 0 } };
  m.defines = { ...m.defines }; if (o.far) m.defines.FARGROUND = 1; if (o.glass) m.defines.GLASS = o.glass; if (o.e) m.defines.LAMPGLOW = 1;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, m.userData.u, U); VERT(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    centroid varying vec2 vL; varying vec3 vW; uniform sampler2D tDay, tLamp; uniform float dayLevel, lampLevel; uniform vec3 boxA, boxB, boxC; uniform float boxOn; ${SKYFN}`)
    .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace('vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );', `if (boxOn > .5) { vec3 q = max((boxB - vW) / reflectVec, (boxA - vW) / reflectVec); reflectVec = vW + reflectVec * min(min(q.x, q.y), q.z) - boxC; }
      vec4 envMapColor = textureCubeUV( envMap, reflectVec, roughness );`))
    .replace('#include <map_fragment>', `#include <map_fragment>
      #if defined(FARGROUND) && defined(USE_MAP)
        { float a = texture2D(map, vMapUv * .083).g, b = texture2D(map, vMapUv * .019 + .37).g, c = textureLod(map, vMapUv, 9.).g; diffuseColor.rgb *= clamp(.45 + .3 * a / c + .25 * b / c, .65, 1.4) * vec3(.94 + .12 * b / c, 1., .97); }
      #endif`)
    .replace('#include <lights_fragment_maps>', `vec3 bDay = texture2D(tDay, vL).rgb * dayLevel, bLamp = texture2D(tLamp, vL).rgb * lampLevel; vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz;
      irradiance = (bDay + bLamp) * max(.3, 1. + (boxOn > .5 ? .35 : .9) * dot(geometryNormal - nonPerturbedNormal, up));
      #ifdef USE_ENVMAP
      float occ = boxOn > .5 ? 1. : clamp(dot(bDay, vec3(.33)) * .9, .03, 1.);
      radiance += getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * occ;
      #endif`)
    .replace('#include <opaque_fragment>', `
      #ifdef GLASS
        float fr = .04 + .96 * pow(1. - abs(dot(normalize(vViewPosition), normal)), 5.); outgoingLight = reflectedLight.indirectSpecular + min(reflectedLight.directSpecular, vec3(8.)); outgoingLight *= GLASS > 1 ? 1. : 2.; diffuseColor.a = clamp(fr + (GLASS > 1 ? .03 : .22), 0., 1.);
      #endif
      #ifdef LAMPGLOW
        outgoingLight += diffuseColor.rgb * LAMPE * lampLevel;
      #endif
      #ifdef FARGROUND
        { vec3 q = vW - vec3(0., 1.55, 0.); float f = smoothstep(17., 60., length(q.xz)); if (f > 0.) outgoingLight = mix(outgoingLight, skyAt(normalize(q)), f); }
      #endif
      #include <opaque_fragment>`); };
  m.customProgramCacheKey = () => 'baked' + JSON.stringify(m.defines); return m;
}
function make(name) {
  const l = LOOK[name], a = MAT[name][2] || [0, 0, 0], T = A.tex, m = new THREE.MeshStandardMaterial({ roughness: l.r, metalness: l.m || 0, vertexColors: true });
  if (l.c) { m.map = T[l.c + '_c']; m.color.setRGB(...(l.tint || [1, 1, 1])); } else m.color.setRGB(...(l.col || a)); if (l.n) { m.normalMap = T[l.n + '_n']; m.normalScale.set(l.ns, l.ns); } if (l.rm) m.roughnessMap = T[l.rm + '_r'];
  m.shadowSide = THREE.DoubleSide; m.color.colorSpace = '';
  if (l.glass) { Object.assign(m, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: l.glass > 1 ? THREE.DoubleSide : THREE.FrontSide }); m.color.setRGB(0, 0, 0); }
  if (l.screen) { Object.assign(m, { transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide }); m.color.setRGB(.03, .032, .035); }
  if (l.e) { m.defines = { LAMPE: name === 'filament' ? 'vec3(170., 100., 48.)' : 'vec3(38., 28., 18.)' }; } return patch(m, l);
}

export const zones = new Map(), NOCAST = new Set(['glass', 'clearglass', 'lampglass', 'filament', 'screen', 'grass', 'asphalt', 'mulch', 'garagefloor']);
const cache = new Map();
function material(name, zone) { const id = name + '|' + zone; let m = cache.get(id); if (!m) { m = make(name); m.userData.zone = zone; cache.set(id, m); if (!zones.has(zone)) zones.set(zone, []); zones.get(zone).push(m); } return m; }

export function buildMeshes(k, scene) {
  const groups = new Map([['static', scene]]); U.tDay.value = A.day; U.tLamp.value = A.lamp; U.tSky.value = A.sky; const stale = A.hash !== k.hash; if (stale) console.warn('The baked light does not match the house. Run: node tools/bake.mjs', A.hash, k.hash);
  const pivot = {}; for (const d of k.doors) pivot['door' + d.id] = toWorld(...d.piv); k.fans.forEach((f, i) => { pivot['fan' + i] = toWorld(...f); });
  const mirrors = []; for (const d of k.parts.values()) {
    let g = groups.get(d.group), o = [0, 0, 0]; const base = d.group.split('.')[0]; if (d.group !== 'static') { o = pivot[base]; if (!g) { g = new THREE.Group(); g.position.set(...o); scene.add(g); groups.set(d.group, g); } }
    const geo = new THREE.BufferGeometry(), p = new Float32Array(d.p); if (d.group !== 'static') for (let i = 0; i < p.length; i += 3) { p[i] -= o[0]; p[i + 1] -= o[1]; p[i + 2] -= o[2]; }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(d.u, 2)); geo.setAttribute('uvl', new THREE.BufferAttribute(d.l, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(d.c, 3)); geo.setIndex(d.i); geo.computeBoundingSphere();
    let zone = d.zone; if (zone === 'door') { const door = k.doors[+base.slice(4)]; zone = door ? P.zoneAt(door.mid[0] + .4, door.mid[1] - .6) : 'Great room'; if (d.mat === 'frontdoor' || base.startsWith('door') && door?.type === 'garage') zone = 'out'; if (base.startsWith('fan')) { const f = k.fans[+base.slice(3)]; zone = P.zoneAt(f[0], f[1]); } }
    const m = new THREE.Mesh(geo, material(d.mat, zone)); m.castShadow = !NOCAST.has(d.mat); m.receiveShadow = !['glass', 'clearglass', 'lampglass', 'filament'].includes(d.mat); if (m.material.transparent) m.renderOrder = 3; if (d.group === 'static') m.matrixAutoUpdate = false; if (d.mat === 'mirror') { m.userData.mirror = true; mirrors.push(m); } m.userData.mat = d.mat; g.add(m);
  }
  for (const d of k.doors) { d.g = groups.get('door' + d.id); if (d.type === 'garage') d.parts = [0, 1, 2, 3].map(i => groups.get(`door${d.id}.${i}`)); d.t = d.t0; const w = toWorld(...d.mid); d.mx = w[0]; d.mz = w[2]; d.solid.on = !d.open; if (d.leaf) d.leaf.on = d.open; }
  return { fans: k.fans.map((_, i) => groups.get('fan' + i)), mirrors, stale };
}
export function poseDoor(d) {
  const e = d.t * d.t * (3 - 2 * d.t);
  if (d.type === 'swing') d.g.rotation.y = d.ang * (e - d.t0);
  else if (d.type === 'slide') { const s = (e - d.t0) * d.w * FT, p = toWorld(...d.piv); d.g.position.set(p[0] + d.dirv[0] * s, p[1], p[2] - d.dirv[1] * s); }
  else { const p = toWorld(...d.piv), H = d.h * FT, sh = (d.h + .35) / d.n * FT; d.parts.forEach((g, i) => { const c = -.35 * FT + (i + .5) * sh, z = c + e * (H + .05), over = z - H; g.position.set(...p); g.rotation.x = 0; if (over <= 0) g.position.y = p[1] + z - c; else { g.rotation.x = -Math.PI / 2; g.position.y = p[1] + H + .12; g.position.z = p[2] - over - .12 - c; } }); }
}

// ---------- reflections ----------
export function captureRooms(renderer, scene, hide) {
  const pm = new THREE.PMREMGenerator(renderer), out = pm.fromEquirectangular(A.env).texture; for (const m of zones.get('out') || []) m.envMap = out; A.outEnv = out;
  const rt = new THREE.WebGLCubeRenderTarget(128, { type: THREE.HalfFloatType, generateMipmaps: false }), cam = new THREE.CubeCamera(.05, 400, rt); scene.add(cam); hide.forEach(o => { o.visible = false; });
  const box = {}; for (const [n, x0, x1, y0, y1, , z] of P.rooms) { const id = z || n, b = box[id] ??= [1e9, -1e9, 1e9, -1e9]; b[0] = Math.min(b[0], x0); b[1] = Math.max(b[1], x1); b[2] = Math.min(b[2], y0); b[3] = Math.max(b[3], y1); } box.Pantry = [36.1, P.W, 34.3, 39.3]; box.Hall = [P.GX, 26.5, P.ENTRY, 41]; box['Primary closet'] = [10.9, 17.75, 34.8, 45.4];
  const spot = { 'Great room': [27, 47], Hall: [23.8, 22], 'Primary bath': [5.2, 41.8], Bathroom: [33.5, 20.6], Pantry: [37.7, 36.2], 'Primary closet': [14.3, 42.5], 'Bedroom 2': [33.5, 11.5], 'Bedroom 3': [33.5, 28.5], Laundry: [18, 30.5], Garage: [10.5, 10] };
  const list = [...zones.keys()].filter(z => z !== 'out' && box[z]); for (const m of zones.values()) for (const q of m) if (q.userData.zone !== 'out') { q.envMap = null; }
  const maps = {}; for (const z of list) { const b = box[z], [x, y] = spot[z] || [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2], w = toWorld(x, y, 4.8); cam.position.set(...w); cam.update(renderer, scene); maps[z] = [pm.fromCubemap(rt.texture).texture, b, w]; }
  for (const z of list) { const [t, b, w] = maps[z], a = toWorld(b[0], b[3], 0), c = toWorld(b[1], b[2], 9); for (const m of zones.get(z)) { m.envMap = t; const u = m.userData.u; u.boxOn.value = 1; u.boxA.value.set(...a).subScalar(.02); u.boxB.value.set(...c).addScalar(.02); u.boxC.value.set(...w); m.needsUpdate = true; } } A.roomEnv = maps;
  hide.forEach(o => { o.visible = true; }); scene.remove(cam); rt.dispose(); pm.dispose();
}
// Real mirror: draws the scene from behind the glass, only for the mirror you can see.
export class Mirrors {
  constructor(meshes, scene) { this.rt = new THREE.WebGLRenderTarget(1024, 768, { type: THREE.HalfFloatType, samples: 4 }); this.cam = new THREE.PerspectiveCamera(); this.scene = scene; this.f = new THREE.Frustum(); this.M = new THREE.Matrix4();
    this.list = meshes.map(m => { const g = m.geometry, n = new THREE.Vector3().fromBufferAttribute(g.attributes.normal, 0); let best = 0; const p = new THREE.Vector3(); for (let i = 0; i < g.index.count; i += 3) { const [a, b, c] = [0, 1, 2].map(j => new THREE.Vector3().fromBufferAttribute(g.attributes.position, g.index.array[i + j])), s = b.clone().sub(a).cross(c.sub(a)).length(); if (s > best) { best = s; p.copy(a); n.fromBufferAttribute(g.attributes.normal, g.index.array[i]); } } const mat = new THREE.ShaderMaterial({ uniforms: { t: { value: this.rt.texture }, M: { value: this.M } }, vertexShader: 'uniform mat4 M; varying vec4 v; void main(){ v = M * vec4(position, 1.); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'uniform sampler2D t; varying vec4 v; void main(){ gl_FragColor = vec4(texture2DProj(t, v).rgb * vec3(.88, .91, .9), 1.); }', toneMapped: false }); return { m, n, p, plain: m.material, live: mat, c: g.boundingSphere }; }); }
  draw(renderer, camera, hide) { this.f.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); let pick = null, bd = 7; for (const q of this.list) { q.m.material = q.plain; const v = camera.position.clone().sub(q.p), side = v.dot(q.n), d = camera.position.distanceTo(q.c.center); if (side > .02 && d < bd && this.f.intersectsSphere(q.c)) { bd = d; pick = q; } } if (!pick) return;
    const { m, n, p } = pick, c = this.cam, refl = v => v.clone().sub(n.clone().multiplyScalar(2 * v.clone().sub(p).dot(n))), look = camera.getWorldDirection(new THREE.Vector3()).add(camera.position); c.up.set(0, 1, 0).applyQuaternion(camera.quaternion); c.up.reflect(n); c.position.copy(refl(camera.position)); c.lookAt(refl(look)); c.far = camera.far; c.near = camera.near; c.updateMatrixWorld(); c.matrixWorldInverse.copy(c.matrixWorld).invert(); c.projectionMatrix.copy(camera.projectionMatrix);
    this.M.set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse); const pl = new THREE.Plane().setFromNormalAndCoplanarPoint(n, p).applyMatrix4(c.matrixWorldInverse), k = new THREE.Vector4(pl.normal.x, pl.normal.y, pl.normal.z, pl.constant), E = c.projectionMatrix.elements, q = new THREE.Vector4((Math.sign(k.x) + E[8]) / E[0], (Math.sign(k.y) + E[9]) / E[5], -1, (1 + E[10]) / E[14]); k.multiplyScalar(2 / k.dot(q)); E[2] = k.x; E[6] = k.y; E[10] = k.z + 1 - .002; E[14] = k.w; c.projectionMatrixInverse.copy(c.projectionMatrix).invert();
    m.visible = false; hide.visible = false; const was = renderer.getRenderTarget(), au = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(this.rt); renderer.clear(); renderer.render(this.scene, c); renderer.setRenderTarget(was); renderer.shadowMap.autoUpdate = au; m.visible = hide.visible = true; m.material = pick.live; }
}

export function makeSky(scene) { const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: { tSky: U.tSky }, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 d; ${SKYFN} void main(){ gl_FragColor = vec4(skyAt(normalize(d)), 1.); }`, toneMapped: false }); const s = new THREE.Mesh(new THREE.SphereGeometry(300, 64, 40), m); s.renderOrder = -10; s.frustumCulled = false; scene.add(s); return s; }
void ATLAS;
