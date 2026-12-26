import test from 'node:test';
import assert from 'node:assert/strict';
import {ACHIEVEMENTS,CAREER_TITLES,ACHIEVEMENT_CARD_IDS as IDS,achievementProgress} from '../js/sim/career-achievements.js';
import {CHAMPIONSHIP_SCHEDULE as TRACKS} from '../js/sim/championship.js';
import {RACE_POINTS as PTS} from '../js/sim/race-results.js';
import {careerView} from '../js/sim/career.js';
import {courseTrack,paramsFor,raceSetup} from '../tools/find-synergy-seeds.mjs';
import {gridOrder} from '../js/sim/race.js';
import {createTrialSelection,openTrialOffer,confirmTrialOffer} from '../js/sim/augment-selection.js';
import {INTEGRATED_FACTORS} from '../js/ui/ag07-race-options.js';

const neutral=['C01','C03','R01','R03'], legs=['L01','L02','R01','C01'];
const make=(runId='demo',round=1,rank=5,opts={})=>({runId,round,trackId:TRACKS[round-1],difficulty:'normal',rank,
  points:PTS[rank-1],elapsedMs:421000,bestLapMs:35400,fastestLap:false,augments:neutral,overtakes:0,
  recordVersion:'test-v1',final:null,branchId:'base',...opts});
