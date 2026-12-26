// 규칙이 바뀌기 전 코드로 만든 '진짜 옛 랩 저장'과 그 경기의 끝 결과. 새 코드가 옛 값으로 이어 가는지 본다(개발용).
// 만들기: node tools/rules-save-fixture.mjs <옛 저장소 폴더> <출력.json> [찾아볼 시드 수] [랩 수 10,7,4] [첫 시드]
// 검사: tests/synergy-rules-3.test.mjs 가 같은 함수로 이어 달린다.
import {pathToFileURL,fileURLToPath} from 'node:url';
import {resolve} from 'node:path';
import {createHash} from 'node:crypto';
import {writeFileSync} from 'node:fs';
import {gzipSync} from 'node:zlib';
export const TUNED=['L07','L03','L08','R03','C06','C09'];
export async function rulesRig(root,rules){
  const at=p=>import(pathToFileURL(resolve(root,p)).href);
  const [{courseTrack},{createRaceLoop},{enableSynergies,synergyRaceView},{createAiDriver},{sessionView},contact,race,aug,dmg,rec,{createRaceFinish},{opponentAugmentReport}]=await Promise.all([
    'tools/find-synergy-seeds.mjs','js/sim/race-loop.js','js/sim/synergy-runtime.js','js/sim/ai.js','js/sim/session.js','js/sim/contact.js','js/sim/race.js','js/sim/augment.js',
    'js/sim/damage.js','js/sim/damage-recovery.js','js/sim/race-results.js','js/sim/opponent-augments.js'].map(at));
  const track=courseTrack('harbor-ring');
  function make(seed,laps){
    const saves={},d=createRaceLoop(track,{seed:59371,selectionSeed:seed,laps,selectAugments:true,selectOpponentAugments:true,catalog30:true,legendaryTrial:'candidate',legendaryOverrides:rules,
      evolution:true,extendedEvolution:true,enableSynergy:enableSynergies,startReaction:{seed:59,difficulty:'normal'},jumpStart:true});
    dmg.enableDamage(d.race,dmg.damageTrialOptions('guard'));rec.enableDamageRecovery(d.race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});
    let at=0;d.frame(0,true);
    const control=d.enableLapCheckpoints({onCheckpoint:(p,why)=>{saves[p.lap+':'+why]=p;},onError(e){throw e;}});
    return {d,control,saves,step(input){d.setInput(input);const t=d.race.tick;for(let i=0;i<3&&d.race.tick===t;i++)d.frame(at+=1000/60,true);if(d.race.tick!==t+1)throw Error('한 계산이 아님');}};
  }
  const pick=d=>{const s=d.selection.snapshot(),o=s.offer;if(!o)throw Error(s.error);
    const id=TUNED.find(x=>o.candidates.includes(x))??o.candidates[0];if(!d.confirmSelection({offerId:o.id,cardId:id,actionToken:s.actionToken}).ok)throw Error('장착 실패 '+id);};
  // 버튼처럼 굵은 입력을 8계산마다 바꾼다(저장 크기를 줄이려고). 상태만 보므로 이어 달려도 같은 입력이 나온다.
  function run(x,until=()=>false){
    const {d}=x,r=d.race,me=r.byId[d.carId],ai=createAiDriver(d.carId,track,{pace:1});let held=null;
    while(!me.finished&&r.tick<60000&&!until(x)){
      if(d.selection.held){pick(d);continue;}
      if(!held||r.tick%8===0){
        const f=ai.peek({carId:me.id,tick:r.tick+1,state:sessionView(me.session),lead:contact.carAhead(r,me),traffic:contact.nearbyTraffic(r,me)});
        held={steer:Math.round(f.steer*8)/8,throttle:r.tick<=race.goTickOf(r.lights)+16?0:+(f.throttle>.3),brake:Math.round(f.brake*4)/4};
      }
      x.step(held);
    }
    return x;
  }
  const evolved=r=>r.cars.flatMap(c=>{const v=aug.augmentationView(r,c.id);return [...v.cards.map(e=>e.evolution),...(v.finishedEvolutions??[])].filter(e=>e&&(e.evolvedTick??null)!==null).map(e=>e.id);});
  function finish(x){
    const {race:r}=x.d,end=createRaceFinish(r);for(let i=0;i<4000&&end.snapshot().phase==='settling';i++)end.advance();
    const text=JSON.stringify([race.raceView(r),r.cars.map(c=>[c.id,aug.augmentationView(r,c.id),synergyRaceView(r,c.id)]),end.snapshot(),opponentAugmentReport(r)],(k,v)=>k==='raceId'||k==='offerId'?undefined:v);
    return {tick:r.tick,hash:createHash('sha256').update(text).digest('hex'),evolved:evolved(r)};
  }
  return {make,run,finish,held:d=>d.selection.snapshot().owned};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const [,,root,out,tries='60',which='10,7,4',from='1']=process.argv,rig=await rulesRig(root,Object.freeze({l04:'c',l08:'17',l03:'2'})),rows=[];
  for(const laps of which.split(',').map(Number)){
    // 바뀌는 카드를 가장 많이 가진 시드. 앞에서부터 정해진 수만 달려 본다.
    let best=null;
    for(let seed=+from;seed<=+tries;seed++){
      const x=rig.run(rig.make(seed,laps)),mine=rig.held(x.d).filter(id=>TUNED.includes(id)),payload=x.saves[(laps-1)+':lap']??x.saves[(laps-1)+':equip'];
      if(!payload||!x.d.race.byId[x.d.carId].finished)continue;
      const e=rig.finish(x),score=mine.length*2+(e.evolved.includes('R03')?3:0);
      if(!best||score>best.score)best={score,seed,mine,payload,end:e};
    }
    // 끝 결과는 옛 코드에서도 저장을 열어 이어 달린 값으로 적는다(입력을 바꾸는 8계산 박자가 이어하기에서 새로 시작하므로)
    const y=rig.make(best.seed,laps);await y.control.restore(JSON.parse(JSON.stringify(best.payload)),{yieldTask:async()=>{}});best.end=rig.finish(rig.run(y));
    console.log(laps,best.seed,best.mine.join(),best.end.evolved.join(),best.payload.rows.length);
    rows.push({laps,seed:best.seed,payload:gzipSync(JSON.stringify(best.payload)).toString('base64'),end:best.end});
  }
  writeFileSync(out,JSON.stringify({note:'v0.2.91 main 4e25d1e 코드가 만든 규칙 2 랩 저장과 끝 결과. 고치지 않는다',rows},null,1)+'\n');
}
