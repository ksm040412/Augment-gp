"""Pack the local Blender PNGs and game-authored SVG icon insets into WebP.
Usage: python tools/academy-art/pack.py /tmp/academy-art [garage|cards|all]
Authoring only: Pillow, NumPy and Inkscape. No external art, CDN, font download, or runtime build.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter
import io,subprocess,sys,numpy as np
HERE=Path(__file__).resolve().parents[2]; SOURCE=Path(sys.argv[1]); TARGET=HERE/'assets/academy';TARGET.mkdir(parents=True,exist_ok=True)
mode=sys.argv[2] if len(sys.argv)>2 else 'all'
def denoise(im):
    # Wide flat painted surfaces should not shimmer after WebP compression. A guided range filter
    # uses the actual rendered pixels; it does not invent geometry or blur major silhouettes.
    a=np.asarray(im,dtype=np.float32);h,w,_=a.shape;p=np.pad(a,((2,2),(2,2),(0,0)),mode='edge')
    med=np.asarray(im.filter(ImageFilter.MedianFilter(3)),dtype=np.float32)
    guide=.4*a+.6*med; pg=np.pad(guide,((2,2),(2,2),(0,0)),mode='edge')
    acc=a*.45;wt=np.full_like(a[:,:,:1],.45)
    for dy in range(-2,3):
        for dx in range(-2,3):
            n=p[2+dy:2+dy+h,2+dx:2+dx+w];g=pg[2+dy:2+dy+h,2+dx:2+dx+w]
            weight=np.exp(-((g-guide)**2).mean(axis=2,keepdims=True)/(2*13**2)-(dx*dx+dy*dy)/5)
            acc+=n*weight;wt+=weight
    return Image.fromarray(np.uint8(np.clip(acc/wt,0,255)))
def load_icon(rel,px):
    a=HERE/rel
    cmd=['inkscape',str(a),'--export-type=png','--export-filename=-','--export-width='+str(px)]
    return Image.open(io.BytesIO(subprocess.check_output(cmd,stderr=subprocess.DEVNULL))).convert('RGBA')
def f(size):
    # DejaVu Sans is used strictly for raster labels in illustrative cards, not shipped as a web font.
    return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',size)
def painted_plate(im,bounds,border,bg=(16,33,43,239)):
    d=ImageDraw.Draw(im);d.rounded_rectangle(bounds,radius=6,fill=bg,outline=border,width=2)
def insets(im,idx):
    if idx not in (5,6,7):return im
    im=im.convert('RGBA');o=Image.new('RGBA',im.size);d=ImageDraw.Draw(o)
    if idx==5:
        # The actual three scarcity levels shown as example cards, not purported real offers.
        for i,(id,border) in enumerate([('c01','#C8DDDE'),('r04','#8ADCF7'),('l01','#F9D166')]):
            x=312+i*59;y=181-7*i
            painted_plate(o,(x,y,x+53,y+83),border)
            ico=load_icon('art/ag06/icons/augment-'+id+'.svg',35);o.alpha_composite(ico,(x+9,y+14))
            d.text((x+27,y+62),id.upper(),font=f(12),fill=border,anchor='mm')
            d.line((x+10,y+74,x+43,y+74),fill=border,width=2)
    if idx==6:
        # Actual lesson 06 uses C01 evolution and the engine synergy. Emblems are the same local SVGs
        # as the real picker/HUD. The connecting lines and medal mounts are exclusive to this art.
        for x,cap in ((87,'C01'),(248,'EVO'),(411,'LINK')):
            pts=[(x-55,125),(x-29,81),(x+29,81),(x+55,125),(x+29,169),(x-29,169)]
            d.polygon(pts,fill=(11,26,38,245),outline='#69E4DE',width=3)
            d.line((x-37,169,x-16,184,x+24,184),fill='#3EB6BC',width=2)
            d.text((x,201),cap,font=f(18),fill='#DEF8F8',anchor='mm')
        for x in (152,312):
            d.line((x-5,126,x+21,126),fill='#B1EBDE',width=4);d.polygon([(x+14,118),(x+24,126),(x+14,134)],fill='#B1EBDE')
        ico=load_icon('art/ag06/icons/augment-c01.svg',59);o.alpha_composite(ico,(58,95))
        # Second display: upgraded tachometer ring and pointer, not a new official affordance.
        d.arc((216,94,280,158),199,342,fill='#F3BC5E',width=7);d.arc((223,101,273,151),197,340,fill='#42DDD7',width=4)
        d.line((247,136,267,111),fill='#FFF5DA',width=5);d.ellipse((242,131,252,141),fill='#FFD275')
        ico=load_icon('art/ag07/synergy-icons/engine.svg',72);o.alpha_composite(ico,(375,90))
    if idx==7:
        # Diagram overlay with a leader to the inspected front wing and original shop-tool artwork.
        d.line([(224,208),(268,187),(314,187)],fill='#FFC16D',width=3)
        d.ellipse((218,202,230,214),outline='#FFD08B',width=3)
        painted_plate(o,(309,158,474,226),'#DCAD6A')
        d.text((358,169),'FRONT WING',font=f(13),fill='#F0F6F7')
        d.text((358,192),'REPAIR',font=f(16),fill='#76E1CD')
        d.line((325,207,344,180),width=6,fill='#FFC277');d.arc((332,170,351,189),-45,230,fill='#FFD6A1',width=4)
        d.ellipse((320,203,330,213),outline='#FFD6A1',width=3)
    return Image.alpha_composite(im,o).convert('RGB')
for n in ((['garage'] if mode in ('all','garage') else [])+(['lesson-%02d'%i for i in range(1,9)] if mode in ('all','cards') else [])):
    im=denoise(Image.open(SOURCE/(n+'.png')).convert('RGB'))
    if n!='garage':im=insets(im,int(n.split('-')[1])).resize((432,260),Image.Resampling.LANCZOS)
    im.save(TARGET/(n+'.webp'),format='WEBP',method=6,quality=86)
    print(n,im.size,(TARGET/(n+'.webp')).stat().st_size)
