// Champ de « lean » (parallaxe) de l'orthophoto, version 2 : blocs de 250 m, cartes de score S(kx,ky) à pas 0,01, lissage par les voisins.
// Un point au-dessus du sol à la hauteur h apparaît décalé dans l'orthophoto de h*(kx,ky) : E_ortho = E + kx*h, N_ortho = N + ky*h.
// Usage : node lean_field.mjs dataDir [--block 250] [--range 0.30] [--step 0.01] [--hmin 8] [--out lean_field.json]
// Sortie : { block, cell, c0, r0, nbx, nby, k:[{kx,ky,conf,n}] ligne par ligne }  ; helper : makeLean(field) -> (E,N)=>[kx,ky]
import fs from 'node:fs';
import path from 'node:path';
import { openGrid, lum, bilinear } from './win.mjs';

export function makeLean(F) {
  const bx = F.block, nbx = F.nbx, nby = F.nby;
  return (E, N) => {
    const x = (E - F.e0) / bx - 0.5, y = (F.n1 - N) / bx - 0.5;       // coordonnées en blocs, centre de bloc = entier
    const x0 = Math.max(0, Math.min(nbx - 1, Math.floor(x))), y0 = Math.max(0, Math.min(nby - 1, Math.floor(y)));
    const x1 = Math.min(nbx - 1, x0 + 1), y1 = Math.min(nby - 1, y0 + 1);
    const fx = Math.max(0, Math.min(1, x - x0)), fy = Math.max(0, Math.min(1, y - y0));
    const a = F.k[y0 * nbx + x0], b = F.k[y0 * nbx + x1], c = F.k[y1 * nbx + x0], d = F.k[y1 * nbx + x1];
    const kx = (a.kx * (1 - fx) + b.kx * fx) * (1 - fy) + (c.kx * (1 - fx) + d.kx * fx) * fy;
    const ky = (a.ky * (1 - fx) + b.ky * fx) * (1 - fy) + (c.ky * (1 - fx) + d.ky * fx) * fy;
    return [kx, ky];
  };
}

if (import.meta.url === `file://${process.argv[1]}`) main();

