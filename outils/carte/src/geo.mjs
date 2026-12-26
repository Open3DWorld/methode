// Projection Lambert-93 (EPSG:2154) : formules directes et inverses (conique conforme à 2 parallèles, GRS80).
// Vérifié contre l'IGN : (3.87961373 E, 43.60772213 N) -> (771034.60, 6279136.70).
const a = 6378137.0;
const f = 1 / 298.257222101;
const e2 = 2 * f - f * f;
const e = Math.sqrt(e2);
const rad = Math.PI / 180;
const phi0 = 46.5 * rad, lam0 = 3 * rad, phi1 = 44 * rad, phi2 = 49 * rad;
const X0 = 700000, Y0 = 6600000;

const m = (p) => Math.cos(p) / Math.sqrt(1 - e2 * Math.sin(p) ** 2);
const t = (p) => Math.tan(Math.PI / 4 - p / 2) / Math.pow((1 - e * Math.sin(p)) / (1 + e * Math.sin(p)), e / 2);
const n = (Math.log(m(phi1)) - Math.log(m(phi2))) / (Math.log(t(phi1)) - Math.log(t(phi2)));
const F = m(phi1) / (n * Math.pow(t(phi1), n));
const rho0 = a * F * Math.pow(t(phi0), n);

export function lonlatToL93(lon, lat) {
  const p = lat * rad, l = lon * rad;
  const rho = a * F * Math.pow(t(p), n);
  const th = n * (l - lam0);
  return [X0 + rho * Math.sin(th), Y0 + rho0 - rho * Math.cos(th)];
}

export function l93ToLonlat(E, N) {
  const dx = E - X0, dy = rho0 - (N - Y0);
  const rho = Math.hypot(dx, dy);
  const th = Math.atan2(dx, dy);
  const tt = Math.pow(rho / (a * F), 1 / n);
  let p = Math.PI / 2 - 2 * Math.atan(tt);
  for (let i = 0; i < 12; i++) {
    p = Math.PI / 2 - 2 * Math.atan(tt * Math.pow((1 - e * Math.sin(p)) / (1 + e * Math.sin(p)), e / 2));
  }
  return [(th / n + lam0) / rad, p / rad];
}

// Autotest en ligne de commande : node geo.mjs
if (import.meta.url === `file://${process.argv[1]}`) {
  const [E, N] = lonlatToL93(3.87961373, 43.60772213);
  console.log('directe', E.toFixed(2), N.toFixed(2), '(attendu 771034.60 6279136.70)');
  const [lo, la] = l93ToLonlat(E, N);
  console.log('inverse', lo.toFixed(8), la.toFixed(8), '(attendu 3.87961373 43.60772213)');
}
