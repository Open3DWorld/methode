// Données de la maquette 3D « la maquette 3D » à partir de nos mesures (montpellier-iso/data) :
//   relief  : MNT LiDAR HD 0,5 m -> grille de 4 m par bloc de 512 m (Int16, décimètres au-dessus de ZREF)
//   sol     : texture 1024 px par bloc (0,5 m/px) = couleur de classe (palette Pocket) mêlée à l'orthophoto IGN
//   bâtis   : emprises BD TOPO (batiment.geojson), couleur de façade mesurée (walls.json), toit (colors.json, orthophoto),
//             hauteur LiDAR (médiane MNS − MNT sur l'emprise), base = MNT minimal sous l'emprise
//   arbres  : sommets de houppiers LiDAR (classe 11), 5 m d'écart minimum
//   tram    : research/tram.json (axes BD TOPO alignés, altitude)
// Repère : x = E − 771675, y = N − 6279175 (mètres, Lambert-93), z = altitude − ZREF.
// Usage : node --max-old-space-size=4000 tools/prep3d.mjs <dossier_donnees> <tram.json | -> <outDir>
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
const [DATA, TRAM, OUT] = process.argv.slice(2);
const meta = JSON.parse(fs.readFileSync(path.join(DATA, 'meta.json'), 'utf8'));
const { e0, n1, cell, cols, rows } = meta, [OE, ON] = (process.env.ORIGINE || '771675,6279175').split(',').map(Number), ZREF = 0;
const WIN = meta.window, X0 = WIN.eMin - OE, X1 = WIN.eMax - OE, Y0 = WIN.nMin - ON, Y1 = WIN.nMax - ON;
const CH = 512, NX = Math.ceil((X1 - X0) / CH), NY = Math.ceil((Y1 - Y0) / CH), STEP = 4;
fs.mkdirSync(path.join(OUT, 'ground'), { recursive: true });
const t0 = Date.now(), log = (m) => console.log(`[${((Date.now() - t0) / 1000) | 0} s] ${m}`);
const rd = (f) => fs.readFileSync(path.join(DATA, f));
const dtmB = rd('dtm.f32'), dsmB = rd('dsm.f32'), cls = rd('cls.u8'), alb = rd('alb.rgb'), bidB = rd('bid.u16');
const dtm = new Float32Array(dtmB.buffer, dtmB.byteOffset, cols * rows), dsm = new Float32Array(dsmB.buffer, dsmB.byteOffset, cols * rows);
const bid = new Uint16Array(bidB.buffer, bidB.byteOffset, cols * rows);
log('données chargées');
const idx = (x, y) => { const c = Math.floor((x + OE - e0) / cell), r = Math.floor((n1 - (y + ON)) / cell); return c < 0 || r < 0 || c >= cols || r >= rows ? -1 : r * cols + c; };
const zAt = (x, y) => { const i = idx(x, y); return i < 0 ? 20 : dtm[i]; };

// ---------- relief ----------
const NG = CH / STEP + 1, terrain = Buffer.alloc(NX * NY * NG * NG * 2);
let zmin = 1e9;
for (let cy = 0; cy < NY; cy++) for (let cx = 0; cx < NX; cx++) for (let j = 0; j < NG; j++) for (let i = 0; i < NG; i++) {
  const x = Math.min(X1, X0 + cx * CH + i * STEP), y = Math.min(Y1, Y0 + cy * CH + j * STEP);
  // moyenne 3x3 cellules pour lisser le bruit du MNT
  let s = 0, n = 0; for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) { const k = idx(x + dx * 0.5, y + dy * 0.5); if (k >= 0) { s += dtm[k]; n++; } }
  const z = n ? s / n : 20; zmin = Math.min(zmin, z);
  terrain.writeInt16LE(Math.round((z - ZREF) * 10), ((cy * NX + cx) * NG * NG + j * NG + i) * 2);
}
fs.writeFileSync(path.join(OUT, 'terrain.bin'), terrain);
log(`relief ${NX}×${NY} blocs, grille ${NG}², zmin ${zmin.toFixed(1)}`);

