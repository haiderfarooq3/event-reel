// event-reel effects: x-ray / ghost materials, glow rings, airflow lines, and particle effects
// (fire, smoke, sparks, bursts, venting gas). All particles are computed from time with seeded randomness (no simulation state).
import * as THREE from 'three';
import { mat, glow, geo, mesh, RNG, clamp, lerp, EASE, v3, DEG } from './core.js';

// ---------- x-ray ----------
export function ghostMaterial({ color = '#cfe8ff', fill = 0.05, rim = 1.15, power = 2.2, opacity = 1 } = {}) {
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { col: { value: new THREE.Color(color) }, fill: { value: fill }, rim: { value: rim }, pw: { value: power }, op: { value: opacity } },
    vertexShader: `varying vec3 vN; varying vec3 vV; void main(){ vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform vec3 col; uniform float fill, rim, pw, op; varying vec3 vN; varying vec3 vV; void main(){ float f = pow(1.0 - abs(dot(normalize(vN), normalize(vV))), pw); float a = (fill + f*rim)*op; gl_FragColor = vec4(col*a, a); }` });
  m.userData.ghost = true; return m;
}
// xray(obj, { color, fill, rim, edges, keep: [objects that stay solid], glow: [[object, colour, strength]] })
export function xray(S, obj, o = {}) {
  const root = obj.group || obj.root || obj, keep = new Set();
  for (const k of o.keep || []) (k.group || k.root || k).traverse((c) => keep.add(c));
  const gm = ghostMaterial(o), lineMat = new THREE.LineBasicMaterial({ color: new THREE.Color(o.edgeColor || o.color || '#cfe8ff'), transparent: true, opacity: o.edgeOpacity ?? 0.22, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  const meshes = []; root.traverse((c) => { if (c.isMesh && !keep.has(c) && !(c.material && c.material.userData && c.material.userData.ghost)) meshes.push(c); });
  for (const c of meshes) {
    if (c.material && (c.material.blending === THREE.AdditiveBlending)) { continue; }
    c.material = gm; c.castShadow = false; c.receiveShadow = false;
    if (o.edges !== false && c.geometry && c.geometry.attributes.position.count < 30000) { const e = new THREE.LineSegments(new THREE.EdgesGeometry(c.geometry, o.edgeAngle ?? 28), lineMat); c.add(e); }
  }
  for (const [part, col, k] of o.glow || []) glowPart(S, part, col, k);
  return root;
}
// make a part glow (emissive, picked up by bloom): glowPart(obj, colour, strength, { pulse })
export function glowPart(S, part, color = '#ff8a2a', k = 2.5, o = {}) {
  const m = glow(color, k, { opacity: o.opacity }); const r = part.group || part.root || part;
  r.traverse((c) => { if (c.isMesh) c.material = m; });
  if (o.pulse) S.every((t) => { const s = 0.7 + 0.3 * Math.sin((S.t0 + t) * o.pulse); m.color.set(color).multiplyScalar(k * s); });
  return m;
}

// ---------- glow ring: ring({ at, radius, tube, color, axis: 'y'|'z'|'x', from, grow: { at, to, dur }, pulse }) ----------
export function ring(S, o = {}) {
  const g = new THREE.Group(); g.position.set(...(o.at || [0, 0, 0]));
  const r = o.radius ?? 1, tube = o.tube ?? r * 0.06, col = o.color || '#ff8a2a';
  const core = mesh(new THREE.TorusGeometry(r, tube, 12, 96), glow(col, o.strength ?? 3.2, { additive: true, opacity: 1 }), { cast: false, receive: false });
  const halo = mesh(new THREE.TorusGeometry(r, tube * 3.5, 12, 96), glow(col, 0.9, { additive: true, opacity: 0.35 }), { cast: false, receive: false });
  g.add(core, halo);
  if (o.axis === 'y' || !o.axis) g.rotation.x = Math.PI / 2; else if (o.axis === 'x') g.rotation.y = Math.PI / 2;
  if (o.rot) g.rotation.set(...o.rot.map((d) => d * DEG));
  (o.parent || S.scene).add(g);
  const t0 = S.T(o.from, 0);
  S.every((t) => {
    const k = clamp((t - t0) / 0.25); g.visible = t >= t0; g.scale.setScalar(EASE.out(k));
    if (o.grow) { const gk = EASE.out(clamp((t - S.T(o.grow.at, t0)) / (o.grow.dur ?? 1.2))); g.scale.setScalar(lerp(1, o.grow.to ?? 3, gk)); core.material.opacity = halo.material.opacity = 1 - gk * 0.9; }
    if (o.pulse) { const p = 0.75 + 0.25 * Math.sin((S.t0 + t) * o.pulse); core.material.color.set(col).multiplyScalar((o.strength ?? 3.2) * p); }
  });
  return g;
}

// ---------- airflow lines: airflow({ lines: [[[x,y,z],...], ...] | from/to/count/spread, color, speed, radius, dash, from: word }) ----------
export function airflow(S, o = {}) {
  const R = RNG('air', S.key, o.seed ?? 0), g = new THREE.Group(); (o.parent || S.scene).add(g);
  let lines = o.lines;
  if (!lines) { // generate a bundle that bends around a body: straight lines from `from` to `to` with spread and a bulge
    const a = v3(o.from || [0, 0, 20]), b = v3(o.to || [0, 0, -20]), n = o.count ?? 18, sp = o.spread ?? [6, 2], bul = v3(o.bulge || [0, 0, 0]);
    lines = []; for (let i = 0; i < n; i++) { const off = new THREE.Vector3(R.r(-1, 1) * sp[0], R.r(-1, 1) * sp[1], 0); const pts = []; for (let k = 0; k <= 12; k++) { const u = k / 12, p = a.clone().lerp(b, u).add(off); p.addScaledVector(bul, Math.sin(u * Math.PI) * (1 - Math.abs(off.x) / (sp[0] + 1e-3) * 0.5)); pts.push(p.toArray()); } lines.push(pts); }
  }
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, side: THREE.DoubleSide,
    uniforms: { time: { value: 0 }, col: { value: new THREE.Color(o.color || '#ffb36b') }, dash: { value: o.dash ?? 3.0 }, k: { value: 0 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform float time, dash, k; uniform vec3 col; varying vec2 vUv; void main(){ float s = fract(vUv.x*dash - time); float a = smoothstep(0.0, 0.15, s)*smoothstep(1.0, 0.55, s); a *= smoothstep(0.0,0.08,vUv.x)*smoothstep(1.0,0.9,vUv.x); a *= k; gl_FragColor = vec4(col*a*2.2, a); }` });
  lines.forEach((pts, i) => { const c = new THREE.CatmullRomCurve3(pts.map(v3)); const tg = new THREE.TubeGeometry(c, 64, o.radius ?? 0.06, 5, false); const me = new THREE.Mesh(tg, m); g.add(me); });
  const t0 = S.T(o.at, 0), sp = o.speed ?? 1.2;
  S.every((t) => { m.uniforms.time.value = (S.t0 + t) * sp + 0; m.uniforms.k.value = clamp((t - t0) / 0.4) * (o.until != null ? clamp((S.T(o.until) - t) / 0.3) : 1); });
  return g;
}

// ---------- particles (deterministic): each particle i has a birth time, a start, a velocity, sizes and a colour ----------
function softSprite() {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d'); const gr = x.createRadialGradient(32, 32, 0, 32, 32, 32); gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.55)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); x.fillStyle = gr; x.fillRect(0, 0, 64, 64);
  const t = new THREE.CanvasTexture(c); return t;
}
let SPRITE = null;
export function particles(S, o) {
  const n = o.count ?? 200, R = RNG('pt', S.key, o.seed ?? 'p'), P = [];
  for (let i = 0; i < n; i++) P.push(o.spawn(i, R));
  const pos = new Float32Array(n * 3), col = new Float32Array(n * 3), size = new Float32Array(n), alpha = new Float32Array(n);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setAttribute('size', new THREE.BufferAttribute(size, 1)); g.setAttribute('alpha', new THREE.BufferAttribute(alpha, 1));
  SPRITE = SPRITE || softSprite();
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: o.additive ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !o.additive && !!S.scene.fog,
    uniforms: { map: { value: SPRITE }, scale: { value: S.H * 0.5 }, gain: { value: o.gain ?? 1 }, fogColor: { value: new THREE.Color() }, fogNear: { value: 1 }, fogFar: { value: 1000 } },
    vertexShader: `attribute float size; attribute float alpha; attribute vec3 color; varying float vA; varying vec3 vC; uniform float scale; void main(){ vC = color; vec4 mv = modelViewMatrix*vec4(position,1.0); float dz = -mv.z; vA = alpha * smoothstep(0.6, 3.0, dz); gl_PointSize = min(size * scale / max(0.1, dz), 140.0); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform sampler2D map; uniform float gain; varying float vA; varying vec3 vC; void main(){ vec4 s = texture2D(map, gl_PointCoord); float a = s.a*vA; if (a < 0.003) discard; gl_FragColor = vec4(vC*gain, a); }` });
  m.userData.keep = false;
  const pts = new THREE.Points(g, m); pts.frustumCulled = false; (o.parent || S.scene).add(pts);
  const tmp = new THREE.Color();
  S.every((t) => {
    for (let i = 0; i < n; i++) {
      const p = P[i], age = t - p.birth;
      if (age < 0 || age > p.life) { alpha[i] = 0; size[i] = 0; continue; }
      const k = age / p.life, drag = p.drag ?? 0;
      const f = drag ? (1 - Math.exp(-drag * age)) / drag : age;
      pos[i * 3] = p.p[0] + p.v[0] * f + (p.g ? p.g[0] : 0) * age * age * 0.5;
      pos[i * 3 + 1] = p.p[1] + p.v[1] * f + (p.g ? p.g[1] : 0) * age * age * 0.5;
      pos[i * 3 + 2] = p.p[2] + p.v[2] * f + (p.g ? p.g[2] : 0) * age * age * 0.5;
      size[i] = lerp(p.s0, p.s1, Math.pow(k, 0.6));
      alpha[i] = p.a * Math.min(1, k * (p.fadeIn ?? 8)) * Math.pow(1 - k, p.fadeOut ?? 1.5);
      tmp.set(p.c0 || '#ffffff'); if (p.c1) tmp.lerp(new THREE.Color(p.c1), k); col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
    }
    g.attributes.position.needsUpdate = g.attributes.size.needsUpdate = g.attributes.alpha.needsUpdate = g.attributes.color.needsUpdate = true;
  });
  return pts;
}
// fire({ at, size, from, until, dir, parent }): a flickering additive flame cluster with a warm point light
export function fire(S, o = {}) {
  const at = o.at || [0, 0, 0], sz = o.size ?? 1, t0 = S.T(o.from, 0), t1 = o.until != null ? S.T(o.until) : S.dur + 1, dir = o.dir || [0, 1, 0];
  const pts = particles(S, { count: o.count ?? 160, seed: 'fire' + (o.seed ?? ''), additive: true, gain: 1.6, parent: o.parent, spawn: (i, R) => ({ birth: t0 + R.f() * (t1 - t0 + 1) - 0.6, life: R.r(0.35, 0.8), p: [at[0] + R.r(-0.4, 0.4) * sz, at[1] + R.r(-0.3, 0.3) * sz, at[2] + R.r(-0.4, 0.4) * sz], v: [dir[0] * R.r(1, 3) * sz + R.r(-0.5, 0.5) * sz, dir[1] * R.r(1.5, 4) * sz, dir[2] * R.r(1, 3) * sz + R.r(-0.5, 0.5) * sz], s0: R.r(0.8, 1.6) * sz, s1: R.r(0.2, 0.6) * sz, a: R.r(0.5, 0.9), c0: '#fff3c4', c1: '#ff5a1f', fadeIn: 12 }) });
  if (o.light !== false) { const L = new THREE.PointLight('#ff8a3a', 0, 30 * sz, 1.6); L.position.set(...at); (o.parent || S.scene).add(L); S.every((t) => { L.intensity = t >= t0 && t < t1 ? (o.lightI ?? 60) * sz * (0.8 + 0.2 * Math.sin((S.t0 + t) * 31) * Math.sin((S.t0 + t) * 13)) : 0; }); }
  return pts;
}
// smoke({ at, area, rise, size, color, count, from, until, wind, dark })
export function smoke(S, o = {}) {
  const at = o.at || [0, 0, 0], sz = o.size ?? 2, t0 = S.T(o.from, 0), t1 = o.until != null ? S.T(o.until) : S.dur + 1, area = o.area ?? 1, wind = o.wind || [0.6, 0, 0], rise = o.rise ?? 1.5;
  const c0 = o.color || (o.dark ? '#3b3a39' : '#e9e6e1'), c1 = o.color1 || (o.dark ? '#6b6865' : '#c9c6c1');
  return particles(S, { count: o.count ?? 140, seed: 'smoke' + (o.seed ?? ''), parent: o.parent, spawn: (i, R) => ({ birth: t0 + (i / (o.count ?? 140)) * (t1 - t0 + (o.pre ?? 3)) - (o.pre ?? 3), life: R.r(2.5, 5) * (o.lifeK ?? 1), p: [at[0] + R.r(-1, 1) * area, at[1] + R.r(-0.3, 0.3) * area, at[2] + R.r(-1, 1) * area], v: [wind[0] + R.r(-0.4, 0.4) * sz, rise * R.r(0.6, 1.3), wind[2] + R.r(-0.4, 0.4) * sz], drag: 0.25, s0: sz * R.r(0.6, 1), s1: sz * R.r(2.2, 3.6), a: R.r(0.35, 0.7) * (o.opacity ?? 1), c0, c1, fadeIn: 4, fadeOut: 1.2 }) });
}
// sparks({ at, count, speed, from, life, gravity, color })
export function sparks(S, o = {}) {
  const at = o.at || [0, 0, 0], t0 = S.T(o.from, 0), sp = o.speed ?? 8, gr = o.gravity ?? -9.8;
  return particles(S, { count: o.count ?? 120, seed: 'spark' + (o.seed ?? ''), additive: true, gain: 2.2, parent: o.parent, spawn: (i, R) => { const d = new THREE.Vector3(R.r(-1, 1), R.r(-0.2, 1), R.r(-1, 1)).normalize().multiplyScalar(sp * R.r(0.4, 1.2)); if (o.dir) d.add(v3(o.dir).multiplyScalar(sp * 0.6)); return { birth: t0 + R.f() * (o.spread ?? 0.4), life: R.r(0.4, 1.2) * (o.life ?? 1), p: [...at], v: d.toArray(), g: [0, gr, 0], drag: 0.6, s0: R.r(0.08, 0.2) * (o.size ?? 1), s1: 0.02, a: 1, c0: '#fff6d0', c1: o.color || '#ff7a1a', fadeIn: 30, fadeOut: 1 }; } });
}
// burst({ at, from, size, color }): a flash sphere, a shock ring, debris sparks and a smoke puff
export function burst(S, o = {}) {
  const at = o.at || [0, 0, 0], t0 = S.T(o.from, 0), sz = o.size ?? 2, col = o.color || '#ffb35a';
  const ball = mesh(geo.sphere(1, 32, 16), glow(col, 4, { additive: true, opacity: 1 }), { cast: false, receive: false }); ball.position.set(...at); (o.parent || S.scene).add(ball);
  const L = new THREE.PointLight(col, 0, 60 * sz, 1.5); L.position.set(...at); (o.parent || S.scene).add(L);
  S.every((t) => { const k = (t - t0) / (o.dur ?? 0.9); ball.visible = k >= 0 && k < 1; if (ball.visible) { ball.scale.setScalar(sz * (0.3 + 2.2 * EASE.out(k))); ball.material.opacity = Math.pow(1 - k, 2); } L.intensity = k >= 0 && k < 1.5 ? 400 * sz * Math.pow(Math.max(0, 1 - k / 1.5), 2) : 0; });
  sparks(S, { at, from: o.from, count: o.sparks ?? 140, speed: 10 * sz, gravity: o.gravity ?? -2, parent: o.parent, seed: 'b' });
  if (o.smoke !== false) smoke(S, { at, from: t0, until: t0 + 0.6, size: sz * 1.2, area: sz * 0.4, rise: 0.4, count: 50, dark: o.dark ?? true, pre: 0, parent: o.parent, wind: o.wind || [0, 0, 0], seed: 'b' });
  return ball;
}
// vent({ at, dir, from, spread, rate, size }): gas streaming out into space (glittering, spreading, fading)
export function vent(S, o = {}) {
  const at = o.at || [0, 0, 0], d = v3(o.dir || [1, 0, 0]).normalize(), t0 = S.T(o.from, 0), sp = o.speed ?? 6;
  return particles(S, { count: o.count ?? 420, seed: 'vent' + (o.seed ?? ''), additive: true, gain: 1.4, parent: o.parent, spawn: (i, R) => { const v = d.clone().multiplyScalar(sp * R.r(0.5, 1.4)).add(new THREE.Vector3(R.r(-1, 1), R.r(-1, 1), R.r(-1, 1)).multiplyScalar(sp * (o.spread ?? 0.35))); return { birth: t0 + (i / (o.count ?? 420)) * (o.window ?? S.dur + 3) - (o.pre ?? 0), life: R.r(1.2, 3.2), p: [at[0] + R.r(-0.2, 0.2), at[1] + R.r(-0.2, 0.2), at[2] + R.r(-0.2, 0.2)], v: v.toArray(), drag: 0.05, s0: R.r(0.05, 0.15) * (o.size ?? 1), s1: R.r(0.4, 1.2) * (o.size ?? 1), a: R.r(0.25, 0.7), c0: '#ffffff', c1: o.color || '#9fc8ff', fadeIn: 10, fadeOut: 1.4 }; } });
}
