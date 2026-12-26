// Walls and roof overhangs of TOWERS (≥ 30 m) left as "canopy": a cell outside the footprint, more than 26 m high, adjacent to a tower whose height is
// almost equal (±1.2 m, measured on the original cell, not on the converted neighbor) is a wall or a cantilever, not a tree
// (e.g. southwest facade of the Hôtel de Ville, 40 m). 10-pass propagation (5 m).
// Usage: node fix_overhang.mjs dataDir [--write]   (without --write: dry run, counting only)
import fs from 'node:fs';
import path from 'node:path';
import { C } from './classes.mjs';
const dataDir = path.resolve(process.argv[2]), write = process.argv.includes('--write');
const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8'));
const cols = meta.cols, rows = meta.rows, N = cols * rows;
const f32 = (n) => { const b = fs.readFileSync(path.join(dataDir, n)); return new Float32Array(b.buffer, b.byteOffset, b.byteLength / 4); };
const dsm = f32('dsm.f32'), dtm = f32('dtm.f32');
const cls = new Uint8Array(fs.readFileSync(path.join(dataDir, 'cls.u8')));
const bb = fs.readFileSync(path.join(dataDir, 'bid.u16')); const bid = new Uint16Array(bb.buffer.slice(bb.byteOffset, bb.byteOffset + bb.byteLength));
const MINH = 26, SRCH = 30, TOL = 1.2, PASSES = 10, conv = new Map();
let cand = [];
for (let i = 0; i < N; i++) if (cls[i] === C.CANOPY && bid[i] === 0 && dsm[i] - dtm[i] >= MINH) cand.push(i);
console.log('candidats (houppier ≥', MINH, 'm outside the extent):', cand.length);
let total = 0; const blocks = new Map();
for (let pass = 0; pass < PASSES && cand.length; pass++) {
  const adds = [];
  for (const i of cand) {
    if (bid[i]) continue;
    const c = i % cols, r = (i / cols) | 0; if (c < 1 || r < 1 || c >= cols - 1 || r >= rows - 1) continue;
    let best = 0, bd = 1e9, bh = 0;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue; const j = i + dr * cols + dc;
      if (bid[j] && cls[j] === C.BUILDING) {
        const cv = conv.get(j), sh = cv !== undefined ? cv : dsm[j];
        if (cv === undefined && dsm[j] - dtm[j] < SRCH) continue;
        const d = Math.abs(dsm[i] - sh); if (d <= TOL && d < bd) { bd = d; best = bid[j]; bh = sh; }
      }
    }
    if (best) adds.push(i, best, bh);
  }
  for (let q = 0; q < adds.length; q += 3) { const i = adds[q]; bid[i] = adds[q + 1]; cls[i] = C.BUILDING; conv.set(i, adds[q + 2]); const c = i % cols, r = (i / cols) | 0; const key = `${Math.floor((meta.e0 + c * meta.cell) / 100) * 100},${Math.floor((meta.n1 - r * meta.cell) / 100) * 100}`; blocks.set(key, (blocks.get(key) || 0) + 1); }
  total += adds.length / 3; console.log(`passe ${pass + 1} : ${adds.length / 3} cellules`);
  if (!adds.length) break;
  cand = cand.filter((i) => !bid[i]);
}
console.log('total converted:', total, '— 100 m blocks (E,N):', [...blocks.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15).map(([k, n]) => `${k}=${n}`).join('  '));
if (write) { fs.writeFileSync(path.join(dataDir, 'cls.u8'), cls); fs.writeFileSync(path.join(dataDir, 'bid.u16'), Buffer.from(bid.buffer)); console.log('written cls.u8 and bid.u16'); }
