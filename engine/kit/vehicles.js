// event-reel vehicles: procedural models with moving parts, built from primitives (no downloaded models).
// Every vehicle faces +z with +y up, in metres. S.vehicle(kind, opts) returns a Vehicle: { group, parts, pos(), fly(), at() }.
// Kinds: jet (2 or 4 engines, generic livery), rocket (three-stage moon rocket), csm, lm, stack (csm + lm docked),
// capsule (re-entry capsule, chutes and heat-shield glow), ship (grey recovery ship). Add new kinds to KINDS.
import * as THREE from 'three';
import { mat, glow, flat, geo, mesh, group, canvasTex, RNG, clamp, lerp, EASE, DEG, v3, css, shade } from './core.js';

const KINDS = {};
export const VEHICLE_KINDS = () => Object.keys(KINDS);

// ---------- helpers ----------
function lathe(profile, seg = 48) { // profile: [[r, y], ...] bottom to top; returns geometry around +y
  return new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)), seg);
}
function planform(pts, thick = 0.5, bevel = 0.18) { // wing-like slab from a polygon in the (x, z) plane, thickness along y
  const s = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z)));
  const g = new THREE.ExtrudeGeometry(s, { depth: thick, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel * 0.8, bevelSegments: 3, curveSegments: 4 });
  g.rotateX(-Math.PI / 2); g.translate(0, -thick / 2, 0); g.computeVertexNormals(); return g;
}
const metal = (c = '#c9ced4', rough = 0.35) => mat({ color: c, rough, metal: 0.85 });
const paint = (c, rough = 0.32) => mat({ color: c, rough, metal: 0.05, clearcoat: 0.6, clearcoatRough: 0.25 });

class Vehicle {
  constructor(S, kind, root, parts = {}, o = {}) {
    this.S = S; this.kind = kind; this.group = new THREE.Group(); this.group.add(root); this.root = root; this.parts = parts; this.o = o;
    this.group.position.set(...(o.at || [0, 0, 0]));
    this.group.rotation.order = 'YXZ'; this.group.rotation.set((o.pitch ?? 0) * DEG, (o.face ?? 0) * DEG, (o.roll ?? 0) * DEG);
    if (o.scale) this.group.scale.setScalar(o.scale);
    (o.parent || S.scene).add(this.group);
    if (root.userData.update) S.every((t) => root.userData.update(t));
  }
  pos() { return this.group.getWorldPosition(new THREE.Vector3()); }
  // fly({ path: [[x,y,z]...], t0, t1, ease, bank: 1, pitchFollow: true, roll: deg | t => deg, speedUp })
  fly(o) {
    const S = this.S, curve = new THREE.CatmullRomCurve3(o.path.map(v3), false, 'centripetal');
    const t0 = S.T(o.t0, 0), t1 = S.T(o.t1, S.dur), e = EASE[o.ease || 'linear'];
    const q = new THREE.Quaternion(), m4 = new THREE.Matrix4(), up = new THREE.Vector3(0, 1, 0), fwd = new THREE.Vector3(), prevTan = new THREE.Vector3();
    S.every((t) => {
      const k = e(clamp((t - t0) / Math.max(1e-3, t1 - t0))), u = clamp(k, 0, 1);
      const p = curve.getPointAt(u); this.group.position.copy(p);
      const tan = curve.getTangentAt(Math.min(0.999, Math.max(0.001, u))).normalize();
      if (o.level) { tan.y = 0; tan.normalize(); }
      m4.lookAt(new THREE.Vector3(0, 0, 0), tan.clone().negate(), up); q.setFromRotationMatrix(m4);
      // bank into turns: signed curvature in the horizontal plane
      let bank = 0; if (o.bank) { const a = curve.getTangentAt(Math.max(0, u - 0.02)), b = curve.getTangentAt(Math.min(1, u + 0.02)); const cross = a.x * b.z - a.z * b.x; bank = clamp(-cross * 40 * o.bank, -0.8, 0.8); }
      const roll = (typeof o.roll === 'function' ? o.roll(t) : o.roll ?? 0) * DEG + bank, pitchAdd = (typeof o.pitch === 'function' ? o.pitch(t) : o.pitch ?? 0) * DEG;
      this.group.quaternion.copy(q).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-pitchAdd, 0, roll)));
    });
    return this;
  }
  // move straight between two points (no path curvature)
  slide(o) { return this.fly({ ...o, path: [o.from, o.to] }); }
  every(fn) { this.S.every(fn); return this; }
}

export function vehicle(S, kind, o = {}) {
  const mk = KINDS[kind]; if (!mk) throw new Error(`no vehicle "${kind}" (have: ${Object.keys(KINDS).join(', ')})`);
  const { root, parts } = mk(S, o);
  return new Vehicle(S, kind, root, parts, o);
}

