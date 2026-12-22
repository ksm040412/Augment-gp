// Read-model tests: accepted ledgers only, no render loop or persistent writes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { buildHomeView, projectHubCareer } from '../js/ui/ag08-home.js';
import { CAREER_KEY, readCareer } from '../js/ui/career-storage.js?v=helmet4';
import { createChampionship, recordChampionshipResult, upcomingChampionshipRace } from '../js/sim/championship.js';
import { CAREER_RECORD_VERSION } from '../js/sim/career.js?v=helmet4';
import { resolveAG07Preferences } from '../js/ui/ag07-preferences.js';

const readOnly = raw => ({ getItem(k) { assert.equal(k, CAREER_KEY); return raw; }, setItem() { throw Error('unexpected write'); } });
const fresh = () => readCareer(readOnly(null));
const event = { runId:'home1', round:1, trackId:'harbor-ring', difficulty:'normal', rank:1, points:10,
  elapsedMs:410001, bestLapMs:40100, fastestLap:true, augments:['C01','R01','C07','L01'], overtakes:13, recordVersion:CAREER_RECORD_VERSION, final:null };
const opts = {
  season:{ok:true, state:null}, academy:{current:1, rows:Array(8).fill('new')},
  career:projectHubCareer(fresh()), prefs:resolveAG07Preferences(new URLSearchParams(),{}),
};
function round(s) {
  const {round, trackId} = upcomingChampionshipRace(s);
  const entries = [10,8,6,5,4,3,2,1].map((points,k)=>({rank:k+1,carId:'car-'+(7-k),points,elapsedTime:400+k,bestLap:38+k/10,
    finishTime:405+k,augments:['C01','L04','R05','C03']}));
  return recordChampionshipResult(s,{round,trackId,result:{entries,pointsTotal:39}});
}
test('AG08 fresh player: six real actions, no fictional placing or earned goals',()=>{
  const v = buildHomeView(opts);
  assert.equal(Object.keys(v.cards).length,6); assert.equal(v.career.nickname,'루키 드라이버');
  assert.equal(v.career.progress.totalXp,0); assert.equal(v.career.progress.toNext,100);
  assert.equal(v.career.earned,0); assert.equal(v.career.paints,3); assert.equal(v.career.helmets,3);
  assert.match(v.next,/첫 경기 · 하버 링/); assert.doesNotMatch(v.cards.season.text,/P[1-8]/);
  assert.deepEqual(v.cards.season.meter,[0,10]); assert.equal(v.cards.academy.href,'./?view=3d&race=1&academy=1');
  assert.match(v.cards.quick.text,/10개 서킷 · 8대 · 10랩/); assert.equal(v.cards.quick.href,'./ag07.html');
  assert.match(v.cards.settings.text,/콕핏 · 후방 켜짐 · 사운드 켜짐/);
});
test('AG08 accepted progress: official player ranking and next track use the ledger, not array position',()=>{
  let s=round(createChampionship({seed:7})); let v=buildHomeView({...opts,season:{ok:true,state:s}});
  assert.match(v.cards.season.text,/1 \/ 10경기 완료 · 에어로 필드 · P8 · 1점/); assert.equal(v.next,'RD 02 · 에어로 필드');
  for(let i=1;i<10;i++)s=round(s); v=buildHomeView({...opts,season:{ok:true,state:s}});
  assert.equal(v.next,'시즌 완료'); assert.match(v.cards.season.text,/P8 · 10점/); assert.deepEqual(v.cards.season.meter,[10,10]);
});
test('AG08 projected retro awards and original equipped paint/helmet do not mutate a legacy ledger',()=>{
  const original={...fresh().data,version:1,events:[event],nickname:'테스트 드라이버'};
  delete original.achievements;delete original.garage;delete original.helmets;
  const raw=JSON.stringify(original), saved=readCareer(readOnly(raw)), c=projectHubCareer(saved);
  assert.equal(c.nickname,original.nickname);assert.equal(c.progress.totalXp,253);assert.ok(c.earned>=3);
  assert.equal(c.helmetId,'helmet-original');assert.equal(c.liveryId,'original');assert.equal(saved.raw,raw);
  assert.deepEqual(saved.data.achievements.earned,[], 'project only, do not persist or acknowledge awards');
});
test('AG08 actually equipped cosmetics, not most recent unlock or preview',()=>{
  const data=fresh().data;
  data.garage.equipped='arctic-white';data.helmets.equipped='polar';
  const c=projectHubCareer(readCareer(readOnly(JSON.stringify(data))));
  assert.equal(c.livery,'ARCTIC WHITE');assert.equal(c.helmet,'POLAR');
  assert.match(buildHomeView({...opts,career:c}).cards.garage.text,/ARCTIC WHITE · POLAR/);
  data.garage.equipped='world-champion';
  assert.equal(projectHubCareer(readCareer(readOnly(JSON.stringify(data)))).liveryId,'original');
});
test('AG08 skipped and uncompleted lessons do not issue a license; all completed can retry',()=>{
  const rows=['completed','skipped','started',...Array(5).fill('completed')];
  const v=buildHomeView({...opts,academy:{rows,current:3}}); assert.equal(v.academySummary,'6 / 8'); assert.match(v.cards.academy.href,/academy=3$/);
  rows[2]='completed';const left=buildHomeView({...opts,academy:{rows,current:1}});assert.equal(left.academySummary,'7 / 8');assert.match(left.cards.academy.href,/academy=2$/);
  rows[1]='completed';const all=buildHomeView({...opts,academy:{rows,current:1}});assert.match(all.cards.academy.text,/라이선스 발급 완료/);
});
test('AG08 unreadable sources stay unknown independently; authoritative preference defaults apply',()=>{
  assert.equal(projectHubCareer(readCareer(readOnly('broken'))),null);
  const v=buildHomeView({...opts,career:null,season:{ok:false},prefs:resolveAG07Preferences(new URLSearchParams(),{camera:'tcam',rearView:false,ag07Sound:false})});
  assert.equal(v.career,null);assert.equal(v.cards.season.meter,null);assert.doesNotMatch(v.cards.season.text,/0 \/|하버 링/);
  assert.match(v.cards.garage.text,/기본 차량 미리보기/);assert.doesNotMatch(v.cards.garage.text,/3\/12/);
  assert.match(v.cards.settings.text,/T-Cam · 후방 꺼짐 · 사운드 꺼짐/);assert.match(v.cards.quick.text,/10개/);
});
