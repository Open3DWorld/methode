// Rendu isométrique « pixel-art » d'un modèle numérique de surface (LiDAR HD) par lancer de rayons sur grille.
// Usage : node render.mjs --data data --out out/x.png [--heading 315] [--elev 30] [--ppm 2] [--center E,N --view WxH]
//         [--band j0,j1] [--sun 200,42] [--style style.json] [--workers 4] [--clip 1] [--slab 1] [--smooth 0]
// Principe : caméra orthographique oblique ; pour chaque pixel on suit le rayon dans le MNS (DDA sur la grille 0,5 m),
// on classe l'impact (dessus ou mur), on ombre (enveloppe d'ombre portée du soleil), on colorie par classe, puis contours.
// Mémoire : on ne lit que les lignes de grille utiles (le conteneur de la gateway est limité à 20 Go, déjà presque pleins).
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { encodePNG } from './png.mjs';
import { C } from './classes.mjs';

const DEFAULT_STYLE = {
  paper: [241, 234, 220],
  ambientTop: 0.46, ambientWall: 0.40,
  bands: [0.60, 0.76, 0.90, 1.0], bandCuts: [0.50, 0.68, 0.86],
  shadowTint: [0.86, 0.92, 1.06],
  ink: [52, 38, 44], inkAlpha: 0.72, silhouetteDepth: 2.4,
  ground: [202, 193, 178], ped: [226, 216, 194], road: [104, 108, 118], parking: [134, 134, 142], rail: [146, 138, 124],
  bridge: [176, 172, 164], water: [86, 160, 198], grass: [136, 184, 98], sport: [196, 112, 84],
  canopy: [[62, 128, 62], [84, 150, 72], [46, 104, 54]], canopyHi: [132, 184, 92],
  roofTile: [[206, 110, 78], [194, 98, 70], [214, 124, 88], [186, 104, 82]],
  roofFlat: [[186, 181, 172], [168, 163, 156], [208, 204, 196], [128, 124, 122], [172, 120, 94]],
  roofMetal: [158, 168, 176],
  walls: [[232, 214, 172], [222, 196, 148], [238, 228, 200], [210, 176, 134], [226, 204, 190], [206, 200, 188], [236, 216, 160]],
  flatSlope: 0.09, tileSlope: 0.15, floorHeight: 2.887, bay: 2.83, windows: true, noise: 1,
  cars: [[232, 232, 236], [40, 42, 50], [184, 188, 196], [196, 58, 54], [58, 96, 168], [110, 114, 122], [205, 184, 146], [63, 125, 82], [232, 232, 236], [40, 42, 50]],
  soil: [[168, 130, 94], [152, 118, 86], [136, 104, 78]], slabDepth: 14,
};
const VOID = 255;

function parseArgs() {
  const a = { data: 'data', out: 'out/render.png', heading: 315, elev: 30, ppm: 2, sun: '200,42', workers: 4, clip: 0 };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1];
  for (const k of ['heading', 'elev', 'ppm', 'workers', 'clip']) a[k] = Number(a[k]);
  return a;
}
const hash2 = (x, y) => {
  let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return (h ^ (h >>> 16)) >>> 0;
};
const sab = (T, n) => new T(new SharedArrayBuffer(n * T.BYTES_PER_ELEMENT));

if (isMainThread) await main(); else workerMain();

