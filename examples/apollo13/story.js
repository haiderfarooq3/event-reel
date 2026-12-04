// Apollo 13 (April 1970): event-reel demo. Facts and sources: facts.md. Archive photos and film: media/credits.json (NASA, public domain).
const { scenes, split, THREE, wide } = window.ER;
const W = (a, b) => (wide ? b : a); // 9:16 value, 16:9 value

// extra cuts inside long lines
split('hook', 'from', 1, 'hook_far');
split('hook', 'after', 1, 'hook_x');
split('date', 'Apollo', 1, 'date_path');
split('chore', 'stir', 1, 'chore_room');
split('tank', 'The', 1, 'tank_vent');
split('record', 'a', 1, 'record_photo');
split('co2', 'The', 1, 'co2_shape');
split('damage', 'One', 1, 'damage_3d');
split('alive', 'alive', 1, 'alive_mcc');

const SUN = { sun: [0.85, 0.22, 0.48] };
const SECTOR = new THREE.Vector3(-0.5, 0, -0.866); // the service module bay that loses its panel (local)
// the docked stack in space (long axis tilted up in 9:16 so it fills the tall frame), Earth far behind
function stack(S, o = {}) {
  S.look('space', o.look || SUN);
  const v = S.vehicle('stack', { at: [0, 0, 0], face: o.yaw ?? 30, pitch: o.pitch ?? W(-55, -8), roll: o.roll ?? 0, damaged: o.damaged });
  v.group.updateMatrixWorld(true);
  const inner = v.parts.inner, smWorld = (lx = 0, ly = -3.6, lz = 0) => inner.localToWorld(new THREE.Vector3(lx, ly, lz));
  const center = inner.localToWorld(new THREE.Vector3(0, 1.5, 0));
  // Earth sits behind the stack along the view direction, a little below it
  if (o.earth !== false && o.dir) { const d = new THREE.Vector3(...o.dir).normalize(); const at = center.clone().addScaledVector(d, -(o.earthDist ?? 950)).add(new THREE.Vector3(...(o.earthOff || [W(60, 160), W(-260, -200), 0]))); S.earth({ radius: o.earthR ?? 230, at: at.toArray(), face: o.face || [-95, 10], spin: 0.25 }); }
  return { v, inner, smWorld, center };
}
const ventFrom = (S, inner, o = {}) => S.vent({ parent: inner, at: [SECTOR.x * 2.1, -3.0, SECTOR.z * 2.1], dir: [SECTOR.x, 0.15, SECTOR.z], speed: o.speed ?? 4.5, count: o.count ?? 520, size: o.size ?? 1.0, window: S.dur + 4, pre: o.pre ?? 3, spread: 0.45 });

// 1. hook: the stack, oxygen streaming out of the service module, Earth far behind
scenes.hook = (S) => {
  const dir = [0.62, 0.26, 0.72];
  const { inner, center } = stack(S, { yaw: 35, dir });
  ventFrom(S, inner, { count: 700, size: 1.35 });
  S.cam.frame({ center, radius: 11, dir: [0.75, 0.3, 0.6], dirTo: dir, fill: 1.2, fillTo: 1.45, ease: 'out' });
  S.sfx('hiss', { at: 0.1, dur: 4, gain: 0.3 });
};
scenes.hook_far = (S) => { // far behind the ship: a speck and its venting cloud, Earth small ahead
  S.look('space', SUN);
  S.earth({ radius: 120, at: [W(-25, -60), W(-40, -20), -1500], face: [-95, 10], spin: 0.3 });
  const v = S.vehicle('stack', { at: [0, 0, 0], face: 200, pitch: -10 }); v.group.updateMatrixWorld(true);
  ventFrom(S, v.parts.inner, { count: 600, size: 1.4, speed: 5 });
  S.cam.move({ from: { pos: W([10, 6, 60], [16, 5, 52]), look: W([-4, -2, -200], [-10, -2, -200]), fov: 36 }, to: { pos: W([8, 5, 46], [13, 4, 40]), look: W([-4, -2, -200], [-10, -2, -200]), fov: 36 } });
  S.pill({ label: 'Dist', keys: [[0, 0], [S.end('miles'), 200000]], conv: 'mi>km', round: 1000, round2: 1000, color: 'cyan' });
};scenes.hook_x = (S) => { // x-ray: the trouble is inside the service module
  S.look('studio');
  const v = S.vehicle('csm', { at: [0, 3.4, 0], face: 150, inside: true }); v.group.updateMatrixWorld(true);
  S.xray(v, { color: '#ffe0d6', keep: [v.parts.inside], edgeOpacity: 0.2 });
  for (const tk of v.parts.o2) tk.material = S.core.glow('#ff7a3d', 2.4);
  const tw = v.parts.o2[1].getWorldPosition(new THREE.Vector3());
  S.ring({ at: tw.toArray(), radius: 0.7, tube: 0.04, color: '#ff6a3d', pulse: 9, strength: 4, rot: [90, 0, 0] });
  S.cam.frame({ center: [0, 0.6, 0], radius: 7.2, dir: [0.25, 0.15, -1], dirTo: [0.6, 0.2, -0.8], fill: 0.85, fillTo: 0.95 });
  S.pill({ label: 'Dist', value: 200000, conv: 'mi>km', round2: 1000, color: 'cyan', cont: true });
};

