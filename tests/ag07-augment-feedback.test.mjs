import assert from 'node:assert/strict';
import test from 'node:test';
import {readFileSync} from 'node:fs';
import {buildTrack,poseAt} from '../js/sim/track.js';
import {createRace,goTickOf,stepRace,setDriver} from '../js/sim/race.js';
import {createHumanDriver,createStationaryDriver} from '../js/sim/drivers.js';
import {enableHarborStage4,grantTrialAugment,grantAugment} from '../js/sim/augment.js';
import {enableAugmentFeedback,augmentFeedbackView} from '../js/sim/augment-feedback.js';
import {createAugmentNoticeState,describeApplied,cueKind} from '../js/ui/ag07-augment-feedback.js';
import {createAG07Audio} from '../js/ui/ag07-audio.js';

const H=buildTrack(JSON.parse(readFileSync(new URL('../data/tracks.json',import.meta.url))).tracks['harbor-ring']);
const P='car-0', GO=goTickOf(createRace(H).lights);
function fixture(ids,{cap=0,brake=0,watch=true}={}){
  const r=createRace(H);
  r.contacts=false; // isolated boundary fixture, not a performance sample
  enableHarborStage4(r);
  if(watch)assert.ok(enableAugmentFeedback(r,P));
  assert.equal(enableAugmentFeedback(r,'car-1'),false);
  for(const id of ids)assert.ok(grantTrialAugment(r,P,id));
  if(cap||brake)assert.ok(grantAugment(r,P,{id:'fixtureCaps',effects:[
    {kind:'stat',stat:'grip',bp:cap},{kind:'stat',stat:'engineAccel',bp:brake}]}));
  for(const c of r.cars)setDriver(r,c.id,c.isPlayer?createHumanDriver(c.id):createStationaryDriver(c.id));
  return r;
}
const read=r=>augmentFeedbackView(r,P);
const state=(r,id)=>read(r).states.find(c=>c.id===id);
function run(r,n){for(let i=0;i<n;i++)stepRace(r);}
function pose(r,id,s){
  const c=r.byId[id].session,p=poseAt(H,s),u=27;
  Object.assign(c.car,{x:p.x,y:p.y,heading:p.heading,vx:Math.cos(p.heading)*u,vy:Math.sin(p.heading)*u});
  Object.assign(c,{index:p.index,s,lateral:0,halfWidth:p.halfWidth,surface:'asphalt',started:true,
    lastCp:0,nextCp:1,dist:s,anchorDist:0,anchorS:0,pushAhead:0});
}

test('no pre-GO/AI witness, actual shared caps (partial and full), 900 exact timer and no expiry event',()=>{
  const part=fixture(['R05'],{cap:2500});
  run(part,GO);
  assert.equal(read(part).events.length,0);
  assert.equal(augmentFeedbackView(part,'car-1'),null);
  run(part,1);
  assert.deepEqual(state(part,'R05').delta,[0,0,500,0]);
  assert.equal(state(part,'R05').remainingTicks,899);
  const events=read(part).events;
  assert.deepEqual(events.map(e=>[e.kind,e.id,e.tick]),[['effect','R05',GO+1]]);
  assert.equal(describeApplied(events[0].delta),'그립 +5%');
  assert.throws(()=>events[0].delta[2]=999,TypeError);
  run(part,899);
  assert.equal(state(part,'R05').remainingTicks,0);
  assert.equal(state(part,'R05').active,true);
  run(part,1);
  assert.equal(state(part,'R05').active,false);
  assert.equal(read(part).events,events);
  const full=fixture(['R05'],{cap:3000});
  run(full,GO+1);
  assert.equal(state(full,'R05').active,false);assert.deepEqual(read(full).events,[]);
});

test('passive effects and negative-only clamped L04 do not announce a boost; valid physical step is required',()=>{
  const r=fixture(['L04','C01'],{brake:5000});
  run(r,GO+1);
  assert.equal(state(r,'C01').passive,true);
  assert.deepEqual(state(r,'L04').delta,[0,0,-800,0]);
  assert.equal(state(r,'L04').durationTicks,600);
  assert.equal(state(r,'L04').benefit,false);
  assert.deepEqual(read(r).events,[]);
  const h=r.byId[P].driver;h.setInput({recover:1});
  run(r,1);
  assert.deepEqual(read(r).states,[]);
});

test('real L02 exact stat gate, target loss and post-state witness do not change physics',()=>{
  const a=fixture(['L02']),b=fixture(['L02'],{watch:false});
  for(const r of [a,b]){
    run(r,GO+1);
    for(const [k,c] of r.cars.entries())pose(r,c.id,c.id===P?85:c.id==='car-1'?97:8*k);
    run(r,1);
  }
  assert.deepEqual(state(a,'L02').delta,[1000,1500,0,0]);
  assert.ok(state(a,'L02').active);assert.equal(read(a).events.length,1);
  assert.equal(augmentFeedbackView(b,P),null);
  assert.deepEqual(a.cars.map(c=>c.session.car),b.cars.map(c=>c.session.car));
  for(const r of [a,b]){pose(r,'car-1',122);run(r,1);}
  assert.equal(state(a,'L02').active,false);assert.equal(read(a).events.length,1);
  assert.deepEqual(a.cars.map(c=>c.session.car),b.cars.map(c=>c.session.car));
});

