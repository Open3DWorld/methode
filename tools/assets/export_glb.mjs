// Export a code-drawn three.js object to GLB in Node, canvas textures included.
// Usage: node export_glb.mjs ./my-model.mjs out.glb
// The module's default export receives THREE and returns an Object3D. It may use document.createElement('canvas').
import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { createCanvas, ImageData } from '@napi-rs/canvas';

const [, , modulePath, out] = process.argv;
if (!out) { console.error('usage: node export_glb.mjs model.mjs out.glb'); process.exit(1); }

const canvas = () => { const c = createCanvas(1, 1); c.toBlob = (cb, type = 'image/png') => cb(new Blob([c.toBuffer('image/png')], { type })); return c; };
globalThis.document = { createElement: canvas };
globalThis.HTMLCanvasElement = createCanvas(1, 1).constructor;
globalThis.ImageData = ImageData;
globalThis.FileReader = class {
  readAsArrayBuffer(b) { b.arrayBuffer().then((r) => { this.result = r; this.onloadend?.(); }); }
  readAsDataURL(b) { b.arrayBuffer().then((r) => { this.result = 'data:' + b.type + ';base64,' + Buffer.from(r).toString('base64'); this.onloadend?.(); }); }
};

const root = await (await import(pathToFileURL(resolve(modulePath)))).default(THREE);

// Standard materials only; keep a copy of each canvas texture, the right way up for glTF.
const images = new Map(), converted = new Map();
const standard = (m) => {
  if (converted.has(m)) return converted.get(m);
  const s = new THREE.MeshStandardMaterial({ map: m.map, color: m.color, vertexColors: m.vertexColors, side: m.side, roughness: m.roughness ?? 0.5, metalness: m.metalness ?? 0 });
  s.name = m.name || 'material-' + converted.size;
  if (m.map?.image?.getContext) {
    s.name = 'tex-' + converted.size;
    const src = m.map.image, c = createCanvas(src.width, src.height), g = c.getContext('2d');
    if (m.map.flipY) { g.translate(0, src.height); g.scale(1, -1); }
    g.drawImage(src, 0, 0);
    images.set(s.name, c.toBuffer('image/png'));
  }
  converted.set(m, s);
  return s;
};
root.traverse((o) => { if (o.isMesh) o.material = Array.isArray(o.material) ? o.material.map(standard) : standard(o.material); });

// Outside a browser the exporter writes black images: replace each one with our own PNG.
function inject(glb) {
  const n = glb.readUInt32LE(12), j = JSON.parse(glb.subarray(20, 20 + n).toString()), bin = glb.subarray(28 + n);
  const repl = new Map((j.materials || []).filter((m) => images.has(m.name)).map((m) => [j.images[j.textures[m.pbrMetallicRoughness.baseColorTexture.index].source].bufferView, images.get(m.name)]));
  const parts = []; let off = 0;
  j.bufferViews.forEach((v, i) => {
    const data = repl.get(i) || bin.subarray(v.byteOffset || 0, (v.byteOffset || 0) + v.byteLength), pad = Buffer.alloc((4 - (data.length % 4)) % 4);
    v.byteOffset = off; v.byteLength = data.length; parts.push(data, pad); off += data.length + pad.length;
  });
  j.buffers[0].byteLength = off;
  let t = Buffer.from(JSON.stringify(j)); t = Buffer.concat([t, Buffer.alloc((4 - (t.length % 4)) % 4, 32)]);
  const h = Buffer.alloc(20); [0x46546c67, 2, 28 + t.length + off, t.length, 0x4e4f534a].forEach((v, i) => h.writeUInt32LE(v, i * 4));
  const h2 = Buffer.alloc(8); h2.writeUInt32LE(off, 0); h2.writeUInt32LE(0x004e4942, 4);
  return Buffer.concat([h, t, h2, ...parts]);
}

const glb = Buffer.from(await new GLTFExporter().parseAsync(root, { binary: true }));
writeFileSync(out, inject(glb));
console.log('written', out, 'textures', images.size);
