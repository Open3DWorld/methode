// Objets non végétaux classés « houppier » : prepare.mjs classe en CANOPY toute cellule > 2 m hors bâti ; colorize.mjs peint ensuite en vert (couleur médiane des houppiers) la plupart d'entre elles,
// ce qui transforme en « arbres » les terrasses couvertes, auvents, parasols, kiosques, mâts et les parapets / flancs de tablier des ponts.
// L'infrarouge de l'orthophoto ne sépare PAS arbres et objets ici (une forêt y a un NDVI de −0,1 comme un auvent) : on utilise le contexte et la luminosité.
//   Règle A (ponts) : croissance depuis les cellules de classe BRIDGE, jusqu'à --bridge-rings (4) cellules, dans les cellules CANOPY (hors bâti) dont le MNS ne dépasse pas celui du tablier de plus de 1,2 m
//                     (parapet, bord de tablier, face latérale qui descend vers l'eau) ; un arbre plus haut que le tablier n'est pas touché.
//   Règle B (objets clairs) : cellule CANOPY dont la luminosité de l'orthophoto (lue à la position décalée par la perspective) est ≥ --lum (185) ET hauteur ≤ --hmax (7 m : auvents, mobilier, flancs ; les cimes claires des grands arbres et les cyprès restent des arbres) ET voisinage 5×5 majoritairement clair (≥ --maj 0,7 des
//                     cellules houppier ; moins de 6 cellules houppier voisines : décision sur la cellule seule). Les arbres des parcs, avenues et bois sont à 2-3 % de pixels aussi clairs.
// Règle B : classe OBJECT (12), peinte avec sa couleur mesurée par colorize.mjs. Règle A : classe DECK (13), peinte avec la couleur du tablier voisin (un parapet fin échantillonnerait la végétation voisine).
// Étape 2 de la règle A : prolongement plat jusqu'à --deck-rings (16) cellules.
// Usage : node fix_objects.mjs dataDir [--write] [--hmax 7] [--lum 185] [--maj 0.7] [--bridge-rings 4] [--list out.json]
//   À lancer APRÈS fix_roof_edges.mjs et AVANT colorize.mjs (sauvegarder cls.u8 avant --write ; colorize et walls sont à relancer).
import fs from 'node:fs';
import path from 'node:path';
import { C } from './classes.mjs';
import { makeLean } from './lean_field.mjs';
const args = process.argv.slice(2), dir = path.resolve(args[0]), write = args.includes('--write');
const opt = (k, d) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : d; };
const HMAX = Number(opt('--hmax', 7)), LUM = Number(opt('--lum', 185)), MAJ = Number(opt('--maj', 0.7)), RINGS = Number(opt('--bridge-rings', 4)), DECK_RINGS = Number(opt('--deck-rings', 16)), LIST = opt('--list', null);
const meta = JSON.parse(fs.readFileSync(path.join(dir, 'meta.json'), 'utf8')), cols = meta.cols, rows = meta.rows, N = cols * rows, cell = meta.cell, e0 = meta.e0, n1 = meta.n1;
const rd = (n, Tc) => { const b = fs.readFileSync(path.join(dir, n)); return new Tc(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const dsm = rd('dsm.f32', Float32Array), dtm = rd('dtm.f32', Float32Array), cls = rd('cls.u8', Uint8Array), bid = rd('bid.u16', Uint16Array);
const ortho = fs.readFileSync(path.join(dir, 'ortho.rgb'));
const leanAt = makeLean(JSON.parse(fs.readFileSync(path.join(dir, 'lean_field.json'), 'utf8')));
const lumAt = (c, r, hh) => { hh = hh < 0.4 ? 0 : hh > 80 ? 80 : hh; let sx = c, sy = r; if (hh > 0) { const [kx, ky] = leanAt(e0 + (c + 0.5) * cell, n1 - (r + 0.5) * cell); sx = c + (kx * hh) / cell; sy = r - (ky * hh) / cell; }
  const x = Math.max(0, Math.min(cols - 1, Math.round(sx))), y = Math.max(0, Math.min(rows - 1, Math.round(sy))), p = (y * cols + x) * 3; return 0.299 * ortho[p] + 0.587 * ortho[p + 1] + 0.114 * ortho[p + 2]; };
const OFF = [-cols - 1, -cols, -cols + 1, -1, 1, cols - 1, cols, cols + 1];
const sel = new Uint8Array(N);        // 1 = règle A, 2 = règle B
// ---- règle A : tabliers ----------------------------------------------------------------------------------------------
let nA = 0; { let cur = [];
  for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) { const i = r * cols + c; if (cls[i] === C.BRIDGE) cur.push(i); }
  const lvl = new Float32Array(0); const deck = new Map();           // niveau du tablier d'origine par cellule absorbée (Map : peu de cellules)
  for (const i of cur) deck.set(i, dsm[i]);
  for (let k = 1; k <= RINGS && cur.length; k++) { const nxt = [];
    for (const i of cur) { const D = deck.get(i), r0 = (i / cols) | 0, c0 = i % cols; if (r0 < 3 || r0 >= rows - 3 || c0 < 3 || c0 >= cols - 3) continue;
      for (const o of OFF) { const j = i + o; if (sel[j] || cls[j] !== C.CANOPY || bid[j]) continue; if (dsm[j] > D + 1.2) continue; sel[j] = 1; deck.set(j, D); nxt.push(j); nA++; } }
    cur = nxt; }
  // étape 2 : le tablier peut être plus large que son emprise BD TOPO (échangeur, viaduc) ; on prolonge jusqu'à --deck-rings (16 = 8 m) cellules, mais seulement sur une surface PLATE à hauteur de tablier
  // (écart au niveau du tablier ≤ 0,7 m et amplitude locale 3×3 ≤ 0,7 m) : un houppier est rugueux, un tablier est lisse
  const flat = (j) => { let mn = 1e9, mx = -1e9; for (const o of OFF) { const z = dsm[j + o]; if (z < mn) mn = z; if (z > mx) mx = z; } return mx - mn <= 0.7; };
  let front = [...deck.keys()].filter((i) => sel[i] === 1);
  for (let k = RINGS + 1; k <= DECK_RINGS && front.length; k++) { const nxt = [];
    for (const i of front) { const D = deck.get(i), r0 = (i / cols) | 0, c0 = i % cols; if (r0 < 3 || r0 >= rows - 3 || c0 < 3 || c0 >= cols - 3) continue;
      for (const o of OFF) { const j = i + o; if (sel[j] || cls[j] !== C.CANOPY || bid[j]) continue; if (Math.abs(dsm[j] - D) > 0.7 || !flat(j)) continue; sel[j] = 1; deck.set(j, D); nxt.push(j); nA++; } }
    front = nxt; } }
console.log(`règle A (tabliers) : ${nA} cellules`);
// ---- règle B : objets clairs -------------------------------------------------------------------------------------------
const bright = new Uint8Array(N); let nCan = 0, nBright = 0;
for (let r = 3; r < rows - 3; r++) for (let c = 3; c < cols - 3; c++) { const i = r * cols + c; if (cls[i] !== C.CANOPY || bid[i]) continue; nCan++; bright[i] = (dsm[i] - dtm[i]) <= HMAX && lumAt(c, r, dsm[i] - dtm[i]) >= LUM ? 2 : 1; if (bright[i] === 2) nBright++; }
let nB = 0, drop = 0; const byH = [0, 0, 0, 0, 0, 0];
for (let r = 3; r < rows - 3; r++) for (let c = 3; c < cols - 3; c++) { const i = r * cols + c; if (bright[i] !== 2 || sel[i]) continue;
  let can = 0, br = 0; for (let dr = -2; dr <= 2; dr++) { const o = i + dr * cols; for (let dc = -2; dc <= 2; dc++) { const m = bright[o + dc]; if (m) { can++; if (m === 2) br++; } } }
  if (can < 6 || br / can >= MAJ) { sel[i] = 2; nB++; byH[Math.min(5, Math.floor((dsm[i] - dtm[i]) / 3))]++; } else drop++; }
console.log(`règle B (objets clairs, lum ≥ ${LUM}) : ${nB} cellules sur ${nCan} houppiers (${(100 * nB / nCan).toFixed(2)} %) ; clairs écartés par le voisinage : ${drop} ; par hauteur (0-3, 3-6, 6-9, 9-12, 12-15, ≥ 15 m) : ${byH.join(' ')}`);
// ---- composantes pour le rapport ---------------------------------------------------------------------------------------
const seen = new Uint8Array(N), comps = [];
for (let s0 = 0; s0 < N; s0++) { if (!sel[s0] || seen[s0]) continue; const st = [s0]; seen[s0] = 1; let n = 0, sr = 0, sc = 0, hs = 0, hm = 0, rule = sel[s0];
  while (st.length) { const i = st.pop(); n++; const r = (i / cols) | 0, c = i % cols; sr += r; sc += c; const h = dsm[i] - dtm[i]; hs += h; if (h > hm) hm = h; for (const o of OFF) { const j = i + o; if (sel[j] && !seen[j]) { seen[j] = 1; st.push(j); } } }
  comps.push({ n, rule, E: Math.round(e0 + (sc / n + 0.5) * cell), N: Math.round(n1 - (sr / n + 0.5) * cell), hMean: +(hs / n).toFixed(1), hMax: +hm.toFixed(1) }); }
comps.sort((a, b) => b.n - a.n);
console.log(`composantes : ${comps.length} (A ${comps.filter((q) => q.rule === 1).length}, B ${comps.filter((q) => q.rule === 2).length}) ; ≥ 100 cellules : ${comps.filter((q) => q.n >= 100).length} ; ≥ 1000 : ${comps.filter((q) => q.n >= 1000).length}`);
for (const q of comps.slice(0, 10)) console.log(`  règle ${q.rule === 1 ? 'A' : 'B'} : ${q.n} cellules (${(q.n / 4).toFixed(0)} m²) h̄ ${q.hMean} m max ${q.hMax} m ; E ${q.E} N ${q.N}`);
if (LIST) fs.writeFileSync(LIST, JSON.stringify(comps));
if (write) { let w = 0; for (let i = 0; i < N; i++) if (sel[i]) { cls[i] = sel[i] === 1 ? C.DECK : C.OBJECT; w++; } fs.writeFileSync(path.join(dir, 'cls.u8'), cls); console.log('écrit cls.u8 :', w, 'cellules (tabliers → DECK, objets clairs → OBJECT)'); }
