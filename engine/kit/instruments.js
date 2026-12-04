// event-reel instruments: dials with moving needles (round or vertical tape meters), panels, guarded toggle switches,
// warning lamps, a low-poly hand that reaches, points and flips, throttle levers, and screens (CRT or TV) that show
// archive images or live-drawn canvases.
import * as THREE from 'three';
import { mat, glow, flat, geo, mesh, canvasTex, RNG, clamp, lerp, EASE, v3, DEG, css } from './core.js';

const fnOf = (S, v) => (typeof v === 'function' ? v : Array.isArray(v) ? keysFn(S, v) : () => v ?? 0);
// keys [[time|word, value], ...] -> eased value at t
export function keysFn(S, keys) { const K = keys.map(([a, v]) => [S.T(a, 0), v]).sort((a, b) => a[0] - b[0]); return (t) => { if (t <= K[0][0]) return K[0][1]; for (let i = 1; i < K.length; i++) if (t < K[i][0]) { const a = K[i - 1], b = K[i]; return lerp(a[1], b[1], EASE.inOut((t - a[0]) / Math.max(1e-3, b[0] - a[0]))); } return K[K.length - 1][1]; }; }

function screw(sz) { const g = new THREE.Group(); const h = mesh(geo.cyl(sz, sz, sz * 0.4, 16), mat({ color: '#9aa1a8', metal: 0.9, rough: 0.3 })); h.rotation.x = Math.PI / 2; g.add(h); const sl = mesh(geo.box(sz * 1.5, sz * 0.25, sz * 0.3), mat({ color: '#3a3d40', rough: 0.6 })); sl.position.z = sz * 0.2; g.add(sl); return g; }

