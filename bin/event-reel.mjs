#!/usr/bin/env node
// event-reel: 3D re-tellings of real events with real archive photos, drawn in code. Free and local
// (three.js, Phonon or Kokoro, whisper.cpp, Chromium, ffmpeg; archive search through free public APIs, no keys).
//   event-reel doctor                                   check every dependency, print the fix for anything missing
//   event-reel new <piece-dir> [--from apollo13]        copy the starter (or an example) into <piece-dir>
//   event-reel research <piece> "<event>"               start facts.md: encyclopedia summary + its reference links + archive leads
//   event-reel archive <piece> "<query>" [--sources nasa,commons,loc,nara,ia,flickr] [--max 12] [--video]
//                                                       find public-domain / free-licence photos and film, save them + media/credits.json
//   event-reel basemap <piece> <lon0,lat0,lon1,lat1> [--layer bluemarble|modis] [--name id] [--px 2048]
//                                                       a satellite map crop (NASA GIBS, public domain) for S.map({ image })
//   event-reel voice <piece> [--voice Preston] [--speed 1.15] [--only id1,id2] [--seed 1] [--engine kokoro]
//                                                      one take per script line (Phonon) -> voice.wav + word times; voice --setup installs Phonon
//   event-reel still <piece> <t1,t2,..|shots|early|late> <out.png> [--format 9:16|16:9] [--scale 0.3] [--cols 7]
//   event-reel check <piece> [--format F]               safe zones, overlaps, archive licences, deterministic frames
//   event-reel render <piece> [out.mp4] [--format F] [--workers 3]
//                                                       MP4 (H.264 + AAC, -14 LUFS) + .srt + .credits.txt, frame cache deleted
//   event-reel credits <piece>                          print the description credit block for everything in media/
import { spawnSync } from 'node:child_process';
import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';
import { speak, setup, voiceDoctor } from '../tools/narrator.mjs';

const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const T = path.join(SKILL, 'tools'), HOME = os.homedir(), WIN = process.platform === 'win32';
const argv = process.argv.slice(2), cmd = argv[0] || 'help', rest = argv.slice(1);
const opt = (k, d) => { const i = rest.indexOf('--' + k); return i >= 0 ? rest[i + 1] : d; };
const exists = (p) => { try { return fs.existsSync(p); } catch { return false; } };
const firstExisting = (...ps) => ps.find((p) => p && exists(p));

