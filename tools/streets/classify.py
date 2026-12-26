"""Step 1 of the "streets" layer: raster classification (0.1 m) of public space from the Montpellier vector PCRS.
Input: the folder written by prepare_window.py (clipped objects, model frame). Output: WORK/*.npy + previews.
Classes: 0 outside public space, 1 roadway (asphalt), 2 pedestrian space (sidewalks, islands, raised platforms).
"raise" field (0..1) in the pedestrian space: 1 = sidewalk raised behind a curb, 0 = platform at roadway level.
Method:
  1. barriers (facades, thresholds, walls, fences, low curbs, planters, tree surrounds) as 1 px lines (8-connected);
  2. closing of gaps ≤ ~2 m, 4-connected components containing street objects = public space, then geodesic reopening;
  3. sidewalk side of each curb ("curb top" lines) by ray casting (facade reached first = sidewalk,
     other curb or marking first = roadway), vote per polyline;
  4. geodesic propagation (4-connected) of typed seeds, with curbs/roadway limits/islands as barriers:
     roadway = roadway side of curbs + markings; pedestrian = sidewalk side + central gutters + facade foot + islands;
  5. "raise" field: sidewalk / platform propagation in the pedestrian space then smoothing (ramps at curb ends, lowered driveways)."""
import sys, os, json, math, time
import numpy as np
from scipy import ndimage as ndi
from skimage.draw import polygon as skpoly
from skimage.segmentation import watershed
from PIL import Image

FEN = sys.argv[1]; WORK = sys.argv[2]
BLD = sys.argv[3] if len(sys.argv) > 3 else None    # emprises bâties BD TOPO (buildings.json of the 3D model)
ORTHO = sys.argv[4] if len(sys.argv) > 4 else None  # PCRS raster IGN 0,25 m (pcrs.png + meta.json)
os.makedirs(WORK, exist_ok=True)
RES = 0.1
X0, X1, Y0, Y1 = -1320.0, -330.0, -70.0, 770.0          # pilot window + 20 m
if os.environ.get('CLS_WIN'): X0, X1, Y0, Y1 = map(float, os.environ['CLS_WIN'].split(','))   # square of the entire map (window given by CLS_WIN)
W, H = int(round((X1 - X0) / RES)), int(round((Y1 - Y0) / RES))
t0 = time.time()
def log(*a):
    print(f'[{time.time() - t0:6.1f}s]', *a, flush=True)

def load(name):
    p = os.path.join(FEN, name + '.json')
    return json.load(open(p)) if os.path.exists(p) else []

def lines(name, closed_only=None):
    out = []
    for f in load(name):
        for part in f['g']:
            a = np.array([q[:2] for q in part], float)
            if len(a) >= 2:
                out.append(a)
    return out

def to_rc(xy):
    c = (xy[:, 0] - X0) / RES; r = (Y1 - xy[:, 1]) / RES
    return r, c

def densify(a, step):
    seg = np.diff(a, axis=0); L = np.hypot(seg[:, 0], seg[:, 1])
    pts = [a[:1]]
    for k in range(len(seg)):
        n = max(1, int(math.ceil(L[k] / step)))
        t = (np.arange(1, n + 1) / n)[:, None]
        pts.append(a[k] + seg[k] * t)
    return np.vstack(pts)

def raster_lines(polys, arr=None, val=True, step=RES * 0.45):
    if arr is None:
        arr = np.zeros((H, W), bool)
    for a in polys:
        d = densify(a, step); r, c = to_rc(d)
        r = np.floor(r).astype(int); c = np.floor(c).astype(int)
        m = (r >= 0) & (r < H) & (c >= 0) & (c < W)
        arr[r[m], c[m]] = val
    return arr

def raster_poly(polys, arr=None, val=True):
    if arr is None:
        arr = np.zeros((H, W), bool)
    for a in polys:
        r, c = to_rc(a)
        rr, cc = skpoly(r, c, shape=(H, W))
        arr[rr, cc] = val
    return arr

