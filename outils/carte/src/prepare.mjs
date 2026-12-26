// Fabrique les rasters de classes à partir des couches BD TOPO et du LiDAR, EN FLUX (les MNS/MNT ne sont jamais chargés entiers) :
//   cls.u8   classe de surface (classes.mjs)            bid.u16  n° de bâtiment + 1 (0 = aucun)
//   veh.u8   0 rien · 1..10 véhicule garé (couleur)     · 250 « à aplatir » (voiture en circulation, tram figé par le LiDAR)
//   buildings.json (attributs et part de toit en pente), stats.json (altitudes extrêmes)
// Usage : node prepare.mjs dataDir        (~600 Mo de mémoire pour 112 M de cellules)
import fs from 'node:fs';
import path from 'node:path';
import { C } from './classes.mjs';

const dataDir = path.resolve(process.argv[2]);
const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8'));
const { cols, rows, cell, e0, n1, window: win } = meta;
const N = cols * rows;
const t0 = Date.now();
const lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)} s] ${m} (rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} Mo)`);
const load = (n) => JSON.parse(fs.readFileSync(path.join(dataDir, n + '.geojson'), 'utf8')).features;

const cls = new Uint8Array(N), bid = new Uint16Array(N), veh = new Uint8Array(N), core = new Uint8Array(N);
const toCol = (E) => (E - e0) / cell, toRow = (N_) => (n1 - N_) / cell;

// --- géométrie : remplissage de polygones et traits épais -------------------------------------------------------------
function fillRings(rings, fn) {
  const edges = [];
  let minY = Infinity, maxY = -Infinity;
  for (const ring of rings) {
    for (let i = 0; i < ring.length - 1; i++) {
      let x0 = toCol(ring[i][0]), y0 = toRow(ring[i][1]), x1 = toCol(ring[i + 1][0]), y1 = toRow(ring[i + 1][1]);
      if (y0 === y1) continue;
      if (y0 > y1) { [x0, y0, x1, y1] = [x1, y1, x0, y0]; }
      edges.push(x0, y0, x1, y1);
      if (y0 < minY) minY = y0;
      if (y1 > maxY) maxY = y1;
    }
  }
  const rA = Math.max(0, Math.ceil(minY - 0.5)), rB = Math.min(rows - 1, Math.floor(maxY - 0.5));
  const xs = [];
  for (let r = rA; r <= rB; r++) {
    const yc = r + 0.5;
    xs.length = 0;
    for (let k = 0; k < edges.length; k += 4) {
      if (yc >= edges[k + 1] && yc < edges[k + 3]) xs.push(edges[k] + ((yc - edges[k + 1]) * (edges[k + 2] - edges[k])) / (edges[k + 3] - edges[k + 1]));
    }
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2) {
      const c0 = Math.max(0, Math.ceil(xs[k] - 0.5)), c1 = Math.min(cols - 1, Math.floor(xs[k + 1] - 0.5));
      for (let c = c0; c <= c1; c++) fn(r * cols + c);
    }
  }
}
const polys = (g) => (g.type === 'Polygon' ? [g.coordinates] : g.type === 'MultiPolygon' ? g.coordinates : []);
const lines = (g) => (g.type === 'LineString' ? [g.coordinates] : g.type === 'MultiLineString' ? g.coordinates : []);
function thickLine(pts, halfW, fn) {
  const hw = halfW / cell;
  for (let i = 0; i < pts.length - 1; i++) {
    const x0 = toCol(pts[i][0]), y0 = toRow(pts[i][1]), x1 = toCol(pts[i + 1][0]), y1 = toRow(pts[i + 1][1]);
    const dx = x1 - x0, dy = y1 - y0, L2 = dx * dx + dy * dy;
    const cA = Math.max(0, Math.floor(Math.min(x0, x1) - hw - 1)), cB = Math.min(cols - 1, Math.ceil(Math.max(x0, x1) + hw + 1));
    const rA = Math.max(0, Math.floor(Math.min(y0, y1) - hw - 1)), rB = Math.min(rows - 1, Math.ceil(Math.max(y0, y1) + hw + 1));
    for (let r = rA; r <= rB; r++) {
      for (let c = cA; c <= cB; c++) {
        const px = c + 0.5 - x0, py = r + 0.5 - y0;
        let t = L2 > 0 ? (px * dx + py * dy) / L2 : 0;
        t = t < 0 ? 0 : t > 1 ? 1 : t;
        const ex = px - t * dx, ey = py - t * dy;
        if (ex * ex + ey * ey <= hw * hw) fn(r * cols + c);
      }
    }
  }
}
const stats = {};
const count = (k, n = 1) => { stats[k] = (stats[k] || 0) + n; };

// --- 1) vecteurs -> classes ---------------------------------------------------------------------------------------------
for (const f of load('zone_de_vegetation')) for (const p of polys(f.geometry)) { fillRings(p, (i) => { cls[i] = C.GRASS; }); count('vegetation'); }
for (const f of load('terrain_de_sport')) for (const p of polys(f.geometry)) { fillRings(p, (i) => { cls[i] = C.SPORT; }); count('sport'); }
for (const f of load('equipement_de_transport')) {
  if (f.properties.nature !== 'Parking') continue;
  for (const p of polys(f.geometry)) { fillRings(p, (i) => { cls[i] = C.PARKING; }); count('parking'); }
}
for (const f of load('surface_hydrographique')) for (const p of polys(f.geometry)) { fillRings(p, (i) => { cls[i] = C.WATER; }); count('eau'); }

const DEFAULT_W = { 'Route à 1 chaussée': 5, 'Route à 2 chaussées': 7, 'Rond-point': 6, 'Route empierrée': 3, 'Chemin': 2.5, 'Sentier': 1.6, 'Escalier': 1.8 };
const roads = load('troncon_de_route').sort((a, b) => Number(b.properties.importance) - Number(a.properties.importance));
for (const f of roads) {
  const p = f.properties, pos = Number(p.position_par_rapport_au_sol);
  if (pos < 0) continue;
  let w = p.largeur_de_chaussee ?? DEFAULT_W[p.nature] ?? 4;
  const drivable = p.nature === 'Route à 1 chaussée' || p.nature === 'Route à 2 chaussées' || p.nature === 'Rond-point';
  if (drivable) w = Math.max(w, 3.5);
  const walk = p.nature === 'Sentier' || p.nature === 'Escalier' || p.nature === 'Chemin' || (p.acces_vehicule_leger && /impossible|restreint/i.test(p.acces_vehicule_leger));
  const code = pos >= 1 ? C.BRIDGE : walk ? C.PED : C.ROAD;
  for (const l of lines(f.geometry)) thickLine(l, w / 2 + (walk ? 0 : 0.2), (i) => { cls[i] = code; });
  count(walk ? 'rue piétonne' : 'route');
}
for (const f of load('troncon_de_voie_ferree')) {
  if (Number(f.properties.position_par_rapport_au_sol) < 0) continue;
  const w = f.properties.nature === 'Tramway' ? 3.2 : 4.5;
  const code = Number(f.properties.position_par_rapport_au_sol) >= 1 ? C.BRIDGE : C.RAIL;
  for (const l of lines(f.geometry)) thickLine(l, w / 2, (i) => { cls[i] = code; });
  count('voie ferrée');
}
for (const f of load('construction_surfacique')) {
  if (f.properties.nature !== 'Pont') continue;
  for (const p of polys(f.geometry)) { fillRings(p, (i) => { cls[i] = C.BRIDGE; }); count('pont'); }
}
const blds = [];
const feats = load('batiment');
if (feats.length > 65534) throw new Error('trop de bâtiments pour un Uint16 : ' + feats.length);
feats.forEach((f, k) => {
  const p = f.properties, id = k + 1;
  let area = 0, cx = 0, cy = 0, n = 0;
  for (const poly of polys(f.geometry)) {
    const ring = poly[0];
    let a = 0;
    for (let i = 0; i < ring.length - 1; i++) a += ring[i][0] * ring[i + 1][1] - ring[i + 1][0] * ring[i][1];
    area += Math.abs(a) / 2;
    for (const q of ring) { cx += q[0]; cy += q[1]; n++; }
    fillRings(poly, (i) => { bid[i] = id; cls[i] = C.BUILDING; });
  }
  blds.push({ id, usage: p.usage_1, nature: p.nature, floors: p.nombre_d_etages, h: p.hauteur, area: Math.round(area),
    light: !!p.construction_legere, e: Math.round(cx / n), n: Math.round(cy / n), tile: 0 });
});
count('bâtiments', feats.length);

// couloir de circulation : chaussée érodée de 2 cellules (1 m) ; une voiture à cheval sur ce couloir roule, une voiture collée au bord est garée
{
  const R = 2, tmp = new Uint8Array(N);
  for (let r = 0; r < rows; r++) {
    const o = r * cols;
    let bad = 0;
    for (let c = -R; c <= R; c++) if (c < 0 || c >= cols || cls[o + c] !== C.ROAD) bad++;
    for (let c = 0; c < cols; c++) {
      tmp[o + c] = bad === 0 ? 1 : 0;
      const out = c - R, inn = c + R + 1;
      if (out < 0 || cls[o + out] !== C.ROAD) bad--;
      if (inn >= cols || cls[o + inn] !== C.ROAD) bad++;
    }
  }
  for (let r = R; r < rows - R; r++) {
    const o = r * cols;
    core.set(tmp.subarray(o, o + cols), o);
    for (let d = 1; d <= R; d++) for (let c = 0; c < cols; c++) core[o + c] &= tmp[o - d * cols + c] & tmp[o + d * cols + c];
  }
}
lap('vecteurs rastérisés, couloirs de circulation calculés');

// --- 2) passes en flux sur le MNS / MNT ---------------------------------------------------------------------------------
const fdDsm = fs.openSync(path.join(dataDir, 'dsm.f32'), 'r'), fdDtm = fs.openSync(path.join(dataDir, 'dtm.f32'), 'r');
const CH = 400, HALO = 3;
const dsmB = new Float32Array((CH + 2 * HALO) * cols), dtmB = new Float32Array((CH + 2 * HALO) * cols);
const dsmU8 = new Uint8Array(dsmB.buffer), dtmU8 = new Uint8Array(dtmB.buffer);
function forChunks(fn) { // fn(r0, r1, rA, dsm, dtm) : lignes r0..r1-1 à traiter, tampons à partir de la ligne rA
  for (let r0 = 0; r0 < rows; r0 += CH) {
    const r1 = Math.min(rows, r0 + CH), rA = Math.max(0, r0 - HALO), rB = Math.min(rows, r1 + HALO), n = (rB - rA) * cols * 4;
    fs.readSync(fdDsm, dsmU8, 0, n, rA * cols * 4);
    fs.readSync(fdDtm, dtmU8, 0, n, rA * cols * 4);
    fn(r0, r1, rA, dsmB, dtmB);
  }
}
const FLAG_CAND = 0x80, FLAG_HIGH = 0x40;

// A) aplatir les emprises sans bâti ; statistiques d'altitude ; trams figés ; candidats « véhicule » et houppiers
let zmin = Infinity, zmax = -Infinity, dtmWinMin = Infinity, flattened = 0, ghostRail = 0;
const cA = Math.max(0, Math.ceil((win.eMin - e0) / cell)), cB = Math.min(cols, Math.floor((win.eMax - e0) / cell));
const rA_ = Math.max(0, Math.ceil((n1 - win.nMax) / cell)), rB_ = Math.min(rows, Math.floor((n1 - win.nMin) / cell));
forChunks((r0, r1, rA, dsm, dtm) => {
  for (let r = r0; r < r1; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c, k = (r - rA) * cols + c, h = dsm[k] - dtm[k];
      if (dsm[k] < zmin) zmin = dsm[k];
      if (dsm[k] > zmax) zmax = dsm[k];
      if (r >= rA_ && r < rB_ && c >= cA && c < cB && (r & 1) === 0 && (c & 1) === 0 && dtm[k] < dtmWinMin) dtmWinMin = dtm[k];
      if (bid[i] && h < 1.5) { bid[i] = 0; cls[i] = C.GROUND; flattened++; continue; }
    }
  }
});
lap('A) emprises sans bâti remises au sol');

// B) murs et débords de toit : propagation de l'identifiant vers l'extérieur sur 2 m (4 passes), en pente descendante
let growCap = 1 << 20, addIdx = new Int32Array(growCap), addBid = new Uint16Array(growCap), grown = 0;
for (let pass = 0; pass < 4; pass++) {
  let na = 0;
  forChunks((r0, r1, rA, dsm, dtm) => {
    for (let r = Math.max(r0, 2); r < Math.min(r1, rows - 2); r++) {
      for (let c = 2; c < cols - 2; c++) {
        const i = r * cols + c;
        if (bid[i] !== 0 || cls[i] === C.WATER || cls[i] === C.BRIDGE) continue;
        const k = (r - rA) * cols + c;
        if (dsm[k] - dtm[k] < 1.2) continue;
        let best = 0, bestH = -1e9;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          if (!dr && !dc) continue;
          const j = i + dr * cols + dc;
          if (bid[j]) { const hj = dsm[k + dr * cols + dc]; if (dsm[k] <= hj + 0.25 && hj > bestH) { best = bid[j]; bestH = hj; } }
        }
        if (best) {
          if (na === growCap) { growCap *= 2; const a = new Int32Array(growCap); a.set(addIdx); addIdx = a; const b = new Uint16Array(growCap); b.set(addBid); addBid = b; }
          addIdx[na] = i; addBid[na] = best; na++;
        }
      }
    }
  });
  for (let q = 0; q < na; q++) { bid[addIdx[q]] = addBid[q]; cls[addIdx[q]] = C.BUILDING; }
  grown += na;
}
addIdx = null; addBid = null;
lap(`B) ${grown} cellules de mur ou de débord de toit`);

// C) part de toit en pente par bâtiment (cellules intérieures dont la pente est entre 15 % et 100 %)
{
  const nb = blds.length, steep = new Uint32Array(nb + 1), all = new Uint32Array(nb + 1);
  forChunks((r0, r1, rA, dsm) => {
    for (let r = Math.max(r0, 2); r < Math.min(r1, rows - 2); r++) {
      for (let c = 2; c < cols - 2; c++) {
        const i = r * cols + c, b = bid[i];
        if (!b || bid[i - 1] !== b || bid[i + 1] !== b || bid[i - cols] !== b || bid[i + cols] !== b) continue;
        const k = (r - rA) * cols + c;
        const s = Math.hypot((dsm[k + 2] - dsm[k - 2]) / (4 * cell), (dsm[k + 2 * cols] - dsm[k - 2 * cols]) / (4 * cell));
        all[b]++;
        if (s >= 0.15 && s < 1.0) steep[b]++;
      }
    }
  });
  for (let b = 1; b <= nb; b++) blds[b - 1].tile = all[b] ? Math.round((steep[b] / all[b]) * 100) / 100 : 0;
}
lap('C) type de toiture');

// D) candidats « véhicule » (0,7-2,8 m sur chaussée, parking, place), houppiers (> 2 m hors bâti), trams figés sur les rails
let canopy = 0;
forChunks((r0, r1, rA, dsm, dtm) => {
  for (let r = r0; r < r1; r++) {
    for (let c = 0; c < cols; c++) {
      const i = r * cols + c, k = (r - rA) * cols + c, h = dsm[k] - dtm[k], k0 = cls[i];
      if (bid[i] !== 0 || k0 === C.WATER || k0 === C.BRIDGE) continue;
      if (k0 === C.RAIL && h > 0.7) { veh[i] = 250; ghostRail++; continue; }
      if ((k0 === C.ROAD || k0 === C.PARKING || k0 === C.PED || k0 === C.GROUND) && h >= 0.7 && h <= 2.8) { veh[i] = FLAG_CAND | (h > 2.0 ? FLAG_HIGH : 0); continue; }
      if (h > 2.0) { cls[i] = C.CANOPY; canopy++; }
    }
  }
});
lap(`D) ${canopy} cellules de houppier, ${ghostRail} cellules de rail à aplatir`);

// E) étiquetage des candidats : véhicule (taille compatible) -> en circulation (aplati) ou garé (gardé, coloré)
const hash = (x, y) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
let qcap = 1 << 16, queue = new Int32Array(qcap);
let nVeh = 0, nMoving = 0, nParked = 0, nRejected = 0;
const comp = [];
for (let s = 0; s < N; s++) {
  if (!(veh[s] & FLAG_CAND)) continue;
  let qn = 0; queue[qn++] = s; veh[s] |= 0x20; // 0x20 = visité
  let cMin = 1e9, cMax = -1, rMin = 1e9, rMax = -1, coreN = 0;
  for (let q = 0; q < qn; q++) {
    const i = queue[q], c = i % cols, r = (i / cols) | 0;
    if (c < cMin) cMin = c; if (c > cMax) cMax = c; if (r < rMin) rMin = r; if (r > rMax) rMax = r;
    coreN += core[i];
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue;
      const cc = c + dc, rr = r + dr;
      if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
      const j = rr * cols + cc;
      if ((veh[j] & FLAG_CAND) && !(veh[j] & 0x20)) {
        veh[j] |= 0x20;
        if (qn === qcap) { qcap *= 2; const a = new Int32Array(qcap); a.set(queue); queue = a; }
        queue[qn++] = j;
      }
    }
  }
  const w = cMax - cMin + 1, h = rMax - rMin + 1;
  const isVeh = qn >= 8 && qn <= 160 && Math.min(w, h) >= 3 && Math.max(w, h) <= 16;
  const moving = isVeh && coreN / qn >= 0.35;
  const code = !isVeh ? 0 : moving ? 250 : 1 + (hash(cMin, rMin) % 10);
  for (let q = 0; q < qn; q++) {
    const i = queue[q];
    if (!isVeh && (veh[i] & FLAG_HIGH)) cls[i] = C.CANOPY; // arbuste / poteau de plus de 2 m : houppier
    veh[i] = code;
  }
  if (isVeh) { nVeh++; if (moving) nMoving++; else nParked++; } else nRejected++;
}
queue = null;
lap(`E) ${nVeh} véhicules (${nMoving} en circulation aplatis, ${nParked} garés), ${nRejected} objets rejetés`);

fs.writeFileSync(path.join(dataDir, 'cls.u8'), cls);
fs.writeFileSync(path.join(dataDir, 'bid.u16'), Buffer.from(bid.buffer));
fs.writeFileSync(path.join(dataDir, 'veh.u8'), veh);
fs.writeFileSync(path.join(dataDir, 'buildings.json'), JSON.stringify(blds));
fs.writeFileSync(path.join(dataDir, 'stats.json'), JSON.stringify({ zmin, zmax, dtmWinMin, vehicles: { moving: nMoving, parked: nParked } }));
count('véhicules en circulation aplatis', nMoving); count('véhicules garés', nParked); count('cellules de houppier', canopy); count('cellules de mur/débord', grown);
console.log(JSON.stringify(stats, null, 1));
lap('terminé');
