// 단계표 수업을 처음부터 끝까지 운전하는 검사용 운전자. 입력 값만 만든다 (키보드로 낼 수 있는 가속·제동과 조향).
// k: 1 = 공식 AI 기준 속도, 0.6 = 처음 하는 사람을 흉내 낸 느린 운전 (제안)
import {GATES,LINK} from '../../js/ui/academy-lesson-1.js';
import {deltaS} from '../../js/sim/track.js';
import {stagedRig} from './academy-rig.mjs';
export function stageDriver(r,n,k){
  const race=()=>r.drive.race,S=()=>r.drive.session,v=()=>r.drive.view().forward,line=o=>r.line(k,o)();
  const cap=(o,want)=>({...line(o),throttle:v()<want?1:0,brake:v()>want+4?.6:0});
  const calm=25*(.8+k*.4),coast=at=>()=>({...line(null),throttle:0,brake:S().s>at?1:0});
  const go=()=>r.drive.raceInfo().lights.phase==='go';
  function brakeTest(){let hit=0;return ()=>{if(!hit&&v()>=57)hit=1;if(hit===1&&v()<22)hit=2;return hit===2?line(null):{...r.line(1)(),throttle:hit?0:1,brake:hit?1:0};};}
  const table={
    1:[()=>({throttle:1}),()=>cap(GATES.find(g=>g.s>S().s)?.l??0,calm),coast(578),coast(548),
      ()=>{const s=S().s,g=LINK.gates.find(g=>g.s>s);return s>415?{...line(3.5),throttle:0,brake:1}:cap(g?.l??3.5,calm+4);}],
    2:[0,1,2].map(()=>{let since=0;return ()=>({throttle:go()&&++since>14?1:0});}),
    3:[0,1,2].map(()=>()=>line(null)),
    4:[()=>{const c=race().byId['car-1'].session,want=Math.hypot(c.car.vx,c.car.vy)+(deltaS(race().track,S().s,c.s)-24.9)*.4;return {...line(null),throttle:v()<want?1:0,brake:v()>want+4?.5:0};},
      ()=>({...r.line(1,-4)(),throttle:1,brake:0}),()=>r.line(1,S().s<2060?4:null)(),
      ()=>{const a=r.line(.5,-5)();return race().blueFlags?.get('car-0')?{...a,throttle:0,brake:0}:a;}],
    5:[brakeTest(),null,null,null,brakeTest(),null],
    6:[null,()=>line(null),()=>r.line(1)(),()=>{const a=line(null),s=S().s;return s<760||s<1960&&s>1600?{...a,throttle:1,brake:0}:a;},()=>r.line(1)()],
    7:[()=>line(null),null,()=>line(null),()=>line(null),()=>line(null),()=>line(null)],
    8:[()=>go()?r.line(k*.6,4)():{}],
  };
  return table[n];
}
// 주행이 아닌 단계: 화면에서 고르는 일. 고른 것이 있으면 true
export function stageAct(r,n){
  const sel=r.drive.selection,o=sel?.snapshot().offer;
  if(n===7&&r.phase===1)return r.choose('frontWing');
  if(n===7&&r.phase===3&&o){sel.emergencyRepair({offerId:o.id});r.lesson.update();return true;}
  if(n===5&&r.phase===1)return r.choose('legendary');
  if(n===5&&r.phase===2){sel.reroll({offerId:o.id,index:0,expectedCardId:o.candidates[0]});r.lesson.update();return true;}
  if(n===5&&r.phase===3){r.drive.confirmSelection({offerId:o.id,cardId:'C04'});r.lesson.update();return true;}
  if(n===5&&r.phase===5){for(const page of ['home','owned','home',null]){r.lesson.showPage(page);r.lesson.update();}return true;}
  if(n===6&&r.phase===0)return r.choose('speed');
  if(n===6&&r.phase===1&&o){r.drive.confirmSelection({offerId:o.id,cardId:'C01'});r.lesson.update();return true;}
  if(n===8&&o){r.drive.confirmSelection({offerId:o.id,cardId:o.candidates[0]});r.lesson.update();return true;}
  return false;
}
// 한 단계를 끝까지. 걸린 시간(초)을 돌려준다 (안내를 읽는 시간은 0)
export function playStage(r,n,k,max=6000){
  const p=r.phase,t0=r.frames,c=stageDriver(r,n,k);r.begin();
  if(stageAct(r,n)&&(r.phase!==p||r.lesson.stopped))return 0;
  for(let i=0;i<max&&r.phase===p&&!r.lesson.stopped;i++){if(r.drive.selection?.held&&stageAct(r,n))continue;r.step(c[p]?.()??{});}
  return (r.frames-t0)/60;
}
export function playLesson(n,k,until=99){
  const r=stagedRig(n),times=[];
  while(!r.lesson.stopped&&r.phase<until&&times.length<14)times.push(playStage(r,n,k));
  return {r,times,total:times.reduce((a,b)=>a+b,0)};
}
