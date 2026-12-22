#!/usr/bin/env python3
"""Optional evidence-only contact sheets, from actual 640×360 race-canvas captures.
Usage: python3 tools/ag07-background-contact-sheets.py /tmp/ag07-background-phase1
Pillow is a developer convenience; it is never installed or shipped with the game.
"""
from pathlib import Path
from PIL import Image,ImageDraw,ImageFont,ImageChops
import json,sys
base=Path(sys.argv[1] if len(sys.argv)>1 else '/tmp/ag07-background-phase1')
out=base/'sheets';out.mkdir(exist_ok=True)
font=ImageFont.load_default(size=24);small=ImageFont.load_default(size=18)
W,H=640,360; titleHeight,legendHeight=76,28
cols=[('before','cockpit'),('after','cockpit'),('before','tcam'),('after','tcam')]
pixelPairs={}
for path in sorted((base/'after').glob('*.json')):
    id=path.stem
    if id in ['landmarks','approaches']:continue
    older=base/'before'/(id+'.json')
    if not older.exists():continue
    new=json.loads(path.read_text());old=json.loads(older.read_text())
    assert len(new)==len(old)==12
    im=Image.new('RGB',(4*W,6*(H+legendHeight)+titleHeight),(13,22,29));d=ImageDraw.Draw(im)
    d.text((8,6),'AUGMENT GP   //   '+id.upper().replace('-',' ')+'   //   8 CARS + REAR MIRROR',font=font,fill=(235,244,247))
    for x,(ver,cam) in enumerate(cols):
        d.text((x*W+12,41),ver.upper()+'   /   '+cam.upper(),font=font,fill=(38,213,208) if ver=='after' else (150,168,178))
        for i in range(6):
            tag=f'{id}-{i}-{cam}'
            with Image.open(base/ver/(tag+'.png')) as f:
                assert f.size==(W,H);im.paste(f.convert('RGB'),(x*W,titleHeight+i*(H+legendHeight)))
            m=next(q for q in (new if ver=='after' else old) if q['name']==tag)
            d.text((x*W+9,titleHeight+H+i*(H+legendHeight)),f"{i}/6  {m['s']:.1f} m    {m['calls']} draws  |  {m['triangles']:,} tris",font=small,fill=(203,220,227))
    counts={}
    for row in new:
        name=row['name']+'.png'
        with Image.open(base/'before'/name) as a, Image.open(base/'after'/name) as b:
            r,g,b=ImageChops.difference(a.convert('RGB'),b.convert('RGB')).split()
            hist=ImageChops.lighter(ImageChops.lighter(r,g),b).histogram()
            counts[name]=dict(differentAnyRGB=sum(hist[1:]),anyChannelDifferenceOver2=sum(hist[3:]))
    pixelPairs[id]=counts
    for q in [86,82,78,74]:
        dest=out/(id+'.jpg');im.save(dest,quality=q,optimize=True)
        if dest.stat().st_size<2_000_000:break
    assert dest.stat().st_size<2_000_000
(base/'native-pixels.json').write_text(json.dumps(pixelPairs,indent=2)+'\n')
print('Sheets:',len(list(out.glob('*.jpg'))),out)

# A second sheet uses driver-eye approaches for four Aero Field districts.
# Mask only that district's triangles (test drawRange); every light, other prop,
# car and native camera is identical. Pixel deltas demonstrate actual coverage
# rather than counting an object behind a wall. Masks are never a game asset.
if (base/'after'/'landmarks.json').exists() and (base/'before'/'landmarks.json').exists():
    from PIL import ImageChops
    im=Image.new('RGB',(4*W,4*(H+legendHeight)+titleHeight),(13,22,29));d=ImageDraw.Draw(im)
    d.text((8,6),'AERO FIELD   //   LANDMARK APPROACHES   //   NATIVE 640 x 360 PANELS',font=font,fill=(235,244,247))
    proof=[]
    for x,(ver,cam) in enumerate(cols):
        d.text((x*W+12,41),ver.upper()+'   /   '+cam.upper(),font=font,fill=(38,213,208) if ver=='after' else (150,168,178))
        for i,(z,metres) in enumerate(zip('ABCD',(0,490,1190,1970))):
            name=('aero-field-0-' if z=='A' else ('landmark-'+z+'-'))+cam
            with Image.open(base/ver/(name+'.png')) as fitted:
                fitted=fitted.convert('RGB');im.paste(fitted,(x*W,titleHeight+i*(H+legendHeight)))
                text=f'{z}   /   {metres} m'
                if ver=='after':
                    with Image.open(base/'after'/('hide-'+z+'-'+cam+'.png')) as hidden:
                        delta=ImageChops.difference(fitted,hidden.convert('RGB'))
                        r,g,b=delta.split();mask=ImageChops.lighter(ImageChops.lighter(r,g),b).point(lambda n:255 if n>2 else 0)
                        changed=mask.histogram()[255];bbox=mask.getbbox()
                        proof.append(dict(zone=z,s=metres,camera=cam,changedRGBGreaterThan2=changed,boundingBox=bbox))
                        text+=f'    /   {changed:,} pixels attributable to this landmark'
            d.text((x*W+9,titleHeight+H+i*(H+legendHeight)),text,font=small,fill=(203,220,227))
    im.save(out/'aero-landmarks.jpg',quality=86,optimize=True)
    (base/'aero-landmark-visibility.json').write_text(json.dumps(proof,indent=2)+'\n')

