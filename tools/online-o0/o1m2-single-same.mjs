// 싱글플레이 결과가 이전과 완전히 같은지 비교한다. 같은 시드·같은 선택으로 8대 경기를 끝까지 돌리고 매 계산의 상태를 묶어 해시로 만든다.
// 사용: node tools/online-o0/o1m2-single-same.mjs <비교할 저장소 폴더> [시드들] [랩 수 7|4] [규칙 2]   (예: git worktree 로 꺼낸 이전 main)
import {createHash} from 'node:crypto';
import {fileURLToPath,pathToFileURL} from 'node:url';
import {resolve} from 'node:path';
const here=fileURLToPath(new URL('../../',import.meta.url));
// rules2: 규칙이 바뀐 뒤에도 옛 저장이 쓰는 규칙 2 경로가 이전 main의 정식 규칙과 같은지 본다
export async function singleTrace(root,{seed,pick,round=1,laps,rules2=false}){
  const at=p=>import(pathToFileURL(resolve(root,p)).href);
  const [{buildTrack},loop,{enableSynergies,synergyRaceView},options,setup,launchApi,{createAiDriver},aug,fb,{getRaceResult},dmg,rec,opp,{readFileSync}]=await Promise.all([
    at('js/sim/track.js'),at('js/sim/race-loop.js'),at('js/sim/synergy-runtime.js'),at('js/ui/ag07-race-options.js'),at('js/ui/race-setup.js'),at('js/ui/ag07-launch.js'),
    at('js/sim/ai.js'),at('js/sim/augment.js'),at('js/sim/augment-feedback.js'),at('js/sim/race-results.js'),at('js/sim/damage.js'),at('js/sim/damage-recovery.js'),at('js/sim/opponent-augments.js'),import('node:fs')]);
  const track=buildTrack(JSON.parse(readFileSync(resolve(root,'data/tracks.json'),'utf8')).tracks['harbor-ring']);
  const launch=launchApi.ag07LaunchPlan(new URLSearchParams({launchSeed:String(seed)}),null),styles=setup.raceStyles();
  const d=loop.createRaceLoop(track,{seed,...(laps?{laps}:{}),paces:setup.racePaces({round,difficulty:'normal'}),styles,lights:launch.lights,selectAugments:true,selectOpponentAugments:true,
    selectionSeed:setup.raceCardSeed(seed,round,launch.seed),catalog30:true,legendaryTrial:'candidate',legendaryOverrides:rules2&&options.AG07_RULES2_LEGENDARY||options.ag07LegendaryOverrides(new URLSearchParams(),'candidate','integrated'),
    evolution:true,extendedEvolution:true,enableSynergy:enableSynergies,startReaction:{seed,difficulty:'normal'},jumpStart:true});
  const race=d.race,me=race.byId['car-0'],hash=createHash('sha256');
  if(seed%2){fb.enableAugmentFeedback(race,'car-0');dmg.enableDamage(race,dmg.damageTrialOptions('guard'));rec.enableDamageRecovery(race,{mode:'both',trackLength:track.length,balance:{autoAmount:5}});}
  const ai=createAiDriver('car-0',track,{pace:1}); // 사람 자리는 기본 AI가 몬다
  const {setDriver,stepRace}=await at('js/sim/race.js');setDriver(race,'car-0',ai,{log:false});
  let n=0;
  const choose=()=>{while(d.selection.held){
    const v=d.selection.snapshot();if(v.error)throw Error(v.error);
    if((n+pick)%3===0&&v.remainingRerolls){d.selection.reroll({offerId:v.offer.id,index:n%3,expectedCardId:v.offer.candidates[n%3]});}
    const w=d.selection.snapshot(),want=w.offer.candidates.find(id=>id==='L03')??w.offer.candidates[(n+pick)%3];n++;
    const x=d.selection.confirm({offerId:w.offer.id,cardId:want,...(w.actionToken?{actionToken:w.actionToken}:{})});if(!x.ok)throw Error(x.error);
    hash.update(JSON.stringify(x.receipt.gridPlan)+want);
  }};
  choose();
  const buffer=new Float64Array(8*8);
  while(race.finishOrder.length<8&&race.tick<60000){
    const lap=me.session.lap;stepRace(race);
    race.cars.forEach((c,i)=>{const s=c.session,k=s.car;buffer.set([k.x,k.y,k.heading,k.vx,k.vy,k.steer,s.lap,s.dist],i*8);});
    hash.update(new Uint8Array(buffer.buffer));
    if(race.tick%30===0)hash.update(JSON.stringify([race.cars.map(c=>[c.id,aug.augmentationView(race,c.id),synergyRaceView(race,c.id)]),fb.augmentFeedbackView(race,'car-0')]));
    if(d.selection.afterRaceStep(lap)===false)choose();
  }
  const result=getRaceResult(race);hash.update(JSON.stringify([result,opp.opponentAugmentReport(race)],(k,v)=>k==='raceId'||k==='offerId'?undefined:v));
  return {hash:hash.digest('hex'),ticks:race.tick,cards:result.entries.find(e=>e.carId==='car-0').augments,finish:race.finishOrder.join(' ')};
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const before=resolve(process.argv[2]),seeds=(process.argv[3]??'1,2,3,7,12,73,100,2024').split(',').map(Number),laps=process.argv[4]&&process.argv[4]!=='10'?Number(process.argv[4]):undefined,rules2=process.argv[5]==='2';let bad=0;const seen=new Set();
  for(const seed of seeds)for(const pick of [0,1]){
    const a=await singleTrace(before,{seed,pick,laps,rules2}),b=await singleTrace(here,{seed,pick,laps,rules2}),same=JSON.stringify(a)===JSON.stringify(b);
    if(!same)bad++;b.cards.forEach(id=>seen.add(id));
    console.log(same?'같음':'다름',seed,pick,b.ticks,b.cards.join(','),b.hash.slice(0,12));
  }
  console.log('내 카드로 써 본 종류',[...seen].sort().join(' '));
  console.log(bad?bad+'건 다름':'모두 같음');process.exitCode=bad?1:0;
}
