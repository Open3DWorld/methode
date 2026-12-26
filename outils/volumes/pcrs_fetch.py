"""Télécharge le PCRS Hérault (IGN, WMS data.geopf.fr, couche PCRS34, ~5 cm, Licence Ouverte) sur un carré de la maquette.
Usage : .venv/bin/python tools/pcrs_fetch.py NOM cx cy demi_cote [res_m=0.05]
Sortie : research/pcrs/NOM/pcrs.png (+ meta.json : origine, résolution) ; tuiles de 2000 px assemblées."""
import sys, os, json, io, subprocess
from PIL import Image
OX, OY = (int(v) for v in os.environ.get('ORIGINE', '771675,6279175').split(','))
name, cx, cy, half = sys.argv[1], float(sys.argv[2]), float(sys.argv[3]), float(sys.argv[4]); res = float(sys.argv[5]) if len(sys.argv) > 5 else 0.05
out = f'research/pcrs/{name}'; os.makedirs(out, exist_ok=True)
x0, y0, x1, y1 = OX + cx - half, OY + cy - half, OX + cx + half, OY + cy + half
N = int(round(2 * half / res)); T = 2000; img = Image.new('RGB', (N, N))
for ty in range(0, N, T):
    for tx in range(0, N, T):
        w, h = min(T, N - tx), min(T, N - ty)
        bx0 = x0 + tx * res; by1 = y1 - ty * res; bx1 = bx0 + w * res; by0 = by1 - h * res
        url = (f'https://data.geopf.fr/wms-r/wms?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=' + os.environ.get('COUCHE', 'PCRS34') + '&STYLES=&CRS=EPSG:2154'
               f'&BBOX={bx0:.3f},{by0:.3f},{bx1:.3f},{by1:.3f}&WIDTH={w}&HEIGHT={h}&FORMAT=image/png')
        b = subprocess.run(['curl', '-s', '--max-time', '180', url], capture_output=True).stdout
        img.paste(Image.open(io.BytesIO(b)).convert('RGB'), (tx, ty)); print('tuile', tx, ty, len(b) // 1024, 'Ko', flush=True)
img.save(f'{out}/pcrs.png', optimize=False)
json.dump({'cx': cx, 'cy': cy, 'half': half, 'res': res, 'x0': cx - half, 'y1': cy + half, 'size': N, 'source': 'PCRS34 IGN (Licence Ouverte)'}, open(f'{out}/meta.json', 'w'))
print('OK', N, 'px')