def save_png(path, rgb):
    Image.fromarray(rgb).save(path)

# ------------------------------------------------------------------ 1. barriers and objects
WALL_L = ['PCRS_BATI', 'PCRS_HABILLAGE_BATI', 'PCRS_SEUIL_L', 'PCRS_MUR', 'PCRS_MUR_BAHUT', 'PCRS_MUR_PARAPET', 'PCRS_CLOTURE',
          'PCRS_MUR_SOUTENEMENT_HAUT', 'PCRS_MUR_SOUTENEMENT_BAS', 'PCRS_HAIE']
SOFT_L = ['PCRS_BORDURETTE', 'PCRS_BAC_FLEURS', 'PCRS_ARBRE_ENTOURAGE']
wall = np.zeros((H, W), bool)
for n in WALL_L:
    raster_lines(lines(n), wall)
soft = np.zeros((H, W), bool)
for n in SOFT_L:
    raster_lines(lines(n), soft)
nez = lines('PCRS_BORDURE_NEZ'); fe = lines('PCRS_BORDURE_FE')
curb = raster_lines(nez); raster_lines(fe, curb)
chaus = raster_lines(lines('PCRS_CHAUSSEE'))
ilot_l = lines('PCRS_ILOT')
ilotb = raster_lines(ilot_l)
log('barriers', wall.sum(), soft.sum(), curb.sum(), chaus.sum())

# markings (roadway seeds)
pp = [a for a in lines('PCRS_PASSAGE_PIETON')]
sh = load('PCRS_SIGNA_H_L')
mark = raster_poly([a for a in pp if len(a) >= 3])
raster_lines(pp, mark)
for f in sh:
    a = np.array([q[:2] for q in f['g'][0]])
    if len(a) >= 3 and np.hypot(*(a[0] - a[-1])) < 0.05:
        raster_poly([a], mark)
    raster_lines([a], mark)
for f in load('PCRS_SIGNA_H_P') + load('PCRS_VELO_P') + load('PCRS_RALENTISSEUR'):
    x, y = f['g'][0][0][:2]; ang = math.radians(float(f['a'].get('angleRotat') or 0))
    if f['a'].get('reference', '').startswith('FF'):
        seg = np.array([[x, y], [x + 3.5 * math.cos(ang), y + 3.5 * math.sin(ang)]])
    else:
        seg = np.array([[x - .2, y], [x + .2, y]])
    raster_lines([seg], mark)
canv = raster_lines(lines('PCRS_CANIVEAU_AXE'))
log('marquages', mark.sum(), 'caniveaux', canv.sum())

# "street object" seeds for public space
seedpub = curb | chaus | mark | canv | ilotb
for n in ['PCRS_PASSAGE_BATEAU', 'PCRS_GRILLE_CANIVEAU', 'PCRS_AVALOIR', 'PCRS_BANDE_PODOTACTILE ', 'PCRS_VELO_L']:
    raster_lines(lines(n), seedpub)

# building interiors: BD TOPO (IGN) footprints shrunk by 0.8 m, so that propagation does not enter built blocks
# (PCRS facades are only surveyed on the street side and do not close the blocks)
inside = np.zeros((H, W), bool)
if BLD:
    B = json.load(open(BLD)); nb = 0
    for chunk in B.values():
        for e in chunk:
            for poly in e[6]:
                rings = [np.array(r, float).reshape(-1, 2) for r in poly]
                if not len(rings) or len(rings[0]) < 3:
                    continue
                ex = rings[0]
                if ex[:, 0].max() < X0 or ex[:, 0].min() > X1 or ex[:, 1].max() < Y0 or ex[:, 1].min() > Y1:
                    continue
                raster_poly([ex], inside)
                for hole in rings[1:]:
                    if len(hole) >= 3:
                        raster_poly([hole], inside, False)
                nb += 1
    inside = ndi.binary_erosion(inside, iterations=8)
    log('emprises bâties', nb, 'interior pixels', inside.sum())