// ---------- jet airliner ----------
// livery: { body, belly, stripe, stripe2, tail, name, nameColor, emblem: 'arcs' | 'band' | 'none' }
function liveryTex(L, hump) {
  return canvasTex(`livery|${JSON.stringify(L)}|${hump}`, 2048, 1024, (x, w, h) => {
    // u (x axis) runs around the fuselage starting at the top going to the right side; v (y axis, flipped) runs tail -> nose
    x.fillStyle = L.body; x.fillRect(0, 0, w, h);
    const band = (u0, u1, c) => { x.fillStyle = c; x.fillRect(u0 * w, 0, (u1 - u0) * w, h); };
    band(0.38, 0.62, L.belly); // lower half
    // cheat line just under the windows on both sides
    for (const side of [0.25, 0.75]) {
      const dir = side < 0.5 ? 1 : -1;
      band(side + dir * 0.045 - 0.006, side + dir * 0.045 + 0.006, L.stripe);
      if (L.stripe2) band(side + dir * 0.062 - 0.004, side + dir * 0.062 + 0.004, L.stripe2);
    }
    // windows (v from 0.18 to 0.86 of the length), the cockpit at the nose
    x.fillStyle = '#1a2230';
    for (const side of [0.25, 0.75]) {
      for (let v = 0.2; v < 0.84; v += 0.0105) { if (Math.abs(v - 0.5) < 0.012 || Math.abs(v - 0.31) < 0.01 || Math.abs(v - 0.7) < 0.01) continue; x.beginPath(); x.roundRect(side * w - 7, (1 - v) * h - 4, 14, 8, 3.5); x.fill(); }
      if (hump) for (let v = 0.7; v < 0.86; v += 0.012) { const u = side + (side < 0.5 ? -0.07 : 0.07); x.beginPath(); x.roundRect(u * w - 6, (1 - v) * h - 3.5, 12, 7, 3); x.fill(); }
      // doors
      x.strokeStyle = 'rgba(60,70,80,0.5)'; x.lineWidth = 2; for (const v of [0.31, 0.5, 0.7, 0.84]) x.strokeRect(side * w - 12, (1 - v) * h - 9, 24, 18);
    }
    // cockpit windscreen band near the nose top
    x.fillStyle = '#0f1520'; for (const du of [-0.06, -0.03, 0.03, 0.06]) { x.beginPath(); x.roundRect((0.0 + du) * w + (du < 0 ? w : 0) - 18, (1 - 0.955) * h - 8, 36, 14, 4); x.fill(); }
    // name on both sides, written along the length
    if (L.name) for (const side of [0.25, 0.75]) {
      x.save(); const u = side + (side < 0.5 ? -0.02 : 0.02); x.translate(u * w, (1 - 0.55) * h); x.rotate(side < 0.5 ? -Math.PI / 2 : Math.PI / 2);
      x.font = `700 46px ERCond, Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillStyle = L.nameColor || L.stripe; x.scale(1, 1.2); x.fillText(L.name.toUpperCase().split('').join(' '), 0, 0); x.restore();
    }
  }, { repeat: [1, 1], aniso: 8 });
}
function tailTex(L) {
  return canvasTex(`tail|${JSON.stringify(L)}`, 512, 512, (x, w, h) => {
    x.fillStyle = L.tail; x.fillRect(0, 0, w, h);
    if (L.emblem !== 'none') { // an abstract emblem: three rising arcs (made up, not any real airline's mark)
      x.strokeStyle = L.emblemColor || '#ffffff'; x.lineCap = 'round';
      for (let i = 0; i < 3; i++) { x.lineWidth = 16 - i * 3; x.beginPath(); x.arc(w * 0.45, h * 0.95, w * (0.22 + i * 0.12), -Math.PI * 0.85, -Math.PI * 0.35); x.stroke(); }
    }
  });
}
KINDS.jet = (S, o = {}) => {
  const L = { body: '#f3f5f7', belly: '#c4cad1', stripe: '#1d3f78', stripe2: '#3ba7c9', tail: '#1d3f78', name: '', emblem: 'arcs', ...(o.livery || {}) };
  const four = (o.engines ?? 4) === 4, hump = o.hump ?? four, len = four ? 70 : 44, R0 = four ? 3.25 : 2.0, span = four ? 64 : 35;
  const root = new THREE.Group(), parts = { engines: [], fans: [], gear: [], doors: [], flaps: [] };
  const zt = -len / 2, zn = len / 2;
  // fuselage: lathe around y, then rotated so y -> +z (nose), with the tail swept up and the nose drooped a touch
  const prof = [];
  const N = 40; for (let i = 0; i <= N; i++) { const k = i / N, z = zt + k * len; let r = R0;
    if (k < 0.24) r = R0 * Math.pow(Math.sin((k / 0.24) * Math.PI / 2), 0.85) * 0.94 + R0 * 0.06 * (k / 0.24);
    if (k > 0.86) r = R0 * Math.sqrt(Math.max(0, 1 - Math.pow((k - 0.86) / 0.14, 2)));
    prof.push([r, z]); }
  const fg = lathe(prof, 56); fg.rotateX(Math.PI / 2); // lathe axis y -> z (y up)
  { const p = fg.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); let dy = 0; if (z < zt + len * 0.24) dy = Math.pow((zt + len * 0.24 - z) / (len * 0.24), 2) * R0 * 0.55; if (z > zt + len * 0.9) dy = -Math.pow((z - (zt + len * 0.9)) / (len * 0.1), 2) * R0 * 0.25; p.setY(i, p.getY(i) + dy); } fg.computeVertexNormals(); }
  // UVs: u around (atan2), v along the length
  { const p = fg.attributes.position, uv = fg.attributes.uv; for (let i = 0; i < p.count; i++) { const a = Math.atan2(p.getX(i), p.getY(i)); uv.setXY(i, ((a / (Math.PI * 2)) + 1) % 1, (p.getZ(i) - zt) / len); } }
  const bodyMat = mat({ color: '#ffffff', map: liveryTex(L, hump), rough: 0.3, clearcoat: 0.6, clearcoatRough: 0.2 });
  const fus = mesh(fg, bodyMat); root.add(fus); parts.fuselage = fus;
  if (hump) { const hg = new THREE.SphereGeometry(1, 40, 24); const hm = mesh(hg, paint(L.body)); hm.scale.set(R0 * 0.72, R0 * 0.62, len * 0.17); hm.position.set(0, R0 * 0.72, zn - len * 0.2); root.add(hm); parts.hump = hm;
    // upper deck windows
    for (const sx of [-1, 1]) for (let i = 0; i < 9; i++) { const w = mesh(geo.box(0.05, 0.3, 0.34), mat({ color: '#1a2230', rough: 0.2 })); const z = zn - len * 0.27 + i * 0.95; w.position.set(sx * R0 * 0.7, R0 * 1.0, z); root.add(w); } }
  // wings
  const wy = -R0 * 0.45, wz = four ? 1.5 : 1.0;
  const wingPts = (s) => four ? [[s * 2.5, 9], [s * 32, -14], [s * 32, -17.2], [s * 12, -11], [s * 2.5, -6]] : [[s * 1.8, 5.5], [s * 17.5, -6.5], [s * 17.5, -8.4], [s * 6, -5.2], [s * 1.8, -3.2]];
  for (const s of [-1, 1]) {
    const pts = wingPts(s); if (s < 0) pts.reverse();
    const wg = planform(pts, four ? 0.55 : 0.4, 0.22), wm = mesh(wg, paint(L.body === '#f3f5f7' ? '#e7eaee' : L.body));
    wm.position.set(0, wy, wz); wm.rotation.z = s * 5.5 * DEG; root.add(wm);
    // trailing-edge flap panels (rotate down with flaps)
    const fl = new THREE.Group(); fl.position.set(s * (four ? 13 : 7.5), wy - 0.1, wz - (four ? 10.5 : 4.9)); fl.rotation.z = s * 5.5 * DEG; fl.rotation.y = -s * 22 * DEG; root.add(fl);
    const fp = mesh(geo.box(four ? 13 : 7, 0.25, 2.2), metal('#d6dadf', 0.4)); fp.position.set(0, 0, -1.0); fl.add(fp); parts.flaps.push(fl);
    if (o.winglets !== false && !four) { const wl = mesh(planform([[0, 0], [0, -1.6], [0.3, -2.4], [0.3, -0.6]], 0.15, 0.05), paint(L.tail)); wl.rotation.z = s * Math.PI / 2; wl.position.set(s * 17.5, wy + 1.8, wz - 6.6); root.add(wl); }
  }
  // tail: fin + stabilisers
  const finPts = four ? [[0, -22], [13, -33], [13, -37.2], [0, -35.2]] : [[0, -13.5], [8.5, -19.5], [8.5, -22], [0, -21.4]];
  const fin = mesh(planform(finPts, 0.5, 0.2), mat({ color: '#ffffff', map: tailTex(L), rough: 0.3, clearcoat: 0.5 }));
  fin.rotation.z = Math.PI / 2; fin.position.set(0, R0 * 0.5, 0); root.add(fin); parts.fin = fin;
  // remap fin UVs to its bounding box so the emblem shows
  { const g = fin.geometry, p = g.attributes.position, uv = g.attributes.uv; g.computeBoundingBox(); const b = g.boundingBox; for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - b.min.x) / (b.max.x - b.min.x), (p.getZ(i) - b.min.z) / (b.max.z - b.min.z)); uv.needsUpdate = true; }
  for (const s of [-1, 1]) { const pts = four ? [[s * 1.0, -27.5], [s * 11.5, -34.5], [s * 11.5, -36.5], [s * 3.5, -34], [s * 1.0, -33]] : [[s * 0.8, -16], [s * 7.2, -20.5], [s * 7.2, -21.8], [s * 2.5, -20.2], [s * 0.8, -19.8]]; if (s < 0) pts.reverse(); const st = mesh(planform(pts, 0.32, 0.12), paint('#e7eaee')); st.position.y = R0 * 0.35; st.rotation.z = s * 6 * DEG; root.add(st); }
  // engines: nacelle lathe + fan + spinner + pylon
  const engX = four ? [-19.5, -10.8, 10.8, 19.5] : [-6.8, 6.8];
  engX.forEach((ex, i) => {
    const e = new THREE.Group(), sz = four ? 1 : 0.95; const sweep = Math.abs(ex) * (four ? 0.62 : 0.6);
    e.position.set(ex, wy - (four ? 2.0 : 1.7), wz + (four ? 6.5 : 4.4) - sweep); root.add(e);
    const ng = lathe([[1.25, -3.6], [1.42, -2.8], [1.5, -0.5], [1.45, 1.6], [1.32, 2.6], [1.2, 3.0], [1.05, 3.05], [1.12, 2.7]].map(([r, y]) => [r * sz, y * sz]), 40); ng.rotateX(Math.PI / 2);
    const cowl = mesh(ng, paint(o.cowl || L.body)); cowl.material.side = THREE.DoubleSide; e.add(cowl);
    const lip = mesh(geo.torus(1.13 * sz, 0.1 * sz, 10, 40), metal('#d8dde3', 0.25)); lip.position.z = 3.0 * sz; e.add(lip);
    const fan = new THREE.Group(); fan.position.z = 2.3 * sz; e.add(fan);
    const disk = mesh(geo.cyl(1.08 * sz, 1.08 * sz, 0.1, 40), mat({ color: '#2a2e33', rough: 0.55, metal: 0.6 })); disk.rotation.x = Math.PI / 2; fan.add(disk);
    for (let b = 0; b < 22; b++) { const bl = mesh(geo.box(0.12 * sz, 0.95 * sz, 0.05), metal('#8f969e', 0.3)); bl.position.y = 0.5 * sz; const hold = new THREE.Group(); hold.rotation.z = (b / 22) * Math.PI * 2; bl.rotation.y = 0.5; hold.add(bl); hold.position.z = 0.08; fan.add(hold); }
    const sp = mesh(geo.cone(0.36 * sz, 0.8 * sz, 24), mat({ color: '#e9ecef', rough: 0.3, metal: 0.5 })); sp.rotation.x = Math.PI / 2; sp.position.z = 0.45 * sz; fan.add(sp);
    const ex2 = mesh(geo.cone(0.62 * sz, 1.6 * sz, 24), metal('#6c7177', 0.4)); ex2.rotation.x = -Math.PI / 2; ex2.position.z = -4.2 * sz; e.add(ex2);
    const pyl = mesh(geo.box(0.45, 1.6, 4.2 * sz), paint(L.body)); pyl.position.set(0, 1.45 * sz, -0.5); e.add(pyl);
    parts.engines.push(e); parts.fans.push(fan);
  });
  // landing gear: nose + mains (bogies), retract with gear(k)
  const tire = mat({ color: '#1b1c1e', rough: 0.85 }), chrome = metal('#d9dde2', 0.2);
  const wheel = () => { const w = mesh(geo.cyl(0.62, 0.62, 0.42, 22), tire); w.rotation.z = Math.PI / 2; const hub = mesh(geo.cyl(0.32, 0.32, 0.44, 16), metal('#b5bac0', 0.3)); hub.rotation.z = Math.PI / 2; const g = new THREE.Group(); g.add(w, hub); return g; };
  const leg = (x, z, nWheels, h) => {
    const piv = new THREE.Group(); piv.position.set(x, -R0 * 0.75, z); root.add(piv);
    const st = mesh(geo.cyl(0.18, 0.18, h, 12), chrome); st.position.y = -h / 2; piv.add(st);
    const bog = new THREE.Group(); bog.position.y = -h; piv.add(bog);
    const rows = nWheels / 2; for (let r = 0; r < rows; r++) for (const sx of [-0.45, 0.45]) { const w = wheel(); w.position.set(sx, 0, (r - (rows - 1) / 2) * 1.45); bog.add(w); }
    if (rows > 1) { const beam = mesh(geo.box(0.22, 0.22, rows * 1.45), chrome); bog.add(beam); }
    parts.gear.push(piv); return piv;
  };
  leg(0, zn - len * 0.12, 2, R0 * 0.95);
  if (four) { for (const x of [-1.6, 1.6]) leg(x, -2.5, 4, R0 * 1.0); for (const x of [-5.5, 5.5]) leg(x, wz - 2.5, 4, R0 * 1.0 - 0.3); }
  else for (const x of [-3.2, 3.2]) leg(x, wz - 3.2, 2, R0 * 1.1);
  // gear doors (open while the gear moves)
  for (const x of [-2.2, 2.2]) { const d = mesh(geo.box(0.12, 1.6, 4.2), paint(L.belly)); d.position.set(x, -R0 * 0.82, -2.5); root.add(d); parts.doors.push(d); }
  // anti-collision beacons and nav lights
  const beacon = mesh(geo.sphere(0.22, 12, 8), glow('#ff3b2f', 3)); beacon.position.set(0, R0 * 1.0, 4); root.add(beacon);
  const navL = mesh(geo.sphere(0.25, 10, 8), glow('#ff2a2a', 3)), navR = mesh(geo.sphere(0.25, 10, 8), glow('#2aff6a', 3));
  navL.position.set(-span / 2, wy + 0.3, wz - (four ? 14.5 : 6.8)); navR.position.set(span / 2, wy + 0.3, wz - (four ? 14.5 : 6.8)); root.add(navL, navR);
  parts.beacon = beacon;
  const gearK = typeof o.gear === 'function' ? o.gear : () => (o.gear ?? 1);
  const flapK = typeof o.flaps === 'function' ? o.flaps : () => (o.flaps ?? 0.3);
  root.userData.update = (t) => {
    const g = clamp(gearK(t)); // 1 = down, 0 = up
    parts.gear.forEach((p, i) => { p.rotation.x = (1 - g) * (i === 0 ? -1.75 : 1.65); p.visible = g > 0.02; });
    parts.doors.forEach((d, i) => { const open = Math.sin(Math.PI * clamp(g)) ; d.rotation.z = (i ? -1 : 1) * open * 1.2; });
    parts.flaps.forEach((f) => { f.children[0].rotation.x = flapK(t) * 0.55; });
    for (const f of parts.fans) f.rotation.z = (S.t0 + t) * (o.fanSpin ?? 28);
    if (beacon.material.color && !beacon.material.userData.ghost) beacon.material.color.setScalar(Math.floor((S.t0 + t) * 1.3) % 2 ? 3 : 0.3);
  };
  root.scale.setScalar(o.size ? o.size / len : 1);
  parts.len = len; parts.span = span; parts.wing = { y: wy, z: wz };
  return { root, parts };
};

// ---------- moon rocket (three stages + spacecraft + escape tower) ----------
function rollTex(key, black = '#151515', white = '#f2f2ee', marks = true) {
  return canvasTex(`roll|${key}`, 1024, 1024, (x, w, h) => {
    x.fillStyle = white; x.fillRect(0, 0, w, h);
    x.fillStyle = black; // roll pattern: alternating black panels on the lower part
    if (key === 'sic') { for (let i = 0; i < 4; i++) { if (i % 2) x.fillRect(i * w / 4, h * 0.0, w / 4, h * 0.38); } x.fillRect(0, h * 0.0, w, h * 0.012); x.fillRect(0, h * 0.93, w, h * 0.07); for (let i = 0; i < 8; i++) x.fillRect(i * w / 8 + w / 16 - 4, h * 0.38, 8, h * 0.55); }
    if (key === 'sii') { x.fillRect(0, h * 0.86, w, h * 0.14); x.fillRect(0, 0, w, h * 0.03); for (let i = 0; i < 4; i++) if (i % 2) x.fillRect(i * w / 4, h * 0.03, w / 4, h * 0.1); }
    if (key === 'sivb') { for (let i = 0; i < 4; i++) if (i % 2 === 0) x.fillRect(i * w / 4, h * 0.0, w / 4, h * 0.22); x.fillRect(0, h * 0.95, w, h * 0.05); }
    if (marks && key === 'sic') { x.save(); x.translate(w * 0.125, h * 0.68); x.rotate(-Math.PI / 2); x.fillStyle = black; x.font = '700 72px ERCond, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText('U  N  I  T  E  D', 0, -30); x.fillText('S  T  A  T  E  S', 0, 50); x.restore(); }
    // panel lines
    x.strokeStyle = 'rgba(0,0,0,0.12)'; x.lineWidth = 2; for (let i = 0; i < 16; i++) { x.beginPath(); x.moveTo(0, i * h / 16); x.lineTo(w, i * h / 16); x.stroke(); }
  });
}
function cylUV(g) { return g; }
KINDS.rocket = (S, o = {}) => {
  const root = new THREE.Group(), parts = { engines: [], stages: [] };
  const sic = mesh(geo.cyl(5, 5, 42, 48, true), mat({ color: '#ffffff', map: rollTex('sic', '#141414', '#f1f1ec', o.markings !== false), rough: 0.55 })); sic.position.y = 21; sic.material.side = THREE.DoubleSide; root.add(sic);
  const cap1 = mesh(geo.cyl(5, 5, 0.3, 48), mat({ color: '#2a2a2a', rough: 0.6 })); cap1.position.y = 0.15; root.add(cap1);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, fin = mesh(planform([[0, 0], [0, 7], [2.4, 2.8], [2.4, 0]], 0.35, 0.1), mat({ color: '#141414', rough: 0.6 })); fin.rotation.set(Math.PI / 2, 0, 0); const h = new THREE.Group(); h.rotation.y = a; fin.rotation.z = Math.PI / 2; fin.position.set(4.9, -0.2, 0); h.add(fin); root.add(h);
    const fair = mesh(geo.cone(1.25, 8, 20), mat({ color: '#f1f1ec', rough: 0.5 })); fair.position.set(Math.cos(a) * 4.6, 2.8, Math.sin(a) * 4.6); fair.rotation.x = Math.PI; root.add(fair); }
  // five engine bells
  const bell = mat({ color: '#2b2b2b', rough: 0.4, metal: 0.7 });
  for (const [x, z] of [[0, 0], [2.6, 2.6], [-2.6, 2.6], [2.6, -2.6], [-2.6, -2.6]]) { const b = mesh(lathe([[1.9, 0], [1.4, 1.2], [0.7, 3.0], [0.75, 3.4]], 32), bell); b.material.side = THREE.DoubleSide; b.position.set(x, -3.3, z); root.add(b); parts.engines.push(b); }
  const inter = mesh(geo.cyl(5, 5, 5.5, 48), mat({ color: '#d9d9d2', rough: 0.6 })); inter.position.y = 44.75; root.add(inter);
  const sii = mesh(geo.cyl(5, 5, 24.8, 48, true), mat({ color: '#ffffff', map: rollTex('sii'), rough: 0.55 })); sii.position.y = 59.9; root.add(sii);
  const ad = mesh(geo.cyl(3.3, 5, 4.2, 48), mat({ color: '#f1f1ec', rough: 0.55 })); ad.position.y = 74.4; root.add(ad);
  const sivb = mesh(geo.cyl(3.3, 3.3, 17.8, 40, true), mat({ color: '#ffffff', map: rollTex('sivb'), rough: 0.55 })); sivb.position.y = 85.4; root.add(sivb);
  const iu = mesh(geo.cyl(3.3, 3.3, 0.9, 40), mat({ color: '#cfcfc8', rough: 0.5, metal: 0.3 })); iu.position.y = 94.75; root.add(iu);
  const sla = mesh(geo.cyl(1.96, 3.3, 8.5, 40), mat({ color: '#e8e8e2', rough: 0.55 })); sla.position.y = 99.45; root.add(sla);
  const sm = mesh(geo.cyl(1.96, 1.96, 3.2, 40), mat({ color: '#dcdcd6', rough: 0.5 })); sm.position.y = 105.3; root.add(sm);
  const cm = mesh(geo.cyl(0.35, 1.96, 3.4, 40), metal('#e9ecef', 0.25)); cm.position.y = 108.6; root.add(cm);
  // escape tower: lattice + motor
  const tower = new THREE.Group(); tower.position.y = 110.3; root.add(tower);
  const red = mat({ color: '#b0261e', rough: 0.5 });
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; const r = mesh(geo.cyl(0.06, 0.06, 3.2, 6), red); r.position.set(Math.cos(a) * 0.5, 1.6, Math.sin(a) * 0.5); r.rotation.set(Math.sin(a) * 0.12, 0, -Math.cos(a) * 0.12); tower.add(r); }
  const mot = mesh(geo.cyl(0.33, 0.33, 4.6, 20), mat({ color: '#e6e6df', rough: 0.5 })); mot.position.y = 5.4; tower.add(mot);
  const tip = mesh(geo.cone(0.33, 1.4, 20), mat({ color: '#b0261e', rough: 0.5 })); tip.position.y = 8.4; tower.add(tip);
  parts.top = 120;
  // flame + glow, on with fire(k)
  const fl = flameMesh(S, { len: o.flameLen ?? 40, radius: 7.5 }); fl.rotation.x = Math.PI; fl.position.y = -3.5; root.add(fl); parts.flame = fl;
  const fk = typeof o.fire === 'function' ? o.fire : () => (o.fire ?? 0);
  root.userData.update = (t) => { const k = clamp(fk(t)); fl.visible = k > 0.01; fl.scale.set(0.6 + 0.4 * k, k, 0.6 + 0.4 * k); fl.userData.time = S.t0 + t; fl.userData.k = k; fl.material.uniforms.time.value = S.t0 + t; fl.material.uniforms.k.value = k; };
  return { root, parts };
};
// a flame: an additive cone with a flickering gradient, pointing down (-y)
export function flameMesh(S, { len = 20, radius = 3, color = '#ffd28a', core = '#ffffff' } = {}) {
  const g = new THREE.ConeGeometry(radius, len, 32, 16, true); g.translate(0, -len / 2, 0); g.rotateX(Math.PI); // bright narrow end at the origin, widening and fading toward +y (rotate the mesh to aim it)
  const m = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, fog: false,
    uniforms: { time: { value: 0 }, k: { value: 1 }, c1: { value: new THREE.Color(core) }, c2: { value: new THREE.Color(color) }, c3: { value: new THREE.Color('#ff6a2a') }, len: { value: len } },
    vertexShader: `varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main(){ vUv = uv; vN = normalize(normalMatrix*normal); vec4 mv = modelViewMatrix*vec4(position,1.0); vV = normalize(-mv.xyz); gl_Position = projectionMatrix*mv; }`,
    fragmentShader: `uniform float time, k; uniform vec3 c1,c2,c3; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
      float h(float n){ return fract(sin(n)*43758.5453); } float nz(float x){ float i=floor(x); float f=fract(x); return mix(h(i),h(i+1.0),f*f*(3.0-2.0*f)); }
      void main(){ float y = clamp(vUv.y, 0.0, 1.0); float edge = pow(clamp(abs(dot(normalize(vN + vec3(1e-4)), normalize(vV + vec3(1e-4)))), 0.0, 1.0), 1.5);
        float fl = 0.75 + 0.25*nz(time*23.0 + y*9.0) ; float a = smoothstep(0.0, 0.12, y) * pow(y, 0.7) * edge * fl * k;
        vec3 c = mix(c3, c2, smoothstep(0.2, 0.7, y)); c = mix(c, c1, smoothstep(0.75, 1.0, y)*edge);
        a = clamp(a, 0.0, 1.0); gl_FragColor = vec4(c*2.6*a, a); }`,
  });
  const me = new THREE.Mesh(g, m); me.frustumCulled = false; return me;
}

// ---------- Apollo-style command + service module ----------
function smTex() {
  return canvasTex('smtex', 1024, 512, (x, w, h) => {
    x.fillStyle = '#d8dbde'; x.fillRect(0, 0, w, h);
    // radiator panels: light vertical stripes, sector lines
    for (let i = 0; i < 6; i++) { x.fillStyle = 'rgba(0,0,0,0.12)'; x.fillRect(i * w / 6 - 2, 0, 4, h); }
    for (let i = 0; i < 48; i++) { x.fillStyle = i % 2 ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.05)'; x.fillRect(i * w / 48, h * 0.1, w / 96, h * 0.8); }
    x.fillStyle = 'rgba(0,0,0,0.25)'; x.fillRect(0, h * 0.08, w, 3); x.fillRect(0, h * 0.92, w, 3);
  });
}
function smShell(S, o = {}) {
  const g = new THREE.Group();
  const shellMat = o.material || mat({ color: '#ffffff', map: smTex(), rough: 0.4, metal: 0.6 });
  // the service module shell: 6 sector panels so one can be missing (damaged: sector 4 blown off)
  for (let s = 0; s < 6; s++) { if (o.missing === s) continue; const pg = new THREE.CylinderGeometry(1.96, 1.96, 7.0, 10, 1, true, s * Math.PI / 3, Math.PI / 3); const p = mesh(pg, shellMat); p.material.side = THREE.DoubleSide; p.position.y = 0; g.add(p); }
  const top = mesh(geo.cyl(1.96, 1.96, 0.12, 40), metal('#c9cdd2', 0.35)); top.position.y = 3.5; g.add(top);
  const bot = mesh(geo.cyl(1.96, 1.96, 0.12, 40), metal('#9ea3a8', 0.4)); bot.position.y = -3.5; g.add(bot);
  // engine bell
  const b = mesh(lathe([[1.25, 0], [0.9, 0.9], [0.45, 2.3], [0.5, 2.8]], 32), mat({ color: '#6d6f71', rough: 0.35, metal: 0.8 })); b.material.side = THREE.DoubleSide; b.rotation.x = Math.PI; b.position.y = -3.4; g.add(b);
  // RCS quads at 4 points
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4, q = new THREE.Group(); q.position.set(Math.cos(a) * 2.0, 1.6, Math.sin(a) * 2.0); q.rotation.y = -a; g.add(q);
    q.add(mesh(geo.box(0.25, 0.9, 0.6), metal('#b7bcc1', 0.35))); for (const [dx, dy, dz] of [[0, 0.6, 0], [0, -0.6, 0], [0.0, 0, 0.42], [0, 0, -0.42]]) { const n = mesh(geo.cone(0.09, 0.25, 10), mat({ color: '#3a3a3a', metal: 0.6, rough: 0.4 })); n.position.set(0.1 + dx, dy, dz); if (dy) n.rotation.z = dy > 0 ? 0 : Math.PI; else n.rotation.x = dz > 0 ? Math.PI / 2 : -Math.PI / 2; q.add(n); } }
  // high-gain antenna on a boom
  const hg = new THREE.Group(); hg.position.set(0, -3.3, -1.9); g.add(hg);
  const boom = mesh(geo.cyl(0.05, 0.05, 1.4, 8), metal('#a8adb2')); boom.rotation.x = Math.PI / 2; boom.position.z = -0.6; hg.add(boom);
  for (const [dx, dy] of [[-0.35, -0.35], [0.35, -0.35], [-0.35, 0.35], [0.35, 0.35]]) { const d = mesh(new THREE.SphereGeometry(0.33, 16, 8, 0, Math.PI * 2, 0, 0.9), mat({ color: '#f0f0ea', rough: 0.6 })); d.material.side = THREE.DoubleSide; d.position.set(dx, dy, -1.3); d.rotation.x = -Math.PI / 2; hg.add(d); }
  return g;
}
function cmMesh(o = {}) {
  const g = new THREE.Group();
  const shell = mesh(lathe([[1.96, 0], [1.9, 0.25], [1.2, 1.9], [0.45, 3.1], [0.35, 3.25], [0.0, 3.3]], 48), o.material || metal('#eef0f2', 0.18));
  g.add(shell);
  const shield = mesh(new THREE.SphereGeometry(4.7, 48, 10, 0, Math.PI * 2, Math.PI - 0.43, 0.43), o.shieldMat || mat({ color: '#8a5a32', rough: 0.7, metal: 0.2 })); shield.position.y = 4.33; g.add(shield);
  // windows + hatch
  for (const a of [-0.55, 0.55]) { const w = mesh(geo.box(0.32, 0.26, 0.05), mat({ color: '#10161f', rough: 0.15, metal: 0.3 })); const h = new THREE.Group(); h.rotation.y = a; w.position.set(0, 1.55, 1.42); w.rotation.x = -0.56; h.add(w); g.add(h); }
  const probe = mesh(geo.cyl(0.05, 0.12, 0.9, 10), metal('#9aa0a6')); probe.position.y = 3.7; g.add(probe);
  return g;
}
KINDS.csm = (S, o = {}) => {
  const root = new THREE.Group(), parts = {};
  const sm = smShell(S, { missing: o.damaged ? 3 : null, material: o.smMaterial }); sm.position.y = -3.6; root.add(sm); parts.sm = sm;
  const cm = cmMesh(o); cm.position.y = 0; root.add(cm); parts.cm = cm;
  // the inside of the service module: fuel cells, oxygen and hydrogen tanks (seen in cutaways or when damaged)
  const inside = new THREE.Group(); inside.position.y = -3.6; root.add(inside); parts.inside = inside;
  const tankMat = metal('#c7ccd1', 0.3);
  parts.o2 = [];
  for (const [i, y] of [[0, 1.3], [1, 0.3]]) { const tk = mesh(geo.sphere(0.36, 24, 16), o.tankMat || tankMat); tk.position.set(-0.5 * 1.15, y, -0.866 * 1.15); inside.add(tk); parts.o2.push(tk); } // oxygen tanks sit in the bay that loses its panel (sector 4)
  for (const y of [-0.9, -1.8]) { const tk = mesh(geo.sphere(0.45, 24, 16), o.tankMat || tankMat); tk.position.set(Math.cos(-0.6) * 0.8, y, Math.sin(-0.6) * 0.8); inside.add(tk); }
  for (let i = 0; i < 3; i++) { const fc = mesh(geo.cyl(0.32, 0.32, 1.1, 16), metal('#b8bcc0')); fc.position.set(-0.6 + i * 0.6, 2.4, 0.4); inside.add(fc); }
  inside.visible = !!(o.damaged || o.inside);
  // damage: a hole where sector 4 was, frayed foil and a drifting cloud are made by fx.vent
  return { root, parts };
};
// ---------- Apollo-style lunar module ----------
function foilTex(key = 'foil', base = '#c9a34a') {
  return canvasTex(`foil|${key}`, 512, 512, (x, w, h) => {
    x.fillStyle = base; x.fillRect(0, 0, w, h); const R = RNG('foil', key);
    for (let i = 0; i < 520; i++) { const c = R.f(); x.fillStyle = c < 0.4 ? 'rgba(255,240,180,0.35)' : c < 0.75 ? 'rgba(90,60,10,0.3)' : 'rgba(30,20,5,0.35)'; x.beginPath(); const px = R.f() * w, py = R.f() * h; x.moveTo(px, py); for (let k = 0; k < 4; k++) x.lineTo(px + R.r(-40, 40), py + R.r(-40, 40)); x.closePath(); x.fill(); }
  });
}
KINDS.lm = (S, o = {}) => {
  const root = new THREE.Group(), parts = {};
  const gold = mat({ color: '#ffffff', map: foilTex('lm'), rough: 0.35, metal: 0.85 });
  const desc = mesh(new THREE.CylinderGeometry(2.1, 2.1, 1.7, 8), gold); desc.position.y = 1.6; root.add(desc);
  // legs with footpads
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 8 * 0, dx = Math.cos(a), dz = Math.sin(a);
    const leg = mesh(geo.cyl(0.08, 0.08, 3.0, 8), metal('#d7b45c', 0.3)); leg.position.set(dx * 2.75, 0.85, dz * 2.75); leg.rotation.set(dz * 0.55, 0, -dx * 0.55); root.add(leg);
    const pad = mesh(geo.cyl(0.45, 0.35, 0.12, 16), metal('#cfa84f', 0.3)); pad.position.set(dx * 3.45, -0.35, dz * 3.45); root.add(pad); }
  const bell = mesh(lathe([[0.75, 0], [0.55, 0.7], [0.4, 1.2]], 24), mat({ color: '#5b5b5b', metal: 0.7, rough: 0.4 })); bell.rotation.x = Math.PI; bell.position.y = 0.75; root.add(bell);
  // ascent stage: faceted grey cabin with dark panels, windows and a docking tunnel
  const asc = new THREE.Group(); asc.position.y = 2.45; root.add(asc); parts.ascent = asc;
  const cab = mesh(new THREE.CylinderGeometry(1.55, 1.75, 1.9, 6), mat({ color: '#b9bdc0', rough: 0.45, metal: 0.55 })); cab.position.y = 1.0; cab.rotation.y = Math.PI / 6; asc.add(cab);
  const front = mesh(geo.box(1.9, 1.5, 0.9), mat({ color: '#8f9396', rough: 0.4, metal: 0.6 })); front.position.set(0, 1.05, 1.25); asc.add(front);
  for (const sx of [-0.45, 0.45]) { const w = mesh(geo.box(0.5, 0.42, 0.05), mat({ color: '#0d1117', rough: 0.1 })); w.position.set(sx, 1.45, 1.72); w.rotation.y = sx * -0.5; asc.add(w); }
  const blk = mesh(geo.box(1.0, 0.8, 0.1), mat({ color: '#1d1f22', rough: 0.6 })); blk.position.set(1.45, 1.0, 0.0); blk.rotation.y = Math.PI / 2; asc.add(blk);
  const tun = mesh(geo.cyl(0.5, 0.55, 0.6, 20), metal('#c5c9cc')); tun.position.y = 2.25; asc.add(tun); parts.port = tun;
  const ant = mesh(new THREE.SphereGeometry(0.4, 14, 8, 0, Math.PI * 2, 0, 1.0), mat({ color: '#f1f1ea', rough: 0.6 })); ant.material.side = THREE.DoubleSide; ant.position.set(-1.2, 2.3, -0.6); ant.rotation.z = 0.8; asc.add(ant);
  for (let i = 0; i < 4; i++) { const a = i * Math.PI / 2 + Math.PI / 4; const q = mesh(geo.box(0.25, 0.25, 0.5), metal('#a8acb0')); q.position.set(Math.cos(a) * 1.75, 1.6, Math.sin(a) * 1.75); asc.add(q); }
  return { root, parts };
};
// CSM docked to the LM (nose to nose), the stack used for the trip to the Moon
KINDS.stack = (S, o = {}) => {
  const root = new THREE.Group(), parts = {};
  const c = KINDS.csm(S, o), l = KINDS.lm(S, o);
  c.root.position.y = 0; root.add(c.root);
  l.root.rotation.x = Math.PI; l.root.position.y = 3.3 + 0.6 + 4.75 + 0.2; root.add(l.root);
  root.rotation.x = Math.PI / 2; // lie along +z: CM nose forward, LM in front
  const wrap = new THREE.Group(); wrap.add(root);
  wrap.userData.update = (t) => { if (c.root.userData.update) c.root.userData.update(t); };
  parts.csm = c.parts; parts.lm = l.parts; parts.inner = root;
  return { root: wrap, parts };
};
// ---------- re-entry capsule with chutes ----------
function chuteTex() { return canvasTex('chute', 512, 256, (x, w, h) => { for (let i = 0; i < 16; i++) { x.fillStyle = i % 2 ? '#f4f1ea' : '#e2622d'; x.fillRect(i * w / 16, 0, w / 16 + 1, h); } x.fillStyle = 'rgba(255,255,255,0.9)'; x.fillRect(0, h * 0.82, w, h * 0.06); }); }
KINDS.capsule = (S, o = {}) => {
  const root = new THREE.Group(), parts = {};
  const scorch = o.scorched ? canvasTex('scorch', 512, 256, (x, w, h) => { const g = x.createLinearGradient(0, 0, 0, h); g.addColorStop(0, '#8d8577'); g.addColorStop(1, '#4a3f35'); x.fillStyle = g; x.fillRect(0, 0, w, h); const R = RNG('scorch'); for (let i = 0; i < 260; i++) { x.fillStyle = `rgba(${R.f() < 0.5 ? '30,22,15' : '190,180,165'},${R.r(0.05, 0.25)})`; x.fillRect(R.f() * w, R.f() * h * 0.3, R.r(1, 4), R.r(20, 140)); } }) : null;
  const cm = cmMesh({ material: o.scorched ? mat({ color: '#ffffff', map: scorch, rough: 0.55, metal: 0.45 }) : undefined, shieldMat: o.scorched ? mat({ color: '#3a2a1e', rough: 0.85 }) : undefined }); root.add(cm); parts.cm = cm;
  if (o.collar) { const col = mesh(geo.torus(2.05, 0.32, 12, 48), mat({ color: '#d9692a', rough: 0.7 })); col.rotation.x = Math.PI / 2; col.position.y = 0.35; root.add(col); }
  if (o.beacon) { const bc = mesh(geo.sphere(0.12, 10, 8), glow('#ffffff', 4)); bc.position.y = 3.75; root.add(bc); S.every((t) => { bc.visible = Math.floor((S.t0 + t) * 1.5) % 2 === 0; }); }
  // plasma glow around the heat shield during re-entry (heat(k))
  const pg = new THREE.SphereGeometry(3.0, 32, 16, 0, Math.PI * 2, Math.PI * 0.45, Math.PI * 0.55);
  const plasma = mesh(pg, glow('#ff8a3c', 2.0, { opacity: 0.4, additive: true, side: THREE.DoubleSide }), { cast: false, receive: false }); plasma.position.y = 1.3; plasma.scale.set(0.95, 0.9, 0.95); root.add(plasma); parts.plasma = plasma;
  const trail = flameMesh(S, { len: 30, radius: 2.4, color: '#ff8a4a', core: '#fff0d0' }); trail.position.y = -0.2; root.add(trail); parts.trail = trail; // a hot wake streaming behind the capsule
  // three main chutes
  const chutes = new THREE.Group(); root.add(chutes); parts.chutes = chutes;
  const cm2 = mat({ color: '#ffffff', map: chuteTex(), rough: 0.8, side: THREE.DoubleSide });
  for (let i = 0; i < 3; i++) { const a = i * Math.PI * 2 / 3, c = new THREE.Group(); c.position.set(Math.cos(a) * 6.5, 22, Math.sin(a) * 6.5); c.rotation.set(Math.sin(a) * 0.28, 0, -Math.cos(a) * 0.28); chutes.add(c);
    const can = mesh(new THREE.SphereGeometry(6.2, 32, 10, 0, Math.PI * 2, 0, 1.05), cm2); can.scale.y = 0.62; c.add(can);
    const lines = new THREE.BufferGeometry(); const pts = []; for (let k = 0; k < 16; k++) { const b = k / 16 * Math.PI * 2; pts.push(Math.cos(b) * 5.4, 1.2, Math.sin(b) * 5.4, -Math.cos(a) * 6.5 * 0.0, -19, 0); } lines.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
    const ln = new THREE.LineSegments(lines, new THREE.LineBasicMaterial({ color: '#d8d4ca', transparent: true, opacity: 0.7 })); c.add(ln); }
  const heatK = typeof o.heat === 'function' ? o.heat : () => (o.heat ?? 0), chuteK = typeof o.chutes === 'function' ? o.chutes : () => (o.chutes ?? 0);
  root.userData.update = (t) => {
    const h = clamp(heatK(t)), c = clamp(chuteK(t));
    plasma.visible = trail.visible = h > 0.01; plasma.material.opacity = 0.38 * h; trail.material.uniforms.k.value = 0.55 * h; trail.material.uniforms.time.value = S.t0 + t; trail.scale.set(1, 0.6 + 0.4 * h, 1);
    chutes.visible = c > 0.01; chutes.scale.setScalar(0.2 + 0.8 * EASE.back(c)); chutes.rotation.y = (S.t0 + t) * 0.15;
  };
  return { root, parts };
};
// ---------- grey recovery ship (generic) ----------
KINDS.ship = (S, o = {}) => {
  const root = new THREE.Group(), parts = {}, grey = mat({ color: o.color || '#7d858c', rough: 0.6, metal: 0.2 }), dark = mat({ color: '#4d5257', rough: 0.7 });
  const L = o.length ?? 180, B = L * 0.15;
  const hs = new THREE.Shape(); hs.moveTo(-B / 2, -L / 2); hs.lineTo(B / 2, -L / 2); hs.lineTo(B / 2, L * 0.3); hs.quadraticCurveTo(B / 2, L * 0.46, 0, L / 2); hs.quadraticCurveTo(-B / 2, L * 0.46, -B / 2, L * 0.3); hs.closePath();
  const hull = new THREE.ExtrudeGeometry(hs, { depth: L * 0.09, bevelEnabled: false }); hull.rotateX(-Math.PI / 2); hull.translate(0, -L * 0.05, 0);
  root.add(mesh(hull, grey));
  const deck = mesh(geo.box(B * 1.05, 0.6, L * 0.92), dark); deck.position.set(0, L * 0.042, -L * 0.02); root.add(deck);
  const isl = mesh(geo.box(B * 0.18, L * 0.08, L * 0.14), grey); isl.position.set(B * 0.4, L * 0.085, -L * 0.05); root.add(isl);
  const mast = mesh(geo.cyl(0.5, 0.8, L * 0.12, 8), grey); mast.position.set(B * 0.4, L * 0.17, -L * 0.05); root.add(mast);
  for (let i = 0; i < 5; i++) { const ln = mesh(geo.box(0.5, 0.05, L * 0.8), mat({ color: '#d9d9d0', rough: 0.6 })); ln.position.set(-B * 0.2 + i * 0.01, L * 0.0455, -L * 0.02); if (i) break; root.add(ln); }
  return { root, parts };
};
