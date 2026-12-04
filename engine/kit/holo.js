// event-reel hologram: any model as glowing edges with a faint fill (teal by default, gold for "the one that made it"),
// a fading grid floor, and traced paths that draw themselves (trajectories, what-if paths) with a bright head.
import * as THREE from 'three';
import { glow, geo, mesh, clamp, EASE, v3 } from './core.js';

// holo(obj, { color, strength, fill, fillOpacity, edgeAngle, pulse })
export function holo(S, obj, o = {}) {
  const root = obj.group || obj.root || obj, col = new THREE.Color(o.color || '#46e0d6');
  const lm = new THREE.LineBasicMaterial({ color: col.clone().multiplyScalar(o.strength ?? 1.8), transparent: true, opacity: o.opacity ?? 0.9, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { col: { value: col }, k: { value: o.fill ?? 0.08 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 col; uniform float k; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.0); float a = k + f*0.45; gl_FragColor = vec4(col*a, a); }` });
  const list = []; root.traverse((c) => { if (c.isMesh) list.push(c); });
  for (const c of list) { c.material = fm; c.castShadow = c.receiveShadow = false; if (c.geometry.attributes.position.count < 40000) c.add(new THREE.LineSegments(new THREE.EdgesGeometry(c.geometry, o.edgeAngle ?? 30), lm)); }
  if (o.pulse) S.every((t) => { lm.opacity = (o.opacity ?? 0.9) * (0.8 + 0.2 * Math.sin((S.t0 + t) * o.pulse)); });
  return { root, lines: lm, fill: fm };
}
// grid({ size, step, color, y, fade })
export function grid(S, o = {}) {
  const size = o.size ?? 400, col = new THREE.Color(o.color || '#1f8f96');
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending,
    uniforms: { col: { value: col }, step: { value: o.step ?? 10 }, fade: { value: o.fade ?? size * 0.45 } },
    vertexShader: `varying vec3 vW; void main(){ vec4 w = modelMatrix*vec4(position,1.0); vW = w.xyz; gl_Position = projectionMatrix*viewMatrix*w; }`,
    fragmentShader: `uniform vec3 col; uniform float step, fade; varying vec3 vW; void main(){ vec2 c = vW.xz/step; vec2 g = abs(fract(c-0.5)-0.5)/fwidth(c); float l = 1.0 - min(min(g.x,g.y),1.0); float d = length(vW.xz); float a = l * smoothstep(fade, fade*0.2, d) * 0.6; gl_FragColor = vec4(col*a, a); }` });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m); p.rotation.x = -Math.PI / 2; p.position.y = o.y ?? 0; (o.parent || S.scene).add(p); return p;
}
// trace({ path: [[x,y,z]...], color, width, from, to, head, dashed, ghost (show the whole path faintly), closed })
export function trace(S, o = {}) {
  const curve = new THREE.CatmullRomCurve3(o.path.map(v3), !!o.closed, 'centripetal'), w = o.width ?? 0.08, col = new THREE.Color(o.color || '#ffd34d');
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false,
    uniforms: { k: { value: 0 }, col: { value: col }, dash: { value: o.dashed ? (o.dashes ?? 60) : 0 }, ghost: { value: o.ghost ?? 0.0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform float k, dash, ghost; uniform vec3 col; varying vec2 vUv; void main(){ float on = step(vUv.x, k); float a = mix(ghost, 1.0, on); if (dash > 0.0) a *= step(0.4, fract(vUv.x*dash)); float tail = on * smoothstep(k - 0.25, k, vUv.x); if (a < 0.01) discard; gl_FragColor = vec4(col*(1.4 + tail*1.8)*a, a); }` });
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, o.segments ?? 400, w, 8, !!o.closed), m); tube.frustumCulled = false; (o.parent || S.scene).add(tube);
  let head = null; if (o.head !== false) { head = mesh(geo.sphere(w * 3, 16, 10), glow(o.headColor || o.color || '#ffd34d', 4), { cast: false }); (o.parent || S.scene).add(head); }
  const t0 = S.T(o.from, 0), t1 = S.T(o.to, S.dur), e = EASE[o.ease || 'inOut'];
  const api = { tube, curve, head, k: 0, point: (u) => curve.getPointAt(clamp(u)), headPos: () => curve.getPointAt(clamp(api.k, 0, 1)) };
  S.every((t) => { const k = o.static ? 1 : e(clamp((t - t0) / Math.max(1e-3, t1 - t0))); api.k = k; m.uniforms.k.value = k; if (head) { head.visible = k > 0.001 && (o.headAfter !== false || k < 1); head.position.copy(curve.getPointAt(clamp(k, 0, 1))); } });
  return api;
}

// globe({ at, radius, color, lat: 12, lon: 24, fill }) a lat/long wireframe sphere (planets in hologram scenes)
export function globe(S, o = {}) {
  const r = o.radius ?? 5, col = new THREE.Color(o.color || '#46e0d6'), pos = [], nLat = o.lat ?? 12, nLon = o.lon ?? 24, seg = 72;
  for (let i = 1; i < nLat; i++) { const ph = (i / nLat) * Math.PI, y = Math.cos(ph) * r, rr = Math.sin(ph) * r; for (let k = 0; k < seg; k++) { const a = (k / seg) * Math.PI * 2, b = ((k + 1) / seg) * Math.PI * 2; pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr, Math.cos(b) * rr, y, Math.sin(b) * rr); } }
  for (let j = 0; j < nLon; j++) { const th = (j / nLon) * Math.PI * 2; for (let k = 0; k < seg / 2; k++) { const p1 = (k / (seg / 2)) * Math.PI, p2 = ((k + 1) / (seg / 2)) * Math.PI; pos.push(Math.sin(p1) * Math.cos(th) * r, Math.cos(p1) * r, Math.sin(p1) * Math.sin(th) * r, Math.sin(p2) * Math.cos(th) * r, Math.cos(p2) * r, Math.sin(p2) * Math.sin(th) * r); } }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const grp = new THREE.Group(); grp.position.set(...(o.at || [0, 0, 0]));
  grp.add(new THREE.LineSegments(g, new THREE.LineBasicMaterial({ color: col.clone().multiplyScalar(o.strength ?? 1.5), transparent: true, opacity: o.opacity ?? 0.55, depthWrite: false, blending: THREE.AdditiveBlending, fog: false })));
  const fm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { col: { value: col }, k: { value: o.fill ?? 0.06 } },
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 col; uniform float k; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), 2.5); float a = k + f*0.7; gl_FragColor = vec4(col*a, a); }` });
  grp.add(new THREE.Mesh(new THREE.SphereGeometry(r * 0.995, 48, 32), fm));
  (o.parent || S.scene).add(grp);
  if (o.spin) S.every((t) => { grp.rotation.y = t * o.spin * Math.PI / 180; });
  return grp;
}