function main() {
  const args = process.argv.slice(2);
  const dataDir = path.resolve(args[0]);
  const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
  const B = Number(opt('block', 250)), RANGE = Number(opt('range', 0.30)), STEP = Number(opt('step', 0.01)), HMIN = Number(opt('hmin', 8));
  const g = openGrid(dataDir), { meta } = g, cell = g.cell, win = meta.window;
  const bc = Math.round(B / cell), M = 70;
  const ks = []; for (let v = -RANGE; v <= RANGE + 1e-9; v += STEP) ks.push(Math.round(v * 1000) / 1000);
  const nk = ks.length;
  // grille de blocs alignée sur la fenêtre affichée
  const cA = Math.max(0, Math.floor((win.eMin - g.e0) / cell)), cB = Math.min(g.cols, Math.ceil((win.eMax - g.e0) / cell));
  const rA = Math.max(0, Math.floor((g.n1 - win.nMax) / cell)), rB = Math.min(g.rows, Math.ceil((g.n1 - win.nMin) / cell));
  const nbx = Math.ceil((cB - cA) / bc), nby = Math.ceil((rB - rA) / bc);
  const maps = new Array(nbx * nby).fill(null), counts = new Array(nbx * nby).fill(0);
  const t0 = Date.now();
  for (let by = 0; by < nby; by++) {
    for (let bx = 0; bx < nbx; bx++) {
      const c0 = cA + bx * bc, r0 = rA + by * bc, w = Math.min(bc, cB - c0) + 2 * M, h = Math.min(bc, rB - r0) + 2 * M, cc = c0 - M, rr = r0 - M;
      const dsm = g.f32('dsm.f32', cc, rr, w, h), dtm = g.f32('dtm.f32', cc, rr, w, h), rgb = g.rgb('ortho.rgb', cc, rr, w, h);
      const L = new Float32Array(w * h), Ls = new Float32Array(w * h), G = new Float32Array(w * h);
      for (let i = 0; i < w * h; i++) L[i] = lum(rgb[i * 3], rgb[i * 3 + 1], rgb[i * 3 + 2]);
      for (let y = 1; y < h - 1; y++) for (let x = 1; x < w - 1; x++) { const i = y * w + x; Ls[i] = (L[i] * 4 + L[i - 1] * 2 + L[i + 1] * 2 + L[i - w] * 2 + L[i + w] * 2 + L[i - w - 1] + L[i - w + 1] + L[i + w - 1] + L[i + w + 1]) / 16; }
      for (let y = 2; y < h - 2; y++) for (let x = 2; x < w - 2; x++) {
        const i = y * w + x;
        const gx = (Ls[i - w + 1] + 2 * Ls[i + 1] + Ls[i + w + 1]) - (Ls[i - w - 1] + 2 * Ls[i - 1] + Ls[i + w - 1]);
        const gy = (Ls[i + w - 1] + 2 * Ls[i + w] + Ls[i + w + 1]) - (Ls[i - w - 1] + 2 * Ls[i - w] + Ls[i - w + 1]);
        G[i] = Math.hypot(gx, gy);
      }
      const pts = [];
      for (let y = M; y < h - M; y++) for (let x = M; x < w - M; x++) {
        const i = y * w + x, hh = dsm[i] - dtm[i];
        if (hh < HMIN || hh > 80) continue;
        const d = dsm[i];
        if (d - dsm[i - 2] >= 3 || d - dsm[i + 2] >= 3 || d - dsm[i - 2 * w] >= 3 || d - dsm[i + 2 * w] >= 3) pts.push(x, y, hh);
      }
      const n = pts.length / 3; counts[by * nbx + bx] = n;
      if (n < 150) continue;
      const stride = Math.max(1, Math.floor(n / 12000));
      const S = new Float32Array(nk * nk);
      let used = 0;
      for (let p = 0; p < n; p += stride) {
        const x = pts[p * 3], y = pts[p * 3 + 1], hh = pts[p * 3 + 2]; used++;
        for (let iy = 0; iy < nk; iy++) { const yy = y - (ks[iy] * hh) / cell; for (let ix = 0; ix < nk; ix++) S[iy * nk + ix] += bilinear(G, w, h, x + (ks[ix] * hh) / cell, yy); }
      }
      let mean = 0; for (let i = 0; i < S.length; i++) { S[i] /= used; mean += S[i]; } mean /= S.length;
      for (let i = 0; i < S.length; i++) S[i] = S[i] / mean - 1;       // contraste relatif (indépendant du nombre de points)
      maps[by * nbx + bx] = S;
    }
    console.log(`ligne de blocs ${by + 1}/${nby} (${((Date.now() - t0) / 1000).toFixed(0)} s)`);
  }
  // combinaison avec les voisins (poids 1 pour le bloc, 0,35 pour les 8 voisins) puis pic
  const out = { block: B, cell, e0: g.e0 + cA * cell, n1: g.n1 - rA * cell, nbx, nby, range: RANGE, step: STEP, hmin: HMIN, raw: [], k: [] };
  const peak = (S) => { let best = -1e9, bi = 0; for (let i = 0; i < S.length; i++) if (S[i] > best) { best = S[i]; bi = i; } let sec = -1e9; const bx = bi % nk, by = (bi / nk) | 0; for (let i = 0; i < S.length; i++) { const dx = (i % nk) - bx, dy = ((i / nk) | 0) - by; if (Math.hypot(dx, dy) > 5 && S[i] > sec) sec = S[i]; } return { kx: ks[bi % nk], ky: ks[(bi / nk) | 0], v: best, sec }; };
  for (let by = 0; by < nby; by++) for (let bx = 0; bx < nbx; bx++) {
    const own = maps[by * nbx + bx];
    if (own) { const p = peak(own); out.raw.push({ kx: p.kx, ky: p.ky, v: +p.v.toFixed(3), sec: +p.sec.toFixed(3), n: counts[by * nbx + bx] }); } else out.raw.push(null);
    const tot = new Float32Array(nk * nk); let wsum = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const x = bx + dx, y = by + dy; if (x < 0 || y < 0 || x >= nbx || y >= nby) continue;
      const m = maps[y * nbx + x]; if (!m) continue;
      const wgt = dx === 0 && dy === 0 ? 1 : 0.35; wsum += wgt;
      for (let i = 0; i < tot.length; i++) tot[i] += wgt * m[i];
    }
    if (!wsum) { out.k.push({ kx: NaN, ky: NaN, conf: 0, n: 0 }); continue; }
    for (let i = 0; i < tot.length; i++) tot[i] /= wsum;
    const p = peak(tot);
    out.k.push({ kx: p.kx, ky: p.ky, conf: +Math.max(0, Math.min(1, (p.v - Math.max(0, p.sec)) / Math.max(0.05, p.v))).toFixed(2), v: +p.v.toFixed(3), n: counts[by * nbx + bx] });
  }
  // trous (aucun bâtiment haut) : moyenne pondérée des blocs valides par distance (rayon 6 blocs), sinon médiane globale
  const valid = out.k.filter((q) => Number.isFinite(q.kx));
  const med = (a) => { a = [...a].sort((x, y) => x - y); return a[a.length >> 1]; };
  const gk = [med(valid.map((q) => q.kx)), med(valid.map((q) => q.ky))];
  const filled = out.k.map((q, i) => {
    if (Number.isFinite(q.kx)) return q;
    const bx = i % nbx, by = (i / nbx) | 0; let sx = 0, sy = 0, sw = 0;
    for (let y = 0; y < nby; y++) for (let x = 0; x < nbx; x++) { const o = out.k[y * nbx + x]; if (!Number.isFinite(o.kx)) continue; const d = Math.hypot(x - bx, y - by); if (d > 6) continue; const wgt = 1 / (1 + d * d); sx += wgt * o.kx; sy += wgt * o.ky; sw += wgt; }
    return sw ? { kx: sx / sw, ky: sy / sw, conf: 0, n: 0, filled: true } : { kx: gk[0], ky: gk[1], conf: 0, n: 0, filled: true };
  });
  out.k = filled;
  out.globalMedian = gk;
  fs.writeFileSync(path.resolve(opt('out', path.join(dataDir, 'lean_field.json'))), JSON.stringify(out));
  const mag = out.k.map((q) => Math.hypot(q.kx, q.ky)).sort((a, b) => a - b);
  console.log(`blocs ${nbx}x${nby} ; médiane globale k = (${gk[0]}, ${gk[1]}) ; |k| médian ${mag[mag.length >> 1].toFixed(3)} ; conf moyenne ${(out.k.reduce((s, q) => s + q.conf, 0) / out.k.length).toFixed(2)} ; blocs remplis ${out.k.filter((q) => q.filled).length}`);
}
