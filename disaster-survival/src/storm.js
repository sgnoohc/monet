// The hurricane: one number, 0 (a fine day) to 1 (it is here), drives the sky, light, wind and rain.
// The sky itself is drawn in render.js (skyAt) and the bending of plants in nature.js; both read the values set here.
import { THREE, U } from './render.js';
import { toWorld } from './kit.js';

const clamp = v => Math.max(0, Math.min(1, v)), smooth = (a, b, v) => { const t = clamp((v - a) / (b - a)); return t * t * (3 - 2 * t); }, mix = (a, b, t) => a + (b - a) * t;
export const WIND = [-.93, .37]; // where it blows to, in world x and z

// Seamless cloud noise, evened out so that a threshold of .3 always covers 70 % of the sky. Red: soft, green: billowy.
function cloudNoise(S = 512) {
  let seed = 99; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, out = new Uint8Array(S * S * 4).fill(255);
  const layer = (first, octaves, billow) => { const v = new Float32Array(S * S); for (let o = 0; o < octaves; o++) { const n = first << o, g = Float32Array.from({ length: n * n }, rnd), amp = .55 ** o; for (let y = 0; y < S; y++) { const fy = y / S * n, iy = fy | 0, ty = fy - iy, sy = ty * ty * (3 - 2 * ty), r0 = iy * n, r1 = (iy + 1) % n * n; for (let x = 0; x < S; x++) { const fx = x / S * n, ix = fx | 0, tx = fx - ix, sx = tx * tx * (3 - 2 * tx), jx = (ix + 1) % n, a = g[r0 + ix] + (g[r0 + jx] - g[r0 + ix]) * sx, b = g[r1 + ix] + (g[r1 + jx] - g[r1 + ix]) * sx, q = a + (b - a) * sy; v[y * S + x] += amp * (billow ? 1 - Math.abs(2 * q - 1) : q); } } } return v; };
  [layer(4, 7, false), layer(8, 6, true)].forEach((v, c) => { const s = Float32Array.from(v).sort(), cut = Float32Array.from({ length: 255 }, (_, i) => s[Math.floor((i + 1) / 256 * s.length)]); for (let i = 0; i < v.length; i++) { let a = 0, b = 255; while (a < b) { const m = a + b >> 1; if (v[i] >= cut[m]) a = m + 1; else b = m; } out[i * 4 + c] = a; } });
  const t = new THREE.DataTexture(out, S, S); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

// The height of the highest thing at every spot on the lot, seen from above: rain stops there, so it never falls indoors.
function roofMap(scene, renderer, hide, [x0, y0, x1, y1, low]) {
  const a = toWorld(x0, y0), b = toWorld(x1, y1), w = b[0] - a[0], h = b[2] - a[2], rt = new THREE.WebGLRenderTarget(512, 1024, { type: THREE.HalfFloatType, generateMipmaps: false }); rt.texture.minFilter = rt.texture.magFilter = THREE.NearestFilter;
  const cam = new THREE.OrthographicCamera(-w / 2, w / 2, h / 2, -h / 2, 1, 60); cam.position.set(a[0] + w / 2, 40, a[2] + h / 2); cam.rotation.x = -Math.PI / 2; cam.updateMatrixWorld();
  const was = hide.map(o => o.visible), shadows = renderer.shadowMap.needsUpdate; hide.forEach(o => { o.visible = false; }); scene.overrideMaterial = new THREE.ShaderMaterial({ side: THREE.DoubleSide, vertexShader: 'varying float y; void main(){ vec4 p = modelMatrix * vec4(position, 1.); y = p.y; gl_Position = projectionMatrix * viewMatrix * p; }', fragmentShader: 'varying float y; void main(){ gl_FragColor = vec4(y, 0., 0., 1.); }' });
  renderer.shadowMap.needsUpdate = false; renderer.setRenderTarget(rt); renderer.clear(); renderer.render(scene, cam); renderer.setRenderTarget(null); renderer.shadowMap.needsUpdate = shadows; scene.overrideMaterial.dispose(); scene.overrideMaterial = null; hide.forEach((o, i) => { o.visible = was[i]; });
  return { t: rt.texture, rt, area: new THREE.Vector4(a[0], b[2], w, h), low };
}
const TOP = `uniform sampler2D tTop; uniform vec4 area; uniform float low; float top(vec2 p){ vec2 q = vec2((p.x - area.x) / area.z, (area.y - p.y) / area.w); return q.x < 0. || q.y < 0. || q.x > 1. || q.y > 1. ? low : texture2D(tTop, q).r; }`;

export class Storm {
  constructor(scene, renderer, hide, sun, low, place) {
    this.level = 0; this.sun = sun; U.tCloud.value = cloudNoise(); const map = this.map = roofMap(scene, renderer, hide, place.area); this.day = 1; this.flash = 0;
    this.u = { cam: { value: new THREE.Vector3() }, travel: { value: new THREE.Vector3() }, vel: { value: new THREE.Vector3(0, -1, 0) }, px: { value: .001 }, tTop: { value: map.t }, area: { value: map.area }, low: { value: map.low }, box: { value: new THREE.Vector3(24, 13, 24) }, reach: { value: 15 }, fall: { value: 0 }, rain: U.rain, hazeCol: U.hazeCol, time: U.time };
    const drops = (n, corners, shader) => { const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(corners, 3)); g.setIndex([0, 1, 2, 1, 3, 2]); const off = new Float32Array(n * 4).map(() => Math.random()); g.setAttribute('off', new THREE.InstancedBufferAttribute(off, 4)); g.instanceCount = n; const m = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, ...shader })); m.frustumCulled = false; m.renderOrder = 6; m.visible = false; scene.add(m); return m; };
    // falling streaks, in a box that follows the camera
    this.streaks = drops(low ? 9000 : 26000, [-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], {
      vertexShader: `attribute vec4 off; uniform vec3 cam, travel, vel, box; uniform float fall, px; ${TOP} varying float a, x;
        void main(){ vec3 B = box; float f = .8 + .2 * floor(off.w * 3.); vec3 c = cam + vec3(0., 2., 0.), p = c + mod(off.xyz * B + travel * f - c, B) - B * .5;
          gl_Position = vec4(2., 2., 2., 1.); a = x = 0.; if (fract(off.w * 7.31) > fall || top(p.xz) > p.y) return;
          vec4 A = viewMatrix * vec4(p, 1.), E = viewMatrix * vec4(p - normalize(vel) * (.24 + .16 * f), 1.); float z = max(.05, -A.z), w = max(.0013, z * px); vec3 s = normalize(cross(E.xyz - A.xyz, A.xyz)); vec4 v = mix(A, E, position.y); v.xyz += s * position.x * w;
          a = min(1., .0013 / w * 1.6) * smoothstep(.35, 1.3, z) * (1. - smoothstep(B.x * .33, B.x * .5, length(p - cam))) * (1. - .5 * position.y); x = position.x; gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform vec3 hazeCol; varying float a, x; void main(){ gl_FragColor = vec4(hazeCol * 2.6, a * .42 * (1. - x * x)); }` });
    // little splashes where the rain lands, on the ground and on the roof
    this.splashes = drops(low ? 700 : 2600, [-1, 0, 0, 1, 0, 0, -1, 1, 0, 1, 1, 0], {
      vertexShader: `attribute vec4 off; uniform vec3 cam; uniform float rain, time, reach; ${TOP} varying vec2 q; varying float t, seed;
        void main(){ float c = time * 2.6 + off.w * 17., n = floor(c); t = c - n; seed = off.z; vec2 h = fract(sin(vec2(dot(off.xy + n * .013, vec2(127.1, 311.7)), dot(off.yz + n * .017, vec2(269.5, 183.3)))) * 43758.5453), p = cam.xz + (h - .5) * reach; q = position.xy;
          gl_Position = vec4(2., 2., 2., 1.); if (fract(off.w * 5.7) > rain) return; float y = top(p); vec4 v = viewMatrix * vec4(p.x, y + .004, p.y, 1.); float s = .02 + .025 * off.z; v.xyz += vec3(position.x * s, position.y * s * 1.2, .01); gl_Position = projectionMatrix * v; }`,
      fragmentShader: `uniform vec3 hazeCol; varying vec2 q; varying float t, seed; void main(){ float a = 0.; for (int i = 0; i < 4; i++) { float k = fract(seed * (7.3 + 5.1 * float(i))), m = fract(seed * (13.7 + 3.9 * float(i))); vec2 d = vec2((k * 2. - 1.) * .9 * t, (1.6 + 2.2 * m) * t * (1. - t)); a += (.4 + .6 * m) * smoothstep(.15, .02, length(q - d)); } a += .7 * smoothstep(.1, .0, abs(length(q * vec2(1., 3.5)) - t * .9)); gl_FragColor = vec4(hazeCol * 2.4, min(1., a) * (1. - t) * .42); }` });
  }
  // Into another place: its own roof map, and rain over a wider area while someone is indoors (`wide`), so it shows through far windows. `level`: the weather there.
  enter(scene, renderer, hide, place, level) { this.map.rt.dispose(); const m = this.map = roofMap(scene, renderer, hide, place.area), u = this.u; u.tTop.value = m.t; u.area.value = m.area; u.low.value = m.low; this.wide = true; scene.add(this.streaks, this.splashes); this.level = level; this.flash = 0; this.mist = place.mist ?? 1; }
  // `target`: how far along the storm should be. It follows smoothly, so nothing jumps.
  update(dt, target, camera, height) {
    this.level = target ? this.level + (target - this.level) * (1 - Math.exp(-dt * 1.5)) : 0; const s = this.level, dark = smooth(0, 1, s), gale = smooth(0, .9, s), rain = smooth(.28, .9, s);
    U.storm.value = s; U.twist.value = 2.8 * s ** 1.15; U.spin.value += dt * .035 * s; this.day = mix(1, .13, dark); U.dayLevel.value = this.day + this.flash * .26; U.sunLevel.value = 1 - smooth(.02, .4, s); this.sun.intensity = U.sunLevel.value + this.flash * .3; // lightning lights rooms through the windows too
    U.gale.value = gale; U.blow.value += dt * (.8 + 1.5 * gale); U.rain.value = rain; U.wet.value = U.wetness.value = smooth(.32, .68, s); U.haze.value = .02 * rain * (this.mist ?? 1); U.envLevel.value = mix(1, .3, dark) + this.flash * .35; this.u.fall.value = this.wide ? Math.min(1, rain * 2.6) : rain; U.hazeCol.value.setRGB(.6, .66, .69).multiplyScalar(mix(1, .5, dark) * (this.day + this.flash * .1));
    this.u.box.value.set(...(this.wide ? [46, 15, 46] : [24, 13, 24])); this.u.reach.value = this.wide ? 34 : 15; this.streaks.visible = this.splashes.visible = rain > .002; const v = this.u.vel.value.set(WIND[0] * 6.5 * gale, -9.5, WIND[1] * 6.5 * gale), t = this.u.travel.value.addScaledVector(v, dt); t.set(t.x % 120, t.y % 65, t.z % 120); // whole boxes, so the wrap is invisible
    this.u.cam.value.copy(camera.position); this.u.px.value = 1.3 * Math.tan(camera.fov * Math.PI / 360) / height;
  }
  // The eye settles for less light in a storm, so dark clouds stay dark on screen. Less so indoors, where there is work to do.
  dim(inside) { return 1 - (inside ? .25 : .52) * smooth(0, 1, this.level); }
}
