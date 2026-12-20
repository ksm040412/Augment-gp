// Nightly trial only. These are recognition gates, not L05 eligibility or physics.
// Harbor's turn-in and drive-out come from the shipped Harbor hairpin survey and
// return-bend collision study (data/tracks.json; tools/rear-contact-study.mjs).
import { isCatalog30Track,isStage4Harbor } from './track.js';
import { surveyedTurns } from './evolution-course-gates.js';
import { wheelOnCourseCurb } from './evolution-curb.js';
import { forwardSpeed,speedOf } from './car.js';
const NONE=Object.freeze([]);
const HARBOR=Object.freeze([
  Object.freeze({id:'main-hairpin',entry:900,exit:1100}),
  Object.freeze({id:'return-bend',entry:2100,exit:2290}),
]);
const gatesByCourse=Object.entries(surveyedTurns).map(([id,turns])=>
 [id,Object.freeze(turns.map(([id,entry,exit])=>Object.freeze({id,entry,exit})))]);
const cache=new WeakMap();
export function evolutionCorners(track){
  if(!track||typeof track!=='object')return NONE;
  let gates=cache.get(track);
  if(!gates){
    gates=isStage4Harbor(track)?HARBOR:gatesByCourse.find(([id])=>isCatalog30Track(track,id))?.[1]??NONE;
    cache.set(track,gates);
  }
  return gates;
}
const crosses=(start,end,line)=>start<line&&line<=end;
const official=(race,id)=>race.overtakes?.tick===race.tick&&race.overtakes.prev.find(r=>r?.id===id);
// Deliberately conservative in the trial. Crawling/stopping to let a car catch up
// is not defending. Never modifies the car's speed or the ordinary R06 10m rule.
const MIN_DEFENCE_SPEED=12; // m/s; 43.2 km/h; applies to defender and challenger
// Precision trial uses only the actual service-brake cluster demonstrated by
// both Harbor baseline seeds; the return bend had no >=100km/h sample.
const PRECISION=Object.freeze([Object.freeze({id:'main-hairpin',entry:780,brakeEnd:900,exit:1100})]);
export const precisionCorners=track=>isStage4Harbor(track)?PRECISION:NONE;
export function observeCornerPassage(st,car,race,row,standingsFn,{defence=true,precision=false,curb=false,allowIncidental=false}={}){
  const gates=precision?precisionCorners(race.track):evolutionCorners(race.track);
  if(!gates.length||st.cornerTick===race.tick)return null;
  const s=car.session,m=row?.motion;
  const continuous=st.cornerTick===race.tick-1&&Math.abs((st.lastS??NaN)-row?.s)<1e-4;
  st.cornerTick=race.tick; st.lastS=s.s;
  // One ingress per real corner per lap: cutting back over a gate cannot retry it.
  if(st.lap!==s.lap){st.lap=s.lap;st.entries=new Set();st.active=null;}
  if(!continuous)st.active=null;
  const proof=official(race,car.id),ds=m?.s-row?.s;
  if(!proof||!m?.moved||forwardSpeed(s.car)<=0||!row.started||!s.started||s.lap!==row.lap||
     row.ghost||car.ghost||row.spinning||car.spin.active||row.recoveries!==s.recoveries||
     (!allowIncidental&&(row.contacts!==car.contact.count||row.hadContact||car.contact.active.length||m.touched))||m.wall||
     row.surface!=='asphalt'||m.surface!=='asphalt'||s.surface!=='asphalt'||s.pushAhead>0||
     !(ds>0&&Math.abs(ds-proof.motion)<1e-5&&Math.abs(m.s-s.s)<1e-5&&
       Math.abs(proof.progress-(s.lap*race.track.length+s.s))<1e-4)){
    st.active=null;return null;
  }
  const pusherProof=id=>{const b=race.byId[id],p=official(race,id);
    return p&&b&&p.lap===s.lap&&p.motion>0&&b.session.surface==='asphalt'&&!b.contact.active.length&&
      forwardSpeed(b.session.car)>=MIN_DEFENCE_SPEED?p:null;};
  // A continuously tailing opponent is one engagement even across a second
  // designated turn. Rearm only on a genuine forward separation >12m (never
  // because of a one-tick rank swap/contact/missing telemetry).
  if(defence&&st.engaged?.size)for(const id of st.engaged){
    const p=pusherProof(id);
    if(p&&proof.progress-p.progress>12)st.engaged.delete(id);
  }
  const a=st.active;
  if(a){
    if(curb&&!a.curb)a.curb=wheelOnCourseCurb(race.track,s);
    if(precision&&row.s<a.zone.brakeEnd&&m.serviceBrake>0){
      const fraction=Math.min(1,(a.zone.brakeEnd-row.s)/ds);
      a.brakeLoss+=m.serviceBrake*fraction;
      const actual=Math.max(0,a.entrySpeed-speedOf(s.car));
      // Both actual net loss and genuine service-brake work; repeatedly adding
      // small brake/re-acceleration cycles, grass drag or an impact cannot qualify.
      if(Math.min(a.brakeLoss,actual)>=100/3.6)a.precise=true;
    }
    if(a.opponentId){
      const p=pusherProof(a.opponentId);
      if(!p||proof.progress<=p.progress||forwardSpeed(s.car)<MIN_DEFENCE_SPEED||
         standingsFn().find(r=>r.id===car.id)?.position>a.rank)a.opponentId=null;
    }
    if(!crosses(row.s,m.s,a.zone.exit))return null;
    st.active=null;
    const defended=!!a.opponentId&&standingsFn().find(r=>r.id===car.id)?.position<=a.rank;
    if(defended)(st.engaged??=new Set()).add(a.opponentId);
    return {cornerId:a.zone.id,lap:s.lap+1,defended,opponentId:defended?a.opponentId:null,...(precision?{precise:a.precise===true}:{}),...(curb?{curb:a.curb===true}:{})};
  }
  const gate=gates.find(z=>crosses(row.s,m.s,z.entry));
  if(!gate||st.entries.has(gate.id))return null;
  st.entries.add(gate.id);
  const next=st.active={zone:gate,opponentId:null,rank:null};
  if(curb)next.curb=wheelOnCourseCurb(race.track,s);
  if(precision){
    const afterEntry=(m.s-gate.entry)/ds,loss=Math.max(0,m.serviceBrake??0)*afterEntry;
    const after=speedOf(s.car);
    next.entrySpeed=after+afterEntry*((m.evolutionBeforeSpeed??after)-after);next.brakeLoss=loss;next.precise=false;
  }
  if(defence&&forwardSpeed(s.car)>=MIN_DEFENCE_SPEED){
    const standings=standingsFn(),i=standings.findIndex(r=>r.id===car.id);
    const id=i>=0?standings[i+1]?.id:null,p=id&&pusherProof(id);
    if(p&&!st.engaged?.has(id)&&proof.progress>p.progress&&proof.progress-p.progress<=12){
      next.opponentId=id;next.rank=i+1;
    }
  }
  return null;
}
