// Structures (aqueduct, walls, viaducts…) classified as "crown" because they are taller than 2 m and are not in the BUILDING layer: the rendering turns them into a wall of foliage.
// Detection: crown cells outside the footprint, ≥ 4 m high, WITHOUT VEGETATION according to the orthophoto infrared (NDVI < 0.10, read at the parallax-shifted position;
// a tree has a high NDVI, stone or a roof does not) and, optionally, with a smooth DSM surface; grouped into connected components of at least 40 m²
// (aqueduct, high retaining walls, recent buildings missing from BD TOPO). Each component becomes a "building" added
// at the end of buildings.json (nature "Ouvrage"): same walls, same measured roof albedo, same architecture profiles as the other buildings.
// Usage: node fix_structures.mjs dataDir --scan           (lists the components, modifies nothing)
//        node fix_structures.mjs dataDir --write          (backs up cls.u8, bid.u16, buildings.json into <dataDir>/../bak-v1/data-before-structures/ then writes)
// Order in the pipeline: prepare → fix_overhang → fix_facade_noise → fix_structures → colorize → walls.
import fs from 'node:fs';
import path from 'node:path';
import { C } from './classes.mjs';
import { makeLean } from './lean_field.mjs';

const args = process.argv.slice(2), dataDir = path.resolve(args[0]), write = args.includes('--write');
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? Number(args[i + 1]) : d; };
const MINH = opt('minh', 4), SMOOTH = opt('smooth', 9), MINAREA = opt('minarea', 40), NDVI_MAX = opt('ndvi', 0.10), ZMIN = opt('zmin', -1e9), ZMAX = opt('zmax', 1e9);
const boxArg = args.indexOf('--box') >= 0 ? args[args.indexOf('--box') + 1].split(',').map(Number) : null;      // E0,E1,N0,N1 (L93): restrict detection to an area
const STD = opt('std', 9), DIL = opt('dilate', 0), ZTOL = opt('ztol', 1.5);        // max 5×5 standard deviation (m, 9 = disabled); dilation (cells); elevation tolerance of the dilation (m)        // m, m (9 = no smoothness test), m², –
const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8')), cols = meta.cols, rows = meta.rows, N = cols * rows, cell = meta.cell;
const f32 = (n) => { const b = fs.readFileSync(path.join(dataDir, n)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const dsm = f32('dsm.f32'), dtm = f32('dtm.f32');
const cls = new Uint8Array(fs.readFileSync(path.join(dataDir, 'cls.u8')));
const bb = fs.readFileSync(path.join(dataDir, 'bid.u16')); const bid = new Uint16Array(bb.buffer.slice(bb.byteOffset, bb.byteOffset + bb.byteLength));
const blds = JSON.parse(fs.readFileSync(path.join(dataDir, 'buildings.json'), 'utf8'));
if (blds.some((b) => b.nature === 'Ouvrage')) { console.log('"Ouvrage" entries already exist in buildings.json: rerun prepare before starting again'); process.exit(1); }

// 1) cellules candidates
const irc = fs.readFileSync(path.join(dataDir, 'irc.rgb'));                       // 3 bytes per cell (R = near infrared, G = red), same grid as the DSM
const leanAt = makeLean(JSON.parse(fs.readFileSync(path.join(dataDir, 'lean_field.json'), 'utf8')));
const cand = new Uint8Array(N); let nc = 0;
for (let r = 2; r < rows - 2; r++) for (let c = 2; c < cols - 2; c++) {
  const i = r * cols + c;
  if (cls[i] !== C.CANOPY || bid[i]) continue;
  const hh = dsm[i] - dtm[i]; if (hh < MINH) continue;
  const d = dsm[i];
  if (d < ZMIN || d > ZMAX) continue;                                              // absolute elevation of the top (an aqueduct deck stays almost level)
  if (boxArg) { const E = meta.e0 + (c + 0.5) * cell, Nn = meta.n1 - (r + 0.5) * cell; if (E < boxArg[0] || E > boxArg[1] || Nn < boxArg[2] || Nn > boxArg[3]) continue; }
  if (STD < 9) { let sm = 0, sq = 0; for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) { const v = dsm[i + dr * cols + dc]; sm += v; sq += v * v; } const mean = sm / 25; if (sq / 25 - mean * mean > STD * STD) continue; }
  if (SMOOTH < 9) { const s = Math.max(Math.abs(d - dsm[i - 1]), Math.abs(d - dsm[i + 1]), Math.abs(d - dsm[i - cols]), Math.abs(d - dsm[i + cols])); if (s >= SMOOTH) continue; }
  if (NDVI_MAX >= 1) { cand[i] = 1; nc++; continue; }                               // no infrared test
  const [kx, ky] = leanAt(meta.e0 + (c + 0.5) * cell, meta.n1 - (r + 0.5) * cell), hc = Math.min(hh, 80);
  const sx = Math.round(c + (kx * hc) / cell), sy = Math.round(r - (ky * hc) / cell);
  if (sx < 0 || sy < 0 || sx >= cols || sy >= rows) continue;
  const o = (sy * cols + sx) * 3, nir = irc[o], red = irc[o + 1];
  if (nir + red < 60) continue;                                                    // too dark (shadow): NDVI unreliable, we keep "vegetation"
  if ((nir - red) / (nir + red + 1) < NDVI_MAX) { cand[i] = 1; nc++; }
}
console.log('tall crown cells without vegetation:', nc);

// 2) composantes connexes (8 voisins)
let qcap = 1 << 20, queue = new Int32Array(qcap);
const comps = [];
for (let s = 0; s < N; s++) {
  if (cand[s] !== 1) continue;
  let qn = 0; queue[qn++] = s; cand[s] = 2;
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, hmax = 0, hsum = 0;
  for (let q = 0; q < qn; q++) {
    const i = queue[q], c = i % cols, r = (i / cols) | 0, h = dsm[i] - dtm[i];
    sx += c; sy += r; sxx += c * c; syy += r * r; sxy += c * r; hsum += h; if (h > hmax) hmax = h;
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
      if (!dr && !dc) continue; const j = i + dr * cols + dc;
      if (j >= 0 && j < N && cand[j] === 1) { cand[j] = 2; if (qn === qcap) { qcap *= 2; const a = new Int32Array(qcap); a.set(queue); queue = a; } queue[qn++] = j; }
    }
  }
  if (DIL > 0 && qn * cell * cell >= MINAREA) {                                      // dilation: the edges of the deck are less smooth than its core
    let zs = 0; for (let q = 0; q < qn; q++) zs += dsm[queue[q]]; const zc = zs / qn, q0 = qn;
    for (let pass = 0; pass < DIL; pass++) {
      const from = pass === 0 ? 0 : q0, to = qn, lo = qn;
      for (let q = pass === 0 ? 0 : lastStart; q < to; q++) {
        const i = queue[q], c = i % cols, r = (i / cols) | 0;
        for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) {
          const j = i + dr * cols + dc, cc = c + dc, rr = r + dr; if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
          if (cand[j] === 2 || cand[j] === 3 || cls[j] !== C.CANOPY || bid[j] || Math.abs(dsm[j] - zc) > ZTOL) continue;
          cand[j] = 3; if (qn === qcap) { qcap *= 2; const a = new Int32Array(qcap); a.set(queue); queue = a; } queue[qn++] = j; hsum += dsm[j] - dtm[j]; sx += cc; sy += rr; sxx += cc * cc; syy += rr * rr; sxy += cc * rr;
        }
      }
      var lastStart = lo;
    }
  }
  const area = qn * cell * cell;
  if (area < MINAREA) continue;
  const mx = sx / qn, my = sy / qn, vxx = sxx / qn - mx * mx, vyy = syy / qn - my * my, vxy = sxy / qn - mx * my;
  const tr = vxx + vyy, dt = Math.sqrt(Math.max(0, (vxx - vyy) ** 2 / 4 + vxy * vxy)), l1 = tr / 2 + dt, l2 = Math.max(0, tr / 2 - dt);
  comps.push({ cells: Int32Array.from(queue.subarray(0, qn)), area, len: 4 * Math.sqrt(l1) * cell, wid: 4 * Math.sqrt(l2) * cell, hmax, hmean: hsum / qn, e: meta.e0 + (mx + 0.5) * cell, n: meta.n1 - (my + 0.5) * cell });
}
comps.sort((a, b) => b.area - a.area);
console.log(`${comps.length} ouvrages (≥ ${MINAREA} m²) :`);
for (const k of comps.slice(0, 40)) console.log(`  E ${Math.round(k.e)} N ${Math.round(k.n)} : ${Math.round(k.area)} m², long ${k.len.toFixed(0)} m × larg ${k.wid.toFixed(0)} m, haut ${k.hmean.toFixed(1)}-${k.hmax.toFixed(1)} m`);
if (!write) process.exit(0);

