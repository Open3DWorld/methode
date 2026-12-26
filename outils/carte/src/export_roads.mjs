// Exporte le réseau routier pour le visualiseur (circulation animée) : routes carrossables de la BD TOPO avec altitude Z
// échantillonnée (MNT ; MNS pour les ouvrages d'art) + largeur, voies, sens, vitesse.
// Usage : node export_roads.mjs dataDir out/roads.json [--lamps out/lamps.json]
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.argv[2]), outFile = path.resolve(process.argv[3]);
const lampsOut = process.argv.includes('--lamps') ? path.resolve(process.argv[process.argv.indexOf('--lamps') + 1]) : null;
const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8'));
const { cols, rows, cell, e0, n1, window: win } = meta;
const fdDtm = fs.openSync(path.join(dataDir, 'dtm.f32'), 'r'), fdDsm = fs.openSync(path.join(dataDir, 'dsm.f32'), 'r');
const b4 = Buffer.alloc(4);
const sample = (fd, E, N) => {
  const c = Math.min(cols - 1, Math.max(0, Math.floor((E - e0) / cell))), r = Math.min(rows - 1, Math.max(0, Math.floor((n1 - N) / cell)));
  fs.readSync(fd, b4, 0, 4, (r * cols + c) * 4); return b4.readFloatLE(0);
};
const inWin = (E, N, m = 0) => E >= win.eMin - m && E <= win.eMax + m && N >= win.nMin - m && N <= win.nMax + m;

const DRIVABLE = new Set(['Route à 1 chaussée', 'Route à 2 chaussées', 'Rond-point', 'Route empierrée']);
const feats = JSON.parse(fs.readFileSync(path.join(dataDir, 'troncon_de_route.geojson'), 'utf8')).features;
const roads = [];
const lamps = [];
let id = 0, km = 0;
for (const f of feats) {
  const p = f.properties;
  if (!DRIVABLE.has(p.nature)) continue;
  if (p.acces_vehicule_leger === 'Physiquement impossible') continue;
  const pos = Number(p.position_par_rapport_au_sol);
  if (pos < 0) continue; // tunnels
  const geoms = f.geometry.type === 'MultiLineString' ? f.geometry.coordinates : [f.geometry.coordinates];
  for (const line of geoms) {
    if (!line.some(([E, N]) => inWin(E, N, 60))) continue;
    const c = line.map(([E, N]) => {
      const z = pos >= 1 ? sample(fdDsm, E, N) : sample(fdDtm, E, N);
      return [Math.round(E * 10) / 10, Math.round(N * 10) / 10, Math.round(z * 10) / 10];
    });
    let w = p.largeur_de_chaussee ?? (p.nature === 'Route à 2 chaussées' ? 7 : p.nature === 'Rond-point' ? 6 : p.nature === 'Route empierrée' ? 3 : 5);
    const dir = p.sens_de_circulation === 'Sens direct' ? 1 : p.sens_de_circulation === 'Sens inverse' ? -1 : 0;
    let len = 0;
    for (let i = 1; i < c.length; i++) len += Math.hypot(c[i][0] - c[i - 1][0], c[i][1] - c[i - 1][1]);
    km += len / 1000;
    roads.push({ id: id++, c, w: Math.max(w, 3), lanes: p.nombre_de_voies ?? (w >= 6 ? 2 : 1), dir, k: Number(p.importance) || 5,
      sp: p.vitesse_moyenne_vl > 0 ? p.vitesse_moyenne_vl : (Number(p.importance) <= 4 ? 40 : 25), br: pos >= 1 ? 1 : 0,
      bus: p.reserve_aux_bus ? 1 : 0, rs: p.acces_vehicule_leger === 'Restreint aux ayants droit' ? 1 : 0 });
    // lampadaires : tous les 30 m, côtés alternés, à w/2 + 1,5 m de l'axe (pas sur les ouvrages ni les chemins)
    if (pos === 0 && p.nature !== 'Route empierrée') {
      let acc = 15 + (id % 7) * 3, side = id % 2 ? 1 : -1;
      for (let i = 1; i < c.length; i++) {
        const dx = c[i][0] - c[i - 1][0], dy = c[i][1] - c[i - 1][1], L = Math.hypot(dx, dy);
        if (L < 0.1) continue;
        let t = acc;
        while (t < L) {
          const E = c[i - 1][0] + (dx * t) / L - (dy / L) * side * (w / 2 + 1.5), N = c[i - 1][1] + (dy * t) / L + (dx / L) * side * (w / 2 + 1.5);
          if (inWin(E, N)) lamps.push([Math.round(E * 10) / 10, Math.round(N * 10) / 10]);
          side = -side; t += 30;
        }
        acc = t - L;
      }
    }
  }
}
fs.mkdirSync(path.dirname(outFile), { recursive: true });
fs.writeFileSync(outFile, JSON.stringify({ crs: 'EPSG:2154', note: 'c=[[E,N,Z]], w=largeur m, lanes, dir 0 double sens/1 sens des coordonnées/-1 inverse, k=importance BD TOPO (3 grand axe ... 6 desserte), sp=vitesse km/h, br=ouvrage, bus=voie réservée, rs=accès restreint', roads }));
console.log(`${roads.length} tronçons carrossables, ${km.toFixed(1)} km, ${(fs.statSync(outFile).size / 1e6).toFixed(2)} Mo -> ${outFile}`);
if (lampsOut) { fs.writeFileSync(lampsOut, JSON.stringify(lamps)); console.log(`${lamps.length} lampadaires -> ${lampsOut}`); }
