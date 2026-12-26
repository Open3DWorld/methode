"""Minimal reader for Shapefile/DBF of the Montpellier vector PCRS (without GDAL) + conversion CC43 (EPSG:3943) -> Lambert-93 (EPSG:2154).
Both projections are Lambert conformal conics secant on the GRS80 ellipsoid (same RGF93 datum): we go through
geographic coordinates (Snyder formulas, iterative inverse). Model frame: x, y = L93 - (771675, 6279175)."""
import math, struct
import numpy as np

A, F_ = 6378137.0, 1 / 298.257222101
E = math.sqrt(2 * F_ - F_ * F_)
OX, OY = 771675.0, 6279175.0


def _lcc(lat0, lon0, lat1, lat2, x0, y0):
    r = math.radians
    m = lambda p: math.cos(p) / math.sqrt(1 - E * E * math.sin(p) ** 2)
    t = lambda p: math.tan(math.pi / 4 - p / 2) / ((1 - E * math.sin(p)) / (1 + E * math.sin(p))) ** (E / 2)
    p0, p1, p2 = r(lat0), r(lat1), r(lat2)
    n = (math.log(m(p1)) - math.log(m(p2))) / (math.log(t(p1)) - math.log(t(p2)))
    Fc = m(p1) / (n * t(p1) ** n)
    rho0 = A * Fc * t(p0) ** n
    return dict(n=n, F=Fc, rho0=rho0, lon0=r(lon0), x0=x0, y0=y0)


L93 = _lcc(46.5, 3.0, 49.0, 44.0, 700000.0, 6600000.0)
CC43 = _lcc(43.0, 3.0, 42.25, 43.75, 1700000.0, 2200000.0)


def lcc_inv(P, x, y):
    x = np.asarray(x, float) - P['x0']; y = P['rho0'] - (np.asarray(y, float) - P['y0'])
    rho = np.sign(P['n']) * np.hypot(x, y); th = np.arctan2(x, y)
    t = (rho / (A * P['F'])) ** (1 / P['n'])
    lon = th / P['n'] + P['lon0']
    phi = np.pi / 2 - 2 * np.arctan(t)
    for _ in range(12):
        es = E * np.sin(phi)
        phi = np.pi / 2 - 2 * np.arctan(t * ((1 - es) / (1 + es)) ** (E / 2))
    return phi, lon


def lcc_fwd(P, phi, lon):
    es = E * np.sin(phi)
    t = np.tan(np.pi / 4 - phi / 2) / ((1 - es) / (1 + es)) ** (E / 2)
    rho = A * P['F'] * t ** P['n']; th = P['n'] * (lon - P['lon0'])
    return P['x0'] + rho * np.sin(th), P['y0'] + P['rho0'] - rho * np.cos(th)


def cc43_to_l93(x, y):
    phi, lon = lcc_inv(CC43, x, y)
    return lcc_fwd(L93, phi, lon)


def l93_to_cc43(x, y):
    phi, lon = lcc_inv(L93, x, y)
    return lcc_fwd(CC43, phi, lon)


def cc43_to_local(xy):
    """xy: (N, 2+) in CC43 -> (N, 2) model frame"""
    X, Y = cc43_to_l93(xy[:, 0], xy[:, 1])
    return np.stack([X - OX, Y - OY], 1)


# ---------------------------------------------------------------- Shapefile
TYPES = {0: 'Null', 1: 'Point', 3: 'PolyLine', 5: 'Polygon', 8: 'MultiPoint', 11: 'PointZ', 13: 'PolyLineZ', 15: 'PolygonZ',
         18: 'MultiPointZ', 21: 'PointM', 23: 'PolyLineM', 25: 'PolygonM', 28: 'MultiPointM', 31: 'MultiPatch'}


def shp_header(path):
    with open(path, 'rb') as f:
        h = f.read(100)
    st = struct.unpack_from('<i', h, 32)[0]
    bb = struct.unpack_from('<4d', h, 36)
    return st, bb