// 2. date: the launch two days earlier (NASA film), then the route out toward the Moon
scenes.date = (S) => {
  const { center } = stack(S, { yaw: 60, dir: [1, 0.2, 0.3] });
  S.cam.frame({ center, radius: 11, dir: [1, 0.2, 0.3], fill: 0.6 });
  S.photo({ id: 'launch-clip', note: 'LIFTOFF, APRIL 11, 1970', tilt: -3, y: W(0.34, 0.45), w: W(0.82, 0.44) });
  S.stamp('April 13, 1970  ·  day 3', { at: 0.2 });
  S.sfx('thud', { at: 0.05, gain: 0.6 }); S.sfx('type', { at: 0.25, n: 12, gain: 0.5 });
};
scenes.date_path = (S) => {
  S.look('holo');
  const earthP = W([-2.5, 0, 8], [-15, 0, 0]), moonP = W([2.5, 1.5, -22], [15, 1.5, -6]);
  S.holoGlobe({ at: earthP, radius: 3, spin: 6 });
  S.holoGlobe({ at: moonP, radius: 0.9, color: '#9fe8ff', lat: 8, lon: 16 });
  S.grid({ size: 160, step: 4, y: -5 });
  const path = []; for (let i = 0; i <= 40; i++) { const u = i / 40; path.push([earthP[0] + (moonP[0] - earthP[0]) * u + Math.sin(u * Math.PI) * 2.0, Math.sin(u * Math.PI) * 1.2 + u * moonP[1], earthP[2] + (moonP[2] - earthP[2]) * u]); }
  S.trace({ path, color: '#ffd34d', width: 0.07, from: 0.1, to: S.dur * 0.95, ease: 'out' });
  S.label('Earth', { on: [earthP[0], earthP[1] + 3.6, earthP[2]], pin: false, at: 0.2 });
  S.label('Moon', { on: [moonP[0], moonP[1] + 1.4, moonP[2]], pin: false, at: 0.5 });
  const mid = [(earthP[0] + moonP[0]) / 2, 0, (earthP[2] + moonP[2]) / 2];
  S.cam.frame({ center: mid, radius: W(16, 17), dir: W([0.25, 0.75, 1], [0, 0.55, 1]), dirTo: W([0.4, 0.65, 1], [0.1, 0.5, 1]), fill: 0.95 });
  S.pill({ label: 'Dist', keys: [[0, 0], [S.dur * 0.95, 200000]], conv: 'mi>km', round: 1000, round2: 1000, color: 'cyan' });
};

// 3. chore: Mission Control in Houston at night, then inside
scenes.chore = (S) => { // a satellite flyover of the Texas coast down to Mission Control (NASA Blue Marble via GIBS)
  S.look('space', { stars: false });
  const M = S.map({ bbox: [-97.6, 27.6, -92.6, 33.2], image: 'map-houston', width: 120, brighten: 1.45, saturate: 1.15, contrast: 1.08, pins: [{ at: [-95.09, 29.56], color: '#ffd34d' }] });
  S.label('Houston', { on: M.xy(-95.37, 29.76, 0.3), at: 0.15, size: W(0.034, 0.03) });
  S.label('Mission Control', { on: M.xy(-95.09, 29.56, 0.3), at: 'asks', color: '#ffd34d', dx: W(0.06, 0.04), size: W(0.032, 0.028) });
  const a = M.view(-95.4, 29.3, W(85, 60), 46, -14), b = M.view(-95.15, 29.55, W(52, 38), 40, -6);
  S.cam.move({ from: { pos: a.pos, look: a.look, fov: 40 }, to: { pos: b.pos, look: b.look, fov: 40 }, ease: 'inOut' });
};scenes.chore_room = (S) => {
  S.look('interior', { exposure: 1.1, sunI: 0.5, sun: [0.1, 0.6, -0.8], hemi: ['#c8d4e6', '#202020', 1.0] });
  const R = S.controlRoom({ rows: 4, perRow: 6, seed: 1, lights: false });
  S.envIntensity = 0.25;
  S.cam.move({ from: { pos: W([1.4, 4.5, 9.0], [2.4, 4.4, 9.4]), look: [0, 2.7, -10], fov: W(52, 46) }, to: { pos: W([0.8, 4.2, 7.6], [1.4, 4.1, 8.0]), look: [0, 2.9, -10], fov: W(52, 46) } });
  S.bloom(0.55, 0.5, 0.82);
  S.sfx('quindar', { at: 0.05, gain: 0.5 });
};

