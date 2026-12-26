// Ouvrages (aqueduc, murs, viaducs…) classés « houppier » parce qu'ils font plus de 2 m et ne sont pas dans la couche BATIMENT : le rendu en fait un mur de feuillage.
// Détection : cellules houppier hors emprise, ≥ 4 m de haut, SANS VÉGÉTATION d'après l'infrarouge de l'orthophoto (NDVI < 0,10, lu à la position décalée par la parallaxe ;
// un arbre a un NDVI élevé, la pierre ou un toit non) et, en option, à surface de MNS lisse ; regroupées en composantes connexes d'au moins 40 m²
// (aqueduc, murs de soutènement hauts, bâtiments récents absents de la BD TOPO). Chaque composante devient un « bâtiment » ajouté
// à la fin de buildings.json (nature « Ouvrage ») : mêmes murs, même albédo de toit mesuré, mêmes profils d'architecture que les autres bâtiments.
// Usage : node fix_structures.mjs dataDir --scan           (liste les composantes, ne modifie rien)
//         node fix_structures.mjs dataDir --write          (sauvegarde cls.u8, bid.u16, buildings.json dans <dataDir>/../bak-v1/data-before-structures/ puis écrit)
// Ordre dans la chaîne : prepare → fix_overhang → fix_facade_noise → fix_structures → colorize → walls.
import fs from 'node:fs';
import path from 'node:path';
import { C } from './classes.mjs';
import { makeLean } from './lean_field.mjs';

const args = process.argv.slice(2), dataDir = path.resolve(args[0]), write = args.includes('--write');
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? Number(args[i + 1]) : d; };
const MINH = opt('minh', 4), SMOOTH = opt('smooth', 9), MINAREA = opt('minarea', 40), NDVI_MAX = opt('ndvi', 0.10), ZMIN = opt('zmin', -1e9), ZMAX = opt('zmax', 1e9);
const boxArg = args.indexOf('--box') >= 0 ? args[args.indexOf('--box') + 1].split(',').map(Number) : null;      // E0,E1,N0,N1 (L93) : limiter la détection à une zone
const STD = opt('std', 9), DIL = opt('dilate', 0), ZTOL = opt('ztol', 1.5);        // écart-type 5×5 maxi (m, 9 = désactivé) ; dilatation (cellules) ; tolérance d'altitude de la dilatation (m)        // m, m (9 = pas de test de lissage), m², –
const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8')), cols = meta.cols, rows = meta.rows, N = cols * rows, cell = meta.cell;
const f32 = (n) => { const b = fs.readFileSync(path.join(dataDir, n)); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength)); };
const dsm = f32('dsm.f32'), dtm = f32('dtm.f32');
const cls = new Uint8Array(fs.readFileSync(path.join(dataDir, 'cls.u8')));
const bb = fs.readFileSync(path.join(dataDir, 'bid.u16')); const bid = new Uint16Array(bb.buffer.slice(bb.byteOffset, bb.byteOffset + bb.byteLength));
const blds = JSON.parse(fs.readFileSync(path.join(dataDir, 'buildings.json'), 'utf8'));
if (blds.some((b) => b.nature === 'Ouvrage')) { console.log('des « Ouvrage » existent déjà dans buildings.json : relancer prepare avant de recommencer'); process.exit(1); }

// 1) cellules candidates
const irc = fs.readFileSync(path.join(dataDir, 'irc.rgb'));                       // 3 octets par cellule (R = proche infrarouge, V = rouge), même grille que le MNS
const leanAt = makeLean(JSON.parse(fs.readFileSync(path.join(dataDir, 'lean_field.json'), 'utf8')));
const cand = new Uint8Array(N); let nc = 0;
for (let r = 2; r < rows - 2; r++) for (let c = 2; c < cols - 2; c++) {
  const i = r * cols + c;
  if (cls[i] !== C.CANOPY || bid[i]) continue;
  const hh = dsm[i] - dtm[i]; if (hh < MINH) continue;
  const d = dsm[i];
  if (d < ZMIN || d > ZMAX) continue;                                              // altitude absolue du dessus (un tablier d'aqueduc reste presque à niveau)
  if (boxArg) { const E = meta.e0 + (c + 0.5) * cell, Nn = meta.n1 - (r + 0.5) * cell; if (E < boxArg[0] || E > boxArg[1] || Nn < boxArg[2] || Nn > boxArg[3]) continue; }
  if (STD < 9) { let sm = 0, sq = 0; for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) { const v = dsm[i + dr * cols + dc]; sm += v; sq += v * v; } const mean = sm / 25; if (sq / 25 - mean * mean > STD * STD) continue; }
  if (SMOOTH < 9) { const s = Math.max(Math.abs(d - dsm[i - 1]), Math.abs(d - dsm[i + 1]), Math.abs(d - dsm[i - cols]), Math.abs(d - dsm[i + cols])); if (s >= SMOOTH) continue; }
  if (NDVI_MAX >= 1) { cand[i] = 1; nc++; continue; }                               // pas de test d'infrarouge
  const [kx, ky] = leanAt(meta.e0 + (c + 0.5) * cell, meta.n1 - (r + 0.5) * cell), hc = Math.min(hh, 80);
  const sx = Math.round(c + (kx * hc) / cell), sy = Math.round(r - (ky * hc) / cell);
  if (sx < 0 || sy < 0 || sx >= cols || sy >= rows) continue;
  const o = (sy * cols + sx) * 3, nir = irc[o], red = irc[o + 1];
  if (nir + red < 60) continue;                                                    // trop sombre (ombre) : NDVI peu fiable, on garde « végétation »
  if ((nir - red) / (nir + red + 1) < NDVI_MAX) { cand[i] = 1; nc++; }
}
console.log('cellules houppier hautes sans végétation :', nc);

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
  if (DIL > 0 && qn * cell * cell >= MINAREA) {                                      // dilatation : les bords du tablier sont moins lisses que son cœur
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

// 3) sauvegarde puis écriture : un bâtiment « Ouvrage » par composante (identifiants ajoutés à la suite : ceux des bâtiments existants ne changent pas)
const bak = path.join(path.dirname(dataDir), 'bak-v1', 'data-before-structures'); fs.mkdirSync(bak, { recursive: true });
for (const f of ['cls.u8', 'bid.u16', 'buildings.json']) fs.copyFileSync(path.join(dataDir, f), path.join(bak, f));
let id = blds.length, cellsOut = 0;
if (id + comps.length > 65000) { console.log('trop de bâtiments pour un identifiant sur 16 bits'); process.exit(1); }
for (const k of comps) {
  id++;
  blds.push({ id: 'ouvrage-' + id, e: Math.round(k.e * 10) / 10, n: Math.round(k.n * 10) / 10, area: Math.round(k.area), h: Math.round(k.hmean * 10) / 10, light: false, floors: null, tile: 0, usage: 'Ouvrage', nature: 'Ouvrage', len: Math.round(k.len), wid: Math.round(k.wid) });
  for (const i of k.cells) { bid[i] = id; cls[i] = C.BUILDING; cellsOut++; }
}
fs.writeFileSync(path.join(dataDir, 'cls.u8'), cls);
fs.writeFileSync(path.join(dataDir, 'bid.u16'), Buffer.from(bid.buffer));
fs.writeFileSync(path.join(dataDir, 'buildings.json'), JSON.stringify(blds));
console.log(`écrit : ${comps.length} ouvrages, ${cellsOut} cellules ; sauvegarde dans ${bak}`);
