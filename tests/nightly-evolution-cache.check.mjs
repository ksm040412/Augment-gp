// Browser ESM integration, not a renderer benchmark: one real adjacent #115
// module from git at a time. A partial upgrade must run the five old effects
// instead of advertising a mechanically-incomplete ten-card ruleset.
import {execFileSync} from 'node:child_process';
import {createRequire} from 'node:module';
import assert from 'node:assert/strict';
import {startServer,BASE} from '../tools/serve.mjs';
const {chromium}=createRequire(import.meta.url)('playwright');
const server=await startServer(0),base='http://127.0.0.1:'+server.address().port+BASE;
const browser=await chromium.launch({executablePath:process.env.AGP_CHROMIUM||undefined,args:['--no-sandbox']});
try{
 for(const file of [null,'js/sim/evolution.js','js/sim/augment.js','js/sim/race-loop.js']){
   const page=await browser.newPage(),errors=[];
   page.on('pageerror',e=>errors.push(e.message));
   if(file){
     const body=execFileSync('git',['show','b3e0af2:'+file],{encoding:'utf8'});
     await page.route('**/'+file,r=>r.fulfill({status:200,contentType:'text/javascript',body}));
   }
   await page.goto(base+'data/tracks.json');
   const actual=await page.evaluate(async(base)=>{
     const [mod,engine,trackMod,def]=await Promise.all([import(base+'js/sim/race-loop.js'),import(base+'js/sim/augment.js'),import(base+'js/sim/track.js'),fetch(base+'data/tracks.json').then(x=>x.json())]);
     const track=trackMod.buildTrack(def.tracks['harbor-ring']);
     const drive=mod.createRaceLoop(track,{catalog30:true,evolution:true,extendedEvolution:true,selectAugments:true,selectOpponentAugments:true});
     for(const id of ['C03','C06'])engine.grantTrialAugment(drive.race,'car-0',id);
     return {extended:engine.isExtendedEvolutionRace?.(drive.race)===true,base:engine.isEvolutionRace(drive.race),
       candidates:drive.selection.snapshot().offer.candidates.length,available:engine.augmentationView(drive.race,'car-0').cards.map(c=>c.evolution.available)};
   },base);
   assert.deepEqual(actual,{extended:!file,base:true,candidates:3,available:[!file,true]});
   assert.deepEqual(errors,[]);console.log(file??'current',actual);await page.close();
 }
}finally{await browser.close();await new Promise(ok=>server.close(ok));}