// 4. flip: the cryo fan switches, flipped (switch names from the spacecraft panel: H2 FANS, O2 FANS)
scenes.flip = (S) => {
  S.look('interior', { exposure: 0.8, sunI: 1.0, sun: [0.3, 0.8, 0.6] });
  S.panel({ w: 3.2, h: 2.4, at: [0, 0, 0], color: '#5c6166', labels: [{ text: 'Cryogenics', x: 0.5, y: 0.2, size: 0.022 }, { text: 'H2 fans', x: 0.4, y: 0.33, size: 0.016 }, { text: 'O2 fans', x: 0.6, y: 0.33, size: 0.016 }, { text: '1    2', x: 0.4, y: 0.6, size: 0.014, bold: false }, { text: '1    2', x: 0.6, y: 0.6, size: 0.014, bold: false }], boxes: [[0.3, 0.26, 0.4, 0.4]], details: 90, clear: [[0, 0, 0.75, 0.55]] });
  const xs = [-0.38, -0.26, 0.26, 0.38];
  xs.forEach((x, i) => S.toggle({ at: [x, -0.05, 0.02], size: 0.9, flip: i < 2 ? S.at('flips') - 0.15 : S.at('switches') + 0.05, guard: false }));
  S.hand({ path: [[0.6, -0.85, 0.75], [0.42, -0.35, 0.32], [0.29, -0.2, 0.12], [0.38, -0.2, 0.11]], t0: 0, t1: S.at('switches') + 0.15, aim: [0.3, 0.4, -0.4], push: { at: S.at('switches'), dist: 0.04, dir: [0, 1, 0] }, sleeve: '#cfc6b4', skin: '#d9a77f', scale: 0.85 });
  S.cam.frame({ center: [0.1, -0.08, 0], radius: 0.42, dir: [0.25, 0.15, 1], dirTo: [0.12, 0.1, 1], fill: 0.95, fillTo: 1.08 });
  S.sfx('click', { at: S.at('flips') - 0.1 }); S.sfx('click', { at: S.at('switches') + 0.08 });
};

// 5. bang: the oxygen tank fails inside the service module
scenes.bang = (S) => {
  S.look('studio', { top: '#16243d', horizon: '#0b1628', bottom: '#020509' });
  const v = S.vehicle('csm', { at: [0, 3.4, 0], face: 150, inside: true }); v.group.updateMatrixWorld(true);
  S.xray(v, { color: '#cfe8ff', keep: [v.parts.inside], edgeOpacity: 0.16 });
  const tk = v.parts.o2[1], tb = S.at('bang');
  const hot = S.core.glow('#ff8a3d', 1); tk.material = hot;
  const wp = tk.getWorldPosition(new THREE.Vector3());
  S.every((t) => { const k = Math.min(1, t / Math.max(0.1, tb)); hot.color.set('#ff8a3d').multiplyScalar(0.6 + 3.5 * k * k); tk.visible = t < tb + 0.05; });
  S.burst({ at: wp.toArray(), from: tb, size: 0.9, color: '#ffb35a', sparks: 160, smoke: false, gravity: 0 });
  S.ring({ at: wp.toArray(), radius: 0.5, color: '#ff7a2a', from: tb, grow: { at: tb, to: 6, dur: 0.9 }, rot: [90, 0, 0] });
  S.flash({ at: tb, dur: 0.3, peak: 0.85, color: '#ffe2b8' });
  S.cam.frame({ center: wp.toArray(), radius: 3.2, dir: [0.1, 0.12, -1], dirTo: [0.35, 0.18, -0.95], fill: 0.85 }).shake(0.5, { when: (t) => (t > tb ? Math.max(0, 1 - (t - tb) / 1.2) : 0) });
  S.sfx('boom', { at: tb, gain: 1 });
};

