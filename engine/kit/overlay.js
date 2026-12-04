// event-reel overlay: everything drawn in 2D on top of the 3D frame, so text stays sharp.
//   captions   one short fragment at a time (2-6 words); each word lights up from dim to white as it is spoken
//   pill       the live data pill under the caption: a coloured label chip, the value in both unit systems
//   prints     real archive photos (or a few seconds of archive film) as a tilted print with a typed credit strip
//   clippings  a newspaper clipping card (made-up masthead, real headline text) or a public-domain scan
//   labels     map and 3D labels pinned to world points; a date/place stamp; flashes and fades
import { clamp, EASE, lerp, RNG } from './core.js';

const norm = (w) => w.toLowerCase().replace(/[^a-z0-9']/g, '');
const LS = (x, px) => { if ('letterSpacing' in x) x.letterSpacing = `${Math.round(px * 10) / 10}px`; };

// fragments of up to maxWords / maxChars, broken after punctuation; each keeps its words with times
export function buildChunks(voice, opts = {}) {
  const maxW = opts.maxWords ?? 5, maxC = opts.maxChars ?? 22, out = [];
  if (!voice) return out;
  for (const L of voice.lines) {
    let cur = [];
    const flush = () => { if (cur.length) out.push({ words: cur, text: cur.map((w) => w.w).join(' '), t0: cur[0].t0, t1: cur[cur.length - 1].t1, line: L.id }); cur = []; };
    L.words.forEach((w, i) => {
      const next = [...cur, w], chars = next.map((x) => x.w).join(' ').length;
      if (cur.length && (next.length > maxW || chars > maxC)) flush();
      cur.push(w);
      const nx = L.words[i + 1];
      if (/[.!?;:]["”']?$/.test(w.w) || (/,["”']?$/.test(w.w) && cur.length >= 2) || (nx && nx.t0 - w.t1 > 0.35 && cur.length >= 2)) flush();
    });
    flush();
  }
  // avoid a lonely last word: merge a 1-word fragment into the one before when they share a line and fit
  for (let i = out.length - 1; i > 0; i--) { const a = out[i - 1], b = out[i]; if (b.words.length === 1 && a.line === b.line && !/[.!?]["”']?$/.test(a.text) && (a.text + ' ' + b.text).length <= maxC + 6) { a.words = a.words.concat(b.words); a.text = a.words.map((w) => w.w).join(' '); a.t1 = b.t1; out.splice(i, 1); } }
  for (let i = 0; i < out.length; i++) { const nx = out[i + 1]; out[i].show = out[i].t0 - 0.06; out[i].hide = nx ? Math.min(nx.t0 - 0.06, Math.max(out[i].t1 + 0.6, nx.t0 - 0.06)) : out[i].t1 + 0.9; }
  return out;
}

// unit pairs for the data pill: primary -> secondary
export const CONV = {
  'ft>m': { k: 0.3048, u: 'FT', u2: 'M' }, 'm>ft': { k: 3.28084, u: 'M', u2: 'FT' },
  'mi>km': { k: 1.609344, u: 'MI', u2: 'KM' }, 'km>mi': { k: 0.621371, u: 'KM', u2: 'MI' },
  'mph>kmh': { k: 1.609344, u: 'MPH', u2: 'KM/H' }, 'kt>kmh': { k: 1.852, u: 'KT', u2: 'KM/H' }, 'kmh>mph': { k: 0.621371, u: 'KM/H', u2: 'MPH' },
  'f>c': { f: (v) => (v - 32) * 5 / 9, u: '°F', u2: '°C' }, 'c>f': { f: (v) => v * 9 / 5 + 32, u: '°C', u2: '°F' },
  'lb>kg': { k: 0.45359237, u: 'LB', u2: 'KG' }, 'ton>kg': { k: 907.18474, u: 'TONS', u2: 'KG' }, 'tonne>lb': { k: 2204.62, u: 'TONNES', u2: 'LB' },
  'psi>kpa': { k: 6.894757, u: 'PSI', u2: 'KPA' }, 'gal>l': { k: 3.785411784, u: 'GAL', u2: 'L' }, 'oz>ml': { k: 29.5735, u: 'OZ', u2: 'ML' },
  'in>cm': { k: 2.54, u: 'IN', u2: 'CM' }, 'fps>ms': { k: 0.3048, u: 'FT/S', u2: 'M/S' }, 'nmi>km': { k: 1.852, u: 'NMI', u2: 'KM' },
};
const fmt = (v, dec = 0) => { const s = Math.abs(v).toFixed(dec).split('.'); s[0] = s[0].replace(/\B(?=(\d{3})+(?!\d))/g, ','); return (v < 0 ? '-' : '') + s.join('.'); };
const roundTo = (v, r) => (r ? Math.round(v / r) * r : v);
const CHIP = { amber: '#ffb547', cyan: '#5fd4ff', coral: '#ff6b5b', mint: '#5fe0a8', gold: '#ffd36b', violet: '#b79cff', white: '#e9eef5' };

export function makeOverlay(W, H, PIECE, MEDIA) {
  const wide = W > H, base = wide ? H : W;
  const C = { size: wide ? 0.064 : 0.063, y: wide ? 0.8 : 0.655, dim: 0.42, ...(PIECE.captions || {}) };
  const PY = C.pillY ?? (C.y + (wide ? 0.1 : 0.074));
  const scratch = document.createElement('canvas'); scratch.width = W; scratch.height = H; const sx = scratch.getContext('2d');
  const grainC = document.createElement('canvas'); grainC.width = grainC.height = 256;
  { const g = grainC.getContext('2d'), d = g.createImageData(256, 256), R = RNG('grain'); for (let i = 0; i < d.data.length; i += 4) { const v = 128 + (R.f() - 0.5) * 255 * 0.9; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 255; } g.putImageData(d, 0, 0); }
  let grainPat = null;
  const CLIPS = new Map();

  function fit(x, str, size, maxW, font = 'ERCap', weight = 700, ls = 0) { let s = size; for (;;) { x.font = `${weight} ${s}px ${font}`; LS(x, s * ls); if (x.measureText(str).width <= maxW || s <= 12) break; s -= 2; } return s; }

  // ---------- captions ----------
  function captionLayout(x, ch) {
    const s = fit(x, ch.text, Math.round(base * C.size), W * (C.maxWidth ?? (wide ? 0.72 : 0.7)), 'ERCap', 700, 0.03);
    x.font = `700 ${s}px ERCap`; LS(x, s * 0.03);
    const sp = x.measureText(' ').width, ws = ch.words.map((w) => x.measureText(w.w).width), total = ws.reduce((a, b) => a + b, 0) + sp * (ws.length - 1);
    return { s, sp, ws, total, x0: W / 2 - total / 2, y: H * C.y };
  }
  function drawCaption(x, t, ch) {
    const L = captionLayout(x, ch), k = EASE.out(clamp((t - ch.show) / 0.12)), out = clamp((ch.hide - t) / 0.1);
    x.save(); x.font = `700 ${L.s}px ERCap`; LS(x, L.s * 0.03); x.textBaseline = 'middle'; x.textAlign = 'left';
    let cx = L.x0; const lift = (1 - k) * L.s * 0.18;
    ch.words.forEach((w, i) => {
      const lit = clamp((t - w.t0 + 0.06) / 0.1), a = (C.dim + (1 - C.dim) * lit) * k * out;
      x.globalAlpha = a;
      x.shadowColor = 'rgba(0,6,18,0.85)'; x.shadowBlur = L.s * 0.4; x.shadowOffsetY = L.s * 0.06;
      x.lineWidth = Math.max(4, L.s * 0.16); x.strokeStyle = 'rgba(4,10,22,0.78)'; x.lineJoin = 'round'; x.strokeText(w.w, cx, L.y + lift);
      x.shadowColor = 'transparent'; x.fillStyle = '#ffffff'; x.fillText(w.w, cx, L.y + lift - lit * 0);
      cx += L.ws[i] + L.sp;
    });
    x.restore();
  }
  const captionAt = (t, chunks) => chunks.find((c) => t >= c.show && t < c.hide);

  // ---------- data pill ----------
  function pillValue(p, t) {
    const K = p.keys; if (t <= K[0][0]) return K[0][1];
    for (let i = 1; i < K.length; i++) if (t < K[i][0]) { const a = K[i - 1], b = K[i]; return lerp(a[1], b[1], EASE.inOut((t - a[0]) / Math.max(1e-3, b[0] - a[0]))); }
    return K[K.length - 1][1];
  }
  function pillParts(p, t) {
    const v = pillValue(p, t), cv = CONV[p.conv] || null;
    const a = `${p.prefix || ''}${fmt(roundTo(v, p.round), p.decimals ?? 0)}`, ua = p.unit || (cv ? cv.u : '');
    let b = null, ub = p.unit2 || (cv ? cv.u2 : '');
    if (p.value2 != null) b = fmt(p.value2, p.decimals2 ?? 0);
    else if (cv) { const v2 = cv.f ? cv.f(v) : v * cv.k; b = `${p.prefix || ''}${fmt(roundTo(v2, p.round2), p.decimals2 ?? 0)}`; }
    return { a, ua, b, ub };
  }
  function pillLayout(x, p, t) {
    const s = Math.round(base * (p.size ?? (wide ? 0.04 : 0.04))), P = pillParts(p, t), chip = (p.label || '').toUpperCase();
    x.font = `600 ${Math.round(s * 0.62)}px ERCondSemi`; LS(x, s * 0.08); const wChip = chip ? x.measureText(chip).width + s * 0.9 : 0;
    x.font = `700 ${s}px ERCap`; LS(x, 0); const wa = x.measureText(P.a).width;
    x.font = `600 ${Math.round(s * 0.56)}px ERCondSemi`; LS(x, s * 0.05); const wua = x.measureText(P.ua).width;
    let wb = 0, wub = 0; if (P.b) { x.font = `700 ${s}px ERCap`; LS(x, 0); wb = x.measureText(P.b).width; x.font = `600 ${Math.round(s * 0.56)}px ERCondSemi`; LS(x, s * 0.05); wub = x.measureText(P.ub).width; }
    const pad = s * 0.55, gap = s * 0.22, div = P.b ? s * 0.9 : 0;
    const w = s * 0.22 + wChip + pad + wa + gap + wua + (P.b ? div + wb + gap + wub : 0) + pad, h = s * 1.62;
    return { s, P, chip, wChip, wa, wua, wb, wub, pad, gap, div, w, h, cx: W * (p.x ?? 0.5), cy: H * (p.y ?? PY) };
  }
  function drawPill(x, p, t) {
    const L = pillLayout(x, p, t), col = CHIP[p.color] || p.color || CHIP.amber;
    const enter = p.cont ? 1 : EASE.back(clamp((t - p.t0) / 0.3)), out = clamp((p.t1 - t) / 0.15), a = Math.min(1, clamp((t - p.t0) / 0.12) * (p.cont ? 99 : 1)) * out;
    if (a <= 0) return;
    x.save(); x.globalAlpha = a; x.translate(L.cx, L.cy); x.scale(0.85 + 0.15 * enter, 0.85 + 0.15 * enter); x.translate(-L.w / 2, -L.h / 2);
    x.shadowColor = 'rgba(0,0,0,0.45)'; x.shadowBlur = L.s * 0.7; x.shadowOffsetY = L.s * 0.12;
    x.beginPath(); x.roundRect(0, 0, L.w, L.h, L.h / 2); const g = x.createLinearGradient(0, 0, 0, L.h); g.addColorStop(0, 'rgba(22,32,52,0.9)'); g.addColorStop(1, 'rgba(6,11,22,0.9)'); x.fillStyle = g; x.fill();
    x.shadowColor = 'transparent'; x.lineWidth = Math.max(1.5, L.s * 0.05); x.strokeStyle = 'rgba(255,255,255,0.22)'; x.stroke();
    // label chip
    let cx = L.s * 0.22;
    if (L.chip) {
      const ch = L.h - L.s * 0.44; x.beginPath(); x.roundRect(cx, L.s * 0.22, L.wChip, ch, ch / 2); x.fillStyle = col; x.fill();
      x.fillStyle = '#0a1220'; x.font = `600 ${Math.round(L.s * 0.62)}px ERCondSemi`; LS(x, L.s * 0.08); x.textBaseline = 'middle'; x.textAlign = 'center'; x.fillText(L.chip, cx + L.wChip / 2, L.h / 2 + L.s * 0.03);
      cx += L.wChip;
    }
    cx += L.pad; x.textAlign = 'left'; x.textBaseline = 'alphabetic'; const by = L.h / 2 + L.s * 0.36;
    x.font = `700 ${L.s}px ERCap`; LS(x, 0); x.fillStyle = '#ffffff'; x.fillText(L.P.a, cx, by); cx += L.wa + L.gap;
    x.font = `600 ${Math.round(L.s * 0.56)}px ERCondSemi`; LS(x, L.s * 0.05); x.fillStyle = 'rgba(214,224,240,0.75)'; x.fillText(L.P.ua, cx, by); cx += L.wua;
    if (L.P.b) {
      x.fillStyle = 'rgba(255,255,255,0.25)'; x.fillRect(cx + L.div / 2 - 1, L.h * 0.26, 2, L.h * 0.48); cx += L.div;
      x.font = `700 ${L.s}px ERCap`; LS(x, 0); x.fillStyle = col; x.fillText(L.P.b, cx, by); cx += L.wb + L.gap;
      x.font = `600 ${Math.round(L.s * 0.56)}px ERCondSemi`; LS(x, L.s * 0.05); x.fillStyle = 'rgba(214,224,240,0.75)'; x.fillText(L.P.ub, cx, by);
    }
    x.restore();
  }

  // ---------- archive prints ----------
  const licShort = (it) => { const l = (it.license || '').toLowerCase(); if (/public domain|pd|no known/.test(l)) return 'PUBLIC DOMAIN'; if (/cc0/.test(l)) return 'CC0'; return (it.license || '').toUpperCase(); };
  const creditLine = (it, o) => o.credit || [it.creditShort || it.author || it.provider, it.year || (it.date || '').slice(0, 4), licShort(it)].filter(Boolean).join(' · ').toUpperCase();
  function printGeom(p, im) {
    const ar = clamp(p.aspect ?? (im ? im.width / im.height : 1.3), 0.72, 1.6);
    let w = W * (p.w ?? (wide ? 0.4 : 0.8)); const bw = w * 0.04, bb = w * 0.15;
    let ih = (w - 2 * bw) / ar, h = ih + bw + bb;
    const maxH = H * (wide ? 0.62 : 0.52); if (h > maxH) { const k = maxH / h; w *= k; ih *= k; h = maxH; }
    const cx = W * (p.x ?? (wide ? 0.5 : 0.5)), cy = H * (wide ? Math.min(p.y ?? 0.4, 0.4) : (p.y ?? 0.335));
    return { w, h, bw: w * 0.04, bb: w * 0.15, ih, cx, cy };
  }
  function mediaFrame(m, p, t) {
    if (!m) return null; if (m.img) return m.img;
    const n = m.frames.length, f = Math.floor((t - p.t0 + (p.from ?? 0)) * m.fps); const i = p.loop === false ? Math.min(n - 1, Math.max(0, f)) : ((f % n) + n) % n;
    return m.frames[i] || m.frames.find(Boolean);
  }
  function drawImageCover(x, im, dx, dy, dw, dh, zoom = 1, fx = 0.5, fy = 0.5) {
    const ar = im.width / im.height, dar = dw / dh; let sw, sh;
    if (ar > dar) { sh = im.height / zoom; sw = sh * dar; } else { sw = im.width / zoom; sh = sw / dar; }
    const sx0 = clamp(im.width * fx - sw / 2, 0, im.width - sw), sy0 = clamp(im.height * fy - sh / 2, 0, im.height - sh);
    x.drawImage(im, sx0, sy0, sw, sh, dx, dy, dw, dh);
  }
  function backdrop(x, k, o = {}) { // blur, darken and tint whatever is behind a print
    if (k <= 0) return;
    sx.clearRect(0, 0, W, H); sx.drawImage(x.canvas, 0, 0);
    x.save(); x.globalAlpha = k; x.filter = `blur(${Math.round(base * 0.012)}px) brightness(${o.dim ?? 0.62}) saturate(0.75)`; x.drawImage(scratch, 0, 0); x.filter = 'none';
    x.fillStyle = o.tint || 'rgba(8,20,46,0.32)'; x.fillRect(0, 0, W, H); x.restore();
  }
  function drawPrint(x, p, t) {
    const m = MEDIA.get(p.id), im = mediaFrame(m, p, t), it = m ? m.item : { author: '?', license: '?' };
    const lt = t - p.t0, dur = p.t1 - p.t0, kin = EASE.out(clamp(lt / 0.32)), out = clamp((p.t1 - t) / 0.18);
    if (p.kind === 'full') { // full-frame archive photo with a slow push and a credit tag
      x.save(); x.globalAlpha = Math.min(1, lt / 0.15) * out;
      if (im) { const z = lerp(p.zoom ?? 1.03, p.zoomTo ?? 1.12, EASE.inOut(lt / Math.max(0.5, dur))); drawImageCover(x, im, 0, 0, W, H, z, p.fx ?? 0.5, p.fy ?? 0.5); }
      const g = x.createLinearGradient(0, H * 0.5, 0, H); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,0,0,0.55)'); x.fillStyle = g; x.fillRect(0, H * 0.5, W, H * 0.5);
      x.font = `600 ${Math.round(base * 0.022)}px ERCondSemi`; LS(x, base * 0.003); x.fillStyle = 'rgba(255,255,255,0.85)'; x.textBaseline = 'top'; x.textAlign = 'left';
      x.shadowColor = 'rgba(0,0,0,0.6)'; x.shadowBlur = 6; x.fillText(`ARCHIVE: ${creditLine(it, p)}`, W * 0.06, H * (wide ? 0.06 : 0.1));
      x.restore(); return;
    }
    if (p.backdrop !== false) backdrop(x, Math.min(1, lt / 0.25) * out, p);
    const G = printGeom(p, im), R = RNG('print', p.id, p.t0.toFixed(2));
    const tilt = (p.tilt ?? R.r(-4, 4)) * Math.PI / 180, drift = (p.drift ?? 1.2) * Math.PI / 180;
    const rot = tilt + (1 - kin) * 0.06 * Math.sign(tilt || 1) + drift * (lt / Math.max(1, dur));
    const sc = lerp(1.14, 1, kin) * (1 + 0.025 * (lt / Math.max(1, dur)));
    x.save(); x.globalAlpha = Math.min(1, kin * 1.6) * out; x.translate(G.cx, G.cy + (1 - kin) * G.h * 0.04); x.rotate(rot); x.scale(sc, sc);
    x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = base * 0.035; x.shadowOffsetY = base * 0.014;
    x.fillStyle = '#f4f1ea'; x.fillRect(-G.w / 2, -G.h / 2, G.w, G.h); x.shadowColor = 'transparent';
    const ix = -G.w / 2 + G.bw, iy = -G.h / 2 + G.bw, iw = G.w - 2 * G.bw;
    x.fillStyle = '#1a1a1a'; x.fillRect(ix, iy, iw, G.ih);
    if (im) { x.save(); x.beginPath(); x.rect(ix, iy, iw, G.ih); x.clip(); if (p.mono) x.filter = 'grayscale(1) contrast(1.08)'; drawImageCover(x, im, ix, iy, iw, G.ih, lerp(p.zoom ?? 1.0, p.zoomTo ?? 1.07, EASE.inOut(lt / Math.max(0.5, dur))), p.fx ?? 0.5, p.fy ?? 0.5); x.filter = 'none'; x.restore(); }
    // inner shade + gloss
    const gl = x.createLinearGradient(ix, iy, ix + iw, iy + G.ih); gl.addColorStop(0, 'rgba(255,255,255,0.08)'); gl.addColorStop(0.5, 'rgba(255,255,255,0)'); gl.addColorStop(1, 'rgba(0,0,0,0.12)'); x.fillStyle = gl; x.fillRect(ix, iy, iw, G.ih);
    // typed credit strip on the print
    const fs = Math.max(12, Math.round(G.w * 0.032)); x.font = `${fs}px ERType`; LS(x, 0); x.fillStyle = 'rgba(40,36,30,0.85)'; x.textBaseline = 'middle'; x.textAlign = 'left';
    const line1 = p.note ? p.note : creditLine(it, p), line2 = p.note ? creditLine(it, p) : '';
    const ty = G.h / 2 - G.bb / 2; let s1 = fs; while (x.measureText(line1).width > iw && s1 > 10) { s1--; x.font = `${s1}px ERType`; }
    x.fillText(line1, ix, line2 ? ty - fs * 0.55 : ty);
    if (line2) { let s2 = Math.round(fs * 0.78); x.font = `${s2}px ERType`; while (x.measureText(line2).width > iw && s2 > 9) { s2--; x.font = `${s2}px ERType`; } x.fillStyle = 'rgba(40,36,30,0.6)'; x.fillText(line2, ix, ty + fs * 0.65); }
    // a strip of tape
    if (p.tape !== false) { x.save(); x.translate(R.r(-0.12, 0.12) * G.w, -G.h / 2); x.rotate(R.r(-0.12, 0.12)); x.fillStyle = 'rgba(236,226,196,0.72)'; x.fillRect(-G.w * 0.13, -G.w * 0.035, G.w * 0.26, G.w * 0.07); x.restore(); }
    x.restore();
  }

  // ---------- newspaper clipping ----------
  function wrap(x, text, maxW) { const words = text.split(/\s+/), lines = []; let cur = ''; for (const w of words) { const n = cur ? cur + ' ' + w : w; if (x.measureText(n).width > maxW && cur) { lines.push(cur); cur = w; } else cur = n; } if (cur) lines.push(cur); return lines; }
  function clippingCanvas(c) {
    const key = JSON.stringify([c.masthead, c.date, c.head, c.sub, c.photo, c.w, c.h, c.dateline, c.price]);
    if (CLIPS.has(key)) return CLIPS.get(key);
    const PW = 1000, PH = Math.round(PW * (c.ratio ?? 1.18)), cv = document.createElement('canvas'); cv.width = PW; cv.height = PH; const x = cv.getContext('2d'), R = RNG('clip', key);
    // paper with fibres, a deckled edge and age at the borders
    x.fillStyle = '#efe8d8'; x.beginPath(); x.moveTo(0, 0);
    for (let i = 0; i <= 40; i++) x.lineTo(i * PW / 40, R.r(0, 7)); for (let i = 0; i <= 50; i++) x.lineTo(PW - R.r(0, 7), i * PH / 50); for (let i = 40; i >= 0; i--) x.lineTo(i * PW / 40, PH - R.r(0, 7)); for (let i = 50; i >= 0; i--) x.lineTo(R.r(0, 7), i * PH / 50); x.closePath(); x.fill(); x.save(); x.clip();
    for (let i = 0; i < 2600; i++) { x.fillStyle = `rgba(${R.f() < 0.5 ? '90,70,40' : '255,255,255'},${R.r(0.02, 0.07)})`; x.fillRect(R.f() * PW, R.f() * PH, R.r(1, 3), R.r(1, 3)); }
    const age = x.createRadialGradient(PW / 2, PH / 2, PW * 0.3, PW / 2, PH / 2, PW * 0.85); age.addColorStop(0, 'rgba(160,120,60,0)'); age.addColorStop(1, 'rgba(160,120,60,0.22)'); x.fillStyle = age; x.fillRect(0, 0, PW, PH);
    const ink = '#1d1a16'; x.fillStyle = ink; x.textAlign = 'center'; x.textBaseline = 'alphabetic';
    let y = 96; x.font = `86px ERMast`; LS(x, 0); x.fillText(c.masthead || 'The Evening Ledger', PW / 2, y);
    y += 22; x.fillRect(40, y, PW - 80, 3); y += 30; x.font = `600 22px ERCondSemi`; LS(x, 3); x.fillText((c.dateline || `${c.date || ''}${c.price ? '   ·   ' + c.price : ''}`).toUpperCase(), PW / 2, y); y += 14; x.fillRect(40, y, PW - 80, 1.5); y += 4; x.fillRect(40, y, PW - 80, 1.5);
    // headline
    let hs = c.headSize ?? 112; x.font = `700 ${hs}px ERCond`; LS(x, 0); let lines = wrap(x, (c.head || '').toUpperCase(), PW - 90);
    while ((lines.length > 3 || lines.some((l) => x.measureText(l).width > PW - 90)) && hs > 50) { hs -= 4; x.font = `700 ${hs}px ERCond`; lines = wrap(x, (c.head || '').toUpperCase(), PW - 90); }
    y += hs * 0.95; for (const l of lines) { x.fillText(l, PW / 2, y); y += hs * 0.98; }
    if (c.sub) { y += 6; x.font = `italic 500 34px ERSerif`; for (const l of wrap(x, c.sub, PW - 140)) { x.fillText(l, PW / 2, y); y += 40; } }
    y += 14; x.fillRect(40, y, PW - 80, 1.5); y += 22;
    // body: a photo slot (archive image) and greyed columns of text
    const colW = (PW - 80 - 40) / 3; let photoH = 0;
    const im = c.photo && MEDIA.get(c.photo) ? (MEDIA.get(c.photo).img || MEDIA.get(c.photo).frames[0]) : null;
    if (im) { photoH = Math.min(PH - y - 120, (colW * 2 + 20) / (im.width / im.height)); x.save(); x.filter = 'grayscale(1) contrast(1.15) brightness(1.05)'; drawImageCover(x, im, 40, y, colW * 2 + 20, photoH); x.restore(); x.globalAlpha = 0.18; x.fillStyle = '#d8c9a8'; x.fillRect(40, y, colW * 2 + 20, photoH); x.globalAlpha = 1; x.fillStyle = ink; }
    for (let col = 0; col < 3; col++) {
      const cx = 40 + col * (colW + 20); let yy = col < 2 && photoH ? y + photoH + 26 : y + 8;
      while (yy < PH - 40) { const lw = R.f() < 0.12 ? colW * R.r(0.3, 0.7) : colW; x.fillStyle = 'rgba(40,34,26,0.32)'; x.fillRect(cx, yy, lw, 7); yy += 15; if (R.f() < 0.07) yy += 10; }
    }
    x.restore();
    CLIPS.set(key, cv); return cv;
  }
  function drawClipping(x, c, t) {
    const lt = t - c.t0, dur = c.t1 - c.t0, kin = EASE.out(clamp(lt / 0.35)), out = clamp((c.t1 - t) / 0.18);
    if (c.backdrop !== false) backdrop(x, Math.min(1, lt / 0.25) * out, c);
    const cv = clippingCanvas(c), w = W * (c.w ?? (wide ? 0.36 : 0.8)), h = w * cv.height / cv.width;
    const cx = W * (c.x ?? 0.5), cy = H * (c.y ?? (wide ? 0.45 : 0.34));
    const tilt = (c.tilt ?? -3) * Math.PI / 180, rot = tilt + (1 - kin) * 0.08 + 0.012 * (lt / Math.max(1, dur));
    x.save(); x.globalAlpha = Math.min(1, kin * 1.6) * out; x.translate(cx, cy + (1 - kin) * h * 0.08); x.rotate(rot); const sc = lerp(1.18, 1, kin) * (1 + 0.03 * lt / Math.max(1, dur)); x.scale(sc, sc);
    x.shadowColor = 'rgba(0,0,0,0.5)'; x.shadowBlur = base * 0.03; x.shadowOffsetY = base * 0.012; x.drawImage(cv, -w / 2, -h / 2, w, h); x.shadowColor = 'transparent';
    if (c.note || c.credit) { const fs = Math.max(12, Math.round(w * 0.028)); x.font = `${fs}px ERType`; x.fillStyle = 'rgba(255,255,255,0.85)'; x.textAlign = 'left'; x.textBaseline = 'top'; x.fillText((c.credit || c.note).toUpperCase(), -w / 2, h / 2 + fs * 0.6); }
    x.restore();
  }

  // ---------- labels, stamps, flashes ----------
  function labelBox(x, g) { const s = Math.round(base * (g.size ?? (wide ? 0.032 : 0.036))); x.font = `700 ${s}px ERCond`; LS(x, s * 0.1); const w = x.measureText(g.text.toUpperCase()).width, h = s * 1.1; return { s, w, h }; }
  function drawLabel(x, g, t) {
    if (g.sx == null || g.behind) return;
    const k = EASE.out(clamp((t - g.t0) / 0.3)), out = clamp((g.t1 - t) / 0.15); if (k * out <= 0) return;
    const B = labelBox(x, g), lift = g.pin === false ? 0 : (g.lift ?? 0.07) * H, tx = g.sx + (g.dx ?? 0) * W, ty = g.sy - lift + (1 - k) * B.s * 0.4;
    x.save(); x.globalAlpha = k * out;
    if (g.pin !== false) { // dot + leader line
      x.strokeStyle = 'rgba(255,255,255,0.85)'; x.lineWidth = Math.max(2, B.s * 0.06); x.beginPath(); x.moveTo(g.sx, g.sy); x.lineTo(tx, ty + B.s * 0.55); x.stroke();
      x.fillStyle = g.dot || '#ffffff'; x.beginPath(); x.arc(g.sx, g.sy, B.s * 0.2, 0, 7); x.fill(); x.strokeStyle = 'rgba(0,0,0,0.5)'; x.lineWidth = 2; x.stroke();
    }
    x.font = `700 ${B.s}px ERCond`; LS(x, B.s * 0.1); x.textAlign = 'center'; x.textBaseline = 'middle';
    x.lineJoin = 'round'; x.lineWidth = B.s * 0.22; x.strokeStyle = 'rgba(5,10,20,0.6)'; x.strokeText(g.text.toUpperCase(), tx, ty);
    x.fillStyle = g.color || '#ffffff'; x.fillText(g.text.toUpperCase(), tx, ty);
    if (g.sub) { const s2 = Math.round(B.s * 0.55); x.font = `600 ${s2}px ERCondSemi`; LS(x, s2 * 0.12); x.lineWidth = s2 * 0.2; x.strokeText(g.sub.toUpperCase(), tx, ty + B.s * 0.85); x.fillStyle = 'rgba(255,255,255,0.85)'; x.fillText(g.sub.toUpperCase(), tx, ty + B.s * 0.85); }
    x.restore();
  }
  function stampBox(x, st) { const s = Math.round(base * (wide ? 0.026 : 0.03)); x.font = `600 ${s}px ERCondSemi`; LS(x, s * 0.14); return { s, w: x.measureText(st.text.toUpperCase()).width + s * 1.3, h: s * 1.9, x: W * (st.x ?? 0.065), y: H * (st.y ?? (wide ? 0.07 : 0.115)) }; }
  function drawStamp(x, st, t) {
    const lt = t - st.t0, out = clamp((st.t1 - t) / 0.2); if (lt < 0 || out <= 0) return;
    const B = stampBox(x, st), str = st.text.toUpperCase(), n = Math.floor(clamp(lt / (st.typeDur ?? 0.7)) * str.length), shown = str.slice(0, n);
    x.save(); x.globalAlpha = out;
    x.fillStyle = 'rgba(6,12,24,0.55)'; x.beginPath(); x.roundRect(B.x, B.y, B.w, B.h, B.s * 0.25); x.fill();
    x.fillStyle = st.color || '#ff5a4a'; x.beginPath(); x.arc(B.x + B.s * 0.55, B.y + B.h / 2, B.s * 0.2, 0, 7); x.fill();
    x.font = `600 ${B.s}px ERCondSemi`; LS(x, B.s * 0.14); x.fillStyle = '#ffffff'; x.textBaseline = 'middle'; x.textAlign = 'left'; x.fillText(shown, B.x + B.s * 0.95, B.y + B.h / 2 + B.s * 0.04);
    if (n < str.length && Math.floor(lt * 8) % 2 === 0) { const cw = x.measureText(shown).width; x.fillRect(B.x + B.s * 0.98 + cw, B.y + B.h * 0.22, B.s * 0.45, B.h * 0.56); }
    x.restore();
  }
  function drawCallout(x, c, t) {
    const k = clamp((t - c.t0) / 0.3), out = clamp((c.t1 - t) / 0.15); const s = Math.round(base * (c.size ?? 0.1)); x.save(); x.globalAlpha = Math.min(1, k * 2) * out;
    x.font = `700 ${s}px ERCond`; LS(x, s * 0.04); x.textAlign = 'center'; x.textBaseline = 'middle'; const cy = H * (c.y ?? 0.25), cx = W * (c.x ?? 0.5); x.translate(cx, cy); const sc = EASE.back(k); x.scale(sc, sc);
    x.lineJoin = 'round'; x.lineWidth = s * 0.16; x.strokeStyle = 'rgba(5,10,20,0.6)'; x.strokeText(c.text, 0, 0); x.fillStyle = c.color || '#ffffff'; x.fillText(c.text, 0, 0); x.restore();
  }
  function finish(x, frame) {
    if (PIECE.vignette !== false) { const g = x.createRadialGradient(W / 2, H * 0.48, Math.min(W, H) * 0.38, W / 2, H / 2, Math.hypot(W, H) * 0.6); g.addColorStop(0, 'rgba(0,0,0,0)'); g.addColorStop(1, 'rgba(0,4,12,0.34)'); x.fillStyle = g; x.fillRect(0, 0, W, H); }
    const gr = PIECE.grain ?? 0.05; if (gr > 0) { if (!grainPat) grainPat = x.createPattern(grainC, 'repeat'); const R = RNG('gf', frame); x.save(); x.globalAlpha = gr; x.globalCompositeOperation = 'overlay'; x.translate(-R.f() * 256, -R.f() * 256); x.fillStyle = grainPat; x.fillRect(0, 0, W + 256, H + 256); x.restore(); }
  }

  return {
    C, fit,
    frame(x, t, { S, frame, chunks }) {
      // prints and clippings first (they blur what is behind them), then labels, stamps, flashes, pill, captions
      finish(x, frame);
      for (const p of S.prints) if (t >= p.t0 && t < p.t1) drawPrint(x, p, t);
      for (const c of S.clips) if (t >= c.t0 && t < c.t1) drawClipping(x, c, t);
      for (const g of S.tags) if (t >= g.t0 && t < g.t1) drawLabel(x, g, t);
      for (const st of S.stamps) if (t >= st.t0 && t < st.t1) drawStamp(x, st, t);
      for (const c of S.callouts) if (t >= c.t0 && t < c.t1) drawCallout(x, c, t);
      for (const f of S.flashes) {
        if (f.fade) { if (t >= f.t0) { x.save(); x.globalAlpha = f.peak * EASE.inOut(clamp((t - f.t0) / Math.max(0.01, f.t1 - f.t0))); x.fillStyle = f.color; x.fillRect(0, 0, W, H); x.restore(); } continue; }
        const k = (t - f.t0) / f.dur; if (k >= 0 && k < 1) { x.save(); x.globalAlpha = f.peak * Math.pow(1 - k, 2); x.fillStyle = f.color; x.fillRect(0, 0, W, H); x.restore(); }
      }
      for (const p of S.pills) if (t >= p.t0 && t < p.t1) drawPill(x, p, t);
      if (PIECE.captions !== false) { const ch = captionAt(t, chunks); if (ch) drawCaption(x, t, ch); }
    },
    boxes(x, t, { S, chunks }) {
      const out = [];
      const ch = PIECE.captions !== false ? captionAt(t, chunks) : null;
      if (ch) { const L = captionLayout(x, ch); out.push({ kind: 'caption', text: ch.text, x: L.x0 - L.s * 0.1, y: L.y - L.s * 0.62, w: L.total + L.s * 0.2, h: L.s * 1.24 }); }
      for (const p of S.pills) if (t >= p.t0 && t < p.t1) { const L = pillLayout(x, p, t); out.push({ kind: 'pill', text: `${p.label || ''} ${L.P.a}`, x: L.cx - L.w / 2, y: L.cy - L.h / 2, w: L.w, h: L.h }); }
      for (const g of S.tags) if (t >= g.t0 && t < g.t1 && g.sx != null && !g.behind) { const B = labelBox(x, g), lift = g.pin === false ? 0 : (g.lift ?? 0.07) * H, tx = g.sx + (g.dx ?? 0) * W; out.push({ kind: 'label', text: g.text, x: tx - B.w / 2, y: g.sy - lift - B.h / 2, w: B.w, h: B.h, soft: g.soft }); }
      for (const p of S.prints) if (t >= p.t0 && t < p.t1 && p.kind !== 'full') { const m = MEDIA.get(p.id), G = printGeom(p, m && (m.img || (m.frames && m.frames[0]))); out.push({ kind: 'print', text: p.id, x: G.cx - G.w / 2, y: G.cy - G.h / 2, w: G.w, h: G.h }); }
      for (const c of S.clips) if (t >= c.t0 && t < c.t1) { const w = W * (c.w ?? (wide ? 0.36 : 0.8)), h = w * (c.ratio ?? 1.18); out.push({ kind: 'clipping', text: c.head || '', x: W * (c.x ?? 0.5) - w / 2, y: H * (c.y ?? (wide ? 0.45 : 0.34)) - h / 2, w, h }); }
      for (const st of S.stamps) if (t >= st.t0 && t < st.t1) { const B = stampBox(x, st); out.push({ kind: 'stamp', text: st.text, x: B.x, y: B.y, w: B.w, h: B.h }); }
      return out;
    },
  };
}

// SRT cues from the voice words: phrases up to ~42 characters / 7 words, broken at punctuation
export function srtFromVoice(voice) {
  const cues = []; if (!voice) return '';
  for (const L of voice.lines) {
    let cur = [];
    const flush = () => { if (cur.length) cues.push({ t0: cur[0].t0, t1: cur[cur.length - 1].t1, text: cur.map((w) => w.w).join(' ') }); cur = []; };
    for (const w of L.words) { const next = [...cur, w].map((q) => q.w).join(' '); if (cur.length && (next.length > 42 || cur.length >= 7)) flush(); cur.push(w); if (/[.!?;:]["”']?$/.test(w.w) || (/,$/.test(w.w) && cur.length >= 4)) flush(); }
    flush();
  }
  const ts = (s) => { const ms = Math.max(0, Math.round(s * 1000)), h = Math.floor(ms / 3600000), m = Math.floor(ms / 60000) % 60, sec = Math.floor(ms / 1000) % 60; return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(sec).padStart(2, '0')},${String(ms % 1000).padStart(3, '0')}`; };
  for (let i = 0; i < cues.length; i++) { const nx = cues[i + 1]; cues[i].end = Math.max(cues[i].t1 + 0.15, cues[i].t0 + 0.6); if (nx) cues[i].end = Math.min(cues[i].end, nx.t0 - 0.02); }
  return cues.map((c, i) => `${i + 1}\n${ts(c.t0)} --> ${ts(c.end)}\n${c.text}\n`).join('\n');
}
export { norm };
