// Non-vegetation objects classified as "canopy": prepare.mjs classifies as CANOPY every cell > 2 m outside buildings; colorize.mjs then paints most of them green (median canopy color),
// which turns covered terraces, awnings, parasols, kiosks, masts and bridge parapets / deck sides into "trees".
// The orthophoto infrared does NOT separate trees from objects here (a forest has an NDVI of −0.1 there, like an awning): we use context and brightness.
//   Rule A (bridges): growth from BRIDGE class cells, up to --bridge-rings (4) cells, into CANOPY cells (outside buildings) whose DSM does not exceed the deck's by more than 1.2 m
//                     (parapet, deck edge, side face descending toward the water); a tree taller than the deck is not touched.
//   Rule B (bright objects): CANOPY cell whose orthophoto brightness (read at the perspective-shifted position) is ≥ --lum (185) AND height ≤ --hmax (7 m: awnings, furniture, sides; bright crowns of tall trees and cypresses remain trees) AND 5×5 neighborhood mostly bright (≥ --maj 0.7 of the
//                     canopy cells; fewer than 6 neighboring canopy cells: decision on the cell alone). Trees in parks, avenues and woods have 2-3% of such bright pixels.
// Rule B: class OBJECT (12), painted with its color measured by colorize.mjs. Rule A: class DECK (13), painted with the color of the neighboring deck (a thin parapet would sample the neighboring vegetation).
// Step 2 of rule A: flat extension up to --deck-rings (16) cells.
// Usage : node fix_objects.mjs dataDir [--write] [--hmax 7] [--lum 185] [--maj 0.7] [--bridge-rings 4] [--list out.json]
//   Run AFTER fix_roof_edges.mjs and BEFORE colorize.mjs (back up cls.u8 before --write; colorize and walls must be rerun).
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
const sel = new Uint8Array(N);        // 1 = rule A, 2 = rule B
// ---- rule A: decks ----------------------------------------------------------------------------------------------
let nA = 0; { let cur = [];
  for (let r = 1; r < rows - 1; r++) for (let c = 1; c < cols - 1; c++) { const i = r * cols + c; if (cls[i] === C.BRIDGE) cur.push(i); }
  const lvl = new Float32Array(0); const deck = new Map();           // original deck level per absorbed cell (Map: few cells)
  for (const i of cur) deck.set(i, dsm[i]);
  for (let k = 1; k <= RINGS && cur.length; k++) { const nxt = [];
    for (const i of cur) { const D = deck.get(i), r0 = (i / cols) | 0, c0 = i % cols; if (r0 < 3 || r0 >= rows - 3 || c0 < 3 || c0 >= cols - 3) continue;
      for (const o of OFF) { const j = i + o; if (sel[j] || cls[j] !== C.CANOPY || bid[j]) continue; if (dsm[j] > D + 1.2) continue; sel[j] = 1; deck.set(j, D); nxt.push(j); nA++; } }
    cur = nxt; }
  // step 2: the deck can be wider than its BD TOPO footprint (interchange, viaduct); we extend up to --deck-rings (16 = 8 m) cells, but only over a FLAT surface at deck height
  // (deviation from deck level ≤ 0.7 m and local 3×3 range ≤ 0.7 m): a tree crown is rough, a deck is smooth
  const flat = (j) => { let mn = 1e9, mx = -1e9; for (const o of OFF) { const z = dsm[j + o]; if (z < mn) mn = z; if (z > mx) mx = z; } return mx - mn <= 0.7; };
  let front = [...deck.keys()].filter((i) => sel[i] === 1);
  for (let k = RINGS + 1; k <= DECK_RINGS && front.length; k++) { const nxt = [];
    for (const i of front) { const D = deck.get(i), r0 = (i / cols) | 0, c0 = i % cols; if (r0 < 3 || r0 >= rows - 3 || c0 < 3 || c0 >= cols - 3) continue;
      for (const o of OFF) { const j = i + o; if (sel[j] || cls[j] !== C.CANOPY || bid[j]) continue; if (Math.abs(dsm[j] - D) > 0.7 || !flat(j)) continue; sel[j] = 1; deck.set(j, D); nxt.push(j); nA++; } }
    front = nxt; } }