// 3) backup then write: one "Ouvrage" building per component (identifiers appended afterwards: those of existing buildings do not change)
const bak = path.join(path.dirname(dataDir), 'bak-v1', 'data-before-structures'); fs.mkdirSync(bak, { recursive: true });
for (const f of ['cls.u8', 'bid.u16', 'buildings.json']) fs.copyFileSync(path.join(dataDir, f), path.join(bak, f));
let id = blds.length, cellsOut = 0;
if (id + comps.length > 65000) { console.log('too many buildings for a 16-bit identifier'); process.exit(1); }
for (const k of comps) {
  id++;
  blds.push({ id: 'ouvrage-' + id, e: Math.round(k.e * 10) / 10, n: Math.round(k.n * 10) / 10, area: Math.round(k.area), h: Math.round(k.hmean * 10) / 10, light: false, floors: null, tile: 0, usage: 'Ouvrage', nature: 'Ouvrage', len: Math.round(k.len), wid: Math.round(k.wid) });
  for (const i of k.cells) { bid[i] = id; cls[i] = C.BUILDING; cellsOut++; }
}
fs.writeFileSync(path.join(dataDir, 'cls.u8'), cls);
fs.writeFileSync(path.join(dataDir, 'bid.u16'), Buffer.from(bid.buffer));
fs.writeFileSync(path.join(dataDir, 'buildings.json'), JSON.stringify(blds));
console.log(`written: ${comps.length} structures, ${cellsOut} cells; backup in ${bak}`);
