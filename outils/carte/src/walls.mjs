// Couleur de façade par bâtiment (albédo « éclairé à plat », comme l'albédo de toit) : catégorie (époque, usage, hauteur, matériau cadastral,
// couleur du toit mesurée sur l'orthophoto) puis teinte tirée dans une palette pondérée, de façon déterministe (hachage du n° de bâtiment).
// Les murs sont invisibles du dessus : ces palettes sont calées sur des photographies (research/colors-ref/) et les codes BD TOPO.
// Usage : node walls.mjs dataDir [--palette palette.json]      Sortie : dataDir/walls.json { wall:[[r,g,b]...], cat:[...], stats }
import fs from 'node:fs';
import path from 'node:path';

const args = process.argv.slice(2);
const dataDir = path.resolve(args[0]);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];

// palettes [hex, poids]
const PAL = {
  // Calées sur les photos de référence (research/colors-ref/colors-ref.md) : valeurs mesurées en plein jour, l'éclairage de la carte fait les gris à l'ombre.
  old: [['#DDD8CF', 3], ['#CEC6B5', 2.5], ['#E6DBC7', 2.5], ['#C7B78F', 1.6], ['#C8BFB5', 1.8], ['#E4E1D8', 1], ['#D9BE95', 0.9], ['#D8C2A8', 0.9], ['#CDBEA3', 1]],
  early: [['#D8D1C7', 3], ['#D2CBB2', 2.5], ['#CCBCA9', 1.8], ['#C8B089', 1.3], ['#BDAD93', 1.1], ['#E2DCCF', 1.2], ['#E2D3B3', 1.2], ['#D9C7A2', 1]],
  postwar: [['#D3CFC5', 3], ['#C1BCB0', 2.5], ['#DAD3C2', 2], ['#BEB8A8', 1.2], ['#E3DCCD', 2], ['#B3AFA9', 1.6], ['#C2B5A2', 1.4], ['#A19689', 0.8], ['#949083', 0.8], ['#7C7868', 0.35]],
  late: [['#E3DCCD', 3], ['#E0D3BD', 2], ['#E6DCC8', 2], ['#D6C8B0', 1.4], ['#C2B5A2', 1.6], ['#D2CDC2', 1.5], ['#C9C4B8', 1.2], ['#E3D0BD', 0.8], ['#A19689', 0.5]],
  recent: [['#E4E2DD', 3], ['#C9C9CD', 2.4], ['#BDB9B8', 1.6], ['#A9A6A4', 1], ['#D9CFBE', 1.2], ['#E2D8C6', 1.2], ['#6E5A4B', 0.55], ['#4A4E56', 0.5], ['#BFC0BE', 1]],
  commercial: [['#B5B0AF', 2.4], ['#ADA5A2', 1.4], ['#CBCDCE', 2], ['#D6D8D8', 2], ['#C8C2B5', 1.5], ['#D0BE98', 0.9], ['#6E6B6F', 0.5], ['#7C8797', 0.5]],
  tower: [['#D9D0BE', 3], ['#ACA495', 2.2], ['#B3AFA9', 2], ['#CFC8BA', 2], ['#949083', 0.8], ['#7C8797', 0.5]],
  shed: [['#B9B8B2', 3], ['#CFCDC6', 2], ['#A9ABAA', 1.5], ['#D8D3C4', 1]],
  // Antigone : pierre reconstituée beige crème au soleil (photos), grise seulement à l'ombre ; on la désature un peu (option --antigone-desat) pour rester dans un gris-beige clair
  antigone: [['#E6D9C6', 30], ['#DED6BF', 20], ['#D0BE98', 12], ['#CBC2A7', 15], ['#C9B5A7', 10], ['#B6A786', 8], ['#C4BFB3', 5]],
  brick: [['#C98F6B', 2], ['#BF8260', 1.5], ['#D09B78', 1]],
  // monuments aux couleurs connues
  granite: [['#C9B0A4', 3], ['#BFA699', 2], ['#D2B9AE', 2], ['#B4A09A', 1]],   // Corum : granit rose
  glass: [['#6B7788', 2], ['#4C5668', 1.5], ['#7C8797', 1.5]],                  // Hôtel de Ville (Nouvel) : verre sombre et lames
  white: [['#EBE8E1', 3], ['#E2DFD7', 1]],                                       // Arbre Blanc
  ochre: [['#B9A27C', 3], ['#AD9570', 2]],                                       // cathédrale Saint-Pierre
  limestone: [['#DCD0B4', 3], ['#D3C7A8', 1]],                                   // château d'eau du Peyrou
  arc: [['#C3A67E', 3], ['#B89B72', 1]],
  rock: [['#9B9585', 3], ['#8E8878', 2], ['#A59F8F', 1.5]],                      // îlot de rocaille du château d'eau
  opera: [['#D8CFBB', 3], ['#CFC5B0', 2], ['#E0D8C6', 1.5]],                      // Opéra Comédie : pierre claire (photos : #c1b8ab à l'ombre, plus clair au soleil)
  gare: [['#D6C8B2', 3], ['#CDBEA6', 2], ['#DDD0BB', 1.5]],                       // gare Saint-Roch : pierre blanc crème (#cabbaa)
  faculte: [['#BFB8AB', 3], ['#B6AFA5', 2], ['#C8C1B3', 1.5]],                    // faculté de médecine : calcaire gris clair chaud (#b6afa5)
  aqueduc: [['#D9C7A3', 3], ['#D1BE98', 2]],                                    // Arceaux : calcaire doré clair (photos : #d6b98f en plein soleil)                                         // arc de triomphe
};
// couleurs imposées à la main : { identifiant_de_batiment: '#RRVVBB' }
const OVERRIDE = {};
const LANDMARKS = [
  { id: 'corum', E: 771237.9, N: 6279793.5, R: 110, minArea: 1500, pal: 'granite' },
  { id: 'hotel-ville', E: 772432, N: 6278134.5, R: 90, minArea: 2000, pal: 'glass' },
  { id: 'arbre-blanc', E: 772528.9, N: 6278949.9, R: 40, minArea: 300, pal: 'white' },
  { id: 'cathedrale', E: 770587.8, N: 6279755.4, R: 50, minArea: 800, pal: 'ochre' },
  { id: 'chateau-eau', E: 770177.3, N: 6279533.8, R: 25, minArea: 100, pal: 'limestone' },
  { id: 'arc-triomphe', E: 770448.3, N: 6279509, R: 20, minArea: 60, pal: 'arc' },
  { id: 'opera-comedie', E: 770967.8, N: 6279156.4, R: 45, minArea: 1500, pal: 'opera' },
  { id: 'gare', E: 771153.5, N: 6278795, R: 70, minArea: 1000, pal: 'gare' },
  { id: 'faculte-medecine', E: 770537.8, N: 6279711.9, R: 40, minArea: 2000, pal: 'faculte' },
];
const desat = (h, k) => { const c = hex(h), m = 0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]; return '#' + c.map((v) => Math.max(0, Math.min(255, Math.round(m + (v - m) * k))).toString(16).padStart(2, '0')).join(''); };
const aDesat = Number(opt('antigone-desat', 0.7));
PAL.antigone = PAL.antigone.map(([h, w]) => [desat(h, aDesat), w]);
const customPath = opt('palette', null);
if (customPath) { const c = JSON.parse(fs.readFileSync(customPath, 'utf8')); for (const k of Object.keys(c)) PAL[k] = c[k]; }
const compiled = {}; for (const [k, v] of Object.entries(PAL)) { const tot = v.reduce((s, q) => s + q[1], 0); let acc = 0; compiled[k] = v.map(([h, w]) => { acc += w / tot; return [hex(h), acc]; }); }
const hash = (n, salt) => { let h = (Math.imul(n | 0, 374761393) + Math.imul(salt | 0, 668265263)) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const pick = (cat, b, salt = 1) => { const u = hash(b, salt), list = compiled[cat]; for (const [c, a] of list) if (u <= a) return c; return list[list.length - 1][0]; };

const blds = JSON.parse(fs.readFileSync(path.join(dataDir, 'buildings.json'), 'utf8'));
const cols = JSON.parse(fs.readFileSync(path.join(dataDir, 'colors.json'), 'utf8'));
const attrs = JSON.parse(fs.readFileSync(path.join(dataDir, 'bat_attrs.json'), 'utf8'));
const feats = JSON.parse(fs.readFileSync(path.join(dataDir, 'batiment.geojson'), 'utf8')).features;
const raw = feats.map((f) => f.properties);
const longEdgeBearing = (f) => {                                                  // cap (0-180°, 0 = nord) de la plus longue arête de l'emprise
  const g = f && f.geometry; if (!g) return 0;
  const ring = g.type === 'MultiPolygon' ? g.coordinates[0][0] : g.coordinates[0]; let best = 0, bl = 0;
  for (let k = 0; k + 1 < ring.length; k++) { const dx = ring[k + 1][0] - ring[k][0], dy = ring[k + 1][1] - ring[k][1], l = Math.hypot(dx, dy); if (l > bl) { bl = l; best = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 180; } }
  return best;
};
const codes = JSON.parse(fs.readFileSync(path.join(path.dirname(new URL(import.meta.url).pathname), '..', 'research', 'bdtopo-codes.json'), 'utf8'));
const wallFam = (c) => { const m = codes.materiaux_des_murs[c]; return m ? m.label : null; };

// zone d'Antigone (L93) : habitat récent des quartiers Antigone et Port Marianne ouest ; ajustable avec la palette
const ANTIGONE = { eMin: 771600, eMax: 772480, nMin: 6278860, nMax: 6279440 };
const inAntigone = (b) => b.e >= ANTIGONE.eMin && b.e <= ANTIGONE.eMax && b.n >= ANTIGONE.nMin && b.n <= ANTIGONE.nMax;
const warm = (c) => c && c[0] - c[2] > 38 && c[0] > 125;                    // couleur de toit terre cuite

const wall = new Array(blds.length), cat = new Array(blds.length), prof = new Array(blds.length).fill(null), stats = {};
blds.forEach((b, i) => {
  const a = attrs[i] || {}, p = raw[i] || {}, id = b.id;
  const year = a.date ? Number(String(a.date).slice(0, 4)) : null;
  const wm = wallFam(String(p.materiaux_des_murs || ''));
  const roof = cols.roof[i];
  let c;
  const lm = !b.light && LANDMARKS.find((l) => Math.hypot(b.e - l.E, b.n - l.N) <= l.R && b.area >= l.minArea);
  if (lm) { c = (lm.id === 'chateau-eau' && b.area >= 300) ? 'rock' : lm.pal; stats['@' + lm.id] = (stats['@' + lm.id] || 0) + 1; }
  else if (b.nature === 'Ouvrage') c = 'aqueduc';
  else if (b.light || b.usage === 'Annexe') c = 'shed';
  else if (b.h >= 30 || (b.floors || 0) >= 10) c = 'tower';
  else if (inAntigone(b) && (year == null || year >= 1975) && b.usage !== 'Commercial et services') c = 'antigone';
  else if ((b.usage === 'Commercial et services' && b.area > 700) || b.usage === 'Industriel' || b.nature === 'Industriel, agricole ou commercial') c = 'commercial';
  else if (year != null) c = year < 1900 ? 'old' : year < 1948 ? 'early' : year < 1975 ? 'postwar' : year < 2000 ? 'late' : 'recent';
  else if (wm && /PIERRE|MEULIERE/.test(wm)) c = 'old';
  else if (warm(roof) && b.area < 400) c = hash(id, 7) < 0.55 ? 'old' : 'early';
  else if (warm(roof)) c = 'early';
  else c = hash(id, 9) < 0.6 ? 'postwar' : 'late';
  let col = pick(c, id);
  if (OVERRIDE[id]) { col = hex(OVERRIDE[id]); c += '+forcé'; }                  // couleur imposée à la main (n° de bâtiment BD TOPO)
  if (!lm && wm && /BRIQUES/.test(wm) && !/PIERRE/.test(wm) && c !== 'tower' && c !== 'commercial' && c !== 'antigone' && hash(id, 11) < 0.3) { col = pick('brick', id, 3); c += '+brique'; }
  // profil d'architecture [type, argument, éclairé la nuit] : motif de mur propre aux monuments (voir tiles.mjs), à la place des fenêtres d'immeuble
  let pf = null;
  if (lm && lm.id === 'chateau-eau') pf = b.area < 300 ? ['hexpav', Math.round((longEdgeBearing(feats[i]) + 90) % 60), 1] : ['rock', 0, 0];
  else if (b.nature === 'Ouvrage') pf = (b.len >= 150 && b.wid <= 60) ? ['arcade', 0, 1] : ['blank', 0, 1];      // arcades seulement pour l'aqueduc (≥ 150 m de long) ; murs de soutènement et autres : pierre pleine
  else if (b.nature === 'Arc de triomphe') pf = ['arch', Math.round((longEdgeBearing(feats[i]) + 90) % 180), 1];
  else if (b.nature === 'Tour, donjon') pf = ['blank', 0, 1];
  else if (b.nature === 'Eglise' || b.nature === 'Chapelle') pf = (b.area < 160 && b.h > 18) ? ['blank', 0, 1] : ['church', 0, b.nature === 'Eglise' ? 1 : 0];
  if (pf) { prof[i] = pf; stats['profil:' + pf[0]] = (stats['profil:' + pf[0]] || 0) + 1; }
  wall[i] = col; cat[i] = c; stats[c] = (stats[c] || 0) + 1;
});
// altitude absolue du toit (centile 92 des cellules du MNS) des bâtiments à profil : ancre verticale des motifs de monuments (les premières cellules d'un mur ont des sommets en rampe)
const top = new Array(blds.length).fill(null);
{
  const need = new Set(); prof.forEach((q, i) => { if (q) need.add(i + 1); });
  const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8')), cols = meta.cols, rows = meta.rows, BAND = 400;
  const fdD = fs.openSync(path.join(dataDir, 'dsm.f32'), 'r'), fdB = fs.openSync(path.join(dataDir, 'bid.u16'), 'r');
  const vals = new Map();
  const bufD = Buffer.alloc(BAND * cols * 4), bufB = Buffer.alloc(BAND * cols * 2);
  for (let r0 = 0; r0 < rows; r0 += BAND) {
    const n = Math.min(BAND, rows - r0);
    fs.readSync(fdD, bufD, 0, n * cols * 4, r0 * cols * 4); fs.readSync(fdB, bufB, 0, n * cols * 2, r0 * cols * 2);
    for (let i = 0; i < n * cols; i++) { const b = bufB.readUInt16LE(i * 2); if (b && need.has(b)) { let a = vals.get(b); if (!a) { a = []; vals.set(b, a); } a.push(bufD.readFloatLE(i * 4)); } }
  }
  for (const [b, a] of vals) { a.sort((x, y) => x - y); top[b - 1] = Math.round(a[Math.min(a.length - 1, Math.floor(a.length * 0.92))] * 100) / 100; }
  console.log('altitude du toit mesurée pour', vals.size, 'bâtiments à profil');
}
fs.writeFileSync(path.join(dataDir, 'walls.json'), JSON.stringify({ wall, cat, prof, top, stats }));
console.log('façades :', Object.entries(stats).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(' · '));