// 6. "Houston, we've had a problem here." (NASA photo of Mission Control during the crisis)
scenes.problem = (S) => {
  S.look('interior', { exposure: 0.75, sunI: 0.3 });
  S.controlRoom({ rows: 4, perRow: 6, seed: 2 });
  S.cam.move({ from: { pos: [2, 6, 12], look: [0, 3, -6], fov: 50 }, to: { pos: [1.5, 5.6, 10.5], look: [0, 3, -6], fov: 50 } });
  S.photo({ id: 'nasa-s70-34902', note: 'MISSION CONTROL, APRIL 14, 1970', tilt: 3, mono: true, fx: 0.45 });
  S.sfx('quindar', { at: 0.0, gain: 0.6 }); S.sfx('static', { at: 0.05, dur: 1.6, gain: 0.45 }); S.sfx('thud', { at: 0.06, gain: 0.5 });
};

// 7. tank: the gauges fall, the master alarm, then the ship venting
scenes.tank = (S) => {
  S.look('interior', { exposure: 0.85, sunI: 1.0, sun: [0.3, 0.8, 0.6] });
  S.panel({ w: 3.4, h: 2.6, color: '#575c61', labels: [{ text: 'Cryogenics', x: 0.5, y: 0.12, size: 0.024 }], details: 60, clear: [[0, 0.05, 1.25, 0.85]] });
  const te = S.at('exploded');
  S.gauge({ at: [-0.35, 0.05, 0.02], size: 0.72, min: 0, max: 1000, major: 100, minor: 20, numberStep: 200, label: 'O2 press', unit: 'PSIA', style: 'square', value: [[0, 905], [te - 0.3, 900], [te + 1.6, 30]], jitter: 4, bug: 900, ranges: [[865, 935, '#3fbf5f']] });
  S.gauge({ at: [0.45, 0.05, 0.02], size: 0.52, style: 'tape', min: 0, max: 100, label: 'Tank 2', unit: '%', value: [[0, 82], [te, 80], [te + 1.4, 0]] });
  S.light({ at: [0.45, 0.58, 0.02], w: 0.42, h: 0.17, text: 'Master\nalarm', on: 0.1, blink: 2.2 });
  S.cam.frame({ center: [-0.12, 0.1, 0], radius: 0.5, dir: [0.12, 0.05, 1], dirTo: [-0.02, 0.02, 1], fill: 0.98, fillTo: 1.12 });
  S.pill({ label: 'O2 tank 2', keys: [[te - 0.2, 900], [te + 1.6, 0]], conv: 'psi>kpa', round2: 10, color: 'coral', at: te - 0.2 });
  S.sfx('alarm', { at: 0.1, dur: S.dur - 0.2, gain: 0.4 });
};
scenes.tank_vent = (S) => {
  const dir = [-0.5, 0.2, 0.85];
  const { inner, center } = stack(S, { yaw: -40, damaged: true, dir, earthOff: [W(-80, -200), W(-240, -190), 0] });
  ventFrom(S, inner, { speed: 5.5, count: 760, size: 1.4, pre: 2 });
  S.cam.frame({ center, radius: 11, dir: [-0.7, 0.25, 0.7], dirTo: dir, fill: 1.0, fillTo: 1.12 });
  S.sfx('hiss', { at: 0.1, dur: S.dur, gain: 0.4 });
};

// 8. lander: the crew moves into Aquarius, the lunar module
scenes.lander = (S) => {
  const { v, inner, center } = stack(S, { yaw: 120, dir: [0.85, 0.2, 0.55] });
  const lmTop = () => v.parts.lm.port.getWorldPosition(new THREE.Vector3());
  S.label('Aquarius', { on: () => inner.localToWorld(new THREE.Vector3(3.2, 10.5, 0)), sub: 'lunar lander', at: 'lunar', pin: false });
  S.label('Odyssey', { on: () => inner.localToWorld(new THREE.Vector3(2.8, 0.5, 0)), sub: 'command ship', at: 0.25, pin: false, color: '#cfe0ff' });
  S.cam.frame({ center, radius: 11.5, dir: [1, 0.25, 0.25], dirTo: [0.85, 0.2, 0.55], fill: 0.95, fillTo: 1.05 });
  S.pill({ label: 'Built for', value: 2, unit: 'MEN', value2: 2, unit2: 'DAYS', at: 'built', color: 'amber' });
};
scenes.four = (S) => {
  S.look('studio');
  const v = S.vehicle('lm', { at: [0, -2, 0], face: 30 });
  S.xray(v, { color: '#ffe6b0', edgeOpacity: 0.2 });
  const c = S.crowd({ count: 3, at: [0, 0, 0], radius: 0.5, scale: 0.5, colors: ['#ffffff', '#f4f4f4', '#ececec'], act: 'idle', seed: 'lmcrew' });
  c.people.forEach((p, i) => { p.x = -0.5 + i * 0.5; p.z = 0.35; p.y = 0.9; });
  S.cam.frame({ center: [0, 0.6, 0], radius: 4.6, dir: [0.4, 0.25, 1], fill: 0.85, fillTo: 1.0, ease: 'out' });
  S.pill({ label: 'Now', value: 3, unit: 'MEN', value2: 4, unit2: 'DAYS', at: 'three', color: 'coral' });
};

