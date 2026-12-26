// Lightning in the last half minute: when it strikes, the bolt in the sky, and how the flash fades.
// Never more than two flashes in a second; people who ask their system for less motion get one soft glow instead.
import { THREE, U, SKYFN } from './render.js';

const R = (a, b) => a + Math.random() * (b - a), mix = (a, b, t) => a + (b - a) * t;
export class Lightning {
  constructor(scene, calm) {
    this.calm = calm; this.t = 9; this.wait = .4; this.power = 0; this.flash = 0; this.count = 0;
    this.u = { ...U, ex: { value: 1 }, glow: { value: 0 } };
    this.mesh = new THREE.Mesh(new THREE.BufferGeometry(), new THREE.ShaderMaterial({ uniforms: this.u, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, toneMapped: false,
      vertexShader: 'attribute vec2 k; varying vec2 v; varying vec3 d; void main(){ v = k; vec4 w = modelMatrix * vec4(position, 1.); d = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: `${SKYFN} uniform float ex, glow; varying vec2 v; varying vec3 d; void main(){ float s = v.x * v.x, a = exp(-s * 34.) * 9. + exp(-s * 4.) * .42 * smoothstep(1., .7, abs(v.x)); gl_FragColor = vec4(vec3(.74, .84, 1.) * a * v.y * glow * openSky(normalize(d)) / ex, 1.); }` }));
    this.mesh.frustumCulled = false; this.mesh.visible = false; this.mesh.renderOrder = 1; scene.add(this.mesh);
  }
  // near: 0 far away to 1 close by. Returns { distance, side } (metres, -1 left to 1 right) at the moment it strikes.
  update(dt, near, camera, exposure) {
    this.t += dt; let hit = null; if (near) { this.wait -= dt; if (this.wait <= 0) hit = this.strike(near, camera); } else this.wait = .4;
    const t = this.t, k = this.calm ? Math.min(1, t / .15) * Math.exp(-Math.max(0, t - .15) / .4) * .3 : Math.min(1, .8 * Math.exp(-t / .06) + (t > .14 ? .75 * Math.exp(-(t - .14) / .08) : 0) + .22 * Math.exp(-t / .3));
    this.flash = t > 2 ? 0 : k * this.power; U.bolt.value.w = this.flash * .34; this.mesh.visible = this.flash > .012; this.u.glow.value = Math.min(1.2, this.flash * 1.5); this.u.ex.value = Math.max(1e-3, exposure); return hit;
  }
  strike(near, camera) {
    this.t = 0; this.count++; this.wait = mix(R(3.6, 6.4), R(2.8, 4.8), near); const D = mix(620, 260, near) * R(.85, 1.15), look = Math.atan2(-camera.matrixWorld.elements[8], -camera.matrixWorld.elements[10]);
    const a = Math.random() < .7 ? look + R(-.55, .55) : R(-Math.PI, Math.PI), c = camera.position, foot = new THREE.Vector3(c.x + Math.sin(a) * D, -4, c.z + Math.cos(a) * D), top = foot.clone().add(new THREE.Vector3(R(-.16, .16) * D, D * R(.55, .7), R(-.16, .16) * D));
    this.power = this.calm ? .8 : Math.min(1.15, .55 + 170 / D); U.bolt.value.set(...top.clone().lerp(foot, .35).sub(c).normalize(), 0); this.mesh.geometry.dispose(); this.mesh.geometry = this.shape(top, foot, c, D); return { distance: D, side: Math.sin(look - a) };
  }
  shape(top, foot, eye, D) { // a jagged line, split again and again, with branches that reach down and die out
    const P = [], K = [], ix = [], jag = (a, b, n, f) => { let l = [a, b]; for (let i = 0; i < n; i++) { const o = [l[0]]; for (let j = 1; j < l.length; j++) { const p = l[j - 1], q = l[j], s = p.distanceTo(q) * f; o.push(p.clone().lerp(q, R(.4, .6)).add(new THREE.Vector3(R(-s, s), R(-s, s) * .35, R(-s, s))), q); } l = o; } return l; };
    const line = (l, w, b0, b1) => { const base = P.length / 3; l.forEach((p, i) => { const q = l[Math.max(0, i - 1)], r = l[Math.min(l.length - 1, i + 1)], s = r.clone().sub(q).cross(p.clone().sub(eye)).normalize().multiplyScalar(w * D * .013), t = i / (l.length - 1); for (const e of [-1, 1]) { P.push(p.x + s.x * e, p.y + s.y * e, p.z + s.z * e); K.push(e, mix(b0, b1, t)); } if (i) { const o = base + i * 2; ix.push(o - 2, o - 1, o, o, o - 1, o + 1); } }); };
    const main = jag(top, foot, 7, .17); line(main, 1, 1, 1); const down = foot.clone().sub(top);
    for (let i = 0, n = 5 + Math.floor(R(0, 4)); i < n; i++) { const at = Math.floor(R(.08, .75) * main.length), p = main[at], len = R(.14, .36), q = p.clone().addScaledVector(down, len).add(new THREE.Vector3(R(-1, 1), 0, R(-1, 1)).normalize().multiplyScalar(D * len * R(.25, .6))), l = jag(p, q, 5, .19), b = R(.25, .5); line(l, .75, b, .03); if (Math.random() < .6) { const m = l[Math.floor(l.length * R(.3, .6))]; line(jag(m, m.clone().addScaledVector(down, len * .4).add(new THREE.Vector3(R(-1, 1), 0, R(-1, 1)).multiplyScalar(D * .06)), 4, .2), .6, b * .5, .02); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('k', new THREE.Float32BufferAttribute(K, 2)); g.setIndex(ix); return g;
  }
}
