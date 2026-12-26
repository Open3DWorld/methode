// Builds site/data/meta.json from the camera and the pyramid indexes.
// Usage : node make_meta.mjs dataDir siteDir [--styles day,night] [--ppm 2] [--title Montpellier] [--sun-day 205,36] [--data roads,tram,pois,sparkles,lamps]
import fs from 'node:fs';
import path from 'node:path';
import { computeCamera } from './camera.mjs';

const args = process.argv.slice(2);
const dataDir = path.resolve(args[0]), siteDir = path.resolve(args[1]);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const styles = opt('styles', 'day,night').split(','), ppm = Number(opt('ppm', 2));
const cam = computeCamera(dataDir, { ppm });
const tileIndex = {}, paper = {};
let maxZoom = null, width = null, height = null, tile = 512;
for (const s of styles) {
  const f = path.join(siteDir, 'tiles', s, 'index.json');
  if (!fs.existsSync(f)) { console.log('index missing for', s); continue; }
  const idx = JSON.parse(fs.readFileSync(f, 'utf8'));
  maxZoom = idx.maxZoom; width = idx.width; height = idx.height; tile = idx.tile;
  tileIndex[s] = Object.fromEntries(idx.levels.map((l) => [l.z, l.tiles]));
  paper[s] = idx.paper;
}
let mask = null;
const mf = path.join(siteDir, 'tiles', 'fg', 'index.json');
if (fs.existsSync(mf)) { const m = JSON.parse(fs.readFileSync(mf, 'utf8')); mask = { path: 'tiles/fg/{z}/{x}_{y}.png', zoom: m.zoom, tiles: m.tiles, threshold: m.threshold }; }
const [sa, se] = opt('sun-day', '205,36').split(',').map(Number);
const dataFiles = Object.fromEntries(opt('data', 'roads,tram,pois,sparkles,lamps').split(',')
  .filter((k) => fs.existsSync(path.join(siteDir, 'data', k + '.json'))).map((k) => [k, `data/${k}.json`]));
const camOut = Object.fromEntries(['heading', 'elev', 'ppm', 'Cx', 'Cy', 'Cz', 'sxL', 'syT'].map((k) => [k, cam[k]]));
const meta = {
  version: 1, title: opt('title', 'Montpellier'), tileSize: tile, maxZoom, width, height,
  styles: Object.keys(tileIndex), defaultStyle: Object.keys(tileIndex)[0], paper,
  tilePath: 'tiles/{style}/{z}/{x}_{y}.png', tileIndex, mask,
  camera: camOut, crs: 'EPSG:2154', ppm,
  bounds: cam.window, sun: { day: { az: sa, el: se } },
  credits: opt('credits', 'Data: IGN LiDAR HD and BD TOPO®, Open Licence 2.0 · © OpenStreetMap contributors (ODbL)'),
  mobileStart: opt('mobile-start', '') ? { poi: opt('mobile-start').split(':')[0], scale: Number(opt('mobile-start').split(':')[1] || 0.26) } : undefined,
  data: dataFiles,
};
fs.mkdirSync(path.join(siteDir, 'data'), { recursive: true });
fs.writeFileSync(path.join(siteDir, 'data', 'meta.json'), JSON.stringify(meta));
console.log(`meta.json: ${width}x${height}, maxZoom ${maxZoom}, styles ${meta.styles}, mask ${mask ? mask.tiles.length + ' tiles' : 'no'}, data ${Object.keys(dataFiles)}`);
