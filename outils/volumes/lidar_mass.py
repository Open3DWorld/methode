"""Volumes « LiDAR + orthophoto » d'un groupe de gros bâtiments (Montpellier en Pocket 3D, 13/12) : toit = surface du MNS LiDAR HD
(0,5 m, filtré) triangulée sur une grille de 1 m découpée EXACTEMENT par l'emprise BD TOPO, texturé par le PCRS (IGN, ~5 cm, ré-échantillonné) ;
murs = emprise densifiée (1 m) du sol (MNT) au bord du toit. Sortie brute pour tools/gltf/mass_simplify.mjs (simplification meshopt, bordures figées).
Usage : .venv/bin/python -I tools/lidar_mass.py NOM ortho_res bid1 bid2 ...   (ortho_res en m, ex. 0.25)
Sortie : research/mass/NOM/raw.json + raw_*.bin, research/mass/NOM/ortho.webp (+ site/data/mass_NOM.webp)"""
import sys, os, json, math, subprocess
import numpy as np
from PIL import Image
from scipy import ndimage
import shapely
from shapely.geometry import Polygon, box
from shapely.prepared import prep
Image.MAX_IMAGE_PIXELS = None
FLAT = {int(v) for v in os.environ.get('FLAT', '').split(',') if v}   # bâtiments « boîte » : toit plat à la hauteur dominante (mode à 0,5 m)
name, ores, ids = sys.argv[1], float(sys.argv[2]), set(map(int, sys.argv[3:]))
import os
D = os.environ.get('DATA_DIR', 'data') + '/'
OE, ON = (int(v) for v in os.environ.get('ORIGINE', '771675,6279175').split(','))
COLS, ROWS, E0, N1 = (int(v) for v in os.environ.get('GRILLE', '14000,8000,768000,6281000').split(','))
CELL = 0.5
if os.path.exists(D + 'meta.json'):
    import json as _j
    _m = _j.load(open(D + 'meta.json'))
    COLS, ROWS, E0, N1 = _m['cols'], _m['rows'], _m['e0'], _m['n1']
cols, rows, e0, n1, cell = COLS, ROWS, E0, N1, CELL
dsm = np.memmap(D + 'dsm.f32', dtype=np.float32, mode='r', shape=(rows, cols)); dtm = np.memmap(D + 'dtm.f32', dtype=np.float32, mode='r', shape=(rows, cols))
out = f'research/mass/{name}'; os.makedirs(out, exist_ok=True)
B = json.load(open('site/data/buildings.json')); G = {}
for lst in B.values():
    for b in lst:
        if b[8] in ids:
            ps = []
            for pp in b[6]:
                rings = [[(r[i], r[i + 1]) for i in range(0, len(r), 2)] for r in pp]
                ps.append(Polygon(rings[0], rings[1:]).buffer(0))
            G[b[8]] = shapely.union_all(ps)
U = shapely.union_all(list(G.values())); x0, y0, x1, y1 = U.bounds; x0 -= 4; y0 -= 4; x1 += 4; y1 += 4
c0, c1 = int((x0 + OE - e0) / cell), int((x1 + OE - e0) / cell) + 1; r0, r1 = int((n1 - (y1 + ON)) / cell), int((n1 - (y0 + ON)) / cell) + 1
S = np.array(dsm[r0:r1, c0:c1], dtype=np.float32); T = np.array(dtm[r0:r1, c0:c1], dtype=np.float32)
gx0, gy1 = e0 + c0 * cell - OE, n1 - r0 * cell - ON   # coin haut-gauche (repère maquette) de la fenêtre raster
# masque des emprises (raster 0,5 m), toit lissé (médiane 5 = 2,5 m : voitures, édicules), valeurs hors emprise = plus proche valeur dedans
from PIL import ImageDraw
mk = Image.new('L', (S.shape[1], S.shape[0]), 0); dr = ImageDraw.Draw(mk)
toPx = lambda x, y: ((x - gx0) / cell, (gy1 - y) / cell)
for g in G.values():
    for p in getattr(g, 'geoms', [g]):
        dr.polygon([toPx(*c) for c in p.exterior.coords], fill=255)
        for h in p.interiors: dr.polygon([toPx(*c) for c in h.coords], fill=0)
M = np.array(mk) > 0
M2 = ndimage.binary_erosion(M, iterations=2)                          # cœur de l'emprise (sans les pixels de bord mêlés au sol)
R = ndimage.median_filter(S, size=5)
R = ndimage.median_filter(np.round(R * 2) / 2, size=9)   # paliers de 0,5 m puis médiane 4,5 m : enlève voitures, arbres en bordure, édicules
for bid in FLAT & set(G):
    mb = Image.new('L', (S.shape[1], S.shape[0]), 0); d2 = ImageDraw.Draw(mb)
    for p in getattr(G[bid], 'geoms', [G[bid]]): d2.polygon([toPx(*c) for c in p.exterior.coords], fill=255)
    mb = np.array(mb) > 0; core = ndimage.binary_erosion(mb, iterations=2) if ndimage.binary_erosion(mb, iterations=2).sum() > 50 else mb
    v, cnt = np.unique(np.round(R[core] * 2) / 2, return_counts=True); R[mb] = v[cnt.argmax()]
