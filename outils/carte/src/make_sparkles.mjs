// Points de scintillement sur l'eau (pixels de l'image pleine résolution) pour l'animation du visualiseur.
// Usage : node make_sparkles.mjs dataDir out/sparkles.json [ppm=2]
import fs from 'node:fs';
import path from 'node:path';
import { computeCamera, project } from './camera.mjs';
import { C } from './classes.mjs';

const dataDir = path.resolve(process.argv[2]), outFile = path.resolve(process.argv[3]), ppm = Number(process.argv[4] || 2);
const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8'));
const cam = computeCamera(dataDir, { ppm });
const { cols, rows, cell, e0, n1, window: win } = meta;
const cls = fs.readFileSync(path.join(dataDir, 'cls.u8'));
const fdDtm = fs.openSync(path.join(dataDir, 'dtm.f32'), 'r'), b4 = Buffer.alloc(4);
const hash = (x, y) => { let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return (h ^ (h >>> 16)) >>> 0; };
const pts = [];
const cA = Math.max(0, Math.ceil((win.eMin - e0) / cell)), cB = Math.min(cols, Math.floor((win.eMax - e0) / cell));
const rA = Math.max(0, Math.ceil((n1 - win.nMax) / cell)), rB = Math.min(rows, Math.floor((n1 - win.nMin) / cell));
let water = 0;
for (let r = rA; r < rB; r++) for (let c = cA; c < cB; c++) {
  if (cls[r * cols + c] !== C.WATER) continue;
  water++;
  const h = hash(c, r);
  if (h % 36 !== 0) continue;
  fs.readSync(fdDtm, b4, 0, 4, (r * cols + c) * 4);
  const [i, j] = project(cam, e0 + (c + 0.5) * cell, n1 - (r + 0.5) * cell, b4.readFloatLE(0));
  pts.push([Math.round(i), Math.round(j), (h >>> 8) % 628 / 100, 1 + ((h >>> 20) % 3 === 0 ? 1 : 0)]);
}
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ note: '[i, j, phase (rad), taille px] en pixels de l\'image pleine résolution', pts }));
console.log(`${water} cellules d'eau -> ${pts.length} points -> ${outFile}`);
