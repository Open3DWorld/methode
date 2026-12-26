// Albédo des surfaces vues du dessus, à partir de l'orthophoto IGN (BD ORTHO®), pour la grille de 0,5 m du projet.
//   alb.rgb  : 3 octets par cellule (lignes du nord au sud) = couleur « éclairée à plat » de la surface supérieure :
//              sol, chaussée, place, pelouse, eau, toit (médiane du bâtiment + texture), houppier d'arbre, voiture garée.
//   colors.json : couleur médiane de toit par bâtiment (index = n° de bâtiment - 1 dans buildings.json).
// Corrections appliquées à l'orthophoto (voir memory/projects/montpellier-iso.md § Couleurs) :
//   1) parallaxe : un point à la hauteur h apparaît décalé de h*(kx,ky) (champ lean_field.json) ; on lit l'ortho à la position décalée ;
//   2) éclairage de la prise de vue : soleil (az, el) choisi par bloc de 250 m parmi les candidats de sun2.json ; ombre portée calculée sur le MNS,
//      éclairage des pentes de toit par le produit scalaire normale·soleil ; on divise par ce facteur (par canal : l'ombre est plus bleue) ;
//   3) garde-fous : la correction d'ombre ne dépasse pas le niveau des pixels éclairés voisins de même nature (pas de halos clairs) ;
//      les voitures en circulation et les trams (aplatis dans le MNS) sont remplacés par la couleur voisine.
// Usage : node colorize.mjs dataDir [--workers 4] [--only i,j] [--tex 0.6]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { openGrid, lum } from './win.mjs';
import { shadowMask } from './shadow.mjs';
import { makeLean } from './lean_field.mjs';
import { C } from './classes.mjs';

const T = 1000, HALO = 240, BLK = 500;           // tuile 1 km, halo 120 m, bloc de choix du soleil 250 m (en cellules)
const RATIO_DEFAULT = [2.15, 1.89, 1.74];
const GROUPS = { road: 0, paved: 1, grass: 2, water: 3, other: 4 };
const groupOf = (k) => (k === C.ROAD || k === C.BRIDGE || k === C.RAIL || k === C.PARKING ? 0 : k === C.GROUND || k === C.PED ? 1 : k === C.GRASS || k === C.SPORT ? 2 : k === C.WATER ? 3 : 4);

if (isMainThread) await main(); else workerMain();

