// Optional race steward. A separate ledger observes committed collision events;
// it never changes a vehicle, input, AI decision, or physical finish time.
import { CONTACT } from './contact.js';
import { deltaS } from './track.js';

export const REVIEW_TRIAL = Object.freeze({
  minClosing: 9, minSpeed: 24, lookTime:1.4, reactionTime:.28,
  evidenceTicks:12, strongTicks:18, strongClosing:18, chainTicks:12, suddenTicks:42,
  finishReview:false, separationTicks:120, repeatTicks:3600, firstSeconds:1, chargeSeconds:2, maxSeconds:6,
});
const active = new WeakMap();
// The optional repair decision uses the identical review geometry/evidence,
// but never files a time penalty (even a zero-second warning) in the real ledger.
const repairObservers = new WeakMap();
const newLedger = config => ({config, threats:new Map(), bendThreats:new Map(), lastHit:new Map(), byCar:new Map()});
const REPAIR_REVIEW = Object.freeze({...REVIEW_TRIAL,finishReview:true});
const pairKey=(rear,lead)=>rear+':'+lead;
const eligible=c=>!c.finished&&!c.ghost&&!c.spin.active&&c.session.started&&c.session.surface==='asphalt';

export function enableSportingReview(race, options=REVIEW_TRIAL){
  if(!race||!race.contacts||race.tick!==0||active.has(race))return false;
  const config={...REVIEW_TRIAL,...options};
  if(![config.firstSeconds,config.chargeSeconds].every(x=>Number.isFinite(x)&&x>=0&&x<=config.maxSeconds))
    throw new RangeError('Invalid experimental sporting time');
  active.set(race,newLedger(config));
  return true;
}
export function sportingReviewOf(race,carId){
  const row=active.get(race)?.byCar.get(carId);
  return row?Object.freeze({seconds:row.seconds,decisions:Object.freeze([...row.decisions])}):null;
}
function geometry(r,b){
  const dx=b.x-r.x,dy=b.y-r.y;
  return {forward:dx*r.hx+dy*r.hy,lateral:Math.abs(-dx*r.hy+dy*r.hx),alignment:r.hx*b.hx+r.hy*b.hy,
    closing:(r.vx-b.vx)*r.hx+(r.vy-b.vy)*r.hy};
}
function pairGeometry(track,r,b){
  if(!r.ok||!b.ok||r.lap!==b.lap)return null;
  const sample=geometry(r,b),ds=deltaS(track,r.s,b.s);
  if(ds<=0||ds>65||sample.forward<3.5||sample.forward>65||sample.lateral>1.12||sample.alignment<.93)return null;
  return sample;
}

function approach(g,r,b,tick,q,last){
    const space=g.forward-CONTACT.length;
    const sudden = b.brake>=.75&&g.closing<5&&space<16 ? tick+q.suddenTicks : (last?.sudden??0);
    const pressing=r.throttle>=.65&&r.brake<=.02;
    const risk=!r.touching&&!b.touching&&r.speed>=q.minSpeed&&b.speed>3&&g.closing>=6&&space>=-.6&&space/g.closing<=q.lookTime;
    if(!risk&&sudden<=tick)return null;
    const uninterrupted=risk&&sudden<=tick;
    const priorBrake=last?.braking;
    const braking=uninterrupted&&r.brake>.02 ? {
      ticks:(priorBrake?.ticks??0)+1, speed:priorBrake?.speed??r.speed, closing:priorBrake?.closing??g.closing,
    } : null;
    // Require observed mitigation, not a pedal edge: sustained braking reduced
    // both rear speed and closing speed, and took the approach out of the severe band.
    const mitigated=braking&&braking.ticks>=12&&braking.speed-r.speed>=5&&
      braking.closing-g.closing>=5&&g.closing<=.70*braking.closing&&g.closing<q.strongClosing;
    // Lift-off/brief brake cannot erase earlier evidence while the same physical
    // approach persists, but neither can count as risky acceleration on its own.
    const count=uninterrupted&&!mitigated?(last?.count??0)+Number(pressing):0;
    const adequate=count>0&&(last?.count>0&&last.adequate||
      (pressing&&space>g.closing*q.reactionTime+(g.closing**2)/(2*r.decel*.85)+1));
    return {count,adequate,sudden,braking};
}

