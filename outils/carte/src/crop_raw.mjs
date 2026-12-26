// Découpe une région d'une image brute RGB en PNG (pour contrôle visuel). Option : agrandissement entier (pixels nets).
// Usage : node crop_raw.mjs raw.rgb W H x y w h out.png [scale=1]
import fs from 'node:fs';
import { encodePNG } from './png.mjs';

const [raw, W, H, x0, y0, w, h, out, sc] = process.argv.slice(2);
const Wn = Number(W), Hn = Number(H), X = Number(x0), Y = Number(y0), cw = Number(w), ch = Number(h), S = Number(sc || 1);
const fd = fs.openSync(raw, 'r');
const rgb = new Uint8Array(cw * S * ch * S * 3);
const row = Buffer.alloc(cw * 3);
for (let y = 0; y < ch; y++) {
  const yy = Y + y;
  row.fill(0);
  if (yy >= 0 && yy < Hn) {
    const xa = Math.max(0, X), xb = Math.min(Wn, X + cw);
    if (xb > xa) fs.readSync(fd, row, (xa - X) * 3, (xb - xa) * 3, (yy * Wn + xa) * 3);
  }
  for (let sy = 0; sy < S; sy++) for (let x = 0; x < cw; x++) for (let sx = 0; sx < S; sx++) {
    const o = (((y * S + sy) * cw + x) * S + sx) * 3;
    rgb[o] = row[x * 3]; rgb[o + 1] = row[x * 3 + 1]; rgb[o + 2] = row[x * 3 + 2];
  }
}
fs.writeFileSync(out, encodePNG(cw * S, ch * S, rgb));
console.log('écrit', out, `${cw * S}x${ch * S}`);
