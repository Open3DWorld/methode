// PNG sans dépendance : encodeur RGB (filtre « Up »), encodeur indexé 8 bits (PLTE, filtre adaptatif, tRNS optionnel)
// et décodeur (couleurs 0, 2, 3, 6 ; profondeur 8, plus 1/2/4 pour l'indexé ; non entrelacé).
import zlib from 'node:zlib';

const crcTable = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = crcTable[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
function ihdr(w, h, depth, ctype) {
  const b = Buffer.alloc(13);
  b.writeUInt32BE(w, 0); b.writeUInt32BE(h, 4); b[8] = depth; b[9] = ctype; b[10] = 0; b[11] = 0; b[12] = 0;
  return chunk('IHDR', b);
}

/** rgb : Uint8Array de w*h*3 (lignes de haut en bas). */
export function encodePNG(w, h, rgb) {
  const stride = w * 3;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (stride + 1);
    if (y === 0) { raw[o] = 0; raw.set(rgb.subarray(0, stride), o + 1); continue; }
    raw[o] = 2;
    const cur = y * stride, prev = (y - 1) * stride;
    for (let i = 0; i < stride; i++) raw[o + 1 + i] = (rgb[cur + i] - rgb[prev + i]) & 255;
  }
  return Buffer.concat([SIG, ihdr(w, h, 8, 2), chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', Buffer.alloc(0))]);
}

/**
 * Indexé 8 bits. idx : Uint8Array w*h ; palette : Uint8Array/array de n*3 ; trns : tableau d'alphas (optionnel).
 * Filtre choisi par ligne (None / Sub / Up) : celui qui produit le moins de transitions entre octets voisins.
 */
export function encodePNG8(w, h, idx, palette, trns, level = 9) {
  const raw = Buffer.alloc((w + 1) * h);
  const tmpSub = new Uint8Array(w), tmpUp = new Uint8Array(w);
  const trans = (a) => { let n = 0; for (let i = 1; i < a.length; i++) if (a[i] !== a[i - 1]) n++; return n; };
  for (let y = 0; y < h; y++) {
    const o = y * (w + 1), row = idx.subarray(y * w, (y + 1) * w);
    let best = 0, bestT = trans(row);
    tmpSub[0] = row[0];
    for (let i = 1; i < w; i++) tmpSub[i] = (row[i] - row[i - 1]) & 255;
    const tSub = trans(tmpSub);
    if (tSub < bestT) { best = 1; bestT = tSub; }
    if (y > 0) {
      const prev = idx.subarray((y - 1) * w, y * w);
      for (let i = 0; i < w; i++) tmpUp[i] = (row[i] - prev[i]) & 255;
      const tUp = trans(tmpUp);
      if (tUp <= bestT) { best = 2; bestT = tUp; }
    }
    raw[o] = best;
    raw.set(best === 0 ? row : best === 1 ? tmpSub : tmpUp, o + 1);
  }
  const parts = [SIG, ihdr(w, h, 8, 3), chunk('PLTE', Buffer.from(palette))];
  if (trns) parts.push(chunk('tRNS', Buffer.from(trns)));
  parts.push(chunk('IDAT', zlib.deflateSync(raw, { level })), chunk('IEND', Buffer.alloc(0)));
  return Buffer.concat(parts);
}

/** Masque binaire : bytes = Uint8Array w*h (0 transparent, autre = opaque noir). */
export function encodeMask(w, h, bytes) {
  const idx = new Uint8Array(w * h);
  for (let i = 0; i < idx.length; i++) idx[i] = bytes[i] ? 1 : 0;
  return encodePNG8(w, h, idx, [0, 0, 0, 0, 0, 0], [0, 255]);
}

/** Décodage → { w, h, rgb:Uint8Array(w*h*3), alpha:Uint8Array|null } */
export function decodePNG(buf) {
  if (!buf.subarray(0, 8).equals(SIG)) throw new Error('pas un PNG');
  let p = 8, w = 0, h = 0, depth = 0, ctype = 0, inter = 0, plte = null, trns = null;
  const idat = [];
  while (p < buf.length) {
    const len = buf.readUInt32BE(p), type = buf.toString('ascii', p + 4, p + 8), d = buf.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); depth = d[8]; ctype = d[9]; inter = d[12]; }
    else if (type === 'PLTE') plte = d;
    else if (type === 'tRNS') trns = d;
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'IEND') break;
    p += 12 + len;
  }
  if (inter) throw new Error('PNG entrelacé non pris en charge');
  const chans = { 0: 1, 2: 3, 3: 1, 6: 4 }[ctype];
  if (!chans) throw new Error('type de couleur PNG non pris en charge : ' + ctype);
  if (depth !== 8 && !(ctype === 3 && depth < 8)) throw new Error('profondeur PNG non prise en charge : ' + depth);
  const bpp = Math.max(1, (chans * depth) >> 3);
  const stride = Math.ceil((w * chans * depth) / 8);
  const data = zlib.inflateSync(Buffer.concat(idat));
  const out = Buffer.alloc(stride * h);
  for (let y = 0; y < h; y++) {
    const ft = data[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride, up = (y - 1) * stride;
    for (let i = 0; i < stride; i++) {
      const x = data[src + i];
      const a = i >= bpp ? out[dst + i - bpp] : 0, b = y > 0 ? out[up + i] : 0, c = i >= bpp && y > 0 ? out[up + i - bpp] : 0;
      let v;
      switch (ft) {
        case 0: v = x; break;
        case 1: v = x + a; break;
        case 2: v = x + b; break;
        case 3: v = x + ((a + b) >> 1); break;
        case 4: { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); break; }
        default: throw new Error('filtre PNG inconnu ' + ft);
      }
      out[dst + i] = v & 255;
    }
  }
  const rgb = new Uint8Array(w * h * 3);
  let alpha = null;
  if (ctype === 2) rgb.set(out.subarray(0, w * h * 3));
  else if (ctype === 6) { alpha = new Uint8Array(w * h); for (let i = 0; i < w * h; i++) { rgb[i * 3] = out[i * 4]; rgb[i * 3 + 1] = out[i * 4 + 1]; rgb[i * 3 + 2] = out[i * 4 + 2]; alpha[i] = out[i * 4 + 3]; } }
  else if (ctype === 0) for (let i = 0; i < w * h; i++) rgb[i * 3] = rgb[i * 3 + 1] = rgb[i * 3 + 2] = out[i];
  else {
    if (trns) alpha = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let v;
        if (depth === 8) v = out[y * stride + x];
        else { const per = 8 / depth, byte = out[y * stride + ((x / per) | 0)], shift = 8 - depth * ((x % per) + 1); v = (byte >> shift) & ((1 << depth) - 1); }
        const o = (y * w + x) * 3;
        rgb[o] = plte[v * 3]; rgb[o + 1] = plte[v * 3 + 1]; rgb[o + 2] = plte[v * 3 + 2];
        if (alpha) alpha[y * w + x] = v < trns.length ? trns[v] : 255;
      }
    }
  }
  return { w, h, rgb, alpha };
}