// ======================================================================================================
async function main() {
  const A = parseArgs();
  const dataDir = path.resolve(A.data);
  const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8'));
  const stats = JSON.parse(fs.readFileSync(path.join(dataDir, 'stats.json'), 'utf8'));
  const style = { ...DEFAULT_STYLE, ...(A.style ? JSON.parse(fs.readFileSync(A.style, 'utf8')) : {}) };
  const t0 = Date.now();
  const lap = (m) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)} s] ${m} (rss ${(process.memoryUsage().rss / 1e6).toFixed(0)} Mo)`);
  const blds = JSON.parse(fs.readFileSync(path.join(dataDir, 'buildings.json'), 'utf8'));
  const { cols: gCols, rows: gRows, cell } = meta;
  const gE0 = meta.e0, gN1 = meta.n1;

  // --- caméra --------------------------------------------------------------------------------------
  const h = (A.heading * Math.PI) / 180, th = (A.elev * Math.PI) / 180;
  const dE = Math.sin(h), dN = Math.cos(h), sinT = Math.sin(th), cosT = Math.cos(th), tanT = Math.tan(th);
  const [sunAz, sunEl] = A.sun.split(',').map((x) => (Number(x) * Math.PI) / 180);
  const L = [Math.sin(sunAz) * Math.cos(sunEl), Math.cos(sunAz) * Math.cos(sunEl), Math.sin(sunEl)];
  const win = meta.window;
  const slab = A.slab !== undefined ? Number(A.slab) : A.clip;
  let zmax = stats.zmax + 1;
  let zmin = (slab ? stats.dtmWinMin - style.slabDepth : stats.zmin) - 1;

  let Cx, Cy;
  if (A.center) [Cx, Cy] = A.center.split(',').map(Number); else { Cx = (win.eMin + win.eMax) / 2; Cy = (win.nMin + win.nMax) / 2; }
  const readCell = (name, bytes, c, r) => {
    const fd = fs.openSync(path.join(dataDir, name), 'r'); const b = Buffer.alloc(bytes);
    fs.readSync(fd, b, 0, bytes, (r * gCols + c) * bytes); fs.closeSync(fd); return b;
  };
  const Cz = readCell('dtm.f32', 4,
    Math.min(Math.max(Math.floor((Cx - gE0) / cell), 0), gCols - 1), Math.min(Math.max(Math.floor((gN1 - Cy) / cell), 0), gRows - 1)).readFloatLE(0);
  const screenOf = (E, N, Z) => [(E - Cx) * dN + (N - Cy) * -dE, (E - Cx) * sinT * dE + (N - Cy) * sinT * dN + (Z - Cz) * cosT];

  let sxL, sxR, syT, syB;
  if (A.view) {
    const [wm, hm] = A.view.split('x').map(Number);
    sxL = -wm / 2; sxR = wm / 2; syT = hm / 2; syB = -hm / 2;
  } else {
    const pts = [];
    for (const E of [win.eMin, win.eMax]) for (const N of [win.nMin, win.nMax]) for (const Z of [zmin + 1, zmax - 1]) pts.push(screenOf(E, N, Z));
    sxL = Math.min(...pts.map((p) => p[0])); sxR = Math.max(...pts.map((p) => p[0]));
    syT = Math.max(...pts.map((p) => p[1])); syB = Math.min(...pts.map((p) => p[1]));
  }
  const Wfull = Math.round((sxR - sxL) * A.ppm), Hfull = Math.round((syT - syB) * A.ppm);
  let j0 = 0, j1 = Hfull;
  if (A.band) [j0, j1] = A.band.split(',').map(Number);
  j1 = Math.min(j1, Hfull);
  const W = Wfull, H = j1 - j0;
  const syTop = syT - j0 / A.ppm, syBot = syTop - H / A.ppm;
  lap(`image ${W}x${H} px (plein cadre ${Wfull}x${Hfull}), centre ${Cx.toFixed(0)},${Cy.toFixed(0)} Cz=${Cz.toFixed(1)}`);

  // --- emprise de grille utile (+ marge pour occlusions et ombres) ------------------------------------
  const gp = [];
  const margin = 160;
  for (const sx of [sxL, sxR]) for (const sy of [syTop, syBot]) for (const zp of [zmin, zmax]) {
    const t = (Cz + cosT * sy - zp) / sinT;
    gp.push([Cx + dN * sx + sinT * dE * sy + cosT * dE * t, Cy - dE * sx + sinT * dN * sy + cosT * dN * t]);
  }
  const eA = Math.min(...gp.map((p) => p[0])) - margin, eB = Math.max(...gp.map((p) => p[0])) + margin;
  const nA = Math.min(...gp.map((p) => p[1])) - margin, nB = Math.max(...gp.map((p) => p[1])) + margin;
  const c0 = Math.max(0, Math.floor((eA - gE0) / cell)), c1 = Math.min(gCols, Math.ceil((eB - gE0) / cell));
  const r0 = Math.max(0, Math.floor((gN1 - nB) / cell)), r1 = Math.min(gRows, Math.ceil((gN1 - nA) / cell));
  const cols = c1 - c0, rows = r1 - r0;
  const e0 = gE0 + c0 * cell, n1 = gN1 - r0 * cell;
  const loadGrid = (name, T) => {
    const bytes = T.BYTES_PER_ELEMENT, arr = sab(T, cols * rows), u8 = new Uint8Array(arr.buffer);
    const fd = fs.openSync(path.join(dataDir, name), 'r');
    for (let r = 0; r < rows; r++) fs.readSync(fd, u8, r * cols * bytes, cols * bytes, ((r0 + r) * gCols + c0) * bytes);
    fs.closeSync(fd);
    return arr;
  };
  let dsm = loadGrid('dsm.f32', Float32Array);
  const dtm = loadGrid('dtm.f32', Float32Array), cls = loadGrid('cls.u8', Uint8Array), bid = loadGrid('bid.u16', Uint16Array), veh = loadGrid('veh.u16', Uint16Array);
  lap(`grille ${cols}x${rows} chargée`);

  // lissage conditionnel : médiane 3x3 seulement dans les zones localement planes (< 0,8 m d'écart)
  if (A.smooth !== '0') {
    const src = dsm, out = sab(Float32Array, src.length), w = new Float32Array(9);
    out.set(src);
    for (let r = 1; r < rows - 1; r++) {
      for (let c = 1; c < cols - 1; c++) {
        const i = r * cols + c;
        let mn = 1e9, mx = -1e9, k = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const v = src[i + dr * cols + dc]; w[k++] = v; if (v < mn) mn = v; if (v > mx) mx = v; }
        if (mx - mn < 0.8) {
          for (let a = 1; a < 9; a++) { const v = w[a]; let b = a - 1; while (b >= 0 && w[b] > v) { w[b + 1] = w[b]; b--; } w[b + 1] = v; }
          out[i] = w[4];
        }
      }
    }
    dsm = out;
  }
  // eau : on aplatit le MNS sur le MNT (le LiDAR bruite les surfaces d'eau)
  for (let i = 0; i < dsm.length; i++) if (cls[i] === C.WATER) dsm[i] = dtm[i];
  // socle : hors fenêtre, le sol tombe au plancher (classe VOID), ce qui fait apparaître la coupe du terrain
  if (slab) {
    const cLo = Math.ceil((win.eMin - e0) / cell), cHi = Math.floor((win.eMax - e0) / cell);
    const rLo = Math.ceil((n1 - win.nMax) / cell), rHi = Math.floor((n1 - win.nMin) / cell);
    const floor = zmin + 1;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        if (c >= cLo && c < cHi && r >= rLo && r < rHi) continue;
        const i = r * cols + c;
        dsm[i] = floor; dtm[i] = floor; cls[i] = VOID; bid[i] = 0; veh[i] = 0;
      }
    }
  }
  // hauteur maximale réellement présente dans cette emprise (accélère le lancer de rayons)
  { let m = -1e9; for (let i = 0; i < dsm.length; i += 2) if (dsm[i] > m) m = dsm[i]; zmax = Math.min(zmax, m + 1); }
  lap('grille préparée');

  // --- enveloppe d'ombre portée ----------------------------------------------------------------------
  const env = sab(Float32Array, cols * rows);
  {
    // MNS « ouvert » (min puis max sur 5x5) : cheminées, antennes, rambardes ne portent pas d'ombre (moins de grain)
    const k = 2, a = new Float32Array(dsm.length), b = new Float32Array(dsm.length);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { let v = 1e9; for (let d = -k; d <= k; d++) { const x = dsm[r * cols + Math.min(cols - 1, Math.max(0, c + d))]; if (x < v) v = x; } a[r * cols + c] = v; }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { let v = 1e9; for (let d = -k; d <= k; d++) { const x = a[Math.min(rows - 1, Math.max(0, r + d)) * cols + c]; if (x < v) v = x; } b[r * cols + c] = v; }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { let v = -1e9; for (let d = -k; d <= k; d++) { const x = b[r * cols + Math.min(cols - 1, Math.max(0, c + d))]; if (x > v) v = x; } a[r * cols + c] = v; }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { let v = -1e9; for (let d = -k; d <= k; d++) { const x = a[Math.min(rows - 1, Math.max(0, r + d)) * cols + c]; if (x > v) v = x; } b[r * cols + c] = v; }
    const lE = -Math.sin(sunAz), lN = -Math.cos(sunAz); // sens de propagation de la lumière (horizontal)
    const tanS = Math.tan(sunEl);
    const dc = lE / cell, dr = -lN / cell;
    const alongCols = Math.abs(dc) >= Math.abs(dr);
    const nMajor = alongCols ? cols : rows, nMinor = alongCols ? rows : cols;
    const slope = alongCols ? dr / Math.abs(dc) : dc / Math.abs(dr);
    const stepSign = alongCols ? Math.sign(dc) : Math.sign(dr);
    const decay = (cell / Math.abs(alongCols ? lE : lN)) * tanS;
    const span = Math.ceil(Math.abs(slope) * nMajor) + 1;
    for (let s = -span; s < nMinor + span; s++) {
      let e = -1e9;
      for (let kk = 0; kk < nMajor; kk++) {
        const major = stepSign > 0 ? kk : nMajor - 1 - kk;
        const minor = Math.round(s + slope * kk);
        e -= decay;
        if (minor < 0 || minor >= nMinor) continue;
        const idx = alongCols ? minor * cols + major : major * cols + minor;
        env[idx] = e;
        const hh = b[idx];
        if (hh > e) e = hh;
      }
    }
  }
  // flou 3x3 de l'enveloppe : les limites d'ombre sur les facades cessent de clignoter d'une cellule a l'autre
  {
    const tmp = new Float32Array(env.length);
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      let s = 0;
      for (let d = -1; d <= 1; d++) s += env[r * cols + Math.min(cols - 1, Math.max(0, c + d))];
      tmp[r * cols + c] = s / 3;
    }
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
      let s = 0;
      for (let d = -1; d <= 1; d++) s += tmp[Math.min(rows - 1, Math.max(0, r + d)) * cols + c];
      env[r * cols + c] = s / 3;
    }
  }
  lap('enveloppe d\'ombre calculée');

  // --- tampons partagés et workers ---------------------------------------------------------------------
  const npx = W * H;
  const bufs = {
    dsm: dsm.buffer, dtm: dtm.buffer, cls: cls.buffer, bid: bid.buffer, veh: veh.buffer, env: env.buffer,
    kind: new SharedArrayBuffer(npx), cellA: new SharedArrayBuffer(npx * 4), zhit: new SharedArrayBuffer(npx * 4),
    depth: new SharedArrayBuffer(npx * 4), rgb: new SharedArrayBuffer(npx * 3),
  };
  const P = {
    cols, rows, cell, e0, n1, W, H, ppm: A.ppm, sxL, syT: syTop, dE, dN, sinT, cosT, tanT, Cx, Cy, Cz, zmax, zmin,
    stepC: dE > 0 ? 1 : -1, stepR: -dN > 0 ? 1 : -1, L, clip: A.clip ? { eMin: win.eMin, eMax: win.eMax, nMin: win.nMin, nMax: win.nMax } : null,
  };
  const self = fileURLToPath(import.meta.url);
  const workers = [];
  for (let i = 0; i < A.workers; i++) workers.push(new Worker(self, { workerData: { P, bufs, blds, style } }));
  const runPhase = (phase, band) => new Promise((resolve, reject) => {
    let next = 0, done = 0;
    const total = Math.ceil(H / band);
    const feed = (w) => {
      if (next >= total) return;
      const y0 = next * band; next++;
      w.postMessage({ phase, y0, y1: Math.min(H, y0 + band) });
    };
    for (const w of workers) {
      w.removeAllListeners('message');
      w.on('message', (m) => { if (m.err) return reject(new Error(m.err)); done++; if (done === total) resolve(); else feed(w); });
      w.on('error', reject);
      feed(w);
    }
  });
  await runPhase('cast', 16);
  lap('rayons lancés');
  await runPhase('shade', 64);
  lap('ombrage et contours faits');
  for (const w of workers) w.terminate();

  const rgb = new Uint8Array(bufs.rgb);
  fs.mkdirSync(path.dirname(path.resolve(A.out)), { recursive: true });
  fs.writeFileSync(A.out, encodePNG(W, H, rgb));
  fs.writeFileSync(A.out.replace(/\.png$/, '.json'), JSON.stringify({ args: A, W, H, Wfull, Hfull, ppm: A.ppm, center: [Cx, Cy], sun: A.sun }, null, 1));
  lap(`écrit ${A.out} (${W}x${H})`);
}

// ======================================================================================================
function workerMain() {
  const { P, bufs, blds, style } = workerData;
  const { cols, rows, cell, e0, n1, W, H, ppm, dE, dN, sinT, cosT, tanT, Cx, Cy, Cz, zmax, zmin, stepC, stepR } = P;
  const dsm = new Float32Array(bufs.dsm), dtm = new Float32Array(bufs.dtm), cls = new Uint8Array(bufs.cls), bid = new Uint16Array(bufs.bid), veh = new Uint16Array(bufs.veh);
  const env = new Float32Array(bufs.env);
  const kind = new Uint8Array(bufs.kind), cellA = new Int32Array(bufs.cellA), zhit = new Float32Array(bufs.zhit), depth = new Float32Array(bufs.depth);
  const rgb = new Uint8Array(bufs.rgb);
  const [LE, LN, LZ] = P.L;
  const invCell = 1 / cell;
  const dc = dE * invCell, dr = -dN * invCell;
  const tDeltaC = dc !== 0 ? Math.abs(1 / dc) : Infinity, tDeltaR = dr !== 0 ? Math.abs(1 / dr) : Infinity;
  const sMaxZ = (zmax - zmin) / tanT;
  const WALL = 0.8; // marche minimale (m) pour parler de mur

  function cast(y0, y1) {
    for (let j = y0; j < y1; j++) {
      const sy = P.syT - (j + 0.5) / ppm;
      const t0 = (Cz + cosT * sy - zmax) / sinT;
      for (let i = 0; i < W; i++) {
        const sx = P.sxL + (i + 0.5) / ppm;
        const p = j * W + i;
        const Es = Cx + dN * sx + sinT * dE * sy + cosT * dE * t0;
        const Ns = Cy - dE * sx + sinT * dN * sy + cosT * dN * t0;
        const ce0 = (Es - e0) * invCell, re0 = (n1 - Ns) * invCell;
        let sa = 0, sb = sMaxZ;
        if (dc > 0) { sa = Math.max(sa, -ce0 / dc); sb = Math.min(sb, (cols - ce0) / dc); }
        else if (dc < 0) { sa = Math.max(sa, (cols - ce0) / dc); sb = Math.min(sb, -ce0 / dc); }
        else if (ce0 < 0 || ce0 >= cols) { kind[p] = 0; continue; }
        if (dr > 0) { sa = Math.max(sa, -re0 / dr); sb = Math.min(sb, (rows - re0) / dr); }
        else if (dr < 0) { sa = Math.max(sa, (rows - re0) / dr); sb = Math.min(sb, -re0 / dr); }
        else if (re0 < 0 || re0 >= rows) { kind[p] = 0; continue; }
        if (sa >= sb) { kind[p] = 0; continue; }
        const ce = ce0 + dc * sa, re = re0 + dr * sa;
        let c = Math.min(cols - 1, Math.max(0, Math.floor(ce))), r = Math.min(rows - 1, Math.max(0, Math.floor(re)));
        let tMaxC = dc !== 0 ? sa + (stepC > 0 ? c + 1 - ce : ce - c) / Math.abs(dc) : Infinity;
        let tMaxR = dr !== 0 ? sa + (stepR > 0 ? r + 1 - re : re - r) / Math.abs(dr) : Infinity;
        let sCur = sa, prevH = -1e9, axis = -1, hitKind = 0, hitIdx = 0, hitZ = 0, hitS = 0;
        for (let guard = 0; guard < 40000; guard++) {
          const idx = r * cols + c;
          const Hh = dsm[idx];
          const sNext = Math.min(tMaxC, tMaxR, sb);
          const zIn = zmax - sCur * tanT;
          if (zIn <= Hh) {
            hitIdx = idx; hitS = sCur;
            if (axis >= 0 && Hh - prevH > WALL) { hitKind = axis === 0 ? 2 : 3; hitZ = zIn; } else { hitKind = 1; hitZ = Hh; }
            break;
          }
          const zOut = zmax - sNext * tanT;
          if (zOut <= Hh) { hitKind = 1; hitIdx = idx; hitZ = Hh; hitS = (zmax - Hh) / tanT; break; }
          if (sNext >= sb) break;
          prevH = Hh;
          if (tMaxC < tMaxR) { c += stepC; sCur = tMaxC; tMaxC += tDeltaC; axis = 0; if (c < 0 || c >= cols) break; }
          else { r += stepR; sCur = tMaxR; tMaxR += tDeltaR; axis = 1; if (r < 0 || r >= rows) break; }
        }
        kind[p] = hitKind;
        if (hitKind) { cellA[p] = hitIdx; zhit[p] = hitZ; depth[p] = t0 + hitS / cosT; }
      }
    }
  }

  // ---------------------------------------------------------------------------------------------------
  const pick = (arr, h) => arr[h % arr.length];
  const bandLum = (v) => { const cuts = style.bandCuts, b = style.bands; return v < cuts[0] ? b[0] : v < cuts[1] ? b[1] : v < cuts[2] ? b[2] : b[3]; };
  const grad = (idx, k) => { // pente (dH/dE, dH/dN) par différence centrée sur ±k cellules
    const c = idx % cols, r = (idx / cols) | 0;
    const c0 = Math.max(0, c - k), c1 = Math.min(cols - 1, c + k), r0 = Math.max(0, r - k), r1 = Math.min(rows - 1, r + k);
    const gx = (dsm[r * cols + c1] - dsm[r * cols + c0]) / ((c1 - c0) * cell || 1);
    const gy = -(dsm[r1 * cols + c] - dsm[r0 * cols + c]) / ((r1 - r0) * cell || 1); // les rangées croissent vers le sud
    return [gx, gy];
  };
  const bg = style.paper;

  function shade(y0, y1) {
    for (let j = y0; j < y1; j++) {
      for (let i = 0; i < W; i++) {
        const p = j * W + i, o = p * 3;
        const k = kind[p];
        if (!k) { rgb[o] = bg[0]; rgb[o + 1] = bg[1]; rgb[o + 2] = bg[2]; continue; }
        const idx = cellA[p], z = zhit[p];
        const c = idx % cols, r = (idx / cols) | 0;
        if (P.clip) {
          const E = e0 + (c + 0.5) * cell, N = n1 - (r + 0.5) * cell;
          if (E < P.clip.eMin || E > P.clip.eMax || N < P.clip.nMin || N > P.clip.nMax) { rgb[o] = bg[0]; rgb[o + 1] = bg[1]; rgb[o + 2] = bg[2]; continue; }
        }
        const cl = cls[idx], b = bid[idx];
        if (cl === VOID) { rgb[o] = bg[0]; rgb[o + 1] = bg[1]; rgb[o + 2] = bg[2]; continue; }
        const wall = k !== 1 && cl !== C.CANOPY; // les flancs d'un houppier sont une surface douce, pas un mur
        let nE = 0, nN = 0, nZ = 1, slope = 0, prev = idx;
        if (!wall) {
          const [gx, gy] = grad(idx, cl === C.CANOPY ? 1 : 2);
          slope = Math.hypot(gx, gy);
          if (cl !== C.CANOPY && slope < style.flatSlope) { nE = 0; nN = 0; nZ = 1; }
          else { const l = Math.hypot(gx, gy, 1); nE = -gx / l; nN = -gy / l; nZ = 1 / l; }
        } else {
          // normale horizontale lissée sur ±3 cellules : un mur en diagonale n'alterne plus entre faces claires et sombres
          prev = k === 2 ? idx - stepC : idx - stepR * cols;
          const [gx, gy] = grad(idx, 3);
          const gl = Math.hypot(gx, gy);
          if (gl > 0.05) { nE = -gx / gl; nN = -gy / gl; nZ = 0; }
          else if (k === 2) { nE = -stepC; nN = 0; nZ = 0; }
          else { nE = 0; nN = stepR; nZ = 0; }
        }
        const ndl = Math.max(0, nE * LE + nN * LN + nZ * LZ);
        const shadowed = z < env[wall ? prev : idx] - 0.12;
        const lit = shadowed ? 0 : ndl;
        const amb = wall ? style.ambientWall : style.ambientTop;
        const lum = bandLum(amb + (1 - amb) * lit);
        const hh = hash2(c, r);
        const ground = dtm[idx];
        // ----- couleur de base ------
        let col;
        const bh = b ? hash2(b * 7919, 17) : 0;
        const vv = veh[idx];
        if (k !== 1 && z < ground - 0.1) {
          col = style.soil[Math.floor((ground - z) / 1.6) % style.soil.length]; // coupe du terrain (socle)
        } else if (wall && cls[prev] === VOID) {
          col = style.section || [142, 116, 102]; // coupe d'un batiment au bord du socle : plein, sans fenetres
        } else if (vv) {
          col = style.cars[hash2(vv, 3) % style.cars.length];
          if (!wall) col = col.map((v) => Math.min(255, v * 1.08 + 6));
        } else if (cl === C.BUILDING) {
          if (wall) {
            col = pick(style.walls, bh);
            const hag = z - ground; // hauteur au-dessus du sol
            const fl = Math.floor(hag / style.floorHeight), fr = (hag / style.floorHeight) % 1;
            const uCoord = (e0 + (c + 0.5) * cell) * -nN + (n1 - (r + 0.5) * cell) * nE; // abscisse le long du mur
            const bay = (uCoord / style.bay) % 1;
            if (style.windows && hag > 0.6) {
              const inWin = fr > 0.28 && fr < 0.72 && bay > 0.25 && bay < 0.75 && hag < 60;
              if (fl === 0) { if (fr > 0.0 && fr < 0.72 && bay > 0.12 && bay < 0.88) col = [112, 94, 86]; }
              else if (inWin) col = shadowed || lum < 0.7 ? [74, 86, 108] : [120, 150, 178];
            }
            col = col.map((v) => v * (0.80 + 0.20 * Math.min(1, hag / 5)));
          } else {
            const bi = blds[b - 1];
            const area = bi ? bi.area : 100;
            if (bi && bi.tile > 0.35) col = pick(style.roofTile, bh >>> 3);
            else if (area > 2500) col = style.roofMetal;
            else col = pick(style.roofFlat, bh >>> 5);
          }
        } else if (cl === C.CANOPY) {
          const n = hash2(c + ((z * 2) | 0), r - ((z * 2) | 0)) & 255; // varie aussi avec la hauteur : pas de rayures verticales
          col = style.canopy[n % 3];
          if (!shadowed && ndl > 0.85 && (n & 7) < 3) col = style.canopyHi;
          if ((n & 15) === 0) col = col.map((v) => v * 0.8);
          const crown = Math.min(1, Math.max(0, (z - ground) / 8));
          col = col.map((v) => v * (0.72 + 0.28 * crown)); // base du houppier plus sombre
        } else if (cl === C.ROAD) col = style.road;
        else if (cl === C.PED) col = style.ped;
        else if (cl === C.WATER) col = style.noise && (hh & 31) === 0 ? [140, 200, 224] : style.water;
        else if (cl === C.GRASS) col = style.noise && (hh & 7) === 0 ? [118, 170, 84] : style.grass;
        else if (cl === C.SPORT) col = style.sport;
        else if (cl === C.RAIL) col = style.rail;
        else if (cl === C.BRIDGE) col = style.bridge;
        else if (cl === C.PARKING) col = style.parking;
        else col = style.noise && ((c >> 2) + (r >> 2)) & 1 ? style.ground.map((v) => v - 5) : style.ground;
        let R = col[0] * lum, G = col[1] * lum, B = col[2] * lum;
        if (shadowed || (wall && lit === 0)) { R *= style.shadowTint[0]; G *= style.shadowTint[1]; B *= style.shadowTint[2]; }
        // ----- contours : silhouette de l'objet le plus proche -----
        const dp = depth[p];
        let edge = false;
        const th = style.silhouetteDepth;
        if (i + 1 < W && kind[p + 1] && depth[p + 1] - dp > th) edge = true;
        else if (i > 0 && kind[p - 1] && depth[p - 1] - dp > th) edge = true;
        else if (j + 1 < H && kind[p + W] && depth[p + W] - dp > th) edge = true;
        else if (j > 0 && kind[p - W] && depth[p - W] - dp > th) edge = true;
        if (edge) { const a = style.inkAlpha; R = R * (1 - a) + style.ink[0] * a; G = G * (1 - a) + style.ink[1] * a; B = B * (1 - a) + style.ink[2] * a; }
        rgb[o] = R > 255 ? 255 : R; rgb[o + 1] = G > 255 ? 255 : G; rgb[o + 2] = B > 255 ? 255 : B;
      }
    }
  }

  parentPort.on('message', (m) => {
    try {
      if (m.phase === 'cast') cast(m.y0, m.y1); else shade(m.y0, m.y1);
      parentPort.postMessage({ ok: 1 });
    } catch (e) { parentPort.postMessage({ err: String(e && e.stack || e) }); }
  });
}
