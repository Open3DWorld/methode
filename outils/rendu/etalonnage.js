// V80 : étalonnage par table 3D (17³, 20 Ko, calculée ici, aucun fichier chargé). Trois ambiances mêlées selon le temps et l'heure.
// Idée reprise de csdjk/GameDev-AI (skills color-grading-lut et lift-gamma-gain, MIT, © 2026 csdjk) ; code réécrit.
import * as THREE from 'three';

const N = 17, q = new URLSearchParams(globalThis.location?.search || '');
export const actif = q.get('etal') !== 'non';
// wb : balance des blancs ; lift : relève des ombres ; gamma ; gain ; contraste (courbe en S) ; saturation
export const AMBIANCES = {
  soleil: { wb: [1.035, 1.0, .945], lift: [.006, .01, .024], gamma: [1.045, 1.035, 1.025], gain: [1, .998, .99], contraste: .16, saturation: 1.05 },
  couvert: { wb: [.985, 1.0, 1.025], lift: [.004, .006, .012], gamma: [1.015, 1.018, 1.022], gain: [.99, .996, 1], contraste: .09, saturation: .94 },
  nuit: { wb: [.985, .998, 1.018], lift: [.004, .007, .016], gamma: [1.06, 1.06, 1.07], gain: [1.03, 1.005, .985], contraste: .08, saturation: 1.0 },
};
const borne = (v) => Math.max(0, Math.min(1, v));
export function poids(nuit, nuages) { const n = borne(nuit || 0), c = borne(nuages || 0) * (1 - n); return { soleil: 1 - n - c, couvert: c, nuit: n }; }
// valeur étalonnée d'une couleur sRGB (0..1) ; le noir et le blanc restent neutres
export function etalonner([r, g, b], a) {
  const v = [r, g, b].map((x, i) => {
    let y = borne(x * a.wb[i]);
    y = borne(y * a.gain[i] + a.lift[i] * (1 - y));
    y = Math.pow(y, 1 / a.gamma[i]);
    return y + (y * y * (3 - 2 * y) - y) * a.contraste;
  });
  const l = .2126 * v[0] + .7152 * v[1] + .0722 * v[2];
  return v.map((x) => borne(l + (x - l) * a.saturation));
}
export function remplir(data, w) {
  let k = 0;
  for (let b = 0; b < N; b++) for (let g = 0; g < N; g++) for (let r = 0; r < N; r++) {
    const e = [r / (N - 1), g / (N - 1), b / (N - 1)], s = [0, 0, 0];
    for (const nom in AMBIANCES) if (w[nom] > 0) { const v = etalonner(e, AMBIANCES[nom]); for (let i = 0; i < 3; i++) s[i] += v[i] * w[nom]; }
    data[k++] = Math.round(s[0] * 255); data[k++] = Math.round(s[1] * 255); data[k++] = Math.round(s[2] * 255); data[k++] = 255;
  }
  return data;
}
const lut = new THREE.Data3DTexture(remplir(new Uint8Array(N * N * N * 4), poids(0, 0)), N, N, N);
lut.minFilter = lut.magFilter = THREE.LinearFilter; lut.unpackAlignment = 1; lut.needsUpdate = true;
lut.clone = () => lut;   // ShaderPass copie ses uniformes : la table doit rester partagée
export const lutU = { uLut: { value: lut }, uLutDose: { value: actif ? 1 : 0 } };
let cle = '0:0';
export function majEtalonnage(nuit, nuages) {
  if (!actif) return;
  const n = Math.round(borne(nuit || 0) * 20), c = Math.round(borne(nuages || 0) * 10), k = n + ':' + c;
  if (k === cle) return;
  cle = k; remplir(lut.image.data, poids(n / 20, c / 10)); lut.needsUpdate = true;
}
