// Caméra isométrique commune au rendu, au constructeur de pyramide et à la fiche meta.json du visualiseur.
// Formules (E,N,Z en Lambert-93, mètres) :
//   dE = sin(cap), dN = cos(cap) ; sx = (E-Cx)*dN - (N-Cy)*dE ; sy = (E-Cx)*sinT*dE + (N-Cy)*sinT*dN + (Z-Cz)*cosT
//   pixel image :  i = (sx - sxL) * ppm ,  j = (syT - sy) * ppm      (le pixel k couvre [k, k+1[ )
import fs from 'node:fs';
import path from 'node:path';

export function computeCamera(dataDir, { heading = 315, elev = 30, ppm = 2, slabDepth = 14, slab = true } = {}) {
  const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8'));
  const stats = JSON.parse(fs.readFileSync(path.join(dataDir, 'stats.json'), 'utf8'));
  const win = meta.window, { cols, cell, e0, n1, rows } = meta;
  const h = (heading * Math.PI) / 180, th = (elev * Math.PI) / 180;
  const dE = Math.sin(h), dN = Math.cos(h), sinT = Math.sin(th), cosT = Math.cos(th);
  const zmax = stats.zmax + 1;
  const zmin = (slab ? stats.dtmWinMin - slabDepth : stats.zmin) - 1;
  const Cx = (win.eMin + win.eMax) / 2, Cy = (win.nMin + win.nMax) / 2;
  const c = Math.min(Math.max(Math.floor((Cx - e0) / cell), 0), cols - 1), r = Math.min(Math.max(Math.floor((n1 - Cy) / cell), 0), rows - 1);
  const fd = fs.openSync(path.join(dataDir, 'dtm.f32'), 'r');
  const b = Buffer.alloc(4); fs.readSync(fd, b, 0, 4, (r * cols + c) * 4); fs.closeSync(fd);
  const Cz = b.readFloatLE(0);
  const screenOf = (E, N, Z) => [(E - Cx) * dN + (N - Cy) * -dE, (E - Cx) * sinT * dE + (N - Cy) * sinT * dN + (Z - Cz) * cosT];
  const pts = [];
  for (const E of [win.eMin, win.eMax]) for (const N of [win.nMin, win.nMax]) for (const Z of [zmin + 1, zmax - 1]) pts.push(screenOf(E, N, Z));
  const sxL = Math.min(...pts.map((p) => p[0])), sxR = Math.max(...pts.map((p) => p[0]));
  const syT = Math.max(...pts.map((p) => p[1])), syB = Math.min(...pts.map((p) => p[1]));
  return { heading, elev, ppm, slabDepth, Cx, Cy, Cz, dE, dN, sinT, cosT, tanT: Math.tan(th), zmax, zmin, sxL, sxR, syT, syB,
    width: Math.round((sxR - sxL) * ppm), height: Math.round((syT - syB) * ppm), window: win };
}

/** Projette (E,N,Z) -> [i,j] pixels de l'image pleine résolution. */
export function project(cam, E, N, Z) {
  const sx = (E - cam.Cx) * cam.dN - (N - cam.Cy) * cam.dE;
  const sy = (E - cam.Cx) * cam.sinT * cam.dE + (N - cam.Cy) * cam.sinT * cam.dN + (Z - cam.Cz) * cam.cosT;
  return [(sx - cam.sxL) * cam.ppm, (cam.syT - sy) * cam.ppm];
}

if (import.meta.url === `file://${process.argv[1]}`) {
  const cam = computeCamera(process.argv[2], { ppm: Number(process.argv[3] || 2) });
  console.log(JSON.stringify(cam, null, 1));
}
