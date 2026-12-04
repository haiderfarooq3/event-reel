#!/usr/bin/env node
// event-reel archive: find real photos and film about an event in free public archives, keep only public domain and
// free-licence items, save them into <piece>/media/ and record author, licence and source in media/credits.json.
//   node tools/archive.mjs <piece> "<query>" [--sources nasa,commons,loc,nara,ia,flickr] [--max 8] [--video] [--years 1969-1971] [--list]
//   node tools/archive.mjs <piece> --get <n,n,...|provider:id,...>      download picked candidates (numbers from --list)
//   node tools/archive.mjs <piece> --clip <id> <start> <seconds> [--fps 12]   cut a short clip from a downloaded film into frames
//   node tools/archive.mjs --credits <piece>                            print the credit block for the video description
// No paid APIs and no keys: NASA Image and Video Library, Wikimedia Commons, Library of Congress, US National Archives,
// Internet Archive. Flickr Commons needs a free Flickr key in FLICKR_API_KEY (no card); it is skipped without one.
// Never used: TV news footage, news agency photos (AP, Reuters, Getty, AFP, UPI...), other creators' videos,
// newspaper scans still under copyright. Anything that looks like one is dropped.
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';

const argv = process.argv.slice(2);
const flag = (k) => argv.includes('--' + k), opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const UA = 'event-reel/1.0 (https://github.com/haiderfarooq3/event-reel; free archive search for video credits)';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getJSON(url, headers = {}) { for (let a = 0; a < 3; a++) { try { const r = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/json', ...headers }, signal: AbortSignal.timeout(30000) }); if (r.status === 429) { await sleep(2000 * (a + 1)); continue; } const t = await r.text(); if (!r.ok) return { _error: `${r.status}`, _text: t.slice(0, 200) }; try { return JSON.parse(t); } catch { return { _error: 'not json', _text: t.slice(0, 200) }; } } catch (e) { if (a === 2) return { _error: e.message }; await sleep(1000); } } return { _error: 'failed' }; }
const strip = (h) => String(h || '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'").replace(/\s+/g, ' ').trim();
// agencies, broadcasters and stock libraries whose material triggers Content ID claims or is not free
const BLOCK = /\b(AP Photo|Associated Press|Reuters|Getty|AFP|Agence France|UPI|United Press|Corbis|Bettmann|Alamy|Shutterstock|Keystone|Magnum|CBS|NBC|ABC News|CNN|BBC|Fox News|Sky News|screenshot|screen ?cap|screen ?grab|still from|broadcast|newscast|TV news|YouTube)\b/i;
const FREE = (s) => { const l = String(s || '').toLowerCase(); if (/\bnc\b|non-?commercial|\bnd\b|no ?deriv|fair use|all rights reserved|copyrighted/.test(l)) return null; if (/public domain|^pd\b|pd-|cc0|no known (copyright )?restrictions|publicdomain|us government|not copyrighted/.test(l)) return /cc0/.test(l) ? 'CC0' : 'Public domain'; const m = /cc[ -]by[ -]sa[ -]?([\d.]+)?/.exec(l); if (m) return `CC BY-SA${m[1] ? ' ' + m[1] : ''}`; const b = /cc[ -]by[ -]?([\d.]+)?/.exec(l); if (b) return `CC BY${b[1] ? ' ' + b[1] : ''}`; return null; };
const safeId = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);
const yearOf = (d) => { const m = /(1[5-9]\d\d|20\d\d)/.exec(String(d || '')); return m ? m[1] : ''; };

// ---------- sources ----------
const SOURCES = {
  async nasa(q, o) {
    const out = []; for (const mt of o.video ? ['image', 'video'] : ['image']) {
      const p = new URLSearchParams({ q, media_type: mt, page_size: '60' }); if (o.y0) p.set('year_start', o.y0); if (o.y1) p.set('year_end', o.y1);
      const j = await getJSON(`https://images-api.nasa.gov/search?${p}`); if (j._error) { console.log(`  nasa: ${j._error}`); continue; }
      for (const it of j.collection.items || []) { const d = it.data[0]; const credit = [d.photographer, d.secondary_creator].filter(Boolean).join(', '); const text = `${d.title} ${d.description || ''} ${credit}`;
        if (BLOCK.test(text) || /©|copyright/i.test(credit)) continue;
        out.push({ provider: 'NASA Image and Video Library', key: `nasa:${d.nasa_id}`, nid: d.nasa_id, kind: mt === 'video' ? 'video' : 'image', title: d.title, description: strip(d.description).slice(0, 300), author: credit ? `NASA (${credit})` : `NASA${d.center ? ' / ' + d.center : ''}`, creditShort: 'NASA', license: 'Public domain', licenseUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/', source: `https://images.nasa.gov/details/${encodeURIComponent(d.nasa_id)}`, date: d.date_created, collection: it.href }); }
    } return out;
  },
  async commons(q, o) {
    const p = new URLSearchParams({ action: 'query', format: 'json', generator: 'search', gsrsearch: `${q} filetype:bitmap`, gsrnamespace: '6', gsrlimit: '50', prop: 'imageinfo', iiprop: 'url|extmetadata|size|mime', iiurlwidth: '1600' });
    const j = await getJSON(`https://commons.wikimedia.org/w/api.php?${p}`); if (j._error) { console.log(`  commons: action API unreachable (${j._error}), trying api.wikimedia.org`); return commonsGateway(q, o); }
    const out = []; for (const pg of Object.values(j.query?.pages || {})) { const ii = pg.imageinfo?.[0]; if (!ii) continue; const m = ii.extmetadata || {}, lic = FREE(m.LicenseShortName?.value || m.License?.value); if (!lic) continue;
      const author = strip(m.Artist?.value) || 'Unknown author', credit = strip(m.Credit?.value), title = pg.title.replace(/^File:/, '').replace(/\.[a-z]+$/i, '');
      if (BLOCK.test(`${author} ${credit} ${title}`)) continue; const yr = yearOf(m.DateTimeOriginal?.value);
      if (o.y0 && yr && (+yr < +o.y0 - 5 || +yr > +o.y1 + 5)) continue;
      out.push({ provider: 'Wikimedia Commons', key: `commons:${pg.title}`, kind: 'image', title, description: strip(m.ImageDescription?.value).slice(0, 300), author, creditShort: author.length < 40 ? author : 'Wikimedia Commons', license: lic, licenseUrl: m.LicenseUrl?.value || '', source: ii.descriptionurl, date: m.DateTimeOriginal?.value || '', url: ii.thumburl || ii.url, w: ii.thumbwidth || ii.width, h: ii.thumbheight || ii.height }); }
    return out;
  },
  async loc(q, o) {
    const p = new URLSearchParams({ q, fo: 'json', c: '40', fa: 'online-format:image' }); if (o.y0) p.set('dates', `${o.y0}/${o.y1}`);
    const j = await getJSON(`https://www.loc.gov/photos/?${p}`); if (j._error) { console.log(`  loc: ${j._error === '403' ? 'loc.gov refused the request (bot check); Commons mirrors many of its public-domain photos' : j._error}`); return []; }
    const out = []; for (const r of j.results || []) { const rights = (r.rights_advisory || r.item?.rights_advisory || r.rights || []).toString(); const lic = FREE(rights); if (!lic) continue; const img = (r.image_url || []).slice(-1)[0]; if (!img) continue;
      out.push({ provider: 'Library of Congress', key: `loc:${r.id}`, kind: 'image', title: r.title, author: (r.contributor || []).join(', ') || 'Library of Congress', creditShort: 'Library of Congress', license: lic === 'Public domain' ? 'No known restrictions on publication' : lic, licenseUrl: 'https://www.loc.gov/legal/understanding-copyright/', source: r.url || r.id, date: r.date || '', url: img.split('#')[0] }); }
    return out;
  },
  async nara(q, o) {
    const p = new URLSearchParams({ q, rows: '40', availableOnline: 'true', typeOfMaterials: 'Photographs and other Graphic Materials' });
    const j = await getJSON(`https://catalog.archives.gov/proxy/records/search?${p}`); if (j._error) { console.log(`  nara: ${j._error}`); return []; }
    const out = []; for (const h of j.body?.hits?.hits || []) { const rec = h._source?.record || {}; const objs = rec.digitalObjects || []; const im = objs.find((d) => /image\/(jpeg|png)|\.jpe?g$/i.test(`${d.objectType || ''} ${d.objectUrl || ''}`)); if (!im) continue;
      const use = (rec.useRestriction?.status || rec.useRestriction?.note || 'Unrestricted').toString(); if (!/unrestricted/i.test(use)) continue; const text = `${rec.title} ${(rec.creators || []).map((c) => c.heading).join(' ')}`; if (BLOCK.test(text)) continue;
      out.push({ provider: 'U.S. National Archives', key: `nara:${rec.naId}`, kind: 'image', title: rec.title, author: (rec.creators || []).map((c) => c.heading).join('; ') || 'U.S. National Archives', creditShort: 'U.S. National Archives', license: 'Public domain', licenseUrl: 'https://www.archives.gov/global-pages/privacy.html#copyright', source: `https://catalog.archives.gov/id/${rec.naId}`, date: rec.productionDates?.[0]?.logicalDate || '', url: im.objectUrl }); }
    return out;
  },
  async ia(q, o) {
    const types = o.video ? '(movies OR image)' : 'image';
    const p = new URLSearchParams({ q: `(${q}) AND mediatype:${types} AND (licenseurl:*publicdomain* OR rights:"public domain")`, rows: '30', output: 'json' }); for (const f of ['identifier', 'title', 'licenseurl', 'date', 'creator', 'mediatype', 'rights']) p.append('fl[]', f);
    const j = await getJSON(`https://archive.org/advancedsearch.php?${p}`); if (j._error) { console.log(`  ia: ${j._error}`); return []; }
    const out = []; for (const d of j.response?.docs || []) { const lic = FREE(`${d.licenseurl || ''} ${[].concat(d.rights || []).join(' ')}`); if (!lic) continue; const text = `${d.title} ${[].concat(d.creator || []).join(' ')}`; if (BLOCK.test(text)) continue;
      out.push({ provider: 'Internet Archive', key: `ia:${d.identifier}`, ia: d.identifier, kind: d.mediatype === 'movies' ? 'video' : 'image', title: d.title, author: [].concat(d.creator || []).join(', ') || 'Unknown', creditShort: 'Internet Archive', license: lic, licenseUrl: d.licenseurl || '', source: `https://archive.org/details/${d.identifier}`, date: d.date || '' }); }
    return out;
  },
  async flickr(q, o) {
    const key = process.env.FLICKR_API_KEY; if (!key) { console.log('  flickr: skipped (set FLICKR_API_KEY, a free key from flickr.com/services/api, no card)'); return []; }
    const p = new URLSearchParams({ method: 'flickr.photos.search', api_key: key, text: q, is_commons: 'true', extras: 'url_l,owner_name,date_taken,license', per_page: '40', format: 'json', nojsoncallback: '1' });
    const j = await getJSON(`https://api.flickr.com/services/rest/?${p}`); if (j._error || j.stat !== 'ok') { console.log(`  flickr: ${j._error || j.message}`); return []; }
    return (j.photos?.photo || []).filter((ph) => ph.url_l && !BLOCK.test(`${ph.title} ${ph.ownername}`)).map((ph) => ({ provider: 'Flickr Commons', key: `flickr:${ph.id}`, kind: 'image', title: ph.title, author: ph.ownername, creditShort: ph.ownername, license: 'No known copyright restrictions', licenseUrl: 'https://www.flickr.com/commons/usage/', source: `https://www.flickr.com/photos/${ph.owner}/${ph.id}`, date: ph.datetaken, url: ph.url_l }));
  },
};

// Wikimedia Commons through the api.wikimedia.org gateway (used when the action API is unreachable): search, then read each
// file page's wikitext for its licence template and author
const unwiki = (s) => String(s || '').replace(/\[\[(?:[^\]|]*\|)?([^\]]*)\]\]/g, '$1').replace(/\[https?:\S+\s([^\]]*)\]/g, '$1').replace(/\{\{[^}]*\}\}/g, '').replace(/'{2,}/g, '').replace(/<[^>]+>/g, '').trim();
function licenseFromWikitext(w) {
  if (/\{\{\s*(non-free|fair use|copyrighted|all rights reserved)/i.test(w)) return null;
  const sa = /cc-by-sa-(\d\.\d)/i.exec(w); if (sa) return `CC BY-SA ${sa[1]}`;
  const by = /cc-by-(\d\.\d)/i.exec(w); if (by) return `CC BY ${by[1]}`;
  if (/\{\{\s*(cc-zero|cc0)/i.test(w)) return 'CC0';
  if (/no known copyright restrictions/i.test(w)) return 'No known copyright restrictions';
  if (/\{\{\s*PD-|\{\{\s*public domain/i.test(w)) return 'Public domain';
  return null;
}
async function commonsGateway(q, o) {
  const base = 'https://api.wikimedia.org/core/v1/commons';
  const s = await getJSON(`${base}/search/page?${new URLSearchParams({ q: `${q} filetype:bitmap`, limit: '40' })}`); if (s._error) { console.log(`  commons: ${s._error}`); return []; }
  const out = [];
  for (const pg of (s.pages || []).filter((x) => /^File:/i.test(x.key)).slice(0, 24)) {
    const src = await getJSON(`${base}/page/${encodeURIComponent(pg.key)}`); if (src._error || !src.source) continue;
    const lic = licenseFromWikitext(src.source); if (!lic) continue;
    const am = /\|\s*author\s*=\s*([^\n]+)/i.exec(src.source), dm = /\|\s*date\s*=\s*([^\n]+)/i.exec(src.source), de = /\|\s*description\s*=\s*([^\n]+)/i.exec(src.source);
    const author = unwiki(am ? am[1] : '') || 'Unknown author', title = pg.key.replace(/^File:/, '').replace(/\.[a-z]+$/i, '').replace(/_/g, ' ');
    if (BLOCK.test(`${author} ${title}`)) continue; const yr = yearOf(dm ? dm[1] : '');
    if (o.y0 && yr && (+yr < +o.y0 - 5 || +yr > +o.y1 + 5)) continue;
    const fi = await getJSON(`${base}/file/${encodeURIComponent(pg.key)}`); const url = fi.preferred?.url || fi.original?.url; if (!url) continue;
    out.push({ provider: 'Wikimedia Commons', key: `commons:${pg.key}`, kind: 'image', title, description: unwiki(de ? de[1] : '').slice(0, 300), author, creditShort: author.length < 40 ? author : 'Wikimedia Commons', license: lic, licenseUrl: /^CC BY/.test(lic) ? `https://creativecommons.org/licenses/${lic.includes('SA') ? 'by-sa' : 'by'}/${lic.split(' ').pop()}/` : '', source: `https://commons.wikimedia.org/wiki/${encodeURIComponent(pg.key.replace(/ /g, '_'))}`, date: dm ? unwiki(dm[1]) : '', url, w: fi.preferred?.width, h: fi.preferred?.height });
    await sleep(120);
  }
  return out;
}

// ---------- download helpers ----------
async function download(url, file) { const r = await fetch(url, { headers: { 'User-Agent': UA }, signal: AbortSignal.timeout(180000) }); if (!r.ok) throw new Error(`${r.status} for ${url}`); fs.writeFileSync(file, Buffer.from(await r.arrayBuffer())); return file; }
const ff = (args) => spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args], { stdio: 'inherit' }).status === 0;
const probe = (f) => { const r = spawnSync('ffprobe', ['-v', 'error', '-select_streams', 'v:0', '-show_entries', 'stream=width,height:format=duration', '-of', 'json', f], { encoding: 'utf8' }); try { const j = JSON.parse(r.stdout); return { w: j.streams?.[0]?.width, h: j.streams?.[0]?.height, dur: +j.format?.duration || 0 }; } catch { return {}; } };
async function resolveUrl(c) {
  if (c.url) return c.url;
  if (c.collection || c.nid) { const list = await getJSON(c.collection || `https://images-assets.nasa.gov/${c.kind === 'video' ? 'video' : 'image'}/${encodeURIComponent(c.nid)}/collection.json`); if (!Array.isArray(list)) return null; const pick = (re) => list.find((u) => re.test(u)); const u = c.kind === 'video' ? (pick(/~(small|mobile)\.mp4$/i) || pick(/~medium\.mp4$/i) || pick(/\.mp4$/i)) : (pick(/~large\.jpg$/i) || pick(/~orig\.jpg$/i) || pick(/~medium\.jpg$/i) || pick(/\.(jpe?g|png)$/i)); return u ? u.replace(/^http:/, 'https:') : null; }
  if (c.ia) { const m = await getJSON(`https://archive.org/metadata/${encodeURIComponent(c.ia)}`); const files = m.files || []; const f = c.kind === 'video' ? (files.find((x) => /\.mp4$/i.test(x.name) && /512|small|h\.264/i.test(x.format || x.name)) || files.find((x) => /\.mp4$/i.test(x.name))) : files.find((x) => /\.(jpe?g|png)$/i.test(x.name) && !/thumb/i.test(x.name)); return f ? `https://archive.org/download/${encodeURIComponent(c.ia)}/${encodeURIComponent(f.name)}` : null; }
  return null;
}
function loadCredits(media) { const f = path.join(media, 'credits.json'); try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return { note: 'Archive media for this piece. Only public domain and free-licence items; every item keeps its author, licence and source.', items: [] }; } }
function saveCredits(media, C) { fs.writeFileSync(path.join(media, 'credits.json'), JSON.stringify(C, null, 1)); }
function creditBlock(C, onlyIds) {
  const items = C.items.filter((i) => !i.skip && (!onlyIds || onlyIds.has(i.id)) && i.license !== 'own drawing');
  if (!items.length) return 'No archive media.';
  return 'Archive photos and film (public domain or free licence):\n' + items.map((i) => `- ${i.title}. ${i.author}. ${i.license}${i.licenseUrl && /^CC/.test(i.license) ? ' (' + i.licenseUrl + ')' : ''}. ${i.source}`).join('\n');
}

// ---------- main ----------
if (flag('credits')) { const piece = argv.find((a) => !a.startsWith('--')); const C = loadCredits(path.join(path.resolve(piece || '.'), 'media')); console.log(creditBlock(C)); process.exit(0); }
const piece = path.resolve(argv[0] || ''); if (!argv[0] || !fs.existsSync(piece)) { console.error('usage: archive.mjs <piece> "<query>" [--list] | --get 1,2 | --clip id start seconds'); process.exit(2); }
const media = path.join(piece, 'media'); fs.mkdirSync(media, { recursive: true });
const C = loadCredits(media), candFile = path.join(media, 'candidates.json');

if (flag('restore')) { // fetch again every item listed in credits.json that is not on disk (repos keep the credits, not the media)
  let n = 0;
  for (const it of C.items) {
    try {
      if (it.kind === 'image' && it.file && !fs.existsSync(path.join(piece, it.file))) {
        if (it.provider === 'NASA GIBS' && it.bbox) { spawnSync(process.execPath, [path.join(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), 'basemap.mjs'), piece, it.bbox.join(','), '--layer', /Shaded/.test(it.layer) ? 'relief' : /MODIS/.test(it.layer) ? 'modis' : 'bluemarble', '--px', String(Math.max(it.w, it.h)), '--name', it.id], { stdio: 'inherit' }); n++; continue; }
        let url = it.url; if (!url && /images\.nasa\.gov\/details\//.test(it.source || '')) url = await resolveUrl({ nid: decodeURIComponent(it.source.split('/details/')[1]), kind: 'image' });
        if (!url) { console.log(`  ${it.id}: no download URL recorded; fetch it again by hand from ${it.source}`); continue; }
        const raw = path.join(media, `${it.id}.src`); await download(url, raw);
        ff(['-i', raw, '-vf', "scale='min(1600,iw)':'min(1600,ih)':force_original_aspect_ratio=decrease", '-q:v', '3', '-update', '1', path.join(piece, it.file)]); fs.rmSync(raw, { force: true }); console.log(`  restored ${it.file}`); n++;
      }
      if (it.kind === 'clip' && it.dir && !fs.existsSync(path.join(piece, it.dir, '0001.jpg')) && it.remote) {
        fs.mkdirSync(path.join(piece, it.dir), { recursive: true });
        ff(['-ss', String(it.from), '-t', String(it.seconds), '-i', it.remote, '-vf', `fps=${it.fps},scale='min(960,iw)':-2`, '-q:v', '3', path.join(piece, it.dir, '%04d.jpg')]); console.log(`  restored clip ${it.id}`); n++;
      }
    } catch (e) { console.log(`  ${it.id}: ${e.message}`); }
  }
  console.log(`${n} item(s) restored`); process.exit(0);
}
if (flag('scan')) { // contact sheet of a film to find the moment you want: --scan <id> [--from s] [--to s] [--every s]
  const i = argv.indexOf('--scan'), id = argv[i + 1], it = C.items.find((x) => x.id === id); if (!it || !(it.video || it.remote)) { console.error(`no film "${id}" in credits.json`); process.exit(2); }
  const src = it.preview || it.remote || path.join(piece, it.video), from = +opt('from', 0), to = +opt('to', Math.min(it.duration || 600, from + 600)), every = +opt('every', 10), n = Math.max(1, Math.floor((to - from) / every)), cols = 8, rows = Math.ceil(n / cols);
  const out = path.join(media, `${id}-scan-${from}.jpg`);
  if (!ff(['-ss', String(from), '-t', String(to - from + every), '-i', src, '-vf', `fps=1/${every},scale=200:-2,drawtext=fontfile='${process.platform === 'win32' ? 'C\\:/Windows/Fonts/arial.ttf' : '/System/Library/Fonts/Supplemental/Arial.ttf'}':text='%{pts\\:hms}':x=3:y=3:fontsize=14:fontcolor=yellow:box=1:boxcolor=black@0.6,tile=${cols}x${rows}:padding=2`, '-frames:v', '1', '-update', '1', out])) process.exit(1);
  console.log(`wrote ${out} (one frame every ${every}s from ${from}s; add ${from}s to the stamps)`); process.exit(0);
}
if (flag('clip')) { // cut frames from a film (remote original, read with range requests, or a downloaded file): --clip <id> <start> <seconds>
  const i = argv.indexOf('--clip'), id = argv[i + 1], start = +argv[i + 2], secs = +argv[i + 3], fps = +opt('fps', 12);
  const it = C.items.find((x) => x.id === id); if (!it || !(it.video || it.remote)) { console.error(`no film "${id}" in credits.json`); process.exit(2); }
  const cid = opt('name', `${id.slice(0, 40)}-${String(start).replace('.', '_')}`), dir = `media/${cid}/`; fs.rmSync(path.join(piece, dir), { recursive: true, force: true }); fs.mkdirSync(path.join(piece, dir), { recursive: true });
  if (!ff(['-ss', String(start), '-t', String(secs), '-i', it.remote || path.join(piece, it.video), '-vf', `fps=${fps},scale='min(960,iw)':-2`, '-q:v', '3', path.join(piece, dir, '%04d.jpg')])) process.exit(1);
  const frames = fs.readdirSync(path.join(piece, dir)).filter((f) => f.endsWith('.jpg')).length;
  C.items = C.items.filter((x) => x.id !== cid); C.items.push({ ...it, id: cid, kind: 'clip', dir, frames, fps, from: start, seconds: secs, video: undefined, file: undefined, skip: false, title: `${it.title} (clip at ${start}s)` });
  saveCredits(media, C); console.log(`clip ${cid}: ${frames} frames at ${fps} fps -> use S.photo({ id: '${cid}' })`); process.exit(0);
}

let cands = [];
if (flag('get')) { cands = JSON.parse(fs.readFileSync(candFile, 'utf8')); }
else {
  const query = argv[1]; if (!query || query.startsWith('--')) { console.error('give a search query'); process.exit(2); }
  const [y0, y1] = (opt('years', '') || '').split('-');
  const which = (opt('sources', 'nasa,commons,loc,nara,ia,flickr')).split(',');
  console.log(`searching "${query}" in ${which.join(', ')}${y0 ? ` (${y0}-${y1 || y0})` : ''}`);
  for (const s of which) { if (!SOURCES[s]) { console.log(`  unknown source ${s}`); continue; } const r = await SOURCES[s](query, { video: flag('video'), y0, y1: y1 || y0 }); console.log(`  ${s}: ${r.length} free item(s)`); cands.push(...r); }
  cands.forEach((c, i) => { c.n = i + 1; c.query = query; });
  fs.writeFileSync(candFile, JSON.stringify(cands, null, 1));
  for (const c of cands.slice(0, Number(opt('show', 60)))) console.log(`  [${c.n}] ${c.kind === 'video' ? 'FILM ' : ''}${c.title.slice(0, 80)} | ${c.license} | ${c.provider}${c.date ? ' | ' + String(c.date).slice(0, 10) : ''}`);
  if (flag('list')) { console.log(`saved ${cands.length} candidates to media/candidates.json. Pick with: event-reel archive <piece> --get 1,4,7`); process.exit(0); }
}
// choose: --get list, or the first --max images
let pick;
if (flag('get')) { const spec = opt('get', ''); pick = spec.split(',').map((s) => s.trim()).filter(Boolean).map((s) => (/^\d+$/.test(s) ? cands.find((c) => c.n === +s) : cands.find((c) => c.key === s) || (s.startsWith('nasa:') ? { provider: 'NASA Image and Video Library', key: s, nid: s.slice(5), kind: 'image', title: s.slice(5), author: 'NASA', creditShort: 'NASA', license: 'Public domain', licenseUrl: 'https://www.nasa.gov/nasa-brand-center/images-and-media/', source: `https://images.nasa.gov/details/${s.slice(5)}` } : null))).filter(Boolean); }
else pick = cands.filter((c) => c.kind === 'image').slice(0, Number(opt('max', 8)));
// direct NASA ids: look up the real title, date and credit (ids are case-sensitive; try the other case too)
for (const c of pick) if (c.key.startsWith('nasa:') && c.title === c.nid) {
  for (const id of [c.nid, c.nid.toLowerCase(), c.nid.toUpperCase()]) { const j = await getJSON(`https://images-api.nasa.gov/search?nasa_id=${encodeURIComponent(id)}`); const it = j.collection?.items?.[0]; if (!it) continue; const d = it.data[0]; const credit = [d.photographer, d.secondary_creator].filter(Boolean).join(', ');
    const tt = d.title === d.nasa_id && d.description ? `${strip(d.description).replace(/^.*?---\s*/, '').split(/\.\s/)[0].slice(0, 90)} (${d.nasa_id})` : d.title;
    Object.assign(c, { nid: d.nasa_id, key: `nasa:${d.nasa_id}`, kind: d.media_type === 'video' ? 'video' : 'image', title: tt, description: strip(d.description).slice(0, 300), author: credit ? `NASA (${credit})` : `NASA${d.center ? ' / ' + d.center : ''}`, date: d.date_created, source: `https://images.nasa.gov/details/${encodeURIComponent(d.nasa_id)}`, collection: it.href }); break; }
}
let ok = 0;
for (const c of pick) {
  const id = safeId(c.key.replace(/^commons:File:/, 'commons-').replace(':', '-'));
  if (C.items.some((x) => x.id === id)) { console.log(`  have ${id}`); continue; }
  try {
    const url = await resolveUrl(c); if (!url) { console.log(`  skip ${c.key}: no downloadable file`); continue; }
    if (c.kind === 'video') { // films stay remote: ffmpeg reads only the seconds you cut (HTTP range requests)
      let remote = url, preview = url;
      if (c.collection || c.nid) { const list = await getJSON(c.collection || `https://images-assets.nasa.gov/video/${encodeURIComponent(c.nid)}/collection.json`); if (Array.isArray(list)) { const fx = (re) => (list.find((u) => re.test(u)) || '').replace(/^http:/, 'https:'); remote = fx(/~orig\.mp4$/i) || fx(/~large\.mp4$/i) || url; preview = fx(/~(small|mobile)\.mp4$/i) || remote; } }
      const pr = probe(remote);
      C.items.push({ id, kind: 'film', remote, preview, title: c.title, author: c.author, creditShort: c.creditShort, license: c.license, licenseUrl: c.licenseUrl, source: c.source, provider: c.provider, date: c.date, year: yearOf(c.date), duration: pr.dur, w: pr.w, h: pr.h, skip: true, query: c.query, fetched: new Date().toISOString().slice(0, 10) });
      console.log(`  film ${id} (${(pr.dur || 0).toFixed(1)} s, ${pr.w}x${pr.h}, left online). Find a moment: event-reel archive <piece> --scan ${id} --every 15; cut it: --clip ${id} <start> <seconds>`); ok++; continue;
    }
    const raw = path.join(media, `${id}.src`); await download(url, raw);
    const out = `media/${id}.jpg`; if (!ff(['-i', raw, '-vf', "scale='min(1600,iw)':'min(1600,ih)':force_original_aspect_ratio=decrease", '-q:v', '3', '-update', '1', path.join(piece, out)])) { console.log(`  skip ${id}: could not convert`); fs.rmSync(raw, { force: true }); continue; }
    fs.rmSync(raw, { force: true }); const pr = probe(path.join(piece, out));
    C.items.push({ id, kind: 'image', file: out, title: c.title, description: c.description, author: c.author, creditShort: c.creditShort, license: c.license, licenseUrl: c.licenseUrl, source: c.source, provider: c.provider, date: c.date, year: yearOf(c.date), w: pr.w, h: pr.h, url, query: c.query, fetched: new Date().toISOString().slice(0, 10) });
    console.log(`  saved ${out} (${pr.w}x${pr.h}) ${c.license} | ${c.title.slice(0, 70)}`); ok++;
  } catch (e) { console.log(`  skip ${c.key}: ${e.message}`); }
  await sleep(250);
}
saveCredits(media, C);
console.log(`${ok} new item(s); media/credits.json has ${C.items.length}. Use them with S.photo({ id }). Credit block: event-reel credits <piece>`);
if (!C.items.length) console.log('No usable free archive media found for this event. Use drawn stand-ins (S.clipping with your own text, 3D sets) and say so in the description.');
