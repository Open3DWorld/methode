#!/usr/bin/env python3
"""Cuts the layers of a vector street plan (PCRS, shapefiles) to one window, as JSON files read by classify.py.
Usage: python prepare_window.py SHP_DIR OUT_DIR xmin ymin xmax ymax [--origin E,N] [--crs cc43|l93]
The window is in metres from the origin (Lambert-93). CC43 is the conic zone used by the Montpellier file."""
import glob, json, os, sys
import numpy as np
import pcrs_io as P

def opt(name, default):
    return sys.argv[sys.argv.index(name) + 1] if name in sys.argv else default

shp_dir, out_dir = sys.argv[1], sys.argv[2]
x0, y0, x1, y1 = map(float, sys.argv[3:7])
P.OX, P.OY = (float(v) for v in opt('--origin', '771675,6279175').split(','))
cc43 = opt('--crs', 'cc43') == 'cc43'
xs = np.array([x0, x1, x1, x0]) + P.OX; ys = np.array([y0, y0, y1, y1]) + P.OY
X, Y = P.l93_to_cc43(xs, ys) if cc43 else (xs, ys)
bbox = (X.min() - 50, Y.min() - 50, X.max() + 50, Y.max() + 50)
local = P.cc43_to_local if cc43 else (lambda xy: np.stack([xy[:, 0] - P.OX, xy[:, 1] - P.OY], 1))
os.makedirs(out_dir, exist_ok=True)
total = 0
for shp in sorted(glob.glob(os.path.join(shp_dir, '*.shp'))):
    name = os.path.basename(shp)[:-4]
    ftype, recs = P.read_shp(shp, bbox)
    keep = []
    for i, st, parts in recs:
        loc = [np.column_stack([local(p[:, :2]), p[:, 2] if p.shape[1] > 2 else np.full(len(p), np.nan)]) for p in parts]
        a = np.vstack(loc); ax0, ay0 = a[:, :2].min(0); ax1, ay1 = a[:, :2].max(0)
        if ax1 < x0 or ax0 > x1 or ay1 < y0 or ay0 > y1: continue
        keep.append((i, st, loc))
    if not keep: continue
    attrs = P.read_dbf(shp[:-4] + '.dbf', [k[0] for k in keep])
    feats = [dict(i=int(i), t=P.TYPES.get(st, st), a={k: v for k, v in a.items() if v not in (None, '')},
                  g=[[[round(float(v), 3) if np.isfinite(v) else None for v in pt] for pt in l] for l in loc])
             for (i, st, loc), a in zip(keep, attrs)]
    json.dump(feats, open(os.path.join(out_dir, name + '.json'), 'w'), ensure_ascii=False, separators=(',', ':'))
    total += len(feats)
print(total, 'objects written to', out_dir)