// 9. moon: swing around the Moon and let its gravity throw them home (free return, drawn simply)
scenes.moon = (S) => {
  S.look('holo');
  const E = W([0, 0, 12], [-16, 0, 0]), M = W([0, 0, -20], [16, 0, 0]);
  S.holoGlobe({ at: E, radius: 3.2, spin: 8 });
  S.moon({ at: M, radius: 1.3 });
  S.grid({ size: 200, step: 5, y: -4 });
  const pts = []; const dx = M[0] - E[0], dz = M[2] - E[2], L = Math.hypot(dx, dz), ux = dx / L, uz = dz / L, px = -uz, pz = ux;
  for (let i = 0; i <= 90; i++) { const u = i / 90; let along, side; if (u < 0.42) { const k = u / 0.42; along = 3.6 + k * (L - 5.6); side = Math.sin(k * Math.PI) * 2.4; } else if (u < 0.58) { const a = ((u - 0.42) / 0.16) * Math.PI; along = L - 2 + Math.sin(a) * 4.2; side = Math.cos(a) * 2.2 - 0.2; } else { const k = (u - 0.58) / 0.42; along = L - 2 - k * (L - 5.6); side = -Math.sin(k * Math.PI) * 2.4 - 2.4 * (1 - k) * 0; } pts.push([E[0] + ux * along + px * side, Math.sin(u * Math.PI * 2) * 0.3, E[2] + uz * along + pz * side]); }
  const tr = S.trace({ path: pts, color: '#ffd34d', width: 0.08, from: 0.2, to: S.dur * 0.97, ease: 'inOut', ghost: 0.1 });
  const ship = S.vehicle('stack', { scale: 0.07 }); S.holo(ship, { color: '#ffc24a', strength: 2.2, fill: 0.12 });
  S.every((t) => { ship.group.position.copy(tr.headPos()).add(new THREE.Vector3(0, 0.5, 0)); ship.group.rotation.y = t * 0.8; });
  S.ring({ at: M, radius: 1.9, tube: 0.03, color: '#46e0d6', pulse: 5, strength: 2 });
  S.label('Moon', { on: [M[0], M[1] + 2.0, M[2]], pin: false, at: 'Moon' });
  if (wide) S.label('Earth', { on: [E[0], E[1] + 3.9, E[2]], pin: false, at: 0.2 }); // in 9:16 Earth sits low, near the captions
  S.cam.frame({ center: [(E[0] + M[0]) / 2, 0, (E[2] + M[2]) / 2], radius: W(17, 18), dir: W([0.45, 0.9, 0.35], [0, 0.8, 0.6]), dirTo: W([0.3, 0.95, 0.25], [0.15, 0.75, 0.65]), fill: 0.92 });
};
// 10. record: the far side of the Moon, Earth tiny in the distance
scenes.record = (S) => {
  S.look('space', { sun: [-0.3, 0.25, 0.9] });
  S.moon({ radius: 220, at: [W(-30, -60), -240, -330], face: [180, 10], spin: 0.25 });
  S.earth({ radius: 9, at: [W(30, 80), W(70, 40), -1100], face: [-40, 0] });
  const v = S.vehicle('stack', { at: [0, 0, 0], face: -70, pitch: W(-40, -5) });
  v.slide({ from: [-2, 0.4, 1.5], to: [2, -0.3, -1.5] });
  S.cam.frame({ center: () => v.pos(), radius: 11, dir: [0.55, 0.12, 1], fill: 0.62, fillTo: 0.7, look: W([0, -3, 0], [3, -1, 0]) });
  S.pill({ label: 'Dist', keys: [[0, 235000], [S.end('miles') + 0.2, 248655]], conv: 'mi>km', color: 'cyan' });
};
scenes.record_photo = (S) => {
  S.look('space');
  S.earth({ radius: 40, at: [0, 0, -200], face: [-90, 15], spin: 0.5 });
  S.cam.set({ pos: [0, 0, 60], look: [0, 0, -200] });
  S.photo({ id: 'nasa-as13-60-8588', note: 'EARTH FROM APOLLO 13, APRIL 1970', tilt: -3, zoom: 1.25, zoomTo: 1.4 });
  S.pill({ label: 'Dist', value: 248655, conv: 'mi>km', color: 'cyan', cont: true });
  S.sfx('thud', { at: 0.05, gain: 0.5 });
};