src = M2 if M2.sum() > 100 else M
_, (iy, ix) = ndimage.distance_transform_edt(~src, return_indices=True); R = R[iy, ix]
def bil(A, x, y):
    fx, fy = (x - gx0) / cell - .5, (gy1 - y) / cell - .5; i, j = int(math.floor(fy)), int(math.floor(fx)); i = min(max(i, 0), A.shape[0] - 2); j = min(max(j, 0), A.shape[1] - 2)
    ty, tx = min(max(fy - i, 0), 1), min(max(fx - j, 0), 1)
    return float(A[i, j] * (1 - tx) * (1 - ty) + A[i, j + 1] * tx * (1 - ty) + A[i + 1, j] * (1 - tx) * ty + A[i + 1, j + 1] * tx * ty)
# ---- toit : grille 1 m découpée par l'emprise ----
V, VI, F = [], {}, []
def vid(x, y):
    k = (round(x, 2), round(y, 2))
    if k not in VI: VI[k] = len(V); V.append((x, y, bil(R, x, y)))
    return VI[k]
step = 1.0
for bid, g in G.items():
    pg = prep(g); bx0, by0, bx1, by1 = g.bounds
    for gx in np.arange(math.floor(bx0), bx1, step):
        for gy in np.arange(math.floor(by0), by1, step):
            c = box(gx, gy, gx + step, gy + step)
            if pg.contains(c):
                a, b2, cc, d = vid(gx, gy), vid(gx + step, gy), vid(gx + step, gy + step), vid(gx, gy + step); F += [(a, b2, cc), (a, cc, d)]; continue
            if not pg.intersects(c): continue
            piece = g.intersection(c)
            if piece.area < 1e-4: continue
            tri = shapely.constrained_delaunay_triangles(piece)
            for t in getattr(tri, 'geoms', [tri]):
                if t.is_empty or t.area < 1e-5: continue
                p = list(t.exterior.coords)[:3]
                ids3 = [vid(*q) for q in p]
                # sens : normale vers le haut (sens trigonométrique dans le plan x, y)
                (ax, ay), (bx_, by_), (cx, cy) = p
                if (bx_ - ax) * (cy - ay) - (by_ - ay) * (cx - ax) < 0: ids3 = [ids3[0], ids3[2], ids3[1]]
                F.append(tuple(ids3))
V = np.array(V, dtype=np.float32); F = np.array(F, dtype=np.uint32)
# ---- murs : contours densifiés à 1 m, du sol au bord du toit ----
WV, WU, WF, ranges = [], [], [], []
for bid, g in G.items():
    v0, f0 = len(WV), len(WF)
    for p in getattr(g, 'geoms', [g]):
        for ring in [p.exterior, *p.interiors]:
            cs = list(ring.coords); pts = []
            for (ax, ay), (bx_, by_) in zip(cs, cs[1:]):
                L = math.hypot(bx_ - ax, by_ - ay); n = max(1, int(math.ceil(L / 1.0)))
                for k in range(n): pts.append((ax + (bx_ - ax) * k / n, ay + (by_ - ay) * k / n))
            pts.append(pts[0]); s = 0.0
            for k in range(len(pts) - 1):
                (ax, ay), (bx_, by_) = pts[k], pts[k + 1]; L = math.hypot(bx_ - ax, by_ - ay)
                za, zb = bil(R, ax, ay), bil(R, bx_, by_); ga, gb = bil(T, ax, ay) - .3, bil(T, bx_, by_) - .3
                i = len(WV); WV += [(ax, ay, ga), (bx_, by_, gb), (bx_, by_, zb), (ax, ay, za)]; WU += [(s, ga), (s + L, gb), (s + L, zb), (s, za)]
                WF += [(i, i + 1, i + 2), (i, i + 2, i + 3)]; s += L
    ranges.append({'bid': bid, 'v': [v0, len(WV) - v0], 'f': [f0, len(WF) - f0], 'top': round(float(R[M].max()) if M.any() else 0, 1)})
WV = np.array(WV, dtype=np.float32); WU = np.array(WU, dtype=np.float32); WF = np.array(WF, dtype=np.uint32)
V.tofile(f'{out}/raw_roof_v.bin'); F.tofile(f'{out}/raw_roof_f.bin'); WV.tofile(f'{out}/raw_wall_v.bin'); WU.tofile(f'{out}/raw_wall_uv.bin'); WF.tofile(f'{out}/raw_wall_f.bin')
# ---- orthophoto PCRS sur l'emprise du groupe ----
cx, cy, half = (x0 + x1) / 2, (y0 + y1) / 2, max(x1 - x0, y1 - y0) / 2
subprocess.run([sys.executable, os.path.join(os.path.dirname(os.path.abspath(__file__)), 'pcrs_fetch.py'), f'mass_{name}', str(cx), str(cy), str(half), str(ores)], check=True, capture_output=True)
im = Image.open(f'research/pcrs/mass_{name}/pcrs.png').convert('RGB')
ox0, oy1 = cx - half, cy + half; N = im.size[0]
crop = im.crop((int((x0 - ox0) / ores), int((oy1 - y1) / ores), int((x1 - ox0) / ores), int((oy1 - y0) / ores)))
if max(crop.size) > 4096: crop.thumbnail((4096, 4096), Image.LANCZOS)
crop.save(f'{out}/ortho.webp', quality=80, method=6); crop.save(f'site/data/mass_{name}.webp', quality=80, method=6)
json.dump({'name': name, 'ids': sorted(ids), 'ortho': [x0, y0, x1, y1], 'roof': [len(V), len(F)], 'walls': ranges, 'wallTotal': [len(WV), len(WF)]}, open(f'{out}/raw.json', 'w'), indent=1)
print(name, 'toit', len(V), 'sommets', len(F), 'triangles ; murs', len(WV), 'sommets ; ortho', crop.size, 'px', os.path.getsize(f'{out}/ortho.webp') // 1024, 'Ko')