def read_shp(path, bbox=None):
    """Returns (file type, list of (index, type, parts)); parts = list of arrays (n, 2 or 3) [x, y(, z)].
    bbox (xmin, ymin, xmax, ymax) in file coordinates: keeps only the objects whose extent intersects it."""
    data = np.memmap(path, dtype=np.uint8, mode='r')
    buf = memoryview(data)
    shx = np.fromfile(path[:-4] + '.shx', dtype='>i4')[25:].reshape(-1, 2)
    offs = shx[:, 0].astype(np.int64) * 2
    ftype = struct.unpack_from('<i', buf, 32)[0]
    out = []
    for i, o in enumerate(offs):
        st = struct.unpack_from('<i', buf, o + 8)[0]
        if st == 0:
            continue
        c = o + 12
        if st in (1, 11, 21):
            x, y = struct.unpack_from('<2d', buf, c)
            if bbox and not (bbox[0] <= x <= bbox[2] and bbox[1] <= y <= bbox[3]):
                continue
            z = struct.unpack_from('<d', buf, c + 16)[0] if st == 11 else np.nan
            out.append((i, st, [np.array([[x, y, z]])]))
            continue
        bb = struct.unpack_from('<4d', buf, c)
        if bbox and (bb[2] < bbox[0] or bb[0] > bbox[2] or bb[3] < bbox[1] or bb[1] > bbox[3]):
            continue
        c += 32
        if st in (8, 18, 28):
            npt = struct.unpack_from('<i', buf, c)[0]; c += 4
            pts = np.frombuffer(buf, '<f8', npt * 2, c).reshape(-1, 2); c += 16 * npt
            z = np.frombuffer(buf, '<f8', npt, c + 16) if st == 18 else np.full(npt, np.nan)
            out.append((i, st, [np.column_stack([pts, z])]))
            continue
        npa, npt = struct.unpack_from('<2i', buf, c); c += 8
        parts = list(struct.unpack_from('<%di' % npa, buf, c)); c += 4 * npa
        if st == 31:
            c += 4 * npa  # part types (ignored)
        pts = np.frombuffer(buf, '<f8', npt * 2, c).reshape(-1, 2); c += 16 * npt
        if st in (13, 15, 31):
            z = np.frombuffer(buf, '<f8', npt, c + 16)
        else:
            z = np.full(npt, np.nan)
        P = np.column_stack([pts, z])
        parts.append(npt)
        out.append((i, st, [P[parts[k]:parts[k + 1]].copy() for k in range(npa)]))
    return ftype, out


# ---------------------------------------------------------------- DBF
def dbf_fields(path):
    with open(path, 'rb') as f:
        h = f.read(32)
        nrec, hlen, rlen = struct.unpack_from('<IHH', h, 4)
        f.seek(32)
        fields = []
        while True:
            d = f.read(32)
            if not d or d[0] == 0x0D:
                break
            name = d[:11].split(b'\0')[0].decode('ascii', 'replace')
            fields.append((name, chr(d[11]), d[16], d[17]))
    return nrec, hlen, rlen, fields


def read_dbf(path, idx, enc='utf-8'):
    """Reads only the records with indices idx -> list of dicts (text values cleaned, numbers converted)."""
    nrec, hlen, rlen, fields = dbf_fields(path)
    data = np.memmap(path, dtype=np.uint8, mode='r')
    out = []
    for i in idx:
        o = hlen + i * rlen + 1
        rec = bytes(data[o:o + rlen - 1])
        d, p = {}, 0
        for name, t, ln, dec in fields:
            v = rec[p:p + ln]; p += ln
            s = v.decode(enc, 'replace').strip().strip('\0')
            if t in 'NF':
                try:
                    s = float(s) if s else None
                except ValueError:
                    s = None
            d[name] = s
        out.append(d)
    return out


# ---------------------------------------------------------------- pilot window