# ------------------------------------------------------------------ 2. espace public
bar = wall | soft | inside
K = 10   # 1.0 m: closes gaps of ~2 m (diamond)
closed = ndi.binary_closing(bar, structure=ndi.generate_binary_structure(2, 1), iterations=K, border_value=0)
free = ~closed
lab, nl = ndi.label(free, structure=ndi.generate_binary_structure(2, 1))
cnt = np.bincount(lab[seedpub & free], minlength=nl + 1); cnt[0] = 0
keep = cnt >= 30
pub = keep[lab]
del lab, closed, free
log('composantes', nl, 'kept', keep.sum(), 'pixels publics', pub.sum())
# geodesic reopening (does not cross barrier lines)
cross = ndi.generate_binary_structure(2, 1)
for _ in range(K + 2):
    pub = ndi.binary_dilation(pub, cross) & ~bar
# the barrier lines themselves, if they border public space on both sides, are part of it (avoids cracks)
pub |= bar & (ndi.binary_dilation(pub, cross, iterations=1)) & ~wall
# small interior holes (poles, objects) filled in
holes = ndi.binary_fill_holes(pub) & ~pub
hl, nh = ndi.label(holes); hs = np.bincount(hl.ravel()); small = hs < 400; small[0] = False   # < 4 m²
pub |= small[hl]
del hl, holes
log('public', pub.sum() * RES * RES, 'm²')

# ------------------------------------------------------------------ 3. sidewalk side of curbs (ray casting)
EV_WALL, EV_CURB, EV_MARK, EV_OUT = 1, 2, 3, 4
ev = np.zeros((H, W), np.uint8)
ev[~pub] = EV_OUT
ev[wall] = EV_WALL
ev[curb | ilotb] = EV_CURB
ev[mark] = EV_MARK

def sample_line(a, step):
    d = densify(a, 0.05)
    s = np.concatenate([[0], np.cumsum(np.hypot(*np.diff(d, axis=0).T))])
    if s[-1] < 0.3:
        return None
    k = np.arange(step / 2, s[-1], step)
    if len(k) == 0:
        k = np.array([s[-1] / 2])
    x = np.interp(k, s, d[:, 0]); y = np.interp(k, s, d[:, 1])
    i = np.clip(np.searchsorted(s, k), 1, len(d) - 1)
    t = d[i] - d[i - 1]; t /= np.maximum(np.hypot(t[:, 0], t[:, 1]), 1e-9)[:, None]
    return np.column_stack([x, y]), t

def cast(P, nrm, dmax=30.0, d0=0.35, evarr=None):
    steps = np.arange(d0, dmax, RES)
    X = P[:, None, 0] + nrm[:, None, 0] * steps[None]; Y = P[:, None, 1] + nrm[:, None, 1] * steps[None]
    r = np.floor((Y1 - Y) / RES).astype(int); c = np.floor((X - X0) / RES).astype(int)
    inside = (r >= 0) & (r < H) & (c >= 0) & (c < W)
    e = np.full(r.shape, EV_OUT, np.uint8)
    e[inside] = (ev if evarr is None else evarr)[r[inside], c[inside]]
    hit = e > 0
    first = np.where(hit.any(1), hit.argmax(1), -1)
    typ = np.where(first >= 0, e[np.arange(len(P)), np.maximum(first, 0)], 0)
    dist = np.where(first >= 0, steps[np.maximum(first, 0)], dmax)
    return typ, dist

def side_score(typ, dist):
    s = np.zeros(len(typ))
    s[typ == EV_WALL] = 1.0 + np.clip(1 - dist[typ == EV_WALL] / 30, 0, 1)
    s[typ == EV_OUT] = 0.8
    s[typ == EV_CURB] = -1.0
    s[typ == EV_MARK] = -2.0
    s[typ == 0] = 0.6
    return s