if (base/'after'/'approaches.json').exists():
    from PIL import ImageChops
    metrics=json.loads((base/'after'/'approaches.json').read_text())
    assert len(metrics)==18
    assert all(not r['blockers'] for r in metrics),'new foreground obstruction at supplemental approach'
    for r in metrics:
        p=base/'after'
        with Image.open(p/(r['name']+'.png')) as a, Image.open(p/('hide-'+r['name']+'.png')) as b:
            dr,dg,db=ImageChops.difference(a.convert('RGB'),b.convert('RGB')).split()
            mask=ImageChops.lighter(ImageChops.lighter(dr,dg),db).point(lambda n:255 if n>2 else 0)
            r['changedRGBGreaterThan2']=mask.histogram()[255];r['boundingBox']=mask.getbbox()
    (base/'aero-40m-samples.json').write_text(json.dumps(metrics,indent=2)+'\n')
    # Native resolution: a single sheet per district, before and after both eyes.
    if (base/'before'/'approaches.json').exists():
        for z in 'BCD':
            im=Image.new('RGB',(4*W,3*(H+legendHeight)+titleHeight),(13,22,29));d=ImageDraw.Draw(im)
            d.text((10,5),'AERO FIELD   /   '+z+'   /   THREE SAMPLED VIEWS OVER 40 m',font=font,fill=(235,244,247))
            metres=sorted({r['metres'] for r in metrics if r['zone']==z})
            for x,(v,c) in enumerate(cols):
                d.text((x*W+10,40),v.upper()+'   /   '+c.upper(),font=font,fill=(175,220,222))
                for i,m in enumerate(metres):
                    rr=next(r for r in metrics if r['zone']==z and r['metres']==m and r['cameraKind']==c)
                    with Image.open(base/v/(rr['name']+'.png')) as f:im.paste(f.convert('RGB'),(x*W,titleHeight+i*(H+legendHeight)))
                    d.text((x*W+10,titleHeight+H+i*(H+legendHeight)),str(m)+' m'+('   /   '+str(rr['changedRGBGreaterThan2'])+' visible changed pixels' if v=='after' else ''),font=small,fill=(208,223,227))
            im.save(out/('approach-'+z+'.jpg'),quality=85,optimize=True)

if (base/'comparison.json').exists():
    # A compact orientation sheet for mobile readers. It does not substitute
    # for the original-size before/after pairs under each track name.
    tracks=['aero-field','ridge-park','copper-works','salt-run','crescent-bay',
            'red-quarry','lumen-city','glass-gate','meridian-gp']
    tw,th,cap=480,270,34
    overview=Image.new('RGB',(3*tw,3*(th+cap)+50),(13,22,29));dd=ImageDraw.Draw(overview)
    dd.text((12,9),'9 CIRCUITS   /   ACTUAL COCKPIT + MIRROR   /   LAP DISTANCE 2/6',font=font,fill=(223,241,242))
    for i,track in enumerate(tracks):
        x=(i%3)*tw;y=50+(i//3)*(th+cap)
        with Image.open(base/'after'/(track+'-2-cockpit.png')) as tile:
            overview.paste(tile.convert('RGB').resize((tw,th),Image.Resampling.LANCZOS),(x,y))
        dd.text((x+10,y+th+4),track.upper().replace('-',' '),font=small,fill=(60,218,210))
    overview.save(out/'nine-circuits.jpg',quality=87,optimize=True)
    from zipfile import ZipFile,ZIP_DEFLATED
    with ZipFile(base/'phase1-review.zip','w',compression=ZIP_DEFLATED) as archive:
        for folder in ['sheets','before','after','blocked','cleanup','live']:
            scope=base/folder
            if not scope.is_dir():continue
            # Full native before/after PNGs reproducible using the Node harness.
            for p in sorted(scope.iterdir()):
                if p.suffix=='.json' or folder in ['sheets','live']:
                    archive.write(p,p.relative_to(base))
        for p in ['comparison.json','physics-replay.json','aero-landmark-visibility.json','aero-40m-samples.json','road-color.json','coverage.json','sightlines.json','native-pixels.json']:
            if (base/p).exists():archive.write(base/p,p)
        archive.writestr('METHOD.txt','''640 x 360 Chromium software WebGL2 at DPR 1. Native-resolution canvas tiles, 8 real AG07 cars with rear mirror. Both versions sampled at the same six lap fractions. Page initialization only once per track; timings are not device FPS. HUD-free comparison fixtures freeze/position only their presentation. live/ images, if present, come from an unmodified race URL and real keyboard input. The 9 target courses provide 108 comparison pairs. Harbor is a separate 12-pair control. Source PNG relative paths and SHA-256 values are in before/ and after/ JSON. Cloud, colors, shadow and terrain are not separate postprocess passes. Do not equate this test with physical Safari.\n''')
    print('Review archive:',base/'phase1-review.zip')
