// Bruit LiDAR sur les façades vitrées des tours : colonnes d'une cellule de large, de hauteurs aléatoires, classées « houppier » contre le mur.
// Détection : cellule houppier hors emprise, ≥ 5 m, accolée à un bâtiment de ≥ 25 m, dont la hauteur diffère de plus de 2,5 m de la moyenne de ses 4 voisines.
// Usage : node fix_facade_noise.mjs dataDir --scan                  (liste les bâtiments touchés)
//         node fix_facade_noise.mjs dataDir --ids 25876,... [--write]   (aplatit ces cellules et celles qui les prolongent jusqu'à 4 m du mur)
import fs from 'node:fs';
import path from 'node:path';
import { C } from './classes.mjs';
const args = process.argv.slice(2), dataDir = path.resolve(args[0]), scan = args.includes('--scan'), write = args.includes('--write');
const idsArg = args.indexOf('--ids'), ids = new Set(idsArg >= 0 ? args[idsArg + 1].split(',').map(Number) : []);
const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8')), cols = meta.cols, rows = meta.rows, N = cols * rows;
const f32 = (n) => { const b = fs.readFileSync(path.join(dataDir, n)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const dsm = f32('dsm.f32'), dtm = f32('dtm.f32');
const cls = new Uint8Array(fs.readFileSync(path.join(dataDir, 'cls.u8')));
const bb = fs.readFileSync(path.join(dataDir, 'bid.u16')); const bid = new Uint16Array(bb.buffer.slice(bb.byteOffset, bb.byteOffset + bb.byteLength));
const blds = JSON.parse(fs.readFileSync(path.join(dataDir, 'buildings.json'), 'utf8'));
const tallArg = args.indexOf('--tall'), TALL = tallArg >= 0 ? Number(args[tallArg + 1]) : 25, MINH = 5, JAG = 2.5;
const passesArg = args.indexOf('--passes'), PASSES = passesArg >= 0 ? Number(args[passesArg + 1]) : 8;
const ndviArg = args.indexOf('--ndvi-max'), NDVI_MAX = ndviArg >= 0 ? Number(args[ndviArg + 1]) : 9;      // garde : ne pas aplatir une cellule dont l'infrarouge (position non décalée) indique de la végétation
const irc = NDVI_MAX < 9 ? fs.readFileSync(path.join(dataDir, 'irc.rgb')) : null;
const ndviAt = (i) => { if (!irc) return -1; const nir = irc[i * 3], red = irc[i * 3 + 1]; return (nir - red) / (nir + red + 1); };
const jag = (i) => { const a = dsm[i - 1], b = dsm[i + 1], c = dsm[i - cols], d = dsm[i + cols]; return Math.abs(dsm[i] - (a + b + c + d) / 4); };
if (scan) {
  const cnt = new Map();
  for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
    const i = r * cols + c; if (cls[i] !== C.CANOPY || bid[i] || dsm[i] - dtm[i] < MINH) continue;
    if (jag(i) <= JAG) continue;
    let src = 0;
    for (let dr = -1; dr <= 1 && !src; dr++) for (let dc = -1; dc <= 1; dc++) { const j = i + dr * cols + dc; if (bid[j] && cls[j] === C.BUILDING && dsm[j] - dtm[j] >= TALL) { src = bid[j]; break; } }
    if (src) cnt.set(src, (cnt.get(src) || 0) + 1);
  }
  const top = [...cnt.entries()].sort((a, b) => b[1] - a[1]).slice(0, 25);
  for (const [b, n] of top) { const o = blds[b - 1] || {}; console.log(`bid ${b} : ${n} cellules ; E ${Math.round(o.e)} N ${Math.round(o.n)} ; h ${o.h} ; aire ${Math.round(o.area)} ; ${o.usage || ''} ${o.name || ''}`); }
  process.exit(0);
}
let total = 0;
const conv = new Set();
for (let pass = 0; pass < PASSES; pass++) {
  const adds = [];
  for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) {
    const i = r * cols + c; if (cls[i] !== C.CANOPY || bid[i] || conv.has(i)) continue;
    if (ndviAt(i) > NDVI_MAX) continue;
    let near = false;
    for (let dr = -1; dr <= 1 && !near; dr++) for (let dc = -1; dc <= 1; dc++) { const j = i + dr * cols + dc; if ((bid[j] && ids.has(bid[j]) && cls[j] === C.BUILDING) || conv.has(j)) { near = true; break; } }
    if (near) adds.push(i);
  }
  for (const i of adds) { conv.add(i); }
  total += adds.length; console.log(`passe ${pass + 1} : ${adds.length} cellules`);
  if (!adds.length) break;
}
if (write) {
  for (const i of conv) { dsm[i] = dtm[i]; cls[i] = C.GROUND; }
  fs.writeFileSync(path.join(dataDir, 'dsm.f32'), Buffer.from(dsm.buffer));
  fs.writeFileSync(path.join(dataDir, 'cls.u8'), cls);
  console.log('écrit dsm.f32 et cls.u8 :', conv.size, 'cellules aplaties');
} else console.log('simulation :', total, 'cellules');