// ---------- dials ----------
function dialTex(o) {
  const key = JSON.stringify({ ...o, value: 0 });
  return canvasTex(`dial|${key}`, 1024, 1024, (x, w, h) => {
    const cx = w / 2, cy = h / 2, R = w * 0.46, a0 = (o.start ?? -135) * DEG, a1 = (o.end ?? 135) * DEG;
    const face = o.face === 'white' ? '#ece9e1' : '#0c0d0f', ink = o.face === 'white' ? '#141414' : '#f2f2ee';
    x.fillStyle = o.style === 'square' ? '#15171a' : '#0b0c0e'; x.fillRect(0, 0, w, h);
    x.fillStyle = face; x.beginPath(); x.arc(cx, cy, R, 0, Math.PI * 2); x.fill();
    const ang = (v) => a0 + (a1 - a0) * (v - o.min) / (o.max - o.min) - Math.PI / 2;
    for (const [f, t, c] of o.ranges || []) { x.strokeStyle = c; x.lineWidth = R * 0.05; x.beginPath(); x.arc(cx, cy, R * 0.86, ang(f), ang(t)); x.stroke(); }
    const minor = o.minor ?? (o.max - o.min) / 50, major = o.major ?? (o.max - o.min) / 10;
    x.strokeStyle = ink; x.lineCap = 'butt';
    for (let v = o.min; v <= o.max + 1e-6; v += minor) { const isM = Math.abs((v - o.min) / major - Math.round((v - o.min) / major)) < 1e-6, a = ang(v); x.lineWidth = isM ? R * 0.022 : R * 0.01; const r0 = isM ? R * 0.78 : R * 0.84; x.beginPath(); x.moveTo(cx + Math.cos(a) * r0, cy + Math.sin(a) * r0); x.lineTo(cx + Math.cos(a) * R * 0.93, cy + Math.sin(a) * R * 0.93); x.stroke(); }
    x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'middle'; x.font = `700 ${Math.round(R * (o.numberSize ?? 0.19))}px ERCap, Arial`;
    const nums = o.numbers || (() => { const a = []; for (let v = o.min; v <= o.max + 1e-6; v += o.numberStep ?? major) a.push(v); return a; })();
    for (const v of nums) { const a = ang(v); x.fillText(String(Math.round(v * 100) / 100), cx + Math.cos(a) * R * 0.62, cy + Math.sin(a) * R * 0.62); }
    x.font = `700 ${Math.round(R * 0.12)}px ERCond, Arial`; if (o.label) x.fillText(o.label.toUpperCase(), cx, cy - R * 0.3);
    x.font = `600 ${Math.round(R * 0.075)}px ERCondSemi, Arial`; if (o.unit) x.fillText(o.unit.toUpperCase(), cx, cy + R * 0.3);
  });
}
function tapeTex(o) {
  return canvasTex(`tape|${JSON.stringify({ ...o, value: 0 })}`, 256, 1024, (x, w, h) => {
    x.fillStyle = '#101113'; x.fillRect(0, 0, w, h);
    x.fillStyle = '#e9e6dc'; x.fillRect(w * 0.18, h * 0.06, w * 0.64, h * 0.82);
    const y = (v) => h * 0.86 - (h * 0.78) * (v - o.min) / (o.max - o.min);
    for (const [f, t, c] of o.ranges || []) { x.fillStyle = c; x.fillRect(w * 0.7, y(t), w * 0.1, y(f) - y(t)); }
    x.strokeStyle = '#151515'; x.fillStyle = '#151515'; x.textAlign = 'left'; x.textBaseline = 'middle';
    const minor = o.minor ?? (o.max - o.min) / 20, major = o.major ?? (o.max - o.min) / 5;
    for (let v = o.min; v <= o.max + 1e-6; v += minor) { const isM = Math.abs((v - o.min) / major - Math.round((v - o.min) / major)) < 1e-6; x.lineWidth = isM ? 4 : 2; x.beginPath(); x.moveTo(w * 0.2, y(v)); x.lineTo(w * (isM ? 0.42 : 0.32), y(v)); x.stroke(); if (isM) { x.font = '700 40px ERCap, Arial'; x.fillText(String(Math.round(v)), w * 0.45, y(v)); } }
    x.fillStyle = '#e9e6dc'; x.textAlign = 'center'; x.font = '700 40px ERCond, Arial'; x.fillText((o.label || '').toUpperCase(), w / 2, h * 0.93);
    x.font = '600 30px ERCondSemi, Arial'; x.fillText((o.unit || '').toUpperCase(), w / 2, h * 0.03);
  });
}
// gauge({ at, size, face: 'black'|'white', style: 'round'|'tape', min, max, major, minor, label, unit, value: n | t=>n | [[at, v]...], bug, ranges, parent, rot })
export function gauge(S, o = {}) {
  const g = new THREE.Group(), sz = o.size ?? 1, val = fnOf(S, o.value), spec = { min: o.min ?? 0, max: o.max ?? 100, start: o.start, end: o.end, major: o.major, minor: o.minor, label: o.label, unit: o.unit, ranges: o.ranges, numbers: o.numbers, numberStep: o.numberStep, face: o.face, style: o.style };
  g.position.set(...(o.at || [0, 0, 0])); if (o.rot) g.rotation.set(...o.rot.map((d) => d * DEG));
  if (o.style === 'tape') {
    const bez = mesh(geo.rbox(0.36 * sz, 1.25 * sz, 0.12 * sz, 0.02 * sz), mat({ color: '#1c1e21', rough: 0.5, metal: 0.4 })); g.add(bez);
    const face = mesh(geo.plane(0.3 * sz, 1.17 * sz), mat({ color: '#ffffff', map: tapeTex(spec), rough: 0.6 })); face.position.z = 0.062 * sz; g.add(face);
    const ptr = new THREE.Group(); g.add(ptr); const tri = mesh(geo.cone(0.035 * sz, 0.09 * sz, 3), glow(o.pointer || '#ff7a1a', 1.6)); tri.rotation.z = -Math.PI / 2; tri.position.set(-0.085 * sz, 0, 0.075 * sz); ptr.add(tri);
    const bar = mesh(geo.box(0.17 * sz, 0.008 * sz, 0.005 * sz), glow(o.pointer || '#ff7a1a', 1.4)); bar.position.set(0.0, 0, 0.068 * sz); ptr.add(bar);
    const yOf = (v) => (-0.86 + 0.78 * 2 * 0 + 0) || 0; // (kept simple below)
    S.every((t) => { const v = clamp(val(t), spec.min, spec.max), k = (v - spec.min) / (spec.max - spec.min); ptr.position.y = (-0.5 + 0.14 + k * 0.78) * 1.17 * sz - 0.0 * yOf(v); });
  } else {
    const sq = o.style === 'square';
    const bez = sq ? mesh(geo.rbox(1.12 * sz, 1.12 * sz, 0.16 * sz, 0.08 * sz), mat({ color: '#1a1c1f', rough: 0.45, metal: 0.5 })) : mesh(geo.cyl(0.56 * sz, 0.6 * sz, 0.16 * sz, 48), mat({ color: '#1a1c1f', rough: 0.45, metal: 0.5 }));
    if (!sq) bez.rotation.x = Math.PI / 2; g.add(bez);
    if (sq) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const s = screw(0.028 * sz); s.position.set(sx * 0.47 * sz, sy * 0.47 * sz, 0.085 * sz); g.add(s); }
    const face = mesh(new THREE.CircleGeometry(0.47 * sz, 64), mat({ color: '#ffffff', map: dialTex(spec), rough: 0.7 })); face.position.z = 0.081 * sz; g.add(face);
    // needle on a pivot
    const piv = new THREE.Group(); piv.position.z = 0.1 * sz; g.add(piv);
    const nsh = new THREE.Shape(); nsh.moveTo(-0.014 * sz, -0.07 * sz); nsh.lineTo(0.014 * sz, -0.07 * sz); nsh.lineTo(0.006 * sz, 0.4 * sz); nsh.lineTo(-0.006 * sz, 0.4 * sz); nsh.closePath();
    const nd = mesh(new THREE.ExtrudeGeometry(nsh, { depth: 0.008 * sz, bevelEnabled: false }), mat({ color: o.needle || '#f4f1e8', rough: 0.4, emissive: o.needle || '#f4f1e8', emissiveIntensity: 0.25 })); piv.add(nd);
    const cap = mesh(geo.cyl(0.04 * sz, 0.04 * sz, 0.03 * sz, 24), mat({ color: '#202225', metal: 0.6, rough: 0.3 })); cap.rotation.x = Math.PI / 2; cap.position.z = 0.012 * sz; piv.add(cap);
    const a0 = (o.start ?? -135) * DEG, a1 = (o.end ?? 135) * DEG, angOf = (v) => -(a0 + (a1 - a0) * (clamp(v, spec.min - (spec.max - spec.min) * 0.04, spec.max) - spec.min) / (spec.max - spec.min));
    if (o.bug != null) { const bug = new THREE.Group(); bug.position.z = 0.09 * sz; g.add(bug); const b = mesh(geo.box(0.045 * sz, 0.1 * sz, 0.01 * sz), glow('#ffc21a', 1.3)); b.position.y = 0.43 * sz; bug.add(b); S.every((t) => { bug.rotation.z = angOf(typeof o.bug === 'function' ? o.bug(t) : o.bug); }); }
    S.every((t) => { const v = val(t) + (o.jitter ? Math.sin((S.t0 + t) * 37) * o.jitter : 0); piv.rotation.z = angOf(v); });
  }
  // glass with a soft reflection
  const glass = mesh(o.style === 'tape' ? geo.plane(0.32 * sz, 1.19 * sz) : new THREE.CircleGeometry(0.5 * sz, 48), mat({ color: '#ffffff', rough: 0.05, metal: 0, opacity: 0.07, env: 2 }), { cast: false }); glass.position.z = 0.13 * sz; g.add(glass);
  (o.parent || S.scene).add(g);
  return g;
}