// ---------- sol ----------
const PAL = { 0: [226, 219, 203], 1: [226, 219, 203], 2: [172, 170, 172], 3: [96, 168, 196], 4: [150, 190, 104], 5: [200, 132, 102], 7: [150, 146, 134], 8: [196, 190, 178],
  9: [184, 182, 184], 10: [236, 228, 212], 11: [120, 160, 92], 12: [205, 198, 186], 13: [196, 190, 178] };
const MIX = { 0: .45, 1: .2, 2: .25, 3: .25, 4: .45, 5: .3, 7: .35, 8: .35, 9: .3, 10: .35, 11: .45, 12: .4, 13: .35 };
const PX = 1024, gb = Buffer.alloc(PX * PX * 3);
let ng = 0;
for (let cy = 0; cy < NY; cy++) for (let cx = 0; cx < NX; cx++) {
  for (let j = 0; j < PX; j++) for (let i = 0; i < PX; i++) {
    const x = X0 + cx * CH + (i + .5) * CH / PX, y = Y0 + cy * CH + CH - (j + .5) * CH / PX, k = idx(x, y), o = (j * PX + i) * 3;
    if (k < 0 || x > X1 || y > Y1) { gb[o] = 226; gb[o + 1] = 219; gb[o + 2] = 203; continue; }
    const c = cls[k], p = PAL[c] || PAL[0], m = MIX[c] ?? .4;
    // sous les bâtiments et les houppiers, l'orthophoto montre le toit / la cime : on garde la couleur de classe
    const a = c === 1 ? [226, 219, 203] : [alb[k * 3], alb[k * 3 + 1], alb[k * 3 + 2]];
    for (let q = 0; q < 3; q++) gb[o + q] = Math.max(0, Math.min(255, Math.round(p[q] * (1 - m) + a[q] * m * 1.08)));
  }
  const f = path.join(OUT, 'ground', `${cx}_${cy}.webp`), tmp = path.join(OUT, 'tmp.ppm');
  fs.writeFileSync(tmp, Buffer.concat([Buffer.from(`P6\n${PX} ${PX}\n255\n`), gb]));
  execFileSync('convert', [tmp, '-quality', '82', f]); ng++;
}
try { fs.unlinkSync(path.join(OUT, 'tmp.ppm')); } catch {}
log(`sol : ${ng} textures`);

// ---------- bâtiments ----------
const feats = JSON.parse(fs.readFileSync(path.join(DATA, 'batiment.geojson'), 'utf8')).features;
const blds = JSON.parse(fs.readFileSync(path.join(DATA, 'buildings.json'), 'utf8')), walls = JSON.parse(fs.readFileSync(path.join(DATA, 'walls.json'), 'utf8'));
const roofs = JSON.parse(fs.readFileSync(path.join(DATA, 'colors.json'), 'utf8')).roof;
// hauteur LiDAR par bâtiment : échantillons (1 m) de MNS − MNT sur ses cellules
const NB = blds.length + 1, samp = new Map(), bb = new Int32Array(NB * 4).fill(-1);
for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) { const b = bid[r * cols + c]; if (!b) continue; const o = b * 4;
  if (bb[o] < 0) { bb[o] = c; bb[o + 1] = r; bb[o + 2] = c; bb[o + 3] = r; } else { if (c < bb[o]) bb[o] = c; if (c > bb[o + 2]) bb[o + 2] = c; if (r < bb[o + 1]) bb[o + 1] = r; if (r > bb[o + 3]) bb[o + 3] = r; } }