# elevation test: PCRS ground objects (manhole covers, grates, valve boxes, thresholds, ground limits...) at 0.25-1.5 m on either side;
# on the sidewalk side their z ≈ z of the curb top, on the roadway side ≈ z − 0.12
from scipy.spatial import cKDTree
gz = []
for n in ['PCRS_PLAQUE', 'PCRS_GRILLE_CANIVEAU', 'PCRS_BOUCHE_A_CLE', 'PCRS_AVALOIR', 'PCRS_SEUIL_P', 'PCRS_SEUIL_L', 'PCRS_NATURE_SOL',
          'PCRS_PASSAGE_PIETON', 'PCRS_SIGNA_H_L', 'PCRS_CANIVEAU_AXE', 'PCRS_CHAUSSEE', 'PCRS_BANDE_PODOTACTILE ', 'PCRS_SIGNA_H_P', 'PCRS_GARGOUILLE']:
    for f in load(n):
        for part in f['g']:
            for q in part:
                if q[2] is not None:
                    gz.append(q[:3])
gz = np.array(gz, float); gtree = cKDTree(gz[:, :2])
log('ground points (z)', len(gz))
nez3 = []
for f in load('PCRS_BORDURE_NEZ'):
    for part in f['g']:
        a = np.array([[q[0], q[1], q[2] if q[2] is not None else np.nan] for q in part], float)
        if len(a) >= 2:
            nez3.append(a)
nzall = np.vstack(nez3); ntree = cKDTree(nzall[:, :2])

def z_vote(P, t):
    """+1: sidewalk on the left, -1: on the right, 0: undecided; for each sample"""
    nL = np.column_stack([-t[:, 1], t[:, 0]])
    _, iz = ntree.query(P); ztop = nzall[iz, 2]
    out = np.zeros(len(P))
    for k, nb in enumerate(gtree.query_ball_point(P, 1.6)):
        if not nb or not np.isfinite(ztop[k]):
            continue
        Q = gz[nb]; d = Q[:, :2] - P[k]; s = d @ nL[k]; l = d @ t[k]
        m = (np.abs(l) < 1.5) & (np.abs(s) > 0.25) & (np.abs(s) < 1.5)
        if m.sum() < 1:
            continue
        dz = Q[m, 2] - ztop[k]; sm = s[m]
        L_ = dz[sm > 0]; R_ = dz[sm < 0]
        zl = np.median(L_) if len(L_) else np.nan; zr = np.median(R_) if len(R_) else np.nan
        if np.isfinite(zl) and np.isfinite(zr):
            if abs(zl - zr) > 0.05:
                out[k] = 1 if zl > zr else -1
        elif np.isfinite(zl):
            out[k] = 1 if zl > -0.05 else (-1 if zl < -0.08 else 0)
        elif np.isfinite(zr):
            out[k] = -1 if zr > -0.05 else (1 if zr < -0.08 else 0)
    return out

curbs = []   # (polyline, +1 if sidewalk on the left / -1 on the right, confidence, type)
nzv = nray = 0
for kind, a in [('nez', a) for a in nez] + [('fe', a) for a in fe]:
    res_ = sample_line(a, 1.0)
    if res_ is None:
        continue
    P, t = res_
    nL = np.column_stack([-t[:, 1], t[:, 0]])
    tl, dl = cast(P, nL); tr, dr = cast(P, -nL)
    v = np.sign(side_score(tl, dl) - side_score(tr, dr))
    zv = z_vote(P, t)
    tot = np.sum(v) + 3 * np.sum(zv); conf = abs(tot) / (len(v) + 3 * max(1, np.count_nonzero(zv)))
    nzv += np.count_nonzero(zv); nray += len(v)
    curbs.append((a, 1 if tot >= 0 else -1, conf, kind))
