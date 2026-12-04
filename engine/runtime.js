// event-reel runtime: loads the piece (piece.json, voice.json, story.js, media/credits.json), cuts it into shots on the
// voice lines, builds each shot's 3D set from its scene function and renders any frame on demand: window.renderFrame(t).
// Physically based light, sky domes, bloom, optional motion blur, then a 2D pass for archive prints, clippings,
// labels, the data pill and word-synced captions. Deterministic: a frame depends only on t.
import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import * as core from './kit/core.js';
import * as look from './kit/look.js';
import * as vehicles from './kit/vehicles.js';
import * as space from './kit/space.js';
import * as fx from './kit/fx.js';
import * as inst from './kit/instruments.js';
import * as city from './kit/city.js';
import * as maps from './kit/map.js';
import * as holo from './kit/holo.js';
import { makeHuman, ACTIONS, OUTFITS, mixPose } from './kit/human.js';
import { buildChunks, makeOverlay, srtFromVoice, norm } from './kit/overlay.js';
import { renderScore } from './kit/audio.js';

const { RNG, EASE, clamp, lerp, v3, DEG } = core;
const QS = new URLSearchParams(location.search);
const get = async (u) => { const r = await fetch(u, { cache: 'no-store' }); if (!r.ok) throw new Error(`${u}: ${r.status}`); return r.json(); };
const PIECE = await get('/piece/piece.json');
let VOICE = null; try { VOICE = await get('/piece/voice.json'); } catch { VOICE = null; }
const FORMAT = QS.get('format') || (PIECE.formats || ['9:16'])[0];
const [W, H] = FORMAT === '16:9' ? [1920, 1080] : FORMAT === '1:1' ? [1080, 1080] : [1080, 1920];
const WIDE = W > H, FPS = PIECE.fps || 30;

// fonts (all OFL / Apache, bundled)
for (const [fam, file] of [['ERCap', 'Barlow-Bold.ttf'], ['ERSemi', 'Barlow-SemiBold.ttf'], ['ERCond', 'BarlowCondensed-Bold.ttf'], ['ERCondSemi', 'BarlowCondensed-SemiBold.ttf'], ['ERType', 'SpecialElite-Regular.ttf'], ['ERSerif', 'PlayfairDisplay-Variable.ttf'], ['ERMast', 'UnifrakturMaguntia-Book.ttf']]) {
  try { const f = new FontFace(fam, `url(/engine/fonts/${file})`); await f.load(); document.fonts.add(f); } catch (e) { console.warn('font', fam, e.message); }
}