// 11. cold: power off, the cabin at 38 degrees
scenes.cold = (S) => {
  const { center } = stack(S, { yaw: 15, look: { sun: [0.2, 0.9, -0.4], sunI: 1.4, hemi: ['#3d5a8a', '#000000', 0.25] }, dir: [-0.45, 0.25, 0.85], earthOff: [W(80, 220), W(180, 120), 0], earthR: 160 });
  S.sparks({ at: center.toArray(), count: 160, speed: 1.5, gravity: 0, spread: S.dur, life: 3, size: 0.5, color: '#bfe4ff' });
  S.cam.frame({ center, radius: 11, dir: [-0.6, 0.35, 0.75], dirTo: [-0.45, 0.25, 0.85], fill: 0.98, fillTo: 1.12 });
  S.exposure(0.8);
  S.pill({ label: 'Cabin', value: 38, conv: 'f>c', color: 'cyan', at: '38' });
  S.sfx('wind', { at: 0.2, dur: S.dur, gain: 0.22 });
};

// 12. co2: carbon dioxide rises; the spare filters are the wrong shape
function co2Panel(S, value, lampOn, lampOff) {
  S.look('interior', { exposure: 0.82, sunI: 1.0, sun: [0.3, 0.8, 0.6] });
  S.panel({ w: 3.2, h: 2.4, color: '#4f555a', labels: [{ text: 'CO2 partial press', x: 0.5, y: 0.18, size: 0.022 }], details: 70, clear: [[0, 0, 1.2, 0.8]] });
  S.gauge({ at: [-0.25, -0.02, 0.02], size: 0.68, min: 0, max: 30, major: 5, minor: 1, numberStep: 5, label: 'CO2', unit: 'mm Hg', value, ranges: [[0, 7.6, '#3fbf5f'], [7.6, 15, '#ffc21a'], [15, 30, '#e0412f']] });
  S.light({ at: [0.45, -0.02, 0.02], w: 0.4, h: 0.2, text: 'CO2\nhigh', on: lampOn, off: lampOff, blink: 2 });
  S.cam.frame({ center: [-0.02, 0.0, 0], radius: 0.48, dir: [0.12, 0.08, 1], dirTo: [0.0, 0.05, 1], fill: 1.0, fillTo: 1.12 });
}
scenes.co2 = (S) => { co2Panel(S, [[0, 4], ['dioxide', 6], [S.dur, 14]], 'up'); S.sfx('beep', { at: 'up', gain: 0.6 }); };
scenes.co2_shape = (S) => {
  S.look('studio');
  const lith = S.core.mat({ color: '#d7d9db', rough: 0.4, metal: 0.6 });
  const sq = new THREE.Group(); S.scene.add(sq);
  sq.add(S.core.mesh(new THREE.BoxGeometry(1.5, 1.3, 1.5), lith));
  for (let i = 0; i < 5; i++) { const r = S.core.mesh(new THREE.BoxGeometry(1.54, 0.05, 1.54), S.core.mat({ color: '#9aa0a6', metal: 0.8, rough: 0.3 })); r.position.y = -0.55 + i * 0.27; sq.add(r); }
  const port = S.core.mesh(new THREE.CylinderGeometry(0.8, 0.8, 1.2, 48, 1, true), S.core.mat({ color: '#b7bcc1', metal: 0.8, rough: 0.35, side: THREE.DoubleSide })); port.position.set(0, -1.2, 0); S.scene.add(port);
  const rim = S.core.mesh(new THREE.TorusGeometry(0.8, 0.06, 12, 64), S.core.mat({ color: '#e6e8ea', metal: 0.9, rough: 0.2 })); rim.rotation.x = Math.PI / 2; rim.position.set(0, -0.6, 0); S.scene.add(rim);
  S.label('Square filter', { on: () => sq.position.clone().add(new THREE.Vector3(0, 1.0, 0)), pin: false, at: 0.1, size: W(0.032, 0.028) });
  S.label('Round socket', { on: W([0, -2.2, 0], [2.4, -1.0, 0]), pin: false, at: 'wrong', size: W(0.032, 0.028), color: '#ffb3a8' });
  S.every((t) => { const k = S.core.EASE.inOut(Math.min(1, t / (S.dur * 0.75))); sq.position.set(0, 1.6 - k * 1.25, 0); sq.rotation.y = 0.6 + k * 0.2 + (k > 0.95 ? Math.sin(t * 40) * 0.02 : 0); });
  S.ring({ at: [0, -0.58, 0], radius: 0.9, tube: 0.03, color: '#ff5a4a', from: 'wrong', pulse: 8 });
  S.cam.frame({ center: [0, 0.1, 0], radius: 2.4, dir: [0.5, 0.45, 1], dirTo: [0.4, 0.35, 1], fill: 0.85 });
  S.sfx('thud', { at: S.dur * 0.74, gain: 0.5 });
};
// 13. fix: the "mail box" made from bags, cardboard and tape (NASA photo)
scenes.fix = (S) => {
  S.look('interior', { exposure: 0.75, sunI: 0.4 });
  S.controlRoom({ rows: 3, perRow: 5, seed: 3 });
  S.cam.move({ from: { pos: [-1.5, 5.5, 10], look: [0, 3, -5], fov: 50 }, to: { pos: [-1, 5.2, 9], look: [0, 3, -5], fov: 50 } });
  S.photo({ id: 'nasa-s70-35013', note: 'THE "MAIL BOX" FIX, APRIL 15, 1970', tilt: -3, mono: true, fx: 0.42 });
  S.sfx('thud', { at: 0.05, gain: 0.5 });
};
scenes.works = (S) => { co2Panel(S, [[0, 14], [1.0, 2]], -1, 0.45); S.sfx('beep', { at: 0.5, gain: 0.5, freq: 880 }); };

