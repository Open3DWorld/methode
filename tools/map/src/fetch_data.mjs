// Downloads for an area: LiDAR HD DSM + DTM (0.5 m, WMS-R Géoplateforme, BIL float32, streamed into
// .f32 files the size of the grid) and the BD TOPO layers (WFS, GeoJSON in Lambert-93).
// Usage: node fetch_data.mjs config.json dataDir        (resumable: tiles already written are skipped)
// meta.json: window = DISPLAYED window (rounded L93 rectangle), fetch = vector window (window + margin).
import fs from 'node:fs';
import path from 'node:path';
import { lonlatToL93 } from './geo.mjs';

const cfg = JSON.parse(fs.readFileSync(process.argv[2], 'utf8'));
const dataDir = path.resolve(process.argv[3]);
fs.mkdirSync(dataDir, { recursive: true });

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

// --- Lambert-93 windows ---------------------------------------------------------------------------
const corners = [lonlatToL93(...cfg.sw), lonlatToL93(...cfg.ne), lonlatToL93(cfg.sw[0], cfg.ne[1]), lonlatToL93(cfg.ne[0], cfg.sw[1])];
const R = cfg.roundM ?? 50, m = cfg.marginM ?? 150;
const display = {
  eMin: Math.floor(Math.min(...corners.map((c) => c[0])) / R) * R, eMax: Math.ceil(Math.max(...corners.map((c) => c[0])) / R) * R,
  nMin: Math.floor(Math.min(...corners.map((c) => c[1])) / R) * R, nMax: Math.ceil(Math.max(...corners.map((c) => c[1])) / R) * R,
};
const fw = { eMin: display.eMin - m, eMax: display.eMax + m, nMin: display.nMin - m, nMax: display.nMax + m };
const T = cfg.tileM, cell = cfg.cell;
const E0 = Math.floor(fw.eMin / T) * T, E1 = Math.ceil(fw.eMax / T) * T;
const N0 = Math.floor(fw.nMin / T) * T, N1 = Math.ceil(fw.nMax / T) * T;
const cols = Math.round((E1 - E0) / cell), rows = Math.round((N1 - N0) / cell);
console.log(`affichage L93 : E ${display.eMin}-${display.eMax} (${display.eMax - display.eMin} m)  N ${display.nMin}-${display.nMax} (${display.nMax - display.nMin} m)`);
console.log(`grid: E ${E0}-${E1}  N ${N0}-${N1}  -> ${cols} x ${rows} cells of ${cell} m (${(cols * rows / 1e6).toFixed(0)} M)`);
const meta = { id: cfg.id, label: cfg.label, e0: E0, e1: E1, n0: N0, n1: N1, cell, cols, rows, window: display, fetch: fw, crs: 'EPSG:2154' };
fs.writeFileSync(path.join(dataDir, 'meta.json'), JSON.stringify(meta, null, 1));

// --- LiDAR HD rasters, written tile by tile into the final file ---------------------------------------
const LAYERS = {
  dsm: 'IGNF_LIDAR-HD_MNS_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93',
  dtm: 'IGNF_LIDAR-HD_MNT_ELEVATION.ELEVATIONGRIDCOVERAGE.LAMB93',
};
const px = Math.round(T / cell);
for (const [key, layer] of Object.entries(LAYERS)) {
  const outFile = path.join(dataDir, key + '.f32');
  const doneFile = path.join(dataDir, key + '.done.json');
  const done = fs.existsSync(doneFile) ? new Set(JSON.parse(fs.readFileSync(doneFile, 'utf8'))) : new Set();
  const total = ((E1 - E0) / T) * ((N1 - N0) / T);
  if (done.size === total && fs.existsSync(outFile) && fs.statSync(outFile).size === cols * rows * 4) { console.log(key, 'already complete'); continue; }
  if (!fs.existsSync(outFile) || fs.statSync(outFile).size !== cols * rows * 4) { done.clear(); const fd0 = fs.openSync(outFile, 'w'); fs.ftruncateSync(fd0, cols * rows * 4); fs.closeSync(fd0); }
  const fd = fs.openSync(outFile, 'r+');
  for (let E = E0; E < E1; E += T) {
    for (let N = N0; N < N1; N += T) {
      const k = `${E}_${N}`;
      if (done.has(k)) continue;
      const url = 'https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap'
        + `&LAYERS=${layer}&STYLES=normal&CRS=EPSG:2154&BBOX=${E},${N},${E + T},${N + T}`
        + `&WIDTH=${px}&HEIGHT=${px}&FORMAT=${encodeURIComponent('image/x-bil;bits=32')}`;
      const buf = await getBuf(url);
      if (buf.length !== px * px * 4) throw new Error(`${key} ${E},${N}: size ${buf.length} : ${buf.slice(0, 200).toString()}`);
      const col0 = Math.round((E - E0) / cell), row0 = Math.round((N1 - (N + T)) / cell);
      for (let r = 0; r < px; r++) fs.writeSync(fd, buf, r * px * 4, px * 4, ((row0 + r) * cols + col0) * 4);
      done.add(k);
      fs.writeFileSync(doneFile, JSON.stringify([...done]));
      console.log(key, 'tuile', k, `(${done.size}/${total})`);
      await sleep(300);
    }
  }
  fs.closeSync(fd);
}

// --- couches vectorielles BD TOPO --------------------------------------------------------------------------
const bbox = `${fw.eMin},${fw.nMin},${fw.eMax},${fw.nMax},EPSG:2154`;
const PROPS = {
  batiment: 'cleabs,nature,usage_1,usage_2,construction_legere,nombre_d_etages,materiaux_des_murs,materiaux_de_la_toiture,hauteur,altitude_minimale_sol,altitude_minimale_toit,altitude_maximale_toit,geometrie',
  troncon_de_route: 'cleabs,nature,importance,position_par_rapport_au_sol,nombre_de_voies,largeur_de_chaussee,sens_de_circulation,vitesse_moyenne_vl,acces_vehicule_leger,acces_pieton,reserve_aux_bus,urbain,prive,nom_collaboratif_gauche,nom_collaboratif_droite,geometrie',
};
for (const layer of cfg.layers) {
  const outFile = path.join(dataDir, `${layer}.geojson`);
  if (fs.existsSync(outFile)) { console.log(layer, 'already there'); continue; }
  const feats = []; let start = 0; const page = 1000; let matched = null;
  for (;;) {
    let url = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature'
      + `&TYPENAMES=BDTOPO_V3:${layer}&OUTPUTFORMAT=application/json&SRSNAME=EPSG:2154`
      + `&BBOX=${bbox}&COUNT=${page}&STARTINDEX=${start}&SORTBY=cleabs`;
    if (PROPS[layer]) url += `&PROPERTYNAME=${PROPS[layer]}`;
    const buf = await getBuf(url);
    let j;
    try { j = JSON.parse(buf.toString('utf8')); } catch { throw new Error(layer + ' non-JSON response: ' + buf.slice(0, 300).toString()); }
    matched = j.numberMatched ?? matched;
    feats.push(...j.features);
    if (j.features.length < page) break;
    start += page;
    await sleep(250);
  }
  fs.writeFileSync(outFile, JSON.stringify({ type: 'FeatureCollection', features: feats }));
  console.log(layer, feats.length, 'features (expected', matched, ')');
}
console.log('done');
