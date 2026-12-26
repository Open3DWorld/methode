// Estimation du soleil de l'orthophoto, version 2 : balayage COMPLET de l'azimut (0-360°, pas 5°) et de la hauteur (20-85°, pas 5°),
// puis affinement local. Critère = séparation (d de Cohen) entre luminance des pixels de l'ortho à l'ombre calculée et éclairés,
// sur le sol « ordinaire » (chaussée, sol, place, parking, hors véhicules), restreint aux cellules qui peuvent être à l'ombre.
// Usage : node sun_probe2.mjs dataDir [--out sun2.json] [--only i,j] [--heat]    (--heat : imprime la carte d'azimut x hauteur de la tuile)
import fs from 'node:fs';
import path from 'node:path';
import { openGrid, lum } from './win.mjs';
import { shadowMask } from './shadow.mjs';
import { C } from './classes.mjs';

const args = process.argv.slice(2);
const dataDir = path.resolve(args[0]);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const heat = args.includes('--heat');
const g = openGrid(dataDir), { meta } = g, win = meta.window, cell = g.cell;
const T = 1000, MARG = 160, F = 2;
const AZ = [], EL = [];
for (let a = 0; a < 360; a += 5) AZ.push(a);
for (let e = 20; e <= 85; e += 5) EL.push(e);

function open5(src, w, h) {
  const a = new Float32Array(src.length), b = new Float32Array(src.length), k = 1;
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { let v = 1e9; for (let d = -k; d <= k; d++) { const x = src[r * w + Math.min(w - 1, Math.max(0, c + d))]; if (x < v) v = x; } a[r * w + c] = v; }
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { let v = 1e9; for (let d = -k; d <= k; d++) { const x = a[Math.min(h - 1, Math.max(0, r + d)) * w + c]; if (x < v) v = x; } b[r * w + c] = v; }
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { let v = -1e9; for (let d = -k; d <= k; d++) { const x = b[r * w + Math.min(w - 1, Math.max(0, c + d))]; if (x > v) v = x; } a[r * w + c] = v; }
  for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) { let v = -1e9; for (let d = -k; d <= k; d++) { const x = a[Math.min(h - 1, Math.max(0, r + d)) * w + c]; if (x > v) v = x; } b[r * w + c] = v; }
  return b;
}

