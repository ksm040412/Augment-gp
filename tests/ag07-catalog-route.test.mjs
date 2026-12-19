import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {buildTrack,isCatalog30Track,isStage4Harbor,powerZonesForTrack} from '../js/sim/track.js';
import {ag07CatalogRoute} from '../js/ui/ag07-catalog-route.js';

const data=file=>JSON.parse(readFileSync(new URL('../data/'+file,import.meta.url))).tracks;
const practice=data('ag07-courses.json'), harbor=buildTrack(data('tracks.json')['harbor-ring']);
function route(course,track,query='',ag07Ready=true,ag07Route=true){
  return ag07CatalogRoute({params:new URLSearchParams(query),track,course,ag07Ready,ag07Route});
}
test('20-card Harbor default, explicit 30-card review, and legacy 17-card rollback',()=>{
  assert.ok(isStage4Harbor(harbor));
  assert.ok(isCatalog30Track(harbor));
  assert.deepEqual(route('harbor-ring',harbor),{catalog30:false,stage4:true,practice:false});
  assert.deepEqual(route('harbor-ring',harbor,'catalog=30'),{catalog30:true,stage4:false,practice:false});
  for(const query of ['catalog=30&stage4=0','catalog=30&stage4=no']){
    assert.deepEqual(route('harbor-ring',harbor,query),{catalog30:false,stage4:false,practice:false});
  }
  assert.equal(route('harbor-ring',harbor,'catalog=30',false).catalog30,false);
  assert.equal(route('harbor-ring',harbor,'catalog=30',true,false).catalog30,false);
});
test('all nine exact practice geometries allow opt-in without L05; nearby lookalikes fail closed',()=>{
  assert.equal(Object.keys(practice).length,9);
  for(const [id,def] of Object.entries(practice)){
    const t=buildTrack(def);
    assert.ok(isCatalog30Track(t),id);
    assert.equal(isStage4Harbor(t),false,id);
    assert.equal(powerZonesForTrack(t),null,id);
    assert.deepEqual(route(id,t),{catalog30:false,stage4:false,practice:true});
    assert.deepEqual(route(id,t,'catalog=30'),{catalog30:true,stage4:false,practice:false});
    assert.deepEqual(route(id,t,'catalog=30',false),{catalog30:false,stage4:false,practice:true});
    assert.equal(route('different-route',t,'catalog=30').catalog30,false,id);
    const injected=buildTrack({...def,l05PowerZones:[{id:'not-approved',brakeStart:100,brakeEnd:200,exitS:300}]});
    assert.equal(isCatalog30Track(injected),false,id);
    const points=structuredClone(def.controlPoints);points[2][0] += 0.002;
    assert.equal(isCatalog30Track(buildTrack({...def,controlPoints:points})),false,id);
  }
});