for (let r = 0; r < rows; r += 2) for (let c = 0; c < cols; c += 2) { const k = r * cols + c, b = bid[k]; if (!b) continue; const h = dsm[k] - dtm[k]; if (!(h > 1.5 && h < 150)) continue; let a = samp.get(b); if (!a) samp.set(b, a = []); if (a.length < 400) a.push(h); }
log(`hauteurs LiDAR : ${samp.size} bâtiments échantillonnés`);
const hex = (p) => p ? '#' + p.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0')).join('') : null;
const chunks = {}; let nb = 0, nHF = 0, hfCells = 0;
const hfParts = []; let hfOff = 0, nPlanes = 0;
// champ de hauteur du toit : grille de 1 m sur l'emprise ; cellule gardée si son centre est dans le bâtiment ;
// hauteur d'un sommet = médiane des MNS des cellules 0,5 m du bâtiment dans un carré de 2 m (lisse antennes et bords)
function roofField(id, base) {
  const o = id * 4, c0 = bb[o] - 2, r0 = bb[o + 1] - 2, c1 = bb[o + 2] + 2, r1_ = bb[o + 3] + 2;
  const nx = Math.ceil((c1 - c0) / 2), ny = Math.ceil((r1_ - r0) / 2); if (nx * ny > 250000) return null;
  const x0 = e0 + c0 * cell - OE, yTop = n1 - r0 * cell - ON;
  const mask = new Uint8Array(nx * ny); let n = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const c = c0 + i * 2 + 1, r = r0 + j * 2 + 1; if (c >= 0 && r >= 0 && c < cols && r < rows && bid[r * cols + c] === id) { mask[j * nx + i] = 1; n++; } }
  if (n < 30) return null;
  // hauteur d'une cellule de 1 m = médiane des MNS des cellules 0,5 m du bâtiment dans une fenêtre de 2 m (garde les marches nettes)
  const zf = new Float32Array(nx * ny).fill(NaN), tmp = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { if (!mask[j * nx + i]) continue; tmp.length = 0; const c = c0 + i * 2, r = r0 + j * 2;
    for (let dr = -2; dr < 4; dr++) for (let dc = -2; dc < 4; dc++) { const cc = c + dc, rr = r + dr; if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue; const k2 = rr * cols + cc; if (bid[k2] === id) tmp.push(dsm[k2]); }
    if (tmp.length) { tmp.sort((a, b) => a - b); const v = tmp[tmp.length >> 1] - ZREF; if (v >= base + 3) zf[j * nx + i] = v; } }   // < 3 m du sol : cour, trottoir, pas du toit
  const { ids, planes } = segmentRoof(zf, nx, ny);
  if (!planes.length) return null;
  const pb = Buffer.alloc(planes.length * 12); planes.forEach((P, r) => { pb.writeFloatLE(P.a, r * 12); pb.writeFloatLE(P.b, r * 12 + 4); pb.writeFloatLE(P.c, r * 12 + 8); });
  const ref = [hfOff, r1(x0), r1(yTop), nx, ny, planes.length];
  hfParts.push(Buffer.from(ids.buffer), pb); hfOff += ids.length * 2 + pb.length; hfCells += n; nPlanes += planes.length;
  return ref;
}
// ---------- reconstruction des toits en PANS PLANS ----------
// z : hauteurs absolues par cellule de 1 m (NaN hors toit) -> lab (n° de pan par cellule, -1 = aucun) + plans z = c + a·u + b·v
// (u, v : coordonnées de cellule, u vers l'est, v vers le sud, centre de la cellule (i, j) en (i + .5, j + .5))
function fitAcc() { return new Float64Array(10); }
function accAdd(A, u, v, z) { A[0]++; A[1] += u; A[2] += v; A[3] += u * u; A[4] += u * v; A[5] += v * v; A[6] += z; A[7] += u * z; A[8] += v * z; A[9] += z * z; }
function accSolve(A) {   // moindres carrés z = a·u + b·v + c (repère centré pour la précision)
  const n = A[0]; if (!n) return null; const mu = A[1] / n, mv = A[2] / n, mz = A[6] / n;
  const suu = A[3] - n * mu * mu, suv = A[4] - n * mu * mv, svv = A[5] - n * mv * mv, suz = A[7] - n * mu * mz, svz = A[8] - n * mv * mz;
  const det = suu * svv - suv * suv; let a = 0, b = 0;
  if (n >= 3 && Math.abs(det) > 1e-6 * Math.max(1, suu * svv)) { a = (suz * svv - svz * suv) / det; b = (svz * suu - suz * suv) / det; }
  return { a, b, c: mz - a * mu - b * mv };
}
function segmentRoof(z, nx, ny) {
  const N = nx * ny, ok = (k) => !Number.isNaN(z[k]);
  // filtre médian 3x3 (antennes, branches, bords mêlés au sol)
  const zm = new Float32Array(N).fill(NaN), t = [];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (!ok(k)) continue; t.length = 0;
    for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const a = i + di, b = j + dj; if (a >= 0 && b >= 0 && a < nx && b < ny && ok(b * nx + a)) t.push(z[b * nx + a]); }
    t.sort((p, q) => p - q); zm[k] = t[t.length >> 1]; }
  z = zm;
  // plan local 5x5 par cellule (voisins du même niveau seulement)
  const la = new Float32Array(N), lb = new Float32Array(N), rms = new Float32Array(N).fill(99);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * nx + i; if (!ok(k)) continue; const A = fitAcc();
    for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const kk = b * nx + a; if (!ok(kk)) continue;
      if (Math.abs(z[kk] - z[k]) > .6 + 1.2 * Math.max(Math.abs(di), Math.abs(dj))) continue; accAdd(A, di, dj, z[kk]); }
    if (A[0] < 6) continue; const p = accSolve(A); la[k] = p.a; lb[k] = p.b;
    let s = 0; for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= nx || b >= ny) continue; const kk = b * nx + a; if (!ok(kk) || Math.abs(z[kk] - z[k]) > .6 + 1.2 * Math.max(Math.abs(di), Math.abs(dj))) continue; const r = z[kk] - (p.a * di + p.b * dj + p.c); s += r * r; }
    rms[k] = Math.sqrt(s / A[0]); }
  const lab = new Int32Array(N).fill(-1), planes = [];
  const U = (k) => k % nx + .5, V = (k) => ((k / nx) | 0) + .5, pz = (P, k) => P.c + P.a * U(k) + P.b * V(k);
  const cosN = (a1, b1, a2, b2) => (a1 * a2 + b1 * b2 + 1) / Math.sqrt((a1 * a1 + b1 * b1 + 1) * (a2 * a2 + b2 * b2 + 1));
  const nb4 = (k) => { const i = k % nx, j = (k / nx) | 0, r = []; if (i > 0) r.push(k - 1); if (i < nx - 1) r.push(k + 1); if (j > 0) r.push(k - nx); if (j < ny - 1) r.push(k + nx); return r; };
  // croissance de régions : graines les plus planes d'abord ; une cellule rejoint le pan si elle est sur son plan (< 35 cm) et orientée pareil (< 18°)
  const order = []; for (let k = 0; k < N; k++) if (ok(k) && rms[k] < .35) order.push(k); order.sort((p, q) => rms[p] - rms[q]);
  const COS = Math.cos(18 * Math.PI / 180);
  for (const s of order) { if (lab[s] >= 0) continue; const R = planes.length;
    let P = { a: la[s], b: lb[s], c: z[s] - la[s] * U(s) - lb[s] * V(s) }; const A = fitAcc(); accAdd(A, U(s), V(s), z[s]);
    const mem = [s], st = [s]; lab[s] = R; let nextFit = 9;
    while (st.length) { const k = st.pop(); for (const n of nb4(k)) { if (lab[n] >= 0 || !ok(n)) continue;
      if (Math.abs(z[n] - pz(P, n)) > .35) continue; if (rms[n] < .5 && cosN(la[n], lb[n], P.a, P.b) < COS) continue;
      lab[n] = R; accAdd(A, U(n), V(n), z[n]); mem.push(n); st.push(n);
      if (mem.length >= nextFit) { P = accSolve(A); nextFit = Math.ceil(nextFit * 1.5); } } }
    if (mem.length < 8) { for (const k of mem) lab[k] = -1; continue; }
    planes.push(accSolve(A)); }
  // cellules restantes (bords, arêtes) : rattachées au pan voisin le plus proche en hauteur
  for (let pass = 0; pass < 12; pass++) { let ch = 0;
    for (let k = 0; k < N; k++) { if (!ok(k) || lab[k] >= 0) continue; let best = -1, br = 1.6;
      for (const n of nb4(k)) { const r = lab[n]; if (r < 0) continue; const d = Math.abs(z[k] - pz(planes[r], k)); if (d < br) { br = d; best = r; } }
      if (best >= 0) { lab[k] = best; ch++; } }
    if (!ch) break; }
  // reste : petits blocs plats (édicules) à leur médiane
  for (let k = 0; k < N; k++) { if (!ok(k) || lab[k] >= 0) continue; const R = planes.length, st = [k], mem = []; lab[k] = R;
    while (st.length) { const q = st.pop(); mem.push(q); for (const n of nb4(q)) if (ok(n) && lab[n] < 0 && Math.abs(z[n] - z[q]) < .6) { lab[n] = R; st.push(n); } }
    const zs = mem.map((q) => z[q]).sort((p, q) => p - q); planes.push({ a: 0, b: 0, c: zs[zs.length >> 1] }); }
  // petits pans (< 10 m²) fondus dans le voisin qui leur ressemble le plus (fin des « croûtes »)
  for (let pass = 0; pass < 4; pass++) {
    const size = new Int32Array(planes.length); for (let k = 0; k < N; k++) if (lab[k] >= 0) size[lab[k]]++;
    let ch = 0;
    for (let k = 0; k < N; k++) { const r = lab[k]; if (r < 0 || size[r] >= 16) continue; let best = -1, br = 1e9;
      for (const n of nb4(k)) { const q = lab[n]; if (q < 0 || q === r || size[q] < 16) continue; const d = Math.abs(z[k] - pz(planes[q], k)); if (d < br) { br = d; best = q; } }
      if (best >= 0 && br < 3) { lab[k] = best; ch++; } }
    if (!ch) break; }
  // ajustement final robuste ; pente < 4° -> pan horizontal à la médiane
  const fit = (r, tol) => { const A = fitAcc(); for (let k = 0; k < N; k++) if (lab[k] === r && (tol == null || Math.abs(z[k] - pz(planes[r], k)) < tol)) accAdd(A, U(k), V(k), z[k]); return A[0] >= 3 ? accSolve(A) : null; };
  for (let r = 0; r < planes.length; r++) { let P = fit(r); if (P) planes[r] = P; P = fit(r, .5); if (P) planes[r] = P;
    if (Math.hypot(planes[r].a, planes[r].b) < .07) { const zs = []; for (let k = 0; k < N; k++) if (lab[k] === r) zs.push(z[k]); zs.sort((p, q) => p - q); if (zs.length) planes[r] = { a: 0, b: 0, c: zs[zs.length >> 1] }; } }
  // pans horizontaux voisins à moins de 40 cm : un seul niveau
  const COS8 = Math.cos(8 * Math.PI / 180), par = planes.map((_, r) => r), find = (r) => { while (par[r] !== r) r = par[r] = par[par[r]]; return r; };
  for (let k = 0; k < N; k++) { const r = lab[k]; if (r < 0) continue; for (const n of [k + 1, k + nx]) { if (n >= N || (n === k + 1 && (k + 1) % nx === 0)) continue; const q = lab[n]; if (q < 0) continue;
    const a = find(r), b = find(q); if (a === b) continue; const A = planes[a], B = planes[b];
    if (!A.a && !A.b && !B.a && !B.b) { if (Math.abs(A.c - B.c) < .8) par[b] = a; continue; }
    // pans en pente presque identiques (< 8°, < 40 cm à la jonction) : un seul pan
    if (cosN(A.a, A.b, B.a, B.b) > COS8 && Math.abs(pz(A, k) - pz(B, k)) < .4 && Math.abs(pz(A, n) - pz(B, n)) < .4) par[b] = a; } }
  const cnt = new Map(); for (let k = 0; k < N; k++) if (lab[k] >= 0) { const r = find(lab[k]); lab[k] = r; cnt.set(r, (cnt.get(r) || 0) + 1); }
  for (const [r] of cnt) { let P = fit(r); if (P) planes[r] = P; P = fit(r, .6); if (P) planes[r] = P; if (Math.hypot(planes[r].a, planes[r].b) < .07) planes[r] = { a: 0, b: 0, c: 0 }; }
  for (const [r] of cnt) { if (planes[r].a || planes[r].b) continue; const zs = []; for (let k = 0; k < N; k++) if (lab[k] === r) zs.push(z[k]); zs.sort((p, q) => p - q); planes[r] = { a: 0, b: 0, c: zs[zs.length >> 1] }; }
  // renumérotation compacte
  const remap = new Map(), out = []; const ids = new Uint16Array(N).fill(0xffff);
  for (let k = 0; k < N; k++) { const r = lab[k]; if (r < 0) continue; if (!remap.has(r)) { remap.set(r, out.length); out.push(planes[r]); } ids[k] = remap.get(r); }
  return { ids, planes: out };
}
const r1 = (v) => Math.round(v * 10) / 10;
feats.forEach((f, k) => {
  const id = k + 1, B = blds[k] || {}, polys = f.geometry.type === 'Polygon' ? [f.geometry.coordinates] : f.geometry.coordinates;
  const rings = polys.map((poly) => poly.map((ring) => ring.slice(0, -1).map(([E, N]) => [E - OE, N - ON])));
  const all = rings.flat(2); if (!all.length) return;
  let cx = 0, cy = 0; for (const p of all) { cx += p[0]; cy += p[1]; } cx /= all.length; cy /= all.length;
  if (cx < X0 || cx > X1 || cy < Y0 || cy > Y1) return;
  let base = 1e9; for (const p of rings.flat(1).flat(0)) for (const q of p) base = Math.min(base, zAt(q[0], q[1])); if (base > 1e8) base = zAt(cx, cy);
  const s = samp.get(id); let h;
  if (s && s.length >= 4) { s.sort((a, b) => a - b); h = s[Math.floor(s.length * .6)]; } else h = B.h || 3 * (B.floors || 2);
  h = Math.max(2.5, Math.min(140, h));
  const wall = walls.wall[k] ? hex(walls.wall[k]) : null, roof = roofs[k] ? hex(roofs[k]) : null;
  let hf = null;
  const spread = s && s.length >= 8 ? s[Math.floor(s.length * .92)] - s[Math.floor(s.length * .08)] : 0;
  if (((B.area || 0) >= 1500 && spread > 1.5) || ((B.area || 0) >= 400 && spread > 4)) if (bb[id * 4] >= 0) hf = roofField(id, base);
  const pitched = (B.tile || 0) > 0.35 && (B.area || 0) < 2500 ? 1 : 0;
  const key = `${Math.floor((cx - X0) / CH)}_${Math.floor((cy - Y0) / CH)}`;
  if (hf) nHF++;
  const PLAIN = new Set([20573, 16840, 21714, 21715, 21716, 27256, 20833]);
  const plain = B.usage === 'Religieux' || B.nature === 'Eglise' || B.nature === 'Chapelle' || PLAIN.has(id);
  (chunks[key] = chunks[key] || []).push([wall, roof, r1(base - ZREF), r1(h), hf ? 0 : pitched, plain ? 'plain' : (B.cat || walls.cat[k] || ''), rings.map((poly) => poly.map((ring) => ring.flat().map(r1))), hf, id]);
  nb++;
});
fs.writeFileSync(path.join(OUT, 'buildings.json'), JSON.stringify(chunks));
// les masques ont une longueur quelconque : on aligne chaque Int16Array sur 2 octets en écrivant octet par octet (lecture par DataView côté client)
fs.writeFileSync(path.join(OUT, 'roofs.bin'), Buffer.concat(hfParts));
log(`bâtiments : ${nb} dans ${Object.keys(chunks).length} blocs ; toits mesurés : ${nHF} bâtiments, ${hfCells} cellules de 1 m, ${nPlanes} pans, ${(hfOff / 1e6).toFixed(1)} Mo`);