const singles=(n,rank=5,opts={})=>Array.from({length:n},(_,i)=>make('run-'+i,1,rank,opts));
function season(runId='run',ranks=Array(10).fill(1),opts={}){
  const rows=ranks.map((rank,i)=>make(runId,i+1,rank,opts));
  if(rows.length===10)rows[9].final={rank:ranks.every(p=>p===1)?1:5,points:rows.reduce((n,e)=>n+e.points,0),
    wins:ranks.filter(r=>r===1).length,podiums:ranks.filter(r=>r<=3).length,rounds:rows.map(r=>({trackId:r.trackId,rank:r.rank}))};
  return rows;
}
const val=(ev,id,earned=[])=>achievementProgress(ev,earned).find(r=>r.id===id);
function boundary(id,before,at,over){
  const b=val(before,id),a=val(at,id),o=val(over,id);
  assert.ok(!b.achieved,id+' should be locked'); assert.ok(b.value<b.target);
  assert.ok(a.achieved,id+' at target'); assert.equal(a.value,a.target);
  assert.ok(o.achieved,id+' after target'); assert.equal(o.value,o.target);
}
test('stable catalog and tier/title identities; no gameplay fields',()=>{
  assert.equal(ACHIEVEMENTS.length,30);assert.deepEqual(ACHIEVEMENTS.map(r=>r.id),Array.from({length:30},(_,i)=>'a'+('0'+(i+1)).slice(-2)));
  assert.equal(new Set(ACHIEVEMENTS.map(a=>a.name)).size,30);
  assert.deepEqual([...new Set(ACHIEVEMENTS.map(a=>a.tier))].sort(),['bronze','gold','platinum','silver']);
  assert.equal(new Set(CAREER_TITLES.map(t=>t.id)).size,CAREER_TITLES.length);assert.ok(CAREER_TITLES.length>=16);
  for(const t of CAREER_TITLES)assert.ok(t.id==='rookie'?t.achievementId===null:ACHIEVEMENTS.find(a=>a.id===t.achievementId)?.title.id===t.id);
  assert.deepEqual(achievementProgress([]).filter(r=>r.achieved),[]);
});
for(const [id,target] of [['a01',1],['a02',10],['a03',50],['a04',100]])test(id+' completion boundary',()=>{
  boundary(id,singles(target-1),singles(target),singles(target+1));
});
for(const [id,level] of [['a05',10],['a06',50]])test(id+' exactly follows existing XP',()=>{
  const all=singles(1200), idx=n=>{
    let low=0,high=all.length;
    while(low<high){const mid=(low+high)>>1;if(careerView(all.slice(0,mid)).progress.level<n)low=mid+1;else high=mid;}
    return low;
  };
  const at=idx(level),over=idx(level+1);
  assert.equal(careerView(all.slice(0,at-1)).progress.level,level-1);assert.equal(careerView(all.slice(0,at)).progress.level,level);
  boundary(id,all.slice(0,at-1),all.slice(0,at),all.slice(0,over));
});
test('a07 podium includes 3rd, not 4th',()=>boundary('a07',singles(2,4),singles(1,3),singles(2,2)));
for(const [id,n] of [['a08',1],['a09',10],['a10',30]])test(id+' wins',()=>boundary(id,singles(n-1,1),singles(n,1),singles(n+1,1)));
for(const [id,n] of [['a11',3],['a12',5]])test(id+' contiguous winning rounds',()=>{
  const seq=season();boundary(id,seq.slice(0,n-1),seq.slice(0,n),seq.slice(0,n+1));
});
test('missing round, loss, branched save and different run interrupt a streak; legacy final proves contiguous receipts only',()=>{
  const s=season();assert.equal(val([s[0],s[2],s[3]],'a11').value,2);
  assert.equal(val(season('loss',[1,1,2,1,1]),'a11').value,2);
  assert.equal(val([...s.slice(0,2),...season('new').slice(0,2)],'a11').value,2);
  assert.equal(val([s[0],{...s[1],branchId:'other'},s[2]],'a11').value,1);
  const legacy=s.map(({branchId,...event})=>event);
  assert.equal(val(legacy.slice(0,5),'a11').value,1);
  assert.equal(val([...legacy.slice(0,3),legacy[9]],'a11').achieved,true);
  assert.equal(val([legacy[0],legacy[2],legacy[9]],'a11').value,1);
  assert.equal(val([...s.slice(0,2),{...s[2],branchId:'other'},s[9]],'a11').value,2);
});
for(const [id,n] of [['a13',10],['a14',100],['a15',500]])test(id+' trusted overtake tally',()=>{
  const ev=v=>[make('x',1,5,{overtakes:v})];
  boundary(id,ev(n-1),ev(n),ev(n+1)); assert.equal(val(ev(null),id).value,0);
});
for(const [id,n] of [['a16',1],['a17',20]])test(id+' true solo fastest only',()=>{
  const seq=m=>singles(m,5,{fastestLap:true});
  boundary(id,seq(n-1),seq(n),seq(n+1));assert.equal(val(singles(25,5,{fastestLap:null}),id).value,0);
});
test('a18 win and fastest lap in the same race only',()=>{
  boundary('a18',[make('x',1,1),make('y',1,2,{fastestLap:true})],singles(1,1,{fastestLap:true}),singles(2,1,{fastestLap:true}));
});
for(const [id,rank] of [['a19',4],['a20',1]])test(id+' unique circuits, not finish or win count',()=>{
  const all=season('run',Array(10).fill(rank));
  boundary(id,[...all.slice(0,9),make('another',1,rank)],all,[...all,make('another',1,rank)]);
});
test('a21 completion, a22 title, a23 dynasty from official finals only',()=>{
  const c=season('one'),d=season('two'),e=season('three'),f=season('four');
  boundary('a21',c.slice(0,9),c,[...c,...d]);boundary('a22',season('lost',Array(10).fill(4)),c,[...c,...d]);
  boundary('a23',[...c,...d],[...c,...d,...e],[...c,...d,...e,...f]);
});
test('a24 ten winning receipts + official final on a single branch',()=>{
  const c=season(); boundary('a24',c.slice(0,9),c,[...c,...season('run-2')]);
  assert.equal(val(c.slice(1),'a24').value,9);
  assert.equal(val(c.map((x,i)=>i===4?{...x,branchId:'fork'}:x),'a24').value,9);
});
function collection(n){
  const pool=IDS.slice(0,n),ev=[];
  for(let i=0;i<n;i+=4){
    const owned=new Set(pool.slice(i,i+4));for(const id of pool){if(owned.size===4)break;owned.add(id);}
    ev.push(make('car-set-'+i,1,5,{augments:[...owned]}));
  }
  return ev;
}
for(const [id,n] of [['a25',10],['a26',25],['a27',32]])test(id+' unique acquired card IDs',()=>{
  const at=collection(n);boundary(id,collection(n-1),at,[...at,make('extra',1,5,{augments:at[0].augments})]);
});
test('actual natural opening offers permit 32 distinct confirmed acquisitions in Harbor and 31 outside (not test grants)',()=>{
  for(const course of ['harbor-ring','aero-field']){
    const track=courseTrack(course),found=new Set();
    for(let seasonSeed=1;seasonSeed<=600;seasonSeed++){
      const {grid,seed}=raceSetup(paramsFor(course,seasonSeed));
      const state=createTrialSelection({raceId:'reach',seed,catalog30:true,legendaryTrial:'candidate',legendaryOverrides:INTEGRATED_FACTORS});
      const req={raceId:'reach',carId:'car-0',lap:1,context:{track,order:gridOrder(grid.order),initialOrder:gridOrder(grid.order),preStart:true}};
      const opened=openTrialOffer(state,req);assert.ok(opened.ok);
      for(const cardId of opened.offer.candidates){
        const confirmed=confirmTrialOffer(opened.state,{...req,offerId:opened.offer.id,cardId});assert.ok(confirmed.ok);
        found.add(confirmed.receipt.cardId);
      }
    }
    const expected=IDS.filter(id=>id!=='L05'||course==='harbor-ring');
    assert.deepEqual([...found].sort(),[...expected].sort());
  }
});
test('a28 counts within one loadout, a29 no legendary must win, a30 only hard champion',()=>{
  const one=make('a',1,5,{augments:['L01','C01','C03','R03']}),two=make('b',1,5,{augments:legs}),three=make('c',1,5,{augments:['L01','L02','L03','C01']});
  boundary('a28',[one,{...one,runId:'x'}],[two],[three]);
  boundary('a29',[{...two,rank:1,points:10},one],singles(1,1),singles(5,1));
  const h=season('hard',Array(10).fill(1),{difficulty:'hard'});
  boundary('a30',season(),h,[...h,...season('hard2',Array(10).fill(1),{difficulty:'hard'})]);
});
test('idempotent repeat, multiple unlocks, preserved awards, immutable input',()=>{
  const ev=make('run',1,1,{fastestLap:true,overtakes:11}),before=JSON.stringify(ev);
  const a=achievementProgress([ev]),b=achievementProgress([ev,structuredClone(ev)]);
  assert.deepEqual(a,b);assert.equal(before,JSON.stringify(ev));assert.ok(a.filter(r=>r.achieved).length>=5);
  assert.equal(val([],'a06',new Set(['a06'])).value,50);
  assert.throws(()=>achievementProgress([ev,{...ev,overtakes:12}]));
});
test('300 simulated seasons / 3,000 receipts: long-career projection and unchanged canonical XP',t=>{
  const all=Array.from({length:300},(_,i)=>season('long-'+i,[1,1,1,2,3,4,5,6,7,8],{difficulty:i%2?'hard':'normal'})).flat();
  const before=careerView(all).progress;
  const started=performance.now(),first=achievementProgress(all),elapsed=performance.now()-started;
  assert.equal(val(all,'a11').achieved,true);assert.equal(val(all,'a12').achieved,false);
  assert.deepEqual(careerView(all).progress,before);
  const awards=first.filter(a=>a.achieved).map(a=>a.id);
  assert.deepEqual(achievementProgress(all,awards),first);
  t.diagnostic('Synthetic 3,000 receipts, projection '+elapsed.toFixed(1)+' ms; JSON receipts '+new TextEncoder().encode(JSON.stringify(all)).length+' bytes. Not device FPS.');
});