// archive media: everything the archive tool saved (media/credits.json) is preloaded so frames stay synchronous
let CREDITS = { items: [] }; try { CREDITS = await get('/piece/media/credits.json'); } catch { CREDITS = { items: [] }; }
const MEDIA = new Map(); // src -> HTMLImageElement | { frames: [img], fps }
const loadImg = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => { console.warn('media: cannot load', src); ok(null); }; im.src = src; });
const mediaUrl = (f) => (/^(https?:)?\//.test(f) ? f : '/piece/' + f.replace(/^\.?\//, ''));
for (const it of CREDITS.items || []) {
  if (it.skip) continue;
  if (it.kind === 'clip' && it.dir && it.frames) {
    const frames = []; for (let i = 1; i <= it.frames; i++) frames.push(loadImg(mediaUrl(`${it.dir.replace(/\/?$/, '/')}${String(i).padStart(4, '0')}.jpg`)));
    MEDIA.set(it.id, { clip: true, frames: await Promise.all(frames), fps: it.fps || 12, item: it });
  } else if (it.file) { const im = await loadImg(mediaUrl(it.file)); if (im) MEDIA.set(it.id, { img: im, item: it }); }
}
for (const f of PIECE.images || []) { const im = await loadImg(mediaUrl(f)); if (im) MEDIA.set(f, { img: im, item: { id: f, file: f, title: f, license: 'own drawing' } }); }
const textures = {}; const texLoader = new THREE.TextureLoader();
const loadTex = (name, url) => new Promise((ok) => texLoader.load(url, (t) => { t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; textures[name] = t; ok(t); }, undefined, () => ok(null)));
await Promise.all([loadTex('earth', PIECE.earthTexture ? mediaUrl(PIECE.earthTexture) : '/engine/textures/earth-2k.jpg'), loadTex('moon', '/engine/textures/moon-2k.jpg')]);
if (!textures.earth) await loadTex('earth', '/engine/textures/earth-2k.jpg');

// timeline: one shot per voice line (cut a hair before the line starts), plus optional word splits
if (!VOICE) {
  let t = 0.3; const lines = [];
  const sc = await get('/piece/voice/script.json').catch(() => ({ lines: [] }));
  for (const L of sc.lines) { const words = L.text.split(/\s+/).filter(Boolean), d = words.length / 2.9; lines.push({ id: L.id, text: L.text, t0: t, t1: t + d, words: words.map((w, i) => ({ w, t0: t + (i * d) / words.length, t1: t + ((i + 1) * d) / words.length })) }); t += d + (L.after ?? 0.3); }
  VOICE = { duration: t + 0.8, lines, estimated: true };
}
const DURATION = PIECE.duration || VOICE.duration;
const FRAMES = Math.ceil(DURATION * FPS);
const ER = { THREE, scenes: {}, splits: [], core, look, vehicles, space, fx, inst, city, maps, holo, OUTFITS, ACTIONS, piece: PIECE, voice: VOICE, format: FORMAT, W, H, wide: WIDE, media: MEDIA, credits: CREDITS, textures };
ER.split = (line, word, n = 1, key) => ER.splits.push({ line, word, n, key });
window.ER = ER; window.CEL = ER;
await import('/piece/story.js');

const LEAD = PIECE.cutLead ?? 0.06;
const cuts = VOICE.lines.map((L, i) => ({ key: L.id, t: i === 0 ? 0 : Math.max(0, L.t0 - LEAD), line: L }));
for (const sp of ER.splits) {
  const L = VOICE.lines.find((l) => l.id === sp.line); if (!L) { console.warn('split: no line', sp.line); continue; }
  let seen = 0; const w = L.words.find((x) => norm(x.w) === norm(sp.word) && ++seen === sp.n);
  if (!w) { console.warn('split: word not found', sp.line, sp.word); continue; }
  cuts.push({ key: sp.key, t: Math.max(0, w.t0 - 0.05), line: L, split: true });
}
cuts.sort((a, b) => a.t - b.t);
const SHOTS = cuts.map((c, i) => ({ ...c, t0: c.t, t1: i + 1 < cuts.length ? cuts[i + 1].t : DURATION, index: i }));
const CHUNKS = buildChunks(VOICE, PIECE.captions || {});

// renderer -> HDR multisampled target -> bloom -> tone mapping -> 2D compositor
const glCanvas = document.createElement('canvas');
const renderer = new THREE.WebGLRenderer({ canvas: glCanvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(1); renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = PIECE.exposure ?? 1.0;
renderer.localClippingEnabled = true;
const target = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples: PIECE.msaa ?? 4 });
const composer = new EffectComposer(renderer, target); composer.setPixelRatio(1); composer.setSize(W, H);
const camera = new THREE.PerspectiveCamera(40, W / H, 0.05, 9000);
const renderPass = new RenderPass(new THREE.Scene(), camera); composer.addPass(renderPass);
const bloom = new UnrealBloomPass(new THREE.Vector2(W / 2, H / 2), 0.35, 0.45, 0.9); composer.addPass(bloom);
composer.addPass(new OutputPass());
const pmrem = new THREE.PMREMGenerator(renderer);
const ENV = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const out = document.getElementById('c'); out.width = W; out.height = H; out.style.width = `${Math.min(W, 540 * W / H)}px`;
const ctx = out.getContext('2d', { willReadFrequently: false });
const accum = document.createElement('canvas'); accum.width = W; accum.height = H; const actx = accum.getContext('2d');
const OVER = makeOverlay(W, H, PIECE, MEDIA);

// ---------- people ----------
class Actor {
  constructor(S, rig, o = {}) {
    this.S = S; this.rig = rig; this.root = rig.root; this.acts = []; this.moves = []; this.o = o;
    this.base = v3(o.at || [0, 0, 0]); this.yaw = (o.face ?? 0) * DEG; this.root.position.copy(this.base); this.root.rotation.y = this.yaw;
    if (o.scale) this.root.scale.setScalar(o.scale);
    (o.parent || S.scene).add(this.root); S.actors.push(this);
  }
  act(name, opts = {}, from = 0) { this.acts.push({ name, opts, from: typeof from === 'string' ? this.S.at(from) : from }); this.acts.sort((a, b) => a.from - b.from); return this; }
  move(o) { const m = { ...o, t0: typeof o.t0 === 'string' ? this.S.at(o.t0) : o.t0 ?? 0, t1: typeof o.t1 === 'string' ? this.S.at(o.t1) : o.t1 ?? this.S.dur }; m.pts = (o.path || [o.from || this.base.toArray(), o.to]).map(v3); this.moves.push(m); return this; }
  face(deg) { this.yaw = deg * DEG; return this; }
  pos() { return this.root.position.clone(); }
  head() { const p = new THREE.Vector3(); (this.rig.J.head || this.rig.root).getWorldPosition(p); return p; }
  poseAt(t) {
    const A = this.acts.length ? this.acts : [{ name: 'idle', opts: {}, from: 0 }];
    let i = A.length - 1; while (i > 0 && A[i].from > t) i--;
    const f = (a) => (ACTIONS[a.name] || ACTIONS.idle)(t - (a.opts.local ? a.from : 0), { ...a.opts, A: this.rig });
    let p = f(A[i]);
    if (i > 0 && t - A[i].from < 0.25) p = mixPose(f(A[i - 1]), p, core.smooth((t - A[i].from) / 0.25));
    return p;
  }
  update(t) {
    this.rig.apply(this.poseAt(this.o.still ? 0 : t));
    let pos = this.base.clone(), yaw = this.yaw;
    for (const m of this.moves) {
      if (t < m.t0) { if (m === this.moves[0]) pos = m.pts[0].clone(); continue; }
      const k = (m.ease ? EASE[m.ease] : EASE.linear)((t - m.t0) / Math.max(1e-3, m.t1 - m.t0));
      pos = along(m.pts, k);
      if (m.face !== false) { const ahead = along(m.pts, Math.min(1, k + 0.01)), back = along(m.pts, Math.max(0, k - 0.01)); const d = ahead.sub(back); if (d.lengthSq() > 1e-8) yaw = Math.atan2(d.x, d.z); }
    }
    this.root.position.copy(pos); this.root.rotation.y = yaw;
  }
}
function along(pts, k) { if (pts.length === 1) return pts[0].clone(); const seg = (pts.length - 1) * clamp(k), i = Math.min(pts.length - 2, Math.floor(seg)); return pts[i].clone().lerp(pts[i + 1], seg - i); }

// ---------- camera ----------
function makeCam(S) {
  let fn = () => ({ pos: v3([0, 3, 12]), look: v3([0, 0, 0]), fov: 40 });
  let shake = 0, shakeFn = null, roll = 0, rollFn = null;
  const tt = (x, d) => (typeof x === 'string' ? S.at(x) : x ?? d);
  const span = (o, t, def = 'inOut') => { const t0 = tt(o.t0, 0), t1 = tt(o.t1, S.dur); return (EASE[o.ease || def] || EASE.inOut)((t - t0) / Math.max(1e-3, t1 - t0)); };
  const P = (p) => (typeof p === 'function' ? p : () => v3(p));
  const C = {
    set(o) { const p = v3(o.pos), l = v3(o.look || [0, 0, 0]), f = o.fov ?? 40; fn = () => ({ pos: p.clone(), look: l.clone(), fov: f }); return C; },
    // move({ from: { pos, look, fov }, to: {...}, t0, t1, ease })
    move(o) { const a = o.from, b = o.to; fn = (t) => { const k = span(o, t); return { pos: v3(a.pos).lerp(v3(b.pos), k), look: v3(a.look || [0, 0, 0]).lerp(v3(b.look || a.look || [0, 0, 0]), k), fov: lerp(a.fov ?? 40, b.fov ?? a.fov ?? 40, k) }; }; return C; },
    // keys([{ at, pos, look, fov }...]): eased moves through several framings
    keys(list, o = {}) {
      const K = list.map((k) => ({ ...k, at: tt(k.at, 0) })).sort((a, b) => a.at - b.at), e = EASE[o.ease || 'inOut'];
      fn = (t) => { let i = 0; while (i < K.length - 1 && t > K[i + 1].at) i++; const a = K[i], b = K[Math.min(K.length - 1, i + 1)], k = a === b ? 0 : e((t - a.at) / Math.max(1e-3, b.at - a.at)); return { pos: v3(a.pos).lerp(v3(b.pos ?? a.pos), k), look: v3(a.look || [0, 0, 0]).lerp(v3(b.look || a.look || [0, 0, 0]), k), fov: lerp(a.fov ?? 40, b.fov ?? a.fov ?? 40, k) }; };
      return C;
    },
    orbit(o) { fn = (t) => { const c = P(o.center || [0, 0, 0])(t), k = span({ ease: 'inOut', ...o }, t), a = lerp(o.from ?? 0, o.to ?? 30, k) * DEG, r = lerp(o.radius ?? 10, o.radiusTo ?? o.radius ?? 10, k), h = lerp(o.height ?? 2, o.heightTo ?? o.height ?? 2, k); return { pos: c.clone().add(new THREE.Vector3(Math.sin(a) * r, h, Math.cos(a) * r)), look: c.clone().add(v3(o.look || [0, 0, 0])), fov: lerp(o.fov ?? 40, o.fovTo ?? o.fov ?? 40, k) }; }; return C; },
    // follow a moving thing (vehicle, actor, Object3D or () => Vector3); offset/look in world axes, or local: true for its heading
    track(thing, o = {}) {
      const where = () => (thing.pos ? thing.pos() : thing.isObject3D ? thing.getWorldPosition(new THREE.Vector3()) : typeof thing === 'function' ? thing() : v3(thing));
      fn = (t) => {
        const p = where(), off = v3(o.offset || [0, 3, 14]), lk = v3(o.look || [0, 0, 0]);
        if (o.to) off.lerp(v3(o.to), span(o, t)); if (o.lookTo) lk.lerp(v3(o.lookTo), span(o, t));
        if (o.local) { const obj = thing.root || thing.group || thing; const q = new THREE.Quaternion(); if (obj.getWorldQuaternion) obj.getWorldQuaternion(q); off.applyQuaternion(q); lk.applyQuaternion(q); }
        return { pos: p.clone().add(off), look: p.clone().add(lk), fov: lerp(o.fov ?? 40, o.fovTo ?? o.fov ?? 40, o.fovTo ? span(o, t) : 0) };
      };
      return C;
    },
    push(o) { const look = v3(o.look || [0, 0, 0]), dir = v3(o.dir || [0, 0.3, 1]).normalize(); fn = (t) => { const k = span({ ease: 'out', ...o }, t), d = lerp(o.from ?? 14, o.to ?? 10, k); return { pos: look.clone().addScaledVector(dir, d), look: look.clone(), fov: o.fov ?? 40 }; }; return C; },
    // a fixed camera that the subject passes (fly-by): the camera turns its head to follow
    pan(thing, o = {}) { const pos = v3(o.pos || [0, 2, 20]); fn = (t) => { const p = thing.pos ? thing.pos() : thing.getWorldPosition(new THREE.Vector3()); return { pos: pos.clone(), look: p.add(v3(o.look || [0, 0, 0])), fov: o.fov ?? 40 }; }; return C; },
    // a smooth path: pts [[x,y,z]...] for the camera and look (single point or path)
    path(o) { const cp = new THREE.CatmullRomCurve3(o.pos.map(v3)), cl = Array.isArray(o.look[0]) ? new THREE.CatmullRomCurve3(o.look.map(v3)) : null, l0 = cl ? null : v3(o.look); fn = (t) => { const k = span({ ease: 'inOut', ...o }, t); return { pos: cp.getPoint(k), look: cl ? cl.getPoint(k) : l0.clone(), fov: lerp(o.fov ?? 40, o.fovTo ?? o.fov ?? 40, k) }; }; return C; },
    // frame({ center, radius, dir, dirTo, fill, fillTo, fov, look, t0, t1, ease }): keep a subject of `radius` filling `fill` of the
    // narrow side of the frame (width in 9:16, height in 16:9), seen from `dir` (eased to `dirTo`). Same code frames both formats.
    frame(o) {
      fn = (t) => {
        const k = span({ ease: 'inOut', ...o }, t), c = typeof o.center === 'function' ? o.center(t) : v3(o.center || [0, 0, 0]);
        const d = v3(o.dir || [0.6, 0.25, 1]).normalize(); if (o.dirTo) d.lerp(v3(o.dirTo).normalize(), k).normalize();
        const fov = lerp(o.fov ?? 40, o.fovTo ?? o.fov ?? 40, k), half = Math.min(fov / 2, Math.atan(Math.tan((fov * DEG) / 2) * (W / H)) / DEG) * DEG;
        const fill = lerp(o.fill ?? 0.75, o.fillTo ?? o.fill ?? 0.75, k), dist = (o.radius ?? 5) / Math.tan(half) / fill;
        const look = c.clone().add(v3(o.look || [0, 0, 0]));
        return { pos: c.clone().addScaledVector(d, dist).add(v3(o.lift || [0, 0, 0])), look, fov };
      };
      return C;
    },
    fn(f) { fn = f; return C; },
    shake(a = 0.02, o = {}) { shake = a; shakeFn = o.when ? (t) => o.when(t) : null; return C; },
    roll(r = 0) { if (typeof r === 'function') rollFn = r; else roll = r * DEG; return C; },
    get: (t) => {
      const c = fn(t);
      const sk = shake * (shakeFn ? shakeFn(t) : 1);
      if (sk) { const R = (k) => Math.sin(t * (17.3 + k)) * 0.5 + Math.sin(t * (9.1 + k * 2)) * 0.35 + Math.sin(t * (31.7 + k)) * 0.15; const d = c.pos.distanceTo(c.look); c.pos.add(new THREE.Vector3(R(0), R(1), R(2)).multiplyScalar(sk * d * 0.05)); c.look.add(new THREE.Vector3(R(3), R(4), R(5)).multiplyScalar(sk * d * 0.04)); }
      c.roll = rollFn ? rollFn(t) * DEG : roll; return c;
    },
  };
  return C;
}

// ---------- the per-shot API handed to the scene functions ----------
function makeS(scene, shot) {
  const S = { THREE, scene, camera, key: shot.key, t0: shot.t0, t1: shot.t1, dur: shot.t1 - shot.t0, line: shot.line, index: shot.index, format: FORMAT, wide: WIDE, W, H,
    actors: [], updaters: [], lateUpdaters: [], callouts: [], tags: [], prints: [], clips: [], pills: [], stamps: [], flashes: [], sfx: [], media: [], rng: RNG('shot', shot.key, shot.index), core, textures, ER };
  S.every = (fn) => { S.updaters.push(fn); return S; };
  S.late = (fn) => { S.lateUpdaters.push(fn); return S; };
  S.at = (word, n = 1) => { let seen = 0; const w = shot.line.words.find((x) => norm(x.w) === norm(word) && ++seen === n); if (!w) { console.warn(`S.at: "${word}" not in line ${shot.line.id}`); return 0; } return Math.max(0, w.t0 - shot.t0); };
  S.word = S.at;
  S.end = (word, n = 1) => { let seen = 0; const w = shot.line.words.find((x) => norm(x.w) === norm(word) && ++seen === n); return w ? Math.max(0, w.t1 - shot.t0) : S.dur; };
  const T = (x, d) => (typeof x === 'string' ? S.at(x) : x ?? d);
  S.T = T;
  // look + world
  S.look = (name, o) => { S.lookSet = true; return look.setLook(S, name, o); };
  S.focus = (p, r) => look.focus(S, p, r);
  S.ground = (kind, o) => look.ground(S, kind, o);
  S.ocean = (o) => look.ocean(S, o);
  S.stars = (o) => look.stars(S, o);
  S.bloom = (strength, radius, threshold) => { S.bloomSet = [strength ?? 0.35, radius ?? 0.45, threshold ?? 0.9]; return S; };
  S.exposure = (e) => { S.exposureSet = e; return S; };
  S.motionBlur = (samples = 3, shutter = 0.5) => { S.mblur = { samples, shutter }; return S; };
  S.add = (obj, o = {}) => { if (o.at) obj.position.set(...o.at); if (o.face != null) obj.rotation.y = o.face * DEG; if (o.tilt) obj.rotation.x = o.tilt * DEG; if (o.scale != null) { if (Array.isArray(o.scale)) obj.scale.set(...o.scale); else obj.scale.setScalar(o.scale); } (o.parent || scene).add(obj); if (obj.userData.update) S.every((t) => obj.userData.update(t)); return obj; };
  // kits
  S.vehicle = (kind, o = {}) => vehicles.vehicle(S, kind, o);
  S.city = (o) => city.city(S, o);
  S.terrain = (o) => city.terrain(S, o);
  S.runway = (o) => city.runway(S, o);
  S.rooftop = (o) => city.rooftop(S, o);
  S.building = (o) => city.building(S, o);
  S.earth = (o) => space.earth(S, o);
  S.moon = (o) => space.moon(S, o);
  S.map = (o) => maps.map(S, o);
  S.gauge = (o) => inst.gauge(S, o);
  S.panel = (o) => inst.panel(S, o);
  S.toggle = (o) => inst.toggle(S, o);
  S.light = (o) => inst.lamp(S, o);
  S.hand = (o) => inst.hand(S, o);
  S.levers = (o) => inst.levers(S, o);
  S.screen = (o) => inst.screen(S, o);
  S.xray = (obj, o) => fx.xray(S, obj, o);
  S.ring = (o) => fx.ring(S, o);
  S.airflow = (o) => fx.airflow(S, o);
  S.fire = (o) => fx.fire(S, o);
  S.smoke = (o) => fx.smoke(S, o);
  S.sparks = (o) => fx.sparks(S, o);
  S.burst = (o) => fx.burst(S, o);
  S.vent = (o) => fx.vent(S, o);
  S.holo = (obj, o) => holo.holo(S, obj, o);
  S.grid = (o) => holo.grid(S, o);
  S.trace = (o) => holo.trace(S, o);
  S.human = (o = {}) => new Actor(S, makeHuman(o), o);
  S.crowd = (o = {}) => city.crowd(S, o);
  S.controlRoom = (o) => city.controlRoom(S, o);
  S.holoGlobe = (o) => holo.globe(S, o);
  S.cam = makeCam(S);
  // overlays (2D): labels pinned to 3D points, archive prints, clippings, data pill, date stamp, flashes
  S.label = (text, o = {}) => { const a = T(o.at, 0.15), b = T(o.until, S.dur); S.tags.push({ ...o, text, t0: S.t0 + a, t1: S.t0 + b }); return S; };
  S.tag = S.label;
  S.photo = (o = {}) => { const id = o.id || o.src; if (!MEDIA.has(id)) console.warn(`photo: "${id}" is not in media/credits.json (run the archive step or add it to piece.json images)`); S.media.push(id); const a = T(o.at, 0), b = T(o.until, S.dur); S.prints.push({ ...o, id, t0: S.t0 + a, t1: S.t0 + b, shotT0: S.t0 }); return S; };
  S.clipping = (o = {}) => { const a = T(o.at, 0), b = T(o.until, S.dur); if (o.photo) S.media.push(o.photo); S.clips.push({ ...o, t0: S.t0 + a, t1: S.t0 + b, shotT0: S.t0 }); return S; };
  // pill({ label, value, unit, to?: { value, at, until }, keys?: [[at, value]], conv: 'ft>m' | ..., at, until, cont, color })
  // the value moves between keys (eased); `to: { value, at, until }` is a shortcut for one move
  S.pill = (o = {}) => {
    const a = T(o.at, 0), b = T(o.until, S.dur); let keys;
    if (o.keys) keys = o.keys.map(([k, v]) => [S.t0 + T(k, 0), v]);
    else { keys = [[S.t0 + a, o.value]]; if (o.to) { const ta = T(o.to.at, a), tb = T(o.to.until, ta + 0.8); keys.push([S.t0 + ta, o.value], [S.t0 + tb, o.to.value]); } }
    S.pills.push({ ...o, keys, t0: S.t0 + a, t1: S.t0 + b, shotT0: S.t0 }); return S;
  };
  S.stamp = (text, o = {}) => { const a = T(o.at, 0.2), b = T(o.until, S.dur); S.stamps.push({ ...o, text, t0: S.t0 + a, t1: S.t0 + b }); return S; };
  S.flash = (o = {}) => { const a = T(o.at, 0); S.flashes.push({ color: '#ffffff', dur: 0.35, peak: 0.9, ...o, t0: S.t0 + a }); return S; };
  S.fade = (o = {}) => { const a = T(o.at, S.dur - 1), b = T(o.until, S.dur); S.flashes.push({ fade: true, color: o.color || '#000000', t0: S.t0 + a, t1: S.t0 + b, peak: o.peak ?? 1 }); return S; };
  S.callout = (text, o = {}) => { const a = T(o.at, 0.1), b = T(o.until, S.dur); S.callouts.push({ ...o, text, t0: S.t0 + a, t1: S.t0 + b }); return S; };
  // sound effects: S.sfx('boom', { at: 'bang', gain: 1 })  (names in kit/audio.js)
  S.sfx = (name, o = {}) => { S.sfx.list.push({ name, ...o, t: S.t0 + T(o.at, 0), dur: o.dur != null ? o.dur : null }); return S; };
  S.sfx.list = [];
  S.mediaImage = (id) => { const m = MEDIA.get(id); return m ? m.img || (m.frames && m.frames[0]) : null; };
  S.mediaTexture = (id) => { const im = S.mediaImage(id); if (!im) return null; S.media.push(id); const t = new THREE.Texture(im); t.colorSpace = THREE.SRGBColorSpace; t.needsUpdate = true; return t; };
  return S;
}
function defaultScene(S) { S.look('studio'); S.cam.set({ pos: [0, 2, 12], look: [0, 0, 0] }); }

let CUR = null;
function shotAt(t) { let i = SHOTS.length - 1; while (i > 0 && SHOTS[i].t0 > t) i--; return SHOTS[i]; }
function disposeScene(scene) { scene.traverse((o) => { if (o.material) { for (const m of Array.isArray(o.material) ? o.material : [o.material]) { if (m.userData && m.userData.keep) continue; m.dispose(); } } if (o.geometry && !o.geometry.userData.cached) o.geometry.dispose(); }); }
function build(shot) {
  if (CUR && CUR.shot === shot) return CUR;
  if (CUR) disposeScene(CUR.scene);
  core.resetMaterials();
  const scene = new THREE.Scene(), S = makeS(scene, shot);
  const fn = ER.scenes[shot.key];
  if (!fn) console.warn(`no scene for "${shot.key}", using a default`);
  (fn || defaultScene)(S);
  if (!S.lookSet) look.setLook(S, 'studio');
  scene.environment = ENV;
  CUR = { shot, scene, S };
  return CUR;
}
const tmpV = new THREE.Vector3();
function projectTags(S) {
  for (const g of S.tags) {
    const on = g.on;
    if (!on) { g.sx = g.x != null ? g.x * W : null; g.sy = g.y != null ? g.y * H : null; continue; }
    if (Array.isArray(on)) tmpV.set(...on); else if (on.isVector3) tmpV.copy(on); else if (typeof on === 'function') tmpV.copy(on()); else if (on.root) on.root.getWorldPosition(tmpV); else on.getWorldPosition(tmpV);
    if (g.offset) tmpV.add(v3(g.offset));
    const p = tmpV.clone().project(camera); g.behind = p.z > 1; g.sx = (p.x + 1) / 2 * W; g.sy = (1 - p.y) / 2 * H;
  }
}
function render3D(S, lt) {
  for (const a of S.actors) a.update(lt);
  for (const f of S.updaters) f(lt, lt / S.dur);
  const c = S.cam.get(lt);
  camera.fov = c.fov; camera.aspect = W / H; camera.near = S.near ?? 0.05; camera.far = S.far ?? 9000; camera.updateProjectionMatrix();
  camera.position.copy(c.pos); camera.up.set(0, 1, 0); camera.lookAt(c.look); if (c.roll) camera.rotateZ(c.roll);
  camera.updateMatrixWorld();
  for (const f of S.lateUpdaters) f(lt, lt / S.dur);
  CUR.scene.environmentIntensity = S.envIntensity ?? 0.5;
  renderer.toneMappingExposure = (PIECE.exposure ?? 1) * (S.exposureSet ?? S.lookExposure ?? 1);
  const [bs, br, bt] = S.bloomSet || [0.35, 0.45, 0.9]; bloom.strength = bs; bloom.radius = br; bloom.threshold = bt;
  renderPass.scene = CUR.scene;
  composer.render(0);
}
function renderFrame(t) {
  t = clamp(t, 0, DURATION - 1e-4);
  const { shot, S } = build(shotAt(t));
  const lt = t - shot.t0;
  if (S.mblur && S.mblur.samples > 1) { // motion blur: average a few sub-frames across the shutter
    const n = S.mblur.samples, sh = S.mblur.shutter / FPS;
    for (let i = 0; i < n; i++) { const st = Math.max(0, lt - sh * (1 - i / (n - 1))); render3D(S, st); actx.globalAlpha = 1 / (i + 1); actx.drawImage(glCanvas, 0, 0, W, H); }
    actx.globalAlpha = 1; ctx.drawImage(accum, 0, 0);
  } else { render3D(S, lt); ctx.drawImage(glCanvas, 0, 0, W, H); }
  projectTags(S);
  OVER.frame(ctx, t, { S, frame: Math.round(t * FPS), chunks: CHUNKS });
  return true;
}
window.renderFrame = renderFrame;
// audio: the score plus every sound effect the shots ask for, and a soft whoosh on each cut
window.renderAudioWav = async () => {
  if (PIECE.music === false && PIECE.sfx === false) return null;
  const events = [];
  for (const sh of SHOTS) { const { S } = build(sh); for (const e of S.sfx.list) events.push(e); }
  const cutsT = SHOTS.slice(1).map((s) => ({ t: s.t0, key: s.key }));
  return renderScore(DURATION, { ...(PIECE.music || {}), off: PIECE.music === false }, { events: PIECE.sfx === false ? [] : events, cuts: PIECE.cutWhoosh === false ? [] : cutsT, voice: VOICE, lineAt: (id) => { const L = VOICE.lines.find((l) => l.id === id); return L ? L.t0 : null; } });
};
window.captionsSrt = () => srtFromVoice(VOICE);
window.TIMELINE = { fps: FPS, frames: FRAMES, width: W, height: H, gpu: true, duration: DURATION, shots: SHOTS.map((s) => ({ key: s.key, t0: +s.t0.toFixed(3), t1: +s.t1.toFixed(3), hasScene: !!ER.scenes[s.key] })), estimated: !!VOICE.estimated, chunks: CHUNKS.length };
// media used by every shot (for the credits check)
const TEXTURE_CREDITS = { earth: { id: 'texture-earth', title: 'Earth: Blue Marble Next Generation', author: 'NASA Earth Observatory / NASA EOSDIS GIBS', license: 'Public domain', source: 'https://www.earthdata.nasa.gov/data/tools/gibs' }, moon: { id: 'texture-moon', title: 'Moon: CGI Moon Kit (LRO colour map)', author: 'NASA Scientific Visualization Studio', license: 'Public domain', source: 'https://svs.gsfc.nasa.gov/4720' } };
window.mediaUsed = () => {
  const used = new Set(); let earth = false, moon = false;
  for (const sh of SHOTS) { const { S } = build(sh); for (const id of S.media) used.add(id); for (const c of S.clips) if (c.photo) used.add(c.photo); earth = earth || !!S.usedEarth; moon = moon || !!S.usedMoon; }
  const out = [...used].map((id) => { const m = MEDIA.get(id); return { id, found: !!m, item: m ? m.item : null }; });
  if (earth) { const ek = PIECE.earthTexture ? [...MEDIA.values()].find((m) => m.item && m.item.file === PIECE.earthTexture) : null; out.push({ id: ek ? ek.item.id : 'texture-earth', found: true, item: ek ? ek.item : TEXTURE_CREDITS.earth }); }
  if (moon) out.push({ id: 'texture-moon', found: true, item: TEXTURE_CREDITS.moon });
  return out;
};
// text boxes for the check step
window.textBoxes = (t) => { renderFrame(t); const { S } = build(shotAt(t)); return OVER.boxes(ctx, t, { S, chunks: CHUNKS }); };
if (!QS.has('export')) {
  if (QS.has('t')) renderFrame(parseFloat(QS.get('t')));
  else { const start = performance.now(); const tick = () => { renderFrame(((performance.now() - start) / 1000) % DURATION); requestAnimationFrame(tick); }; requestAnimationFrame(tick); }
}
window.READY = true;