// ---------- textures des toits : orthophoto 0,5 m, bloc + marge de 96 m ----------
const RM = 96, RPX = Math.round((CH + 2 * RM) * 2), rb = Buffer.alloc(RPX * RPX * 3);
for (let cy = 0; cy < NY; cy++) for (let cx = 0; cx < NX; cx++) {
  for (let j = 0; j < RPX; j++) for (let i = 0; i < RPX; i++) {
    const x = X0 + cx * CH - RM + (i + .5) / 2, y = Y0 + cy * CH + CH + RM - (j + .5) / 2, k = idx(x, y), o = (j * RPX + i) * 3;
    if (k < 0) { rb[o] = 200; rb[o + 1] = 196; rb[o + 2] = 188; continue; }
    for (let q = 0; q < 3; q++) rb[o + q] = Math.min(255, Math.round(alb[k * 3 + q] * 1.06 + 6));
  }
  const tmp = path.join(OUT, 'tmp.ppm'); fs.mkdirSync(path.join(OUT, 'roof'), { recursive: true });
  fs.writeFileSync(tmp, Buffer.concat([Buffer.from(`P6\n${RPX} ${RPX}\n255\n`), rb]));
  execFileSync('convert', [tmp, '-quality', '80', path.join(OUT, 'roof', `${cx}_${cy}.webp`)]);
}
try { fs.unlinkSync(path.join(OUT, 'tmp.ppm')); } catch {}
log(`toits : ${NX * NY} textures ${RPX} px (marge ${RM} m)`);

