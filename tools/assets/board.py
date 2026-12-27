"""Contact sheet: python board.py board.jpg columns image... (needs Pillow)."""
import os
import sys

from PIL import Image, ImageDraw

out, cols, files = sys.argv[1], int(sys.argv[2]), sys.argv[3:]
w, h = 400, 240
sheet = Image.new('RGB', (cols * w, -(-len(files) // cols) * (h + 20)), (207, 211, 216))
draw = ImageDraw.Draw(sheet)
for i, f in enumerate(files):
    im = Image.open(f).convert('RGB'); im.thumbnail((w, h))
    x, y = i % cols * w, i // cols * (h + 20)
    sheet.paste(im, (x + (w - im.width) // 2, y + (h - im.height) // 2))
    draw.text((x + 8, y + h + 4), os.path.basename(f)[:-4], fill=(20, 22, 26))
sheet.save(out, quality=82)
