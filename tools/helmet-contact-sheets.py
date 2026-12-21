"""Assemble model screenshots from tools/helmet-render.mjs. No drawn/concept helmet art."""
import sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
root=Path(sys.argv[1])
ids=['helmet-original','polar','midnight','redline','voltage','inferno','emerald','supernova','phantom','venom','crown','ascension']
group=['STANDARD']*3+['RARE']*4+['EPIC']*3+['LEGENDARY']*2
shade={'STANDARD':'#82989e','RARE':'#71d1d4','EPIC':'#bc9ccf','LEGENDARY':'#e3bd6e'}
def font(s,b=False):
    try:return ImageFont.truetype('/usr/share/fonts/truetype/dejavu/DejaVuSans'+('-Bold' if b else '')+'.ttf',s)
    except OSError:return ImageFont.load_default()
for view in ['front-quarter','rear-quarter','side']:
    W,H=1296,966
    surf=Image.new('RGB',(W,H),'#0d181f');d=ImageDraw.Draw(surf)
    d.rectangle((0,0,8,74),fill='#00ccc8')
    d.text((24,14),'AG07   /   HELMET STUDIO',font=font(28,True),fill='#f2f8f9')
    d.text((25,49),'FORMULA SERIES     /     12 PAINT FINISHES     /     '+view.replace('-',' ').upper(),font=font(13),fill='#99b7bd')
    for j,id in enumerate(ids):
        col,row=j%4,j//4;x,y=16+col*318,83+row*290
        d.rounded_rectangle((x,y,x+309,y+280),9,fill='#192a32',outline='#29404a',width=2)
        im=Image.open(root/(view+'-'+id+'.png')).convert('RGBA')
        im.thumbnail((275,218),Image.Resampling.LANCZOS)
        surf.paste(im,(x+(309-im.width)//2,y+9),im)
        d.line((x+16,y+226,x+292,y+226),fill='#384952',width=1)
        d.text((x+15,y+233),('AG ORIGINAL' if id=='helmet-original' else id.upper()),font=font(18,True),fill='#f4f8f7')
        d.text((x+16,y+258),f'{j+1:02d}    /    {group[j]}',font=font(12),fill=shade[group[j]])
    surf.save(root/('AG07-helmets-'+view+'.jpg'),quality=90,optimize=True,subsampling=1)
