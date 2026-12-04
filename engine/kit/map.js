// event-reel maps: a flat map board in 3D that the camera flies over at an angle.
// Basemap: a downloaded public-domain satellite crop (tools/basemap.mjs, NASA Blue Marble via GIBS) or the Earth texture,
// or a drawn atlas from Natural Earth (public domain) land, lakes and rivers. Routes draw on with a moving icon; labels are
// crisp 2D text pinned to map points; pins pulse.
import * as THREE from 'three';
import { mat, glow, flat, geo, mesh, canvasTex, RNG, clamp, lerp, EASE, v3, DEG } from './core.js';
import LAND from '../data/land.js';
import LAKES from '../data/lakes.js';
import RIVERS from '../data/rivers.js';

const MAPS = new Map();
function drawAtlas(x, CW, CH, bbox, proj, o) {
  const [lo0, la0, lo1, la1] = bbox;
  const sea = x.createLinearGradient(0, 0, 0, CH); sea.addColorStop(0, o.sea || '#0f2c45'); sea.addColorStop(1, o.sea2 || '#0a1f33'); x.fillStyle = sea; x.fillRect(0, 0, CW, CH);
  // graticule
  x.strokeStyle = 'rgba(160,200,230,0.08)'; x.lineWidth = 2; const step = Math.max(1, Math.round((lo1 - lo0) / 8));
  for (let lo = Math.ceil(lo0 / step) * step; lo <= lo1; lo += step) { const a = proj(lo, la0), b = proj(lo, la1); x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); }
  for (let la = Math.ceil(la0 / step) * step; la <= la1; la += step) { const a = proj(lo0, la), b = proj(lo1, la); x.beginPath(); x.moveTo(a[0], a[1]); x.lineTo(b[0], b[1]); x.stroke(); }
  const inBox = (ring) => ring.some(([lo, la]) => lo > lo0 - 20 && lo < lo1 + 20 && la > la0 - 20 && la < la1 + 20);
  const path = (ring) => { x.beginPath(); ring.forEach(([lo, la], i) => { const p = proj(lo, la); i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]); }); x.closePath(); };
  // land with a soft shadow and a lighter coastline
  x.save(); x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = 18; x.fillStyle = o.land || '#3c4a3f';
  for (const ring of LAND) if (inBox(ring)) { path(ring); x.fill(); } x.restore();
  const R = RNG('atlas'); x.save(); for (const ring of LAND) if (inBox(ring)) { path(ring); x.save(); x.clip(); for (let i = 0; i < 400; i++) { x.fillStyle = `rgba(${R.f() < 0.5 ? '255,255,240' : '0,0,0'},0.035)`; const px = R.f() * CW, py = R.f() * CH; x.beginPath(); x.arc(px, py, R.r(20, 90), 0, 7); x.fill(); } x.restore(); } x.restore();
  x.strokeStyle = o.coast || 'rgba(214,232,240,0.55)'; x.lineWidth = 2.2; for (const ring of LAND) if (inBox(ring)) { path(ring); x.stroke(); }
  x.fillStyle = o.sea || '#0f2c45'; for (const ring of LAKES) if (inBox(ring)) { path(ring); x.fill(); }
  x.strokeStyle = 'rgba(120,170,210,0.45)'; x.lineWidth = 1.6; for (const r of RIVERS) { const c = r.c || r; if (!inBox(c)) continue; x.beginPath(); c.forEach(([lo, la], i) => { const p = proj(lo, la); i ? x.lineTo(p[0], p[1]) : x.moveTo(p[0], p[1]); }); x.stroke(); }
}
// map({ bbox: [lon0, lat0, lon1, lat1], width (world units), image: media id or file, style: 'satellite'|'atlas', at, routes, pins, tint })
export function map(S, o = {}) {
  const bbox = o.bbox || [-180, -80, 180, 80], [lo0, la0, lo1, la1] = bbox, latC = (la0 + la1) / 2, kx = Math.cos(latC * DEG);
  const aspect = ((lo1 - lo0) * kx) / (la1 - la0), Wm = o.width ?? 100, Hm = Wm / aspect;
  const CW = o.res ?? 2048, CH = Math.round(CW / aspect);
  const proj = (lon, lat) => [((lon - lo0) / (lo1 - lo0)) * CW, ((la1 - lat) / (la1 - la0)) * CH];
  const key = JSON.stringify([bbox, o.image, o.style, CW, o.sea, o.land, o.grade, o.brighten, o.saturate, o.contrast, o.lift]);
  let tex = MAPS.get(key);
  if (!tex) {
    const cv = document.createElement('canvas'); cv.width = CW; cv.height = CH; const x = cv.getContext('2d');
    const img = o.image ? S.mediaImage(o.image) : null;
    if (img) { if (o.brighten) x.filter = `brightness(${o.brighten}) saturate(${o.saturate ?? 1.25}) contrast(${o.contrast ?? 1.05})`; x.drawImage(img, 0, 0, CW, CH); x.filter = 'none'; if (o.lift) { x.globalCompositeOperation = 'screen'; x.fillStyle = `rgba(40,95,160,${o.lift})`; x.fillRect(0, 0, CW, CH); x.globalCompositeOperation = 'source-over'; } }
    else if ((o.style || 'satellite') === 'satellite' && S.textures.earth && S.textures.earth.image) { // crop of the equirectangular Earth texture
      const im = S.textures.earth.image, iw = im.width, ih = im.height; x.imageSmoothingQuality = 'high';
      x.drawImage(im, ((lo0 + 180) / 360) * iw, ((90 - la1) / 180) * ih, ((lo1 - lo0) / 360) * iw, ((la1 - la0) / 180) * ih, 0, 0, CW, CH);
    } else drawAtlas(x, CW, CH, bbox, proj, o);
    if (o.grade !== false) { x.fillStyle = o.tint || 'rgba(10,30,55,0.12)'; x.fillRect(0, 0, CW, CH); const v = x.createRadialGradient(CW / 2, CH / 2, Math.min(CW, CH) * 0.3, CW / 2, CH / 2, Math.max(CW, CH) * 0.75); v.addColorStop(0, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,0.35)'); x.fillStyle = v; x.fillRect(0, 0, CW, CH); }
    tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 16; MAPS.set(key, tex);
  }
  if (o.image) S.media.push(o.image); else if ((o.style || 'satellite') === 'satellite') S.usedEarth = true;
  const g = new THREE.Group(); g.position.set(...(o.at || [0, 0, 0])); (o.parent || S.scene).add(g);
  const board = mesh(new THREE.PlaneGeometry(Wm, Hm), new THREE.MeshBasicMaterial({ map: tex, toneMapped: false, fog: false }), { cast: false, receive: false }); board.rotation.x = -Math.PI / 2; g.add(board);
  board.material.userData.keep = true;
  // world point for lon/lat (y = height above the board)
  const xy = (lon, lat, y = 0) => new THREE.Vector3(((lon - lo0) / (lo1 - lo0) - 0.5) * Wm, y, -((lat - la0) / (la1 - la0) - 0.5) * Hm).add(g.position);
  const api = { group: g, xy, width: Wm, height: Hm, bbox,
    // a camera framing for S.cam.keys: look at lon/lat from `dist` away, tilted `tilt` degrees from straight down, turned `heading` degrees
    view: (lon, lat, dist = 30, tilt = 40, heading = 0, at) => { const c = xy(lon, lat); const t = tilt * DEG, h = heading * DEG; const pos = c.clone().add(new THREE.Vector3(Math.sin(h) * Math.sin(t) * dist, Math.cos(t) * dist, Math.cos(h) * Math.sin(t) * dist)); return { pos: pos.toArray(), look: c.toArray(), at } } };
  // routes: { path: [[lon,lat]...], color, width, dashed, from, to (draw timing), icon: 'plane'|'dot'|'ship'|'capsule'|null, lift }
  for (const r of o.routes || []) route(S, api, r);
  for (const p of o.pins || []) pin(S, api, p);
  for (const L of o.labels || []) S.label(L.text, { ...L, on: () => xy(L.at[0], L.at[1], L.lift ?? 0.2), at: L.when ?? L.at2 ?? 0.2, pin: L.pin ?? true });
  return api;
}
function route(S, M, r) {
  const pts = r.path.map(([lo, la]) => M.xy(lo, la, r.lift ?? 0.15));
  const curve = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  const width = r.width ?? M.width * 0.004, col = new THREE.Color(r.color || '#ffd34d');
  const m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, fog: false,
    uniforms: { k: { value: 0 }, col: { value: col }, dash: { value: r.dashed ? (r.dashes ?? 40) : 0 }, gain: { value: r.gain ?? 1.6 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform float k, dash, gain; uniform vec3 col; varying vec2 vUv; void main(){ if (vUv.x > k) discard; float a = 1.0; if (dash > 0.0) a = step(0.45, fract(vUv.x*dash)); if (a < 0.5) discard; gl_FragColor = vec4(col*gain, 1.0); }` });
  const tube = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, width, 6, false), m); tube.frustumCulled = false; M.group.parent.add(tube);
  // a soft wide glow under the line
  const gm = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false, uniforms: { k: { value: 0 }, col: { value: col } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform float k; uniform vec3 col; varying vec2 vUv; void main(){ if (vUv.x > k) discard; gl_FragColor = vec4(col*0.35, 0.35); }` });
  const halo = new THREE.Mesh(new THREE.TubeGeometry(curve, 240, width * 3.2, 6, false), gm); halo.frustumCulled = false; M.group.parent.add(halo);
  let icon = null;
  if (r.icon) {
    if (r.icon === 'plane' || r.icon === 'capsule' || r.icon === 'ship') {
      const sh = new THREE.Shape(); const s = (r.iconSize ?? M.width * 0.018);
      if (r.icon === 'plane') { sh.moveTo(0, 1); sh.lineTo(0.12, 0.6); sh.lineTo(0.12, 0.25); sh.lineTo(1, -0.2); sh.lineTo(1, -0.35); sh.lineTo(0.12, -0.15); sh.lineTo(0.1, -0.7); sh.lineTo(0.38, -0.9); sh.lineTo(0.38, -1); sh.lineTo(0, -0.9); sh.lineTo(-0.38, -1); sh.lineTo(-0.38, -0.9); sh.lineTo(-0.1, -0.7); sh.lineTo(-0.12, -0.15); sh.lineTo(-1, -0.35); sh.lineTo(-1, -0.2); sh.lineTo(-0.12, 0.25); sh.lineTo(-0.12, 0.6); sh.closePath(); }
      else if (r.icon === 'ship') { sh.moveTo(0, 1); sh.lineTo(0.3, 0.4); sh.lineTo(0.3, -1); sh.lineTo(-0.3, -1); sh.lineTo(-0.3, 0.4); sh.closePath(); }
      else { sh.moveTo(0, 1); sh.lineTo(0.7, -0.6); sh.quadraticCurveTo(0, -1.0, -0.7, -0.6); sh.closePath(); }
      const ig = new THREE.ShapeGeometry(sh); ig.rotateX(-Math.PI / 2); ig.scale(s, s, s);
      icon = new THREE.Mesh(ig, new THREE.MeshBasicMaterial({ color: new THREE.Color(r.iconColor || '#ffffff').multiplyScalar(1.4), side: THREE.DoubleSide, fog: false, toneMapped: false }));
    } else icon = new THREE.Mesh(geo.sphere(r.iconSize ?? M.width * 0.007, 16, 10), glow(r.color || '#ffd34d', 3));
    M.group.parent.add(icon);
  }
  const t0 = S.T(r.from, 0), t1 = S.T(r.to, S.dur), e = EASE[r.ease || 'inOut'];
  S.every((t) => {
    const k = r.static ? 1 : e(clamp((t - t0) / Math.max(1e-3, t1 - t0)));
    m.uniforms.k.value = gm.uniforms.k.value = k;
    if (icon) { const u = Math.max(0.001, Math.min(0.999, k)); const p = curve.getPointAt(u), tg = curve.getTangentAt(u); icon.position.copy(p).add(new THREE.Vector3(0, 0.05, 0)); icon.rotation.set(0, Math.atan2(tg.x, tg.z) + Math.PI, 0); icon.rotation.y += Math.PI; icon.visible = t >= t0 - 0.2; }
  });
  return { tube, icon, curve, head: () => (icon ? icon.position.clone() : curve.getPointAt(clamp(m.uniforms.k.value))) };
}
function pin(S, M, p) {
  const at = M.xy(p.at[0], p.at[1], 0.12), col = p.color || '#ff5a4a', s = p.size ?? M.width * 0.008;
  const dot = mesh(geo.sphere(s, 16, 10), glow(col, 3), { cast: false }); dot.position.copy(at); M.group.parent.add(dot);
  const ringM = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2), transparent: true, opacity: 0.8, side: THREE.DoubleSide, depthWrite: false, fog: false });
  const ring = new THREE.Mesh(new THREE.RingGeometry(s * 1.4, s * 1.8, 48), ringM); ring.rotation.x = -Math.PI / 2; ring.position.copy(at); M.group.parent.add(ring);
  const t0 = S.T(p.when, 0);
  S.every((t) => { const on = t >= t0; dot.visible = ring.visible = on; const k = ((S.t0 + t) * 0.8) % 1; ring.scale.setScalar(1 + k * 3); ringM.opacity = 0.8 * (1 - k); dot.scale.setScalar(EASE.back(clamp((t - t0) / 0.3))); });
}
