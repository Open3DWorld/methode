// Murs « recouverts d'arbres » : la rive du toit (acrotère, débord) et la rampe de mur LiDAR sont PLUS HAUTES que leur voisine du bâtiment,
// donc la propagation de prepare.mjs (cellule ≤ voisine + 0,25 m) les refuse ; elles restent « houppier » et le flanc du mur se rend en feuillage.
// Ici : prolonge la propagation du bâti, par anneaux, dans les cellules houppier qui
//   - sont à ≤ voisine + --tol (1,5 m), à ≥ --minh (5 m) et ≥ --rel (0,5) × hauteur du toit du bâtiment, sans dépasser le toit de plus de --cap (2 m) ;
//   - ne sont PAS de la végétation d'après l'infrarouge de l'orthophoto lu à la position décalée par la perspective (NDVI ≤ --ndvi-max = 0,04 : l'histogramme des candidats est bimodal, non végétal ≈ −0,15, végétal ≈ +0,30, creux à 0,00-0,04 ; 0,22 mange les houppiers sombres).
// Usage : node fix_roof_edges.mjs dataDir [--write] [--passes 8] [--tol 1.5] [--cap 2] [--minh 5] [--rel 0.5] [--ndvi-max 0.04] [--only-ids 1,2] [--box E0,E1,N0,N1]
//   sans --write : simulation (compte). Avec --write : réécrit cls.u8 et bid.u16 (SAUVEGARDER AVANT), puis relancer colorize.mjs et walls.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { C } from './classes.mjs';
import { makeLean } from './lean_field.mjs';
const args = process.argv.slice(2), dir = path.resolve(args[0]), write = args.includes('--write');
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const PASSES = Number(opt('--passes', 8)), TOL = Number(opt('--tol', 1.5)), CAP = Number(opt('--cap', 2)), MINH = Number(opt('--minh', 5)), REL = Number(opt('--rel', 0.5)), NDVI_MAX = Number(opt('--ndvi-max', 0.04));
const onlyIds = opt('--only-ids', null) ? new Set(opt('--only-ids').split(',').map(Number)) : null;
const box = opt('--box', null) ? opt('--box').split(',').map(Number) : null;
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')), cols = meta.cols, rows = meta.rows, N = cols * rows, cell = meta.cell, e0 = meta.e0, n1 = meta.n1;
const rd = (n, T) => { const b = fs.readFileSync(path.join(dir, n)); return new T(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const dsm = rd('dsm.f32', Float32Array), dtm = rd('dtm.f32', Float32Array), cls = rd('cls.u8', Uint8Array), bid = rd('bid.u16', Uint16Array);
const irc = fs.readFileSync(path.join(dir, 'irc.rgb'));
const blds = JSON.parse(fs.readFileSync(path.join(dir, 'buildings.json'), 'utf8')), NB = blds.length + 1;
// monuments (profil d'architecture dans walls.json) et ouvrages ajoutés à la main : jamais touchés (l'aqueduc a de vrais platanes devant)
const skip = new Uint8Array(NB);
try { const w = JSON.parse(fs.readFileSync(path.join(dir, 'walls.json'), 'utf8')); (w.prof || []).forEach((p, k) => { if (p) skip[k + 1] = 1; }); } catch (e) { console.log('walls.json absent : aucun monument exclu'); }
blds.forEach((o, k) => { if (o.nature === 'Ouvrage' || o.usage === 'Ouvrage' || String(o.id).startsWith('ouvrage')) skip[k + 1] = 1; });
console.log('bâtiments exclus (monuments, ouvrages) :', skip.reduce((a, v) => a + v, 0));
const leanAt = makeLean(JSON.parse(fs.readFileSync(path.join(dir, 'lean_field.json'), 'utf8')));
// hauteur de toit par bâtiment : 95e centile des cellules BUILDING (histogramme au mètre)
const hist = new Uint32Array(NB * 128);
for (let i = 0; i < N; i++) { const b = bid[i]; if (!b || cls[i] !== C.BUILDING) continue; hist[b * 128 + Math.max(0, Math.min(127, Math.round(dsm[i] - dtm[i])))]++; }
const roof = new Float32Array(NB);
for (let b = 1; b < NB; b++) { let tot = 0; for (let j = 0; j < 128; j++) tot += hist[b * 128 + j]; if (!tot) continue; let acc = 0; for (let j = 0; j < 128; j++) { acc += hist[b * 128 + j]; if (acc >= 0.95 * tot) { roof[b] = j; break; } } }
// NDVI de l'orthophoto infrarouge, lu à la position décalée par la perspective (même formule que colorize.mjs)
const smp = (sx, sy, ch) => { let x0 = Math.floor(sx), y0 = Math.floor(sy); if (x0 < 0) x0 = 0; if (y0 < 0) y0 = 0; if (x0 > cols - 2) x0 = cols - 2; if (y0 > rows - 2) y0 = rows - 2; const fx = Math.min(1, Math.max(0, sx - x0)), fy = Math.min(1, Math.max(0, sy - y0)), j = y0 * cols + x0;
  return (irc[j * 3 + ch] * (1 - fx) + irc[(j + 1) * 3 + ch] * fx) * (1 - fy) + (irc[(j + cols) * 3 + ch] * (1 - fx) + irc[(j + cols + 1) * 3 + ch] * fx) * fy; };
const ndviAt = (c, r, hh) => { hh = hh < 0.4 ? 0 : hh > 80 ? 80 : hh; let sx = c, sy = r; if (hh > 0) { const [kx, ky] = leanAt(e0 + (c + 0.5) * cell, n1 - (r + 0.5) * cell); sx = c + (kx * hh) / cell; sy = r - (ky * hh) / cell; } const nir = smp(sx, sy, 0), red = smp(sx, sy, 1); return (nir - red) / (nir + red + 1); };
const OFF = [-cols - 1, -cols, -cols + 1, -1, 1, cols - 1, cols, cols + 1];
let rA = 1, rB = rows - 1, cA = 1, cB = cols - 1;
if (box) { cA = Math.max(1, Math.floor((box[0] - e0) / cell)); cB = Math.min(cols - 1, Math.ceil((box[1] - e0) / cell)); rA = Math.max(1, Math.floor((n1 - box[3]) / cell)); rB = Math.min(rows - 1, Math.ceil((n1 - box[2]) / cell)); }
const HIST = args.includes('--hist'), NH = new Uint32Array(40);
let total = 0; const perB = new Map(); const rej = { low: 0, tall: 0, veg: 0 };
for (let pass = 1; pass <= PASSES; pass++) {
  const addI = [], addB = [];
  for (let r = rA; r < rB; r++) for (let c = cA; c < cB; c++) {
    const i = r * cols + c; if (cls[i] !== C.CANOPY || bid[i]) continue;
    const h = dsm[i] - dtm[i]; if (h < MINH) continue;
    let pb = 0, pz = -1e9;
    for (const o of OFF) { const j = i + o; const b = bid[j]; if (b && cls[j] === C.BUILDING && dsm[j] - dtm[j] >= MINH && dsm[i] <= dsm[j] + TOL && dsm[j] > pz) { pz = dsm[j]; pb = b; } }
    if (!pb) continue;
    if (onlyIds && !onlyIds.has(pb)) continue;
    if (skip[pb]) continue;
    const R = roof[pb];
    if (h < REL * R) { rej.low++; continue; }
    if (h > R + CAP) { rej.tall++; continue; }
    const nd = ndviAt(c, r, h);
    if (HIST) NH[Math.max(0, Math.min(39, Math.floor((nd + 0.4) / 0.04)))]++;
    if (nd > NDVI_MAX) { rej.veg++; continue; }
    addI.push(i); addB.push(pb);
  }
  for (let q = 0; q < addI.length; q++) { bid[addI[q]] = addB[q]; cls[addI[q]] = C.BUILDING; perB.set(addB[q], (perB.get(addB[q]) || 0) + 1); }
  total += addI.length; console.log(`passe ${pass} : ${addI.length} cellules`); if (!addI.length) break;
}
// comblement : cellule houppier enclavée dans les cellules absorbées du même bâtiment (≥ 6 voisines sur 8) = grain de feuillage dans un mur
let filled = 0;
for (let k = 0; k < 2; k++) {
  const fi = [], fb = [];
  for (let r = rA; r < rB; r++) for (let c = cA; c < cB; c++) {
    const i = r * cols + c; if (cls[i] !== C.CANOPY || bid[i] || dsm[i] - dtm[i] < 3) continue;
    let best = 0, n = 0; const cnt = {};
    for (const o of OFF) { const j = i + o; const b = bid[j]; if (b && cls[j] === C.BUILDING && !skip[b]) { cnt[b] = (cnt[b] || 0) + 1; if (cnt[b] > n) { n = cnt[b]; best = b; } } }
    if (n >= 6 && dsm[i] - dtm[i] <= roof[best] + CAP) { fi.push(i); fb.push(best); }
  }
  for (let q = 0; q < fi.length; q++) { bid[fi[q]] = fb[q]; cls[fi[q]] = C.BUILDING; }
  filled += fi.length; if (!fi.length) break;
}
total += filled; console.log(`comblement : ${filled} cellules`);
console.log(`total ${total} cellules absorbées dans ${perB.size} bâtiments ; refus : trop bas ${rej.low}, plus haut que le toit ${rej.tall}, végétation (NDVI) ${rej.veg}`);
if (HIST) console.log('histogramme NDVI des candidats (pas de 0,04 depuis -0,40) :', [...NH].map((v, k) => `${(k * 0.04 - 0.4).toFixed(2)}:${v}`).join(' '));
const top = [...perB.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
for (const [b, n] of top) { const o = blds[b - 1]; console.log(`  bid ${b} : ${n} cellules ; toit ${roof[b]} m ; E ${o.e} N ${o.n} ; aire ${o.area} ${o.usage || ''}`); }
if (write) { fs.writeFileSync(path.join(dir, 'cls.u8'), cls); fs.writeFileSync(path.join(dir, 'bid.u16'), Buffer.from(bid.buffer)); console.log('écrit cls.u8 et bid.u16'); }
