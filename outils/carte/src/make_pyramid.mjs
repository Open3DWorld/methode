// Pyramide de tuiles PNG indexées à partir d'une image pleine résolution (RGB brut ou PNG).
// Usage : node make_pyramid.mjs --src raw.rgb --w 12473 --h 6446 --out site/tiles/day [--tile 512] [--colors 64]
//                               [--lower-colors 256] [--paper 241,234,220]
//         node make_pyramid.mjs --src image.png --out site/tiles/day ...
// Sortie : <out>/<z>/<x>_<y>.png (niveau maxZ = pleine résolution, palette commune de --colors couleurs ;
//          niveaux inférieurs = moyenne 2x2, palette de --lower-colors couleurs par niveau), <out>/index.json,
//          <out>/palette.json. Les tuiles entièrement « papier » ne sont pas écrites.
import fs from 'node:fs';
import path from 'node:path';
import { decodePNG, encodePNG8 } from './png.mjs';

const args = process.argv.slice(2);
const opt = (k, d) => { const i = args.indexOf('--' + k); return i >= 0 ? args[i + 1] : d; };
const src = opt('src'), outDir = path.resolve(opt('out'));
const TILE = Number(opt('tile', 512)), NCOL = Number(opt('colors', 64)), NLOW = Number(opt('lower-colors', 256));
const paper = opt('paper', '241,234,220').split(',').map(Number);

// --- image source -------------------------------------------------------------------------------------
let W, H, rgb;
if (/\.png$/i.test(src)) {
  const d = decodePNG(fs.readFileSync(src)); W = d.w; H = d.h; rgb = d.rgb;
} else {
  W = Number(opt('w')); H = Number(opt('h'));
  const b = fs.readFileSync(src);
  if (b.length !== W * H * 3) throw new Error(`taille brute ${b.length} != ${W}x${H}x3`);
  rgb = new Uint8Array(b.buffer, b.byteOffset, b.length);
}
const maxZ = Math.max(0, Math.ceil(Math.log2(Math.max(W, H) / TILE)));
console.log(`image ${W}x${H}, niveaux 0..${maxZ}, tuiles ${TILE}`);

// --- palette : coupe médiane sur un échantillon -----------------------------------------------------------
function medianCut(points, n) { // points : Uint8Array r,g,b,r,g,b...
  const cnt = points.length / 3;
  let boxes = [{ idx: Uint32Array.from({ length: cnt }, (_, i) => i) }];
  const range = (bx) => {
    let r0 = 255, r1 = 0, g0 = 255, g1 = 0, b0 = 255, b1 = 0;
    for (const i of bx.idx) {
      const r = points[i * 3], g = points[i * 3 + 1], b = points[i * 3 + 2];
      if (r < r0) r0 = r; if (r > r1) r1 = r; if (g < g0) g0 = g; if (g > g1) g1 = g; if (b < b0) b0 = b; if (b > b1) b1 = b;
    }
    return [r1 - r0, g1 - g0, b1 - b0];
  };
  for (const bx of boxes) bx.rng = range(bx);
  while (boxes.length < n) {
    let bi = -1, bs = -1;
    boxes.forEach((bx, i) => { const s = Math.max(...bx.rng) * Math.sqrt(bx.idx.length); if (bx.idx.length > 1 && s > bs) { bs = s; bi = i; } });
    if (bi < 0) break;
    const bx = boxes[bi], ch = bx.rng.indexOf(Math.max(...bx.rng));
    const sorted = Array.from(bx.idx).sort((a, b) => points[a * 3 + ch] - points[b * 3 + ch]);
    const mid = sorted.length >> 1;
    const a = { idx: Uint32Array.from(sorted.slice(0, mid)) }, b = { idx: Uint32Array.from(sorted.slice(mid)) };
    a.rng = range(a); b.rng = range(b);
    boxes.splice(bi, 1, a, b);
  }
  return boxes.map((bx) => {
    let r = 0, g = 0, b = 0;
    for (const i of bx.idx) { r += points[i * 3]; g += points[i * 3 + 1]; b += points[i * 3 + 2]; }
    const k = bx.idx.length;
    return [Math.round(r / k), Math.round(g / k), Math.round(b / k)];
  });
}
function buildPalette(img, w, h, n, step) {
  const pts = [];
  for (let y = 0; y < h; y += step) for (let x = 0; x < w; x += step) {
    const o = (y * w + x) * 3;
    if (img[o] === paper[0] && img[o + 1] === paper[1] && img[o + 2] === paper[2]) continue;
    pts.push(img[o], img[o + 1], img[o + 2]);
  }
  const pal = pts.length ? medianCut(Uint8Array.from(pts), n - 1) : [];
  pal.unshift(paper.slice()); // entrée 0 = papier exact
  return pal;
}
function buildLUT(pal) { // 6 bits par canal
  const lut = new Uint8Array(64 * 64 * 64);
  for (let r = 0; r < 64; r++) for (let g = 0; g < 64; g++) for (let b = 0; b < 64; b++) {
    const R = r * 4 + 2, G = g * 4 + 2, B = b * 4 + 2;
    let best = 0, bd = 1e12;
    for (let k = 0; k < pal.length; k++) {
      const dr = R - pal[k][0], dg = G - pal[k][1], db = B - pal[k][2];
      const d = 0.30 * dr * dr + 0.59 * dg * dg + 0.11 * db * db;
      if (d < bd) { bd = d; best = k; }
    }
    lut[(r << 12) | (g << 6) | b] = best;
  }
  return lut;
}

