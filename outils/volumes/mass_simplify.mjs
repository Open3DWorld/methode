// Simplifie le toit d'un volume « LiDAR + orthophoto » (tools/lidar_mass.py) avec meshoptimizer (bordures figées, erreur absolue ~ E m)
// et écrit le paquet du site : site/data/mass_NOM.bin + mass_NOM.json. Usage : node tools/gltf/mass_simplify.mjs NOM [E=0.12]
import fs from 'node:fs';
import { MeshoptSimplifier } from 'meshoptimizer';
const [name, E = '0.12'] = process.argv.slice(2), dir = `research/mass/${name}`, J = JSON.parse(fs.readFileSync(`${dir}/raw.json`));
const rd = (f, T) => { const b = fs.readFileSync(`${dir}/${f}`); return new T(b.buffer, b.byteOffset, b.byteLength / T.BYTES_PER_ELEMENT); };
const V = rd('raw_roof_v.bin', Float32Array), F = rd('raw_roof_f.bin', Uint32Array);
await MeshoptSimplifier.ready;
// positions recentrées (précision) pour le calcul d'erreur ; erreur relative = E / taille
const [ox, oy] = [J.ortho[0], J.ortho[1]], P = new Float32Array(V.length);
for (let i = 0; i < V.length; i += 3) { P[i] = V[i] - ox; P[i + 1] = V[i + 1] - oy; P[i + 2] = V[i + 2]; }
const ext = Math.max(J.ortho[2] - J.ortho[0], J.ortho[3] - J.ortho[1]);
const [Fs, err] = MeshoptSimplifier.simplify(F, P, 3, 0, Number(E) / ext, ['LockBorder']);
// compactage des sommets utilisés
const map = new Int32Array(V.length / 3).fill(-1), nv = []; let k = 0; const Fo = new Uint32Array(Fs.length);
for (let i = 0; i < Fs.length; i++) { const v = Fs[i]; if (map[v] < 0) { map[v] = k++; nv.push(V[v * 3], V[v * 3 + 1], V[v * 3 + 2]); } Fo[i] = map[v]; }
const RV = new Float32Array(nv), WV = rd('raw_wall_v.bin', Float32Array), WU = rd('raw_wall_uv.bin', Float32Array), WF = rd('raw_wall_f.bin', Uint32Array);
const parts = [RV, Fo, WV, WU, WF], off = []; let o = 0; for (const p of parts) { off.push([o, p.length]); o += p.byteLength; }
const buf = Buffer.alloc(o); parts.forEach((p, i) => Buffer.from(p.buffer, p.byteOffset, p.byteLength).copy(buf, off[i][0]));
fs.writeFileSync(`site/data/mass_${name}.bin`, buf);
fs.writeFileSync(`site/data/mass_${name}.json`, JSON.stringify({ name, ids: J.ids, ortho: J.ortho, walls: J.walls, parts: { roofV: off[0], roofF: off[1], wallV: off[2], wallUV: off[3], wallF: off[4] } }));
console.log(name, 'toit', F.length / 3, '→', Fo.length / 3, 'triangles (erreur', (err * ext).toFixed(3), 'm) ; murs', WF.length / 3, 'triangles ;', Math.round(o / 1024), 'Ko');
