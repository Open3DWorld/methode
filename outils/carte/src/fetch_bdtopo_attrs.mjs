// Récupère, pour les bâtiments de la zone, des attributs BD TOPO absents du premier téléchargement (date d'apparition, usage secondaire,
// nombre de logements) dans le MÊME ordre (tri par cleabs) que data/batiment.geojson ; vérifie l'alignement par cleabs.
// Usage : node fetch_bdtopo_attrs.mjs dataDir        Sortie : dataDir/bat_attrs.json  [{cleabs, date, usage2, logements}] (index = n° de bâtiment - 1)
import fs from 'node:fs';
import path from 'node:path';

const dataDir = path.resolve(process.argv[2]);
const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8')), fw = meta.fetch;
const ref = JSON.parse(fs.readFileSync(path.join(dataDir, 'batiment.geojson'), 'utf8')).features.map((f) => f.properties.cleabs);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const bbox = `${fw.eMin},${fw.nMin},${fw.eMax},${fw.nMax},EPSG:2154`;
const out = []; let start = 0;
for (;;) {
  const url = 'https://data.geopf.fr/wfs/ows?SERVICE=WFS&VERSION=2.0.0&REQUEST=GetFeature&TYPENAMES=BDTOPO_V3:batiment&OUTPUTFORMAT=application/json&SRSNAME=EPSG:2154'
    + `&BBOX=${bbox}&COUNT=1000&STARTINDEX=${start}&SORTBY=cleabs&PROPERTYNAME=cleabs,date_d_apparition,usage_2,nombre_de_logements,nombre_d_etages,hauteur`;
  let j;
  for (let t = 0; t < 5; t++) { try { const r = await fetch(url, { signal: AbortSignal.timeout(180000) }); if (!r.ok) throw new Error('HTTP ' + r.status); j = await r.json(); break; } catch (e) { if (t === 4) throw e; await sleep(2000 * (t + 1)); } }
  for (const f of j.features) { const p = f.properties; out.push({ cleabs: p.cleabs, date: p.date_d_apparition, usage2: p.usage_2, logements: p.nombre_de_logements, floors: p.nombre_d_etages, h: p.hauteur }); }
  if (j.features.length < 1000) break;
  start += 1000; await sleep(250);
}
let mism = 0; for (let i = 0; i < Math.min(ref.length, out.length); i++) if (ref[i] !== out[i].cleabs) mism++;
console.log(`${out.length} bâtiments (référence ${ref.length}), désalignés : ${mism}`);
if (out.length !== ref.length || mism) { console.log('ALIGNEMENT INCOMPLET : réaligner par cleabs'); const byKey = new Map(out.map((o) => [o.cleabs, o])); const aligned = ref.map((k) => byKey.get(k) || { cleabs: k }); fs.writeFileSync(path.join(dataDir, 'bat_attrs.json'), JSON.stringify(aligned)); console.log('réaligné par cleabs :', aligned.filter((a) => a.date !== undefined).length, 'renseignés'); }
else fs.writeFileSync(path.join(dataDir, 'bat_attrs.json'), JSON.stringify(out));
const years = new Map(); for (const o of out) { const y = String(o.date || 'null').slice(0, 4); years.set(y, (years.get(y) || 0) + 1); }
console.log('années les plus fréquentes :', [...years.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([a, b]) => `${a}:${b}`).join('  '));
