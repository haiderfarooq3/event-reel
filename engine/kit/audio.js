// event-reel sound: an original documentary score and a sound-effects bank, synthesized at render time in an
// OfflineAudioContext (no samples, seeded noise, deterministic). The score is a low bed that never goes silent:
// sub drone + air rumble, a pulsing bass in tense parts, minor pads, risers into new sections and low hits.
// Sections by line id: piece.json "music": { "sections": [{ "at": "hook", "mood": "tension" }, { "at": "turn", "mood": "lift" }] }
// Moods: tension, drive, drop (near silence: drone only), lift (major, brighter, bell motif), calm.
// Effects (S.sfx(name, { at, gain, dur })): whoosh, boom, hit, thud, click, alarm, quindar, static, rumble, wind, jet, splash, beep, hiss, crowd, cheer, tick, type, riser
import { RNG, clamp } from './core.js';

const SR = 48000;
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
const MOODS = {
  tension: { pad: 0.07, pulse: 0.06, drone: 1, bright: 900, prog: [[0, 3, 7, 14], [-4, 0, 3, 10], [-7, -4, 0, 7], [-2, 2, 5, 12]], kick: 0, bell: 0 },
  drive:   { pad: 0.06, pulse: 0.09, drone: 1, bright: 1400, prog: [[0, 3, 7, 12], [-4, 0, 3, 10], [-5, -2, 2, 9], [-2, 2, 5, 12]], kick: 0.5, bell: 0, sixteen: true },
  drop:    { pad: 0.0, pulse: 0.0, drone: 0.7, bright: 600, prog: [[0, 7, 12]], kick: 0, bell: 0, high: 0.012 },
  lift:    { pad: 0.075, pulse: 0.03, drone: 0.6, bright: 2600, prog: [[-4, 0, 3, 7], [-2, 2, 5, 9], [0, 4, 7, 11], [-5, -1, 2, 7]], kick: 0, bell: 0.05 },
  calm:    { pad: 0.06, pulse: 0.0, drone: 0.7, bright: 1300, prog: [[0, 3, 7, 10], [-4, 0, 3, 7]], kick: 0, bell: 0.02 },
};

