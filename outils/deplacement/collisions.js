// V58 : collisions à pied des arbres, poteaux et mobilier, déduites de la forme des modèles affichés.
const RAYON_PIETON = 0.25, CASE = 4;
export function creerCollisions() {
  const cases = new Map(), case_ = (v) => Math.floor(v / CASE), cle = (i, j) => i * 100003 + j;
  const bilan = { arbres: 0, poteaux: 0, mobilier: 0 };
  function ranger(o, x, y, portee) {
    for (let i = case_(x - portee); i <= case_(x + portee); i++) for (let j = case_(y - portee); j <= case_(y + portee); j++) {
      const k = cle(i, j); let L = cases.get(k); if (!L) cases.set(k, L = []); L.push(o);
    }
  }
  function cercle(x, y, r, genre = 'poteaux') { bilan[genre]++; ranger({ x, y, r: r + RAYON_PIETON }, x, y, r + RAYON_PIETON); }
  // Rectangle tourné. angle : rotation autour de la verticale de l'instance (celle donnée à three.js) ; (cx, cz) : centre local.
  function boite(x, y, angle, { cx, cz, hx, hz }) {
    bilan.mobilier++;
    const c = Math.cos(angle), s = Math.sin(angle), mx = x + cx * c + cz * s, my = y + cx * s - cz * c;
    const o = { x: mx, y: my, c, s, hx: hx + RAYON_PIETON, hz: hz + RAYON_PIETON };
    ranger(o, mx, my, Math.hypot(o.hx, o.hz));
  }
  // Ramène une position demandée hors des obstacles, du côté d'où vient le piéton (pas de traversée, glissement le long).
  function pousser(x, y, px = x, py = y) {
    for (let passe = 0; passe < 2; passe++) {
      const L = cases.get(cle(case_(x), case_(y))); if (!L) break;
      let touche = false;
      for (const o of L) {
        const dx = x - o.x, dy = y - o.y;
        if (o.r !== undefined) {
          const d = Math.hypot(dx, dy); if (d >= o.r) continue;
          let ux = dx, uy = dy, n = d;
          if (n < 1e-6) { ux = px - o.x; uy = py - o.y; n = Math.hypot(ux, uy); if (n < 1e-6) { ux = 1; uy = 0; n = 1; } }
          x = o.x + ux / n * o.r; y = o.y + uy / n * o.r; touche = true; continue;
        }
        let u = dx * o.c + dy * o.s, v = dx * o.s - dy * o.c;   // repère local (la matrice est sa propre inverse)
        if (Math.abs(u) >= o.hx || Math.abs(v) >= o.hz) continue;
        const pu = (px - o.x) * o.c + (py - o.y) * o.s, pv = (px - o.x) * o.s - (py - o.y) * o.c;
        const horsU = Math.abs(pu) >= o.hx - 1e-6, horsV = Math.abs(pv) >= o.hz - 1e-6;
        if (horsU && !horsV) u = Math.sign(pu) * o.hx;
        else if (horsV && !horsU) v = Math.sign(pv) * o.hz;
        else if (o.hx - Math.abs(u) < o.hz - Math.abs(v)) u = (Math.sign(u) || 1) * o.hx;
        else v = (Math.sign(v) || 1) * o.hz;
        x = o.x + u * o.c + v * o.s; y = o.y + u * o.s - v * o.c; touche = true;
      }
      if (!touche) break;
    }
    return [x, y];
  }
  return { cercle, boite, pousser, bilan };
}
// Emprise au sol d'une pièce (boîte englobante de sa géométrie).
export function empreinte(geometry) {
  geometry.computeBoundingBox();
  const { min, max } = geometry.boundingBox;
  return { cx: (min.x + max.x) / 2, cz: (min.z + max.z) / 2, hx: (max.x - min.x) / 2, hz: (max.z - min.z) / 2 };
}
// Rayon du tronc : points où les arêtes du bois traversent le plan à la hauteur h (modèle haut de 1).
export function rayonTronc(parts, h = 0.08) {
  const pts = [];
  for (const { geometry: g, material: m } of parts) {
    if (m.userData?.leaf || m.alphaTest > 0) continue;
    const P = g.attributes.position, I = g.index?.array, n = I ? I.length : P.count;
    for (let t = 0; t < n; t += 3) for (let e = 0; e < 3; e++) {
      const a = I ? I[t + e] : t + e, b = I ? I[t + (e + 1) % 3] : t + (e + 1) % 3, ya = P.getY(a), yb = P.getY(b);
      if ((ya - h) * (yb - h) >= 0) continue;
      const f = (h - ya) / (yb - ya);
      pts.push([P.getX(a) + (P.getX(b) - P.getX(a)) * f, P.getZ(a) + (P.getZ(b) - P.getZ(a)) * f]);
    }
  }
  if (!pts.length) return null;
  const median = (k) => { const v = pts.map((p) => p[k]).sort((a, b) => a - b); return v[v.length >> 1]; };
  const x = median(0), z = median(1), d = pts.map((p) => Math.hypot(p[0] - x, p[1] - z)).sort((a, b) => a - b);
  return d[Math.floor((d.length - 1) * 0.8)];
}
// Un cercle par pied d'arbre d'un NearSet (nearveg.js).
export function arbres(collisions, set) {
  const n = set.proches || set.meshes.length;
  const rayons = Array.from({ length: n }, (_, v) => rayonTronc(set.meshes[v].map((im) => ({ geometry: im.geometry, material: im.material }))));
  for (const cell of set.cells.values()) for (const t of cell) {
    const r = rayons[t.v] === null ? 0.2 : rayons[t.v] * t.s * (t.width ?? 1);
    collisions.cercle(t.x, t.y, Math.max(0.12, Math.min(0.7, r)), 'arbres');
  }
  return rayons;
}
