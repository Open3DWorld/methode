// Rendu isométrique par TUILES : chaque tuile de l'image pleine résolution est rendue seule (fenêtre de grille locale, lecture
// partielle des fichiers .f32/.u8/.u16), par lancer de rayons DDA dans le MNS LiDAR, ombres portées, contours, fenêtres, nuit.
// Sortie : <out>/raw_<style>.rgb (image pleine résolution, RGB brut) + (option) masques d'avant-plan PNG pour les véhicules.
// Usage : node tiles.mjs --data data-grand --out out/grand --style day [--ppm 2] [--heading 315] [--elev 30] [--workers 5]
//                        [--tile 512] [--masks tiles/fg] [--lamps lamps.json] [--only x0,y0,x1,y1]
// Style : styles/<style>.json fusionné sur DEFAULT_STYLE.
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { computeCamera } from './camera.mjs';
import { encodeMask } from './png.mjs';
import { C } from './classes.mjs';

const VOID = 255;
const DEFAULT_STYLE = {
  paper: [241, 234, 220], sun: '205,36',
  ambientTop: 0.50, ambientWall: 0.42, bands: [0.62, 0.78, 0.92, 1.0], bandCuts: [0.52, 0.70, 0.88],
  shadowTint: [0.86, 0.92, 1.06], tint: [1, 1, 1],
  ink: [44, 30, 40], inkAlpha: 0.9, silhouetteDepth: 1.9,
  ground: [206, 197, 182], ped: [230, 221, 200], road: [104, 108, 118], parking: [134, 134, 142], rail: [146, 138, 124],
  bridge: [176, 172, 164], water: [86, 160, 198], grass: [136, 184, 98], sport: [196, 112, 84],
  canopy: [[58, 124, 60], [78, 146, 70], [44, 102, 52]], canopyHi: [132, 184, 92],
  bark: [92, 80, 70],
  roofTile: [[212, 104, 72], [198, 92, 64], [220, 120, 84]],
  roofFlat: [[184, 178, 168], [160, 154, 148], [205, 200, 190]], roofMetal: [158, 168, 176],
  walls: [[236, 216, 170], [226, 200, 150], [240, 230, 204], [214, 180, 138], [230, 208, 196]],
  winDark: [74, 86, 108], winLight: [120, 150, 178], shopDark: [112, 94, 86],
  flatSlope: 0.09, floorHeight: 2.887, bay: 2.83, windows: true, noise: 0,
  cars: [[232, 232, 236], [40, 42, 50], [184, 188, 196], [196, 58, 54], [58, 96, 168], [110, 114, 122], [205, 184, 146], [63, 125, 82], [232, 232, 236], [40, 42, 50]],
  soil: [[168, 130, 94], [152, 118, 86], [136, 104, 78]], section: [142, 116, 102], slabDepth: 14,
  gain: 1, sat: 1, canopyGain: 1.2, canopySmooth: 0.5, canopyShadeMin: 0.68, useAlb: true, wallShadeMin: 0.55, windowMix: 0.0, monuments: true, floodGain: 0.68,
  night: false, litProb: { 'Résidentiel': 0.42, 'Commercial et services': 0.55, default: 0.28 }, shopLitProb: 0.8,
  litColors: [[255, 214, 120], [255, 196, 96], [255, 232, 170], [250, 186, 110], [255, 222, 150], [190, 220, 255]],
  lampColor: [255, 190, 105], lampGain: 0.9, lampRadius: 9, maskThreshold: 2.0,
};