// --- niveaux : moyenne 2x2 ---------------------------------------------------------------------------------
function halve(img, w, h) {
  const nw = Math.ceil(w / 2), nh = Math.ceil(h / 2), out = new Uint8Array(nw * nh * 3);
  for (let y = 0; y < nh; y++) for (let x = 0; x < nw; x++) {
    let r = 0, g = 0, b = 0, n = 0;
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      const xx = x * 2 + dx, yy = y * 2 + dy;
      if (xx < w && yy < h) { const o = (yy * w + xx) * 3; r += img[o]; g += img[o + 1]; b += img[o + 2]; n++; }
    }
    const o = (y * nw + x) * 3; out[o] = Math.round(r / n); out[o + 1] = Math.round(g / n); out[o + 2] = Math.round(b / n);
  }
  return { img: out, w: nw, h: nh };
}

// --- écriture des tuiles d'un niveau -----------------------------------------------------------------------
function writeLevel(z, img, w, h, ncol, step) {
  const pal = buildPalette(img, w, h, ncol, step), lut = buildLUT(pal);
  const palFlat = Uint8Array.from(pal.flat());
  const dir = path.join(outDir, String(z));
  fs.mkdirSync(dir, { recursive: true });
  const tiles = [];
  const cols = Math.ceil(w / TILE), rows = Math.ceil(h / TILE);
  let bytes = 0;
  for (let ty = 0; ty < rows; ty++) for (let tx = 0; tx < cols; tx++) {
    const x0 = tx * TILE, y0 = ty * TILE, tw = Math.min(TILE, w - x0), th = Math.min(TILE, h - y0);
    const idx = new Uint8Array(tw * th);
    let nonPaper = 0;
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      const o = ((y0 + y) * w + x0 + x) * 3;
      const r = img[o], g = img[o + 1], b = img[o + 2];
      const k = lut[((r >> 2) << 12) | ((g >> 2) << 6) | (b >> 2)];
      const isPaper = r === paper[0] && g === paper[1] && b === paper[2];
      idx[y * tw + x] = isPaper ? 0 : (k === 0 ? 0 : k);
      if (!isPaper) nonPaper++;
    }
    if (!nonPaper) continue;
    const png = encodePNG8(tw, th, idx, palFlat);
    fs.writeFileSync(path.join(dir, `${tx}_${ty}.png`), png);
    bytes += png.length; tiles.push(`${tx}_${ty}`);
  }
  console.log(`niveau ${z} : ${w}x${h}, ${tiles.length}/${cols * rows} tuiles, ${(bytes / 1e6).toFixed(1)} Mo, ${pal.length} couleurs`);
  return { z, w, h, cols, rows, tiles, palette: pal.length };
}

fs.mkdirSync(outDir, { recursive: true });
const levels = [];
let cur = { img: rgb, w: W, h: H };
for (let z = maxZ; z >= 0; z--) {
  const top = z === maxZ;
  levels.unshift(writeLevel(z, cur.img, cur.w, cur.h, top ? NCOL : NLOW, top ? 5 : 2));
  if (z > 0) cur = halve(cur.img, cur.w, cur.h);
}
fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify({ width: W, height: H, tile: TILE, maxZoom: maxZ, paper, levels }));
console.log('terminé :', outDir);