const result = { tiles: [] };
const only = opt('only', null);
const [partI, partN] = opt('part', '0/1').split('/').map(Number);
let tileIdx = -1;
for (let E = meta.e0; E < meta.e1; E += T) {
  for (let N = meta.n0; N < meta.n1; N += T) {
    if (E + T < win.eMin || E > win.eMax || N + T < win.nMin || N > win.nMax) continue;
    tileIdx++;
    if (tileIdx % partN !== partI) continue;
    if (only && only !== `${(E - meta.e0) / T},${(N - meta.n0) / T}`) continue;
    const c0 = Math.round((E - g.e0) / cell) - Math.round(MARG / cell), r0 = Math.round((g.n1 - (N + T)) / cell) - Math.round(MARG / cell);
    const W = Math.round((T + 2 * MARG) / cell), w = W / F;
    const dsm = g.f32('dsm.f32', c0, r0, W, W), dtm = g.f32('dtm.f32', c0, r0, W, W), cls = g.u8('cls.u8', c0, r0, W, W), veh = g.u8('veh.u8', c0, r0, W, W), rgb = g.rgb('ortho.rgb', c0, r0, W, W);
    const s = new Float32Array(w * w), Y = new Float32Array(w * w), R = new Float32Array(w * w), G = new Float32Array(w * w), B = new Float32Array(w * w), ok = new Uint8Array(w * w);
    const mg = Math.round(MARG / cell / F);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) {
      let mx = -1e9, ly = 0, lr = 0, lg = 0, lb = 0, good = 1;
      for (let dy = 0; dy < F; dy++) for (let dx = 0; dx < F; dx++) {
        const i = (y * F + dy) * W + x * F + dx;
        if (dsm[i] > mx) mx = dsm[i];
        lr += rgb[i * 3]; lg += rgb[i * 3 + 1]; lb += rgb[i * 3 + 2];
        const k = cls[i];
        if (!(k === C.ROAD || k === C.GROUND || k === C.PED || k === C.PARKING) || dsm[i] - dtm[i] > 0.4 || veh[i] !== 0) good = 0;
      }
      const i = y * w + x; s[i] = mx; R[i] = lr / 4; G[i] = lg / 4; B[i] = lb / 4; Y[i] = lum(R[i], G[i], B[i]);
      ok[i] = good && x >= mg && x < w - mg && y >= mg && y < w - mg ? 1 : 0;
    }
    const so = open5(s, w, w);
    const stat = (az, el) => {
      const m = shadowMask(so, w, w, cell * F, az, el, 0.15);
      let n1 = 0, s1 = 0, q1 = 0, n0 = 0, s0 = 0, q0 = 0;
      for (let i = 0; i < m.length; i++) { if (!ok[i]) continue; const y = Y[i]; if (m[i]) { n1++; s1 += y; q1 += y * y; } else { n0++; s0 += y; q0 += y * y; } }
      if (n1 < 1200 || n0 < 1200) return null;
      const m1 = s1 / n1, m0 = s0 / n0, v1 = q1 / n1 - m1 * m1, v0 = q0 / n0 - m0 * m0, sp = Math.sqrt((v1 * n1 + v0 * n0) / (n1 + n0));
      return { az, el, d: (m0 - m1) / sp, litY: m0, shY: m1, frac: n1 / (n1 + n0), n1, n0 };
    };
    const grid = [];
    for (const az of AZ) for (const el of EL) { const st = stat(az, el); if (st) grid.push(st); }
    grid.sort((a, b) => b.d - a.d);
    if (!grid.length) { console.log(`tuile ${E},${N} : aucune hypothèse exploitable`); continue; }
    let best = grid[0];
    for (let da = -4; da <= 4; da++) for (let de = -4; de <= 4; de++) { if (!da && !de) continue; const st = stat(best.az + da, best.el + de); if (st && st.d > best.d) best = st; }
    // moyennes par canal sur les cellules ok, à l'ombre / éclairées, au meilleur soleil
    const m = shadowMask(so, w, w, cell * F, best.az, best.el, 0.15);
    const acc = { lit: [0, 0, 0, 0], sh: [0, 0, 0, 0] };
    for (let i = 0; i < m.length; i++) { if (!ok[i]) continue; const a = m[i] ? acc.sh : acc.lit; a[0] += R[i]; a[1] += G[i]; a[2] += B[i]; a[3]++; }
    const rat = [0, 1, 2].map((k) => (acc.lit[k] / acc.lit[3]) / (acc.sh[k] / acc.sh[3]));
    // 2e meilleur à plus de 15° d'écart (ambiguïté)
    let second = null; for (const st of grid) { const dAz = Math.min(Math.abs(st.az - best.az), 360 - Math.abs(st.az - best.az)); if (dAz > 15 || Math.abs(st.el - best.el) > 15) { second = st; break; } }
    result.tiles.push({ e: E, n: N, best: { az: best.az, el: best.el, d: +best.d.toFixed(2), litY: +best.litY.toFixed(0), shY: +best.shY.toFixed(0), frac: +best.frac.toFixed(2) }, ratioRGB: rat.map((v) => +v.toFixed(3)), second: second && { az: second.az, el: second.el, d: +second.d.toFixed(2) } });
    console.log(`tuile ${E},${N} : az ${best.az}° el ${best.el}° d=${best.d.toFixed(2)} (éclairé ${best.litY.toFixed(0)} / ombre ${best.shY.toFixed(0)}) ratio RVB ${rat.map((v) => v.toFixed(2)).join('/')} ; autre pic : ${second ? second.az + '/' + second.el + ' d=' + second.d.toFixed(2) : '-'}`);
    if (heat) {
      console.log('   d (x10) ; lignes = hauteur, colonnes = azimut par 20° (de 0 à 340)');
      for (let el = 85; el >= 20; el -= 5) console.log('   ' + String(el).padStart(2) + '° ' + AZ.filter((a) => a % 20 === 0).map((a) => { const st = grid.find((q) => q.az === a && q.el === el); return st ? String(Math.round(st.d * 10)).padStart(3) : '  .'; }).join(' '));
    }
  }
}
fs.writeFileSync(path.resolve(opt('out', path.join(dataDir, 'sun2.json'))), JSON.stringify(result, null, 1));
console.log('écrit', opt('out', path.join(dataDir, 'sun2.json')));