// ---------- panels ----------
function panelTex(o) {
  return canvasTex(`panel|${JSON.stringify(o)}`, 1024, Math.round(1024 * (o.h / o.w)), (x, w, h) => {
    x.fillStyle = o.color || '#5b6066'; x.fillRect(0, 0, w, h);
    const R = RNG('panel', o.seed ?? 0); for (let i = 0; i < 1800; i++) { x.fillStyle = `rgba(${R.f() < 0.5 ? '0,0,0' : '255,255,255'},${R.r(0.01, 0.035)})`; x.fillRect(R.f() * w, R.f() * h, R.r(1, 3), R.r(1, 3)); }
    x.strokeStyle = 'rgba(0,0,0,0.35)'; x.lineWidth = 3; for (const b of o.boxes || []) { x.strokeRect(b[0] * w, b[1] * h, b[2] * w, b[3] * h); }
    x.fillStyle = o.ink || '#f1efe8'; x.textAlign = 'center'; x.textBaseline = 'middle';
    for (const L of o.labels || []) { x.font = `${L.bold === false ? 600 : 700} ${Math.round((L.size ?? 0.03) * w)}px ${L.bold === false ? 'ERCondSemi' : 'ERCond'}, Arial`; if ('letterSpacing' in x) x.letterSpacing = `${Math.round((L.size ?? 0.03) * w * 0.08)}px`; x.fillText(L.text.toUpperCase(), L.x * w, L.y * h); }
  });
}
// panel({ at, w, h, color, labels: [{ text, x, y, size }], boxes, rot, screws, details: n (small decorative switches and lamps) })
export function panel(S, o = {}) {
  const g = new THREE.Group(), w = o.w ?? 4, h = o.h ?? 2.5; g.position.set(...(o.at || [0, 0, 0])); if (o.rot) g.rotation.set(...o.rot.map((d) => d * DEG));
  const p = mesh(geo.box(w, h, 0.08), mat({ color: '#ffffff', map: panelTex({ w, h, color: o.color, labels: o.labels, boxes: o.boxes, ink: o.ink, seed: o.seed }), rough: 0.62, metal: 0.25 })); p.position.z = -0.04; g.add(p);
  if (o.screws !== false) for (const [sx, sy] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) { const s = screw(0.03 * Math.min(w, h)); s.position.set(sx * (w / 2 - 0.08), sy * (h / 2 - 0.08), 0.01); g.add(s); }
  if (o.details) { const R = RNG('det', o.seed ?? 0); const sw = new THREE.InstancedMesh(geo.cyl(0.012, 0.012, 0.09, 8), mat({ color: '#d9dde2', metal: 0.9, rough: 0.25 }), o.details), lp = new THREE.InstancedMesh(geo.rbox(0.09, 0.05, 0.03, 0.01), mat({ color: '#2b2f33', rough: 0.5 }), o.details); const m4 = new THREE.Matrix4(), q = new THREE.Quaternion();
    for (let i = 0; i < o.details; i++) { const px = R.r(-0.45, 0.45) * w, py = R.r(-0.45, 0.45) * h; if ((o.clear || []).some((c) => Math.abs(px - c[0]) < c[2] && Math.abs(py - c[1]) < c[3])) { m4.makeScale(0, 0, 0); sw.setMatrixAt(i, m4); lp.setMatrixAt(i, m4); continue; } q.setFromEuler(new THREE.Euler(Math.PI / 2 + R.r(-0.5, 0.5), 0, 0)); m4.compose(new THREE.Vector3(px, py, 0.045), q, new THREE.Vector3(1, 1, 1)); sw.setMatrixAt(i, m4); m4.compose(new THREE.Vector3(px, py - 0.07, 0.015), new THREE.Quaternion(), new THREE.Vector3(1, 1, 1)); lp.setMatrixAt(i, m4); }
    g.add(sw, lp); }
  (o.parent || S.scene).add(g); return g;
}
// toggle({ at, flip: word|sec, from: 'down'|'up', guard, label, size, parent, rot }) -> { group, tip() } (tip = world point of the bat handle)
export function toggle(S, o = {}) {
  const g = new THREE.Group(), sz = o.size ?? 1; g.position.set(...(o.at || [0, 0, 0])); if (o.rot) g.rotation.set(...o.rot.map((d) => d * DEG));
  const base = mesh(geo.rbox(0.12 * sz, 0.16 * sz, 0.03 * sz, 0.01 * sz), mat({ color: '#2a2d31', rough: 0.45, metal: 0.5 })); g.add(base);
  const nut = mesh(geo.cyl(0.03 * sz, 0.03 * sz, 0.03 * sz, 6), mat({ color: '#c9ced3', metal: 0.9, rough: 0.25 })); nut.rotation.x = Math.PI / 2; nut.position.z = 0.025 * sz; g.add(nut);
  const piv = new THREE.Group(); piv.position.z = 0.035 * sz; g.add(piv);
  const bat = mesh(geo.cyl(0.012 * sz, 0.018 * sz, 0.13 * sz, 12), mat({ color: '#e3e6ea', metal: 0.95, rough: 0.18 })); bat.position.y = 0.065 * sz; piv.add(bat);
  const knob = mesh(geo.sphere(0.02 * sz, 12, 8), mat({ color: '#eef0f2', metal: 0.95, rough: 0.15 })); knob.position.y = 0.13 * sz; piv.add(knob);
  if (o.guard) { const gm = mat({ color: '#c9ced3', metal: 0.9, rough: 0.3 }); for (const sx of [-1, 1]) { const r = mesh(geo.box(0.012 * sz, 0.03 * sz, 0.16 * sz), gm); r.position.set(sx * 0.06 * sz, 0.0, 0.08 * sz); g.add(r); } const top = mesh(geo.box(0.13 * sz, 0.03 * sz, 0.012 * sz), gm); top.position.set(0, 0, 0.16 * sz); g.add(top); }
  if (o.label) { const lt = canvasTex(`tlabel|${o.label}`, 256, 64, (x, w, h) => { x.fillStyle = '#ffffff'; x.font = '700 40px ERCond, Arial'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(o.label.toUpperCase(), w / 2, h / 2); }); const lbl = mesh(geo.plane(0.24 * sz, 0.06 * sz), new THREE.MeshBasicMaterial({ map: lt, transparent: true })); lbl.position.set(0, -0.13 * sz, 0.002); g.add(lbl); }
  const up = 0.55, dn = -0.55, from = o.from === 'up' ? up : dn, to = o.from === 'up' ? dn : up, tf = o.flip != null ? S.T(o.flip) : 1e9;
  S.every((t) => { const k = EASE.back(clamp((t - tf) / 0.12)); piv.rotation.x = -lerp(from, to, k); });
  (o.parent || S.scene).add(g);
  return { group: g, tip: () => knob.getWorldPosition(new THREE.Vector3()), flipAt: tf };
}
// lamp({ at, w, h, text, on: word|sec | t=>bool, color, blink }) an annunciator light
export function lamp(S, o = {}) {
  const g = new THREE.Group(), w = o.w ?? 0.5, h = o.h ?? 0.28; g.position.set(...(o.at || [0, 0, 0])); if (o.rot) g.rotation.set(...o.rot.map((d) => d * DEG));
  const col = o.color || '#ff3b2f';
  const tex = canvasTex(`lamp|${o.text}|${col}`, 256, Math.round(256 * h / w), (x, W, H) => { x.fillStyle = '#ffffff'; x.fillRect(0, 0, W, H); x.fillStyle = '#000000'; x.font = `700 ${Math.round(H * 0.32)}px ERCond, Arial`; x.textAlign = 'center'; x.textBaseline = 'middle'; const lines = (o.text || '').toUpperCase().split('\n'); lines.forEach((l, i) => x.fillText(l, W / 2, H / 2 + (i - (lines.length - 1) / 2) * H * 0.36)); });
  const frame = mesh(geo.rbox(w + 0.05, h + 0.05, 0.06, 0.01), mat({ color: '#1f2124', rough: 0.5 })); g.add(frame);
  const offM = new THREE.MeshStandardMaterial({ color: new THREE.Color(col).multiplyScalar(0.25), map: tex, roughness: 0.4 });
  const onM = new THREE.MeshBasicMaterial({ color: new THREE.Color(col).multiplyScalar(2.4), map: tex });
  const face = mesh(geo.plane(w, h), offM); face.position.z = 0.032; g.add(face);
  const isOn = typeof o.on === 'function' ? o.on : (t) => t >= S.T(o.on ?? 1e9) && (o.off == null || t < S.T(o.off));
  S.every((t) => { const on = isOn(t) && (!o.blink || Math.floor((S.t0 + t) * o.blink * 2) % 2 === 0); face.material = on ? onM : offM; });
  (o.parent || S.scene).add(g); return g;
}

