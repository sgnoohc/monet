// The green trail on the floor: arrows that flow from the suitcases to the car.
import { THREE, U } from './render.js';

export class Trail {
  constructor(scene, pts, wide = 1) { // wide: how much larger than for someone on foot
    const P = [], T = [], ix = [], W = .19 * wide; this.length = pts[pts.length - 1].d;
    pts.forEach((p, i) => { const a = pts[Math.max(0, i - 1)], b = pts[Math.min(pts.length - 1, i + 1)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l, y = Math.max(p.y, a.y, b.y) + .022; for (const s of [-1, 1]) { P.push(p.x + nx * W * s, y, p.z + nz * W * s); T.push(p.d, s); } if (i) { const o = i * 2; ix.push(o - 2, o - 1, o, o, o - 1, o + 1); } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3)); g.setAttribute('along', new THREE.Float32BufferAttribute(T, 2)); g.setIndex(ix);
    this.u = { time: U.time, ex: { value: 1 }, head: { value: 0 }, fade: { value: 0 }, end: { value: this.length } }; this.on = false;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ uniforms: this.u, defines: { WIDE: wide.toFixed(2) }, transparent: true, depthWrite: false, side: THREE.DoubleSide, toneMapped: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      vertexShader: 'attribute vec2 along; varying vec2 v; void main(){ v = along; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }',
      fragmentShader: `uniform float time, ex, head, fade, end; varying vec2 v; void main(){ float s = abs(v.y), k = fract(v.x * 1.55 / WIDE - time * 1.7 + s * .5), w = fwidth(v.x * 1.55 / WIDE) + .02, arrow = smoothstep(0., w, k) * smoothstep(.42 + w, .42, k) * smoothstep(1., .86, s);
        float a = max(arrow * .95, .2 * smoothstep(1., .5, s)) * smoothstep(head, head - .9, v.x) * smoothstep(0., .5, v.x) * smoothstep(end, end - .4, v.x) * fade; if (a < .004) discard; gl_FragColor = vec4(mix(vec3(.02, .42, .1), vec3(.06, .95, .24), arrow) / ex, a); }` }));
    this.mesh.visible = false; this.mesh.renderOrder = 2; scene.add(this.mesh);
  }
  show(on) { this.on = on; if (on) this.u.head.value = 0; }
  update(dt, exposure) { const u = this.u; u.fade.value = Math.max(0, Math.min(1, u.fade.value + (this.on ? dt * 4 : -dt * 2))); u.head.value = Math.min(this.length + 1, u.head.value + dt * 16); u.ex.value = Math.max(1e-3, exposure); this.mesh.visible = u.fade.value > 0; }
}
