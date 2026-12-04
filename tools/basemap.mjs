#!/usr/bin/env node
// event-reel basemap: a satellite map crop for a lon/lat box from NASA GIBS (public domain imagery, no key).
//   node tools/basemap.mjs <piece> <lon0,lat0,lon1,lat1> [--layer bluemarble|relief|modis] [--date 2024-06-01] [--px 2048] [--name map-pacific]
// Saves media/<name>.jpg and adds it to media/credits.json, so S.map({ bbox, image: '<name>' }) can use it.
// Layers: bluemarble = Blue Marble Next Generation (500 m, cloud-free), relief = Blue Marble shaded relief + bathymetry
// (lighter oceans, good for sea maps), modis = one day of MODIS Terra true colour (clouds included).
import fs from 'node:fs'; import path from 'node:path'; import { spawnSync } from 'node:child_process';

const argv = process.argv.slice(2), opt = (k, d) => { const i = argv.indexOf('--' + k); return i >= 0 ? argv[i + 1] : d; };
const piece = path.resolve(argv[0] || ''), box = (argv[1] || '').split(',').map(Number);
if (!argv[0] || box.length !== 4 || box.some(isNaN)) { console.error('usage: basemap.mjs <piece> <lon0,lat0,lon1,lat1> [--layer bluemarble|relief|modis] [--px 2048] [--name id]'); process.exit(2); }
const [lo0, la0, lo1, la1] = box, layerName = opt('layer', 'relief');
const LAYERS = { bluemarble: 'BlueMarble_NextGeneration', relief: 'BlueMarble_ShadedRelief_Bathymetry', modis: 'MODIS_Terra_CorrectedReflectance_TrueColor' };
const layer = LAYERS[layerName] || layerName;
const kx = Math.cos(((la0 + la1) / 2) * Math.PI / 180), aspect = ((lo1 - lo0) * kx) / (la1 - la0);
const px = Number(opt('px', 2048)), W = aspect >= 1 ? px : Math.round(px * aspect), H = aspect >= 1 ? Math.round(px / aspect) : px;
// WMS 1.1.1 with EPSG:4326 takes BBOX as lon,lat order; ask for the box at the map's own aspect (equirectangular, stretched by cos(lat))
const p = new URLSearchParams({ SERVICE: 'WMS', REQUEST: 'GetMap', VERSION: '1.1.1', LAYERS: layer, SRS: 'EPSG:4326', BBOX: `${lo0},${la0},${lo1},${la1}`, WIDTH: String(W), HEIGHT: String(H), FORMAT: 'image/jpeg' });
if (layerName === 'modis') p.set('TIME', opt('date', '2024-06-01'));
const url = `https://gibs.earthdata.nasa.gov/wms/epsg4326/best/wms.cgi?${p}`;
const media = path.join(piece, 'media'); fs.mkdirSync(media, { recursive: true });
const name = opt('name', `map-${layerName}-${box.map((v) => String(Math.round(v * 10) / 10).replace('-', 'm').replace('.', '_')).join('-')}`);
const r = await fetch(url, { headers: { 'User-Agent': 'event-reel/1.0' }, signal: AbortSignal.timeout(120000) });
const buf = Buffer.from(await r.arrayBuffer());
if (!r.ok || !/image/.test(r.headers.get('content-type') || '')) { console.error(`GIBS said ${r.status}: ${buf.toString('utf8').slice(0, 300)}`); process.exit(1); }
const out = path.join(media, `${name}.jpg`); fs.writeFileSync(out, buf);
const cf = path.join(media, 'credits.json'); let C; try { C = JSON.parse(fs.readFileSync(cf, 'utf8')); } catch { C = { items: [] }; }
const prev = C.items.find((i) => i.id === name) || {};
C.items = C.items.filter((i) => i.id !== name);
C.items.push({ ...(prev.skip ? { skip: true } : {}), ...(prev.note ? { note: prev.note } : {}), id: name, kind: 'image', file: `media/${name}.jpg`, title: `Satellite map ${lo0},${la0} to ${lo1},${la1} (${layer})`, author: 'NASA Earth Observatory / NASA EOSDIS GIBS', creditShort: 'NASA', license: 'Public domain', licenseUrl: 'https://earthdata.nasa.gov/engage/open-data-services-and-software/data-and-information-policy', source: 'https://www.earthdata.nasa.gov/data/tools/gibs', provider: 'NASA GIBS', bbox: box, layer, w: W, h: H, fetched: new Date().toISOString().slice(0, 10) });
fs.writeFileSync(cf, JSON.stringify(C, null, 1));
console.log(`saved media/${name}.jpg (${W}x${H}, ${layer}). Use: S.map({ bbox: [${box.join(', ')}], image: '${name}' })`);