export async function renderScore(duration, opts = {}, ctx = {}) {
  const len = Math.ceil((duration + 1) * SR), ac = new OfflineAudioContext(2, len, SR), R = RNG('score', opts.seed ?? 'er');
  const master = ac.createGain(); master.gain.value = opts.gain ?? 0.9;
  const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3.5; comp.attack.value = 0.01; comp.release.value = 0.25; master.connect(comp); comp.connect(ac.destination);
  const irLen = Math.floor(SR * 3.2), ir = ac.createBuffer(2, irLen, SR);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c), RR = RNG('ir', c); for (let i = 0; i < irLen; i++) d[i] = (RR.f() * 2 - 1) * Math.pow(1 - i / irLen, 3.4); }
  const verb = ac.createConvolver(); verb.buffer = ir; const wet = ac.createGain(); wet.gain.value = 0.32; verb.connect(wet); wet.connect(master);
  const music = ac.createGain(); music.gain.value = opts.off ? 0 : (opts.musicGain ?? 1); music.connect(master); music.connect(verb);
  const fx = ac.createGain(); fx.gain.value = opts.sfxGain ?? 1; fx.connect(master); const fxVerb = ac.createGain(); fxVerb.gain.value = 0.35; fx.connect(fxVerb); fxVerb.connect(verb);
  const noiseBuf = (sec, seed, brown = false) => { const b = ac.createBuffer(1, Math.floor(SR * sec), SR), d = b.getChannelData(0), N = RNG('nz', seed); let last = 0; for (let i = 0; i < d.length; i++) { const w = N.f() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.5; } else d[i] = w; } return b; };
  const WHITE = noiseBuf(4, 'w'), BROWN = noiseBuf(6, 'b', true);
  const env = (g, t0, a, peak, hold, rel, curve = 'lin') => { g.gain.setValueAtTime(0.0001, Math.max(0, t0)); if (curve === 'exp') g.gain.exponentialRampToValueAtTime(Math.max(0.0001, peak), t0 + a); else g.gain.linearRampToValueAtTime(peak, t0 + a); g.gain.setValueAtTime(peak, t0 + a + hold); g.gain.exponentialRampToValueAtTime(0.0001, t0 + a + hold + rel); };
  const noise = (buf, t0, dur, dest, { loop = true } = {}) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = loop; s.connect(dest); s.start(t0, (t0 * 0.37) % (buf.duration - 0.1)); s.stop(t0 + dur); return s; };
  const pan = (dest, p) => { const pn = ac.createStereoPanner(); pn.pan.value = p; pn.connect(dest); return pn; };

  // ---------- sections ----------
  const lineAt = ctx.lineAt || (() => null);
  const secs = (opts.sections && opts.sections.length ? opts.sections : [{ at: 0, mood: opts.mood || 'tension' }]).map((s) => ({ mood: s.mood, t: typeof s.at === 'number' ? s.at : (lineAt(s.at) ?? 0) - (s.lead ?? 0.1) })).sort((a, b) => a.t - b.t);
  if (secs[0].t > 0) secs.unshift({ mood: secs[0].mood, t: 0 });
  const bpm = opts.bpm ?? 92, beat = 60 / bpm, bar = beat * 4, root = opts.root ?? 45; // A2
  const fadeOut = opts.fadeOut ?? 2.5;
  for (let si = 0; si < secs.length; si++) {
    const S0 = Math.max(0, secs[si].t), S1 = si + 1 < secs.length ? secs[si + 1].t : duration + 0.5, M = MOODS[secs[si].mood] || MOODS.tension;
    if (S1 - S0 < 0.2) continue;
    const xf = 0.6; // crossfade between sections
    const secGain = ac.createGain(); secGain.connect(music); secGain.gain.setValueAtTime(0.0001, S0); secGain.gain.linearRampToValueAtTime(1, S0 + xf); secGain.gain.setValueAtTime(1, Math.max(S0 + xf, S1 - 0.05)); secGain.gain.linearRampToValueAtTime(0.0001, S1 + xf * 0.5);
    if (S1 > duration - fadeOut) { secGain.gain.setValueAtTime(1, Math.max(S0 + xf, duration - fadeOut)); secGain.gain.linearRampToValueAtTime(0.0001, duration + 0.3); }
    // drone: sub sine + fifth, slow swell, plus air rumble
    { const o1 = ac.createOscillator(), o2 = ac.createOscillator(), g = ac.createGain(); o1.type = 'sine'; o2.type = 'sine'; o1.frequency.value = mtof(root - 12); o2.frequency.value = mtof(root - 5); g.gain.value = 0.16 * M.drone; o1.connect(g); o2.connect(g); g.connect(secGain); o1.start(S0); o2.start(S0); o1.stop(S1 + 1); o2.stop(S1 + 1);
      const lfo = ac.createOscillator(), lg = ac.createGain(); lfo.frequency.value = 0.09; lg.gain.value = 0.05 * M.drone; lfo.connect(lg); lg.connect(g.gain); lfo.start(S0); lfo.stop(S1 + 1);
      const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 160; const rg = ac.createGain(); rg.gain.value = 0.5 * M.drone; lp.connect(rg); rg.connect(secGain); noise(BROWN, S0, S1 - S0 + 1, lp); }
    if (M.high) { const o = ac.createOscillator(), g = ac.createGain(); o.type = 'sine'; o.frequency.value = mtof(root + 31); g.gain.value = M.high; o.connect(g); g.connect(secGain); o.start(S0); o.stop(S1 + 1); }
    for (let t0 = S0, b = 0; t0 < S1; t0 += bar, b++) {
      const ch = M.prog[b % M.prog.length];
      if (M.pad) { const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(M.bright * 0.5, t0); lp.frequency.linearRampToValueAtTime(M.bright, t0 + bar * 0.6); lp.Q.value = 0.7; lp.connect(secGain);
        for (const n of ch) for (const det of [-7, 7]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(root + 12 + n); o.detune.value = det + R.r(-2, 2); const g = ac.createGain(); env(g, t0, bar * 0.45, M.pad / ch.length, bar * 0.4, bar * 0.7); o.connect(g); g.connect(lp); o.start(t0); o.stop(t0 + bar * 1.8); } }
      if (M.pulse) { const steps = M.sixteen ? 16 : 8; for (let s = 0; s < steps; s++) { const tt = t0 + s * bar / steps; if (tt > S1) break; const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(root - 12 + ch[0] + (s % 8 === 6 ? 12 : 0)); const lp = ac.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.setValueAtTime(900, tt); lp.frequency.exponentialRampToValueAtTime(140, tt + 0.16); const g = ac.createGain(); env(g, tt, 0.004, M.pulse * (s % 4 === 0 ? 1.25 : 0.85), 0.03, 0.16); o.connect(lp); lp.connect(g); g.connect(secGain); o.start(tt); o.stop(tt + 0.3); } }
      if (M.kick) for (let q = 0; q < 4; q++) { const tt = t0 + q * beat; if (tt > S1) break; const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(120, tt); o.frequency.exponentialRampToValueAtTime(40, tt + 0.16); const g = ac.createGain(); env(g, tt, 0.003, 0.28 * M.kick, 0.02, 0.24); o.connect(g); g.connect(secGain); o.start(tt); o.stop(tt + 0.4); }
      if (M.bell) for (let s = 0; s < 8; s++) { if (R.f() < 0.45) continue; const tt = t0 + s * bar / 8; if (tt > S1) break; const n = root + 24 + ch[(s * 3) % ch.length]; for (const [mul, amp] of [[1, 1], [2.76, 0.35], [5.4, 0.12]]) { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.value = mtof(n) * mul; const g = ac.createGain(); env(g, tt, 0.003, M.bell * amp, 0.01, 1.6 / mul); o.connect(g); g.connect(secGain); o.start(tt); o.stop(tt + 2); } }
    }
    // riser into the next section (not into a drop) and a hit when a tense or driving part starts
    if (si + 1 < secs.length && secs[si + 1].mood !== 'drop' && S1 - S0 > 2.5 && opts.risers !== false) sfx('riser', S1 - 1.8, { dur: 1.8, gain: 0.5 });
    if (si > 0 && (secs[si].mood === 'drive' || secs[si].mood === 'tension') && opts.hits !== false) sfx('hit', S0, { gain: 0.6 });
  }

  // ---------- sound effects ----------
  function sfx(name, t, o = {}) {
    if (t < 0 || t > duration + 0.5) return; const G = o.gain ?? 1, P = o.pan ?? 0, D = o.dur;
    const out = ac.createGain(); out.gain.value = G; out.connect(P ? pan(fx, P) : fx);
    const bp = (type, f, q = 1) => { const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; return b; };
    switch (name) {
      case 'whoosh': { // swells into the cut and is gone before the next word starts
        const f = bp('bandpass', 400, 1.2); const g = ac.createGain(); f.frequency.setValueAtTime(300, t - 0.4); f.frequency.exponentialRampToValueAtTime(2400, t - 0.05); f.frequency.exponentialRampToValueAtTime(800, t + 0.12); env(g, t - 0.42, 0.34, 0.45, 0.0, 0.16); f.connect(g); g.connect(out); noise(WHITE, t - 0.45, 0.7, f); break; }
      case 'riser': { const d = D ?? 2; const f = bp('bandpass', 300, 2.5); f.frequency.setValueAtTime(250, t); f.frequency.exponentialRampToValueAtTime(5000, t + d); const g = ac.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + d); g.gain.linearRampToValueAtTime(0.0001, t + d + 0.05); f.connect(g); g.connect(out); noise(WHITE, t, d + 0.1, f); break; }
      case 'hit': case 'boom': { const big = name === 'boom'; const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(big ? 90 : 70, t); o.frequency.exponentialRampToValueAtTime(big ? 24 : 32, t + (big ? 1.2 : 0.7)); const g = ac.createGain(); env(g, t, 0.006, big ? 0.9 : 0.7, 0.05, big ? 2.2 : 1.1); o.connect(g); g.connect(out); o.start(t); o.stop(t + 3);
        const lp = bp('lowpass', big ? 1400 : 700, 0.7); lp.frequency.setValueAtTime(big ? 3000 : 1200, t); lp.frequency.exponentialRampToValueAtTime(200, t + (big ? 2 : 0.8)); const ng = ac.createGain(); env(ng, t, 0.004, big ? 0.9 : 0.4, 0.04, big ? 1.8 : 0.7); lp.connect(ng); ng.connect(out); noise(BROWN, t, 3, lp); if (big) { const hp = bp('highpass', 2500, 0.7), cg = ac.createGain(); env(cg, t, 0.002, 0.25, 0.1, 0.9); hp.connect(cg); cg.connect(out); noise(WHITE, t, 1.4, hp); } break; }
      case 'thud': { const o = ac.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.12); const g = ac.createGain(); env(g, t, 0.003, 0.5, 0.01, 0.18); o.connect(g); g.connect(out); o.start(t); o.stop(t + 0.4); const hp = bp('bandpass', 2200, 0.8), ng = ac.createGain(); env(ng, t, 0.002, 0.3, 0.01, 0.08); hp.connect(ng); ng.connect(out); noise(WHITE, t, 0.2, hp); break; }
      case 'click': { const hp = bp('highpass', 3000, 0.7), g = ac.createGain(); env(g, t, 0.001, 0.7, 0.004, 0.03); hp.connect(g); g.connect(out); noise(WHITE, t, 0.08, hp); const o = ac.createOscillator(); o.frequency.value = 1900; const og = ac.createGain(); env(og, t, 0.001, 0.25, 0.005, 0.02); o.connect(og); og.connect(out); o.start(t); o.stop(t + 0.06); break; }
      case 'alarm': { const d = D ?? 2.0; for (let k = 0; k * 0.5 < d; k++) { const tt = t + k * 0.5; for (const [f, a] of [[880, 0.22], [1760, 0.06], [2640, 0.03]]) { const o = ac.createOscillator(); o.type = 'square'; o.frequency.value = f; const lp = bp('lowpass', 3500, 0.7), g = ac.createGain(); env(g, tt, 0.005, a, 0.24, 0.03); o.connect(lp); lp.connect(g); g.connect(out); o.start(tt); o.stop(tt + 0.32); } } break; }
      case 'quindar': { const f = o.out ? 2475 : 2525, os = ac.createOscillator(); os.type = 'sine'; os.frequency.value = f; const g = ac.createGain(); env(g, t, 0.003, 0.2, 0.24, 0.01); os.connect(g); g.connect(out); os.start(t); os.stop(t + 0.3); break; }
      case 'static': { const d = D ?? 1.2, f = bp('bandpass', 2200, 0.6), g = ac.createGain(); env(g, t, 0.05, 0.22, d - 0.2, 0.15); f.connect(g); g.connect(out); noise(WHITE, t, d + 0.2, f); break; }
      case 'rumble': { const d = D ?? 4, lp = bp('lowpass', 220, 0.7), g = ac.createGain(); env(g, t, 0.6, 0.9, d - 1.2, 0.8); lp.connect(g); g.connect(out); noise(BROWN, t, d + 0.5, lp); const lp2 = bp('bandpass', 700, 0.5), g2 = ac.createGain(); env(g2, t, 0.5, 0.25, d - 1, 0.8); lp2.connect(g2); g2.connect(out); noise(WHITE, t, d + 0.5, lp2); break; }
      case 'wind': { const d = D ?? 3, f = bp('bandpass', 500, 0.5), g = ac.createGain(); env(g, t, 0.6, 0.22, d - 1, 0.6); const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 0.4; lg.gain.value = 250; l.connect(lg); lg.connect(f.frequency); l.start(t); l.stop(t + d + 1); f.connect(g); g.connect(out); noise(WHITE, t, d + 0.5, f); break; }
      case 'jet': { const d = D ?? 3, f = bp('bandpass', 900, 0.4), g = ac.createGain(); env(g, t, 0.4, 0.35, d - 0.8, 0.5); f.connect(g); g.connect(out); noise(WHITE, t, d + 0.5, f); const o = ac.createOscillator(); o.frequency.value = 3200; const og = ac.createGain(); env(og, t, 0.4, 0.03, d - 0.8, 0.5); o.connect(og); og.connect(out); o.start(t); o.stop(t + d + 0.6); const lp = bp('lowpass', 150, 0.7), lg = ac.createGain(); env(lg, t, 0.4, 0.5, d - 0.8, 0.5); lp.connect(lg); lg.connect(out); noise(BROWN, t, d + 0.5, lp); break; }
      case 'splash': { const lp = bp('lowpass', 2500, 0.6), g = ac.createGain(); lp.frequency.setValueAtTime(4000, t); lp.frequency.exponentialRampToValueAtTime(400, t + 1.2); env(g, t, 0.01, 0.7, 0.08, 1.4); lp.connect(g); g.connect(out); noise(WHITE, t, 2, lp); sfx('thud', t, { gain: G * 0.6 }); break; }
      case 'beep': { const o2 = ac.createOscillator(); o2.type = 'sine'; o2.frequency.value = o.freq ?? 1320; const g = ac.createGain(); env(g, t, 0.002, 0.16, 0.08, 0.04); o2.connect(g); g.connect(out); o2.start(t); o2.stop(t + 0.2); break; }
      case 'hiss': { const d = D ?? 2.5, hp = bp('highpass', 2500, 0.7), g = ac.createGain(); env(g, t, 0.02, 0.32, d * 0.3, d * 0.7); hp.connect(g); g.connect(out); noise(WHITE, t, d + 0.3, hp); break; }
      case 'crowd': case 'cheer': { const d = D ?? 3, f = bp('bandpass', name === 'cheer' ? 1400 : 650, 0.6), g = ac.createGain(); env(g, t, name === 'cheer' ? 0.25 : 0.8, name === 'cheer' ? 0.45 : 0.2, d - 1, 0.8); const l = ac.createOscillator(), lg = ac.createGain(); l.frequency.value = 5.3; lg.gain.value = 0.06; l.connect(lg); lg.connect(g.gain); l.start(t); l.stop(t + d + 1); f.connect(g); g.connect(out); noise(WHITE, t, d + 0.5, f); break; }
      case 'tick': { const o2 = ac.createOscillator(); o2.frequency.value = 2400; const g = ac.createGain(); env(g, t, 0.001, 0.15, 0.002, 0.03); o2.connect(g); g.connect(out); o2.start(t); o2.stop(t + 0.05); break; }
      case 'type': { const n = o.n ?? 10, step = o.step ?? 0.06; for (let k = 0; k < n; k++) { const tt = t + k * step * (0.8 + 0.4 * R.f()); const hp = bp('bandpass', 2600 + R.r(-400, 400), 1.5), g = ac.createGain(); env(g, tt, 0.001, 0.22, 0.003, 0.025); hp.connect(g); g.connect(out); noise(WHITE, tt, 0.05, hp); } break; }
      default: console.warn('sfx: unknown', name);
    }
  }
  // cut whooshes (soft, every other cut louder) and the shots' own effects
  (ctx.cuts || []).forEach((c, i) => sfx('whoosh', c.t, { gain: (opts.whoosh ?? 0.28) * (i % 2 ? 0.6 : 1), pan: (i % 3 - 1) * 0.3 }));
  for (const e of ctx.events || []) sfx(e.name, e.t, e);
  const buf = await ac.startRendering();
  return encodeWav(buf.getChannelData(0), buf.getChannelData(1), SR, Math.ceil(duration * SR));
}

function encodeWav(L, Rr, sr, n) {
  n = Math.min(n, L.length);
  const buf = new ArrayBuffer(44 + n * 4), v = new DataView(buf);
  const ws = (o, s) => { for (let i = 0; i < s.length; i++) v.setUint8(o + i, s.charCodeAt(i)); };
  ws(0, 'RIFF'); v.setUint32(4, 36 + n * 4, true); ws(8, 'WAVE'); ws(12, 'fmt '); v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 2, true);
  v.setUint32(24, sr, true); v.setUint32(28, sr * 4, true); v.setUint16(32, 4, true); v.setUint16(34, 16, true); ws(36, 'data'); v.setUint32(40, n * 4, true);
  let o = 44; for (let i = 0; i < n; i++) { v.setInt16(o, Math.round(clamp(L[i], -1, 1) * 32767), true); v.setInt16(o + 2, Math.round(clamp(Rr[i], -1, 1) * 32767), true); o += 4; }
  const bytes = new Uint8Array(buf); let s = ''; const CH = 0x8000;
  for (let i = 0; i < bytes.length; i += CH) s += String.fromCharCode.apply(null, bytes.subarray(i, i + CH));
  return btoa(s);
}
