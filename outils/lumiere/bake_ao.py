"""Éclairage précalculé du sol : « part de ciel visible » (sky view factor) tirée du LiDAR HD (MNS/MNT 0,5 m), pour un rectangle pilote.
Pour chaque texel (1 m) au niveau du sol + 1,2 m, on suit 32 directions sur 120 m et on retient l'angle d'élévation de l'horizon le plus haut (bâtiments ET
canopées). L'éclairement ambiant d'un plan horizontal éclairé par un ciel uniforme vaut mean(cos²(horizon)) : c'est la valeur stockée, remise à l'échelle
en facteur multiplicatif [MIN, 1]. Sortie : site/data/ao/<nom>.webp (niveaux de gris, 1 m/px, sans perte) + <nom>.json (emprise, résolution, statistiques).
Usage : .venv/bin/python -I tools/bake_ao.py NOM x0 y0 x1 y1 [--res 1] [--min 0.45] [--maxd 120]
        (x, y en repère maquette ; le calcul prend ~20 s par 100 000 texels ; tools/bake_ao_check.py compare avec un calcul exact par lancer de rayons)"""
import json, math, os, sys, time
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

import os
D = os.environ.get('DATA_DIR', 'data') + '/'
OE, ON = (int(v) for v in os.environ.get('ORIGINE', '771675,6279175').split(','))
COLS, ROWS, E0, N1 = (int(v) for v in os.environ.get('GRILLE', '14000,8000,768000,6281000').split(','))
CELL = 0.5
if os.path.exists(D + 'meta.json'):
    import json as _j
    _m = _j.load(open(D + 'meta.json'))
    COLS, ROWS, E0, N1 = _m['cols'], _m['rows'], _m['e0'], _m['n1']
name = sys.argv[1]; x0, y0, x1, y1 = map(float, sys.argv[2:6])
arg = lambda k, d: float(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
res, vmin, maxd, NAZ = arg('--res', 1.0), arg('--min', 0.45), arg('--maxd', 120.0), int(arg('--az', 32))
EYE = 1.2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from svf_lib import compute_svf, building_mask, split_vegetation   # noyau de calcul, partagé avec tools/bake_ao_check.py
dsm = np.memmap(D + 'dsm.f32', dtype=np.float32, mode='r', shape=(ROWS, COLS)); dtm = np.memmap(D + 'dtm.f32', dtype=np.float32, mode='r', shape=(ROWS, COLS))
# fenêtre raster : emprise + marge maxd
m = maxd + 4; c0 = int((x0 - m + OE - E0) / CELL); c1 = int((x1 + m + OE - E0) / CELL) + 1; r0 = int((N1 - (y1 + m + ON)) / CELL); r1 = int((N1 - (y0 - m + ON)) / CELL) + 1
c0, r0 = max(0, c0), max(0, r0); c1, r1 = min(COLS, c1), min(ROWS, r1)
S = np.array(dsm[r0:r1, c0:c1], dtype=np.float32); T = np.array(dtm[r0:r1, c0:c1], dtype=np.float32)
bad = ~np.isfinite(S) | (S < -100); S[bad] = T[bad]; T[~np.isfinite(T)] = np.nanmedian(T)
S = np.maximum(S, T)
gx0 = E0 + c0 * CELL - OE; gy1 = N1 - r0 * CELL - ON   # coin haut-gauche de la fenêtre, repère maquette
nx, ny = int(math.ceil((x1 - x0) / res)), int(math.ceil((y1 - y0) / res))
X = x0 + (np.arange(nx) + 0.5) * res; Y = y1 - (np.arange(ny) + 0.5) * res   # ligne 0 = nord
XX, YY = np.meshgrid(X, Y)
xs, ys = XX.ravel(), YY.ravel(); t0 = time.time()
# bâtiments (BD TOPO) rasterisés sur la grille du MNS ; la végétation (MNS − MNT > 2 m hors bâtiments) est retirée du calcul d'horizon (une cime n'est pas un mur)
BLD = json.load(open(os.environ.get('BATIMENTS', 'site/data/buildings.json'))); rings = []
for lst in BLD.values():
    for b in lst:
        for pp in b[6]:
            xs_ = pp[0][0::2]; ys_ = pp[0][1::2]
            if max(xs_) > gx0 and min(xs_) < gx0 + S.shape[1] * CELL and max(ys_) > gy1 - S.shape[0] * CELL and min(ys_) < gy1: rings.append(pp)
bmask = building_mask(S.shape, gx0, gy1, rings); Snv, veg = split_vegetation(S, T, bmask)
svf = compute_svf(Snv, T, gx0, gy1, xs, ys, NAZ=NAZ, maxd=maxd).reshape(ny, nx)
svf = gaussian_filter(svf, 1.0)   # le MNS bruite l'horizon : léger flou (1 texel)
# couvert végétal : part de végétation haute (> 3 m) dans un rayon de 3 m autour du texel ; un feuillage laisse passer ~50 % de la lumière
vh = (veg & ((S - T) > 3.0)).astype(np.float32); from scipy.ndimage import uniform_filter
cover = map_coordinates(uniform_filter(vh, size=int(6 / CELL)), [(gy1 - YY) / CELL - 0.5, (XX - gx0) / CELL - 0.5], order=1, mode='nearest')
amb = svf * (1 - 0.5 * np.clip(cover, 0, 1))
ao = vmin + (1 - vmin) * np.clip(amb, 0, 1) ** 0.9
# fondu vers 1 (aucun effet) sur 25 m le long du bord : pas de rectangle visible à la limite de la zone
ey = np.minimum(np.arange(ny)[:, None], ny - 1 - np.arange(ny)[:, None]) * res; ex = np.minimum(np.arange(nx)[None, :], nx - 1 - np.arange(nx)[None, :]) * res
edge = np.minimum(ey, ex); w = np.clip(edge / 25.0, 0, 1); w = w * w * (3 - 2 * w); ao = 1 - (1 - ao) * w
img = Image.fromarray(np.round(np.clip(ao, 0, 1) * 255).astype(np.uint8), 'L')
out = os.environ.get('SORTIE', 'site/data/ao'); os.makedirs(out, exist_ok=True)
img.save(f'{out}/{name}.webp', lossless=True, quality=100, method=6)
info = {'nom': name, 'x0': x0, 'y0': y0, 'x1': x0 + nx * res, 'y1': y1 if False else y0 + ny * res, 'res': res, 'w': nx, 'h': ny, 'min': vmin, 'azimuts': NAZ, 'maxd': maxd, 'oeil': EYE,
        'couvert_moy': round(float(cover.mean()), 3), 'svf_min': round(float(svf.min()), 3), 'svf_moy': round(float(svf.mean()), 3), 'svf_max': round(float(svf.max()), 3), 'ao_min': round(float(ao.min()), 3), 'ao_moy': round(float(ao.mean()), 3), 'calcul_s': round(time.time() - t0, 1),
        'source': 'IGN LiDAR HD (MNS/MNT 0,5 m), Licence Ouverte 2.0'}
json.dump(info, open(f'{out}/{name}.json', 'w'), indent=1); np.save(f'/tmp/svf_{name}.npy', svf.astype(np.float32))
print(json.dumps(info, ensure_ascii=False)); print('taille webp :', os.path.getsize(f'{out}/{name}.webp'), 'octets')