// ---------- the hand ----------
// hand({ skin, sleeve, at, path: [[x,y,z]...] with t0/t1, pose: 'point'|'press'|'grip'|'flat', push: { at, dist }, side: 'right'|'left', scale, aim: [x,y,z] })
export function hand(S, o = {}) {
  const sk = mat({ color: o.skin || '#e2b48f', rough: 0.55 }), sl = mat({ color: o.sleeve || '#c9ccd0', rough: 0.85 }), sz = o.scale ?? 1;
  const g = new THREE.Group(), wrist = new THREE.Group(); g.add(wrist);
  const palm = mesh(geo.rbox(0.085, 0.022, 0.095, 0.012), sk); palm.position.set(0, 0, 0.055); wrist.add(palm);
  const fingers = [];
  const mkFinger = (x, len, r, z0, yaw = 0) => { const root = new THREE.Group(); root.position.set(x, 0, z0); root.rotation.y = yaw; wrist.add(root); let parent = root; const segs = []; for (const k of [0.45, 0.32, 0.26]) { const seg = new THREE.Group(); parent.add(seg); const c = mesh(geo.capsule(r, len * k, 4, 8), sk); c.rotation.x = Math.PI / 2; c.position.z = len * k / 2; seg.add(c); segs.push(seg); const nx = new THREE.Group(); nx.position.z = len * k; seg.add(nx); parent = nx; } fingers.push(segs); return segs; };
  const idx = mkFinger(0.03, 0.085, 0.0095, 0.1), mid = mkFinger(0.01, 0.092, 0.0098, 0.102), rin = mkFinger(-0.01, 0.086, 0.0093, 0.1), pin = mkFinger(-0.03, 0.07, 0.0085, 0.096);
  const th = new THREE.Group(); th.position.set(0.045, -0.006, 0.03); th.rotation.set(0.1, 0.7, -0.4); wrist.add(th); { let p = th; for (const k of [0.04, 0.032]) { const s = new THREE.Group(); p.add(s); const c = mesh(geo.capsule(0.011, k, 4, 8), sk); c.rotation.x = Math.PI / 2; c.position.z = k / 2; s.add(c); const nx = new THREE.Group(); nx.position.z = k; s.add(nx); p = nx; fingers.push([s]); } }
  const fore = mesh(geo.cyl(0.03, 0.036, 0.26, 14), sk); fore.rotation.x = Math.PI / 2; fore.position.z = -0.13; wrist.add(fore);
  const cuff = mesh(geo.cyl(0.05, 0.055, 0.32, 16), sl); cuff.rotation.x = Math.PI / 2; cuff.position.z = -0.33; wrist.add(cuff);
  const curl = (segs, a) => segs.forEach((s, i) => { s.rotation.x = a * (i === 0 ? 0.8 : 1.05); });
  const pose = o.pose || 'point';
  if (pose === 'point' || pose === 'press') { curl(idx, 0.08); curl(mid, 1.25); curl(rin, 1.35); curl(pin, 1.4); }
  else if (pose === 'grip') { curl(idx, 1.15); curl(mid, 1.2); curl(rin, 1.25); curl(pin, 1.3); }
  else { curl(idx, 0.12); curl(mid, 0.1); curl(rin, 0.12); curl(pin, 0.15); }
  if (o.side === 'left') g.scale.x = -1;
  g.scale.multiplyScalar(sz);
  (o.parent || S.scene).add(g);
  const path = (o.path || [o.at || [0, 0, 0]]).map(v3), curve = path.length > 1 ? new THREE.CatmullRomCurve3(path) : null;
  const t0 = S.T(o.t0, 0), t1 = S.T(o.t1, Math.min(S.dur, 1.2)), aim = o.aim ? v3(o.aim) : null;
  const push = o.push ? { at: S.T(o.push.at), dist: o.push.dist ?? 0.03, dir: v3(o.push.dir || [0, 1, 0]).normalize(), dur: o.push.dur ?? 0.16 } : null;
  S.every((t) => {
    const k = EASE.inOut(clamp((t - t0) / Math.max(1e-3, t1 - t0))); const p = curve ? curve.getPoint(k) : path[0].clone();
    if (push) { const pk = clamp((t - push.at) / push.dur); p.addScaledVector(push.dir, push.dist * Math.sin(Math.min(1, pk) * Math.PI / 2)); }
    g.position.copy(p);
    if (aim) { g.lookAt(aim); } else if (o.rot) g.rotation.set(...o.rot.map((d) => d * DEG));
    if (o.tremble) wrist.rotation.z = Math.sin((S.t0 + t) * 9) * 0.01;
  });
  return { group: g };
}

