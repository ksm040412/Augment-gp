"""Create paired real capture evidence, never used by the game.
Usage: python3 tools/ag07-aero2-contact-sheets.py /tmp/aero2-evidence docs/evidence/ag07-aero-phase2
"""
import json
from pathlib import Path
import sys
from PIL import Image, ImageDraw
src, dst = map(Path, sys.argv[1:3])
dst.mkdir(parents=True, exist_ok=True)
def sheet(name, ids, cam):
    width, height = 640, 360
    canvas = Image.new('RGB', (2*width, (height+24)*len(ids)+32), '#111c26')
    draw = ImageDraw.Draw(canvas)
    draw.text((12, 10), 'BEFORE / dabd557', fill='#e7eeee')
    draw.text((width+12, 10), 'AFTER / AERO FIELD PHASE 2', fill='#43f3ee')
    for row, i in enumerate(ids):
        y=32+row*(height+24)
        for col, label in enumerate(['before', 'after']):
            canvas.paste(Image.open(src/label/f'aero-field-{i}-{cam}.png').convert('RGB'), (col*width,y))
        draw.text((12,y+height+4), f'{i+1:02d}  {2698.9400908477*i/24:7.1f} m  {cam.upper()}  |  8 cars + rear mirror', fill='#d8e1e8')
    canvas.save(dst/name, quality=88, optimize=True)
for page in range(4):
    sheet(f'tcam-{page+1}.jpg', range(page*6,(page+1)*6),'tcam')
sheet('cockpit.jpg', range(0,24,4),'cockpit')
for f in ('comparison-aero2.json','visibility.json'):
    (dst/f).write_bytes((src/f).read_bytes())
