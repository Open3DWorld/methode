"""Precomputed ground lighting: "visible sky fraction" (sky view factor) derived from LiDAR HD (DSM/DTM 0.5 m), for a pilot rectangle.
For each texel (1 m) at ground level + 1.2 m, we follow 32 directions over 120 m and keep the elevation angle of the highest horizon (buildings AND
canopies). The ambient illumination of a horizontal plane lit by a uniform sky equals mean(cos²(horizon)): this is the stored value, rescaled
as a multiplicative factor [MIN, 1]. Output: site/data/ao/<name>.webp (grayscale, 1 m/px, lossless) + <name>.json (extent, resolution, statistics).
Usage: .venv/bin/python -I tools/bake_ao.py NAME x0 y0 x1 y1 [--res 1] [--min 0.45] [--maxd 120]
        (x, y in model frame; computation takes ~20 s per 100,000 texels; tools/bake_ao_check.py compares with an exact ray-tracing computation)"""
import json, math, os, sys, time
import numpy as np
from PIL import Image
from scipy.ndimage import gaussian_filter, map_coordinates

import os
D = os.environ.get('DATA_DIR', 'data') + '/'
OE, ON = (int(v) for v in os.environ.get('ORIGIN', '0,0').split(','))
COLS, ROWS, E0, N1 = (int(v) for v in os.environ.get('GRID', '14000,8000,768000,6281000').split(','))
CELL = 0.5
if os.path.exists(D + 'meta.json'):
    import json as _j
    _m = _j.load(open(D + 'meta.json'))
    COLS, ROWS, E0, N1 = _m['cols'], _m['rows'], _m['e0'], _m['n1']
    if 'ORIGIN' not in os.environ:
        OE, ON = int(_m['e0']), int(_m['n0'])   # same default origin as prep3d.mjs
        os.environ['ORIGIN'] = f'{OE},{ON}'
name = sys.argv[1]; x0, y0, x1, y1 = map(float, sys.argv[2:6])
arg = lambda k, d: float(sys.argv[sys.argv.index(k) + 1]) if k in sys.argv else d
res, vmin, maxd, NAZ = arg('--res', 1.0), arg('--min', 0.45), arg('--maxd', 120.0), int(arg('--az', 32))
EYE = 1.2
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from svf_lib import compute_svf, building_mask, split_vegetation   # computation kernel, shared with tools/bake_ao_check.py
dsm = np.memmap(D + 'dsm.f32', dtype=np.float32, mode='r', shape=(ROWS, COLS)); dtm = np.memmap(D + 'dtm.f32', dtype=np.float32, mode='r', shape=(ROWS, COLS))
# raster window: extent + maxd margin
m = maxd + 4; c0 = int((x0 - m + OE - E0) / CELL); c1 = int((x1 + m + OE - E0) / CELL) + 1; r0 = int((N1 - (y1 + m + ON)) / CELL); r1 = int((N1 - (y0 - m + ON)) / CELL) + 1
c0, r0 = max(0, c0), max(0, r0); c1, r1 = min(COLS, c1), min(ROWS, r1)
if c1 - c0 < 10 or r1 - r0 < 10:
    sys.exit('This window is outside your data: check ORIGIN and x0 y0 x1 y1 (metres from the origin).')
S = np.array(dsm[r0:r1, c0:c1], dtype=np.float32); T = np.array(dtm[r0:r1, c0:c1], dtype=np.float32)
bad = ~np.isfinite(S) | (S < -100); S[bad] = T[bad]; T[~np.isfinite(T)] = np.nanmedian(T)
S = np.maximum(S, T)
gx0 = E0 + c0 * CELL - OE; gy1 = N1 - r0 * CELL - ON   # top-left corner of the window, model frame
nx, ny = int(math.ceil((x1 - x0) / res)), int(math.ceil((y1 - y0) / res))
X = x0 + (np.arange(nx) + 0.5) * res; Y = y1 - (np.arange(ny) + 0.5) * res   # row 0 = north
XX, YY = np.meshgrid(X, Y)
xs, ys = XX.ravel(), YY.ravel(); t0 = time.time()
# buildings (BD TOPO) rasterized on the DSM grid; vegetation (DSM − DTM > 2 m outside buildings) is removed from the horizon computation (a treetop is not a wall)
BLD = json.load(open(os.environ.get('BUILDINGS', 'site/data/buildings.json'))); rings = []
for lst in BLD.values():
    for b in lst:
        for pp in b[6]:
            xs_ = pp[0][0::2]; ys_ = pp[0][1::2]
            if max(xs_) > gx0 and min(xs_) < gx0 + S.shape[1] * CELL and max(ys_) > gy1 - S.shape[0] * CELL and min(ys_) < gy1: rings.append(pp)
bmask = building_mask(S.shape, gx0, gy1, rings); Snv, veg = split_vegetation(S, T, bmask)
svf = compute_svf(Snv, T, gx0, gy1, xs, ys, NAZ=NAZ, maxd=maxd).reshape(ny, nx)
svf = gaussian_filter(svf, 1.0)   # the DSM makes the horizon noisy: slight blur (1 texel)
# vegetation cover: share of tall vegetation (> 3 m) within a 3 m radius around the texel; foliage lets ~50% of the light through
vh = (veg & ((S - T) > 3.0)).astype(np.float32); from scipy.ndimage import uniform_filter
cover = map_coordinates(uniform_filter(vh, size=int(6 / CELL)), [(gy1 - YY) / CELL - 0.5, (XX - gx0) / CELL - 0.5], order=1, mode='nearest')
amb = svf * (1 - 0.5 * np.clip(cover, 0, 1))
ao = vmin + (1 - vmin) * np.clip(amb, 0, 1) ** 0.9
# fade to 1 (no effect) over 25 m along the edge: no visible rectangle at the zone boundary
ey = np.minimum(np.arange(ny)[:, None], ny - 1 - np.arange(ny)[:, None]) * res; ex = np.minimum(np.arange(nx)[None, :], nx - 1 - np.arange(nx)[None, :]) * res
edge = np.minimum(ey, ex); w = np.clip(edge / 25.0, 0, 1); w = w * w * (3 - 2 * w); ao = 1 - (1 - ao) * w
img = Image.fromarray(np.round(np.clip(ao, 0, 1) * 255).astype(np.uint8), 'L')
out = os.environ.get('OUT_DIR_AO', 'site/data/ao'); os.makedirs(out, exist_ok=True)
img.save(f'{out}/{name}.webp', lossless=True, quality=100, method=6)
info = {'name': name, 'x0': x0, 'y0': y0, 'x1': x0 + nx * res, 'y1': y1 if False else y0 + ny * res, 'res': res, 'w': nx, 'h': ny, 'min': vmin, 'azimuths': NAZ, 'maxd': maxd, 'eye': EYE,
        'cover_mean': round(float(cover.mean()), 3), 'svf_min': round(float(svf.min()), 3), 'svf_mean': round(float(svf.mean()), 3), 'svf_max': round(float(svf.max()), 3), 'ao_min': round(float(ao.min()), 3), 'ao_mean': round(float(ao.mean()), 3), 'compute_s': round(time.time() - t0, 1),
        'source': 'IGN LiDAR HD (DSM/DTM 0.5 m), Open Licence 2.0'}
json.dump(info, open(f'{out}/{name}.json', 'w'), indent=1); np.save(f'/tmp/svf_{name}.npy', svf.astype(np.float32))
print(json.dumps(info, ensure_ascii=False)); print('webp size:', os.path.getsize(f'{out}/{name}.webp'), 'bytes')