log('oriented curbs', len(curbs), 'confiance moyenne', np.mean([c[2] for c in curbs]).round(3), 'votes z', nzv, '/', nray)
# roadway corridors without curbs (e.g. boulevard du Jeu de Paume): from a roadway limit, if another limit,
# a curb or a marking is reached between 4.5 and 30 m without crossing a central gutter or a facade, this side is a roadway
EV_CANIV, EV_CHAUS = 5, 6
ev2 = ev.copy(); ev2[canv] = EV_CANIV; ev2[chaus] = EV_CHAUS
chroad = []   # (polyline, roadway side +1 left / -1 right)
for a in lines('PCRS_CHAUSSEE'):
    res_ = sample_line(a, 1.0)
    if res_ is None:
        continue
    P, t = res_
    nL = np.column_stack([-t[:, 1], t[:, 0]])
    sc = []
    for sgn in (1, -1):
        ty, di = cast(P, nL * sgn, evarr=ev2)
        good = np.isin(ty, (EV_CHAUS, EV_CURB, EV_MARK)) & (di >= 4.5) & (di <= 30)
        sc.append(good.mean())
    if sc[0] > 0.6 and sc[1] < 0.2:
        chroad.append((a, 1))
    elif sc[1] > 0.6 and sc[0] < 0.2:
        chroad.append((a, -1))
del ev2
log('roadway limits bordering a roadway corridor', len(chroad), '/', len(lines('PCRS_CHAUSSEE')))

def offset_line(a, side, off):
    res_ = sample_line(a, 0.1)
    if res_ is None:
        return None
    P, t = res_
    nL = np.column_stack([-t[:, 1], t[:, 0]])
    return P + nL * (side * off)

# ------------------------------------------------------------------ 4. roadway / pedestrian
del ev, soft, seedpub, inside, bar
ROADS, PEDS = 1, 2
seed = np.zeros((H, W), np.uint8)
def put_offsets(arr, offs):
    for a, sd, cf, kd in curbs:
        for off, val in offs:
            q = offset_line(a, sd, off)
            if q is not None:
                r, c = to_rc(q); r = np.floor(r).astype(int); c = np.floor(c).astype(int)
                m = (r >= 0) & (r < H) & (c >= 0) & (c < W)
                arr[r[m], c[m]] = val
put_offsets(seed, ((0.25, PEDS), (-0.25, ROADS), (0.45, PEDS), (-0.45, ROADS)))
ROADC = 3   # roadway deduced from a corridor of roadway limits (exempt from the material test)
for a, sd in chroad:
    for off, val in ((0.25, ROADC), (0.45, ROADC), (-0.25, PEDS), (-0.45, PEDS)):
        q = offset_line(a, sd, off)
        if q is not None:
            r, c = to_rc(q); r = np.floor(r).astype(int); c = np.floor(c).astype(int)
            m = (r >= 0) & (r < H) & (c >= 0) & (c < W)
            seed[r[m], c[m]] = val
seed[mark] = ROADS
seed[canv] = PEDS
ilot_closed = [a for a in ilot_l if len(a) >= 4 and np.hypot(*(a[0] - a[-1])) < 0.5]
ilotin = raster_poly(ilot_closed)
seed[ilotin & ~ilotb] = PEDS
# an island is surrounded by roadway: roadway seeds on a ring at 0.3-0.5 m around closed islands
from shapely.geometry import Polygon as _Poly
for a in ilot_closed:
    pg = _Poly(a)
    if not pg.is_valid:
        pg = pg.buffer(0)
    for dd in (0.3, 0.5):
        rg = pg.buffer(dd)
        for gg in getattr(rg, 'geoms', [rg]):
            ring = np.asarray(gg.exterior.coords)
            d_ = densify(ring, 0.05); r, c = to_rc(d_); r = np.floor(r).astype(int); c = np.floor(c).astype(int)
            m = (r >= 0) & (r < H) & (c >= 0) & (c < W)
            sel = seed[r[m], c[m]] == 0
            seed[r[m][sel], c[m][sel]] = ROADS
