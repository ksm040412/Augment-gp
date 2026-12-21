// Read-only projection of the accepted Career 1 ledger. Never consume a season,
// checkpoint, offer, pending outbox, animation or live simulator as a reward source.
import { careerView } from './career.js?v=awards2';
import { trialCatalog } from './augment-catalog.js';

const deck=trialCatalog(false,true,'candidate',{l04:'c',l08:'17'});
// The definition of a27 is versioned by its ID. Don't enlarge its target when
// the game's card catalogue expands. Later collections get a different ID.
export const ACHIEVEMENT_CARD_IDS=Object.freeze(
  'C01 C02 C03 C04 C05 C06 C07 C09 C12 C16 R01 R02 R03 R04 R05 R06 R07 R08 R19 R21 R22 L01 L02 L03 L04 L05 L06 L07 L08 L09 L12 L13'.split(' '));
const originalCollection=new Set(ACHIEVEMENT_CARD_IDS);
const definitions=[
  ['첫 발걸음','공식 시즌 경기 1회 완주','bronze',1],
  ['루키 탈출','공식 시즌 경기 10회 완주','bronze',10],
  ['베테랑','공식 시즌 경기 50회 완주','silver',50,'베테랑'],
  ['백전노장','공식 시즌 경기 100회 완주','gold',100,'백전노장'],
  ['떠오르는 별','드라이버 레벨 10 달성','silver',10,'떠오르는 별'],
  ['살아있는 전설','드라이버 레벨 50 달성','platinum',50,'살아있는 전설'],
  ['첫 포디움','공식 시즌 경기에서 첫 포디움 달성','bronze',1,'포디움 헌터'],
  ['첫 번째 체커기','공식 시즌 경기에서 첫 우승','bronze',1],
  ['우승 사냥꾼','공식 시즌 경기 누적 10승','silver',10,'우승 사냥꾼'],
  ['지배자','공식 시즌 경기 누적 30승','gold',30,'지배자'],
  ['연승 가도','같은 시즌에서 3경기 연속 우승','gold',3],
  ['무적의 질주','같은 시즌에서 5경기 연속 우승','platinum',5,'무패의 황제'],
  ['추월의 시작','공식 확정 추월 누적 10회','bronze',10],
  ['추월 전문가','공식 확정 추월 누적 100회','silver',100,'추월 전문가'],
  ['추월의 달인','공식 확정 추월 누적 500회','gold',500,'추월의 달인'],
  ['보라색 섹터','공식 시즌 경기 단독 최속 랩 최초 달성','bronze',1],
  ['시간의 지배자','공식 시즌 경기 단독 최속 랩 누적 20회','gold',20,'시간의 지배자'],
  ['완벽한 하루','같은 경기에서 우승과 단독 최속 랩 달성','gold',1],
  ['세계 일주','서로 다른 공식 서킷 10곳에서 완주','silver',10],
  ['서킷 정복자','서로 다른 공식 서킷 10곳에서 우승','platinum',10,'서킷 정복자'],
  ['첫 번째 시즌','공식 시즌 정상 완주','bronze',1],
  ['월드 챔피언','공식 시즌 첫 종합 우승','gold',1,'월드 챔피언'],
  ['왕조의 시작','공식 시즌 종합 우승 3회','platinum',3,'왕조의 주인'],
  ['그랜드 슬램','한 시즌 10경기를 모두 우승하고 공식 결산','platinum',10],
  ['새로운 가능성','서로 다른 공식 증강 10종 장착','bronze',10],
  ['증강 수집가','서로 다른 공식 증강 25종 장착','silver',25,'증강 수집가'],
  ['완성된 도감','1차 공식 도감의 증강 32종을 모두 장착','platinum',32,'도감 완성자'],
  ['전설의 순간','한 경기에서 전설 증강 2장 이상 장착','silver',2],
  ['역경을 넘어','전설 증강을 장착하지 않고 경기 우승','gold',1,'전략가'],
  ['최후의 승자','어려움 난이도에서 공식 시즌 종합 우승','platinum',1,'최후의 승자']
];
const categories=['growth','rank','records','season','strategy'];
export const ACHIEVEMENTS=Object.freeze(definitions.map(([name,description,tier,target,titleName],i)=>{
  const id='a'+String(i+1).padStart(2,'0');
  const title=titleName?Object.freeze({id:'title-'+id,name:titleName}):null;
  return Object.freeze({id,name,description,tier,category:categories[Math.floor(i/6)],target,title});
}));
export const CAREER_TITLES=Object.freeze([
  Object.freeze({id:'rookie',name:'루키',achievementId:null}),
  ...ACHIEVEMENTS.filter(r=>r.title).map(r=>Object.freeze({...r.title,achievementId:r.id}))
]);

