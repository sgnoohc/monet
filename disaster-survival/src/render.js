// three.js side: loads scans and baked light, makes the materials, turns the kit's parts into
// meshes, and captures a reflection probe for every room.
import * as THREE from '../vendor/three.module.min.js';
import { MAT, ATLAS, FT, toWorld } from './kit.js';
import { PROBES } from './probes.js';
import * as P from './plan.js';
export { THREE };

// The building the player is in. `enter` swaps the baked light; everything that asks for light or zones goes through here.
export const HOUSE = { id: 'house', zoneAt: P.zoneAt, roomAt: P.roomAt, rooms: P.rooms, probes: PROBES, area: [-15, 105, 55, -40, -.15], far: [0, 0, 17, 60], lamps: .04,
  boxes: { Pantry: [36.1, P.W, 34.3, 39.3], Hall: [P.GX, 26.5, P.ENTRY, 41], 'Primary closet': [10.9, 17.75, 34.8, 45.4] },
  spots: { 'Great room': [27, 47], Hall: [23.8, 22], 'Primary bath': [5.2, 41.8], Bathroom: [33.5, 20.6], Pantry: [37.7, 36.2], 'Primary closet': [14.3, 42.5], 'Bedroom 2': [33.5, 11.5], 'Bedroom 3': [33.5, 28.5], Laundry: [18, 30.5], Garage: [10.5, 10] } };
export let site = HOUSE;
export function enter(s) { site = s; U.tDay.value = s.light.day; U.tLamp.value = s.light.lamp; U.lampLevel.value = s.lamps; const [x, z, a, b] = s.far; U.farAt.value.set(x, z, a, b); U.home.value = s === HOUSE ? 1 : 0; const c = s.cover || [0, 0, 0, 0], p = toWorld(c[0], c[1]), q = toWorld(c[2], c[3]); U.cover.value.set(p[0], p[2], q[0], q[2]); }

const url = f => new URL('../assets/' + f + (globalThis.FILES?.[f] ? '?v=' + globalThis.FILES[f] : ''), import.meta.url).href; // FILES: see tools/stamp.mjs
export const A = { tex: {} }; // everything that is loaded

