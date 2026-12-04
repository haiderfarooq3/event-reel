// event-reel starter: four shots that show the main pieces of the kit. Replace the script and the scenes with your event.
// Run: event-reel voice <piece>, then event-reel still <piece> shots sheet.png --scale 0.2 --cols 4
const { scenes, split, THREE, wide } = window.ER;
const W = (a, b) => (wide ? b : a); // 9:16 value, 16:9 value

// 1. vehicle hero shot: a jet (generic livery) low over a procedural city, camera chasing it
scenes.hook = (S) => {
  S.look('haze');
  S.city({ size: [1200, 1200], style: 'med', seed: 4 });
  const jet = S.vehicle('jet', { engines: 4, gear: 0, livery: { tail: '#1d3f78', stripe: '#1d3f78', stripe2: '#3ba7c9' } });
  jet.fly({ path: [[-60, 110, 260], [0, 90, 60], [40, 82, -140]], bank: 1 });
  S.focus([0, 60, 0], 160);
  S.cam.track(jet, { offset: [-55, 6, 85], to: [-40, 2, 60], look: [0, -4, 0] });
  S.motionBlur(3, 0.5);
  S.sfx('jet', { at: 0, dur: S.dur });
};
// 2. instrument close-up with a live data pill
scenes.gauge = (S) => {
  S.look('interior', { exposure: 0.85, sunI: 1.0, sun: [0.3, 0.8, 0.6] });
  S.panel({ w: 3, h: 2.2, color: '#575c61', labels: [{ text: 'Engines', x: 0.5, y: 0.14, size: 0.024 }] });
  S.gauge({ at: [0, 0.02, 0.02], size: 0.8, min: 0, max: 110, major: 10, minor: 2, numberStep: 20, label: 'N1', unit: '% rpm', style: 'square', value: [[0, 92], ['fall', 92], [S.dur, 4]] });
  S.cam.frame({ center: [0, 0.05, 0], radius: 0.5, dir: [0.1, 0.05, 1], fill: 1.0, fillTo: 1.1 });
  S.pill({ label: 'Alt', value: 1500, conv: 'ft>m', round2: 10, at: 'pill' });
};
// 3. map with a route and labels (drawn from Natural Earth; use event-reel basemap for a satellite image)
scenes.map = (S) => {
  S.look('space', { stars: false });
  const M = S.map({ bbox: [-76, 39.5, -72, 42], style: 'atlas', width: 100, routes: [{ path: [[-73.87, 40.78], [-73.95, 40.86], [-74.01, 40.77]], icon: 'plane', from: 0.2, to: S.dur * 0.9 }] });
  S.label('New York', { on: M.xy(-74.0, 40.71, 0.3), at: 0.3 });
  const a = M.view(-74, 40.8, W(60, 40), 40, -10), b = M.view(-74, 40.8, W(40, 28), 34, -4);
  S.cam.move({ from: { pos: a.pos, look: a.look }, to: { pos: b.pos, look: b.look } });
};
// 4. hologram city with a gold vehicle, then a fade
scenes.turn = (S) => {
  S.look('holo');
  S.city({ size: [500, 500], style: 'us', wire: { color: '#46e0d6' }, seed: 5, ground: false, trees: false, clutter: false });
  S.grid({ size: 800, step: 20 });
  const jet = S.vehicle('jet', { engines: 2, gear: 0 });
  S.holo(jet, { color: '#ffc24a' });
  jet.fly({ path: [[-140, 70, 80], [0, 45, 0], [120, 25, -80]], bank: 1 });
  S.cam.track(jet, { offset: [-110, 60, 150], look: [0, -10, 0] });
  S.fade({ at: S.dur - 0.8 });
};