// 14. damage: the service module drifts away; one whole side is missing (NASA photo, then 3D)
scenes.damage = (S) => {
  S.look('space', SUN);
  S.earth({ radius: 90, at: [60, -140, -420], face: [-150, -15] });
  S.cam.set({ pos: [0, 1, 30], look: [0, -2, -14] });
  S.photo({ id: 'nasa-as13-58-8464', note: 'THE SERVICE MODULE, APRIL 17, 1970', tilt: 2, zoom: 3.4, zoomTo: 3.9, fx: 0.55, fy: 0.5 });
  S.sfx('thud', { at: 0.05, gain: 0.5 });
};
scenes.damage_3d = (S) => {
  S.look('space', { sun: [0.6, 0.35, 0.7] });
  S.earth({ radius: 160, at: [120, -240, -700], face: [-150, -15] });
  // turn the module so the open bay (local direction SECTOR) faces the camera (+z side), then let it drift and spin slowly
  const v = S.vehicle('csm', { at: [0, 0, 0], face: 0, damaged: true });
  v.parts.cm.visible = false;
  const face = Math.atan2(SECTOR.x, SECTOR.z); // yaw that turns SECTOR toward +z is -face
  v.every((t) => { v.group.rotation.set(0.15, -face + 0.5 - t * 0.12, 0.1); v.group.position.set(0, 3.6, -t * 0.4); });
  S.vent({ parent: v.root, at: [SECTOR.x * 2.0, -3.0, SECTOR.z * 2.0], dir: [SECTOR.x, 0, SECTOR.z], speed: 0.8, count: 140, size: 0.5, pre: 3, window: S.dur + 3 });
  S.cam.frame({ center: () => v.pos(), radius: 5.2, dir: [0.15, 0.15, 1], dirTo: [0.35, 0.2, 0.95], fill: 0.9 });
};