// ---------- throttle levers ----------
// levers({ at, n, value: [[at, v]...] (0 back .. 1 forward) or per-lever array, knob colour, parent, rot })
export function levers(S, o = {}) {
  const g = new THREE.Group(), n = o.n ?? 4, sz = o.size ?? 1; g.position.set(...(o.at || [0, 0, 0])); if (o.rot) g.rotation.set(...o.rot.map((d) => d * DEG));
  const base = mesh(geo.rbox(0.18 * n * sz + 0.1, 0.12 * sz, 0.7 * sz, 0.03), mat({ color: '#2b2e33', rough: 0.55, metal: 0.4 })); g.add(base);
  const slotM = mat({ color: '#0c0d0f', rough: 0.8 }), L = [];
  for (let i = 0; i < n; i++) { const x = (i - (n - 1) / 2) * 0.18 * sz; const slot = mesh(geo.box(0.03 * sz, 0.01, 0.55 * sz), slotM); slot.position.set(x, 0.061 * sz, 0); g.add(slot);
    const piv = new THREE.Group(); piv.position.set(x, 0.0, 0); g.add(piv); const arm = mesh(geo.box(0.035 * sz, 0.42 * sz, 0.035 * sz), mat({ color: '#c3c8cd', metal: 0.85, rough: 0.3 })); arm.position.y = 0.21 * sz; piv.add(arm);
    const knob = mesh(geo.rbox(0.13 * sz, 0.07 * sz, 0.1 * sz, 0.02), mat({ color: o.knob || '#e8e5de', rough: 0.5 })); knob.position.y = 0.44 * sz; piv.add(knob); L.push(piv); }
  const vals = (Array.isArray(o.value) && Array.isArray(o.value[0]) && !Array.isArray(o.value[0][1])) ? L.map(() => keysFn(S, o.value)) : L.map((_, i) => fnOf(S, Array.isArray(o.value) ? o.value[i] : o.value ?? 0.3));
  S.every((t) => L.forEach((p, i) => { p.rotation.x = lerp(-0.45, 0.45, clamp(vals[i](t))); }));
  (o.parent || S.scene).add(g);
  return { group: g, knob: (i = 1) => L[i].children[1].getWorldPosition(new THREE.Vector3()) };
}

