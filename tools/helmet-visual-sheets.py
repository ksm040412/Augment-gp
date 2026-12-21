#!/usr/bin/env python3
"""Proof sheets from the production renderer PNGs. Labels and crops only; no synthetic design imagery."""
from pathlib import Path
from PIL import Image,ImageOps,ImageFont,ImageDraw,ImageChops
from itertools import combinations
import json,sys,zipfile,io
p=Path(sys.argv[1])
helmets=["helmet-original","polar","midnight","redline","voltage","inferno","emerald","supernova","phantom","venom","crown","ascension"]
grades=["STANDARD"]*3+["RARE"]*4+["EPIC"]*3+["LEGENDARY"]*2
accents={"STANDARD":"#6be4d8","RARE":"#85b5ff","EPIC":"#b099ed","LEGENDARY":"#e5c178"}
names=lambda i:"AG ORIGINAL" if i=="helmet-original" else i.replace("-"," ").upper()
font=lambda n,b=False:ImageFont.truetype("DejaVuSans"+("-Bold" if b else "")+".ttf",n)
def header(image,sub,label="DRIVER EQUIPMENT"):
 d=ImageDraw.Draw(image);w,h=image.size
 d.rectangle((0,0,9,75),fill="#00ccca");d.text((23,8),"AG07   /   "+label,font=font(30,True),fill="#f1f5f5")
 d.text((24,48),sub,font=font(15),fill="#95bec2");d.line((23,78,w-18,78),fill="#2e5059",width=1)
def tiny(pic,wh):return ImageOps.contain(pic,wh,Image.Resampling.LANCZOS)
def jpeg(pic,quality=86):
 out=io.BytesIO();pic.save(out,"JPEG",quality=quality,subsampling=0,optimize=True);return out.getvalue()
def proofdiff(samples):
 distances=[]
 for a,b in combinations(helmets,2):
  r,g,k=ImageChops.difference(samples[a],samples[b]).split();delta=ImageChops.lighter(ImageChops.lighter(r,g),k)
  distances.append((round(sum(delta.histogram()[13:])/(delta.width*delta.height),6),a,b))
 return sorted(distances)
metrics={}
for pose,label in [("front-quarter","FRONT / THREE-QUARTER"),("rear-quarter","REAR / THREE-QUARTER"),("left-side","LEFT / PROFILE")]:
 w,h=420,320;g=10;banner=84
 sheet=Image.new("RGB",(g+3*(w+g),banner+g+4*(h+g)),"#0d151c");d=ImageDraw.Draw(sheet)
 header(sheet,label+"   •   12 FINISHES   •   PRODUCTION SHOWROOM CAPTURES")
 samples={}
 for j,i in enumerate(helmets):
  im=Image.open(p/("helmet-"+pose+"-"+i+".png")).convert("RGB")
  # Same fixed crop on all helmets, retains full shell + stand. Never recolour or normalize.
  iw,ih=im.size; cw=round(iw*.68)
  im=im.crop(((iw-cw)//2,0,(iw+cw)//2,ih))
  x=g+(j%3)*(w+g);y=banner+g+(j//3)*(h+g)
  thumb=ImageOps.fit(im,(w,h-45),Image.Resampling.LANCZOS)
  samples[i]=im.resize((240,190),Image.Resampling.BOX)
  sheet.paste(thumb,(x,y));d.rectangle((x,y+h-45,x+w-1,y+h-1),fill="#192932")
  d.rectangle((x,y+h-45,x+4,y+h-1),fill=accents[grades[j]])
  d.text((x+12,y+h-36),f"{j+1:02}",font=font(16),fill=accents[grades[j]])
  d.text((x+45,y+h-39),names(i),font=font(21,True),fill="#eef4f5")
  d.text((x+w-12,y+h-30),grades[j],font=font(12,True),fill=accents[grades[j]],anchor="ra")
 (p/("helmet-"+pose+"-12.jpg")).write_bytes(jpeg(sheet,92))
 pairs=proofdiff(samples);metrics[pose]=pairs
 if pairs[0][0]<.01:raise ValueError(f"Insufficient distinct pixels: {pose} {pairs[0]}")
 print(f'{pose}: {len(pairs)}/66 distinct; least {pairs[0]}')
(p/"helmet-visual-pair-differences.json").write_text(json.dumps(metrics,indent=2)+"\n")
pairs=[("original","helmet-original"),("world-champion","crown"),("augment-legend","ascension")]
sw=940;cw=sw-32;ch=435
sheet=Image.new("RGB",(sw,95+len(pairs)*(ch+40+12)),"#10181f");d=ImageDraw.Draw(sheet);header(sheet,"VEHICLE + HELMET   •   PLAYER'S INSTALLED DESIGNS   •   FRONT / THREE-QUARTER","GRID IDENTITY")
for n,(l,h) in enumerate(pairs):
 im=Image.open(p/("car-"+l+"--"+h+".png")).convert("RGB");pic=tiny(im,(cw,ch));y=92+n*(ch+40+12)
 x=(sw-pic.width)//2;sheet.paste(pic,(x,y));d.rectangle((x,y+pic.height,x+pic.width-1,y+pic.height+37),fill="#203039")
 d.text((x+12,y+pic.height+6),str(n+1).zfill(2)+"   "+("AG ORIGINAL" if l=="original" else names(l))+"    /    "+names(h),font=font(19,True),fill="#e6f2f1")
(p/"helmet-car-combinations.jpg").write_bytes(jpeg(sheet,92))
with zipfile.ZipFile(p/"helmet-visual-39.zip","w",compression=zipfile.ZIP_STORED) as z:
 for q in p.glob("helmet-*-12.jpg"): z.write(q,"sheets/"+q.name)
 z.write(p/"helmet-car-combinations.jpg","sheets/helmet-car-combinations.jpg")
 for pose in metrics:
  for i in helmets:
   im=Image.open(p/("helmet-"+pose+"-"+i+".png")).convert("RGB");z.writestr(pose+"/"+i+".jpg",jpeg(im))
 for l,h in pairs:
  tag="car-"+l+"--"+h;im=Image.open(p/(tag+".png")).convert("RGB");z.writestr("combinations/"+tag+".jpg",jpeg(im))
 for name in ["helmet-visual-metrics.json","helmet-visual-pair-differences.json"]:
  z.write(p/name,"data/"+name)
