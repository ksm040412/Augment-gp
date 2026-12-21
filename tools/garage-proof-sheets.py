#!/usr/bin/env python3
"""Optional developer tool: compose actual garage-browser.check.mjs PNGs, never synthetic cars."""
import sys
from pathlib import Path
from PIL import Image, ImageOps, ImageDraw, ImageFont, ImageChops
import json, io, zipfile
from itertools import combinations

folder=Path(sys.argv[1])
cars=('original','arctic-white','carbon-black','crimson-edge','electric-blue','solar-flare','jade-racing','nebula','ghost','apex-hunter','world-champion','augment-legend')
font=lambda n: ImageFont.truetype('DejaVuSans.ttf',n)
bold=lambda n: ImageFont.truetype('DejaVuSans-Bold.ttf',n)
for prefix,view in [('front-quarter','FRONT QUARTER'),('rear-quarter','REAR QUARTER')]:
    tile=(470,326); gutter=10; banner=82
    sheet=Image.new('RGB',(tile[0]*3+gutter*4,banner+4*(tile[1]+gutter)+gutter),'#10171e')
    draw=ImageDraw.Draw(sheet)
    draw.rectangle((0,0,8,banner-14),fill='#00ccca')
    draw.text((24,8),'AG07   /   LIVERY COLLECTION',font=bold(27),fill='#eaf3f2')
    draw.text((24,46),view+'    /    IN-GAME RENDER CAPTURES    /    12 FINISHES',font=font(16),fill='#83d3cd')
    samples={}
    for i,car in enumerate(cars):
        src=Image.open(folder/(prefix+'-'+car+'.png')).convert('RGB')
        samples[car]=src.resize((300,180),Image.Resampling.BOX)
        x=gutter+(i%3)*(tile[0]+gutter); y=banner+gutter+(i//3)*(tile[1]+gutter)
        draw.rectangle((x,y,x+tile[0]-1,y+tile[1]-1),fill='#19242c')
        cell=ImageOps.contain(src,(tile[0],tile[1]-38))
        sheet.paste(cell,(x+(tile[0]-cell.width)//2,y+(tile[1]-38-cell.height)//2))
        draw.text((x+10,y+tile[1]-31),str(i+1).zfill(2),font=font(17),fill='#6eb2ad')
        draw.text((x+47,y+tile[1]-31),('AG ' if car=='original' else '')+car.replace('-',' ').upper(),font=bold(18),fill='#f1f5f5')
    sheet.save(folder/(prefix+'-12.jpg'),quality=90,subsampling=0,optimize=True)
    differences=[]
    for aa,bb in combinations(cars,2):
        rr,gg,bbch=ImageChops.difference(samples[aa],samples[bb]).split()
        delta=ImageChops.lighter(ImageChops.lighter(rr,gg),bbch)
        fraction=sum(delta.histogram()[13:])/(delta.width*delta.height)
        differences.append((round(fraction,6),aa,bb))
    closest=min(differences)
    if closest[0]<0.002: raise RuntimeError(f'{view}: coatings visually too close or screenshots stale: {closest}')
    print(f'{view}: all {len(differences)} pairs differ; smallest >12/255 pixel fraction = {closest}')
    (folder/(prefix+'-distances.json')).write_text(json.dumps(sorted(differences),indent=2)+'\n')
if all((folder/('stock-rig-'+k+'.png')).is_file() for k in ['before','after']):
    sheet=Image.new('RGB',(1200,404),'#10171e')
    d=ImageDraw.Draw(sheet)
    d.text((20,12),'AG ORIGINAL  /  PLAYER MODEL REGRESSION',font=bold(23),fill='#eaf3f2')
    for i,(slug,label) in enumerate([('before','OFFICIAL · #134'),('after','GARAGE CANDIDATE · ORIGINAL')]):
        pic=Image.open(folder/('stock-rig-'+slug+'.png')).convert('RGB')
        pic=ImageOps.contain(pic,(588,327));x=i*600+6;sheet.paste(pic,(x,46))
        d.text((x+12,374),label,font=bold(15),fill='#83d3cd')
    sheet.save(folder/'stock-comparison.jpg',quality=93,subsampling=0,optimize=True)

# Small iPad-friendly download containing the individual genuine captures as well as index sheets.
with zipfile.ZipFile(folder/'garage-views.zip','w',compression=zipfile.ZIP_DEFLATED,compresslevel=3) as z:
    for prefix in ['front-quarter','rear-quarter']:
        z.write(folder/(prefix+'-12.jpg'),prefix+'-12.jpg')
        for car in cars:
            picture=Image.open(folder/(prefix+'-'+car+'.png')).convert('RGB')
            picture.thumbnail((960,700),Image.Resampling.LANCZOS)
            payload=io.BytesIO()
            picture.save(payload,'JPEG',quality=84,optimize=True)
            z.writestr(prefix+'/'+car+'.jpg',payload.getvalue())
    for name in ['garage-1366','garage-1194','garage-667-library','locked-world-champion']:
        if (folder/(name+'.png')).exists():
            picture=Image.open(folder/(name+'.png')).convert('RGB');payload=io.BytesIO()
            picture.save(payload,'JPEG',quality=84,optimize=True)
            z.writestr('ui/'+name+'.jpg',payload.getvalue())
    if (folder/'stock-comparison.jpg').exists():z.write(folder/'stock-comparison.jpg','stock-comparison.jpg')