// ---------- screens ----------
// screen({ at, w, h, image: media id, draw: (ctx, w, h, t) => {}, crt: true, glow: 1.2, rot, parent, curve })
export function screen(S, o = {}) {
  const g = new THREE.Group(), w = o.w ?? 1.6, h = o.h ?? 1.2; g.position.set(...(o.at || [0, 0, 0])); if (o.rot) g.rotation.set(...o.rot.map((d) => d * DEG));
  let tex = null, cv = null, cx = null;
  if (o.image) tex = S.mediaTexture(o.image);
  if (o.draw) { cv = document.createElement('canvas'); cv.width = o.res?.[0] ?? 512; cv.height = o.res?.[1] ?? Math.round(512 * h / w); cx = cv.getContext('2d'); tex = new THREE.CanvasTexture(cv); tex.colorSpace = THREE.SRGBColorSpace; }
  const m = new THREE.ShaderMaterial({ toneMapped: true, fog: false,
    uniforms: { map: { value: tex }, gain: { value: o.glow ?? 1.25 }, crt: { value: o.crt === false ? 0 : 1 }, mono: { value: o.mono ? 1 : 0 }, tint: { value: new THREE.Color(o.tint || '#ffffff') }, time: { value: 0 }, lines: { value: o.lines ?? 240 } },
    vertexShader: `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }`,
    fragmentShader: `uniform sampler2D map; uniform float gain, crt, mono, time, lines; uniform vec3 tint; varying vec2 vUv;
      void main(){ vec2 uv = vUv; if (crt > 0.5) { vec2 d = uv - 0.5; uv = 0.5 + d * (1.0 + 0.08*dot(d,d)); }
        vec3 c = texture2D(map, uv).rgb; if (mono > 0.5) c = vec3(dot(c, vec3(0.3,0.59,0.11)));
        if (crt > 0.5) { c *= 0.82 + 0.18*sin(uv.y*lines*3.14159); float v = smoothstep(0.75, 0.25, length((vUv-0.5)*vec2(1.1,1.2))); c *= mix(0.55, 1.0, v); c += 0.02*sin(time*50.0 + uv.y*30.0); }
        if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) c = vec3(0.0);
        gl_FragColor = vec4(c*tint*gain, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }` });
  const scr = new THREE.Mesh(geo.plane(w, h), m); g.add(scr);
  if (o.frame !== false) { const f = mesh(geo.rbox(w + 0.12, h + 0.12, 0.12, 0.04), mat({ color: o.frameColor || '#2a2c2f', rough: 0.5 })); f.position.z = -0.065; g.add(f); }
  (o.parent || S.scene).add(g);
  S.every((t) => { m.uniforms.time.value = S.t0 + t; if (cx) { o.draw(cx, cv.width, cv.height, t); tex.needsUpdate = true; } });
  return { group: g, mesh: scr };
}
