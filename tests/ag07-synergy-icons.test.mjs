import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {IMPLEMENTED_SYNERGIES} from '../js/sim/synergy-runtime.js';
import {SYNERGY_RECIPES} from '../js/sim/augment-synergy.js';
import {SYNERGY_BADGES,synergyIconUrl,syncComboStrip} from '../js/ui/ag07-synergy-icons.js';
import {choiceNotes} from '../js/ui/ag07-synergy-view.js';
import {raceResultAugmentRows} from '../js/ui/race-result-augments.js';
test('every real synergy ID maps to a distinct local vector and matches the recipe type',()=>{
 assert.deepEqual(Object.keys(SYNERGY_BADGES).sort(),Object.keys(IMPLEMENTED_SYNERGIES).sort());
 const svg=new Set();
 for(const {id,url,type} of Object.values(SYNERGY_BADGES)){
  assert.equal(type,SYNERGY_RECIPES.find(x=>x.id===id).type);
  const source=fs.readFileSync(new URL(url),'utf8');
  assert.match(source,/viewBox="0 0 64 64"/);assert.doesNotMatch(source,/<image|<script|href=|<filter|<style|@import/);
  svg.add(source.replace(/<title>.*?<\/title>/,''));
 }
 assert.equal(svg.size,14);
 for(const id of ['unknown','toString','../bad','__proto__'])assert.equal(synergyIconUrl(id),null);
});
class Tag{
 constructor(doc,tag){this.ownerDocument=doc;this.tagName=tag;this.children=[];this.dataset={};this.attrs={};}
 setAttribute(k,v){this.attrs[k]=v;}removeAttribute(k){delete this.attrs[k];}
 append(v){this.children.push(v);v.parentNode=this;}
 before(v){this.parentNode.children.splice(this.parentNode.children.indexOf(this),0,v);v.parentNode=this.parentNode;}
 remove(){if(!this.parentNode)return;const p=this.parentNode;p.children.splice(p.children.indexOf(this),1);this.parentNode=null;}
}
const doc={createElement:t=>new Tag(doc,t)};
test('the driving strip creates no slots or timers; only committed entries light on actual active flag',()=>{
 const shell=new Tag(doc,'section'),dock=new Tag(doc,'div');shell.append(dock);
 const red={id:'redzone',type:'special',label:'레드존',active:false};
 syncComboStrip(dock,null);syncComboStrip(dock,{completed:[],progress:[red]});assert.deepEqual(shell.children,[dock]);
 syncComboStrip(dock,{completed:[red]});const row=shell.children[0],chip=row.children[0];assert.equal(chip.dataset.active,'off');
 assert.equal(chip.children[0].src,synergyIconUrl(red.id));
 syncComboStrip(dock,{completed:[{...red,active:true}]});assert.equal(row.children[0],chip);assert.equal(chip.dataset.active,'on');
 assert.equal(row.children.length,1);assert.match(chip.attrs['aria-label'],/효과 적용 중/);
 syncComboStrip(dock,{completed:[red],finished:true});assert.deepEqual(shell.children,[dock]);assert.equal('data-has-synergy' in shell.attrs,false);
});
test('selector prioritizes a real complete icon; results use only qualified archived receipts',()=>{
 const red={id:'redzone',type:'special',label:'레드존',completedLap:3,ingredients:['L04','R05']};
 const offer=choiceNotes({progress:[{id:'engine',type:'family',label:'고속 영역',have:1,need:3}],completes:[red]});
 assert.equal(offer.iconId,'redzone');assert.equal(offer.rows[0].id,'redzone');assert.equal(offer.rows[1].id,'engine');
 const result={entries:[{carId:'car-0',rank:1,augments:['L04','R05']},{carId:'car-1',rank:2,augments:['R02']}]};
 const rows=raceResultAugmentRows(result,'car-0',false,true,()=>({iconForSynergy:synergyIconUrl,combos:[red]}));
 assert.equal(rows[0].combos[0].iconUrl,synergyIconUrl('redzone'));assert.deepEqual(rows[1].combos,[]);
});