function parseArgs() {
  const a = { data: 'data', out: 'out/tiles', style: 'day', ppm: 2, heading: 315, elev: 30, workers: 5, tile: 512, apron: 2 };
  const argv = process.argv.slice(2);
  for (let i = 0; i < argv.length; i += 2) a[argv[i].replace(/^--/, '')] = argv[i + 1];
  for (const k of ['ppm', 'heading', 'elev', 'workers', 'tile', 'apron']) a[k] = Number(a[k]);
  return a;
}
const hash2 = (x, y) => { let h = (Math.imul(x | 0, 374761393) + Math.imul(y | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };

// Motif de mur d'un monument : renvoie [kr, kg, kb] (facteurs de couleur). Le LiDAR à 0,5 m ne voit ni colonnes, ni arcades, ni ouvertures : on les peint,
// avec des proportions relevées sur des photos (research/monuments-ref/, research/colors-ref/photos/peyrou/).
// ty : hexpav | arch | arcade | church | colonnade | rock | blank ; arg : paramètre propre au type ; hag : hauteur au-dessus du sol local ; topH : hauteur du sommet de la colonne
// de cellules ; u : abscisse le long du mur (repère absolu) ; (nE,nN) : normale du mur ; bi : bâtiment (centre e,n, hauteur h) ; (cx,cy) : centre de la cellule (L93).
// Toutes les cotes verticales sont comptées depuis le SOMMET de la cellule (fromTop) : le même motif sort à la même altitude côté bassin et côté terrasse.
function monumentWall(ty, arg, hag, topH, fromTop, u, nE, nN, bi, cx, cy) {
  const h1 = (a, b) => (hash2(Math.floor(a), Math.floor(b)) % 1000) / 1000;
  const grain = (h1(u * 1.7, hag * 1.9) - 0.5) * 0.05;
  let k = 1, tr = 1, tg = 1, tb = 1;
  const tint = (a, b, c) => { tr = a; tg = b; tb = c; };
  if (ty === 'hexpav') {
    // pavillon hexagonal du château d'eau du Peyrou (1768) : soubassement à bossages, colonnade corinthienne à colonnes jumelées aux angles, arcade par face, entablement.
    const bear = (Math.atan2(nE, nN) * 57.29578 + 360) % 360;
    const f = Math.round((bear - arg) / 60), nb = (arg + 60 * f) * 0.0174533, nE2 = Math.sin(nb), nN2 = Math.cos(nb);
    const du = bi ? (cx - bi.e) * -nN2 + (cy - bi.n) * nE2 : u, ad = Math.abs(du), ft = fromTop;
    const FLOOR = 12.4;                                                        // sol de la colonnade, depuis le sommet
    if (ft < 0.7) k = 1.1;                                                     // dessus de la corniche
    else if (ft < 1.5) k = (Math.floor((du + 100) / 0.4) % 2) ? 1.04 : 0.84;   // denticules
    else if (ft < 3.0) k = ft > 2.6 ? 0.82 : 0.99;                             // frise et architrave, filet d'ombre
    else if (ft < 3.8) k = 0.62;                                               // ombre portée de la corniche (le débord ne se modélise pas dans un MNS)
    else if (ft < FLOOR) {
      if (ad >= 3.0 && ad <= 4.5) {                                            // colonne : fût clair, bords ombrés, chapiteau chargé, base plus sombre
        const q = (ad - 3.75) / 0.75;
        k = 1.14 - 0.42 * q * q;
        if (ft < 5.0) k = 1.0 + (h1(du * 5, ft * 5) - 0.5) * 0.28; else if (ft > FLOOR - 0.8) k *= 0.88;
      } else if (ad < 3.0) {                                                   // travée : arcade au sol de la colonnade, remplage clair autour
        const spr = FLOOR - 4.6, rad = 1.8;
        const inOpen = ft >= spr ? ad < rad : Math.hypot(ad, spr - ft) < rad;
        const inRing = ft >= spr ? ad < rad + 0.5 : Math.hypot(ad, spr - ft) < rad + 0.5;
        if (inOpen) { k = ft > FLOOR - 1.0 ? 0.42 : 0.17 + 0.16 * (ft - 6.0) / 6.4; tint(0.9, 0.82, 0.78); }
        else if (inRing) k = 1.02;
        else if (ft > 4.0 && ft < 5.4 && ad < 1.0 && Math.hypot(ad, ft - 4.7) < 0.9) k = 0.7;    // médaillon sculpté au-dessus de l'arc
        else k = 0.8;                                                          // mur de fond en retrait des colonnes : plus sombre, les colonnes ressortent
      } else k = 1.0;                                                          // pilastre d'angle
    } else {                                                                   // soubassement à bossages : assises de 0,85 m, joints décalés
      const row = Math.floor((ft - FLOOR) / 0.85), fr = ((ft - FLOOR) / 0.85) - row;
      const x = du + (row % 2) * 0.9, jx = (((x % 1.8) + 1.8) % 1.8) < 0.11;
      k = 0.93; if (fr < 0.12 || jx) k = 0.78;
      tint(1.0, 0.96, 0.88);
    }
    if (ft > topH - 0.7) k *= 0.8;                                             // pied de mur : humidité
  } else if (ty === 'rock') {                                                  // îlot de rocaille et murs de soutènement de la terrasse : blocs irréguliers, mousse en bas
    const n1 = h1(u * 0.8, hag * 0.9), n2 = h1(u * 2.3 + 7, hag * 2.6 + 3);
    k = 0.62 + 0.5 * n1 + 0.16 * (n2 - 0.5);
    if (n1 > 0.78 && hag < 6) tint(0.78, 0.96, 0.7);
  } else if (ty === 'arch') {                                                  // arc de triomphe du Peyrou (1691) : arche unique, bossages, frise à denticules, attique doré
    const bear = (Math.atan2(nE, nN) * 57.29578 + 360) % 360;
    let d = ((bear - arg) % 180 + 180) % 180; d = Math.min(d, 180 - d);
    const T = Math.max(topH, 8);
    if (d < 28 && bi) {
      const du = bi ? (cx - bi.e) * -nN + (cy - bi.n) * nE : u, ad = Math.abs(du), ft = fromTop;
      const hw = 0.15 * T, crown = 0.46 * T, spr = crown + hw;                 // demi-largeur d'arche ≈ 15 % de la hauteur ; clé à 54 % de la hauteur
      if (ft < 0.23 * T) { k = ft < 0.5 ? 1.08 : 1.0; tint(1.04, 0.95, 0.78); }                       // attique à inscription : pierre dorée
      else if (ft < 0.37 * T) k = ft < 0.23 * T + 0.5 ? 0.62 : ((Math.floor((du + 100) / 0.45) % 2) ? 1.03 : 0.86);   // corniche et frise
      else {
        const inOpen = ft >= spr ? ad < hw : Math.hypot(ad, spr - ft) < hw, inRing = ft >= spr ? ad < hw + 0.6 : Math.hypot(ad, spr - ft) < hw + 0.6;
        if (inOpen) { k = 0.14 + 0.1 * Math.min(1, (T - ft) / T); tint(0.9, 0.85, 0.8); }
        else if (inRing) k = 1.08;
        else if (ad > 0.19 * T && ad < 0.4 * T && ft > 0.44 * T && ft < 0.78 * T) { k = 0.94; tint(1.0, 0.88, 0.68); }   // panneaux sculptés, pierre ocre
        else { const row = Math.floor(ft / 0.55), x = du + (row % 2) * 0.55; k = (ft / 0.55 - row < 0.14 || (((x % 1.1) + 1.1) % 1.1) < 0.08) ? 0.84 : 1.01; }   // bossages
      }
      if (ft > topH - 0.8) k *= 0.85;
    } else { if (hag < 0.9) k = 0.9; else if (fromTop < 0.9) k = 1.06; }
  } else if (ty === 'colonnade') {                                             // (ancien motif, conservé) pavillon à colonnes
    const sp = 2.4, cw = 1.0, x = (u / sp - Math.floor(u / sp)) * sp;
    if (hag < 1.3) k = 0.88; else if (fromTop < 1.0) k = 1.07; else if (fromTop < 1.7) k = 0.72;
    else if (x < cw) k = 1.08 - 0.34 * (x / cw); else k = 0.6;
  } else if (ty === 'arcade') {                                                // aqueduc : deux étages d'arcades (un seul quand il est bas)
    const open = (P, pier, h0, h1_, spr) => {
      if (hag < h0 || hag > h1_) return false;
      const half = (P - pier) / 2, dx = Math.abs((((u % P) + P) % P) - P / 2);
      if (dx > half) return false;
      return hag <= spr || Math.hypot(dx, hag - spr) < half;
    };
    let isOpen = false, band = false;
    if (topH > 13) {
      const hL = topH * 0.56, hU0 = topH * 0.64, hU1 = topH * 0.9;
      isOpen = open(6.4, 1.8, 0, hL, hL - 2.3) || open(3.2, 1.0, hU0, hU1, hU1 - 1.1);
      band = (hag >= hL && hag < hU0) || fromTop < topH * 0.07;
    } else { const hL = topH * 0.8; isOpen = open(5.0, 1.4, 0, hL, hL - 1.8); band = fromTop < topH * 0.12; }
    k = isOpen ? 0.3 + 0.18 * Math.min(1, hag / topH) : band ? 1.05 : 0.98;
    if (isOpen) tint(0.88, 0.84, 0.84);
  } else if (ty === 'church') {                                                // nef : travées avec contreforts et baies étroites
    const P = 5.2, x = ((u % P) + P) % P;
    if (hag < 1.0) k = 0.9;
    else if (hag > 3.2 && hag < Math.min(topH - 2.2, 9.5) && Math.abs(x - P / 2) < 0.55 && !(hag > Math.min(topH - 2.2, 9.5) - 1 && Math.abs(x - P / 2) > 0.3)) k = 0.36;
    else if (x < 0.35 || x > P - 0.35) k = 1.06; else if (fromTop < 0.9) k = 1.06;
  } else {                                                                     // blank : pierre pleine, assises, soubassement, corniche
    k = 1 + (Math.floor(hag / 0.6) % 2 ? 0.012 : -0.012);
    if (hag < 0.9) k *= 0.88; else if (fromTop < 0.9) k *= 1.06;
  }
  const g = 1 + grain;
  return [k * tr * g, k * tg * g, k * tb * g];
}

if (isMainThread) await main(); else workerMain();

// ======================================================================================================================
async function main() {
  const A = parseArgs();
  const dataDir = path.resolve(A.data), outDir = path.resolve(A.out);
  const here = path.dirname(fileURLToPath(import.meta.url));
  const styleFile = fs.existsSync(path.resolve(A.style)) ? path.resolve(A.style) : path.join(here, '..', 'styles', A.style + '.json');
  const style = { ...DEFAULT_STYLE, ...(fs.existsSync(styleFile) ? JSON.parse(fs.readFileSync(styleFile, 'utf8')) : {}) };
  const styleName = path.basename(styleFile, '.json');
  const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8'));
  const blds = JSON.parse(fs.readFileSync(path.join(dataDir, 'buildings.json'), 'utf8'));
  const wallsFile = path.join(dataDir, 'walls.json');
  const wallsJson = fs.existsSync(wallsFile) && fs.existsSync(path.join(dataDir, 'alb.rgb')) ? JSON.parse(fs.readFileSync(wallsFile, 'utf8')) : null;
  const wallCol = wallsJson ? wallsJson.wall : null, wallProf = wallsJson && style.monuments !== false ? wallsJson.prof || null : null, wallTop = wallsJson ? wallsJson.top || null : null;
  let roofCol = null;                                                       // mode pixel : couleur médiane de toit par bâtiment (colors.json) + palette fixe
  if (style.pixel) {
    const cf = path.join(dataDir, 'colors.json');
    if (fs.existsSync(cf)) roofCol = JSON.parse(fs.readFileSync(cf, 'utf8')).roof || null;
    if (style.paletteFile) { const pf = path.join(here, '..', 'styles', style.paletteFile); if (fs.existsSync(pf)) style.palette = JSON.parse(fs.readFileSync(pf, 'utf8')); }
    console.log(`mode pixel : toits par bâtiment ${roofCol ? 'oui' : 'non'}, palette ${style.palette ? style.palette.length + ' couleurs' : 'aucune (rendu non quantifié)'}`);
  }
  console.log(wallCol ? 'albédo et façades mesurés : alb.rgb + walls.json' : 'ATTENTION : pas d\'alb.rgb / walls.json : couleurs de repli (palette)');
  const cam = computeCamera(dataDir, { heading: A.heading, elev: A.elev, ppm: A.ppm, slabDepth: style.slabDepth });
  const W = cam.width, H = cam.height, T = A.tile;
  const cols = Math.ceil(W / T), rows = Math.ceil(H / T);
  const maxZ = Math.max(0, Math.ceil(Math.log2(Math.max(W, H) / T)));
  let lamps = null;
  if (A.lamps && style.night) { const l = JSON.parse(fs.readFileSync(path.resolve(A.lamps), 'utf8')); lamps = new Float32Array(l.length * 2); l.forEach((p, i) => { lamps[i * 2] = p[0]; lamps[i * 2 + 1] = p[1]; }); }
  const t0 = Date.now();
  console.log(`style ${styleName} : image ${W}x${H} px (${(W * H / 1e6).toFixed(1)} Mpx), ${cols}x${rows} tuiles de ${T}, maxZoom ${maxZ}, ${A.workers} workers${lamps ? ', ' + lamps.length / 2 + ' lampadaires' : ''}`);

  fs.mkdirSync(outDir, { recursive: true });
  // --crop x,y,w,h (pixels de l'image pleine résolution) : n'écrit qu'une région, dans un fichier brut de w x h pixels (vues héros, affiches, vignettes)
  let cropX = 0, cropY = 0, rawW = W, rawH = H;
  if (A.crop) [cropX, cropY, rawW, rawH] = A.crop.split(',').map(Number);
  const rawFile = path.join(outDir, `raw_${styleName}${A.crop ? '_crop' : ''}.rgb`);
  { // fond papier partout (les tuiles vides ne sont pas réécrites)
    const fd = fs.openSync(rawFile, 'w'); const row = Buffer.alloc(rawW * 3 * 64); for (let i = 0; i < row.length; i += 3) { row[i] = style.paper[0]; row[i + 1] = style.paper[1]; row[i + 2] = style.paper[2]; }
    for (let y = 0; y < rawH; y += 64) fs.writeSync(fd, row, 0, Math.min(64, rawH - y) * rawW * 3, y * rawW * 3);
    fs.closeSync(fd);
  }
  const maskDir = A.masks ? path.resolve(A.masks) : null;
  if (maskDir) fs.mkdirSync(path.join(maskDir, String(maxZ)), { recursive: true });
  fs.writeFileSync(path.join(outDir, 'camera.json'), JSON.stringify({ ...cam, W, H, maxZ, tile: T, style: styleName }, null, 1));

  const jobs = [];
  let [ox0, oy0, ox1, oy1] = [0, 0, cols - 1, rows - 1];
  if (A.only) [ox0, oy0, ox1, oy1] = A.only.split(',').map(Number);
  if (A.crop) [ox0, oy0, ox1, oy1] = [Math.floor(cropX / T), Math.floor(cropY / T), Math.floor((cropX + rawW - 1) / T), Math.floor((cropY + rawH - 1) / T)];
  for (let ty = oy0; ty <= Math.min(oy1, rows - 1); ty++) for (let tx = ox0; tx <= Math.min(ox1, cols - 1); tx++) jobs.push({ tx, ty });
  const info = { drawn: 0, empty: 0, masks: [] };
  const self = fileURLToPath(import.meta.url);
  const workers = [];
  for (let i = 0; i < A.workers; i++) workers.push(new Worker(self, { workerData: { A, dataDir, meta, cam, style, blds, wallCol, wallProf, wallTop, roofCol, lamps, rawFile, W, H, T, maskDir, maxZ, cropX, cropY, rawW, rawH } }));
  await new Promise((resolve, reject) => {
    let next = 0, done = 0, lastLog = Date.now();
    const feed = (w) => { if (next < jobs.length) w.postMessage(jobs[next++]); };
    for (const w of workers) {
      w.on('message', (m) => {
        if (m.err) return reject(new Error(m.err));
        if (m.empty) info.empty++; else info.drawn++;
        if (m.mask) info.masks.push(`${m.tx}_${m.ty}`);
        done++;
        if (Date.now() - lastLog > 15000 || done === jobs.length) { lastLog = Date.now(); console.log(`[${((Date.now() - t0) / 1000).toFixed(0)} s] ${done}/${jobs.length} tuiles (${info.drawn} dessinées, ${info.empty} vides)`); }
        if (done === jobs.length) resolve(); else feed(w);
      });
      w.on('error', reject);
      feed(w);
    }
  });
  for (const w of workers) w.terminate();
  if (maskDir) fs.writeFileSync(path.join(maskDir, 'index.json'), JSON.stringify({ zoom: maxZ, threshold: style.maskThreshold, tiles: info.masks.sort() }));
  console.log(`terminé en ${((Date.now() - t0) / 1000).toFixed(0)} s : ${rawFile}${maskDir ? `, ${info.masks.length} tuiles de masque` : ''}`);
}

// ======================================================================================================================
function workerMain() {
  const { A, dataDir, meta, cam, style, blds, wallCol, wallProf, wallTop, roofCol, lamps, rawFile, W, H, T, maskDir, maxZ, cropX, cropY, rawW, rawH } = workerData;
  const { cols: gCols, rows: gRows, cell, e0: gE0, n1: gN1, window: win } = meta;
  const ppm = cam.ppm, { dE, dN, sinT, cosT, tanT } = cam;
  const apron = A.apron;
  const [sunAz, sunEl] = style.sun.split(',').map((x) => (Number(x) * Math.PI) / 180);
  const L = [Math.sin(sunAz) * Math.cos(sunEl), Math.cos(sunAz) * Math.cos(sunEl), Math.sin(sunEl)];
  const fd = {};
  for (const [k, f] of [['dsm', A.dsm || 'dsm.f32'], ['dtm', 'dtm.f32'], ['cls', 'cls.u8'], ['bid', 'bid.u16'], ['veh', 'veh.u8']]) fd[k] = fs.openSync(path.join(dataDir, f), 'r');
  if (wallCol) fd.alb = fs.openSync(path.join(dataDir, 'alb.rgb'), 'r');
  const fdRaw = fs.openSync(rawFile, 'r+');
  const stepC = dE > 0 ? 1 : -1, stepR = -dN > 0 ? 1 : -1;
  const WALL = 0.8, invCell = 1 / cell;
  const bg = style.paper;

  // tampons réutilisables (capacité croissante)
  let cap = 0, dsm, dtm, cls, bid, veh, env, light, tmpA, tmpB, alb, albL, zb, trunk, curGw = 0, curGh = 0;
  const PX = !!style.pixel;                  // rendu « pixel » : aplats, 3 tons, contours sélectifs, palette fixe (tout est derrière ce seul interrupteur)
  const crownsOn = A.crowns !== '0';   // houppiers creux : dessous en ellipsoïde + tronc (voir buildCrowns) ; --crowns 0 = ancien rendu (colonne pleine jusqu'au sol)
  const ensure = (n) => {
    if (n <= cap) return;
    cap = Math.ceil(n * 1.15);
    dsm = new Float32Array(cap); dtm = new Float32Array(cap); env = new Float32Array(cap); tmpA = new Float32Array(cap); tmpB = new Float32Array(cap);
    cls = new Uint8Array(cap); veh = new Uint8Array(cap); light = new Uint8Array(cap); bid = new Uint16Array(cap); alb = new Uint8Array(cap * 3);
    zb = new Float32Array(cap); trunk = new Uint8Array(cap); albL = new Uint8Array(cap * 3);
  };
  const readGrid = (f, arr, bytes, c0, r0, gw, gh) => {
    const u8 = new Uint8Array(arr.buffer, arr.byteOffset, gw * gh * bytes);
    for (let r = 0; r < gh; r++) fs.readSync(fd[f], u8, r * gw * bytes, gw * bytes, ((r0 + r) * gCols + c0) * bytes);
  };
  let pcap = 0, kind, cellA, zhit, depth, rgb, maskPx;
  const ensurePx = (n) => {
    if (n <= pcap) return;
    pcap = n; kind = new Uint8Array(n); cellA = new Int32Array(n); zhit = new Float32Array(n); depth = new Float32Array(n); rgb = new Uint8Array(n * 3); maskPx = new Uint8Array(n);
  };

  const pick = (arr, h) => arr[h % arr.length];
  // étalonnage « pixel art » par type de surface (roof / wall / ground) : saturation et valeur en HSV (les couleurs mesurées sur l'orthophoto sont délavées par la brume)
  function pxGrade(c, kind) {
    const g = style.pxGrade && style.pxGrade[kind]; if (!g) return c;
    const r = c[0] / 255, gg = c[1] / 255, b = c[2] / 255, mx = Math.max(r, gg, b), mn = Math.min(r, gg, b), d = mx - mn;
    let h = 0; if (d > 0) { if (mx === r) h = ((gg - b) / d) % 6; else if (mx === gg) h = (b - r) / d + 2; else h = (r - gg) / d + 4; h *= 60; if (h < 0) h += 360; }
    let sat = mx === 0 ? 0 : d / mx, v = mx;
    sat = Math.min(1, Math.max(0, sat * (g.s ?? 1) + (g.s0 ?? 0))); v = Math.min(1, Math.max(0, v * (g.v ?? 1) + (g.v0 ?? 0)));
    if (g.h) h = (h + g.h + 360) % 360;
    const C_ = v * sat, X = C_ * (1 - Math.abs(((h / 60) % 2) - 1)), m = v - C_;
    const [r1, g1, b1] = h < 60 ? [C_, X, 0] : h < 120 ? [X, C_, 0] : h < 180 ? [0, C_, X] : h < 240 ? [0, X, C_] : h < 300 ? [X, 0, C_] : [C_, 0, X];
    return [(r1 + m) * 255, (g1 + m) * 255, (b1 + m) * 255];
  }
  // palette fixe → table de correspondance 32x32x32 (5 bits par canal, distance « redmean »)
  let pxPal = null, pxLut = null;
  if (PX && style.palette && style.palette.length) {
    pxPal = new Uint8Array(style.palette.length * 3); style.palette.forEach((c_, q) => { pxPal[q * 3] = c_[0]; pxPal[q * 3 + 1] = c_[1]; pxPal[q * 3 + 2] = c_[2]; });
    pxLut = new Uint8Array(32768);
    for (let r_ = 0; r_ < 32; r_++) for (let g_ = 0; g_ < 32; g_++) for (let b_ = 0; b_ < 32; b_++) {
      const R0 = r_ * 8 + 4, G0 = g_ * 8 + 4, B0 = b_ * 8 + 4; let best = 0, bd = 1e18;
      for (let q = 0; q < style.palette.length; q++) { const pr = pxPal[q * 3], pg = pxPal[q * 3 + 1], pb = pxPal[q * 3 + 2], rm = (R0 + pr) / 2, dr = R0 - pr, dg = G0 - pg, db = B0 - pb, d = (2 + rm / 256) * dr * dr + 4 * dg * dg + (2 + (255 - rm) / 256) * db * db; if (d < bd) { bd = d; best = q; } }
      pxLut[(r_ << 10) | (g_ << 5) | b_] = best;
    }
  }
  const GROUNDISH = new Set([C.GROUND, C.ROAD, C.PED, C.PARKING, C.GRASS, C.SPORT, C.RAIL, C.WATER, C.BRIDGE]);
  // toits nettoyés : médiane 5x5 du MNS restreinte aux cellules du MÊME bâtiment (efface cheminées, lucarnes fondues et bruit LiDAR, garde faîtages et rives)
  const med25 = new Float32Array(25);
  function pxSmoothRoofs(gw, gh, n) {
    const R_ = style.pxRoofR ?? 2; tmpA.set(dsm.subarray(0, n));
    for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
      const i = r * gw + c, b_ = bid[i]; if (!b_ || cls[i] !== C.BUILDING) continue;
      let m = 0;
      for (let dr = -R_; dr <= R_; dr++) { const rr = r + dr; if (rr < 0 || rr >= gh) continue; for (let dc = -R_; dc <= R_; dc++) { const cc = c + dc; if (cc < 0 || cc >= gw) continue; const q = rr * gw + cc; if (bid[q] !== b_) continue; const v = tmpA[q]; let a = m++; while (a > 0 && med25[a - 1] > v) { med25[a] = med25[a - 1]; a--; } med25[a] = v; } }
      if (m >= 5) dsm[i] = med25[m >> 1];
    }
  }
  // couleur plate de chaque toit = moyenne des cellules les plus claires du bâtiment (l'albédo porte déjà le recalage des tuiles), repli : colors.json
  let bcolCap = 0, bcol = null;
  function pxBuildingColors(gw, gh, n) {
    let maxB = 0; for (let i = 0; i < n; i++) if (bid[i] > maxB) maxB = bid[i];
    if (maxB + 1 > bcolCap) { bcolCap = maxB + 1; bcol = new Float32Array(bcolCap * 5); }
    bcol.fill(0, 0, (maxB + 1) * 5);                         // [somme lum, nb, r, g, b] puis [seuil, ...]
    for (let i = 0; i < n; i++) { const b_ = bid[i]; if (!b_ || cls[i] !== C.BUILDING) continue; bcol[b_ * 5] += 0.299 * alb[i * 3] + 0.587 * alb[i * 3 + 1] + 0.114 * alb[i * 3 + 2]; bcol[b_ * 5 + 1]++; }
    for (let b_ = 1; b_ <= maxB; b_++) if (bcol[b_ * 5 + 1] > 0) bcol[b_ * 5] /= bcol[b_ * 5 + 1]; // moyenne de luminance
    const cnt = new Uint32Array(maxB + 1);
    for (let i = 0; i < n; i++) { const b_ = bid[i]; if (!b_ || cls[i] !== C.BUILDING) continue; const lum_ = 0.299 * alb[i * 3] + 0.587 * alb[i * 3 + 1] + 0.114 * alb[i * 3 + 2]; if (lum_ < bcol[b_ * 5] * 0.97) continue; bcol[b_ * 5 + 2] += alb[i * 3]; bcol[b_ * 5 + 3] += alb[i * 3 + 1]; bcol[b_ * 5 + 4] += alb[i * 3 + 2]; cnt[b_]++; }
    for (let b_ = 1; b_ <= maxB; b_++) if (cnt[b_] > 0) { bcol[b_ * 5 + 2] /= cnt[b_]; bcol[b_ * 5 + 3] /= cnt[b_]; bcol[b_ * 5 + 4] /= cnt[b_]; } else bcol[b_ * 5 + 1] = 0;
  }
  // albédo du sol lissé (5x5 cellules de MÊME classe, sans les voitures garées) : retire le bruit de l'orthophoto, garde la teinte locale
  function pxLowpass(gw, gh) {
    const R_ = 2;
    for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
      const i = r * gw + c, cl_ = cls[i];
      if (!GROUNDISH.has(cl_) || (veh[i] >= 1 && veh[i] <= 10)) { albL[i * 3] = alb[i * 3]; albL[i * 3 + 1] = alb[i * 3 + 1]; albL[i * 3 + 2] = alb[i * 3 + 2]; continue; }
      let sr = 0, sg = 0, sb = 0, sn = 0;
      for (let dr = -R_; dr <= R_; dr++) { const rr = r + dr; if (rr < 0 || rr >= gh) continue; for (let dc = -R_; dc <= R_; dc++) { const cc = c + dc; if (cc < 0 || cc >= gw) continue; const q = rr * gw + cc; if (cls[q] !== cl_ || (veh[q] >= 1 && veh[q] <= 10)) continue; sr += alb[q * 3]; sg += alb[q * 3 + 1]; sb += alb[q * 3 + 2]; sn++; } }
      albL[i * 3] = sr / sn; albL[i * 3 + 1] = sg / sn; albL[i * 3 + 2] = sb / sn;
    }
  }
  const bandLum = (v) => { const c = style.bandCuts, b = style.bands; return v < c[0] ? b[0] : v < c[1] ? b[1] : v < c[2] ? b[2] : b[3]; };

  // ---- houppiers creux ---------------------------------------------------------------------------------------------------
  // Le MNS ne donne que le DESSUS du feuillage ; le lancer de rayons le prolongeait en colonne pleine jusqu'au sol (un arbre = une boule verte posée
  // par terre, sans tronc). Ici : pour chaque cellule de houppier (hauteur >= 3,5 m), un DESSOUS est déduit du dessus par symétrie autour de
  // l'équateur de la couronne (ellipsoïde) : zEq = milieu entre le haut du tronc et le sommet de l'arbre (sommet = maximum du MNS à ≤ 6 m) ;
  // épaisseur = 2 x (dessus - zEq), au moins 1,5 m, jamais sous le haut du tronc (30 % de la hauteur, 1,6 à 5 m). Un tronc d'une cellule est placé
  // au sommet de chaque arbre. zb[i] = altitude du dessous (-1e9 : pas de creux) ; trunk[i] = 1 : cellule de tronc.
  function buildCrowns(n, gw, gh) {
    zb.fill(-1e9, 0, n); trunk.fill(0, 0, n);
    const B = 4, bw = Math.ceil(gw / B), bh = Math.ceil(gh / B), nb = bw * bh, RB = 3, MINH = 3.5, RS = 2;
    const bMax = new Float32Array(nb).fill(-1e9), bIdx = new Int32Array(nb).fill(-1);
    let any = false;
    for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
      const i = r * gw + c; if (cls[i] !== C.CANOPY) continue;
      if (dsm[i] - dtm[i] < MINH) continue;
      const q = ((r / B) | 0) * bw + ((c / B) | 0);
      if (dsm[i] > bMax[q]) { bMax[q] = dsm[i]; bIdx[q] = i; any = true; }
    }
    if (!any) return;
    const t1 = new Float32Array(nb), t2 = new Float32Array(nb);
    for (let r = 0; r < bh; r++) for (let c = 0; c < bw; c++) { let v = -1e9; for (let d = -RB; d <= RB; d++) { const x = bMax[r * bw + Math.min(bw - 1, Math.max(0, c + d))]; if (x > v) v = x; } t1[r * bw + c] = v; }
    for (let r = 0; r < bh; r++) for (let c = 0; c < bw; c++) { let v = -1e9; for (let d = -RB; d <= RB; d++) { const x = t1[Math.min(bh - 1, Math.max(0, r + d)) * bw + c]; if (x > v) v = x; } t2[r * bw + c] = v; }
    // passe 1 : épaisseur brute de la couronne (tmpA) et hauteur du tronc (tmpB) ; zb = 1e8 marque les cellules concernées
    for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
      const i = r * gw + c; if (cls[i] !== C.CANOPY) continue;
      const g = dtm[i], top = dsm[i], h = top - g; if (h < MINH) continue;
      const apexTop = t2[((r / B) | 0) * bw + ((c / B) | 0)], apexAG = Math.max(h, apexTop - g);
      const tH = Math.min(6.5, Math.max(2.0, 0.42 * apexAG)), zEq = g + tH + 0.5 * (apexAG - tH);
      tmpA[i] = Math.max(1.5, 2 * (top - zEq)); tmpB[i] = tH; zb[i] = 1e8;
    }
    // passe 2 : l'épaisseur est lissée (moyenne 5x5 sur les cellules concernées) pour des dessous en dôme, sans dentelure ; puis dessous = dessus - épaisseur
    for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
      const i = r * gw + c; if (zb[i] < 1e7) continue;
      let sum = 0, cnt = 0;
      for (let dr = -RS; dr <= RS; dr++) { const rr = r + dr; if (rr < 0 || rr >= gh) continue; for (let dc = -RS; dc <= RS; dc++) { const cc = c + dc; if (cc < 0 || cc >= gw) continue; const q = rr * gw + cc; if (zb[q] > 1e7) { sum += tmpA[q]; cnt++; } } }
      env[i] = sum / cnt;
    }
    // dessus lissé (5x5) : le bord bas ne suit pas le bruit du feuillage (sinon des traînées verticales sous la couronne)
    for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
      const i = r * gw + c; if (zb[i] < 1e7) continue;
      let sum = 0, cnt = 0;
      for (let dr = -RS; dr <= RS; dr++) { const rr = r + dr; if (rr < 0 || rr >= gh) continue; for (let dc = -RS; dc <= RS; dc++) { const cc = c + dc; if (cc < 0 || cc >= gw) continue; const q = rr * gw + cc; if (zb[q] > 1e7) { sum += dsm[q]; cnt++; } } }
      tmpA[i] = sum / cnt;                       // tmpA ne sert plus (épaisseur déjà lissée dans env)
    }
    for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
      const i = r * gw + c; if (zb[i] < 1e7) continue;
      const g = dtm[i], top = dsm[i];
      let bottom = Math.max(g + tmpB[i], Math.min(top, tmpA[i]) - env[i]);
      if (bottom > top - 0.5) bottom = top - 0.5;
      zb[i] = bottom;
    }
    for (let q = 0; q < nb; q++) {
      const i = bIdx[q]; if (i < 0 || bMax[q] < t2[q] - 0.01 || zb[i] < -1e8) continue;
      const big = bMax[q] - dtm[i] >= 18 ? 3 : bMax[q] - dtm[i] >= 9 ? 2 : 1, c0t = (i % gw) - (big === 3 ? 1 : 0), r0t = ((i / gw) | 0) - (big === 3 ? 1 : 0);
      for (let dr = 0; dr < big; dr++) for (let dc = 0; dc < big; dc++) { const cc = c0t + dc, rr = r0t + dr; if (cc < 0 || rr < 0 || cc >= gw || rr >= gh) continue; const j = rr * gw + cc; if (zb[j] > -1e8 && cls[j] === C.CANOPY) trunk[j] = 1; }
    }
  }

  // couleur du sol sous un arbre : celle du sol voisin (l'orthophoto montre le feuillage, pas le sol), un peu assombrie
  const GROUND_OK = new Set([C.GROUND, C.ROAD, C.GRASS, C.PED, C.PARKING, C.SPORT, C.RAIL]);
  function groundUnder(idx) {
    const gw0 = curGw, gh0 = curGh, c0_ = idx % gw0, r0_ = (idx / gw0) | 0;
    for (let rad = 1; rad <= 9; rad++) {
      let sr = 0, sg = 0, sb = 0, sn = 0;
      for (let dr = -rad; dr <= rad; dr++) for (let dc = -rad; dc <= rad; dc++) {
        if (Math.max(Math.abs(dr), Math.abs(dc)) !== rad) continue;
        const cc = c0_ + dc, rr = r0_ + dr; if (cc < 0 || rr < 0 || cc >= gw0 || rr >= gh0) continue;
        const q = rr * gw0 + cc; if (!GROUND_OK.has(cls[q]) || zb[q] > -1e8) continue;
        sr += alb[q * 3]; sg += alb[q * 3 + 1]; sb += alb[q * 3 + 2]; sn++;
      }
      if (sn >= 2) return [sr / sn * 0.55 + 30, sg / sn * 0.52 + 27, sb / sn * 0.44 + 18];
    }
    return [96, 88, 70];
  }

  function renderTile(tx, ty) {
    const tw = Math.min(T, W - tx * T), th = Math.min(T, H - ty * T);
    const X0 = tx * T - apron, Y0 = ty * T - apron, w = tw + 2 * apron, h = th + 2 * apron;
    const sxA = cam.sxL + X0 / ppm, sxB = cam.sxL + (X0 + w) / ppm, syA = cam.syT - Y0 / ppm, syB = cam.syT - (Y0 + h) / ppm;
    // emprise au sol de la tuile (rayons de la zone d'altitude [zmin, zmax])
    let eMin = 1e18, eMax = -1e18, nMin = 1e18, nMax = -1e18;
    for (const sx of [sxA, sxB]) for (const sy of [syA, syB]) for (const Z of [cam.zmin, cam.zmax]) {
      const t = (cam.Cz + cosT * sy - Z) / sinT;
      const E = cam.Cx + dN * sx + sinT * dE * sy + cosT * dE * t, N = cam.Cy - dE * sx + sinT * dN * sy + cosT * dN * t;
      if (E < eMin) eMin = E; if (E > eMax) eMax = E; if (N < nMin) nMin = N; if (N > nMax) nMax = N;
    }
    if (eMax < win.eMin - 5 || eMin > win.eMax + 5 || nMax < win.nMin - 5 || nMin > win.nMax + 5) return { empty: true };
    const margin = style.night ? 20 : 170;
    const c0 = Math.max(0, Math.floor((eMin - margin - gE0) / cell)), c1 = Math.min(gCols, Math.ceil((eMax + margin - gE0) / cell));
    const r0 = Math.max(0, Math.floor((gN1 - (nMax + margin)) / cell)), r1 = Math.min(gRows, Math.ceil((gN1 - (nMin - margin)) / cell));
    const gw = c1 - c0, gh = r1 - r0;
    curGw = gw; curGh = gh;
    if (gw <= 4 || gh <= 4) return { empty: true };
    const n = gw * gh;
    ensure(n);
    const e0 = gE0 + c0 * cell, n1 = gN1 - r0 * cell;
    readGrid('dsm', dsm, 4, c0, r0, gw, gh); readGrid('dtm', dtm, 4, c0, r0, gw, gh);
    readGrid('cls', cls, 1, c0, r0, gw, gh); readGrid('bid', bid, 2, c0, r0, gw, gh); readGrid('veh', veh, 1, c0, r0, gw, gh);
    if (wallCol) readGrid('alb', alb, 3, c0, r0, gw, gh);
    if (PX && wallCol) { pxLowpass(gw, gh); pxBuildingColors(gw, gh, n); }

    // --- préparation de la grille locale --------------------------------------------------------------------------
    for (let i = 0; i < n; i++) if (veh[i] === 250) dsm[i] = dtm[i]; // voitures en circulation / trams figés : on aplatit
    { // médiane 3x3 conditionnelle (zones localement planes seulement)
      const w9 = new Float32Array(9);
      tmpA.set(dsm.subarray(0, n));
      for (let r = 1; r < gh - 1; r++) for (let c = 1; c < gw - 1; c++) {
        const i = r * gw + c; let mn = 1e9, mx = -1e9, k = 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const v = tmpA[i + dr * gw + dc]; w9[k++] = v; if (v < mn) mn = v; if (v > mx) mx = v; }
        if (mx - mn < 0.8) { for (let a = 1; a < 9; a++) { const v = w9[a]; let b = a - 1; while (b >= 0 && w9[b] > v) { w9[b + 1] = w9[b]; b--; } w9[b + 1] = v; } dsm[i] = w9[4]; }
      }
    }
    for (let i = 0; i < n; i++) if (cls[i] === C.WATER) dsm[i] = dtm[i];
    if (PX && (style.pxRoofR ?? 2) > 0) pxSmoothRoofs(gw, gh, n);
    if (crownsOn) buildCrowns(n, gw, gh); else zb.fill(-1e9, 0, n);
    // socle : hors de la fenêtre affichée, le sol tombe au plancher (coupe du terrain)
    const floorZ = cam.zmin + 1;
    {
      const cLo = Math.ceil((win.eMin - e0) / cell), cHi = Math.floor((win.eMax - e0) / cell), rLo = Math.ceil((n1 - win.nMax) / cell), rHi = Math.floor((n1 - win.nMin) / cell);
      for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) {
        if (c >= cLo && c < cHi && r >= rLo && r < rHi) continue;
        const i = r * gw + c; dsm[i] = floorZ; dtm[i] = floorZ; cls[i] = VOID; bid[i] = 0; veh[i] = 0;
      }
    }
    let m = -1e9; for (let i = 0; i < n; i += 2) if (dsm[i] > m) m = dsm[i];
    const zTop = Math.min(cam.zmax, m + 1);

    // --- ombres portées (jour) ---------------------------------------------------------------------------------------
    if (!style.night) {
      const k = 2, a = tmpA, b = tmpB;
      for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) { let v = 1e9; for (let d = -k; d <= k; d++) { const x = dsm[r * gw + Math.min(gw - 1, Math.max(0, c + d))]; if (x < v) v = x; } a[r * gw + c] = v; }
      for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) { let v = 1e9; for (let d = -k; d <= k; d++) { const x = a[Math.min(gh - 1, Math.max(0, r + d)) * gw + c]; if (x < v) v = x; } b[r * gw + c] = v; }
      for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) { let v = -1e9; for (let d = -k; d <= k; d++) { const x = b[r * gw + Math.min(gw - 1, Math.max(0, c + d))]; if (x > v) v = x; } a[r * gw + c] = v; }
      for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) { let v = -1e9; for (let d = -k; d <= k; d++) { const x = a[Math.min(gh - 1, Math.max(0, r + d)) * gw + c]; if (x > v) v = x; } b[r * gw + c] = v; }
      const lE = -Math.sin(sunAz), lN = -Math.cos(sunAz), tanS = Math.tan(sunEl);
      const dc = lE / cell, dr = -lN / cell, alongCols = Math.abs(dc) >= Math.abs(dr);
      const nMajor = alongCols ? gw : gh, nMinor = alongCols ? gh : gw;
      const slope = alongCols ? dr / Math.abs(dc) : dc / Math.abs(dr), stepSign = alongCols ? Math.sign(dc) : Math.sign(dr);
      const decay = (cell / Math.abs(alongCols ? lE : lN)) * tanS, span = Math.ceil(Math.abs(slope) * nMajor) + 1;
      for (let s = -span; s < nMinor + span; s++) {
        let e = -1e9;
        for (let kk = 0; kk < nMajor; kk++) {
          const major = stepSign > 0 ? kk : nMajor - 1 - kk, minor = Math.round(s + slope * kk);
          e -= decay;
          if (minor < 0 || minor >= nMinor) continue;
          const idx = alongCols ? minor * gw + major : major * gw + minor;
          env[idx] = e;
          const hh = b[idx]; if (hh > e) e = hh;
        }
      }
      // flou 3x3 de l'enveloppe (limites d'ombre stables sur les façades)
      for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) { let s = 0; for (let d = -1; d <= 1; d++) s += env[r * gw + Math.min(gw - 1, Math.max(0, c + d))]; a[r * gw + c] = s / 3; }
      for (let r = 0; r < gh; r++) for (let c = 0; c < gw; c++) { let s = 0; for (let d = -1; d <= 1; d++) s += a[Math.min(gh - 1, Math.max(0, r + d)) * gw + c]; env[r * gw + c] = s / 3; }
    }
    // --- halos de lampadaires (nuit) -------------------------------------------------------------------------------------
    if (style.night) {
      light.fill(0, 0, n);
      if (lamps) {
        const Rm = style.lampRadius, Rc = Math.ceil(Rm / cell);
        for (let q = 0; q < lamps.length; q += 2) {
          const E = lamps[q], N = lamps[q + 1];
          if (E < e0 - Rm || E > e0 + gw * cell + Rm || N > n1 + Rm || N < n1 - gh * cell - Rm) continue;
          const cc = Math.floor((E - e0) / cell), rr = Math.floor((n1 - N) / cell);
          for (let dr = -Rc; dr <= Rc; dr++) for (let dc = -Rc; dc <= Rc; dc++) {
            const c = cc + dc, r = rr + dr;
            if (c < 0 || r < 0 || c >= gw || r >= gh) continue;
            const d2 = ((dc * dc + dr * dr) * cell * cell) / (Rm * Rm);
            if (d2 >= 1) continue;
            const v = (1 - d2) * (1 - d2) * 255, i = r * gw + c;
            light[i] = Math.min(255, light[i] + v);
          }
        }
      }
    }

    // --- lancer de rayons ----------------------------------------------------------------------------------------------------
    ensurePx(w * h);
    const sMaxZ = (zTop - cam.zmin) / tanT;
    const dcE = dE * invCell, drN = -dN * invCell;
    const tDeltaC = dcE !== 0 ? Math.abs(1 / dcE) : Infinity, tDeltaR = drN !== 0 ? Math.abs(1 / drN) : Infinity;
    let anyHit = false;
    for (let j = 0; j < h; j++) {
      const sy = syA - (j + 0.5) / ppm, t0 = (cam.Cz + cosT * sy - zTop) / sinT;
      for (let i = 0; i < w; i++) {
        const sx = sxA + (i + 0.5) / ppm, p = j * w + i;
        const Es = cam.Cx + dN * sx + sinT * dE * sy + cosT * dE * t0, Ns = cam.Cy - dE * sx + sinT * dN * sy + cosT * dN * t0;
        const ce0 = (Es - e0) * invCell, re0 = (n1 - Ns) * invCell;
        let sa = 0, sb = sMaxZ;
        if (dcE > 0) { sa = Math.max(sa, -ce0 / dcE); sb = Math.min(sb, (gw - ce0) / dcE); }
        else if (dcE < 0) { sa = Math.max(sa, (gw - ce0) / dcE); sb = Math.min(sb, -ce0 / dcE); }
        else if (ce0 < 0 || ce0 >= gw) { kind[p] = 0; continue; }
        if (drN > 0) { sa = Math.max(sa, -re0 / drN); sb = Math.min(sb, (gh - re0) / drN); }
        else if (drN < 0) { sa = Math.max(sa, (gh - re0) / drN); sb = Math.min(sb, -re0 / drN); }
        else if (re0 < 0 || re0 >= gh) { kind[p] = 0; continue; }
        if (sa >= sb) { kind[p] = 0; continue; }
        const ce = ce0 + dcE * sa, re = re0 + drN * sa;
        let c = Math.min(gw - 1, Math.max(0, Math.floor(ce))), r = Math.min(gh - 1, Math.max(0, Math.floor(re)));
        let tMaxC = dcE !== 0 ? sa + (stepC > 0 ? c + 1 - ce : ce - c) / Math.abs(dcE) : Infinity;
        let tMaxR = drN !== 0 ? sa + (stepR > 0 ? r + 1 - re : re - r) / Math.abs(drN) : Infinity;
        let sCur = sa, prevH = -1e9, axis = -1, hitKind = 0, hitIdx = 0, hitZ = 0, hitS = 0;
        for (let guard = 0; guard < 40000; guard++) {
          const idx = r * gw + c, Hh = dsm[idx], sNext = Math.min(tMaxC, tMaxR, sb), zIn = zTop - sCur * tanT;
          if (zIn <= Hh) {
            const zbI = zb[idx];
            if (zbI > -1e8 && zIn < zbI) {                                               // sous la couronne d'un arbre : tronc, sinon le rayon passe et touche le sol
              if (trunk[idx]) { hitIdx = idx; hitS = sCur; hitKind = axis === 0 ? 2 : axis === 1 ? 3 : 1; hitZ = zIn; break; }
              const gz = dtm[idx];
              if (zTop - sNext * tanT <= gz) { hitKind = 1; hitIdx = idx; hitZ = gz; hitS = (zTop - gz) / tanT; break; }
              if (sNext >= sb) break;
              prevH = gz;
              if (tMaxC < tMaxR) { c += stepC; sCur = tMaxC; tMaxC += tDeltaC; axis = 0; if (c < 0 || c >= gw) break; }
              else { r += stepR; sCur = tMaxR; tMaxR += tDeltaR; axis = 1; if (r < 0 || r >= gh) break; }
              continue;
            }
            hitIdx = idx; hitS = sCur; if (axis >= 0 && Hh - prevH > WALL) { hitKind = axis === 0 ? 2 : 3; hitZ = zIn; } else { hitKind = 1; hitZ = Hh; } break;
          }
          const zOut = zTop - sNext * tanT;
          if (zOut <= Hh) { hitKind = 1; hitIdx = idx; hitZ = Hh; hitS = (zTop - Hh) / tanT; break; }
          if (sNext >= sb) break;
          prevH = Hh;
          if (tMaxC < tMaxR) { c += stepC; sCur = tMaxC; tMaxC += tDeltaC; axis = 0; if (c < 0 || c >= gw) break; }
          else { r += stepR; sCur = tMaxR; tMaxR += tDeltaR; axis = 1; if (r < 0 || r >= gh) break; }
        }
        kind[p] = hitKind;
        if (hitKind) { cellA[p] = hitIdx; zhit[p] = hitZ; depth[p] = t0 + hitS / cosT; anyHit = true; }
      }
    }
    if (!anyHit) return { empty: true };

    // --- ombrage, couleurs, contours --------------------------------------------------------------------------------------
    const grad = (idx, k) => {
      const c = idx % gw, r = (idx / gw) | 0;
      const c0_ = Math.max(0, c - k), c1_ = Math.min(gw - 1, c + k), r0_ = Math.max(0, r - k), r1_ = Math.min(gh - 1, r + k);
      return [(dsm[r * gw + c1_] - dsm[r * gw + c0_]) / ((c1_ - c0_) * cell || 1), -(dsm[r1_ * gw + c] - dsm[r0_ * gw + c]) / ((r1_ - r0_) * cell || 1)];
    };
    const roadZ = (i) => (cls[i] === C.BRIDGE ? dsm[i] : dtm[i]);
    const isRoadish = (i) => { const k = cls[i]; return k === C.ROAD || k === C.RAIL || k === C.BRIDGE; };
    const night = style.night, tint = style.tint;
    const flatLumRaw = style.ambientTop + (1 - style.ambientTop) * L[2], flatLum = style.smooth ? flatLumRaw : bandLum(flatLumRaw);
    const satf = style.sat, gainf = style.gain;
    let maskCount = 0;
    maskPx.fill(0, 0, w * h);
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        const p = j * w + i, o = p * 3, k = kind[p];
        if (!k) { rgb[o] = bg[0]; rgb[o + 1] = bg[1]; rgb[o + 2] = bg[2]; continue; }
        const idx = cellA[p], z = zhit[p], c = idx % gw, r = (idx / gw) | 0, cl = cls[idx];
        if (cl === VOID) { rgb[o] = bg[0]; rgb[o + 1] = bg[1]; rgb[o + 2] = bg[2]; continue; }
        const b = bid[idx], wall = k !== 1 && cl !== C.CANOPY;
        const under = cl === C.CANOPY && zb[idx] > -1e8 && z < zb[idx] - 0.04, underGround = under && k === 1 && z <= dtm[idx] + 0.06;   // sous la couronne : tronc ou sol ombragé
        if (style.classMap) {                                                                  // carte de classes de la surface VISIBLE (aucune couleur) : R = classe, G = drapeaux (1 mur, 2 sous couronne, 4 toit, 8 véhicule garé), B = n° de bâtiment mod 256 ; fond = R 255
          rgb[o] = cl; rgb[o + 1] = (wall ? 1 : 0) | (under ? 2 : 0) | (cl === C.BUILDING && !wall ? 4 : 0) | (veh[idx] >= 1 && veh[idx] <= 10 ? 8 : 0); rgb[o + 2] = b ? (b & 255) : 0; continue;
        }
        let nE = 0, nN = 0, nZ = 1, slope = 0, prev = idx;
        if (!wall) {
          const [gx, gy] = grad(idx, cl === C.CANOPY ? 1 : (PX ? (style.pxGradK ?? 3) : 2));
          slope = Math.hypot(gx, gy);
          if (cl !== C.CANOPY && slope < style.flatSlope) { nE = 0; nN = 0; nZ = 1; } else { const l = Math.hypot(gx, gy, 1); nE = -gx / l; nN = -gy / l; nZ = 1 / l; }
        } else {
          prev = k === 2 ? idx - stepC : idx - stepR * gw;
          let usedMask = false;
          if (PX && b) {                                                                 // normale = direction qui s'éloigne de l'emprise (masque du bâtiment sur 9x9 cellules)
            let mx = 0, my = 0; const c_ = idx % gw, r_ = (idx / gw) | 0, RR = 4;
            for (let dr = -RR; dr <= RR; dr++) { const rr = r_ + dr; if (rr < 0 || rr >= gh) continue; for (let dc = -RR; dc <= RR; dc++) { const cc = c_ + dc; if (cc < 0 || cc >= gw) continue; if (bid[rr * gw + cc] === b) { mx += dc; my -= dr; } } }
            const ml = Math.hypot(mx, my);
            if (ml > 3) { nE = -mx / ml; nN = -my / ml; nZ = 0; usedMask = true; }
          }
          if (!usedMask) {
            const [gx, gy] = grad(idx, 3), gl = Math.hypot(gx, gy);
            if (gl > 0.05) { nE = -gx / gl; nN = -gy / gl; nZ = 0; } else if (k === 2) { nE = -stepC; nN = 0; nZ = 0; } else { nE = 0; nN = stepR; nZ = 0; }
          }
        }
        if (underGround) { nE = 0; nN = 0; nZ = 1; }
        const ndl = Math.max(0, nE * L[0] + nN * L[1] + nZ * L[2]);
        const shadowed = night ? false : (z < env[wall ? prev : idx] - 0.12 && !(under && !underGround));   // le tronc garde sa lumière (sinon noyé dans l'ombre de sa propre couronne)
        const lit = shadowed ? 0 : ndl, amb = wall ? style.ambientWall : style.ambientTop, lum = (PX && wall) ? flatLum * (ndl > 0.55 && !shadowed ? (style.pxWallLit ?? 0.92) : ndl > 0.15 && !shadowed ? (style.pxWallMid ?? 0.78) : (style.pxWallDark ?? 0.62)) : (style.smooth ? amb + (1 - amb) * lit : bandLum(amb + (1 - amb) * lit));
        const ground = dtm[idx], bh = b ? hash2(b * 7919, 17) : 0, vv = veh[idx];
        let col, emissive = null, flood = 0, floodK = 0;
        const useA = wallCol && style.useAlb, ai = idx * 3;
        let top = useA ? [alb[ai], alb[ai + 1], alb[ai + 2]] : null;
        if (PX && useA) {                                                                // aplats : toit = couleur médiane du bâtiment, sol = albédo lissé
          if (cl === C.BUILDING) {
            if (b && bcol && bcol[b * 5 + 1] > 0) top = [bcol[b * 5 + 2], bcol[b * 5 + 3], bcol[b * 5 + 4]];
            else { const rc = roofCol && b ? roofCol[b - 1] : null; if (rc) top = rc; }
            top = pxGrade(top, 'roof');
          } else if (GROUNDISH.has(cl) && !(vv >= 1 && vv <= 10)) {
            const bc = style.pxGround && style.pxGround[cl], mx = style.pxGroundMix ?? 0.4;
            if (bc) {
              top = [albL[ai] * mx + bc[0] * (1 - mx), albL[ai + 1] * mx + bc[1] * (1 - mx), albL[ai + 2] * mx + bc[2] * (1 - mx)];
              if (cl === C.PED || cl === C.GROUND) { const eC = e0 + (c + 0.5) * cell, nC = n1 - (r + 0.5) * cell, ck = ((Math.floor(eC / 2) + Math.floor(nC / 2)) & 1) ? 0.965 : 1.03; top = top.map((v) => v * ck); }
            } else top = [albL[ai], albL[ai + 1], albL[ai + 2]];
            top = pxGrade(top, 'ground');
          }
        }
        if (k !== 1 && z < ground - 0.1) col = style.soil[Math.floor((ground - z) / 1.6) % style.soil.length];
        else if (wall && cls[prev] === VOID) col = style.section;
        else if (under) col = underGround ? groundUnder(idx) : style.bark;
        else if (vv >= 1 && vv <= 10) {                                                  // voiture garée : dessus = couleur réelle de l'orthophoto, flancs plus sombres
          if (useA) col = wall ? top.map((v) => v * 0.78) : top; else { col = style.cars[(vv - 1) % style.cars.length]; if (!wall) col = col.map((v) => Math.min(255, v * 1.08 + 6)); }
        }
        else if (cl === C.BUILDING) {
          if (wall) {
            col = useA && wallCol[b - 1] ? wallCol[b - 1].slice() : pick(style.walls, bh);
            if (PX) col = pxGrade(col, 'wall');
            const hag = z - ground, fl = Math.floor(hag / style.floorHeight), fr = (hag / style.floorHeight) % 1;
            const uCoord = (e0 + (c + 0.5) * cell) * -nN + (n1 - (r + 0.5) * cell) * nE, bayN = uCoord / style.bay, bay = bayN - Math.floor(bayN);
            const pf = wallProf ? wallProf[b - 1] : null;
            if (pf) {                                                                // monument : motif de pierre propre, pas de fenêtres d'immeuble
              const zT = wallTop && wallTop[b - 1] != null ? wallTop[b - 1] : dsm[idx], topH = Math.max(hag, zT - ground), kk = monumentWall(pf[0], pf[1], hag, topH, Math.max(0, zT - z), uCoord, nE, nN, blds[b - 1], e0 + (c + 0.5) * cell, n1 - (r + 0.5) * cell);
              col = col.map((v, q) => v * kk[q]);
              if (kk[1] < 0.5) { const m = (col[0] + col[1] + col[2]) / 3; col = col.map((v) => m * 0.55 + v * 0.45); }   // ouvertures et baies : sombres et peu saturées
              if (pf[2]) { flood = 1; floodK = 0.55 + 0.45 * Math.max(0, 1 - hag / Math.max(8, topH)); }
            } else if (style.windows && hag > 0.6) {
              const inWin = PX ? (fr > 0.24 && fr < 0.76 && bay > 0.2 && bay < 0.8 && hag < 60) : (fr > 0.28 && fr < 0.72 && bay > 0.25 && bay < 0.75 && hag < 60);
              const bi = blds[b - 1];
              const wbase = col, winDark = useA ? [wbase[0] * 0.40 + 22, wbase[1] * 0.44 + 30, wbase[2] * 0.52 + 44] : style.winDark;
              const winLight = useA ? [wbase[0] * 0.55 + 48, wbase[1] * 0.62 + 66, wbase[2] * 0.70 + 82] : style.winLight;
              if (fl === 0) {
                if (fr > 0.0 && fr < 0.72 && bay > 0.12 && bay < 0.88) {
                  col = useA ? [wbase[0] * 0.50, wbase[1] * 0.46, wbase[2] * 0.44] : style.shopDark;
                  if (night && bi && bi.usage === 'Commercial et services' && (hash2(b * 31 + Math.floor(bayN), 5) % 1000) / 1000 < style.shopLitProb) emissive = style.litColors[hash2(b, Math.floor(bayN)) % 3];
                }
              } else if (inWin) {
                if (night) {
                  const prob = style.litProb[bi && bi.usage] ?? style.litProb.default;
                  const hh = hash2(b * 131 + fl * 17, Math.floor(bayN) * 7 + 3);
                  if ((hh % 1000) / 1000 < prob) emissive = style.litColors[(hh >>> 10) % style.litColors.length]; else col = winDark;
                } else col = shadowed || lum < 0.7 ? winDark : winLight;
              }
            }
            col = col.map((v) => v * (0.82 + 0.18 * Math.min(1, hag / 5)));
            if (PX && !pf) {                                                         // décor de façade lisible en pixels : filet d'étage, corniche claire, ombre dessous
              const ft = dsm[idx] - z;
              if (hag > 3 && fr < 0.09) col = col.map((v) => v * 0.9);
              if (ft < 0.55) col = col.map((v) => Math.min(255, v * 1.14 + 8)); else if (ft < 1.1) col = col.map((v) => v * 0.94);
            }
          } else col = useA ? top : (() => { const bi = blds[b - 1], area = bi ? bi.area : 100; return bi && bi.tile > 0.35 ? pick(style.roofTile, bh >>> 3) : area > 2500 ? style.roofMetal : pick(style.roofFlat, bh >>> 5); })();
        } else if (useA) {                                                               // sol, chaussée, eau, pelouse, houppier, ouvrage : couleur mesurée
          col = wall ? top.map((v) => v * 0.92) : top;
        } else if (cl === C.CANOPY) {
          const nn = hash2(c + ((z * 2) | 0), r - ((z * 2) | 0)) & 255;
          col = style.canopy[nn % 3];
          if (!shadowed && ndl > 0.85 && (nn & 7) < 3) col = style.canopyHi;
          if ((nn & 15) === 0) col = col.map((v) => v * 0.8);
          const crown = Math.min(1, Math.max(0, (z - ground) / 8));
          col = col.map((v) => v * (0.72 + 0.28 * crown));
        } else if (cl === C.ROAD) col = style.road; else if (cl === C.PED) col = style.ped; else if (cl === C.WATER) col = style.water;
        else if (cl === C.GRASS) col = style.grass; else if (cl === C.SPORT) col = style.sport; else if (cl === C.RAIL) col = style.rail;
        else if (cl === C.BRIDGE) col = style.bridge; else if (cl === C.PARKING) col = style.parking; else col = style.ground;
        if (cl === C.WATER && style.waterMix > 0) {                                      // eau : l'orthophoto du Lez est vert sombre ; on la rapproche d'un bleu (waterColor), en gardant ses variations de luminance
          const m = style.waterMix, lum = (col[0] * 0.3 + col[1] * 0.59 + col[2] * 0.11), k = Math.min(1.5, Math.max(0.6, 0.55 + lum / (style.waterRef || 90)));
          col = [col[0] * (1 - m) + style.waterColor[0] * k * m, col[1] * (1 - m) + style.waterColor[1] * k * m, col[2] * (1 - m) + style.waterColor[2] * k * m].map((v) => Math.min(255, v));
        }
        if (useA && cl === C.CANOPY && !under && !(vv >= 1 && vv <= 10)) {                 // feuillage : texture de houppier (le haut garde celle de l'orthophoto, les flancs en reçoivent une)
          const nn = hash2(c + ((z * 2) | 0), r - ((z * 2) | 0)) & 255, crown = Math.min(1, Math.max(0, (z - ground) / 8));
          if (style.canopySmooth > 0 && c > 0 && r > 0 && c < gw - 1 && r < gh - 1) {          // moyenne locale (3x3) : supprime les stries verticales des flancs
            let sr = 0, sg = 0, sb = 0, sn = 0;
            for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) { const q = idx + dr * gw + dc; if (cls[q] === C.CANOPY) { sr += alb[q * 3]; sg += alb[q * 3 + 1]; sb += alb[q * 3 + 2]; sn++; } }
            if (sn > 2) { const m = style.canopySmooth * (k === 1 ? 0.6 : 1); col = [col[0] * (1 - m) + (sr / sn) * m, col[1] * (1 - m) + (sg / sn) * m, col[2] * (1 - m) + (sb / sn) * m]; }
          }
          let f = (k === 1 ? 0.92 : 0.88) + (k === 1 ? 0.16 : 0.24) * (nn / 255);
          if (k !== 1) f *= 0.84 + 0.16 * crown;
          if (crownsOn) {                                                                // volume : grappes de feuilles (≈ 1 m) et dessous de couronne plus sombre
            const cb = hash2((c >> 1) * 3 + 11, (r >> 1) * 7 + 5) & 255;
            f *= 0.88 + 0.24 * (cb / 255);
            if (k !== 1 && zb[idx] > -1e8) { const fr = Math.min(1, Math.max(0, (z - zb[idx]) / Math.max(0.5, dsm[idx] - zb[idx]))); f *= 0.58 + 0.42 * fr; }
          }
          if (PX) {                                                                      // arbres en grappes rondes à 3 tons (palette) : 65 % palette, 35 % teinte mesurée
            const cb3 = hash2((c >> 2) * 5 + 3, (r >> 2) * 11 + 7) % 3, base = style.canopy[cb3];
            col = [base[0] * 0.65 + col[0] * 0.35, base[1] * 0.65 + col[1] * 0.35, base[2] * 0.65 + col[2] * 0.35];
            f = k === 1 ? [0.9, 1.0, 1.12][cb3] : [0.8, 0.88, 0.96][cb3];
            if (crownsOn && k !== 1 && zb[idx] > -1e8) { const fr2 = Math.min(1, Math.max(0, (z - zb[idx]) / Math.max(0.5, dsm[idx] - zb[idx]))); f *= 0.62 + 0.38 * fr2; }
          }
          col = col.map((v) => v * f * style.canopyGain);
        }
        if (style.debugClass) {                                                           // contrôle : une couleur par classe (dessus / flanc)
          const T = { [C.BUILDING]: [[80, 120, 255], [0, 220, 255]], [C.CANOPY]: [[255, 0, 255], [255, 60, 60]], [C.GROUND]: [[150, 150, 150], [120, 120, 120]], [C.ROAD]: [[90, 90, 90], [70, 70, 70]], [C.WATER]: [[0, 60, 160], [0, 40, 120]], [C.GRASS]: [[60, 200, 60], [40, 160, 40]] };
          const e = T[cl] || [[255, 255, 0], [255, 160, 0]]; col = (wall || k !== 1 ? e[1] : e[0]).slice();
        }
        if (useA && satf !== 1) { const m = (col[0] + col[1] + col[2]) / 3; col = [m + (col[0] - m) * satf, m + (col[1] - m) * satf, m + (col[2] - m) * satf]; }
        let R, G, B;
        if (emissive) { R = emissive[0]; G = emissive[1]; B = emissive[2]; }
        else {
          const shade = useA ? Math.max(cl === C.CANOPY && !under ? (crownsOn ? 0.5 : style.canopyShadeMin) : style.wallShadeMin, lum / flatLum) * gainf : lum;
          R = col[0] * shade * tint[0]; G = col[1] * shade * tint[1]; B = col[2] * shade * tint[2];
          if (shadowed || (wall && lit === 0)) { R *= style.shadowTint[0]; G *= style.shadowTint[1]; B *= style.shadowTint[2]; }
          if (night && flood && style.floodGain > 0) {                                  // monument éclairé : pierre dans une lumière chaude, plus intense en bas
            const g = style.floodGain * floodK;
            R = R * 0.3 + col[0] * 1.0 * g; G = G * 0.3 + col[1] * 0.93 * g; B = B * 0.3 + col[2] * 0.8 * g;
          }
          if (night) {
            const plinth = (k !== 1 && z < ground - 0.1) || (wall && cls[prev] === VOID); // coupe du terrain : pas de halo
            let lv = plinth ? 0 : light[wall ? prev : idx] / 255;
            if (wall) lv *= Math.max(0, 1 - (z - ground) / 9);
            const lowSurface = wall || underGround || (cl !== C.BUILDING && cl !== C.CANOPY && z - ground < 1.5); // pas de halo sur les toits ni les houppiers
            if (lv > 0 && lowSurface && cl !== C.WATER) { const g = lv * style.lampGain; R = R * (1 - g * 0.5) + style.lampColor[0] * g * 0.8; G = G * (1 - g * 0.5) + style.lampColor[1] * g * 0.8; B = B * (1 - g * 0.5) + style.lampColor[2] * g * 0.8; }
          }
        }
        // contours : silhouette de l'objet le plus proche
        const dp = depth[p], thr = style.silhouetteDepth;
        let inkA = 0;
        for (let nq = 0; nq < 4; nq++) {
          const dx = nq === 0 ? 1 : nq === 1 ? -1 : 0, dy = nq === 2 ? 1 : nq === 3 ? -1 : 0;
          const ii = i + dx, jj = j + dy; if (ii < 0 || jj < 0 || ii >= w || jj >= h) continue;
          const q = p + dx + dy * w; if (!kind[q] || depth[q] - dp <= thr) continue;
          const qi = cellA[q], ug = kind[q] === 1 && cls[qi] === C.CANOPY && zb[qi] > -1e8 && zhit[q] < zb[qi] - 0.04;   // le plus lointain est le sol (ou un tronc) sous une couronne
          inkA = Math.max(inkA, ug ? style.inkAlpha * 0.4 : style.inkAlpha);
        }
        if (inkA > 0) {
          if (PX) { R = R * 0.5 + 8; G = G * 0.46 + 6; B = B * 0.56 + 22; }             // contour sélectif : sombre, teinte décalée vers le froid
          else { const a = inkA; R = R * (1 - a) + style.ink[0] * a; G = G * (1 - a) + style.ink[1] * a; B = B * (1 - a) + style.ink[2] * a; }
        }
        if (pxLut) {                                                                     // palette fixe : chaque pixel prend la couleur de palette la plus proche
          const ri = R > 255 ? 255 : R < 0 ? 0 : R, gi = G > 255 ? 255 : G < 0 ? 0 : G, bi_ = B > 255 ? 255 : B < 0 ? 0 : B, kq = pxLut[((ri >> 3) << 10) | ((gi >> 3) << 5) | (bi_ >> 3)] * 3;
          R = pxPal[kq]; G = pxPal[kq + 1]; B = pxPal[kq + 2];
        }
        rgb[o] = R > 255 ? 255 : R; rgb[o + 1] = G > 255 ? 255 : G; rgb[o + 2] = B > 255 ? 255 : B;

        // masque d'avant-plan : ce pixel cache-t-il une chaussée située derrière lui ?
        if (maskDir && i >= apron && j >= apron && i < apron + tw && j < apron + th) {
          const hit = idx, isBridgeTop = cl === C.BRIDGE && k === 1;
          if (!isBridgeTop) {
            const Eh = e0 + (hit % gw + 0.5) * cell, Nh = n1 - (((hit / gw) | 0) + 0.5) * cell;
            let s = Math.max(0, (z - roadZ(hit)) / tanT), gEnd = roadZ(hit);
            for (let it = 0; it < 3; it++) {
              const ci = Math.floor((Eh + dE * s - e0) * invCell), ri = Math.floor((n1 - (Nh + dN * s)) * invCell);
              if (ci < 0 || ri < 0 || ci >= gw || ri >= gh) { gEnd = null; break; }
              gEnd = roadZ(ri * gw + ci); s = Math.max(0, (z - gEnd) / tanT);
            }
            if (gEnd !== null && z - gEnd > style.maskThreshold) {
              const ci = Math.floor((Eh + dE * s - e0) * invCell), ri = Math.floor((n1 - (Nh + dN * s)) * invCell);
              let near = false;
              for (let dr = -5; dr <= 5 && !near; dr++) for (let dc = -5; dc <= 5; dc++) { const cc = ci + dc, rr = ri + dr; if (cc >= 0 && rr >= 0 && cc < gw && rr < gh && isRoadish(rr * gw + cc)) { near = true; break; } }
              if (near) { maskPx[p] = 1; maskCount++; }
            }
          }
        }
      }
    }

    // --- écriture dans l'image brute, puis masque -----------------------------------------------------------------------
    const row = Buffer.alloc(tw * 3);
    for (let y = 0; y < th; y++) {
      const gy = ty * T + y;
      if (gy < cropY || gy >= cropY + rawH) continue;
      const gx0 = Math.max(tx * T, cropX), gx1 = Math.min(tx * T + tw, cropX + rawW);
      if (gx1 <= gx0) continue;
      for (let x = gx0 - tx * T; x < gx1 - tx * T; x++) { const o = ((y + apron) * w + x + apron) * 3; const q = (x - (gx0 - tx * T)) * 3; row[q] = rgb[o]; row[q + 1] = rgb[o + 1]; row[q + 2] = rgb[o + 2]; }
      fs.writeSync(fdRaw, row, 0, (gx1 - gx0) * 3, ((gy - cropY) * rawW + (gx0 - cropX)) * 3);
    }
    let hasMask = false;
    if (maskDir && maskCount > 0) {
      const mb = new Uint8Array(tw * th);
      for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) mb[y * tw + x] = maskPx[(y + apron) * w + x + apron];
      fs.writeFileSync(path.join(maskDir, String(maxZ), `${tx}_${ty}.png`), encodeMask(tw, th, mb));
      hasMask = true;
    }
    return { empty: false, mask: hasMask };
  }

  parentPort.on('message', ({ tx, ty }) => {
    try { parentPort.postMessage({ tx, ty, ...renderTile(tx, ty) }); }
    catch (e) { parentPort.postMessage({ err: `tuile ${tx},${ty} : ${e && e.stack || e}` }); }
  });
}
