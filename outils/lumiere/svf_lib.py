"""Noyau du calcul de ciel visible (sky view factor) sur un champ de hauteurs : partagé par bake_ao.py et bake_ao_check.py."""
import math
import numpy as np
from scipy.ndimage import map_coordinates
CELL = 0.5
EYE = 1.2
def compute_svf(S, T, gx0, gy1, xs, ys, NAZ=32, maxd=120.0, eye=EYE, cell=CELL):
    """S, T : MNS et MNT (lignes = sud, colonnes = est), gx0/gy1 : coin haut-gauche (repère maquette) ; xs, ys : points (m). Renvoie mean(cos²(horizon)) par point."""
    def sample(A, x, y): return map_coordinates(A, [(gy1 - y) / cell - 0.5, (x - gx0) / cell - 0.5], order=1, mode='nearest')
    H0 = sample(T, xs, ys) + eye
    dist = np.unique(np.concatenate([np.arange(1.0, 6.0, 1.0), 6.0 * 1.12 ** np.arange(0, 80)])); dist = dist[dist <= maxd]
    acc = np.zeros(xs.size, dtype=np.float64)
    for a in range(NAZ):
        th = 2 * math.pi * (a + 0.5) / NAZ; dx, dy = math.sin(th), math.cos(th); tmax = np.zeros(xs.size, dtype=np.float32)
        for d in dist: np.maximum(tmax, (sample(S, xs + dx * d, ys + dy * d) - H0) / d, out=tmax)
        acc += 1.0 / (1.0 + tmax.astype(np.float64) ** 2)
    return acc / NAZ


def building_mask(shape, gx0, gy1, rings_list, cell=CELL, dilate_m=1.5):
    """Masque booléen des bâtiments (BD TOPO) sur la grille du MNS. rings_list : liste de polygones = [anneau extérieur, trous…], anneaux = suites x0,y0,x1,y1… (repère maquette)."""
    from PIL import Image, ImageDraw
    from scipy.ndimage import binary_dilation
    im = Image.new('L', (shape[1], shape[0]), 0); dr = ImageDraw.Draw(im)
    px = lambda r: [((r[i] - gx0) / cell, (gy1 - r[i + 1]) / cell) for i in range(0, len(r), 2)]
    for poly in rings_list:
        dr.polygon(px(poly[0]), fill=1)
        for h in poly[1:]: dr.polygon(px(h), fill=0)
    m = np.array(im, dtype=bool)
    k = int(round(dilate_m / cell)); return binary_dilation(m, iterations=k) if k > 0 else m

def split_vegetation(S, T, bmask, veg_min=2.0):
    """(S sans végétation, masque de végétation). Végétation = hauteur MNS − MNT > veg_min hors bâtiments (arbres, véhicules, mobilier haut) : remplacée par le sol."""
    veg = ((S - T) > veg_min) & ~bmask; Snv = S.copy(); Snv[veg] = T[veg] + 0.3; return Snv, veg