const NAMES = { plank: 'cnr', grass: 'cn', mulch: 'cn', concrete: 'cn', asphalt: 'cn', fence: 'cn', rock: 'cn', shingle: 'cn', marble: 'cn', hex: 'cn', mosaic: 'cn', plaster: 'n', bark: 'cn', denim: 'cn', jersey: 'cn' };
export async function load(aniso, progress) {
  const L = new THREE.TextureLoader(), jobs = []; let done = 0, total = 0; const track = p => { total++; jobs.push(p.then(v => { progress(++done / total); return v; })); };
  for (const [n, k] of Object.entries(NAMES)) for (const c of k) track(L.loadAsync(url(`${n}_${c}.webp`)).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (c === 'c') t.colorSpace = THREE.SRGBColorSpace; A.tex[n + '_' + c] = t; }));
  track(L.loadAsync(url('sky.webp')).then(t => { t.wrapS = THREE.RepeatWrapping; t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.colorSpace = THREE.NoColorSpace; A.sky = t; }));
  track(Promise.all([fetch(url('sky.json')).then(r => r.json()), fetch(url('env.bin')).then(r => r.arrayBuffer())]).then(([j, b]) => { A.sun = j; const [w, h] = j.env, s = new Float32Array(b), d = new Float32Array(w * h * 4); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = ((h - 1 - y) * w + x) * 4, o = (y * w + x) * 3; d[i] = s[o]; d[i + 1] = s[o + 1]; d[i + 2] = s[o + 2]; d[i + 3] = 1; } const t = new THREE.DataTexture(d, w, h, THREE.RGBAFormat, THREE.FloatType); t.mapping = THREE.EquirectangularReflectionMapping; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; A.env = t; }));
  track(loadLight('light.bin.gz').then(l => { HOUSE.light = l; }));
  await Promise.all(jobs);
}
const loadLight = f => fetch(url(f)).then(r => { if (!r.ok) throw Error('light map missing'); return new Response(r.body.pipeThrough(new DecompressionStream('gzip'))).arrayBuffer(); }).then(unpackLight);
// Textures and light of a further building, fetched while the player is still busy in the first one.
export async function loadSite(s, names, aniso) { const L = new THREE.TextureLoader(); await Promise.all([loadLight(s.id + '.bin.gz').then(l => { s.light = l; }), ...names.map(n => L.loadAsync(url(n + '.webp')).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = aniso; if (n.endsWith('_c')) t.colorSpace = THREE.SRGBColorSpace; A.tex[n] = t; }))]); }
// The baked file: log brightness and two colour ratios per texel, delta coded; then the probes.
function unpackLight(buf) {
  const b = new Uint8Array(buf), nl = b.indexOf(10), head = JSON.parse(new TextDecoder().decode(b.subarray(0, nl))), N = head.w * head.h; let p = nl + 1;
  const pow = new Float32Array(1024).map((_, i) => 2 ** (i / 64 - 14)), tex = unit => { const lo = b.subarray(p, p + N), hi = b.subarray(p + N, p + 2 * N), ca = b.subarray(p + 2 * N, p + 3 * N), cb = b.subarray(p + 3 * N, p + 4 * N), d = new Uint32Array(N); p += 4 * N; let y = 0, r = 0, u = 0; for (let i = 0; i < N; i++) { y = (y + lo[i] + (hi[i] << 8)) & 65535; r = (r + ca[i]) & 255; u = (u + cb[i]) & 255; if (!y) continue; const s = pow[y] * unit * 3, R = s * r / 255, B = s * u / 255, G = Math.max(0, s - R - B), m = Math.max(R, G, B, 1e-9), e = Math.max(-15, Math.floor(Math.log2(m)) + 1), k = 512 / 2 ** e; d[i] = ((Math.min(511, R * k + .5)) | (Math.min(511, G * k + .5) << 9) | (Math.min(511, B * k + .5) << 18) | ((e + 15) << 27)) >>> 0; }
    const t = new THREE.DataTexture(d, head.w, head.h, THREE.RGBFormat, THREE.UnsignedInt5999Type); t.internalFormat = 'RGB9_E5'; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  return { day: tex(head.units[0]), lamp: tex(head.units[1]), probe: new Float32Array(buf.slice(p, p + head.probes * 36 * 4)), hash: head.hash };
}

// Light at a point from six directions (blended from the probe grid): out = [+x,-x,+y,-y,+h,-h] rgb
const sixD = new Float32Array(18), sixL = new Float32Array(18);
export function lightAt(x, y, h) {
  const { x0, y0, nx, ny, nh, step, hs } = site.probes, probe = site.light.probe, gx = Math.max(0, Math.min(nx - 1.001, (x - x0) / step)), gy = Math.max(0, Math.min(ny - 1.001, (y - y0) / step)), gh = Math.max(0, Math.min(.999, (h - hs[0]) / (hs[1] - hs[0]))), ix = gx | 0, iy = gy | 0, z = site.zoneAt(x, y); sixD.fill(0); sixL.fill(0); let sum = 0;
  for (let c = 0; c < 8; c++) { const a = ix + (c & 1), b = iy + (c >> 1 & 1), d = Math.min(nh - 1, c >> 2), px = x0 + a * step, py = y0 + b * step; let w = Math.abs(1 - (c & 1) - (gx - ix)) * Math.abs(1 - (c >> 1 & 1) - (gy - iy)) * Math.abs(1 - (c >> 2) - gh); w = w * w * (3 - 2 * w) + 1e-4; if (site.zoneAt(px, py) !== z) w *= .02; const o = ((d * ny + b) * nx + a) * 36; if (probe[o] < 0) w = 0; sum += w; for (let f = 0; f < 6; f++) for (let e = 0; e < 3; e++) { sixD[f * 3 + e] += probe[o + f * 6 + e] * w; sixL[f * 3 + e] += probe[o + f * 6 + e + 3] * w; } }
  if (sum) for (let i = 0; i < 18; i++) { sixD[i] /= sum; sixL[i] /= sum; } return [sixD, sixL];
}

// ---------- materials ----------
export const U = { tDay: { value: null }, tLamp: { value: null }, tSky: { value: null }, dayLevel: { value: 1 }, lampLevel: { value: .04 }, sunLevel: { value: 1 }, time: { value: 0 }, wind: { value: .35 },
  // set by storm.js: how far the storm is, cloud spiral, wind strength and its own clock, rain, wet ground, mist, room reflections
  tCloud: { value: null }, storm: { value: 0 }, twist: { value: 0 }, spin: { value: 0 }, gale: { value: 0 }, blow: { value: 0 }, rain: { value: 0 }, wet: { value: 0 }, wetness: { value: 0 }, haze: { value: 0 }, hazeCol: { value: new THREE.Color(0, 0, 0) }, envLevel: { value: 1 }, px: { value: .001 }, bolt: { value: new THREE.Vector4(0, 1, 0, 0) }, // px: size of a pixel at one metre; lightning: its direction and how bright it is right now
  farAt: { value: new THREE.Vector4(0, 0, 17, 60) }, home: { value: 1 }, cover: { value: new THREE.Vector4() } }; // where the ground fades into the sky photo; 1 at the house; ground that a roof keeps dry
const LOOK = {
  paint: { n: 'plaster', ns: .22, r: .82 }, ceiling: { n: 'plaster', ns: .5, r: .95 }, trim: { r: .42 }, extrim: { r: .6 }, siding: { n: 'plaster', ns: .12, r: .72 }, shingle: { c: 'shingle', n: 'shingle', ns: 1, r: .94 }, plank: { c: 'plank', n: 'plank', ns: .9, rm: 'plank', r: 1 },
  tile: { c: 'marble', n: 'marble', ns: .5, r: .22 }, marble: { c: 'marble', n: 'marble', ns: .5, r: .16 }, hex: { c: 'hex', n: 'hex', ns: .6, r: .2 }, mosaic: { c: 'mosaic', n: 'mosaic', ns: .8, r: .25 }, stone: { c: 'rock', n: 'rock', ns: 1.1, r: .85, tint: [.21, .205, .21] }, concrete: { c: 'concrete', n: 'concrete', ns: .7, r: .9, wet: 1 }, garagefloor: { c: 'concrete', n: 'concrete', ns: .5, r: .62, tint: [.72, .72, .73] }, asphalt: { c: 'asphalt', n: 'asphalt', ns: 1, r: .92, far: 1, wet: 1 },
  grass: { c: 'grass', n: 'grass', ns: .8, r: .95, far: 1 }, mulch: { c: 'mulch', n: 'mulch', ns: 1.2, r: .95 }, fence: { c: 'fence', n: 'fence', ns: .8, r: .85 }, cabinet: { r: .36 }, quartz: { r: .14 }, porcelain: { r: .08 }, steel: { r: .3, m: 1, col: [.42, .42, .43] }, chrome: { r: .1, m: 1, col: [.75, .75, .76] }, metal: { r: .5, m: .3 }, black: { r: .38 }, blackgloss: { r: .06 }, bronze: { r: .35, m: .6, col: [.05, .04, .035] }, walnut: { r: .5 }, frontdoor: { r: .32 }, garagedoor: { n: 'plaster', ns: .15, r: .5 }, vinyl: { r: .35 }, mirror: { r: .02, m: 1, col: [.88, .9, .9] }, wire: { r: .4 }, grille: { r: .5 },
  lampglass: { r: .4, e: 1 }, filament: { r: .5, e: 1 }, darkglass: { r: .04 }, glass: { glass: 1, r: .02 }, clearglass: { glass: 2, r: .03 }, tintglass: { glass: 3, r: .02 }, screen: { screen: 1, r: .9 },
  terrazzo: { c: 'terrazzo', n: 'terrazzo', ns: .25, r: .17 }, carpet: { c: 'carpet', n: 'carpet', ns: 1, r: .97, }, ceiltile: { c: 'ceiltile', n: 'ceiltile', ns: .8, r: .95 }, oak: { c: 'plank', n: 'plank', ns: .5, r: .5, tint: [.86, .5, .27] }, seat: { n: 'leather', ns: .5, r: .42 }, panel: { n: 'plaster', ns: .06, r: .42 }, mullion: { r: .4, m: .4 }, apron: { c: 'concrete', n: 'concrete', ns: .7, r: .9, tint: [.62, .63, .62], wet: 1 },
  pine: { c: 'plank', n: 'plank', ns: .5, r: .5, tint: [1.06, .85, .6] }, moss: { c: 'carpet', n: 'carpet', ns: 1, r: .97, tint: [1.15, 1.6, .66] }, brand: { r: .4 }, sea: { n: 'plaster', ns: .22, r: .82 }, girder: { n: 'plaster', ns: .8, r: .6, m: .1 }, timber: { c: 'bark', n: 'bark', ns: .6, r: .9, tint: [.92, 1.12, 1.3] }, galv: { n: 'plaster', ns: .4, r: .5, m: .25 }, rubble: { c: 'concrete', n: 'concrete', ns: 1, r: .95, tint: [.75, .73, .7] },
  yellowline: { r: .8 }, whiteline: { r: .8 }, redline: { r: .8 }, rubber: { r: .75 }, laminate: { r: .32 }, navy: { r: .4 }, tray: { r: .5 }, lightpanel: { r: .4, e: 1 }, orange: { r: .5 }, jet: { r: .24 }, cabin: { n: 'plaster', ns: .05, r: .5 }, american: { c: 'american', r: .26, m: .15 }, delta: { c: 'delta', r: .22 }, united: { c: 'united', r: .22 },
};
const VERT = s => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 uvl; centroid varying vec2 vL; varying vec3 vW;').replace('#include <project_vertex>', '#include <project_vertex>\nvL = uvl; vW = (modelMatrix * vec4(transformed, 1.)).xyz;'); };
// The sky photo. As the storm grows its clouds wind up around a point behind the house, darker clouds
// fill the gaps and follow the same spiral, and the trees on the horizon sink into the mist.
export const SKYFN = `uniform sampler2D tSky, tCloud; uniform float storm, twist, spin, time, dayLevel; uniform vec3 hazeCol; uniform vec4 bolt;
const vec2 EYE = vec2(.12, -.83);
vec3 photo(vec3 d){ vec2 u = vec2(atan(d.z, d.x) * .15915494 + .5, 1. - (.5 - asin(clamp(d.y, -1., 1.)) * .31830989) / .75); vec3 c = texture2D(tSky, vec2(u.x, max(u.y, .002))).rgb; c *= c; c = min(c / max(1. - c, .012), 40.); float g = smoothstep(.0, -.03, d.y); return c * mix(vec3(1.), vec3(.9, 1.12, .72), g); }
mat2 wind(float r, float a){ a += twist * log(2.7 / (r + .13)); float s = sin(a), c = cos(a); return mat2(c, s, -s, c); }
float cloud(vec2 p){ float r = length(p); vec2 q = wind(r, spin) * p; float n = texture2D(tCloud, q * .3).r * .56 + texture2D(tCloud, q * .87 + .31).r * .3 + texture2D(tCloud, q * 2.7 + .7).g * .14; return n + .17 * smoothstep(.1, .8, storm) * (q.x * q.x - q.y * q.y) / (r * r + .03); }
float openSky(vec3 d){ vec3 c = photo(d); return max(max(smoothstep(.98, 1.2, c.b / max(c.g, .001)), smoothstep(.24, .4, dot(c, vec3(.3, .59, .11)))) * smoothstep(.05, .12, d.y), smoothstep(.36, .4, d.y)); } // 0 behind the trees on the horizon
vec3 skyAt(vec3 d){
  if (storm < .001) return photo(d);
  vec3 c = photo(d + vec3(sin(time * 2.1 + d.x * 60.), 0., sin(time * 1.7 + d.z * 60.)) * .0016 * storm * smoothstep(.02, .12, d.y)); float l = dot(c, vec3(.3, .59, .11));
  vec3 land = mix(c, vec3(l) * vec3(.94, 1., .98), storm * .6) * dayLevel; land = mix(land, hazeCol, storm * .5 * smoothstep(-.25, .0, d.y)); if (d.y < -.005) return land;
  float sky = max(max(smoothstep(.98, 1.2, c.b / max(c.g, .001)), smoothstep(.24, .4, l)) * smoothstep(.05, .12, d.y), smoothstep(.36, .4, d.y)), h = max(d.y, 0.) + .4; vec2 p = d.xz / h - EYE; float r = length(p);
  { vec2 q = EYE + wind(r * 1., 0.) * p; float m = dot(q, q), y = (-.8 * m + sqrt(max(0., .64 * m * m - 4. * (1. + m) * (.16 * m - 1.)))) / (2. * (1. + m)); y = .43 + abs(y - .43); vec2 f = normalize(q) * sqrt(1. - y * y); vec3 e = vec3(f.x, y, f.y); c = mix(c, min(photo(e), vec3(mix(40., 1.4, smoothstep(.0, .15, storm)))), smoothstep(.24, .46, d.y) * smoothstep(.0, .06, storm)); }
  float e = mix(1.02, -.4, smoothstep(.02, .66, storm)), n = cloud(p), n2 = cloud(p + vec2(.045, .05)), thick = smoothstep(e, e + .75, n);
  vec3 dark = mix(vec3(1.02, 1.05, 1.08), vec3(.2, .235, .25), max(thick, .88 * storm)) * clamp(1. + (n - n2) * 2.2, .5, 1.6);
  dark *= 1. - .4 * storm * exp(-pow((r - .31) / .13, 2.)); dark = mix(dark, vec3(.6, .68, .71), smoothstep(.2, .07, r + (n - .5) * .1) * smoothstep(.62, .97, storm));
  c = mix(c * mix(1., .5, storm), dark, smoothstep(e, e + .2, n)) * mix(1., .15, smoothstep(0., .95, storm));
  float low = smoothstep(.34, .0, d.y) * smoothstep(.15, .9, storm); c = mix(c, hazeCol * (.75 + .5 * texture2D(tCloud, vec2((d.x + d.z) * .9, d.y * .22 + time * .012)).r), low * .8);
  if (bolt.w > .001) { float q = max(0., dot(d, bolt.xyz)); c += bolt.w * vec3(.7, .8, 1.) * (.1 + .5 * pow(q, 5.) + 1.6 * pow(q, 40.)) * clamp(.25 + (n - .3) * 2.4 + (n - n2) * 3., .12, 1.8); }
  return mix(land, c, sky);
}`;
export function patch(m, o = {}) { // baked light instead of ambient, room-shaped reflections
  m.userData.u = { boxA: { value: new THREE.Vector3() }, boxB: { value: new THREE.Vector3() }, boxC: { value: new THREE.Vector3() }, boxOn: { value: 0 } };
  m.defines = { ...m.defines }; if (o.far) m.defines.FARGROUND = 1; if (o.glass) m.defines.GLASS = o.glass; if (o.e) m.defines.LAMPGLOW = 1; if (o.wet) m.defines.WET = 1;
  m.onBeforeCompile = s => { Object.assign(s.uniforms, m.userData.u, U); VERT(s); s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>
    centroid varying vec2 vL; varying vec3 vW; uniform sampler2D tDay, tLamp; uniform float lampLevel, rain, wetness, haze, envLevel, home; uniform vec4 farAt, cover; uniform vec3 boxA, boxB, boxC; uniform float boxOn; ${SKYFN}
    float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }`)
    .replace('#include <envmap_physical_pars_fragment>', THREE.ShaderChunk.envmap_physical_pars_fragment.replace('vec4 envMapColor = textureCubeUV( envMap, envMapRotation * reflectVec, roughness );', `if (boxOn > .5) { vec3 q = max((boxB - vW) / reflectVec, (boxA - vW) / reflectVec); reflectVec = vW + reflectVec * min(min(q.x, q.y), q.z) - boxC; }
      vec4 envMapColor = textureCubeUV( envMap, reflectVec, roughness );`))
    .replace('#include <map_fragment>', `#include <map_fragment>
      #if defined(FARGROUND) && defined(USE_MAP)
        { float a = texture2D(map, vMapUv * .083).g, b = texture2D(map, vMapUv * .019 + .37).g, c = textureLod(map, vMapUv, 9.).g; diffuseColor.rgb *= clamp(.45 + .3 * a / c + .25 * b / c, .65, 1.4) * vec3(.94 + .12 * b / c, 1., .97); }
      #endif`)
    .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>
      #ifdef WET // rain darkens paving and leaves puddles that mirror the sky
        vec4 under = vec4(vW.xz - cover.xy, cover.zw - vW.xz); float dry = smoothstep(.1, 1.6, min(min(under.x, under.y), min(under.z, under.w))), wet = wetness * (1. - .92 * dry), soak = boxOn > .5 ? 0. : wet * smoothstep(.6, .9, dot(normalize(vNormal), (viewMatrix * vec4(0., 1., 0., 0.)).xyz)), pool = smoothstep(.5, .68, texture2D(tCloud, vW.xz * .13).r); diffuseColor.rgb *= mix(1., .6, boxOn > .5 ? 0. : wet); roughnessFactor = mix(roughnessFactor, mix(.36, .05, pool), soak);
      #endif`)
    .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>
      #ifdef WET
        if (soak > .01) { vec2 o = vec2(0.); for (int i = 0; i < 2; i++) { vec2 g = vW.xz * (5. + 3. * float(i)) + float(i) * 3.7, id = floor(g); float s = hash(id), k = time * 1.5 + s * 9., t = fract(k); vec2 f = fract(g) - .3 - .4 * vec2(hash(id + floor(k)), hash(id + floor(k) + 5.)); float l = length(f); o += f / max(l, .01) * sin((l - t * .5) * 45.) * smoothstep(.09, .0, abs(l - t * .5)) * (1. - t); }
          normal = normalize(mix(normal, nonPerturbedNormal, soak * (.3 + .7 * pool)) + (viewMatrix * vec4(o.x, 0., o.y, 0.)).xyz * .22 * rain * soak * (.3 + pool)); }
      #endif`)
    .replace('#include <lights_fragment_maps>', `vec3 bDay = texture2D(tDay, vL).rgb * dayLevel, bLamp = texture2D(tLamp, vL).rgb * lampLevel; vec3 up = (viewMatrix * vec4(0., 1., 0., 0.)).xyz; bDay = mix(bDay, dot(bDay, vec3(.3, .5, .2)) * vec3(.95, 1., 1.03), storm * .7);
      irradiance = (bDay + bLamp) * max(.3, 1. + (boxOn > .5 ? .35 : .9) * dot(geometryNormal - nonPerturbedNormal, up));
      #ifdef USE_ENVMAP
      float occ = boxOn > .5 ? 1. : clamp(dot(bDay, vec3(.33)) * .9, .03, 1.);
      vec3 shine = getIBLRadiance(geometryViewDir, geometryNormal, material.roughness) * occ; radiance += boxOn > .5 ? shine * envLevel : mix(shine, vec3(dot(shine, vec3(.333))), storm);
      #endif`)
    .replace('#include <opaque_fragment>', `
      #ifdef GLASS
        float fr = .04 + .96 * pow(1. - abs(dot(normalize(vViewPosition), normal)), 5.); outgoingLight = reflectedLight.indirectSpecular + min(reflectedLight.directSpecular, vec3(8.)); outgoingLight *= GLASS > 1 ? 1. : 2.; diffuseColor.a = clamp(fr + (GLASS == 3 ? .52 : GLASS > 1 ? .03 : .22), 0., 1.);
        #if GLASS == 1
          if (!gl_FrontFacing) { outgoingLight = vec3(0.); diffuseColor.a = 0.; } // from indoors only the rain on it shows
        #endif
        #if GLASS != 2 // rain on the windows: beads, and drops running down
          if (rain > .01) { float wetness = rain * (home > .5 && abs(vW.x - ${((P.porch.x0 + P.porch.x1) / 2 - 20) * FT}) < ${(P.porch.x1 - P.porch.x0) / 2 * FT} && vW.z < ${(-P.D + 2) * FT} ? .2 : 1.); vec2 g = vec2(vW.x + vW.z, vW.y), c = g * 60., id = floor(c); float a = hash(id), b = hash(id + 7.7), z = .42 * b * smoothstep(1., .55, fract(a * 7. + time * .1)), m = step(1. - .42 * wetness, a) * smoothstep(z, z * .4, length(fract(c) - .5 - (vec2(b, a) - .5) * .3)) * smoothstep(.55, .15, fwidth(c.y)), shade = mix(.3, 2.2, smoothstep(.75, .25, fract(c.y)));
            float x = g.x * 24., i = floor(x), s = hash(vec2(i, 3.)), y = fract(g.y * .5 + time * (.08 + .3 * s) + s * 9.); float side = (fract(x) - .5 - .2 * sin(g.y * 19. + s * 40.)) / .16, run = step(1. - .55 * wetness, hash(vec2(i, 9.))) * smoothstep(1., .3, abs(side)) * (.45 * exp(-y * 5.) + smoothstep(.03, .0, abs(y - .015))); shade = mix(shade, 1.1 + .9 * side, step(m, run)); m = max(m, run);
            m = min(m, 1.) * .75; outgoingLight = outgoingLight * (1. - m) + hazeCol * m * max(shade, .2); diffuseColor.a = mix(diffuseColor.a, .9, m); }
        #endif
      #endif
      #ifdef LAMPGLOW
        outgoingLight += diffuseColor.rgb * LAMPE * lampLevel;
      #endif
      #ifdef FARGROUND
        { vec3 q = vW - vec3(farAt.x, 1.55, farAt.y); float f = smoothstep(farAt.z, farAt.w, length(q.xz)); if (f > 0.) outgoingLight = mix(outgoingLight, skyAt(normalize(q)), f); }
      #endif
      #ifdef WET
        if (soak > .01) { vec3 eye = normalize(vViewPosition), bounce = normalize((vec4(reflect(-eye, normal), 0.) * viewMatrix).xyz); bounce.y = abs(bounce.y);
          float f = .03 + .97 * pow(1. - max(0., dot(eye, normal)), 5.), open = clamp(dot(texture2D(tDay, vL).rgb, vec3(.33)) * 1.3 - .15, 0., 1.); outgoingLight += skyAt(bounce) * f * soak * open * mix(.35, 1., pool); }
      #endif
      #ifndef GLASS
        if (haze > 0. && boxOn < .5) outgoingLight = mix(outgoingLight, hazeCol, 1. - exp(-max(0., length(vViewPosition) - 2.) * haze));
      #endif
      #include <opaque_fragment>`); };
  m.customProgramCacheKey = () => 'baked' + JSON.stringify(m.defines); return m;
}
function make(name) {
  const l = LOOK[name], a = MAT[name][2] || [0, 0, 0], T = A.tex, m = new THREE.MeshStandardMaterial({ roughness: l.r, metalness: l.m || 0, vertexColors: true });
  if (l.c) { m.map = T[l.c + '_c']; m.color.setRGB(...(l.tint || [1, 1, 1])); } else m.color.setRGB(...(l.col || a)); if (l.n) { m.normalMap = T[l.n + '_n']; m.normalScale.set(l.ns, l.ns); } if (l.rm) m.roughnessMap = T[l.rm + '_r'];
  m.shadowSide = THREE.DoubleSide; m.color.colorSpace = '';
  if (l.glass) { Object.assign(m, { transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, side: THREE.DoubleSide, forceSinglePass: true }); m.color.setRGB(0, 0, 0); }
  if (l.screen) { Object.assign(m, { transparent: true, opacity: .34, depthWrite: false, side: THREE.DoubleSide }); m.color.setRGB(.03, .032, .035); }
  if (l.e) { m.defines = { LAMPE: name === 'filament' ? 'vec3(170., 100., 48.)' : name === 'lightpanel' ? 'vec3(26., 27., 27.)' : 'vec3(38., 28., 18.)' }; } return patch(m, l);
}