// ---------- arbres ----------
const trees = [];
for (let y = Y0 + 3; y < Y1 - 3; y += 1) for (let x = X0 + 3; x < X1 - 3; x += 1) {
  const k = idx(x, y); if (k < 0 || cls[k] !== 11) continue;
  const h = dsm[k] - dtm[k]; if (!(h >= 3.5 && h <= 32)) continue;
  let top = true;
  for (const [dx, dy] of [[-1.5, 0], [1.5, 0], [0, -1.5], [0, 1.5], [-1.5, -1.5], [1.5, 1.5], [-1.5, 1.5], [1.5, -1.5], [-3, 0], [3, 0], [0, 3], [0, -3]]) { const j = idx(x + dx, y + dy); if (j >= 0 && cls[j] === 11 && dsm[j] - dtm[j] > h) { top = false; break; } }
  if (top) trees.push([x, y, h, dtm[k]]);
}
trees.sort((a, b) => b[2] - a[2]);
const grid = new Map(), kept = [];
for (const t of trees) { const gx = Math.floor(t[0] / 5), gy = Math.floor(t[1] / 5); let ok = true;
  for (let dx = -1; dx <= 1 && ok; dx++) for (let dy = -1; dy <= 1 && ok; dy++) for (const q of grid.get(`${gx + dx},${gy + dy}`) || []) if (Math.hypot(q[0] - t[0], q[1] - t[1]) < 5) { ok = false; break; }
  if (ok) { kept.push(t); const g = `${gx},${gy}`; (grid.get(g) || grid.set(g, []).get(g)).push(t); } }
