// event-reel looks: sky domes, studio backdrops, light rigs, fog and grounds.
// S.look(name, overrides) picks one per shot. Names: day, haze, sunset, dusk, night, studio, space, holo, interior, overcast.
import * as THREE from 'three';
import { mat, flat, canvasTex, RNG, css, clamp } from './core.js';

const LOOKS = {
  day:      { top: '#4f86d1', horizon: '#dce6ee', bottom: '#b9c3c4', sun: [0.55, 0.62, 0.35], sunColor: '#fff4e2', sunI: 3.0, hemi: ['#d7e7ff', '#8c7d63', 0.9], fog: ['#d6dfe6', 60, 900], exposure: 1.0, env: 0.55, halo: 0.35 },
  haze:     { top: '#6e98cf', horizon: '#ece6da', bottom: '#cbbfa8', sun: [0.45, 0.55, 0.45], sunColor: '#fff0d8', sunI: 3.2, hemi: ['#e2ecff', '#9c8a6b', 0.95], fog: ['#e4ded2', 40, 620], exposure: 1.02, env: 0.55, halo: 0.45 },
  overcast: { top: '#8c9aa8', horizon: '#d5d9dc', bottom: '#a7aaa5', sun: [0.3, 0.8, 0.3], sunColor: '#f2f4f6', sunI: 1.4, hemi: ['#e8eef4', '#7d7d78', 1.5], fog: ['#c9ced2', 30, 500], exposure: 1.05, env: 0.7, halo: 0.0 },
  sunset:   { top: '#22325e', horizon: '#ffad66', bottom: '#5a3a35', sun: [-0.75, 0.09, -0.65], sunColor: '#ffb36e', sunI: 3.4, hemi: ['#8ba2d8', '#5c3b2c', 0.65], fog: ['#e8a476', 50, 760], exposure: 1.0, env: 0.4, halo: 1.0, sunSize: 0.035 },
  dusk:     { top: '#111d3d', horizon: '#c47a63', bottom: '#2b2230', sun: [-0.8, 0.03, -0.6], sunColor: '#ff9a6b', sunI: 1.3, hemi: ['#4c5f99', '#2a2026', 0.6], fog: ['#6f5566', 40, 600], exposure: 1.05, env: 0.3, halo: 0.7, sunSize: 0.03 },
  night:    { top: '#040814', horizon: '#18233d', bottom: '#05070c', sun: [0.3, 0.7, 0.4], sunColor: '#a9bde6', sunI: 0.5, hemi: ['#30406b', '#0b0d12', 0.5], fog: ['#121a2c', 30, 420], exposure: 1.15, env: 0.18, halo: 0.0 },
  studio:   { top: '#1e5aa8', horizon: '#103566', bottom: '#050d1f', sun: [0.45, 0.75, 0.55], sunColor: '#ffffff', sunI: 2.4, hemi: ['#b9d2ff', '#0b1a33', 0.75], fog: null, exposure: 1.0, env: 0.75, halo: 0.0, studio: true, rim: '#7fb4ff' },
  space:    { top: '#000000', horizon: '#000000', bottom: '#000000', sun: [0.8, 0.25, 0.55], sunColor: '#fff8ee', sunI: 4.2, hemi: ['#28344a', '#000000', 0.06], fog: null, exposure: 1.0, env: 0.12, halo: 0.0, space: true },
  holo:     { top: '#020a12', horizon: '#06202a', bottom: '#010409', sun: [0.4, 0.8, 0.4], sunColor: '#bff6ff', sunI: 0.6, hemi: ['#2f6f80', '#020409', 0.4], fog: ['#03121a', 30, 260], exposure: 1.0, env: 0.1, halo: 0.0 },
  interior: { top: '#d9cbb3', horizon: '#c9b79b', bottom: '#5e5244', sun: [0.4, 0.7, 0.2], sunColor: '#ffe7c2', sunI: 1.6, hemi: ['#fff1dc', '#5a4a3a', 1.0], fog: null, exposure: 1.0, env: 0.8, halo: 0.0 },
};
export const LOOK_NAMES = Object.keys(LOOKS);

