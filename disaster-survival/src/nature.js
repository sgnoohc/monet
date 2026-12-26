// Lawn blades, shrubs, ornamental grass and trees, all generated and gently moved by the wind.
import { THREE, A, U, lightAt } from './render.js';
import { FT, toWorld, plants } from './house.js';
import * as P from './plan.js';
import { WIND as TO } from './storm.js';

let seed = 21; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, R = (a, b) => a + rnd() * (b - a);
const WIND = `uniform float time, wind; vec2 sway(vec2 p, float k){ float a = sin(time * 1.7 + p.x * .55 + p.y * .3) + .5 * sin(time * 3.1 + p.y * .9 - p.x * .4); return vec2(.8, .5) * a * wind * k; }
  uniform float gale, blow; // the storm: a steady push with gusts rolling through, about 1 at full strength
  vec2 gust(vec2 p){ const vec2 to = vec2(${TO}); float u = dot(p, to), a = sin(blow * .8 - u * .22), b = sin(blow * 2.1 - u * .5 + p.y * .6), c = sin(blow * 5.3 - u * 1.3 + p.x * 1.9); return gale * (to * (.6 + .28 * a + .2 * b + .09 * c) + vec2(-to.y, to.x) * (.13 * b * a + .06 * c)); }`;

// A mask of where grass grows: white lawn, black under the house, paving and mulch.
function lawnMask(world) {
  const S = 1024, x0 = -30, y0 = -34, size = 150, c = document.createElement('canvas'); c.width = c.height = S; const g = c.getContext('2d'), r = (a, b, d, e, v) => { g.fillStyle = v; g.fillRect((a - x0) / size * S, (d - y0) / size * S, (b - a) / size * S, (e - d) / size * S); }; g.fillStyle = '#fff'; g.fillRect(0, 0, S, S); const k = '#000'; r(-30, 120, -40, P.lot.curb + .3, k); r(-30, 120, P.lot.walk0 - .1, P.lot.walk1 + .1, k); r(2.2, 19, -34, 0, k); r(18.8, 26.6, -7.8, -3.2, k); r(18.8, 43.4, -7.2, P.FRONT, k); r(18.8, 26.6, -7.8, 11, k); r(-3.8, 0, 2.8, P.D + .2, k); r(-.6, P.W + .6, -.6, P.D + .6, k); r(-4.8, -.5, 27, 31, k); r(P.porch.x0 - .5, P.porch.x1 + .5, P.D, P.porch.y1 + .5, k); r(P.lot.x0 - .2, P.lot.x0 + .3, P.lot.fence0, P.lot.y1, k); r(P.lot.x1 - .3, P.lot.x1 + .2, P.lot.fence0, P.lot.y1, k); r(P.lot.x0, P.lot.x1, P.lot.y1 - .3, P.lot.y1 + .2, k);
  const t = new THREE.CanvasTexture(c); t.flipY = false; t.colorSpace = THREE.NoColorSpace; const px = g.getImageData(0, 0, S, S).data; return { t, x0, y0, size, at: (x, y) => { const i = Math.floor((x - x0) / size * S), j = Math.floor((y - y0) / size * S); return i >= 0 && j >= 0 && i < S && j < S && px[(j * S + i) * 4] > 127; } };
}
function clump(n, w, h, spread, seg = 3) { // tapered curved blades
  const p = [], nor = [], c = [], ix = []; for (let i = 0; i < n; i++) { const a = R(0, 6.28), r = Math.sqrt(rnd()) * spread, bx = Math.cos(a) * r, bz = Math.sin(a) * r, t = R(0, 6.28), dx = Math.cos(t), dz = Math.sin(t), H = h * R(.55, 1.15), lean = H * R(.15, .75), W = w * R(.7, 1.2), v = R(.75, 1.2), base = p.length / 3; for (let j = 0; j <= seg; j++) { const s = j / seg, W2 = W * (1 - s * s * .9), y = H * s * (1 - .18 * s), off = lean * s * s; for (const q of j < seg ? [-1, 1] : [0]) { p.push(bx + dx * off - dz * W2 * q, y, bz + dz * off + dx * W2 * q); const nn = new THREE.Vector3(dx * .5, 1, dz * .5).normalize(); nor.push(nn.x, nn.y, nn.z); const k = v * (.42 + .75 * s); c.push(k * (1 + .25 * s * rnd()), k, k * .9); } } for (let j = 0; j < seg - 1; j++) { const b = base + j * 2; ix.push(b, b + 1, b + 2, b + 1, b + 3, b + 2); } const b = base + (seg - 1) * 2; ix.push(b, b + 1, b + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); return g;
}
function leafTexture(draw, s = 256) { const c = document.createElement('canvas'); c.width = c.height = s; draw(c.getContext('2d'), s); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t; }
const sprig = (hue, n, len, wid) => leafTexture((g, s) => { const leaf = (x, y, a, l, w, v) => { g.save(); g.translate(x, y); g.rotate(a); const q = g.createLinearGradient(0, 0, 0, -l); q.addColorStop(0, `hsl(${hue},${34 + v * 10}%,${17 + v * 9}%)`); q.addColorStop(1, `hsl(${hue - 6},${40 + v * 10}%,${27 + v * 13}%)`); g.fillStyle = q; g.beginPath(); g.moveTo(0, 0); g.bezierCurveTo(w, -l * .3, w * .8, -l * .75, 0, -l); g.bezierCurveTo(-w * .8, -l * .75, -w, -l * .3, 0, 0); g.fill(); g.strokeStyle = `hsla(${hue},30%,55%,.35)`; g.lineWidth = 1; g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -l * .9); g.stroke(); g.restore(); };
  g.strokeStyle = 'hsl(30,25%,24%)'; for (let b = 0; b < 5; b++) { const x0 = s * R(.35, .65), a0 = R(-.75, .75); let x = x0, y = s * .98; for (let i = 0; i < n; i++) { const nx = x + Math.sin(a0) * s * .82 / n, ny = y - Math.cos(a0) * s * .82 / n; g.lineWidth = 2; g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; for (const q of [-1, 1]) leaf(x, y, a0 + q * R(.5, 1.25), s * len * R(.7, 1.1), s * wid * R(.7, 1.1), rnd()); } leaf(x, y, a0, s * len, s * wid, rnd()); } });