// 15. speed: re-entry
scenes.speed = (S) => {
  S.look('space', { sun: [0.6, 0.3, -0.7] });
  S.earth({ radius: 900, at: [0, -960, -260], face: [-170, -20], airStrength: 1.8 });
  const c = S.vehicle('capsule', { at: [0, 0, 0], heat: (t) => Math.min(1, 0.5 + t * 0.35), pitch: -55, scorched: true });
  S.cam.frame({ center: [0, 2, 0], radius: 9, dir: [0.7, 0.3, 1], dirTo: [0.55, 0.22, 1], fill: 0.8 }).shake(0.2);
  S.bloom(0.6, 0.5, 0.8);
  S.pill({ label: 'Speed', value: 24689, conv: 'mph>kmh', color: 'coral', at: 'nearly' });
  S.sfx('rumble', { at: 0.1, dur: S.dur + 0.4, gain: 0.8 });
};
// 16. silent: radio blackout; the target in the South Pacific (NASA satellite basemap)
scenes.silent = (S) => {
  S.look('space', { stars: false });
  const M = S.map({ bbox: [-177, -27, -157, -11], image: 'map-pacific', width: 120, brighten: 3.0, saturate: 1.3, contrast: 1.1, lift: 0.22, pins: [{ at: [-165.36, -21.64], color: '#ffd34d' }] });
  S.label('Samoa', { on: M.xy(-172.4, -13.7, 0.3), at: 0.15, size: W(0.03, 0.026) });
  S.label('Tonga', { on: M.xy(-175.2, -21.2, 0.3), at: 0.3, size: W(0.03, 0.026) });
  S.label('Splashdown target', { on: M.xy(-165.36, -21.64, 0.3), at: 'silent', color: '#ffd34d', size: W(0.032, 0.028) });
  S.label('Fiji', { on: M.xy(-176.5, -17.6, 0.3), at: 0.25, size: W(0.028, 0.024) });
  const a = M.view(-168.5, -17.5, W(110, 78), 52, -12), b = M.view(-166.2, -20.4, W(70, 50), 46, -5);
  S.cam.move({ from: { pos: a.pos, look: a.look, fov: 40 }, to: { pos: b.pos, look: b.look, fov: 40 }, ease: 'inOut' });
  S.sfx('static', { at: 0, dur: 1.2, gain: 0.4 });
};
// 17. chutes over the Pacific at dawn
scenes.chutes = (S) => {
  S.look('sunset', { sun: [0.85, 0.12, -0.5], top: '#33558f', horizon: '#ffcf96', exposure: 1.05 });
  S.ocean({ amp: 0.35, deep: '#0c2a44', shallow: '#2a6f8a' });
  const c = S.vehicle('capsule', { at: [0, 70, 0], chutes: 1, scorched: true });
  c.slide({ from: [0, 70, 0], to: [0, 62, 0] });
  S.vehicle('ship', { at: [220, 0, -520], face: -60 });
  S.cam.frame({ center: () => c.pos().add(new THREE.Vector3(0, W(11, 12), 0)), radius: 17, dir: [0.4, -0.12, 1], dirTo: [0.3, -0.2, 1], fill: W(0.85, 0.62) });
  S.sfx('wind', { at: 0, dur: S.dur + 0.4, gain: 0.35 });
};
// 18. alive: the crew on the recovery ship, then Mission Control (NASA photos)
scenes.alive = (S) => {
  S.look('sunset', { exposure: 0.85 }); S.ocean({ deep: '#0c2a44', shallow: '#2a6f8a' });
  S.vehicle('ship', { at: [0, 0, -260], face: -70 });
  S.cam.set({ pos: [0, 12, 60], look: [0, 6, -100] });
  S.photo({ id: 'nasa-s70-35614', note: 'USS IWO JIMA, APRIL 17, 1970', tilt: -3, mono: true });
  S.sfx('thud', { at: 0.04, gain: 0.5 });
};
scenes.alive_mcc = (S) => {
  S.look('interior', { exposure: 0.8, sunI: 0.4 });
  S.controlRoom({ rows: 4, perRow: 6, seed: 5, act: 'cheer' });
  S.cam.set({ pos: [0, 6, 12], look: [0, 3, -6], fov: 50 });
  S.photo({ id: 'nasa-s70-35148', note: 'MISSION CONTROL AT SPLASHDOWN', tilt: 3, mono: true, x: 0.52 });
  S.sfx('cheer', { at: 0.1, dur: 2.2, gain: 0.45 });
};
// 19. end: golden ocean, the capsule floating, the Moon they never reached
scenes.end = (S) => {
  S.look('sunset', { sun: [0.9, 0.05, -0.42], top: '#21386d', horizon: '#ffae68', exposure: 1.0 });
  S.ocean({ amp: 0.25, deep: '#0b2238', shallow: '#235a73' });
  const c = S.vehicle('capsule', { at: [0, -0.5, 0], scorched: true, collar: true, beacon: true });
  c.every((t) => { c.group.rotation.z = Math.sin((S.t0 + t) * 0.9) * 0.05; c.group.position.y = -0.5 + Math.sin((S.t0 + t) * 1.1) * 0.12; });
  S.vehicle('ship', { at: [300, 0, -620], face: -40 });
  S.moon({ radius: 26, at: [W(-50, -160), 180, -900], face: [0, 0] });
  // start close on the capsule, then rise and pull back so the Moon comes into the top of the frame
  S.cam.move({ from: { pos: W([6, 2.2, 13], [9, 2.2, 12]), look: [0, 1.0, 0], fov: 40 }, to: { pos: W([12, 9, 44], [20, 7, 40]), look: W([-2, 9, -40], [-6, 6, -40]), fov: 42 }, ease: 'inOut' });
  S.fade({ at: S.dur - 0.9, until: S.dur, color: '#000000' });
  S.sfx('wind', { at: 0, dur: S.dur, gain: 0.3 });
};
