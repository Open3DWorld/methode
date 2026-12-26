// Assemble un niveau de pyramide en une image PNG (contrôle visuel). Usage : node assemble_level.mjs tilesDir z out.png [x0 y0 x1 y1 en tuiles]
import fs from 'node:fs';
import path from 'node:path';
import { decodePNG, encodePNG } from './png.mjs';

const [dir, zs, out, ax0, ay0, ax1, ay1] = process.argv.slice(2);
const idx = JSON.parse(fs.readFileSync(path.join(dir, 'index.json'), 'utf8'));
const z = Number(zs), lv = idx.levels.find((l) => l.z === z), T = idx.tile, paper = idx.paper;
const x0 = Number(ax0 ?? 0), y0 = Number(ay0 ?? 0), x1 = Number(ax1 ?? lv.cols - 1), y1 = Number(ay1 ?? lv.rows - 1);
const W = Math.min(lv.w, (x1 + 1) * T) - x0 * T, H = Math.min(lv.h, (y1 + 1) * T) - y0 * T;
const img = new Uint8Array(W * H * 3);
for (let i = 0; i < W * H; i++) { img[i * 3] = paper[0]; img[i * 3 + 1] = paper[1]; img[i * 3 + 2] = paper[2]; }
for (const name of lv.tiles) {
  const [tx, ty] = name.split('_').map(Number);
  if (tx < x0 || tx > x1 || ty < y0 || ty > y1) continue;
  const t = decodePNG(fs.readFileSync(path.join(dir, String(z), name + '.png')));
  for (let y = 0; y < t.h; y++) for (let x = 0; x < t.w; x++) {
    const gx = (tx - x0) * T + x, gy = (ty - y0) * T + y;
    if (gx >= W || gy >= H) continue;
    const o = (gy * W + gx) * 3, s = (y * t.w + x) * 3;
    img[o] = t.rgb[s]; img[o + 1] = t.rgb[s + 1]; img[o + 2] = t.rgb[s + 2];
  }
}
fs.writeFileSync(out, encodePNG(W, H, img));
console.log(`niveau ${z} : ${W}x${H} -> ${out}`);
