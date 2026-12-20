// Chromium layout/DOM hit test, using the shipped markup, CSS and SVGs.
// This does not exercise WebGL or certify physical Safari gestures.
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRequire} from 'node:module';
const {chromium}=createRequire(import.meta.url)('playwright');
const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
const pads=read('index.html').match(/<div id="pads">[\s\S]*?<\/button>\s*<\/div>\s*<\/div>/)[0];
const css=['main','ag06-hud','ag07-race'].map(id=>read('css/'+id+'.css')).join('\n')
  .replace(/\.\.\/art\/ag07\/ui\/(pedal-\w+\.svg)/g,(_,file)=>
    'data:image/svg+xml;base64,'+Buffer.from(read('art/ag07/ui/'+file)).toString('base64'));
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox']});

try{
  for(const [width,height,touch] of [[1194,834,true],[1024,768,true],[844,390,true],[667,320,true],[1366,768,false]]){
    const page=await browser.newPage({viewport:{width,height},hasTouch:touch,isMobile:touch});
    if(width===667){
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Emulation.setSafeAreaInsetsOverride',{insets:{top:0,left:59,right:59,bottom:21}});
    }
    await page.setContent(`<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">
      <style>${css}</style><div id="view3d" class="ag06 ag07" data-ag06-auto="on">
        ${pads}<div class="ag06-speed-shell" style="height:60px"></div>
      </div>`);
    for(const cam of ['cockpit','tcam']){
      await page.locator('#view3d').evaluate((el,value)=>{el.dataset.ag06View=value;},cam);
      const layout=await page.evaluate(()=>{
        const dock=document.querySelector('.ag06-speed-shell').getBoundingClientRect();
        return [...document.querySelectorAll('#pads button')].map(el=>{
          const b=el.getBoundingClientRect(),art=getComputedStyle(el,'::after');
          return {
            size:[b.width,b.height],
            hit:document.elementFromPoint(b.left+5,b.top+5)?.dataset.control,
            overlapsDock:b.left<dock.right&&b.right>dock.left&&b.top<dock.bottom&&b.bottom>dock.top,
            content:art.content,image:art.backgroundImage,pointerEvents:art.pointerEvents,
          };
        });
      });
      const steer=touch&&height>=600?[120,116]:[96,96];
      assert.deepEqual(layout.map(x=>x.size),[steer,steer,[96,96],[96,128]]);
      assert.deepEqual(layout.map(x=>x.hit),['left','right','brake','throttle']);
      assert.ok(layout.every(x=>!x.overlapsDock&&x.pointerEvents==='none'));
      assert.match(layout[2].content,/BRAKE/);
      assert.match(layout[3].content,/ACCEL.*AUTO/);
      assert.notEqual(layout[2].image,layout[3].image);
      assert.ok(layout.slice(2).every(x=>x.image.includes('data:image/svg+xml')));
    }
    if(touch&&height>=600){
      const root=page.locator('#view3d');
      await root.evaluate(el=>el.classList.remove('ag07'));
      const classic=await page.locator('#pads [data-control="left"]').boundingBox();
      assert.deepEqual([classic.width,classic.height],[96,96]);
    }
    console.log(`${width}×${height}: cockpit, T-Cam and pointer targets checked`);
    await page.close();
  }
}finally{await browser.close();}