# facade foot (0.2-0.4 m in front), unless it touches roadway seeds
cross = ndi.generate_binary_structure(2, 1)
wd = ndi.binary_dilation(wall, cross, iterations=4)
wd &= ~ndi.binary_dilation(wall, cross, iterations=1)
roadnear = ndi.binary_dilation(seed == ROADS, iterations=15)
wd &= pub & (seed == 0) & ~roadnear
seed[wd] = PEDS
del wd, roadnear
seed[~pub] = 0
log('graines', (seed == ROADS).sum(), (seed == PEDS).sum())
barr2 = wall | curb | chaus | ilotb
seed[barr2] = 0
freem = pub & ~barr2

def flood(lab, freem):
    """4-connected geodesic propagation of seeds (lab > 0) in freem: each pixel takes the seed reached first
    (watershed on a flat image = breadth-first traversal, in C)"""
    mk = lab.astype(np.int32)
    m = freem | (lab > 0)
    out = watershed(np.zeros(lab.shape, np.uint8), markers=mk, mask=m, connectivity=1)
    del mk, m
    return out.astype(np.uint8)

lab2 = flood(seed, freem)
del seed, freem
log('roadway/pedestrian propagation done')
cls = np.zeros((H, W), np.uint8)
cls[pub] = PEDS
cls[pub & ((lab2 == ROADS) | (lab2 == ROADC))] = ROADS
roadc = pub & (lab2 == ROADC)
# barrier pixels in public space: roadway side → roadway
bpix = pub & barr2
rd = ndi.binary_dilation(cls == ROADS, cross, iterations=2)
pd = ndi.binary_dilation(lab2 == PEDS, cross, iterations=1)
cls[bpix & rd & ~pd] = ROADS
del bpix, rd, pd, lab2, barr2
# roadway smoothing: 0.4 m closing (teeth, small holes) then 0.6 m opening (marking "fingers" spilling onto the sidewalk)
rdm = cls == ROADS
clo = ndi.binary_closing(rdm, cross, iterations=4) & pub & ~wall
op = ndi.binary_opening(clo, cross, iterations=6)
cls[rdm & ~op] = PEDS
cls[op & ~rdm & (cls == PEDS)] = ROADS
del rdm, op, clo
# nettoyage : petites taches
for k, other, amin in ((ROADS, PEDS, 15000), (PEDS, ROADS, 60)):
    l, n = ndi.label(cls == k, structure=cross); s = np.bincount(l.ravel()); sm = s < amin; sm[0] = False
    cls[sm[l]] = other
    del l