// ======================================================================================================================
async function main() {
  const args = process.argv.slice(2);
  const dataDir = path.resolve(args[0]);
  const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
  const nW = Number(opt('workers', 4)), TEX = Number(opt('tex', 0.6)), only = opt('only', null);
  const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8')), win = meta.window;
  const sun = JSON.parse(fs.readFileSync(path.join(dataDir, 'sun2.json'), 'utf8'));
  const lean = JSON.parse(fs.readFileSync(path.join(dataDir, 'lean_field.json'), 'utf8'));
  const blds = JSON.parse(fs.readFileSync(path.join(dataDir, 'buildings.json'), 'utf8'));
  // candidats de soleil : regroupement glouton des meilleurs de chaque tuile (écart < 6° en azimut et en hauteur)
  const cands = [];
  for (const t of sun.tiles.filter((q) => q.best.d > 1.3)) {
    const c = cands.find((q) => Math.abs(q.az - t.best.az) < 6 && Math.abs(q.el - t.best.el) < 6);
    if (c) { c.n++; c.azs.push(t.best.az); c.els.push(t.best.el); } else cands.push({ az: t.best.az, el: t.best.el, n: 1, azs: [t.best.az], els: [t.best.el] });
  }
  const med = (a) => { a = [...a].sort((x, y) => x - y); return a[a.length >> 1]; };
  const base = cands.map((c) => ({ az: med(c.azs), el: med(c.els), n: c.n })).sort((a, b) => b.n - a.n);
  const sunCands = [];
  const addCand = (az, el, n) => { if (!sunCands.some((q) => Math.abs(q.az - az) < 1.5 && Math.abs(q.el - el) < 1.5)) sunCands.push({ az, el, n }); };
  base.forEach((c, i) => { addCand(c.az, c.el, c.n); if (i < 2) for (const da of [-8, 8]) for (const de of [-6, 0, 6]) addCand(c.az + da, Math.min(85, Math.max(25, c.el + de)), 0); });
  const ratio = (sun.median && sun.median.ratioRGB) || RATIO_DEFAULT;
  console.log('candidats de soleil :', sunCands.map((c) => `${c.az}/${c.el}(${c.n})`).join('  '), '| ratio RVB', ratio.map((v) => v.toFixed(2)).join('/'));
  const outFile = path.join(dataDir, 'alb.rgb');
  { const fd = fs.openSync(outFile, 'w'); fs.ftruncateSync(fd, meta.cols * meta.rows * 3); fs.closeSync(fd); }
  const cell = meta.cell;
  const cA = Math.max(0, Math.ceil((win.eMin - meta.e0) / cell)), cB = Math.min(meta.cols, Math.floor((win.eMax - meta.e0) / cell));
  const rA = Math.max(0, Math.ceil((meta.n1 - win.nMax) / cell)), rB = Math.min(meta.rows, Math.floor((meta.n1 - win.nMin) / cell));
  const tc = Math.round(T / cell), jobs = [];
  for (let r0 = rA; r0 < rB; r0 += tc) for (let c0 = cA; c0 < cB; c0 += tc) jobs.push({ c0, r0, c1: Math.min(cB, c0 + tc), r1: Math.min(rB, r0 + tc) });
  const only2 = only ? only.split(',').map(Number) : null;
  const todo = only2 ? jobs.filter((j, idx) => idx === only2[0]) : jobs;
  console.log(`${todo.length} tuiles de ${tc}x${tc} cellules, ${nW} workers`);
  const t0 = Date.now(), results = new Map();
  const self = fileURLToPath(import.meta.url);
  const workers = [];
  for (let i = 0; i < nW; i++) workers.push(new Worker(self, { workerData: { dataDir, meta, sunCands, ratio, lean, nBlds: blds.length, TEX, outFile, blds } }));
  await new Promise((resolve, reject) => {
    let next = 0, done = 0;
    const feed = (w) => { if (next < todo.length) w.postMessage({ job: todo[next], idx: next++ }); };
    for (const w of workers) {
      w.on('message', (m) => {
        if (m.err) return reject(new Error(m.err));
        for (const r of m.roofs) { const o = results.get(r[0]); if (!o || r[5] > o[5]) results.set(r[0], r); }
        done++; console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s] tuile ${done}/${todo.length} : ${m.msg}`);
        if (done === todo.length) resolve(); else feed(w);
      });
      w.on('error', reject);
      feed(w);
    }
  });
  for (const w of workers) w.terminate();
  const roof = new Array(blds.length).fill(null), nLit = new Array(blds.length).fill(0);
  for (const [b, r] of results) { roof[b - 1] = [r[1], r[2], r[3]]; nLit[b - 1] = r[4]; }
  fs.writeFileSync(path.join(dataDir, 'colors.json'), JSON.stringify({ roof, nLit, sun: sunCands, ratio }));
  console.log(`terminé en ${((Date.now() - t0) / 1000).toFixed(0)} s : ${results.size} toits colorés sur ${blds.length}`);
}

// ======================================================================================================================
function workerMain() {
  const { dataDir, meta, sunCands, ratio, lean, nBlds, TEX, outFile, blds } = workerData;
  const g = openGrid(dataDir), cell = g.cell;
  const leanAt = makeLean(lean);
  const fdOut = fs.openSync(outFile, 'r+');
  const open5 = (src, w, h) => {
    const a = new Float32Array(src.length), b = new Float32Array(src.length), k = 2;
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { let v = 1e9; for (let d = -k; d <= k; d++) { const x = src[r * w + Math.min(w - 1, Math.max(0, c + d))]; if (x < v) v = x; } a[r * w + c] = v; }
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { let v = 1e9; for (let d = -k; d <= k; d++) { const x = a[Math.min(h - 1, Math.max(0, r + d)) * w + c]; if (x < v) v = x; } b[r * w + c] = v; }
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { let v = -1e9; for (let d = -k; d <= k; d++) { const x = b[r * w + Math.min(w - 1, Math.max(0, c + d))]; if (x > v) v = x; } a[r * w + c] = v; }
    for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { let v = -1e9; for (let d = -k; d <= k; d++) { const x = a[Math.min(h - 1, Math.max(0, r + d)) * w + c]; if (x > v) v = x; } b[r * w + c] = v; }
    return b;
  };

  function processTile({ c0, r0, c1, r1 }) {
    const wc0 = c0 - HALO, wr0 = r0 - HALO, w = c1 - c0 + 2 * HALO, h = r1 - r0 + 2 * HALO, N = w * h;
    const dsm = g.f32('dsm.f32', wc0, wr0, w, h), dtm = g.f32('dtm.f32', wc0, wr0, w, h), cls = g.u8('cls.u8', wc0, wr0, w, h), bid = g.u16('bid.u16', wc0, wr0, w, h);
    const veh = g.u8('veh.u8', wc0, wr0, w, h), rgb = g.rgb('ortho.rgb', wc0, wr0, w, h), irc = g.rgb('irc.rgb', wc0, wr0, w, h);
    const cx0 = HALO, cy0 = HALO, cx1 = HALO + (c1 - c0), cy1 = HALO + (r1 - r0);           // cœur de la fenêtre
    const E0 = g.e0 + wc0 * cell, N1 = g.n1 - wr0 * cell;                                 // coin haut-gauche de la fenêtre

    // --- MNS lissé (normales) et « ouvert » (ombres) -------------------------------------------------------------
    const dsmS = new Float32Array(dsm); const w9 = new Float32Array(9);
    for (let r = 1; r < h - 1; r++) for (let c = 1; c < w - 1; c++) { const i = r * w + c; let mn = 1e9, mx = -1e9, k = 0; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const v = dsm[i + dr * w + dc]; w9[k++] = v; if (v < mn) mn = v; if (v > mx) mx = v; } if (mx - mn < 0.8) { for (let a = 1; a < 9; a++) { const v = w9[a]; let b = a - 1; while (b >= 0 && w9[b] > v) { w9[b + 1] = w9[b]; b--; } w9[b + 1] = v; } dsmS[i] = w9[4]; } }
    const dsmO = open5(dsm, w, h);

    // --- cellules « sol ordinaire » (pour choisir le soleil) ---------------------------------------------------
    const ok = new Uint8Array(N);
    for (let i = 0; i < N; i++) { const k = cls[i]; ok[i] = (k === C.ROAD || k === C.GROUND || k === C.PED || k === C.PARKING) && dsm[i] - dtm[i] < 0.4 && veh[i] === 0 ? 1 : 0; }
    const masks = sunCands.map((s) => shadowMask(dsmO, w, h, cell, s.az, s.el, 0.15));
    const union = new Uint8Array(N); for (const m of masks) for (let i = 0; i < N; i++) union[i] |= m[i];
    // d-score par candidat sur un rectangle ; retourne -1 si trop peu de données
    const dScore = (m, x0, y0, x1, y1) => {
      let n1 = 0, s1 = 0, q1 = 0, n0 = 0, s0 = 0, q0 = 0;
      for (let y = y0; y < y1; y += 2) for (let x = x0; x < x1; x += 2) { const i = y * w + x; if (!(ok[i] && union[i])) continue; const v = lum(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]); if (m[i]) { n1++; s1 += v; q1 += v * v; } else { n0++; s0 += v; q0 += v * v; } }
      if (n1 < 250 || n0 < 250) return -1;
      const m1 = s1 / n1, m0 = s0 / n0, sp = Math.sqrt(((q1 / n1 - m1 * m1) * n1 + (q0 / n0 - m0 * m0) * n0) / (n1 + n0));
      return (m0 - m1) / sp;
    };
    let tileBest = 0, tileD = -9;
    sunCands.forEach((s, k) => { const d = dScore(masks[k], cx0, cy0, cx1, cy1); if (d > tileD) { tileD = d; tileBest = k; } });
    const nbx = Math.ceil((cx1 - cx0) / BLK), nby = Math.ceil((cy1 - cy0) / BLK), blockSun = new Uint8Array(nbx * nby).fill(tileBest);
    const sunUse = new Array(sunCands.length).fill(0);
    for (let by = 0; by < nby; by++) for (let bx = 0; bx < nbx; bx++) {
      const x0 = cx0 + bx * BLK, y0 = cy0 + by * BLK, x1 = Math.min(cx1, x0 + BLK), y1 = Math.min(cy1, y0 + BLK);
      let best = tileBest, bd = dScore(masks[tileBest], x0, y0, x1, y1);
      for (let k = 0; k < sunCands.length; k++) { if (k === tileBest) continue; const d = dScore(masks[k], x0, y0, x1, y1); if (d > bd + 0.15 && d > 0) { bd = d; best = k; } }
      blockSun[by * nbx + bx] = best; sunUse[best]++;
    }
    const sunIdxAt = (x, y) => { const bx = Math.max(0, Math.min(nbx - 1, Math.floor((x - cx0) / BLK))), by = Math.max(0, Math.min(nby - 1, Math.floor((y - cy0) / BLK))); return blockSun[by * nbx + bx]; };

    // --- ombre finale, adoucie 3x3 -------------------------------------------------------------------------------
    const S = new Uint8Array(N), sunIdx = new Uint8Array(N);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = sunIdxAt(x, y); sunIdx[y * w + x] = k; S[y * w + x] = masks[k][y * w + x]; }
    const Sf = new Float32Array(N);
    for (let r = 1; r < h - 1; r++) for (let c = 1; c < w - 1; c++) { let s = 0; for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) s += S[(r + dr) * w + c + dc]; Sf[r * w + c] = s / 9; }
    const aCh = (el) => { const s = Math.sin((el * Math.PI) / 180); return ratio.map((q) => s / (q - 1 + s)); };
    const aTab = sunCands.map((s) => aCh(s.el)), sTab = sunCands.map((s) => Math.sin((s.el * Math.PI) / 180));
    const LTab = sunCands.map((s) => { const az = (s.az * Math.PI) / 180, el = (s.el * Math.PI) / 180; return [Math.sin(az) * Math.cos(el), Math.cos(az) * Math.cos(el), Math.sin(el)]; });

    // --- échantillon d'orthophoto décalé, corrigé de l'éclairage ----------------------------------------------------
    const delit = new Float32Array(N * 3), ndvi = new Float32Array(N), cLum = new Float32Array(N), cRaw = new Float32Array(N * 3);
    const smp = (arr, sx, sy, ch) => { let x0 = Math.floor(sx), y0 = Math.floor(sy); if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x0 > w - 2) x0 = w - 2; if (y0 > h - 2) y0 = h - 2; const fx = Math.min(1, Math.max(0, sx - x0)), fy = Math.min(1, Math.max(0, sy - y0)), j = y0 * w + x0; return (arr[j * 3 + ch] * (1 - fx) + arr[(j + 1) * 3 + ch] * fx) * (1 - fy) + (arr[(j + w) * 3 + ch] * (1 - fx) + arr[(j + w + 1) * 3 + ch] * fx) * fy; };
    const MG = 130;                                                      // marge de calcul autour du cœur (65 m) : grands bâtiments à cheval sur deux tuiles
    for (let y = cy0 - MG; y < cy1 + MG; y++) {
      for (let x = cx0 - MG; x < cx1 + MG; x++) {
        const i = y * w + x;
        let hh = dsm[i] - dtm[i]; if (hh < 0.4) hh = 0; else if (hh > 80) hh = 80;
        let sx = x, sy = y;
        if (hh > 0) { const E = E0 + (x + 0.5) * cell, Nn = N1 - (y + 0.5) * cell, [kx, ky] = leanAt(E, Nn); sx = x + (kx * hh) / cell; sy = y - (ky * hh) / cell; }
        const R = smp(rgb, sx, sy, 0), G = smp(rgb, sx, sy, 1), B = smp(rgb, sx, sy, 2);
        const nir = smp(irc, sx, sy, 0), red = smp(irc, sx, sy, 1); ndvi[i] = (nir - red) / (nir + red + 1);
        const k = sunIdx[i], L = LTab[k], a = aTab[k], s = sTab[k];
        let ndl = 1;
        if (cls[i] !== C.CANOPY) {
          const gx = (dsmS[i + 2] - dsmS[i - 2]) / (4 * cell), gy = -(dsmS[i + 2 * w] - dsmS[i - 2 * w]) / (4 * cell), sl = Math.hypot(gx, gy);
          if (sl < 0.09) ndl = L[2]; else { const l = Math.hypot(gx, gy, 1); ndl = Math.max(0, (-gx * L[0] - gy * L[1] + L[2]) / l); }
        } else ndl = L[2];
        const sh = cls[i] === C.CANOPY ? 0 : Sf[i];
        for (let ch = 0; ch < 3; ch++) {
          const fFlat = a[ch] + (1 - a[ch]) * s, f = a[ch] + (1 - a[ch]) * ndl * (1 - sh);
          const c = Math.max(0.6, Math.min(2.6, fFlat / f)); cRaw[i * 3 + ch] = c;
          delit[i * 3 + ch] = Math.min(255, (ch === 0 ? R : ch === 1 ? G : B) * c);
        }
        cLum[i] = 0.299 * cRaw[i * 3] + 0.587 * cRaw[i * 3 + 1] + 0.114 * cRaw[i * 3 + 2];
      }
    }

    // --- médianes de toit par bâtiment (cellules du cœur, éclairées) ----------------------------------------------------------
    const roofHist = new Map(), roofAll = new Map(), cnt = new Map();
    const addHist = (map, b, ch, v) => { let a = map.get(b); if (!a) { a = new Uint16Array(768); map.set(b, a); } const o = ch * 256 + Math.max(0, Math.min(255, v | 0)); if (a[o] < 65535) a[o]++; };
    const isCore = (x, y, b) => bid[y * w + x] === b && bid[y * w + x - 3] === b && bid[y * w + x + 3] === b && bid[(y - 3) * w + x] === b && bid[(y + 3) * w + x] === b;
    for (let y = cy0 - MG + 4; y < cy1 + MG - 4; y++) for (let x = cx0 - MG + 4; x < cx1 + MG - 4; x++) {
      const i = y * w + x, b = bid[i];
      if (!b || cls[i] !== C.BUILDING || dsm[i] - dtm[i] < 2.0 || !isCore(x, y, b)) continue;
      if (ndvi[i] > 0.28) continue;
      let c = cnt.get(b); if (!c) { c = { all: 0, lit: 0 }; cnt.set(b, c); }
      c.all++;
      for (let ch = 0; ch < 3; ch++) addHist(roofAll, b, ch, delit[i * 3 + ch]);
      if (Sf[i] < 0.12) { c.lit++; for (let ch = 0; ch < 3; ch++) addHist(roofHist, b, ch, delit[i * 3 + ch]); }
    }
    const histMed = (a) => { const out = [0, 0, 0]; for (let ch = 0; ch < 3; ch++) { let tot = 0; for (let v = 0; v < 256; v++) tot += a[ch * 256 + v]; let s = 0; for (let v = 0; v < 256; v++) { s += a[ch * 256 + v]; if (s >= tot / 2) { out[ch] = v; break; } } } return out; };
    // toits de tuiles : l'orthophoto les rend plus pâles et plus roses que les photos de référence (teinte médiane 16° contre 25°, saturation 0,23 contre 0,36) ;
    // correction douce, limitée aux teintes chaudes peu saturées (les vrais toits rouges ou saumon, déjà saturés, ne sont pas touchés)
    const TILE_HUE = 6, TILE_SAT = 0.35, TILE_VAL = 0.04;
    const gradeTile = (c) => {
      const r = c[0], g = c[1], b = c[2], mx = Math.max(r, g, b), mn = Math.min(r, g, b);
      if (mx < 1 || mx === mn || !(r >= g && g >= b)) return c;
      const s = (mx - mn) / mx, w = Math.max(0, Math.min(1, (0.34 - s) / 0.10)) * Math.max(0, Math.min(1, (r - b - 25) / 15));
      if (w <= 0) return c;
      const h = Math.max(0, Math.min(59, 60 * ((g - b) / (mx - mn)) + TILE_HUE * w)), s2 = Math.min(0.9, s * (1 + TILE_SAT * w)), v2 = (mx / 255) * (1 - TILE_VAL * w) * 255;
      const lo = v2 * (1 - s2); return [Math.round(v2), Math.round(lo + (v2 - lo) * (h / 60)), Math.round(lo)];
    };
    const roofMed = new Map(), roofMedRaw = new Map(), roofsOut = [];
    for (const [b, c] of cnt) {
      let col = null;
      if (c.lit >= 12) col = histMed(roofHist.get(b)); else if (c.all >= 6) col = histMed(roofAll.get(b));
      if (!col) continue;
      roofMedRaw.set(b, col); col = gradeTile(col);
      roofMed.set(b, col);
      const bb = blds[b - 1]; const inCore = bb && bb.e >= E0 + cx0 * cell && bb.e < E0 + cx1 * cell && bb.n <= N1 - cy0 * cell && bb.n > N1 - cy1 * cell;
      roofsOut.push([b, col[0], col[1], col[2], c.lit, inCore ? c.all + 1e6 : c.all]);
    }

    // --- cellules du sol masquées par la perspective : la colonne de chaque cellule haute se projette sur le segment [base, sommet décalé] ----------------
    const covered = new Uint8Array(N);
    for (let y = cy0 - MG; y < cy1 + MG; y++) for (let x = cx0 - MG; x < cx1 + MG; x++) {
      const i = y * w + x, hh = dsm[i] - dtm[i];
      if (hh < 2.5) continue;
      const E = E0 + (x + 0.5) * cell, Nn = N1 - (y + 0.5) * cell, [kx, ky] = leanAt(E, Nn), hc = Math.min(80, hh);
      const dx = (kx * hc) / cell, dy = -(ky * hc) / cell, steps = Math.max(1, Math.ceil(Math.max(Math.abs(dx), Math.abs(dy))));
      for (let t = 0; t <= steps; t++) { const px = Math.round(x + (dx * t) / steps), py = Math.round(y + (dy * t) / steps); if (px >= 0 && py >= 0 && px < w && py < h) covered[py * w + px] = 1; }
    }
    // ombre dure dilatée de 4 cellules (2 m)
    const shD = new Uint8Array(N);
    for (let y = cy0 - 40; y < cy1 + 40; y++) for (let x = cx0 - 40; x < cx1 + 40; x++) { if (!S[y * w + x]) continue; for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) shD[(y + dy) * w + x + dx] = 1; }

    // --- couleur candidate de chaque cellule, validité, groupe ------------------------------------------------------------------
    const GR_CAR = 6, GR_CAN = 5;
    const colr = new Float32Array(N * 3), valid = new Uint8Array(N), grp = new Uint8Array(N).fill(255);
    const canH = new Uint16Array(768);
    for (let y = cy0; y < cy1; y += 3) for (let x = cx0; x < cx1; x += 3) { const i = y * w + x; if (cls[i] === C.CANOPY && ndvi[i] > 0.2) for (let ch = 0; ch < 3; ch++) canH[ch * 256 + Math.min(255, delit[i * 3 + ch] | 0)]++; }
    const canMed = histMed(canH);
    const PM = 30;                                                           // marge de propagation autour du cœur
    let nGround = 0, nInv = 0;
    for (let y = cy0 - PM; y < cy1 + PM; y++) for (let x = cx0 - PM; x < cx1 + PM; x++) {
      const i = y * w + x, k = cls[i], b = bid[i];
      let R = 0, G = 0, B = 0, ok2 = 0, gr = 255;
      if (b && k === C.BUILDING) {
        const med = roofMed.get(b), mr = roofMedRaw.get(b);
        if (med) {
          const core = bid[i - 3] === b && bid[i + 3] === b && bid[i - 3 * w] === b && bid[i + 3 * w] === b;
          if (core && ndvi[i] <= 0.28 && Sf[i] < 0.2) { const t = TEX; R = med[0] + t * Math.max(-35, Math.min(35, delit[i * 3] - mr[0])); G = med[1] + t * Math.max(-35, Math.min(35, delit[i * 3 + 1] - mr[1])); B = med[2] + t * Math.max(-35, Math.min(35, delit[i * 3 + 2] - mr[2])); }
          else { R = med[0]; G = med[1]; B = med[2]; }
        } else { R = delit[i * 3]; G = delit[i * 3 + 1]; B = delit[i * 3 + 2]; }
        ok2 = 1;
      } else if (k === C.DECK) {
        gr = 0; ok2 = 0;                               // parapet / flanc de tablier : couleur prise sur le tablier et la chaussée voisins (remplissage lissé du groupe route)
      } else if (k === C.CANOPY) {
        gr = GR_CAN; R = delit[i * 3]; G = delit[i * 3 + 1]; B = delit[i * 3 + 2]; ok2 = ndvi[i] >= 0.12 ? 1 : 0;
      } else if (veh[i] >= 1 && veh[i] <= 10) {
        gr = GR_CAR; R = Math.min(255, rgb[i * 3] * 1.05); G = Math.min(255, rgb[i * 3 + 1] * 1.05); B = Math.min(255, rgb[i * 3 + 2] * 1.05); ok2 = 1;
      } else {
        gr = groupOf(k) * 2 + (ndvi[i] > 0.15 ? 1 : 0);
        const hh = dsm[i] - dtm[i];
        if (hh >= 0.6) { R = delit[i * 3]; G = delit[i * 3 + 1]; B = delit[i * 3 + 2]; ok2 = !shD[i] ? 1 : 0; }          // pont, muret : décalé et corrigé
        else { R = rgb[i * 3]; G = rgb[i * 3 + 1]; B = rgb[i * 3 + 2]; ok2 = !shD[i] && !covered[i] && veh[i] !== 250 ? 1 : 0; }
        if (x >= cx0 && x < cx1 && y >= cy0 && y < cy1) { nGround++; if (!ok2) nInv++; }
      }
      colr[i * 3] = R; colr[i * 3 + 1] = G; colr[i * 3 + 2] = B; valid[i] = ok2; grp[i] = gr;
    }
    // --- remplissage lissé : convolution normalisée par groupe, à trois échelles (boîte de 13, 25 et 49 cellules de côté) ------------------------------------
    const fillCol = new Float32Array(N * 3), filled = new Uint8Array(N);
    const need = new Map();
    for (let y = cy0; y < cy1; y++) for (let x = cx0; x < cx1; x++) { const i = y * w + x; if (grp[i] !== 255 && !valid[i]) need.set(grp[i], (need.get(grp[i]) || 0) + 1); }
    const rx0 = cx0 - PM, rx1 = cx1 + PM, ry0 = cy0 - PM, ry1 = cy1 + PM;
    const A = new Float32Array(N * 4), Bf = new Float32Array(N * 4), Tm = new Float32Array(N * 4);
    const box = (src, dst, L) => {                                          // moyenne glissante séparable sur 4 canaux (W, R, G, B), bords tronqués
      for (let y = ry0; y < ry1; y++) {
        let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
        for (let x = rx0; x < Math.min(rx1, rx0 + L); x++) { const o = (y * w + x) * 4; s0 += src[o]; s1 += src[o + 1]; s2 += src[o + 2]; s3 += src[o + 3]; }
        for (let x = rx0; x < rx1; x++) {
          const xa = x + L, xb = x - L - 1;
          if (xa < rx1) { const o = (y * w + xa) * 4; s0 += src[o]; s1 += src[o + 1]; s2 += src[o + 2]; s3 += src[o + 3]; }
          if (xb >= rx0) { const o = (y * w + xb) * 4; s0 -= src[o]; s1 -= src[o + 1]; s2 -= src[o + 2]; s3 -= src[o + 3]; }
          const o = (y * w + x) * 4; Tm[o] = s0; Tm[o + 1] = s1; Tm[o + 2] = s2; Tm[o + 3] = s3;
        }
      }
      for (let x = rx0; x < rx1; x++) {
        let s0 = 0, s1 = 0, s2 = 0, s3 = 0;
        for (let y = ry0; y < Math.min(ry1, ry0 + L); y++) { const o = (y * w + x) * 4; s0 += Tm[o]; s1 += Tm[o + 1]; s2 += Tm[o + 2]; s3 += Tm[o + 3]; }
        for (let y = ry0; y < ry1; y++) {
          const ya = y + L, yb = y - L - 1;
          if (ya < ry1) { const o = (ya * w + x) * 4; s0 += Tm[o]; s1 += Tm[o + 1]; s2 += Tm[o + 2]; s3 += Tm[o + 3]; }
          if (yb >= ry0) { const o = (yb * w + x) * 4; s0 -= Tm[o]; s1 -= Tm[o + 1]; s2 -= Tm[o + 2]; s3 -= Tm[o + 3]; }
          const o = (y * w + x) * 4; dst[o] = s0; dst[o + 1] = s1; dst[o + 2] = s2; dst[o + 3] = s3;
        }
      }
    };
    const levels = [[6, 0.10], [12, 0.06], [24, 0.03]];
    for (const [g0] of need) {
      for (let y = ry0; y < ry1; y++) for (let x = rx0; x < rx1; x++) { const i = y * w + x, o = i * 4; if (grp[i] === g0 && valid[i]) { A[o] = 1; A[o + 1] = colr[i * 3]; A[o + 2] = colr[i * 3 + 1]; A[o + 3] = colr[i * 3 + 2]; } else { A[o] = 0; A[o + 1] = 0; A[o + 2] = 0; A[o + 3] = 0; } }
      for (const [L, thr] of levels) {
        box(A, Bf, L);
        const area = (2 * L + 1) * (2 * L + 1);
        for (let y = cy0; y < cy1; y++) for (let x = cx0; x < cx1; x++) {
          const i = y * w + x;
          if (grp[i] !== g0 || valid[i] || filled[i]) continue;
          const o = i * 4, wt = Bf[o];
          if (wt / area >= thr && wt > 8) { fillCol[i * 3] = Bf[o + 1] / wt; fillCol[i * 3 + 1] = Bf[o + 2] / wt; fillCol[i * 3 + 2] = Bf[o + 3] / wt; filled[i] = 1; }
        }
      }
    }

    // médiane par groupe des cellules valides de la tuile (repli quand aucun sol éclairé n'est assez proche)
    const gHist = new Map();
    for (let y = cy0; y < cy1; y += 2) for (let x = cx0; x < cx1; x += 2) { const i = y * w + x, gg = grp[i]; if (gg === 255 || gg === GR_CAN || gg === GR_CAR || !valid[i]) continue; let a = gHist.get(gg); if (!a) { a = new Uint16Array(768); gHist.set(gg, a); } for (let ch = 0; ch < 3; ch++) a[ch * 256 + Math.max(0, Math.min(255, colr[i * 3 + ch] | 0))]++; }
    const gMed = new Map(); for (const [gg, a] of gHist) gMed.set(gg, histMed(a));
    // --- sortie ---------------------------------------------------------------------------------------------------------------------
    const outRows = new Uint8Array((cx1 - cx0) * 3);
    let nFilled = 0, nFar = 0;
    for (let y = cy0; y < cy1; y++) {
      for (let x = cx0; x < cx1; x++) {
        const i = y * w + x, o = (x - cx0) * 3;
        let R = colr[i * 3], G = colr[i * 3 + 1], B = colr[i * 3 + 2];
        if (grp[i] !== 255 && !valid[i]) {
          if (filled[i]) { R = fillCol[i * 3]; G = fillCol[i * 3 + 1]; B = fillCol[i * 3 + 2]; nFilled++; }
          else if (grp[i] === GR_CAN) { R = canMed[0]; G = canMed[1]; B = canMed[2]; nFar++; }
          else if (gMed.has(grp[i])) { const m = gMed.get(grp[i]); R = m[0]; G = m[1]; B = m[2]; nFar++; }
          else { R = Math.min(255, rgb[i * 3] * cRaw[i * 3]); G = Math.min(255, rgb[i * 3 + 1] * cRaw[i * 3 + 1]); B = Math.min(255, rgb[i * 3 + 2] * cRaw[i * 3 + 2]); nFar++; }
        }
        outRows[o] = Math.max(0, Math.min(255, Math.round(R))); outRows[o + 1] = Math.max(0, Math.min(255, Math.round(G))); outRows[o + 2] = Math.max(0, Math.min(255, Math.round(B)));
      }
      fs.writeSync(fdOut, outRows, 0, (cx1 - cx0) * 3, ((wr0 + y) * g.cols + (wc0 + cx0)) * 3);
    }
    const msg0 = `soleils par bloc ${sunUse.map((n, k) => n ? `${sunCands[k].az}/${sunCands[k].el}:${n}` : '').filter(Boolean).join(' ')} ; toits ${roofsOut.length} ; sol invalide ${nInv}/${nGround} (${(100 * nInv / Math.max(1, nGround)).toFixed(0)} %) ; remplis ${nFilled}, hors portée ${nFar}`;
    return { roofs: roofsOut, msg: msg0 };
  }

  parentPort.on('message', ({ job }) => {
    try { parentPort.postMessage(processTile(job)); } catch (e) { parentPort.postMessage({ err: String(e && e.stack || e) }); }
  });
}