test('per-player notice filters stale/capped/pause edges, coalesces simultaneous ones and damps L02 without masking state',()=>{
  const state=createAugmentNoticeState();
  const data=(tick,items)=>({tick,cursor:Math.max(0,...items.map(x=>x.sequence)),events:items,
    states:items.map(x=>({id:x.id,benefit:x.enabled!==false,ready:x.kind==='charge'}))});
  const item=(sequence,tick,id,kind='effect',enabled=true,delta=[0,1500,0,0])=>({sequence,tick,id,kind,enabled,delta});
  const at=(tick,items,live=true)=>state.take(data(tick,items),{live});
  assert.deepEqual(at(100,[item(1,100,'L02'),item(2,100,'R05','effect',true,[0,0,1500,0])]).map(x=>x.sound),['legendary','grip']);
  assert.deepEqual(at(110,[item(3,110,'L02')]),[]);
  assert.deepEqual(at(480,[item(4,480,'L02')]),[]);
  assert.equal(at(580,[item(5,580,'L02')])[0].name,'그림자 추격자');
  assert.deepEqual(at(581,[item(6,581,'C06','effect',false),item(7,572,'L04')]),[]);
  assert.deepEqual(at(582,[item(8,582,'R05')],false),[]);
  assert.deepEqual(at(583,[item(8,582,'R05')]),[]);
  assert.equal(at(584,[item(9,584,'L05','charge')])[0].sound,'charge');
  assert.equal(cueKind(item(10,583,'C06'),'common'),'accel');
});

class Param{
  events=[];value=0;
  cancelScheduledValues(...x){this.events.push(['cancel',...x]);}
  setValueAtTime(...x){this.events.push(['set',...x]);}
  linearRampToValueAtTime(...x){this.events.push(['linear',...x]);}
  exponentialRampToValueAtTime(...x){this.events.push(['expo',...x]);}
  setTargetAtTime(...x){this.events.push(['target',...x]);}
}
class AudioMock extends EventTarget{
  state='running';currentTime=1;sampleRate=100;destination={};osc=[];gains=[];
  node(){return {connect(){},disconnect(){},start(){},stop(){}};}
  createGain(){const n={...this.node(),gain:new Param()};this.gains.push(n);return n;}
  createOscillator(){const n={...this.node(),frequency:new Param()};this.osc.push(n);return n;}
  createBiquadFilter(){return {...this.node(),frequency:new Param(),Q:new Param()};}
  createBuffer(c,n){return {getChannelData:()=>new Float32Array(n)};}
  createBufferSource(){return this.node();}
  suspend(){this.state='suspended';return Promise.resolve();}
  close(){return Promise.resolve();}
}
test('local quiet distinct tones on existing graph only; immutable token, paused, hidden and muted gates',async()=>{
  const doc=new EventTarget();doc.hidden=false;
  let built=0;const ctx=new AudioMock();
  const mixer=createAG07Audio(()=>{built++;return ctx;},{document:doc});
  const cue=(type,token)=>({active:true,cue:{kind:'augment',type,token},rivals:[]});
  mixer.update(cue('accel',0));assert.equal(built,0);
  assert.equal(await mixer.enable(),true);
  const osc=ctx.osc.at(-1), g=ctx.gains.at(-1).gain;
  const start=ctx.osc.length;let n=0;
  for(const [type,pattern] of Object.entries({accel:[540,734],grip:[720,554],charge:[505,677],legendary:[440,659]})){
    mixer.update(cue(type,++n));
    assert.deepEqual(osc.frequency.events.slice(-2).map(x=>x[1]),pattern);
    assert.ok(Math.max(...g.events.filter(x=>x[0]==='linear').map(x=>x[1]))<.07);
  }
  assert.equal(ctx.osc.length,start);assert.equal(built,1);
  const before=()=>osc.frequency.events.length;
  const count=before();mixer.update(cue('legendary',n));assert.equal(before(),count);
  mixer.update({...cue('accel',++n),active:false});assert.equal(before(),count);
  doc.hidden=true;doc.dispatchEvent(new Event('visibilitychange'));
  mixer.update(cue('grip',++n));assert.equal(before(),count);
  doc.hidden=false;doc.dispatchEvent(new Event('visibilitychange'));
  mixer.update(cue('grip',n));assert.equal(before(),count);
  mixer.mute(true);mixer.update(cue('charge',++n));assert.equal(before(),count);
  mixer.dispose();
});
