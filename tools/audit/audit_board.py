"""Assembles an audit from tools/audit.mjs: contact sheet, differences with a previous audit, boards for the independent judge.
Usage: .venv/bin/python -I tools/audit_board.py OUT_DIR [BASELINE_DIR]
Outputs: OUT_DIR/contact.jpg · OUT_DIR/diff.json + OUT_DIR/diff/*.png (if BASELINE_DIR) · OUT_DIR/judge/<view>.jpg + OUT_DIR/judge/BRIEF.md"""
import json, os, sys, glob
import numpy as np
from PIL import Image, ImageDraw

out = sys.argv[1]; base = sys.argv[2] if len(sys.argv) > 2 else None
here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(here)
cfg = json.load(open(os.path.join(here, 'audit_views.json'))); aud = json.load(open(out + '/audit.json')); rows = aud['views']
byname = {r['name']: r for r in rows}

def cap(im, txt, bad=False):
    d = ImageDraw.Draw(im); d.rectangle((0, 0, im.width, 15), fill=(120, 20, 20) if bad else (0, 0, 0)); d.text((4, 2), txt, fill=(255, 255, 255)); return im

# --- contact sheet
tiles = []
for r in rows:
    p = f"{out}/{r['name']}.png"
    if not os.path.exists(p): continue
    im = Image.open(p).convert('RGB').resize((400, 260)); tiles.append(cap(im, f"{r['name']}  {r['calls']} draw calls  {round(r['tris'] / 1000)} k tri", bool(r['threshold_failures'])))
cols = 4; rws = (len(tiles) + cols - 1) // cols; sheet = Image.new('RGB', (400 * cols, 260 * rws), (20, 20, 20))
for i, t in enumerate(tiles): sheet.paste(t, ((i % cols) * 400, (i // cols) * 260))
sheet.save(out + '/contact.jpg', quality=85); print('contact sheet:', out + '/contact.jpg', len(tiles), 'views')

# --- differences with the previous audit
if base:
    os.makedirs(out + '/diff', exist_ok=True); res = {}
    for p in sorted(glob.glob(out + '/*.png')):
        n = os.path.basename(p); q = os.path.join(base, n)
        if not os.path.exists(q): res[n[:-4]] = {'state': 'new view'}; continue
        a = np.asarray(Image.open(p).convert('RGB'), dtype=np.int16); b = np.asarray(Image.open(q).convert('RGB').resize((a.shape[1], a.shape[0])), dtype=np.int16)
        d = np.abs(a - b).max(axis=2); frac = float((d > 24).mean() * 100)
        heat = (a * 0.35).astype(np.uint8); m = d > 24; heat[m] = [255, 40, 40]; Image.fromarray(heat.astype(np.uint8)).save(f"{out}/diff/{n}")
        res[n[:-4]] = {'mean_diff': round(float(d.mean()), 2), 'changed_pixels_pct': round(frac, 2), 'state': 'unchanged' if frac < 0.3 else 'slightly changed' if frac < 3 else 'CHANGED'}
    json.dump(res, open(out + '/diff.json', 'w'), ensure_ascii=False, indent=1)
    for k, v in res.items(): print(' ', k.ljust(34), v.get('state'), v.get('changed_pixels_pct', ''))

# --- boards for the independent judge: one per place (all cameras, day/night) + reference photos if any
os.makedirs(out + '/judge', exist_ok=True); brief = []
for v in cfg['views']:
    imgs = []
    for cam in v.get('cams') or [{'n': 'obl'}]:
        for mode in ('day', 'night'):
            p = f"{out}/{v['name']}_{cam['n']}_{mode}.png"
            if os.path.exists(p): imgs.append((f"{v['name']} / {cam['n']} / {mode}", Image.open(p).convert('RGB')))
    refs = [(f"REFERENCE {os.path.basename(r)}", Image.open(os.path.join(root, r)).convert('RGB')) for r in v.get('refs', []) if os.path.exists(os.path.join(root, r))]
    if not imgs: continue
    allim = imgs + refs; w = 640; tiles = []
    for t, im in allim:
        h = int(im.height * w / im.width); tiles.append(cap(im.resize((w, h)), t, t.startswith('REFERENCE')))
    cols = 2; rws = (len(tiles) + cols - 1) // cols; H = max(t.height for t in tiles); board = Image.new('RGB', (w * cols, H * rws), (24, 24, 24))
    for i, t in enumerate(tiles): board.paste(t, ((i % cols) * w, (i // cols) * H))
    board.save(f"{out}/judge/{v['name']}.jpg", quality=88); brief.append(f"- {out}/judge/{v['name']}.jpg  ({len(imgs)} renders" + (f", {len(refs)} reference photo(s)" if refs else ', no reference photo') + ')')
open(out + '/judge/BRIEF.md', 'w').write("Boards to review (read only):\n" + '\n'.join(brief) + "\n\nProcedure and answer format: skills/11-audit/SKILL.md.\n")
print('judge boards:', len(brief), '→', out + '/judge/')
