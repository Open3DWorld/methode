// Kit de façades EN RELIEF (13/12, refonte du palier A après « le résultat est pas ouf ») : vrais volumes posés devant le mur mesuré
// (repère local d'un frontGroup : x = le long de la façade, y = hauteur depuis la base, z = vers la rue ; le mur est en z = 0).
// Tout est en boîtes / extrusions / tours simples, fusionné ensuite par bake.js (une draw call par matériau).
import * as THREE from 'three';
import { lam, shadowy } from './kit.js';
const M = new Map(); export const mat = (c, o) => { const k = c + JSON.stringify(o || {}); if (!M.has(k)) M.set(k, lam(c, o)); return M.get(k); };
const put = (g, geo, m, x, y, z) => { const me = shadowy(new THREE.Mesh(geo, m)); me.position.set(x, y, z); g.add(me); return me; };
// boîte : centrée en u, du bas z sur h, saillie d (de out à out + d)
export const box = (g, m, u, z, w, h, d, out = 0) => put(g, new THREE.BoxGeometry(w, h, d), m, u, z + h / 2, out + d / 2);
// pilastre avec base et chapiteau
export function pilaster(g, m, u, z0, z1, w = .7, d = .22) {
  box(g, m, u, z0, w + .16, .35, d + .08); box(g, m, u, z0 + .35, w, z1 - z0 - .75, d); box(g, m, u, z1 - .4, w + .2, .4, d + .1);
}
// corniche / bandeau : empilement de plats de plus en plus saillants (profil [[h, d], ...] du bas vers le haut)
export function cornice(g, m, u0, u1, z, prof = [[.15, .12], [.12, .25], [.18, .45]]) { let zz = z; for (const [h, d] of prof) { box(g, m, (u0 + u1) / 2, zz, u1 - u0 + d * .6, h, d); zz += h; } return zz; }
// modillons (consoles sous la corniche)
export function modillions(g, m, u0, u1, z, step = .55, s = .2, d = .38) { const n = Math.max(1, Math.floor((u1 - u0) / step)); for (let i = 0; i <= n; i++) box(g, m, u0 + (u1 - u0) * i / n, z, s, s * .9, d); }
// fronton triangulaire complet : tympan, corniche horizontale, corniches rampantes (+ modillons rampants)
export function fronton(g, m, w, h, z, d = .5, opts = {}) {
  const s = new THREE.Shape([new THREE.Vector2(-w / 2, 0), new THREE.Vector2(w / 2, 0), new THREE.Vector2(0, h)]);
  put(g, new THREE.ExtrudeGeometry(s, { depth: d * .5, bevelEnabled: false }), opts.tympan || m, opts.u || 0, z, 0);
  box(g, m, opts.u || 0, z - .25, w + .5, .3, d + .1);
  const L = Math.hypot(w / 2, h), a = Math.atan2(h, w / 2);
  for (const sg of [-1, 1]) { const r = put(g, new THREE.BoxGeometry(L + .45, .32, d + .1), m, (opts.u || 0) + sg * w / 4, z + h / 2 + .12, (d + .1) / 2); r.rotation.z = -sg * a;
    if (opts.modillons) for (let k = 1; k < L / .6; k++) { const t = k * .6 / L, b = put(g, new THREE.BoxGeometry(.16, .16, d * .75), m, (opts.u || 0) + sg * (w / 2) * (1 - t), z + h * t - .12, d * .37); b.rotation.z = -sg * a; } }
}
// fronton cintré (segment d'arc)
export function frontonArc(g, m, w, h, z, d = .3, u = 0) {
  const R = (w * w / 4 + h * h) / (2 * h), s = new THREE.Shape(); s.moveTo(-w / 2 - .15, 0); s.absarc(0, h - R, R + .15, Math.PI - Math.asin((w / 2 + .15) / (R + .15)) , Math.asin((w / 2 + .15) / (R + .15)), true); s.lineTo(w / 2 + .15, 0);
  const hole = new THREE.Path(); hole.moveTo(-w / 2 + .2, .12); hole.absarc(0, h - R, R - .2, Math.PI - Math.asin((w / 2 - .2) / (R - .2)), Math.asin((w / 2 - .2) / (R - .2)), true); hole.lineTo(w / 2 - .2, .12); s.holes.push(hole);
  put(g, new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 16 }), m, u, z, 0);
}
// arc (anneau en demi-cercle) + piédroits : encadrement d'une porte ou d'une baie cintrée
export function archFrame(g, m, u, z0, z1, w, t = .35, d = .18) {
  const r = w / 2, zc = z1 - r; box(g, m, u - r - t / 2, z0, t, zc - z0, d); box(g, m, u + r + t / 2, z0, t, zc - z0, d);
  const s = new THREE.Shape(); s.absarc(0, 0, r + t, 0, Math.PI, false); s.absarc(0, 0, r, Math.PI, 0, true);
  put(g, new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 18 }), m, u, zc, 0);
  box(g, m, u, z1 + t - .05, .45, .55, d + .08);   // clef
}
// ouverture (porte / vitre) légèrement en avant du mur : panneau plein, cintré ou non
export function panel(g, m, u, z0, z1, w, arch = false, out = .02) {
  const s = new THREE.Shape(); s.moveTo(-w / 2, 0); if (arch) { s.lineTo(-w / 2, z1 - z0 - w / 2); s.absarc(0, z1 - z0 - w / 2, w / 2, Math.PI, 0, true); } else { s.lineTo(-w / 2, z1 - z0); s.lineTo(w / 2, z1 - z0); } s.lineTo(w / 2, 0);
  return put(g, new THREE.ShapeGeometry(s, 16), m, u, z0, out);
}
// fenêtre rectangulaire : vitre, encadrement, appui, linteau (droit / triangulaire / cintré), volets, balcon en fer
export function fenetre(g, mats, u, z, w, h, o = {}) {
  const { stone, glass, shutter, iron } = mats;
  panel(g, glass, u, z, z + h, w, o.arch, .03);
  box(g, stone, u - w / 2 - .09, z, .18, h, .1); box(g, stone, u + w / 2 + .09, z, .18, h, .1); box(g, stone, u, z + h, w + .36, .18, .1);
  box(g, stone, u, z - .14, w + .5, .14, .2);
  if (o.ped === 'tri') fronton(g, stone, w + .7, .55, z + h + .3, .16, { u }); else if (o.ped === 'arc') frontonArc(g, stone, w + .5, .35, z + h + .3, .14, u); else if (o.ped === 'flat') box(g, stone, u, z + h + .22, w + .7, .16, .22);
  if (o.shutters && shutter) for (const sg of [-1, 1]) box(g, shutter, u + sg * (w / 2 + .3 + w / 4), z, w / 2, h, .05, .02);
  if (o.balcony && iron) { box(g, stone, u, z - .18, w + 1.0, .14, .8); for (let k = 0; k <= 8; k++) box(g, iron, u - (w + .8) / 2 + (w + .8) * k / 8, z - .04, .04, .9, .04, .72); box(g, iron, u, z + .84, w + .85, .05, .06, .72); }
}
// œil-de-bœuf
export function oculus(g, m, glass, u, z, r = .6, d = .18) { put(g, new THREE.TorusGeometry(r, .14, 6, 20), m, u, z, d / 2); put(g, new THREE.CircleGeometry(r, 20), glass, u, z, .02); }
// niche à statue (fond sombre cintré, coquille, console) + statue tournée
export function niche(g, mats, u, z, w = 1.3, h = 2.8, statue = true) {
  panel(g, mats.shade, u, z, z + h, w, true, .02); archFrame(g, mats.stone, u, z, z + h, w, .2, .14); box(g, mats.stone, u, z - .25, w + .4, .25, .35);
  if (statue) { const pts = [[0, 0], [.32, 0], [.36, .2], [.3, .9], [.26, 1.4], [.2, 1.6], [.22, 1.7], [.13, 1.78], [.14, 1.95], [0, 2.05]].map(([r, y]) => new THREE.Vector2(r * w / 1.3, y * h / 2.8 * .92));
    put(g, new THREE.LatheGeometry(pts, 10), mats.statue, u, z + .02, .3); }
}
// balustrade (main courante, socle, balustres tournés)
export function balustrade(g, m, u0, u1, z, h = 1.0, out = 0, step = .3) {
  box(g, m, (u0 + u1) / 2, z, u1 - u0, .14, .4, out); box(g, m, (u0 + u1) / 2, z + h - .12, u1 - u0 + .1, .12, .45, out - .02);
  const prof = [[.07, 0], [.1, .08], [.06, .25], [.12, .45], [.06, .7], [.09, .74]].map(([r, y]) => new THREE.Vector2(r, y * (h - .26) / .74));
  const geo = new THREE.LatheGeometry(prof, 6); const n = Math.floor((u1 - u0) / step); for (let i = 0; i <= n; i++) put(g, geo, m, u0 + (u1 - u0) * i / Math.max(1, n), z + .14, out + .2);
}
// relief d'un bas-relief / cartouche (plaque saillante)
export const plaque = (g, m, u, z, w, h, d = .08) => box(g, m, u, z, w, h, d);
// pan de mur en pierre de taille (boîte texturée en assises) : sert de « frontispice » devant le volume mesuré
import { canvasTex } from './kit.js';
export function slab(g, u, z, w, h, d, stone = '#e2d4b6', out = 0) {
  const t = canvasTex(w, h, 18, (c, W, H, X, Y) => { c.fillStyle = stone; c.fillRect(0, 0, W, H); c.fillStyle = 'rgba(110,90,60,.2)';
    for (let zz = .45, k = 0; zz < h; zz += .45, k++) { c.fillRect(0, Y(zz), W, 1); for (let x = (k % 2) * .55; x < w; x += 1.1) c.fillRect(X(x), Y(zz), 1, X(.45) - X(0)); }
    for (let i = 0; i < w * h * 2; i++) { c.fillStyle = `rgba(${Math.random() < .5 ? '255,250,235' : '120,100,70'},${(.04 + Math.random() * .06).toFixed(2)})`; c.fillRect(X(Math.random() * w), Y(Math.random() * h), X(.6) - X(0), X(.3) - X(0)); } });
  const side = mat(stone), m = new THREE.MeshLambertMaterial({ map: t });
  return put(g, new THREE.BoxGeometry(w, h, d), [side, side, side, side, m, side], u, z + h / 2, out + d / 2);
}
// volute d'amortissement (aileron) : profil concave extrudé + enroulement au pied ; sg = -1 à gauche, +1 à droite
export function aileron(g, m, uIn, uOut, z0, z1, d = .6) {
  const sg = Math.sign(uOut - uIn), w = Math.abs(uOut - uIn), h = z1 - z0, s = new THREE.Shape(); s.moveTo(0, 0); s.lineTo(sg * w, 0); s.quadraticCurveTo(sg * w * .15, h * .15, 0, h); s.lineTo(0, 0);
  put(g, new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false, curveSegments: 12 }), m, uIn, z0, 0);
  const sp = put(g, new THREE.CylinderGeometry(h * .2, h * .2, d + .08, 16), m, uOut - Math.sign(uOut - uIn) * h * .2, z0 + h * .2, d / 2); sp.rotation.x = Math.PI / 2;
  put(g, new THREE.TorusGeometry(h * .11, h * .035, 5, 14), m, uOut - Math.sign(uOut - uIn) * h * .2, z0 + h * .2, d + .05);
}
