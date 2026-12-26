// Cast shadow of a DSM on a regular w*h grid (step cs in meters), sun (azimuth toward the sun in degrees from north, elevation in degrees).
// Returns Uint8Array (1 = cell in shadow). `bias` = tolerance in meters (a cell is in shadow if it is lower than the envelope - bias).
export function shadowMask(dsm, w, h, cs, azDeg, elDeg, bias = 0.15) {
  const az = (azDeg * Math.PI) / 180, el = (elDeg * Math.PI) / 180;
  const lE = -Math.sin(az), lN = -Math.cos(az), tanS = Math.tan(el);
  const dc = lE / cs, dr = -lN / cs, alongCols = Math.abs(dc) >= Math.abs(dr);
  const nMajor = alongCols ? w : h, nMinor = alongCols ? h : w;
  const slope = alongCols ? dr / Math.abs(dc) : dc / Math.abs(dr), stepSign = alongCols ? Math.sign(dc) : Math.sign(dr);
  const decay = (cs / Math.abs(alongCols ? lE : lN)) * tanS, span = Math.ceil(Math.abs(slope) * nMajor) + 1;
  const out = new Uint8Array(w * h);
  for (let s = -span; s < nMinor + span; s++) {
    let e = -1e9;
    for (let k = 0; k < nMajor; k++) {
      const major = stepSign > 0 ? k : nMajor - 1 - k, minor = Math.round(s + slope * k);
      e -= decay;
      if (minor < 0 || minor >= nMinor) continue;
      const idx = alongCols ? minor * w + major : major * w + minor;
      if (dsm[idx] < e - bias) out[idx] = 1;
      if (dsm[idx] > e) e = dsm[idx];
    }
  }
  return out;
}