console.log(`rule A (decks): ${nA} cells`);
// ---- rule B: bright objects -------------------------------------------------------------------------------------------
const bright = new Uint8Array(N); let nCan = 0, nBright = 0;
for (let r = 3; r < rows - 3; r++) for (let c = 3; c < cols - 3; c++) { const i = r * cols + c; if (cls[i] !== C.CANOPY || bid[i]) continue; nCan++; bright[i] = (dsm[i] - dtm[i]) <= HMAX && lumAt(c, r, dsm[i] - dtm[i]) >= LUM ? 2 : 1; if (bright[i] === 2) nBright++; }
let nB = 0, drop = 0; const byH = [0, 0, 0, 0, 0, 0];
for (let r = 3; r < rows - 3; r++) for (let c = 3; c < cols - 3; c++) { const i = r * cols + c; if (bright[i] !== 2 || sel[i]) continue;
  let can = 0, br = 0; for (let dr = -2; dr <= 2; dr++) { const o = i + dr * cols; for (let dc = -2; dc <= 2; dc++) { const m = bright[o + dc]; if (m) { can++; if (m === 2) br++; } } }
  if (can < 6 || br / can >= MAJ) { sel[i] = 2; nB++; byH[Math.min(5, Math.floor((dsm[i] - dtm[i]) / 3))]++; } else drop++; }
console.log(`rule B (bright objects, lum ≥ ${LUM}): ${nB} cells out of ${nCan} canopy cells (${(100 * nB / nCan).toFixed(2)} %); bright cells rejected by neighborhood: ${drop}; by height (0-3, 3-6, 6-9, 9-12, 12-15, ≥ 15 m): ${byH.join(' ')}`);
// ---- components for the report ---------------------------------------------------------------------------------------
const seen = new Uint8Array(N), comps = [];
for (let s0 = 0; s0 < N; s0++) { if (!sel[s0] || seen[s0]) continue; const st = [s0]; seen[s0] = 1; let n = 0, sr = 0, sc = 0, hs = 0, hm = 0, rule = sel[s0];
  while (st.length) { const i = st.pop(); n++; const r = (i / cols) | 0, c = i % cols; sr += r; sc += c; const h = dsm[i] - dtm[i]; hs += h; if (h > hm) hm = h; for (const o of OFF) { const j = i + o; if (sel[j] && !seen[j]) { seen[j] = 1; st.push(j); } } }
  comps.push({ n, rule, E: Math.round(e0 + (sc / n + 0.5) * cell), N: Math.round(n1 - (sr / n + 0.5) * cell), hMean: +(hs / n).toFixed(1), hMax: +hm.toFixed(1) }); }
comps.sort((a, b) => b.n - a.n);
console.log(`composantes : ${comps.length} (A ${comps.filter((q) => q.rule === 1).length}, B ${comps.filter((q) => q.rule === 2).length}) ; ≥ 100 cellules : ${comps.filter((q) => q.n >= 100).length} ; ≥ 1000 : ${comps.filter((q) => q.n >= 1000).length}`);
for (const q of comps.slice(0, 10)) console.log(`  rule ${q.rule === 1 ? 'A' : 'B'}: ${q.n} cells (${(q.n / 4).toFixed(0)} m²) h̄ ${q.hMean} m max ${q.hMax} m; E ${q.E} N ${q.N}`);
if (LIST) fs.writeFileSync(LIST, JSON.stringify(comps));
if (write) { let w = 0; for (let i = 0; i < N; i++) if (sel[i]) { cls[i] = sel[i] === 1 ? C.DECK : C.OBJECT; w++; } fs.writeFileSync(path.join(dir, 'cls.u8'), cls); console.log('written cls.u8:', w, 'cellules (tabliers → DECK, objets clairs → OBJECT)'); }
