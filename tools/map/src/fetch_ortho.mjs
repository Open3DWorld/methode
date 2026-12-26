// Downloads the IGN orthophoto (BD ORTHO®, RGB and optional IRC) on the same grid as the LiDAR, into a single raw RGB file
// (cols x rows x 3 bytes, rows from north to south): <dataDir>/ortho.rgb  (and irc.rgb with --irc).
// Usage : node fetch_ortho.mjs dataDir [--irc]          (reprise possible : <dataDir>/ortho.done.json)
// Couche : ORTHOIMAGERY.ORTHOPHOTOS (RVB) / ORTHOIMAGERY.ORTHOPHOTOS.IRC (infrarouge fausses couleurs : R = proche infrarouge, V = rouge, B = vert).
import fs from 'node:fs';
import path from 'node:path';
import { decodePNG } from './png.mjs';

const dataDir = path.resolve(process.argv[2]);
const wantIrc = process.argv.includes('--irc');
const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8'));
const { cols, rows, cell, e0, n1, e1, n0 } = meta;
const T = 1000, px = Math.round(T / cell);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function getBuf(url, tries = 5) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const r = await fetch(url, { signal: AbortSignal.timeout(240000) });
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return Buffer.from(await r.arrayBuffer());
    } catch (e) { last = e; await sleep(2000 * (i + 1)); }
  }
  throw last;
}
const LAYERS = [['ortho', 'ORTHOIMAGERY.ORTHOPHOTOS']];
if (wantIrc) LAYERS.push(['irc', 'ORTHOIMAGERY.ORTHOPHOTOS.IRC']);
for (const [key, layer] of LAYERS) {
  const outFile = path.join(dataDir, key + '.rgb'), doneFile = path.join(dataDir, key + '.done.json');
  const done = fs.existsSync(doneFile) ? new Set(JSON.parse(fs.readFileSync(doneFile, 'utf8'))) : new Set();
  const total = ((e1 - e0) / T) * ((n1 - n0) / T);
  if (!fs.existsSync(outFile) || fs.statSync(outFile).size !== cols * rows * 3) { done.clear(); const f0 = fs.openSync(outFile, 'w'); fs.ftruncateSync(f0, cols * rows * 3); fs.closeSync(f0); }
  if (done.size === total) { console.log(key, 'already complete'); continue; }
  const fd = fs.openSync(outFile, 'r+');
  for (let E = e0; E < e1; E += T) {
    for (let N = n0; N < n1; N += T) {
      const k = `${E}_${N}`;
      if (done.has(k)) continue;
      const url = 'https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap'
        + `&LAYERS=${layer}&STYLES=&CRS=EPSG:2154&BBOX=${E},${N},${E + T},${N + T}&WIDTH=${px}&HEIGHT=${px}&FORMAT=image%2Fpng`;
      const buf = await getBuf(url);
      let img;
      try { img = decodePNG(buf); } catch (e) { throw new Error(`${key} ${k} : PNG illisible (${e.message}) : ${buf.slice(0, 160).toString()}`); }
      if (img.w !== px || img.h !== px) throw new Error(`${key} ${k}: ${img.w}x${img.h} instead of ${px}x${px}`);
      const col0 = Math.round((E - e0) / cell), row0 = Math.round((n1 - (N + T)) / cell);
      for (let r = 0; r < px; r++) fs.writeSync(fd, img.rgb, r * px * 3, px * 3, ((row0 + r) * cols + col0) * 3);
      done.add(k);
      fs.writeFileSync(doneFile, JSON.stringify([...done]));
      console.log(key, 'tuile', k, `(${done.size}/${total})`);
      await sleep(250);
    }
  }
  fs.closeSync(fd);
}
console.log('done');
