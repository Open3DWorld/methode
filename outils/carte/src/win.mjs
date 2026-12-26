// Lecture de fenêtres rectangulaires dans les rasters bruts de la grille (lignes du nord vers le sud).
// openGrid(dataDir) -> { meta, cols, rows, cell, e0, n1, f32(name,c0,r0,w,h), u8(...), u16(...), rgb(name,...) }
// Les fenêtres peuvent déborder de la grille : les cellules hors grille valent `fill` (0 par défaut ; NaN pour f32 si demandé).
import fs from 'node:fs';
import path from 'node:path';

export function openGrid(dataDir) {
  const meta = JSON.parse(fs.readFileSync(path.join(dataDir, 'meta.json'), 'utf8'));
  const { cols, rows } = meta;
  const fds = {};
  const fd = (name) => fds[name] || (fds[name] = fs.openSync(path.join(dataDir, name), 'r'));
  function read(name, bytes, c0, r0, w, h, Ctor, fill) {
    const out = new Ctor(w * h * (bytes / Ctor.BYTES_PER_ELEMENT));
    if (fill !== undefined && fill !== 0) out.fill(fill);
    const u8 = new Uint8Array(out.buffer, out.byteOffset, out.byteLength);
    const ca = Math.max(0, c0), cb = Math.min(cols, c0 + w);
    if (cb <= ca) return out;
    for (let r = 0; r < h; r++) {
      const rr = r0 + r;
      if (rr < 0 || rr >= rows) continue;
      fs.readSync(fd(name), u8, (r * w + (ca - c0)) * bytes, (cb - ca) * bytes, (rr * cols + ca) * bytes);
    }
    return out;
  }
  return {
    meta, cols, rows, cell: meta.cell, e0: meta.e0, n1: meta.n1,
    f32: (name, c0, r0, w, h, fill = 0) => read(name, 4, c0, r0, w, h, Float32Array, fill),
    u8: (name, c0, r0, w, h) => read(name, 1, c0, r0, w, h, Uint8Array),
    u16: (name, c0, r0, w, h) => read(name, 2, c0, r0, w, h, Uint16Array),
    rgb: (name, c0, r0, w, h) => read(name, 3, c0, r0, w, h, Uint8Array),
    close: () => { for (const k of Object.keys(fds)) fs.closeSync(fds[k]); },
  };
}

export const lum = (r, g, b) => 0.299 * r + 0.587 * g + 0.114 * b;

/** Échantillonnage bilinéaire d'un tableau float w×h en (x,y) (centre de cellule = entier). */
export function bilinear(a, w, h, x, y) {
  if (x < 0) x = 0; else if (x > w - 1.001) x = w - 1.001;
  if (y < 0) y = 0; else if (y > h - 1.001) y = h - 1.001;
  const x0 = x | 0, y0 = y | 0, fx = x - x0, fy = y - y0, i = y0 * w + x0;
  return (a[i] * (1 - fx) + a[i + 1] * fx) * (1 - fy) + (a[i + w] * (1 - fx) + a[i + w + 1] * fx) * fy;
}