function cards(list) { // crossed leaf cards with normals pointing away from the plant's middle, so it shades like a soft volume
  const p = [], n = [], u = [], c = [], ix = []; for (const { at, up, size, mid, v } of list) { const y = new THREE.Vector3(...up).normalize(), x = new THREE.Vector3(R(-1, 1), R(-.3, .3), R(-1, 1)).cross(y).normalize(), b = p.length / 3, o = new THREE.Vector3(...at); for (const [i, j] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { const q = o.clone().addScaledVector(x, i * size * .5).addScaledVector(y, (j - .15) * size); p.push(q.x, q.y, q.z); const m = q.sub(new THREE.Vector3(...mid)).normalize(); n.push(m.x, m.y * .9 + .25, m.z); u.push((i + 1) / 2, j); c.push(v, v, v); } ix.push(b, b + 1, b + 2, b, b + 2, b + 3); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(u, 2)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setIndex(ix); return g;
}
// Shared look for foliage: sky light from the probes, light shining through leaves, wind.
// k: sway on a calm day, K: how far a storm bends it, F: how much the leaves flap.
function foliage(m, k, amb, K = 0, F = 0) { m.onBeforeCompile = s => { Object.assign(s.uniforms, { time: U.time, wind: U.wind, gale: U.gale, blow: U.blow, dayLevel: U.dayLevel, haze: U.haze, hazeCol: U.hazeCol, amb: { value: amb } }); s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n' + WIND).replace('#include <begin_vertex>', `#include <begin_vertex>
    { vec4 q = vec4(transformed, 1.);
    #ifdef USE_INSTANCING
      q = instanceMatrix * q;
    #endif
      vec2 w = sway((modelMatrix * q).xz, ${k.toFixed(3)} * max(0., transformed.y)); transformed.x += w.x; transformed.z += w.y;
      float h = max(0., transformed.y); vec2 g = gust((modelMatrix * q).xz) * ${K.toFixed(3)} * pow(h, 1.5); vec3 e = vec3(g.x, 0., g.y) * mat3(modelMatrix); transformed.xz += e.xz; transformed.y -= dot(g, g) / (2. * h + .1);
      float f = gale * ${F.toFixed(3)} * uv.y; transformed += f * vec3(sin(blow * 9. + position.x * 23.), .6 * sin(blow * 11. + position.z * 31.), sin(blow * 10. + position.y * 27.)); }`);
  s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform vec3 amb[2], hazeCol; uniform float dayLevel, haze;\n#ifndef USE_COLOR\n#define vColor vec3(.8)\n#endif').replace('#include <lights_fragment_maps>', `irradiance = mix(amb[1], amb[0], normalize((vec4(geometryNormal, 0.) * viewMatrix).xyz).y * .5 + .5) * (vColor.r) * dayLevel;
    #if NUM_DIR_LIGHTS > 0
      irradiance += directionalLights[0].color * pow(max(0., dot(-geometryViewDir, directionalLights[0].direction)), 3.) * .22 * vColor.r;
    #endif`).replace('#include <opaque_fragment>', 'outgoingLight = mix(outgoingLight, hazeCol, 1. - exp(-max(0., length(vViewPosition) - 2.) * haze));\n#include <opaque_fragment>'); }; m.customProgramCacheKey = () => 'leaf' + [k, K, F]; return m; }
const ambient = (x, y) => { const [d] = lightAt(x, y, 3), v = i => new THREE.Vector3(d[i], d[i + 1], d[i + 2]).multiplyScalar(1); return [v(12), v(15).add(v(0)).add(v(3)).multiplyScalar(.4)]; };

// A tree of size s as branches and leaf cards. n2: leaf cards on each twig, big: how large they are.
function tree(s, n2 = 9, big = 1) {
  const L = [], tubes = [], tip = (p, d, len, r, lv) => { const q = p.clone().addScaledVector(d, len), m = p.clone().lerp(q, .5).add(new THREE.Vector3(R(-1, 1), 0, R(-1, 1)).multiplyScalar(len * .06)); tubes.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([p, m, q]), 6, r, 7)); if (lv >= 2) { for (let i = 0; i < n2; i++) { const t = R(.1, 1.05), o = p.clone().lerp(q, t).add(new THREE.Vector3(R(-1, 1), R(-.6, .8), R(-1, 1)).multiplyScalar(.17 * s)); L.push({ at: o.toArray(), up: [d.x + R(-.8, .8), d.y + R(-.3, .8), d.z + R(-.8, .8)], size: R(.24, .4) * Math.sqrt(s) * big, mid: [0, 1.9 * s, 0], v: R(.7, 1.1) }); } return; } const n = lv ? 4 : 9; for (let i = 0; i < n; i++) { const a = i * 2.4 + R(-.4, .4), t = lv ? R(.35, 1) : .42 + .58 * i / (n - 1), up = lv ? R(.1, .7) : .35 + .9 * t; tip(p.clone().lerp(q, t), new THREE.Vector3(Math.cos(a), up, Math.sin(a)).normalize(), len * (lv ? .5 : .42 * (1.35 - t * .75)), r * .42, lv + 1); } };
  tip(new THREE.Vector3(0, -.05, 0), new THREE.Vector3(.02, 1, .03).normalize(), 2.35 * s, .035 * s, 0); return { tubes, leaves: L };
}
// Tall trees beside a road: three shapes, used again and again. list: x, y, size.
export function grove(scene, list, low) {
  const amb = ambient(list[0][0], list[0][1]), leafTex = sprig(88, 5, .2, .075), bark = foliage(new THREE.MeshStandardMaterial({ map: A.tex.bark_c, normalMap: A.tex.bark_n, roughness: .95 }), .003, amb, .012), leaf = foliage(new THREE.MeshStandardMaterial({ map: leafTex, alphaTest: .45, side: THREE.DoubleSide, vertexColors: true, roughness: .6 }), .003, amb, .013, .09);
  const kinds = [3.4, 3.8, 4.2].map(s => { const { tubes, leaves } = tree(s, low ? 14 : 34, 1.15); return [join(tubes), cards(leaves), s]; });
  return list.map(([x, y, s], i) => { const [b, l, own] = kinds[i % 3], g = new THREE.Group(); g.position.set(...toWorld(x, y, -.12)); g.rotation.y = i * 2.4; g.scale.setScalar(s / own); g.add(new THREE.Mesh(b, bark), new THREE.Mesh(l, leaf)); scene.add(g); return g; });
}
function join(list) { const out = { position: [], normal: [], uv: [] }, ix = []; let n = 0; for (const g of list) { for (const k in out) for (const v of g.attributes[k].array) out[k].push(v); for (const i of g.index.array) ix.push(i + n); n += g.attributes.position.count; } const g = new THREE.BufferGeometry(); for (const k in out) g.setAttribute(k, new THREE.Float32BufferAttribute(out[k], k === 'uv' ? 2 : 3)); g.setIndex(ix); return g; }

export function makeNature(scene, world, low) {
  const near = new THREE.Group(); scene.add(near);
  // ---- lawn: one patch of clumps that wraps around the camera ----
  const mask = lawnMask(world), SPAN = 17, N = low ? 14000 : 46000, g = new THREE.InstancedBufferGeometry(), c = clump(7, .0032, .062, .055); g.index = c.index; for (const k of ['position', 'normal', 'color']) g.setAttribute(k, c.attributes[k]); const off = new Float32Array(N * 4); for (let i = 0; i < N; i++) off.set([rnd() * SPAN, rnd() * SPAN, rnd() * 6.28, R(.7, 1.25)], i * 4); g.setAttribute('off', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = N;
  const lm = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: .75, side: THREE.DoubleSide }); lm.color.setRGB(.118, .138, .054); const cu = { value: new THREE.Vector3() }; lm.onBeforeCompile = s => { Object.assign(s.uniforms, { time: U.time, wind: U.wind, gale: U.gale, blow: U.blow, cam: cu, mask: { value: mask.t }, dayLevel: U.dayLevel }); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${WIND} attribute vec4 off; uniform vec3 cam; uniform sampler2D mask; varying float vK;`).replace('#include <beginnormal_vertex>', 'vec3 objectNormal = normalize(vec3(normal.x * .4, 1., normal.z * .4));').replace('#include <begin_vertex>', `vec2 o = off.xy + floor((cam.xz - off.xy) / ${SPAN.toFixed(1)} + .5) * ${SPAN.toFixed(1)}; float d = distance(o, cam.xz), a = off.z, k = off.w * (1. - smoothstep(${(SPAN * .32).toFixed(2)}, ${(SPAN * .49).toFixed(2)}, d)); vec2 pl = vec2(o.x / ${FT} + 20., -o.y / ${FT}); k *= step(.5, texture2D(mask, (pl - vec2(${mask.x0}., ${mask.y0}.)) / ${mask.size}.).r); k *= .85 + .3 * sin(o.x * 1.3) * sin(o.y * 1.1);
      vec3 transformed = position * vec3(1., k, 1.) * step(.05, k); transformed.xz = mat2(cos(a), -sin(a), sin(a), cos(a)) * transformed.xz; transformed.xz += o + sway(o, .5 * transformed.y) + gust(o) * .85 * transformed.y; transformed.y *= 1. - .3 * gale; transformed.y += ${(P.GROUND * FT).toFixed(4)}; vK = clamp(d / ${(SPAN * .45).toFixed(1)}, 0., 1.);`); s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying float vK; uniform float dayLevel;').replace('#include <lights_fragment_maps>', `irradiance = vec3(1.0, 1.28, 1.6) * mix(1., vColor.g, .6) * dayLevel;
      #if NUM_DIR_LIGHTS > 0
        irradiance += directionalLights[0].color * pow(max(0., dot(-geometryViewDir, directionalLights[0].direction)), 3.) * .18 * vColor.g;
      #endif`).replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(.1, .115, .045) * (.6 + .4 * vColor.g), vK * .7);'); };
  const lawn = new THREE.Mesh(g, lm); lawn.frustumCulled = false; lawn.receiveShadow = true; near.add(lawn);

  // ground out to the horizon, fading into the photographed field
  // ---- shrubs, liriope and trees ----
  const shrubTex = sprig(92, 5, .17, .05), oakTex = sprig(84, 5, .2, .075), mats = {}; const mat = (tex, amb, ...sway) => foliage(new THREE.MeshStandardMaterial({ map: tex, alphaTest: .45, side: THREE.DoubleSide, vertexColors: true, roughness: .6 }), sway[0], amb, sway[1], sway[2]);
  const grown = []; void mats;
  for (const [x, y, s, kind] of plants) { const w = toWorld(x, y, P.GROUND + .12), amb = ambient(x, y), grp = new THREE.Group(); grp.position.set(...w); grp.rotation.y = R(0, 6.28); scene.add(grp); grown.push(grp); const add = (geo, m) => { const o = new THREE.Mesh(geo, m); o.castShadow = o.receiveShadow = true; m.shadowSide = THREE.DoubleSide; grp.add(o); if (m.map && m.alphaTest) { o.customDepthMaterial = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, map: m.map, alphaTest: .45, side: THREE.DoubleSide }); } return o; };
    if (kind === 'shrub') { const r = .38 * s, L = []; for (let i = 0; i < 120; i++) { const a = R(0, 6.28), e = Math.asin(R(-.15, 1)), q = Math.pow(rnd(), .35), d = [Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)]; L.push({ at: [d[0] * r * q, .12 * s + d[1] * r * 1.05 * q, d[2] * r * q], up: [d[0] + R(-.5, .5), d[1] + .7, d[2] + R(-.5, .5)], size: R(.16, .26) * s, mid: [0, 0, 0], v: (.35 + .65 * q) * R(.8, 1.1) }); } add(cards(L), mat(shrubTex, amb, .06, .34, .035)); }
    if (kind === 'grass') { const m = foliage(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: .6 }), .22, amb, .75); m.color.setRGB(.12, .19, .05); const geo = clump(150, .0052, .46 * s, .07 * s, 5); add(geo, m); }
    if (kind === 'tree') { const { tubes, leaves } = tree(s), bark = foliage(new THREE.MeshStandardMaterial({ map: A.tex.bark_c, normalMap: A.tex.bark_n, roughness: .95 }), .012, amb, .08); for (const t of tubes) add(t, bark); add(cards(leaves), mat(oakTex, amb, .012, .08, .05)); }
  }
  // merge-free but light: small counts, all static
  return { near, plants: grown, lawn: mask.at, update(cam) { cu.value.copy(cam.position); } };
}
