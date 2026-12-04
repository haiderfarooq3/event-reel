// event-reel places: a procedural city block (instanced buildings with tiled windows, roof clutter, trees, streets),
// rolling terrain and hills, a runway, a rooftop set for close-ups, single hero buildings, and instanced crowds.
import * as THREE from 'three';
import { mat, glow, flat, geo, mesh, canvasTex, RNG, clamp, lerp, EASE, v3, DEG, css, shade } from './core.js';

// facade bay textures (one window bay per tile; the shader tiles them by world position)
const STYLES = {
  med:   { walls: ['#f1ede4', '#ebe4d6', '#f4f2ed', '#e6dccb', '#efe6d8', '#dcd6cc'], roof: '#cdc6b8', floorH: 3.0, bayW: 3.6, floors: [2, 7], foot: [9, 18], win: '#33404d', frame: '#ffffff', balcony: true, gap: 1.0 },
  us:    { walls: ['#b9b3a8', '#a7a39b', '#c9c2b5', '#9c8f80', '#b48d6e', '#8e7a6a'], roof: '#8d8a84', floorH: 3.4, bayW: 3.2, floors: [3, 14], foot: [12, 26], win: '#28323c', frame: '#d9d6cf', balcony: false, gap: 2.0 },
  tower: { walls: ['#8fa3b5', '#a9b8c4', '#7d8e9c', '#b5c0c8'], roof: '#6e757b', floorH: 3.8, bayW: 2.4, floors: [10, 40], foot: [18, 34], win: '#2e4b66', frame: '#c4ccd3', balcony: false, gap: 6.0, glassy: true },
  old:   { walls: ['#d9c7a6', '#cdb894', '#e2d3b8', '#c4a982'], roof: '#9a5b3c', floorH: 3.2, bayW: 3.0, floors: [1, 4], foot: [7, 14], win: '#2f2a24', frame: '#e8dcc6', balcony: false, gap: 0.6 },
};
function bayTex(st) {
  return canvasTex(`bay|${st.win}|${st.frame}|${st.balcony}|${!!st.glassy}`, 256, 256, (x, w, h) => {
    x.fillStyle = '#ffffff'; x.fillRect(0, 0, w, h);
    if (st.glassy) { x.fillStyle = st.win; x.fillRect(w * 0.06, h * 0.08, w * 0.88, h * 0.78); x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(w * 0.06, h * 0.08, w * 0.88, h * 0.1); return; }
    x.fillStyle = st.frame; x.fillRect(w * 0.2, h * 0.2, w * 0.6, h * 0.58);
    x.fillStyle = st.win; x.fillRect(w * 0.25, h * 0.25, w * 0.5, h * 0.5);
    x.fillStyle = 'rgba(255,255,255,0.18)'; x.fillRect(w * 0.25, h * 0.25, w * 0.5, h * 0.08);
    if (st.balcony) { x.fillStyle = 'rgba(0,0,0,0.18)'; x.fillRect(0, h * 0.86, w, h * 0.06); x.fillStyle = 'rgba(0,0,0,0.08)'; x.fillRect(0, h * 0.92, w, h * 0.08); }
  });
}
// a material that tiles the bay texture on walls by world position and paints roofs flat; instanceColor tints walls
function facadeMaterial(st, o = {}) {
  const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, metalness: 0.0, map: bayTex(st) });
  m.onBeforeCompile = (sh) => {
    sh.uniforms.bay = { value: new THREE.Vector2(st.bayW, st.floorH) }; sh.uniforms.roofCol = { value: new THREE.Color(st.roof) }; sh.uniforms.nightK = { value: o.night ?? 0 };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN;').replace('#include <worldpos_vertex>', '#include <worldpos_vertex>\n vec4 wpp = vec4(transformed,1.0);\n #ifdef USE_INSTANCING\n wpp = instanceMatrix * wpp;\n #endif\n wpp = modelMatrix * wpp; vWP = wpp.xyz; vec3 wnn = objectNormal;\n #ifdef USE_INSTANCING\n wnn = mat3(instanceMatrix) * wnn;\n #endif\n vWN = normalize(mat3(modelMatrix) * wnn);');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWP; varying vec3 vWN; uniform vec2 bay; uniform vec3 roofCol; uniform float nightK;\nfloat hh(vec2 p){ return fract(sin(dot(p, vec2(41.3, 289.1)))*43758.5453); }')
      .replace('#include <map_fragment>', `
        vec3 an = abs(vWN); bool roof = an.y > 0.6;
        vec2 fuv = (an.x > an.z) ? vec2(vWP.z, vWP.y) : vec2(vWP.x, vWP.y);
        vec4 tc = texture2D(map, fract(fuv / bay));
        float ground = step(vWP.y, bay.y*0.85);
        if (roof) { diffuseColor.rgb = roofCol * (0.92 + 0.08*hh(floor(vWP.xz*0.5))); }
        else { diffuseColor.rgb *= mix(tc.rgb, vec3(1.0), ground*0.6); }`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
        if (!roof && nightK > 0.0) { vec2 cell = floor(fuv / bay); float lit = step(0.55, hh(cell + floor(vWP.xz*0.01))); float win = step(0.25, fract(fuv.x/bay.x)) * step(fract(fuv.x/bay.x), 0.75) * step(0.25, fract(fuv.y/bay.y)) * step(fract(fuv.y/bay.y), 0.75); totalEmissiveRadiance += vec3(1.0, 0.78, 0.45) * lit * win * nightK * 1.6; }`);
  };
  m.customProgramCacheKey = () => `facade|${st.win}|${st.roof}|${o.night ?? 0}`;
  return m;
}

// city({ at, size: [w, d], style, seed, block, street, density, clear: [[x, z, r]...], trees, clutter, night, heightK, ground: true })
export function city(S, o = {}) {
  const st = { ...(STYLES[o.style || 'med'] || STYLES.med), ...(o.styleOverride || {}) }, R = RNG('city', o.seed ?? S.key);
  const [cw, cd] = o.size || [600, 600], at = o.at || [0, 0, 0], block = o.block ?? 46, street = o.street ?? 11, dens = o.density ?? 0.85;
  const g = new THREE.Group(); g.position.set(...at); (o.parent || S.scene).add(g);
  const clear = (x, z, pad = 0) => (o.clear || []).some(([cx, cz, r]) => (x - cx) ** 2 + (z - cz) ** 2 < (r + pad) ** 2);
  const boxes = [];
  for (let bx = -cw / 2; bx < cw / 2; bx += block + street) for (let bz = -cd / 2; bz < cd / 2; bz += block + street) {
    // split each block into lots
    let x = bx; while (x < bx + block - 4) { const lw = Math.min(bx + block - x, R.r(st.foot[0], st.foot[1])); let z = bz; while (z < bz + block - 4) { const ld = Math.min(bz + block - z, R.r(st.foot[0], st.foot[1]));
      const cx = x + lw / 2, cz = z + ld / 2;
      if (R.f() < dens && !clear(cx, cz, Math.max(lw, ld) / 2)) { const fl = R.i(st.floors[0], st.floors[1]); const dist = Math.hypot(cx, cz) / (Math.max(cw, cd) / 2); const h = fl * st.floorH * (o.heightK ?? 1) * (o.centerTall ? lerp(1.6, 0.6, dist) : 1); boxes.push({ x: cx, z: cz, w: lw - st.gap, d: ld - st.gap, h, c: R.pick(st.walls) }); }
      z += ld; } x += lw; }
  }
  const bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0.5, 0);
  const m4 = new THREE.Matrix4(), col = new THREE.Color();
  if (o.wire) { // hologram city: every box as glowing edges plus a faint fill
    const pos = []; const E = [[0, 0, 0, 1, 0, 0], [1, 0, 0, 1, 0, 1], [1, 0, 1, 0, 0, 1], [0, 0, 1, 0, 0, 0], [0, 1, 0, 1, 1, 0], [1, 1, 0, 1, 1, 1], [1, 1, 1, 0, 1, 1], [0, 1, 1, 0, 1, 0], [0, 0, 0, 0, 1, 0], [1, 0, 0, 1, 1, 0], [1, 0, 1, 1, 1, 1], [0, 0, 1, 0, 1, 1]];
    for (const b of boxes) for (const e of E) pos.push(b.x + (e[0] - 0.5) * b.w, e[1] * b.h, b.z + (e[2] - 0.5) * b.d, b.x + (e[3] - 0.5) * b.w, e[4] * b.h, b.z + (e[5] - 0.5) * b.d);
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    const lc = new THREE.Color(o.wire.color || '#46e0d6').multiplyScalar(o.wire.strength ?? 1.6);
    g.add(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: lc, transparent: true, opacity: o.wire.opacity ?? 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: true })));
    const fm = new THREE.MeshBasicMaterial({ color: new THREE.Color(o.wire.fill || '#0c3a44'), transparent: true, opacity: o.wire.fillOpacity ?? 0.55, depthWrite: true, fog: true });
    const fi = new THREE.InstancedMesh(bg, fm, boxes.length); boxes.forEach((b, i) => { m4.makeScale(b.w * 0.995, b.h * 0.995, b.d * 0.995); m4.setPosition(b.x, 0, b.z); fi.setMatrixAt(i, m4); }); g.add(fi);
    return { group: g, boxes, heightAt: () => 0 };
  }
  const im = new THREE.InstancedMesh(bg, facadeMaterial(st, { night: o.night }), boxes.length); im.castShadow = true; im.receiveShadow = true;
  boxes.forEach((b, i) => { m4.makeScale(b.w, b.h, b.d); m4.setPosition(b.x, 0, b.z); im.setMatrixAt(i, m4); col.set(b.c); im.setColorAt(i, col); });
  g.add(im);
  // parapets / roof edges as thin dark boxes on top of some buildings
  if (o.clutter !== false) {
    const tanks = [], solar = [], ac = [], aerials = [];
    for (const b of boxes) { const n = R.i(0, 3); for (let k = 0; k < n; k++) { const px = b.x + R.r(-0.35, 0.35) * b.w, pz = b.z + R.r(-0.35, 0.35) * b.d, kind = R.f(); if (kind < 0.35) tanks.push([px, b.h, pz]); else if (kind < 0.6) solar.push([px, b.h, pz, R.r(0, 3)]); else if (kind < 0.85) ac.push([px, b.h, pz]); else aerials.push([px, b.h, pz]); } if (R.f() < 0.5) aerials.push([b.x + R.r(-0.4, 0.4) * b.w, b.h, b.z + R.r(-0.4, 0.4) * b.d]); }
    const inst = (geom, material, list, fn) => { if (!list.length) return; const mm = new THREE.InstancedMesh(geom, material, list.length); mm.castShadow = true; list.forEach((p, i) => { fn(m4, p); mm.setMatrixAt(i, m4); }); g.add(mm); };
    inst(geo.cyl(0.6, 0.6, 1.3, 12), mat({ color: '#d5d7d8', rough: 0.4, metal: 0.6 }), tanks, (m, p) => m.makeTranslation(p[0], p[1] + 0.85, p[2]));
    inst(geo.box(2.0, 0.08, 1.2), mat({ color: '#1f2b3a', rough: 0.2, metal: 0.4 }), solar, (m, p) => { m.makeRotationFromEuler(new THREE.Euler(-0.6, p[3], 0)); m.setPosition(p[0], p[1] + 0.7, p[2]); });
    inst(geo.box(0.9, 0.7, 0.7), mat({ color: '#bfc2c4', rough: 0.6 }), ac, (m, p) => m.makeTranslation(p[0], p[1] + 0.35, p[2]));
    inst(geo.box(0.05, 3.0, 0.05), mat({ color: '#8c9196', metal: 0.8, rough: 0.4 }), aerials, (m, p) => m.makeTranslation(p[0], p[1] + 1.5, p[2]));
    inst(geo.box(1.6, 0.04, 0.04), mat({ color: '#8c9196', metal: 0.8, rough: 0.4 }), aerials, (m, p) => m.makeTranslation(p[0], p[1] + 2.6, p[2]));
  }
  // trees along streets
  if (o.trees !== false) {
    const tr = []; for (let i = 0; i < (o.trees ?? 260); i++) { const x = R.r(-cw / 2, cw / 2), z = R.r(-cd / 2, cd / 2); const inStreetX = ((x + cw / 2) % (block + street)) > block, inStreetZ = ((z + cd / 2) % (block + street)) > block; if ((inStreetX || inStreetZ) && !clear(x, z)) tr.push([x, z, R.r(2.2, 4.2), R.pick(['#4f7a3a', '#5f8a43', '#3f6a33', '#6d8f4a'])]); }
    if (tr.length) { const fol = new THREE.InstancedMesh(geo.ico(1, 1), mat({ color: '#ffffff', rough: 0.9 }), tr.length), trunk = new THREE.InstancedMesh(geo.cyl(0.15, 0.2, 2, 6), mat({ color: '#5b4632', rough: 0.9 }), tr.length); fol.castShadow = true;
      tr.forEach((t, i) => { m4.makeScale(t[2], t[2] * 0.9, t[2]); m4.setPosition(t[0], 2 + t[2] * 0.7, t[1]); fol.setMatrixAt(i, m4); col.set(t[3]); fol.setColorAt(i, col); m4.makeTranslation(t[0], 1, t[1]); trunk.setMatrixAt(i, m4); }); g.add(fol, trunk); }
  }
  // streets: dark asphalt strips over a pale ground
  if (o.ground !== false) {
    const gr = mesh(new THREE.PlaneGeometry(cw + 400, cd + 400), mat({ color: o.groundColor || '#b8b1a3', rough: 0.95 })); gr.rotation.x = -Math.PI / 2; gr.position.y = -0.02; g.add(gr);
    const sm = mat({ color: '#5b5d5f', rough: 0.9 }); const n1 = Math.ceil(cw / (block + street)), n2 = Math.ceil(cd / (block + street));
    const sx = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), sm, n1 + n2 + 2); let k = 0;
    for (let i = 0; i <= n1; i++) { m4.compose(new THREE.Vector3(-cw / 2 + i * (block + street) - street / 2, 0.01, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), new THREE.Vector3(street, cd + 40, 1)); sx.setMatrixAt(k++, m4); }
    for (let i = 0; i <= n2; i++) { m4.compose(new THREE.Vector3(0, 0.012, -cd / 2 + i * (block + street) - street / 2), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.PI / 2, 0, 0)), new THREE.Vector3(cw + 40, street, 1)); sx.setMatrixAt(k++, m4); }
    sx.count = k; sx.receiveShadow = true; g.add(sx);
  }
  return { group: g, boxes, heightAt: (x, z) => { let h = 0; for (const b of boxes) if (Math.abs(x - at[0] - b.x) < b.w / 2 && Math.abs(z - at[2] - b.z) < b.d / 2) h = Math.max(h, b.h); return h; } };
}

// ---------- terrain: fbm hills with height colouring ----------
function hash2(x, y) { const s = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x, y) { const ix = Math.floor(x), iy = Math.floor(y), fx = x - ix, fy = y - iy, u = fx * fx * (3 - 2 * fx), v = fy * fy * (3 - 2 * fy); return lerp(lerp(hash2(ix, iy), hash2(ix + 1, iy), u), lerp(hash2(ix, iy + 1), hash2(ix + 1, iy + 1), u), v); }
export function fbm(x, y, oct = 5) { let a = 0, f = 1, amp = 0.5; for (let i = 0; i < oct; i++) { a += amp * vnoise(x * f, y * f); f *= 2.03; amp *= 0.5; } return a; }
// terrain({ at, size, seg, height, scale, seed, colors: [[h, colour]...], flat: [[x, z, r]] (flattened areas), hills: [[x, z, r, h]] })
export function terrain(S, o = {}) {
  const size = o.size ?? 1200, seg = o.seg ?? 200, H = o.height ?? 40, sc = o.scale ?? 0.004, off = (o.seed ?? 3) * 17.3;
  const gm = new THREE.PlaneGeometry(size, size, seg, seg); gm.rotateX(-Math.PI / 2);
  const p = gm.attributes.position, colors = new Float32Array(p.count * 3), c = new THREE.Color();
  const pal = (o.colors || [[0, '#b7a983'], [0.35, '#a39467'], [0.6, '#8b8457'], [0.85, '#9c917a'], [1, '#c9c2b0']]).map(([h, cc]) => [h, new THREE.Color(cc)]);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i); let h = Math.pow(fbm(x * sc + off, z * sc + off), 1.6) * H * 2;
    for (const [hx, hz, hr, hh] of o.hills || []) { const d = Math.hypot(x - hx, z - hz) / hr; if (d < 1.6) h += hh * Math.exp(-d * d * 2.2) * (0.85 + 0.3 * fbm(x * 0.02, z * 0.02)); }
    for (const [fx, fz, fr] of o.flat || []) { const d = Math.hypot(x - fx, z - fz); if (d < fr * 1.4) h *= clamp((d - fr) / (fr * 0.4)); }
    p.setY(i, h + (o.base ?? 0));
    const k = clamp(h / (H * 1.6 + 1e-3)); let j = 0; while (j < pal.length - 2 && k > pal[j + 1][0]) j++; c.copy(pal[j][1]).lerp(pal[j + 1][1], clamp((k - pal[j][0]) / (pal[j + 1][0] - pal[j][0] + 1e-6)));
    const n = fbm(x * 0.05, z * 0.05, 3) * 0.16 - 0.08; c.offsetHSL(0, 0, n); colors.set([c.r, c.g, c.b], i * 3);
  }
  gm.setAttribute('color', new THREE.BufferAttribute(colors, 3)); gm.computeVertexNormals();
  const t = mesh(gm, mat({ color: '#ffffff', vertexColors: true, rough: 0.96 })); t.position.set(...(o.at || [0, 0, 0])); (o.parent || S.scene).add(t);
  const heightAt = (x, z) => { let h = Math.pow(fbm(x * sc + off, z * sc + off), 1.6) * H * 2; for (const [hx, hz, hr, hh] of o.hills || []) { const d = Math.hypot(x - hx, z - hz) / hr; if (d < 1.6) h += hh * Math.exp(-d * d * 2.2) * (0.85 + 0.3 * fbm(x * 0.02, z * 0.02)); } for (const [fx, fz, fr] of o.flat || []) { const d = Math.hypot(x - fx, z - fz); if (d < fr * 1.4) h *= clamp((d - fr) / (fr * 0.4)); } return h + (o.base ?? 0); };
  return { mesh: t, heightAt };
}

// ---------- runway ----------
export function runway(S, o = {}) {
  const L = o.length ?? 3000, Wd = o.width ?? 45, g = new THREE.Group(); g.position.set(...(o.at || [0, 0, 0])); g.rotation.y = (o.heading ?? 0) * DEG; (o.parent || S.scene).add(g);
  const tex = canvasTex(`rwy|${L}|${Wd}`, 256, 4096, (x, w, h) => {
    x.fillStyle = '#4a4c4e'; x.fillRect(0, 0, w, h); const R = RNG('rwy'); for (let i = 0; i < 9000; i++) { x.fillStyle = `rgba(${R.f() < 0.5 ? '0,0,0' : '255,255,255'},${R.r(0.02, 0.06)})`; x.fillRect(R.f() * w, R.f() * h, 2, R.r(2, 8)); }
    x.fillStyle = '#efefe9'; for (let y = 160; y < h - 160; y += 90) x.fillRect(w / 2 - 3, y, 6, 50);
    for (const y0 of [20, h - 120]) for (let i = 0; i < 8; i++) { const bx = w * 0.12 + i * w * 0.1 + (i >= 4 ? w * 0.04 : 0); x.fillRect(bx, y0, w * 0.045, 100); }
    x.fillRect(4, 0, 4, h); x.fillRect(w - 8, 0, 4, h);
    for (let i = 0; i < 40; i++) { x.fillStyle = 'rgba(20,20,20,0.25)'; x.fillRect(w * 0.3 + R.r(-10, 10), R.f() * h, w * 0.4, R.r(30, 140)); }
  });
  const r = mesh(new THREE.PlaneGeometry(Wd, L), mat({ color: '#ffffff', map: tex, rough: 0.85 })); r.rotation.x = -Math.PI / 2; r.position.y = 0.03; g.add(r);
  const sh = mesh(new THREE.PlaneGeometry(Wd * 2.2, L + 200), mat({ color: '#8e8b82', rough: 0.95 })); sh.rotation.x = -Math.PI / 2; sh.position.y = 0.015; g.add(sh);
  const lights = new THREE.InstancedMesh(geo.sphere(0.25, 8, 6), glow('#fff2c8', 2.5), Math.floor(L / 60) * 2); const m4 = new THREE.Matrix4(); let k = 0; for (let z = -L / 2; z < L / 2; z += 60) for (const s of [-1, 1]) { m4.makeTranslation(s * (Wd / 2 + 1), 0.3, z); lights.setMatrixAt(k++, m4); } g.add(lights);
  return g;
}

// ---------- rooftop set (close-ups of onlookers) ----------
export function rooftop(S, o = {}) {
  const g = new THREE.Group(); g.position.set(...(o.at || [0, 0, 0])); (o.parent || S.scene).add(g); const R = RNG('roof', o.seed ?? S.key);
  const fl = mesh(new THREE.BoxGeometry(o.w ?? 16, 0.3, o.d ?? 12), mat({ color: '#ffffff', map: canvasTex('rooftiles', 512, 512, (x, w, h) => { x.fillStyle = '#c9c1b2'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(0,0,0,0.12)'; x.lineWidth = 2; for (let i = 0; i <= 8; i++) { x.beginPath(); x.moveTo(i * w / 8, 0); x.lineTo(i * w / 8, h); x.stroke(); x.beginPath(); x.moveTo(0, i * h / 8); x.lineTo(w, i * h / 8); x.stroke(); } }, { repeat: [3, 3] }), rough: 0.9 })); fl.position.y = -0.15; g.add(fl);
  const wall = mat({ color: '#eae3d6', rough: 0.9 });
  for (const [x, z, w, d] of [[0, -(o.d ?? 12) / 2, o.w ?? 16, 0.3], [-(o.w ?? 16) / 2, 0, 0.3, o.d ?? 12], [(o.w ?? 16) / 2, 0, 0.3, o.d ?? 12]]) { const p = mesh(new THREE.BoxGeometry(w, 1.1, d), wall); p.position.set(x, 0.55, z); g.add(p); }
  const tank = mesh(geo.cyl(0.9, 0.9, 1.8, 20), mat({ color: '#d7d9da', rough: 0.35, metal: 0.7 })); tank.position.set(-5, 1.4, -4); g.add(tank); const st = mesh(geo.box(1.8, 0.5, 1.8), mat({ color: '#9a9a96', rough: 0.8 })); st.position.set(-5, 0.25, -4); g.add(st);
  // laundry line with cloths that sway
  const line = mesh(geo.cyl(0.01, 0.01, 8, 4), mat({ color: '#444', rough: 0.5 })); line.rotation.z = Math.PI / 2; line.position.set(1, 2.0, -2.5); g.add(line);
  for (const px of [-2.4, 2.4]) { const pole = mesh(geo.cyl(0.04, 0.04, 2.0, 6), mat({ color: '#777', metal: 0.6 })); pole.position.set(1 + px * 1.65, 1.0, -2.5); g.add(pole); }
  const cloths = []; ['#d94b3d', '#f2efe6', '#3f6fb5', '#f0c14b', '#ffffff', '#6aa36f'].forEach((c, i) => { const cl = mesh(new THREE.PlaneGeometry(0.8, R.r(0.7, 1.1), 1, 4), mat({ color: c, rough: 0.9, side: THREE.DoubleSide })); cl.geometry.translate(0, -cl.geometry.parameters.height / 2, 0); cl.position.set(-2.2 + i * 1.05 + 1, 2.0, -2.5); g.add(cl); cloths.push(cl); });
  S.every((t) => cloths.forEach((c, i) => { c.rotation.x = 0.18 * Math.sin((S.t0 + t) * 2.2 + i) + (o.gust ? o.gust(t) : 0); }));
  for (let i = 0; i < 4; i++) { const pot = mesh(geo.cyl(0.25, 0.18, 0.4, 10), mat({ color: '#b5653d', rough: 0.8 })); pot.position.set(5 - i * 0.7, 0.2, 4.5); g.add(pot); const pl = mesh(geo.ico(0.35, 1), mat({ color: '#4d7a39', rough: 0.9 })); pl.position.set(5 - i * 0.7, 0.65, 4.5); g.add(pl); }
  const aer = mesh(geo.cyl(0.03, 0.03, 4, 6), mat({ color: '#888', metal: 0.8 })); aer.position.set(6, 2, -4.5); g.add(aer); for (let i = 0; i < 4; i++) { const b = mesh(geo.box(1.4 - i * 0.2, 0.03, 0.03), mat({ color: '#888', metal: 0.8 })); b.position.set(6, 3.0 + i * 0.3, -4.5); g.add(b); }
  return g;
}

// ---------- a single building with a real facade (hero buildings) ----------
export function building(S, o = {}) {
  const st = { ...(STYLES[o.style || 'us'] || STYLES.us), ...(o.styleOverride || {}) }, w = o.w ?? 40, d = o.d ?? 20, h = o.h ?? 12;
  const bg = new THREE.BoxGeometry(1, 1, 1); bg.translate(0, 0.5, 0);
  const im = new THREE.InstancedMesh(bg, facadeMaterial(st, { night: o.night }), 1); const m4 = new THREE.Matrix4(); m4.makeScale(w, h, d); im.setMatrixAt(0, m4); im.setColorAt(0, new THREE.Color(o.color || st.walls[0])); im.castShadow = im.receiveShadow = true;
  const g = new THREE.Group(); g.add(im); g.position.set(...(o.at || [0, 0, 0])); g.rotation.y = (o.face ?? 0) * DEG; (o.parent || S.scene).add(g); return g;
}

// ---------- crowds: instanced simple figures (body, head, legs) that sway, look up and point ----------
// crowd({ area: [x0, z0, x1, z1] | at + radius, count, colors, skin, face (deg) | lookAt: [x,y,z], act: 'look'|'idle'|'cheer'|'wave', seed, scale, height })
export function crowd(S, o = {}) {
  const n = o.count ?? 40, R = RNG('crowd', o.seed ?? S.key), people = [];
  const area = o.area || [-(o.radius ?? 8), -(o.radius ?? 8), o.radius ?? 8, o.radius ?? 8], at = o.at || [0, 0, 0];
  for (let i = 0; i < n; i++) people.push({ x: at[0] + R.r(area[0], area[2]), z: at[2] + R.r(area[1], area[3]), y: at[1], s: (o.scale ?? 1) * R.r(0.9, 1.08), c: R.pick(o.colors || ['#2f3e5c', '#7a3b2e', '#c9b38a', '#3f5f3a', '#5a5a5f', '#9b2f2f', '#d8d2c4', '#24476b']), sk: R.pick(o.skin || ['#e8c4a2', '#d2a07a', '#a86b45', '#6e4429', '#f1d3b8']), ph: R.r(0, 6.28), hair: R.pick(['#1f1a17', '#5a3a22', '#8a6a3a', '#2b2b2b', '#9a9a9a']) });
  // a simple figure: trousers, a tapered torso with shoulders, two arms, a head with hair
  const torsoG = geo.capsule(0.19, 0.42, 4, 12), legG = new THREE.BoxGeometry(0.15, 0.86, 0.17), headG = geo.sphere(0.115, 16, 12), hairG = new THREE.SphereGeometry(0.122, 16, 8, 0, Math.PI * 2, 0, 1.25), armG = geo.capsule(0.055, 0.5, 3, 8);
  const body = new THREE.InstancedMesh(torsoG, mat({ color: '#ffffff', rough: 0.85 }), n);
  const legs = new THREE.InstancedMesh(legG, mat({ color: '#ffffff', rough: 0.85 }), n * 2);
  const head = new THREE.InstancedMesh(headG, mat({ color: '#ffffff', rough: 0.6 }), n);
  const hair = new THREE.InstancedMesh(hairG, mat({ color: '#ffffff', rough: 0.8 }), n);
  const arm = new THREE.InstancedMesh(armG, mat({ color: '#ffffff', rough: 0.85 }), n * 2);
  for (const m of [body, legs, head, hair, arm]) { m.castShadow = true; m.receiveShadow = true; }
  const c = new THREE.Color();
  people.forEach((p, i) => { c.set(p.c); body.setColorAt(i, c); arm.setColorAt(i * 2, c); arm.setColorAt(i * 2 + 1, c); c.set(p.pants || (o.pants ? R.pick(o.pants) : R.pick(['#2b2f36', '#3a3530', '#262a30', '#4a4238']))); legs.setColorAt(i * 2, c); legs.setColorAt(i * 2 + 1, c); c.set(p.sk); head.setColorAt(i, c); c.set(p.hair); hair.setColorAt(i, c); });
  const g = new THREE.Group(); g.add(body, legs, head, hair, arm); (o.parent || S.scene).add(g);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(0, 0, 0, 'YXZ'), sc = new THREE.Vector3(), pv = new THREE.Vector3(), look = o.lookAt ? v3(o.lookAt) : null, off = new THREE.Vector3();
  S.every((t) => {
    const tt = S.t0 + t;
    people.forEach((p, i) => {
      const yaw = look ? Math.atan2(look.x - p.x, look.z - p.z) : (o.face ?? 0) * DEG + Math.sin(p.ph) * 0.3;
      const sway = Math.sin(tt * 1.3 + p.ph) * 0.025, up = o.act === 'look' || o.act === 'point' ? -0.35 - 0.1 * Math.sin(p.ph) : 0;
      const hop = o.act === 'cheer' ? Math.max(0, Math.sin(tt * 6 + p.ph)) * 0.1 : 0, s = p.s, base = p.y + hop;
      const sit = o.sit ? 0.42 : 0;
      sc.set(s * 1.22, s, s * 0.78); e.set(0, yaw, sway); q.setFromEuler(e); pv.set(p.x, base + (1.22 - sit) * s, p.z); m4.compose(pv, q, sc); body.setMatrixAt(i, m4);
      sc.setScalar(s);
      for (const k of [0, 1]) { const side = k ? 1 : -1; off.set(side * 0.09 * s, 0, 0).applyQuaternion(q); e.set(sit ? -1.45 : 0, yaw, 0); const ql = new THREE.Quaternion().setFromEuler(e); pv.set(p.x + off.x, base + (sit ? 0.5 : 0.43) * s, p.z + off.z); if (sit) pv.add(new THREE.Vector3(0, 0, 0.3 * s).applyQuaternion(q)); m4.compose(pv, ql, sc); legs.setMatrixAt(i * 2 + k, m4); }
      e.set(up, yaw, sway); q.setFromEuler(e); pv.set(p.x, base + (1.66 - sit) * s, p.z); m4.compose(pv, q, sc); head.setMatrixAt(i, m4); pv.y += 0.02 * s; pv.add(new THREE.Vector3(0, 0, -0.012 * s).applyQuaternion(q)); m4.compose(pv, q, sc); hair.setMatrixAt(i, m4);
      for (const k of [0, 1]) { const side = k ? 1 : -1; const raise = (o.act === 'cheer' || o.act === 'wave') ? -2.5 + 0.4 * Math.sin(tt * 7 + p.ph + k) : o.act === 'point' && k && i % 3 === 0 ? -2.2 : (o.sit ? -0.6 : 0.05); e.set(raise, yaw, side * 0.12); const qa = new THREE.Quaternion().setFromEuler(e); off.set(side * 0.27 * s, 0, 0).applyQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(0, yaw, 0))); pv.set(p.x + off.x, base + (1.45 - sit) * s, p.z + off.z); m4.compose(pv, qa, sc); m4.multiply(new THREE.Matrix4().makeTranslation(0, -0.27, 0)); arm.setMatrixAt(i * 2 + k, m4); }
    });
    for (const m of [body, legs, head, hair, arm]) m.instanceMatrix.needsUpdate = true;
  });  return { group: g, people };
}

// ---------- control room: tiered rows of consoles with live screens, a big wall display, seated and standing people ----------
// controlRoom({ rows, perRow, wall: (ctx, w, h, t) => {} | media id, people: true, haze, era: '1970'|'modern', lights })
export function controlRoom(S, o = {}) {
  const g = new THREE.Group(); (o.parent || S.scene).add(g); const R = RNG('mcc', o.seed ?? S.key);
  const rows = o.rows ?? 4, per = o.perRow ?? 6, W = per * 2.2 + 4, D = rows * 3.4 + 8;
  const floor = mesh(new THREE.PlaneGeometry(W + 6, D + 6), mat({ color: '#3d3b38', rough: 0.9 })); floor.rotation.x = -Math.PI / 2; g.add(floor);
  const wallM = mat({ color: o.wallColor || '#6f7472', rough: 0.9 });
  const back = mesh(new THREE.PlaneGeometry(W + 6, 9), wallM); back.position.set(0, 4.5, D / 2 + 2); back.rotation.y = Math.PI; g.add(back);
  for (const s of [-1, 1]) { const side = mesh(new THREE.PlaneGeometry(D + 6, 9), wallM); side.position.set(s * (W / 2 + 3), 4.5, 0); side.rotation.y = -s * Math.PI / 2; g.add(side); }
  const front = mesh(new THREE.PlaneGeometry(W + 6, 9), mat({ color: '#2a2c2e', rough: 0.9 })); front.position.set(0, 4.5, -D / 2 - 2.5); g.add(front);
  const ceil = mesh(new THREE.PlaneGeometry(W + 6, D + 6), mat({ color: '#8e918d', rough: 0.9 })); ceil.rotation.x = Math.PI / 2; ceil.position.y = 7.5; g.add(ceil);
  // fluorescent strips
  if (o.lights !== false) { const lightM = glow('#f4f6ef', 1.4); for (let z = -D / 2; z < D / 2; z += 3) for (let x = -W / 2 + 2; x < W / 2; x += 4) { const l = mesh(geo.box(2.4, 0.06, 0.35), lightM, { cast: false }); l.position.set(x, 7.45, z); g.add(l); } }
  // the big wall display(s)
  const scrW = Math.min(W * 0.62, 16), scrH = scrW * 0.42;
  let wallTex = null, wcv = null, wcx = null;
  if (typeof o.wall === 'string') wallTex = S.mediaTexture(o.wall);
  else { wcv = document.createElement('canvas'); wcv.width = 1024; wcv.height = Math.round(1024 * scrH / scrW); wcx = wcv.getContext('2d'); wallTex = new THREE.CanvasTexture(wcv); wallTex.colorSpace = THREE.SRGBColorSpace; }
  const wallK = o.lights === false ? 2.2 : 1.25; const wall = mesh(new THREE.PlaneGeometry(scrW, scrH), new THREE.MeshBasicMaterial({ map: wallTex, color: new THREE.Color(wallK, wallK, wallK), toneMapped: true, fog: false }), { cast: false }); wall.position.set(0, 4.6, -D / 2 - 2.4); g.add(wall);
  for (const s of [-1, 1]) { const side = mesh(new THREE.PlaneGeometry(scrW * 0.38, scrH * 0.75), new THREE.MeshBasicMaterial({ color: new THREE.Color('#0d2a1c').multiplyScalar(1.4), fog: false }), { cast: false }); side.position.set(s * (scrW * 0.72), 4.4, -D / 2 - 2.4); g.add(side); }
  // console rows on rising tiers
  const conM = mat({ color: o.consoleColor || '#8b8f86', rough: 0.6, metal: 0.2 }), topM = mat({ color: '#3a3d3b', rough: 0.7 });
  const screens = [];
  const scrTex = canvasTex(`crt|${o.seed ?? 0}`, 256, 192, (x, w, h) => { x.fillStyle = '#04130a'; x.fillRect(0, 0, w, h); x.fillStyle = '#7dffb0'; x.font = '15px monospace'; const RR = RNG('crt', o.seed ?? 0); for (let i = 0; i < 11; i++) x.fillText(Array.from({ length: 22 }, () => (RR.f() < 0.2 ? ' ' : '0123456789ABCDEF:.-'[Math.floor(RR.f() * 18)])).join(''), 8, 18 + i * 16); });
  const scrM = new THREE.MeshBasicMaterial({ map: scrTex, color: new THREE.Color(1.6, 1.6, 1.6), fog: false });
  for (let r = 0; r < rows; r++) {
    const z = -D / 2 + 3 + r * 3.4, y0 = r * 0.45;
    if (r) { const tier = mesh(geo.box(W, y0, 3.4), mat({ color: '#454340', rough: 0.9 })); tier.position.set(0, y0 / 2, z + 0.4); g.add(tier); }
    for (let c = 0; c < per; c++) {
      const x = (c - (per - 1) / 2) * 2.2;
      const body = mesh(geo.box(2.05, 1.05, 0.9), conM); body.position.set(x, y0 + 0.52, z); g.add(body);
      const slope = mesh(geo.box(2.05, 0.9, 0.12), topM); slope.position.set(x, y0 + 1.35, z - 0.25); slope.rotation.x = -0.35; g.add(slope);
      for (const dx of [-0.5, 0.5]) { const sc = mesh(geo.plane(0.72, 0.54), scrM, { cast: false }); sc.position.set(x + dx, y0 + 1.42, z - 0.17); sc.rotation.x = -0.35; sc.rotation.y = Math.PI; g.add(sc); screens.push(sc); }
    }
  }
  // people at the consoles (instanced crowd: seated look at the screens, some standing behind)
  let people = null;
  if (o.people !== false) {
    const sp = [];
    for (let r = 0; r < rows; r++) for (let c = 0; c < per; c++) { if (R.f() < 0.15) continue; sp.push([(c - (per - 1) / 2) * 2.2 + R.r(-0.3, 0.3), r * 0.45, -D / 2 + 3 + r * 3.4 + 0.95]); }
    const seated = crowd(S, { count: sp.length, seed: 'mcc' + (o.seed ?? ''), colors: ['#f2f0ea', '#e9edf2', '#dfe4ea', '#f5f3ee', '#cfd6dd', '#2f3a4c'], act: o.act || 'idle', sit: o.act !== 'cheer', lookAt: o.lookAt || [0, 4.6, -D / 2 - 2.4], parent: g, scale: 1 });
    seated.people.forEach((p, i) => { p.x = sp[i][0]; p.z = sp[i][2]; p.y = sp[i][1]; });
    const standN = o.standing ?? 6; const st = crowd(S, { count: standN, seed: 'mccs' + (o.seed ?? ''), colors: ['#f2f0ea', '#2e3440', '#d9dde2', '#3a3a3f'], act: o.act || 'idle', lookAt: o.lookAt || [0, 4.6, -D / 2 - 2.4], parent: g });
    st.people.forEach((p, i) => { const r = R.i(0, rows - 1); p.x = R.r(-W / 2 + 1, W / 2 - 1); p.z = -D / 2 + 3 + r * 3.4 + 1.9; p.y = r * 0.45; });
    people = { seated, standing: st };
  }
  if (wcx) S.every((t) => { (o.wall || defaultWall)(wcx, wcv.width, wcv.height, t); wallTex.needsUpdate = true; });
  S.every((t) => { const f = 1 + 0.05 * Math.sin((S.t0 + t) * 50); scrM.color.setScalar(1.6 * f); });
  return { group: g, wall, size: [W, D], people, wallAt: [0, 4.6, -D / 2 - 2.4] };
}
function defaultWall(x, w, h, t) { // a world map plot with a moving trace, like an old projection display
  x.fillStyle = '#06140e'; x.fillRect(0, 0, w, h); x.strokeStyle = 'rgba(120,255,170,0.25)'; x.lineWidth = 1;
  for (let i = 0; i <= 12; i++) { x.beginPath(); x.moveTo(i * w / 12, 0); x.lineTo(i * w / 12, h); x.stroke(); } for (let j = 0; j <= 6; j++) { x.beginPath(); x.moveTo(0, j * h / 6); x.lineTo(w, j * h / 6); x.stroke(); }
  x.strokeStyle = '#9dffc4'; x.lineWidth = 3; x.beginPath(); for (let i = 0; i <= 200; i++) { const u = i / 200; const px = u * w, py = h / 2 + Math.sin(u * Math.PI * 2 + 0.6) * h * 0.3; if (u > (t * 0.06) % 1 + 0.3) break; i ? x.lineTo(px, py) : x.moveTo(px, py); } x.stroke();
}