export const zones = new Map(), NOCAST = new Set(['glass', 'clearglass', 'tintglass', 'lampglass', 'filament', 'screen', 'grass', 'asphalt', 'mulch', 'garagefloor', 'lightpanel', 'apron', 'terrazzo', 'carpet', 'moss', 'yellowline', 'whiteline', 'redline']);
const cache = new Map();
function material(name, zone) { const id = name + '|' + zone; let m = cache.get(id); if (!m) { m = make(name); m.userData.zone = zone; cache.set(id, m); if (!zones.has(zone)) zones.set(zone, []); zones.get(zone).push(m); } return m; }

export function buildMeshes(k, scene, s = HOUSE) {
  const groups = new Map([['static', scene]]); U.tSky.value = A.sky; const stale = s.light.hash !== k.hash; if (stale) console.warn(`The baked light does not match the ${s.id}. Run: node tools/bake.mjs 576 ${s.id}`, s.light.hash, k.hash);
  const pivot = {}; for (const d of k.doors) pivot['door' + d.id] = toWorld(...d.piv); k.fans.forEach((f, i) => { pivot['fan' + i] = toWorld(...f); });
  const mirrors = []; for (const d of k.parts.values()) {
    let g = groups.get(d.group), o = [0, 0, 0]; const base = d.group.split('.')[0]; if (d.group !== 'static') { o = pivot[base]; if (!g) { g = new THREE.Group(); g.position.set(...o); scene.add(g); groups.set(d.group, g); } }
    const geo = new THREE.BufferGeometry(), p = new Float32Array(d.p); if (d.group !== 'static') for (let i = 0; i < p.length; i += 3) { p[i] -= o[0]; p[i + 1] -= o[1]; p[i + 2] -= o[2]; }
    geo.setAttribute('position', new THREE.BufferAttribute(p, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(d.n, 3)); geo.setAttribute('uv', new THREE.Float32BufferAttribute(d.u, 2)); geo.setAttribute('uvl', new THREE.BufferAttribute(d.l, 2)); geo.setAttribute('color', new THREE.Float32BufferAttribute(d.c, 3)); geo.setIndex(d.i); geo.computeBoundingSphere();
    let zone = d.zone; if (zone === 'door') { const door = k.doors[+base.slice(4)]; zone = door ? s.zoneAt(door.mid[0] + .4, door.mid[1] - .6) : 'Great room'; if (d.mat === 'frontdoor' || base.startsWith('door') && door?.type === 'garage') zone = 'out'; if (base.startsWith('fan')) { const f = k.fans[+base.slice(3)]; zone = s.zoneAt(f[0], f[1]); } }
    const m = new THREE.Mesh(geo, material(d.mat, zone)); m.castShadow = !NOCAST.has(d.mat); m.receiveShadow = !['glass', 'clearglass', 'tintglass', 'lampglass', 'filament'].includes(d.mat); if (m.material.transparent) m.renderOrder = 3; if (d.group === 'static') m.matrixAutoUpdate = false; if (d.mat === 'mirror') { m.userData.mirror = true; mirrors.push(m); } m.userData.mat = d.mat; g.add(m);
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
export function captureRooms(renderer, scene, hide, s = HOUSE, size = 128) {
  const pm = new THREE.PMREMGenerator(renderer), out = pm.fromEquirectangular(A.env).texture; for (const m of zones.get('out') || []) m.envMap = out; A.outEnv = out;
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false }), cam = new THREE.CubeCamera(.05, 400, rt); scene.add(cam); hide.forEach(o => { o.visible = false; });
  const box = {}; for (const [n, x0, x1, y0, y1, , z] of s.rooms) { const id = z || n, b = box[id] ??= [1e9, -1e9, 1e9, -1e9]; b[0] = Math.min(b[0], x0); b[1] = Math.max(b[1], x1); b[2] = Math.min(b[2], y0); b[3] = Math.max(b[3], y1); } Object.assign(box, s.boxes);
  const spot = s.spots;
  const list = [...zones.keys()].filter(z => z !== 'out' && box[z]); for (const z of list) for (const q of zones.get(z)) q.envMap = null;
  const maps = {}; for (const z of list) { const b = box[z], [x, y] = spot[z] || [(b[0] + b[1]) / 2, (b[2] + b[3]) / 2], w = toWorld(x, y, 4.8); cam.position.set(...w); cam.update(renderer, scene); maps[z] = [pm.fromCubemap(rt.texture).texture, b, w]; }
  for (const z of list) { const [t, b, w] = maps[z], a = toWorld(b[0], b[3], 0), c = toWorld(b[1], b[2], s.tops?.[z] || 9); for (const m of zones.get(z)) { m.envMap = t; const u = m.userData.u; u.boxOn.value = 1; u.boxA.value.set(...a).subScalar(.02); u.boxB.value.set(...c).addScalar(.02); u.boxC.value.set(...w); m.needsUpdate = true; } } A.roomEnv = { ...A.roomEnv, ...maps };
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

export function makeSky(scene) { const m = new THREE.ShaderMaterial({ side: THREE.BackSide, depthWrite: false, depthTest: false, uniforms: U, vertexShader: 'varying vec3 d; void main(){ d = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: `varying vec3 d; ${SKYFN} void main(){ gl_FragColor = vec4(skyAt(normalize(d)), 1.); }`, toneMapped: false }); const s = new THREE.Mesh(new THREE.SphereGeometry(300, 64, 40), m); s.renderOrder = -10; s.frustumCulled = false; scene.add(s); return s; }
void ATLAS;