const whisperDir = path.join(HOME, '.cache', 'whisper');
const WHISPER_CLI = process.env.WHISPER_CLI || firstExisting(path.join(whisperDir, WIN ? 'whisper-cli.exe' : 'whisper-cli')) || 'whisper-cli';
const WHISPER_MODEL = process.env.WHISPER_MODEL || path.join(whisperDir, 'ggml-base.en.bin');
const KOKORO_DIR = process.env.KOKORO_DIR || firstExisting(path.join(HOME, '.cache', 'kokoro'), path.join(HOME, '.cache', 'hyperframes', 'tts')) || path.join(HOME, '.cache', 'kokoro');
const pyOK = (py) => (WIN && /\.(cmd|bat)$/i.test(py) ? spawnSync(`"${py}" -c "import kokoro_onnx, soundfile"`, { stdio: 'ignore', shell: true }) : spawnSync(py, ['-c', 'import kokoro_onnx, soundfile'], { stdio: 'ignore' })).status === 0;
const KOKORO_PY = process.env.KOKORO_PY || [WIN ? 'python' : 'python3', 'python3', 'python'].find((p) => { try { return pyOK(p); } catch { return false; } }) || (WIN ? 'python' : 'python3');
const env = { ...process.env, WHISPER_CLI, WHISPER_MODEL, KOKORO_DIR, PYTHONUTF8: '1' };
delete env.NODE_PATH;
const q = (a) => (/[\s"]/.test(a) ? `"${a.replace(/"/g, '\\"')}"` : a);
const run = (bin, args, o = {}) => { const sh = WIN && /\.(cmd|bat)$/i.test(bin); const r = sh ? spawnSync([q(bin), ...args.map(q)].join(' '), { stdio: 'inherit', env, shell: true, ...o }) : spawnSync(bin, args, { stdio: 'inherit', env, ...o }); if (r.error) { console.error(`${bin}: ${r.error.message}`); return 1; } return r.status ?? 1; };
const node = (script, args) => run(process.execPath, [path.join(T, script), ...args]);

switch (cmd) {
  case 'doctor': {
    let ok = true; const line = (good, what, fix) => { console.log(`  ${good ? 'ok     ' : 'MISSING'} ${what}${good ? '' : `  ->  ${fix}`}`); if (!good) ok = false; };
    console.log(`event-reel doctor (${SKILL})`);
    line(+process.versions.node.split('.')[0] >= 18, `node ${process.versions.node}`, 'install Node 18+');
    line(spawnSync('ffmpeg', ['-version'], { stdio: 'ignore' }).status === 0, 'ffmpeg', WIN ? 'winget install Gyan.FFmpeg' : 'brew install ffmpeg / apt install ffmpeg');
    const req = createRequire(path.join(SKILL, 'package.json'));
    let pw = null; try { pw = req('playwright'); } catch {}
    line(!!pw, 'playwright (skill)', `cd "${SKILL}" && npm install`);
    line(!!pw && exists(pw.chromium.executablePath()), 'chromium for playwright', `cd "${SKILL}" && npx playwright install chromium`);
    line(exists(path.join(SKILL, 'node_modules', 'three', 'build', 'three.module.js')), 'three.js (skill)', `cd "${SKILL}" && npm install`);
    line(spawnSync(WHISPER_CLI, ['-h'], { stdio: 'ignore' }).status === 0, `whisper-cli (${WHISPER_CLI})`, 'build whisper.cpp or download a release; put whisper-cli on PATH or set WHISPER_CLI');
    line(exists(WHISPER_MODEL), `whisper model (${WHISPER_MODEL})`, 'download ggml-base.en.bin from huggingface.co/ggerganov/whisper.cpp into ~/.cache/whisper/');
    if (!voiceDoctor({ cli: fileURLToPath(import.meta.url), kokoroPy: KOKORO_PY, kokoro: [
      [pyOK(KOKORO_PY), `kokoro python (${KOKORO_PY})`, 'pip install kokoro-onnx soundfile (or set KOKORO_PY to a python that has them)'],
      [exists(path.join(KOKORO_DIR, 'models', 'kokoro-v1.0.onnx')) && exists(path.join(KOKORO_DIR, 'voices', 'voices-v1.0.bin')), `kokoro model files (${KOKORO_DIR})`, 'download kokoro-v1.0.onnx and voices-v1.0.bin from github.com/thewh1teagle/kokoro-onnx releases into <KOKORO_DIR>/models and <KOKORO_DIR>/voices'],
    ] })) ok = false;
    try { const r = await fetch('https://images-api.nasa.gov/search?q=apollo&page_size=1', { signal: AbortSignal.timeout(10000) }); line(r.ok, 'archive APIs reachable (images-api.nasa.gov)', 'check your internet connection; archive search needs it, rendering does not'); } catch { line(false, 'archive APIs reachable (images-api.nasa.gov)', 'check your internet connection; archive search needs it, rendering does not'); }
    if (pw && exists(pw.chromium.executablePath())) {
      const args = WIN ? ['--use-angle=d3d11', '--enable-gpu', '--ignore-gpu-blocklist'] : process.platform === 'darwin' ? ['--use-angle=metal', '--enable-gpu', '--ignore-gpu-blocklist'] : ['--use-angle=vulkan', '--enable-features=Vulkan', '--enable-gpu', '--ignore-gpu-blocklist'];
      const b = await pw.chromium.launch({ args }); const p = await b.newPage();
      const r = await p.evaluate(() => { const gl = document.createElement('canvas').getContext('webgl2'); if (!gl) return 'none'; const e = gl.getExtension('WEBGL_debug_renderer_info'); return String(e ? gl.getParameter(e.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)); });
      await b.close();
      const soft = /swiftshader|llvmpipe|software|none/i.test(r);
      console.log(`  ${soft ? 'slow   ' : 'ok     '} WebGL: ${r}${soft ? '  (software rendering: correct but slower)' : ''}`);
    }
    console.log(ok ? 'all good' : 'fix the MISSING lines above'); process.exit(ok ? 0 : 1);
  }
  case 'new': {
    const dest = path.resolve(rest[0] || ''); if (!rest[0]) { console.error('usage: event-reel new <piece-dir> [--from apollo13]'); process.exit(2); }
    const from = opt('from') ? path.join(SKILL, 'examples', opt('from')) : path.join(SKILL, 'templates', 'starter');
    if (!exists(from)) { console.error(`no example "${opt('from')}" in ${path.join(SKILL, 'examples')}`); process.exit(2); }
    if (exists(dest)) { console.error(`${dest} already exists`); process.exit(1); }
    fs.cpSync(from, dest, { recursive: true, filter: (s) => !/[\\/](renders|frames-[^\\/]*)$/.test(s) });
    console.log(`new piece: ${dest} (from ${path.relative(SKILL, from)}). Next: research the event, then event-reel archive ${rest[0]} "<query>"`); break;
  }
  case 'research': process.exit(node('research.mjs', rest));
  case 'archive': process.exit(node('archive.mjs', rest));
  case 'basemap': process.exit(node('basemap.mjs', rest));
  case 'credits': process.exit(node('archive.mjs', ['--credits', ...rest]));
  case 'voice': {
    if (rest.includes('--setup')) process.exit(setup(KOKORO_PY));
    const piece = rest[0]; if (!piece) { console.error('usage: event-reel voice <piece> [--voice Preston] [--speed 1.15] [--only ids] [--engine kokoro], or event-reel voice --setup'); process.exit(2); }
    if (speak({ piece, opt, cli: fileURLToPath(import.meta.url), kokoroPy: KOKORO_PY, kokoroEnv: env, phonon: { voice: 'Preston', speed: 1.15 }, kokoro: { voice: 'am_michael', speed: 1.15 } })) process.exit(1);
    if (node('voice.mjs', [piece])) process.exit(1);
    process.exit(node('align.mjs', [piece]));
  }
  case 'still': case 'check': case 'render': case 'export':
    process.exit(node('render.mjs', [cmd, ...rest]));
  default:
    console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(1, 17).map((l) => l.replace(/^\/\/ ?/, '')).join('\n'));
}