export function observeSportingStep(race,tick,frames,augment,locked){
  return observe(race,tick,frames,augment,locked,active.get(race));
}
export function observeRepairFault(race,tick,frames,augment,locked,realWitness){
  // Both consumers may reuse the same witness when the actual review is exactly
  // the same. Never replace or turn on the actual review for recovery.
  if(realWitness && Object.keys(REPAIR_REVIEW).every(k=>realWitness.st.config[k]===REPAIR_REVIEW[k])) return realWitness;
  let st=repairObservers.get(race);
  if(!st){st=newLedger(REPAIR_REVIEW); repairObservers.set(race,st);}
  return observe(race,tick,frames,augment,locked,st);
}
function observe(race,tick,frames,augment,locked,st){
  if(!st||locked)return null;
  const {config:q}=st;
  const cars=race.cars.map((e,i)=>{
    const s=e.session,v=s.car;
    const f=frames[i]?.kind==='hold'?s.held:frames[i];
    const hx=Math.cos(v.heading),hy=Math.sin(v.heading);
    const finishSector=q.finishReview===true&&s.lap===race.laps-1&&s.lastCp>=race.track.checkpoints.length-2&&
      s.s>=race.track.checkpoints.at(-2);
    return {finishSector,offset:s.lateral,
      tangentDot:finishSector?hx*race.track.tx[s.index]+hy*race.track.ty[s.index]:0,
      along:finishSector?v.vx*race.track.tx[s.index]+v.vy*race.track.ty[s.index]:0,
      id:e.id,x:v.x,y:v.y,hx,hy,vx:v.vx,vy:v.vy,s:s.s,lap:s.lap,
      speed:v.vx*hx+v.vy*hy,brake:f?.brake??0,throttle:f?.throttle??0,
      decel:(augment?.rows[i]?.params??s.params).brakeDecel,lastContact:e.contact.last?.tick,
      touching:e.contact.active.length>0,ok:eligible(e)&&!f?.recover};
  });
  const proof=new Map(), next=new Map(),finishProof=new Map(),nextBend=new Map();
  for(const r of cars)for(const b of cars){
    if(r===b)continue;
    const g=pairGeometry(race.track,r,b); if(!g&&!r.finishSector)continue;
    const key=pairKey(r.id,b.id), last=st.threats.get(key);
    if(g){
      const p=approach(g,r,b,tick,q,last);
      if(p){next.set(key,p);if(p.count>=q.evidenceTicks&&p.adequate)proof.set(key,{...g,count:p.count});}
    }
    if(!r.finishSector||!b.finishSector||!r.ok||!b.ok||r.tangentDot<.96||b.tangentDot<.96||
      Math.abs(r.offset-b.offset)>1.05)continue;
    const ds=deltaS(race.track,r.s,b.s);
    if(ds<3.5||ds>65)continue;
    // Do not throw away the old reviewer or mix its evidence with this one.
    const prior=st.bendThreats.get(key), bend={forward:ds,closing:r.along-b.along};
    const p=approach(bend,r,b,tick,q,prior);
    if(!p)continue;
    p.leadBrake=b.brake>.5||prior?.leadBrake===true;
    nextBend.set(key,p);
    // ARC distance just establishes an earlier genuine braking opportunity. The
    // actual impact must still be strictly rear-aligned, not a side/late cut-in.
    if(g&&!p.leadBrake&&p.count>=q.strongTicks&&p.adequate&&g.closing>=q.strongClosing)
      finishProof.set(key,{...g,count:p.count});
  }
  st.threats=next;st.bendThreats=nextBend;
  return {st,cars:new Map(cars.map(c=>[c.id,c])),proof,finishProof,offset:race.contact.log.length};
}

// Returns only cars with strong evidence for the current, non-chain incident.
// The independent observer retains only the history used for deduplication;
// it cannot create official decisions or accumulate seconds.
export function settleSportingStep(race,tick,witness,observeOnly=false){
  if(!witness)return null;
  let severe=null;
  const {st,cars,proof,finishProof,offset}=witness, q=st.config;
  const starts=race.contact.log.slice(offset).filter(e=>e.type==='start'&&e.tick===tick);
  for(const h of starts){
    if(h.soft||!(h.impulse>0))continue;
    const a=cars.get(h.a),b=cars.get(h.b);
    if(!a||!b)continue;
    const measured=h.impulse*2/(1+CONTACT.restitution);
    const legacy=eligible(race.byId[a.id])&&eligible(race.byId[b.id]);
    // A new spin CAUSED by the measured impact cannot erase a previously
    // witnessed severe approach. A pre-existing spin cannot earn finishProof.
    const evidence=(key)=>(measured>=q.strongClosing?finishProof.get(key):null)||(legacy?proof.get(key):null);
    const ab=evidence(pairKey(a.id,b.id)),ba=evidence(pairKey(b.id,a.id));
    if(!!ab===!!ba)continue;
    const rear=ab?a:b,lead=ab?b:a,g=ab||ba;
    if(g.closing<q.minClosing||measured<q.minClosing||Math.abs(h.nx*rear.hx+h.ny*rear.hy)<.88)continue;
    if(starts.some(x=>x!==h&&[x.a,x.b].some(id=>id===a.id||id===b.id))
      ||[rear,lead].some(c=>Number.isFinite(c.lastContact)&&tick-c.lastContact<=q.chainTicks))continue;
    const prior=st.lastHit.get(rear.id);
    if(prior!==undefined&&tick-prior<q.separationTicks)continue;
    const row=st.byCar.get(rear.id)??{seconds:0,decisions:[]};
    const repeated=prior!==undefined&&tick-prior<=q.repeatTicks;
    const strong=g.count>=q.strongTicks&&g.closing>=q.strongClosing&&measured>=q.strongClosing;
    if(strong){(severe??=new Set()).add(rear.id);}
    if(observeOnly){st.lastHit.set(rear.id,tick);continue;}
    const seconds=Math.min(repeated?q.chargeSeconds:strong?q.firstSeconds:0,q.maxSeconds-row.seconds);
    row.seconds+=seconds;
    row.decisions.push(Object.freeze({tick,opponentId:lead.id,seconds,
      warningTicks:g.count,closingMps:Math.round(measured*10)/10,
      reason:repeated?'repeated-avoidable-rear-impact':strong?'evidenced-severe-rear-impact':'avoidable-rear-impact-warning'}));
    st.byCar.set(rear.id,row);
    st.lastHit.set(rear.id,tick);
  }
  return severe;
}