log('classes', [(cls == k).sum() * RES * RES for k in (1, 2)])
# material: a "roadway" that looks light in the aerial view (stone paving: Œuf de la Comédie, tram platforms) becomes pedestrian again.
# Fraction of light pixels (luminance > 130/255, excluding markings) in a 2.75 m window; sunlit asphalt ≈ 60-100.
if ORTHO:
    Image.MAX_IMAGE_PIXELS = None
    OM = json.load(open(os.path.join(os.path.dirname(ORTHO), 'meta.json')))
    Lm = np.asarray(Image.open(ORTHO).convert('L'), dtype=np.uint8)
    ores = OM['res']
    mk25 = np.zeros(Lm.shape, bool)
    rr, cc = np.nonzero(mark[::2, ::2])
    yy = Y1 - (rr * 2 + 0.5) * RES; xx = X0 + (cc * 2 + 0.5) * RES
    r2 = ((OM['y1'] - yy) / ores).astype(int); c2 = ((xx - OM['x0']) / ores).astype(int)
    ok = (r2 >= 0) & (r2 < Lm.shape[0]) & (c2 >= 0) & (c2 < Lm.shape[1]); mk25[r2[ok], c2[ok]] = True
    mk25 = ndi.binary_dilation(mk25, iterations=1)
    Bv = ((Lm > 130) & ~mk25).astype(np.float32); Nv = (~mk25).astype(np.float32)
    frac = ndi.uniform_filter(Bv, 11) / np.maximum(ndi.uniform_filter(Nv, 11), 1e-3)
    # only far (> 6 m) from any road marking: a marked boulevard stays a roadway even if its asphalt looks light
    dmk = ndi.distance_transform_edt(~mk25) * ores
    frac[dmk < 6.0] = 0
    del Bv, Nv, mk25, Lm, dmk
    rr, cc = np.nonzero((cls == ROADS) & ~roadc)
    yy = Y1 - (rr + 0.5) * RES; xx = X0 + (cc + 0.5) * RES
    r2 = ((OM['y1'] - yy) / ores).astype(int); c2 = ((xx - OM['x0']) / ores).astype(int)
    ok = (r2 >= 0) & (r2 < frac.shape[0]) & (c2 >= 0) & (c2 < frac.shape[1])
    light = np.zeros(len(rr), bool); light[ok] = frac[r2[ok], c2[ok]] > 0.65
    cls[rr[light], cc[light]] = PEDS
    del frac, rr, cc, yy, xx, r2, c2, ok, light
    for k, other, amin in ((ROADS, PEDS, 15000), (PEDS, ROADS, 60)):
        l, n = ndi.label(cls == k, structure=cross); s = np.bincount(l.ravel()); sm = s < amin; sm[0] = False
        cls[sm[l]] = other
        del l
    log('after material test', [(cls == k).sum() * RES * RES for k in (1, 2)])
# gardens and block interiors: pedestrian space more than 9 m from any hard-ground clue surveyed by the PCRS → not paved (aerial view)
EV_L = ['PCRS_BATI', 'PCRS_SEUIL_L', 'PCRS_BORDURE_NEZ', 'PCRS_BORDURE_FE', 'PCRS_CHAUSSEE', 'PCRS_CANIVEAU_AXE', 'PCRS_NATURE_SOL',
        'PCRS_PASSAGE_PIETON', 'PCRS_SIGNA_H_L', 'PCRS_BANDE_PODOTACTILE ', 'PCRS_ESCALIER', 'PCRS_ILOT', 'PCRS_PASSAGE_BATEAU', 'PCRS_RAMPE']