// Per regular ten-round season at most 10 distinct lineage witnesses.
// Legacy events have no branchId. A completed official final corroborates
// their round ranks, but a missing receipt is never substituted by that final.
function seasonWinCounts(rows){
  const last=rows[9], finals=last?.final?.rounds;
  let best=0, chain=0, identity=null, bestWins=0;
  const witnessedWins=new Map();
  for(let i=0;i<10;++i){
    const e=rows[i];
    if(!e||e.rank!==1){chain=0;identity=null;continue;}
    // A new run is enough evidence for one win, not enough to join two.
    // Unknown non-final receipts cannot bridge independently saved branches.
    const branch=e.branchId??(finals?.[i].rank===e.rank ? (last.branchId??'') : null);
    if(branch===null){
      best=Math.max(best,1); bestWins=Math.max(bestWins,1); chain=0;identity=null;continue;
    }
    chain=branch===identity?chain+1:1; identity=branch; best=Math.max(best,chain);
    const count=(witnessedWins.get(branch)??0)+1;witnessedWins.set(branch,count);
    bestWins=Math.max(bestWins,count);
  }
  return {streak:best,wins:bestWins===10&&(!finals||last.final.wins!==10)?9:bestWins};
}

// O(number of settled receipts), no per-physics-tick work. The canonical career
// validator rejects conflicting duplicates and validates final-rank consistency.
export function achievementProgress(events=[],earnedIds=[]){
  const {stats,progress,seasons}=careerView(events);
  const runs=new Map(), tracks=new Set(), wonTracks=new Set(), acquired=new Set();
  let fastest=0,perfect=0,maxLegendary=0,noLegendaryWin=0;
  for(const e of events){
    let rows=runs.get(e.runId);
    if(!rows){rows=new Array(10);runs.set(e.runId,rows);}
    if(rows[e.round-1])continue;
    rows[e.round-1]=e;
    tracks.add(e.trackId);
    if(e.rank===1)wonTracks.add(e.trackId);
    if(e.fastestLap===true){++fastest;if(e.rank===1)++perfect;}
    let legends=0;
    for(const id of e.augments){
      if(originalCollection.has(id))acquired.add(id);
      if(deck[id]?.tier==='legendary')++legends;
    }
    maxLegendary=Math.max(legends,maxLegendary);
    if(e.rank===1&&legends===0&&e.augments.every(id=>deck[id])) ++noLegendaryWin;
  }
  let streak=0,seasonWins=0;
  for(const rows of runs.values()){
    const s=seasonWinCounts(rows);
    streak=Math.max(streak,s.streak); seasonWins=Math.max(seasonWins,s.wins);
  }
  const values=[stats.races,stats.races,stats.races,stats.races,progress.level,progress.level,
    stats.podiums,stats.wins,stats.wins,stats.wins,streak,streak,
    stats.overtakes??0,stats.overtakes??0,stats.overtakes??0,fastest,fastest,perfect,
    tracks.size,wonTracks.size,seasons.length,stats.championships,stats.championships,seasonWins,
    acquired.size,acquired.size,acquired.size,maxLegendary,noLegendaryWin,
    seasons.filter(s=>s.champion&&s.difficulty==='hard').length];
  const earned=earnedIds instanceof Set?earnedIds:new Set(earnedIds);
  return ACHIEVEMENTS.map((r,i)=>{
    const achieved=earned.has(r.id)||values[i]>=r.target;
    return {...r,value:achieved?r.target:values[i],achieved};
  });
}
