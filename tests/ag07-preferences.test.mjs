import assert from 'node:assert/strict';
import test from 'node:test';
import { AG07_PREFS_KEY,readAG07Preferences,resolveAG07Preferences,saveAG07Preference } from '../js/ui/ag07-preferences.js';

const params=query=>new URLSearchParams(query);
const mock=(entries=[])=>{
  const values=new Map(entries),reads=[],writes=[];
  return {values,reads,writes,getItem(key){reads.push(key);return values.get(key);},
    setItem(key,v){writes.push(key);values.set(key,v);}};
};
test('AG07 new defaults are not confused with opt-in choices or old absent records',()=>{
  const store=mock([['another-game.pref','"tcam"'],['augment-gp.old-session','{"rearView":false}']]);
  assert.deepEqual(readAG07Preferences(store),{});
  assert.deepEqual(resolveAG07Preferences(params(''),readAG07Preferences(store)),
    {camera:'cockpit',rearView:true,ag07Sound:true,ag07Volume:'normal'});
  assert.deepEqual(store.writes,[]);
  assert.deepEqual(store.reads,[AG07_PREFS_KEY,AG07_PREFS_KEY]);
});
test('an explicit AG07 off or T-Cam is persisted; explicit URL overrides it only for that entry',()=>{
  const store=mock([['another-game.pref','"keep"']]);
  assert.equal(saveAG07Preference('camera','tcam',store),true);
  assert.equal(saveAG07Preference('rearView',false,store),true);
  assert.equal(saveAG07Preference('ag07Sound',false,store),true);
  assert.equal(saveAG07Preference('ag07Volume','quiet',store),true);
  const saved=readAG07Preferences(store);
  assert.deepEqual(saved,{camera:'tcam',rearView:false,ag07Sound:false,ag07Volume:'quiet'});
  assert.deepEqual(resolveAG07Preferences(params('cam=cockpit&rear=1&sound=1'),saved),
    {camera:'cockpit',rearView:true,ag07Sound:true,ag07Volume:'quiet'});
  assert.deepEqual(resolveAG07Preferences(params('cam=left&rear=15&sound=3'),saved),
    {camera:'left',rearView:false,ag07Sound:false,ag07Volume:'quiet'});
  assert.deepEqual(readAG07Preferences(store),saved);
  assert.equal(store.values.get('another-game.pref'),'"keep"');
  assert.ok(store.writes.every(x=>x===AG07_PREFS_KEY));
});
test('AG07 rejects ignored settings, bad categories and hostile/malformed legacy storage',()=>{
  const store=mock([[AG07_PREFS_KEY,'{"camera":"tour","rearView":0,"ag07Sound":false,"ag07Volume":"quiet","autoAccel":true,"__proto__":{"camera":"tcam"}}']]);
  const saved=readAG07Preferences(store);
  assert.deepEqual(saved,{ag07Sound:false,ag07Volume:'quiet'});
  for(const [key,value] of [['__proto__',0],['camera','tour'],['ag07Sound','false'],['rearView',1],['ag07Volume','unknown']])
    assert.equal(saveAG07Preference(key,value,store),false);
  assert.deepEqual(store.writes,[]);
  assert.deepEqual(resolveAG07Preferences(params('cam=unknown&rear=0&sound=1'),saved),
    {camera:'cockpit',rearView:false,ag07Sound:true,ag07Volume:'quiet'});
  store.values.set(AG07_PREFS_KEY,'{broken');
  assert.deepEqual(readAG07Preferences(store),{});
  assert.equal(saveAG07Preference('rearView',false,store),true);
  const denied={getItem(){throw Error('storage blocked');},setItem(){throw Error('storage blocked');}};
  assert.deepEqual(readAG07Preferences(denied),{});
  assert.equal(saveAG07Preference('rearView',false,denied),false);
});
