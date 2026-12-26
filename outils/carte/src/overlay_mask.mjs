// Contrôle visuel du masque d'avant-plan : superpose les tuiles de masque (magenta) sur une région de l'image brute.
// Usage : node overlay_mask.mjs raw.rgb W H maskZoomDir tile x y w h out.png [scale=1]
import fs from 'node:fs';
import path from 'node:path';
import { decodePNG, encodePNG } from './png.mjs';

const [raw, Ws, Hs, maskDir, tileS, xs, ys, ws, hs, out, scS] = process.argv.slice(2);
const W = Number(Ws), H = Number(Hs), T = Number(tileS), X = Number(xs), Y = Number(ys), w = Number(ws), h = Number(hs), S = Number(scS || 1);
const fd = fs.openSync(raw, 'r');
const img = new Uint8Array(w * h * 3), row = Buffer.alloc(w * 3);
for (let y = 0; y < h; y++) {
  row.fill(0);
  const yy = Y + y;
  if (yy >= 0 && yy < H) { const xa = Math.max(0, X), xb = Math.min(W, X + w); if (xb > xa) fs.readSync(fd, row, (xa - X) * 3, (xb - xa) * 3, (yy * W + xa) * 3); }
  img.set(row, y * w * 3);
}
let covered = 0;
for (let ty = Math.floor(Y / T); ty <= Math.floor((Y + h - 1) / T); ty++) for (let tx = Math.floor(X / T); tx <= Math.floor((X + w - 1) / T); tx++) {
  const f = path.join(maskDir, `${tx}_${ty}.png`);
  if (!fs.existsSync(f)) continue;
  const m = decodePNG(fs.readFileSync(f));
  for (let y = 0; y < m.h; y++) for (let x = 0; x < m.w; x++) {
    if (!m.alpha[y * m.w + x]) continue;
    const gx = tx * T + x - X, gy = ty * T + y - Y;
    if (gx < 0 || gy < 0 || gx >= w || gy >= h) continue;
    const o = (gy * w + gx) * 3;
    img[o] = (img[o] * 0.35 + 255 * 0.65) | 0; img[o + 1] = (img[o + 1] * 0.35) | 0; img[o + 2] = (img[o + 2] * 0.35 + 255 * 0.65) | 0; covered++;
  }
}
const o2 = new Uint8Array(w * S * h * S * 3);
for (let y = 0; y < h * S; y++) for (let x = 0; x < w * S; x++) { const a = (((y / S) | 0) * w + ((x / S) | 0)) * 3, b = (y * w * S + x) * 3; o2[b] = img[a]; o2[b + 1] = img[a + 1]; o2[b + 2] = img[a + 2]; }
fs.writeFileSync(out, encodePNG(w * S, h * S, o2));
console.log(`écrit ${out} (${w * S}x${h * S}), ${covered} pixels de masque dans la vue`);