H2, W2 = H // 2, W // 2
evm = np.zeros((H2, W2), bool)
for n in EV_L:
    for f in load(n):
        for part in f['g']:
            a = np.array([q[:2] for q in part], float)
            if len(a) == 1:
                a = np.vstack([a, a + 0.01])
            d = densify(a, 0.1); r, c = to_rc(d)
            r = (np.floor(r) // 2).astype(int); c = (np.floor(c) // 2).astype(int)
            m = (r >= 0) & (r < H2) & (c >= 0) & (c < W2)
            evm[r[m], c[m]] = True
dev = ndi.distance_transform_edt(~evm).astype(np.float32) * (RES * 2)
del evm
# smoothed outline (no scalloping around isolated objects)
far2 = ndi.gaussian_filter((dev > 9.0).astype(np.float32), 8) > 0.5
far = np.repeat(np.repeat(far2, 2, 0), 2, 1)
del far2
far = np.pad(far, ((0, H - far.shape[0]), (0, W - far.shape[1])), mode='edge')
gone = (cls == PEDS) & far
cls[gone] = 0
del far, dev, gone
# isolated pedestrian fragments (< 6 m²) after removal
l, n = ndi.label(cls == PEDS, structure=cross); s = np.bincount(l.ravel()); sm = s < 600; sm[0] = False
cls[sm[l]] = 0; del l
pub = cls > 0
log('after garden removal', [(cls == k).sum() * RES * RES for k in (1, 2)])
np.save(os.path.join(WORK, 'cls.npy'), cls)

# ------------------------------------------------------------------ 5. "raise" field (computed at 0.2 m)
SW, FL = 1, 2
s2 = np.zeros((H, W), np.uint8)
put_offsets(s2, ((0.25, SW), (0.45, SW)))
s2[ilotin & ~ilotb] = SW
fl = canv | ndi.binary_dilation(chaus, cross, iterations=2)
ped = cls == PEDS
contact = ped & ndi.binary_dilation(cls == ROADS, cross, iterations=1)
contact &= ~ndi.binary_dilation(curb | ilotb, iterations=5)
fl |= contact
del contact
bat = raster_lines(lines('PCRS_PASSAGE_BATEAU'))
batz = ndi.binary_dilation(bat, iterations=7) & ped
del bat
def pool(a, how):
    a = a[:H // 2 * 2, :W // 2 * 2].reshape(H // 2, 2, W // 2, 2)
    return a.any(axis=(1, 3)) if how == 'any' else a.all(axis=(1, 3))
H2, W2 = H // 2, W // 2
ped2 = pool(ped, 'any'); wall2 = pool(wall, 'any') & ~pool(ped, 'all')
sw2 = pool(s2 == SW, 'any'); fl2 = pool(fl, 'any'); bat2 = pool(batz, 'any')
del s2, fl, batz, ped
# Euclidean partition: raised if closer to a "sidewalk" seed (behind curbs, islands) than to a "platform" seed
# (gutters, roadway limits without curb, roadway contact without curb), and within 6 m of a curb
sw2 &= ped2; fl2 &= ped2
dsw = ndi.distance_transform_edt(~sw2).astype(np.float32) * (RES * 2)
dfl = ndi.distance_transform_edt(~fl2).astype(np.float32) * (RES * 2) if fl2.any() else np.full(sw2.shape, 1e9, np.float32)
rz = ((dsw <= dfl) & (dsw <= 6.0) & ped2).astype(np.float32)
del dsw, dfl
rz[bat2] = np.minimum(rz[bat2], 0.25)
pm = ped2.astype(np.float32)
num = ndi.gaussian_filter(rz * pm, 3); den = ndi.gaussian_filter(pm, 3)
rs = np.where(ped2, num / np.maximum(den, 1e-3), 0).astype(np.float32)
del num, den, pm
near = sw2 & ~bat2
rs[near] = np.maximum(rs[near], 0.85)
rs = np.clip(rs, 0, 1)
log('raise moyen', rs[ped2].mean().round(3))
np.save(os.path.join(WORK, 'raise.npy'), rs.astype(np.float16))
json.dump({'X0': X0, 'Y1': Y1, 'RES': RES, 'W': W, 'H': H, 'RRES': RES * 2, 'RW': W2, 'RH': H2,
           'curbs': [{'pts': np.round(a, 3).tolist(), 'side': int(sd), 'conf': round(float(cf), 3), 'kind': kd} for a, sd, cf, kd in curbs]},
          open(os.path.join(WORK, 'curbs.json'), 'w'))
# preview (1/5)
S = 5
c5 = cls[::S, ::S]; r5 = np.repeat(np.repeat(rs, 2, 0), 2, 1)[:H:S, :W:S]
rgb = np.full(c5.shape + (3,), 255, np.uint8)
rgb[c5 == ROADS] = (90, 90, 95)
pc = c5 == PEDS
v = (r5[pc] * 255).astype(np.int32)
rgb[pc] = np.stack([200 + v // 5, 190 - v // 3, 150 - v // 2], 1).astype(np.uint8)
w5 = ndi.binary_dilation(wall, iterations=2)[::S, ::S]; rgb[w5] = (0, 0, 0)
c5b = ndi.binary_dilation(curb, iterations=2)[::S, ::S]; rgb[c5b] = (230, 0, 0)
m5 = mark[::S, ::S]; rgb[m5] = (255, 255, 255)
Image.fromarray(rgb).save(os.path.join(WORK, 'cls_5.png'))
log('fini')
