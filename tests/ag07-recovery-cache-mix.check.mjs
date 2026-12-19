// Chromium software render. Use real #114 sources in place of one cached module.
// AGP_CHROMIUM=/path/to/chromium node tests/ag07-recovery-cache-mix.check.mjs
import assert from 'node:assert/strict';
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const baseRevision=process.env.AGP_OLD_REPAIR_REF??'ab3958e35d1005253e90f3f5892e9797f1e71fb2';
const old=(path)=>execFileSync('git',['show',baseRevision+':'+path],{encoding:'utf8'});
const path='js/sim/damage-recovery.js';
const oldDrive=old(path);
assert.match(oldDrive,/autoAmount = 8/,'fixture needs actual previous recovery runtime');
const wrapped=oldDrive.replace('export function enableDamageRecovery(', 'function cachedEnableDamageRecovery(')+`
export function enableDamageRecovery(race,props){
 const ok=cachedEnableDamageRecovery(race,props);
 globalThis.__seenRepairPolicy=serializeRepair(race)?.policy??null;
 return ok;
}`;
const server=await startServer(0),url='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,
 args:['--no-sandbox','--enable-unsafe-swiftshader','--use-gl=angle','--use-angle=swiftshader']});
const query='?view=3d&race=1&dpr=1&launchSeed=59';
try {
 for(const [name,file,body,params,expected] of [
   ['cached #114 engine',path,wrapped,'',[true,'both',5]],
   ['cached #114 routing with clean default','js/ui/ag07-repair-route.js',old('js/ui/ag07-repair-route.js'),'', [false,null,null]],
   ['cached #114 routing with explicit tested entry','js/ui/ag07-repair-route.js',old('js/ui/ag07-repair-route.js'),'&damage=1&damageprofile=guard&recovery=both',[true,'both',null]],
   ['cached compatible module lacks optional recovery bootstrap',path,oldDrive.replace('export function enableDamageRecovery(', 'function legacyEnableDamageRecovery('),'',[true,null,null]],
   ['explicit OFF wins against diagnostics',path,wrapped,'&damage=0&damagetest=severe&recovery=both',[false,null,null]],
 ]){
  const p=await browser.newPage({viewport:{width:844,height:390}});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/'+file,route=>route.fulfill({body,contentType:'text/javascript'}));
  await p.goto(url+query+params,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>{const s=window.__agp3d?.snapshot();return s?.status==='failed'||s?.status==='running'&&s.firstFrameMs!==null;},null,{timeout:60000});
  const s=await p.evaluate(()=>({game:__agp3d.snapshot(),auto:globalThis.__seenRepairPolicy?.autoAmount??null}));
  assert.equal(s.game.status,'running');assert.equal(s.game.raceSelection.offer.lap,1);
  const d=s.game.ag07;
  assert.deepEqual([Boolean(d?.damage),d?.recoveryMode??null,s.auto],expected,name);
  if(d?.damage)assert.ok(Object.values(d.damage).every(x=>Object.values(x.parts).every(p=>p===0)));
  assert.deepEqual(errors,[],name);
  await p.close();console.log(name+': actual 3D frame + first valid offer');
 }
 for(const [name,file,params,artFallback] of [
  ['missing optional synergy module','js/sim/synergy-runtime.js','&synergy=1&evolution=extended',false],
  ['AG07 graphics module unavailable falls back','js/ui/ag07-presentation.js','&synergy=1&evolution=extended',true],
 ]){
  const p=await browser.newPage({viewport:{width:844,height:390}});
  const errors=[];p.on('pageerror',e=>errors.push(e.message));
  await p.route('**/'+file,route=>route.fulfill({status:404,body:'',contentType:'text/javascript'}));
  await p.goto(url+query+params,{waitUntil:'domcontentloaded'});
  await p.waitForFunction(()=>{const s=window.__agp3d?.snapshot();return s?.status==='failed'||s?.status==='running'&&s.firstFrameMs!==null;},null,{timeout:60000});
  const s=await p.evaluate(()=>__agp3d.snapshot());
  assert.equal(s.status,'running',name);
  assert.equal(Boolean(s.artFallback),artFallback,name);
  assert.equal(s.ag07?.synergy,undefined,name);
  assert.equal(Boolean(s.ag07?.extendedEvolution),!artFallback,name);
  if(!artFallback)assert.equal(s.raceSelection.offer.lap,1,name);
  assert.deepEqual(errors,[],name);
  await p.close();console.log(name+': actual 3D frame');
 }
} finally {await browser.close();server.close();}