// a gradient sky dome that follows the camera: zenith, horizon and ground colours, a sun disc and a soft halo around it
function skyDome(L) {
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color(L.top) }, hor: { value: new THREE.Color(L.horizon) }, bot: { value: new THREE.Color(L.bottom) }, sunDir: { value: new THREE.Vector3(...L.sun).normalize() }, sunCol: { value: new THREE.Color(L.sunColor) }, sunSize: { value: L.sunSize ?? 0.02 }, halo: { value: L.halo ?? 0 }, studio: { value: L.studio ? 1 : 0 }, glowAt: { value: new THREE.Vector2(0.5, 0.42) } },
    vertexShader: `varying vec3 vDir; varying vec4 vClip; void main(){ vDir = normalize(position); vec4 p = projectionMatrix * modelViewMatrix * vec4(position,1.0); vClip = p; gl_Position = p; }`,
    fragmentShader: `uniform vec3 top, hor, bot, sunCol, sunDir; uniform float sunSize, halo, studio; varying vec3 vDir; varying vec4 vClip;
      void main(){
        vec3 d = normalize(vDir); float y = d.y;
        vec3 c = y > 0.0 ? mix(hor, top, pow(clamp(y, 0.0, 1.0), 0.55)) : mix(hor, bot, pow(clamp(-y * 2.2, 0.0, 1.0), 0.7));
        if (studio > 0.5) { // studio: gradient in screen space plus a soft pool of light behind the subject
          vec2 s = vClip.xy / vClip.w; float k = clamp(s.y * 0.5 + 0.5, 0.0, 1.0);
          c = mix(bot, mix(hor, top, smoothstep(0.35, 1.0, k)), smoothstep(0.0, 0.55, k));
          float r = length(vec2(s.x * 0.8, s.y - 0.15)); c += hor * 0.55 * exp(-r * r * 2.2);
        } else {
          float sd = max(dot(d, normalize(sunDir)), 0.0);
          c += sunCol * (smoothstep(1.0 - sunSize * 0.12, 1.0 - sunSize * 0.08, sd) * 6.0 + pow(sd, 90.0) * 0.8 * halo + pow(sd, 8.0) * 0.28 * halo);
        }
        gl_FragColor = vec4(c, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 24), m);
  dome.scale.setScalar(4000); dome.renderOrder = -10; dome.frustumCulled = false;
  return dome;
}

// stars: a seeded point field on a big sphere (space and night looks)
export function stars(S, { count = 2600, size = 1.6, seed = 'stars', opacity = 1 } = {}) {
  const R = RNG(seed), pos = new Float32Array(count * 3), col = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) {
    const u = R.f() * 2 - 1, a = R.f() * Math.PI * 2, r = Math.sqrt(1 - u * u);
    pos.set([Math.cos(a) * r * 3000, u * 3000, Math.sin(a) * r * 3000], i * 3);
    const b = Math.pow(R.f(), 3.2) * 0.9 + 0.1, warm = R.f();
    col.set([b * (warm > 0.8 ? 1 : 0.85), b * 0.9, b * (warm < 0.2 ? 1 : 0.8)], i * 3);
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.PointsMaterial({ size, sizeAttenuation: false, vertexColors: true, transparent: true, opacity, depthWrite: false, fog: false });
  const p = new THREE.Points(g, m); p.frustumCulled = false; p.renderOrder = -9;
  S.scene.add(p); S.late(() => p.position.copy(S.camera.position));
  return p;
}

export function setLook(S, name = 'day', o = {}) {
  const L = { ...(LOOKS[name] || LOOKS.day), ...o };
  const scene = S.scene;
  S.lookName = name; S.lookSpec = L;
  if (L.space || name === 'holo') scene.background = new THREE.Color(L.top);
  const dome = skyDome(L); scene.add(dome); S.late(() => dome.position.copy(S.camera.position));
  S.sky = dome;
  if (L.fog && o.fog !== false) scene.fog = new THREE.Fog(new THREE.Color(L.fog[0]), L.fog[1], L.fog[2]);
  const hemi = new THREE.HemisphereLight(new THREE.Color(L.hemi[0]), new THREE.Color(L.hemi[1]), L.hemi[2]); scene.add(hemi);
  const sun = new THREE.DirectionalLight(new THREE.Color(L.sunColor), L.sunI);
  const sd = new THREE.Vector3(...L.sun).normalize();
  sun.position.copy(sd).multiplyScalar(60); sun.castShadow = L.shadows ?? !(L.space || L.studio || name === 'holo');
  sun.shadow.mapSize.set(2048, 2048); sun.shadow.bias = -0.0004; sun.shadow.normalBias = 0.02;
  const sc = sun.shadow.camera; sc.left = -30; sc.right = 30; sc.top = 30; sc.bottom = -30; sc.near = 1; sc.far = 200;
  scene.add(sun); scene.add(sun.target);
  S.sun = sun; S.sunDir = sd; S.hemi = hemi;
  if (L.studio || L.rim) { // a cool rim light from behind for glass and metal edges
    const rim = new THREE.DirectionalLight(new THREE.Color(L.rim || '#9cc4ff'), L.rimI ?? 1.6); rim.position.set(-0.6, 0.3, -1).multiplyScalar(50); scene.add(rim); S.rim = rim;
  }
  S.envIntensity = L.env; S.lookExposure = L.exposure;
  if (L.space && o.stars !== false) stars(S, { count: o.starCount ?? 2600 });
  if (name === 'night' && o.stars !== false) stars(S, { count: 1400, opacity: 0.7 });
  return L;
}

// keep the sun's shadow box on the subject: focus([x,y,z], radius)
export function focus(S, p, r = 30) {
  if (!S.sun) return;
  const c = new THREE.Vector3(...(Array.isArray(p) ? p : [p.x, p.y, p.z]));
  S.sun.target.position.copy(c); S.sun.position.copy(c).addScaledVector(S.sunDir, r * 3);
  const sc = S.sun.shadow.camera; sc.left = -r; sc.right = r; sc.top = r; sc.bottom = -r; sc.near = 0.5; sc.far = r * 7; sc.updateProjectionMatrix();
}

// ---------- grounds ----------
function noiseCanvas(x, w, h, R, base, cols, n, rMin, rMax, alpha) {
  x.fillStyle = base; x.fillRect(0, 0, w, h);
  for (let i = 0; i < n; i++) {
    const cx = R.f() * w, cy = R.f() * h, r = R.r(rMin, rMax), c = new THREE.Color(R.pick(cols));
    for (const [ox, oy] of [[0, 0], [w, 0], [-w, 0], [0, h], [0, -h]]) {
      const g = x.createRadialGradient(cx + ox, cy + oy, 0, cx + ox, cy + oy, r);
      g.addColorStop(0, `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},${alpha})`); g.addColorStop(1, `rgba(${(c.r * 255) | 0},${(c.g * 255) | 0},${(c.b * 255) | 0},0)`);
      x.fillStyle = g; x.beginPath(); x.arc(cx + ox, cy + oy, r, 0, 7); x.fill();
    }
  }
}
const GROUNDS = {
  scrub: { base: '#b9a882', cols: ['#9c8f6a', '#c9b994', '#8a8a5a', '#d6c8a4', '#7b7d52'], n: 260, r: [6, 60], a: 0.35, rough: 0.95, speck: '#6f6c47' },
  sand: { base: '#d8c39b', cols: ['#e6d3ad', '#c9b088', '#efe0c0'], n: 160, r: [10, 80], a: 0.3, rough: 0.95 },
  grass: { base: '#6f8a4a', cols: ['#5e7a3d', '#86a05a', '#9aae68', '#4f6a35'], n: 240, r: [8, 60], a: 0.3, rough: 0.95, speck: '#3f5a2a' },
  tarmac: { base: '#55585b', cols: ['#4a4d50', '#606366', '#3f4245'], n: 200, r: [6, 40], a: 0.3, rough: 0.9, speck: '#2c2e30' },
  concrete: { base: '#a9a69e', cols: ['#9c998f', '#b8b4aa', '#8f8c84'], n: 200, r: [8, 50], a: 0.25, rough: 0.92 },
  dirt: { base: '#8a7356', cols: ['#7a6248', '#9b8466', '#6c573f'], n: 200, r: [8, 60], a: 0.3, rough: 0.98 },
  snow: { base: '#eef3f7', cols: ['#dfe8f0', '#ffffff', '#d3dfe9'], n: 140, r: [12, 90], a: 0.3, rough: 0.8 },
  deck: { base: '#5d6164', cols: ['#53575a', '#676b6e'], n: 120, r: [8, 40], a: 0.25, rough: 0.85 },
};
export function groundTex(kind, repeat = 40) {
  const G = GROUNDS[kind] || GROUNDS.scrub;
  return canvasTex(`ground|${kind}`, 512, 512, (x, w, h) => {
    const R = RNG('ground', kind);
    noiseCanvas(x, w, h, R, G.base, G.cols, G.n, G.r[0], G.r[1], G.a);
    if (G.speck) { x.fillStyle = G.speck; for (let i = 0; i < 900; i++) { x.globalAlpha = R.r(0.15, 0.5); const s = R.r(1, 3.5); x.fillRect(R.f() * w, R.f() * h, s, s); } x.globalAlpha = 1; }
  }, { repeat: [repeat, repeat] });
}
// ground(kind, { size, repeat, y, color }) a big textured plane that fades into the fog
export function ground(S, kind = 'scrub', o = {}) {
  if (kind === 'water' || kind === 'ocean') return ocean(S, o);
  const size = o.size ?? 2400, G = GROUNDS[kind] || GROUNDS.scrub;
  const m = mat({ color: o.color || '#ffffff', map: groundTex(kind, o.repeat ?? size / 12), rough: G.rough });
  const p = new THREE.Mesh(new THREE.PlaneGeometry(size, size), m); p.rotation.x = -Math.PI / 2; p.position.y = o.y ?? 0; p.receiveShadow = true;
  S.scene.add(p); return p;
}

// ---------- ocean: sum-of-sines waves, sky reflection by fresnel, sun glint ----------
export function ocean(S, o = {}) {
  const L = S.lookSpec || LOOKS.day, size = o.size ?? 3000;
  const m = new THREE.ShaderMaterial({
    fog: false,
    uniforms: { time: { value: 0 }, deep: { value: new THREE.Color(o.deep || '#0b3a5c') }, shallow: { value: new THREE.Color(o.shallow || '#1f6f8f') }, skyTop: { value: new THREE.Color(L.top) }, skyHor: { value: new THREE.Color(L.horizon) }, sunDir: { value: S.sunDir ? S.sunDir.clone() : new THREE.Vector3(0.5, 0.6, 0.3).normalize() }, sunCol: { value: new THREE.Color(L.sunColor) }, amp: { value: o.amp ?? 0.35 }, fogCol: { value: new THREE.Color(L.fog ? L.fog[0] : L.horizon) }, fogFar: { value: L.fog ? L.fog[2] * 1.2 : 2500 } },
    vertexShader: `uniform float time, amp; varying vec3 vW; varying vec3 vN;
      vec3 wave(vec2 p, vec2 d, float l, float a, float s, inout vec3 n){ float k = 6.2831/l; float f = k*dot(d,p) - s*time*k; n.x -= d.x*k*a*cos(f); n.z -= d.y*k*a*cos(f); return vec3(0.0, a*sin(f), 0.0); }
      void main(){ vec4 w = modelMatrix * vec4(position,1.0); vec3 n = vec3(0.0,1.0,0.0); vec3 off = vec3(0.0);
        off += wave(w.xz, normalize(vec2(1.0,0.3)), 21.0, amp, 4.0, n); off += wave(w.xz, normalize(vec2(-0.4,1.0)), 13.0, amp*0.6, 3.3, n);
        off += wave(w.xz, normalize(vec2(0.7,-0.8)), 7.0, amp*0.35, 2.4, n); off += wave(w.xz, normalize(vec2(-1.0,-0.2)), 3.7, amp*0.18, 1.8, n);
        w.xyz += off; vW = w.xyz; vN = normalize(n); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: `uniform vec3 deep, shallow, skyTop, skyHor, sunCol, sunDir, fogCol; uniform float fogFar, time; varying vec3 vW; varying vec3 vN;
      float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898,78.233)))*43758.5453); }
      float n2(vec2 p){ vec2 i=floor(p), f=fract(p); f=f*f*(3.0-2.0*f); return mix(mix(h(i),h(i+vec2(1,0)),f.x), mix(h(i+vec2(0,1)),h(i+vec2(1,1)),f.x), f.y); }
      void main(){ vec3 V = normalize(cameraPosition - vW); float dist = length(cameraPosition - vW);
        vec2 q = vW.xz*0.35 + vec2(time*0.25, time*0.15); vec2 q2 = vW.xz*1.7 - vec2(time*0.6, -time*0.4);
        float detail = clamp(30.0/dist, 0.15, 1.0);
        vec3 N = normalize(vN + vec3(n2(q)-0.5 + (n2(q2)-0.5)*0.6*detail, 0.0, n2(q+17.0)-0.5 + (n2(q2+9.0)-0.5)*0.6*detail)*0.35);
        float fr = 0.02 + 0.98*pow(1.0 - max(dot(N,V),0.0), 5.0);
        vec3 R = reflect(-V, N); vec3 sky = mix(skyHor, skyTop, pow(clamp(R.y,0.0,1.0),0.45));
        vec3 water = mix(deep, shallow, clamp(0.35 + (N.y-0.9)*2.0 + 0.25*n2(q*0.5), 0.0, 1.0)*0.5);
        vec3 c = mix(water, sky, fr*0.9);
        vec3 S = normalize(sunDir); float sp = pow(max(dot(R, S),0.0), 900.0)*9.0 + pow(max(dot(R, S),0.0), 60.0)*0.5;
        float glit = step(0.86, n2(q2*3.0 + time)) * pow(max(dot(R, S),0.0), 20.0) * 3.0 * detail;
        c += sunCol * (sp + glit);
        float foam = smoothstep(0.78, 0.95, n2(vW.xz*0.12 + time*0.05)*n2(vW.xz*0.5)) * 0.25 * detail; c = mix(c, vec3(0.9,0.93,0.95), foam);
        c = mix(c, fogCol, smoothstep(0.0, 1.0, dist/fogFar)*0.9);
        gl_FragColor = vec4(c,1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });  const geo = new THREE.PlaneGeometry(size, size, o.seg ?? 240, o.seg ?? 240); geo.rotateX(-Math.PI / 2);
  const p = new THREE.Mesh(geo, m); p.position.y = o.y ?? 0; p.frustumCulled = false;
  S.scene.add(p);
  S.every((t) => { m.uniforms.time.value = S.t0 + t; });
  if (o.follow !== false) S.late(() => { p.position.x = Math.round(S.camera.position.x / 20) * 20; p.position.z = Math.round(S.camera.position.z / 20) * 20; });
  return p;
}