const tb = new Float32Array(kept.length * 4); kept.forEach((t, i) => { tb[i * 4] = t[0]; tb[i * 4 + 1] = t[1]; tb[i * 4 + 2] = t[3] - ZREF; tb[i * 4 + 3] = t[2]; });
fs.writeFileSync(path.join(OUT, 'trees.bin'), Buffer.from(tb.buffer));
log(`arbres : ${kept.length}`);

// ---------- tram ----------
const tram = TRAM && TRAM !== '-' ? JSON.parse(fs.readFileSync(TRAM, 'utf8')) : { lines: [] };
const lines = tram.lines.map((l) => ({ ref: l.ref, name: l.name, colour: l.colour, paths: l.paths.map((p) => p.map(([E, N, z]) => [r1(E - OE), r1(N - ON), r1((z ?? zAt(E - OE, N - ON)) - ZREF)])),
  stops: (l.stops || []).map((s) => (Array.isArray(s) ? s : [s.e ?? s.E ?? s.x, s.n ?? s.N ?? s.y, s.name]).length ? { name: s.name ?? s[2] ?? '', x: r1((s.e ?? s.E ?? s[0]) - OE), y: r1((s.n ?? s.N ?? s[1]) - ON) } : null).filter(Boolean) }));
fs.writeFileSync(path.join(OUT, 'tram.json'), JSON.stringify(lines));
fs.writeFileSync(path.join(OUT, 'meta.json'), JSON.stringify({ origin: [OE, ON], zref: ZREF, zmin, window: [X0, Y0, X1, Y1], chunk: CH, nx: NX, ny: NY, step: STEP, ng: NG, groundPx: PX,
  roofMargin: 96, roofPx: Math.round((CH + 2 * 96) * 2), credits: 'IGN LiDAR HD, BD ORTHO, BD TOPO (Licence Ouverte 2.0) · tracés et arrêts tram OpenStreetMap (ODbL) · positions TaM en direct (ODbL)' }));
log('terminé');
