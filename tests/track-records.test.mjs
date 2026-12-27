// 단일 경기 개인 기록과 카드 규칙별 구분 (화면 없음)
import test from 'node:test';
import assert from 'node:assert/strict';
import { courseTrack } from '../tools/find-synergy-seeds.mjs';
import { createRaceLoop } from '../js/sim/race-loop.js';
import { createAiDriver } from '../js/sim/ai.js';
import { setDriver } from '../js/sim/race.js';
import { SYNERGY_RULES, enableSynergies } from '../js/sim/synergy-runtime.js';
import { CAREER_RECORD_VERSION, careerRecordVersion, careerEvent, careerView } from '../js/sim/career.js';
import { mergeTrackRecords, trackRecordOf, trackRecordChange, withTrackRecords } from '../js/sim/track-records.js';
import { CAREER_KEY, readCareer, saveTrackRecord, exportCareerCode, previewCareerImport, commitCareerImport, resetCareer, changeCareerNickname, mergeCareerReceipts, CAREER_INITIAL_EPOCH } from '../js/ui/career-storage.js';
import { officialAG07Race, trackRecorder } from '../js/ui/track-record-race.js';
import { INTEGRATED_FACTORS } from '../js/ui/ag07-race-options.js';

const OLD='ag07-season-21cf414-v1';
const memory=(init={})=>{const m=new Map(Object.entries(init));return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)};};
const cards=['C01','R01','L01','C06'];
const row=(lap,finish,over={})=>({trackId:'aero-field',recordVersion:CAREER_RECORD_VERSION,
  lap:{ms:lap,lapNumber:3,difficulty:'easy',augments:cards.slice(0,2)},finish:{ms:finish,difficulty:'easy',augments:cards},...over});
const event=(over={})=>careerEvent({runId:'s1',round:2,trackId:'aero-field',difficulty:'normal',rank:1,points:10,elapsedMs:500000,bestLapMs:45000,
  fastestLap:null,augments:cards,overtakes:1,recordVersion:CAREER_RECORD_VERSION,final:null,...over});
const receipt=e=>({epoch:CAREER_INITIAL_EPOCH,verified:true,event:e});
const track=(t,id='aero-field')=>t.find(x=>x.trackId===id);

test('기록 버전: 지금 규칙만 새 묶음이고, 규칙 1·2로 이어 달린 경기는 옛 묶음이다', () => {
  assert.equal(careerRecordVersion(SYNERGY_RULES), CAREER_RECORD_VERSION); // 규칙 번호를 올리면 기록 버전도 올려야 한다
  assert.equal(careerRecordVersion(), CAREER_RECORD_VERSION);
  assert.equal(careerRecordVersion(undefined), OLD); assert.equal(careerRecordVersion(2), OLD);
  const t=track(careerView([event({recordVersion:OLD,bestLapMs:40000}),event({runId:'s2'})]).tracks);
  assert.equal(t.bestLap.ms, 45000); assert.equal(t.versions.find(v=>v.recordVersion===OLD).bestLap.ms, 40000);
});
test('더 빠른 쪽만 남고, 동률은 먼저 세운 기록, 길이·규칙은 따로, 망가진 줄은 버린다', () => {
  const four=row(39000,170000,{laps:4}); four.lap.lapNumber=2; four.lap.augments=cards.slice(0,1); four.finish.augments=cards.slice(0,2);
  const bad=[null,{},row(0,1),row(1,2,{trackId:'x'}),row(1,2,{laps:5}),{...row(1,2),finish:{ms:2,difficulty:'easy',augments:['C01']}},{...row(1,2),lap:{ms:1,lapNumber:11,difficulty:'easy',augments:cards}}];
  const out=mergeTrackRecords([row(41000,420000)],[row(40000,430000)],[four],[row(30000,300000,{recordVersion:OLD})],bad,'x',null);
  assert.equal(out.length,3); assert.deepEqual([out[0].lap.ms,out[0].finish.ms],[40000,420000]);
  const tie={...row(40000,420000),lap:{...row(40000,1).lap,difficulty:'hard'}};
  assert.equal(mergeTrackRecords(out,[tie])[0].lap.difficulty,'easy');
});
test('시즌과 단일을 함께 견주되 참가·우승 수는 시즌만 센다', () => {
  const tracks=careerView([event()]).tracks, before=JSON.stringify(tracks);
  const four=row(39000,170000,{laps:4}); four.lap.lapNumber=2; four.lap.augments=cards.slice(0,1); four.finish.augments=cards.slice(0,2);
  const t=track(withTrackRecords(tracks,[row(46000,490000),four,row(30000,300000,{recordVersion:OLD})]));
  assert.deepEqual([t.bestLap.ms,t.bestLap.single,t.bestLap.laps,t.bestFinish.ms,t.bestFinishes[4].ms],[39000,true,4,490000,170000]);
  assert.deepEqual([t.starts,t.wins,t.bestRank],[1,1,1]);
  assert.equal(t.versions.find(v=>v.recordVersion===OLD).bestLap.ms,30000);
  assert.equal(JSON.stringify(tracks),before,'원본을 바꾸지 않는다');
  const c=trackRecordChange(tracks,[],row(44000,510000));
  assert.deepEqual([c.lap.kind,c.lap.deltaMs,c.finish.kind],['improved',1000,'none']);
  assert.equal(trackRecordChange(tracks,[],row(1000,2000,{trackId:'ridge-park'})).lap.kind,'first');
});
test('저장: 시즌 기록·경험치는 그대로, 없을 때는 새 칸도 없다', async () => {
  const storage=memory(); await mergeCareerReceipts([receipt(event())],{storage});
  const old=readCareer(storage); assert.ok(!storage.getItem(CAREER_KEY).includes('trackRecords'));
  const a=await saveTrackRecord(row(44000,510000),{storage}); assert.ok(a.ok); assert.equal(a.change.lap.kind,'improved');
  const raw=storage.getItem(CAREER_KEY), b=await saveTrackRecord(row(44500,520000),{storage});
  assert.equal(b.change.lap.kind,'none'); assert.equal(storage.getItem(CAREER_KEY),raw,'느린 기록은 쓰지 않는다');
  const now=readCareer(storage); assert.deepEqual(now.data.events,old.data.events); assert.deepEqual(now.data.achievements,old.data.achievements);
  assert.deepEqual(careerView(now.data.events).progress,careerView(old.data.events).progress);
  await changeCareerNickname('새 이름',{storage}); await mergeCareerReceipts([receipt(event({runId:'s9'}))],{storage});
  assert.equal(readCareer(storage).data.trackRecords.length,1,'다른 저장이 기록을 지우지 않는다');
  assert.equal((await saveTrackRecord({},{storage})).ok,false);
});
test('백업·가져오기는 빠른 쪽을 고르고, 초기화는 기록도 지우며 초기화 전 경기는 저장하지 않는다', async () => {
  const a=memory(), b=memory(); await saveTrackRecord(row(40000,430000),{storage:a}); await saveTrackRecord(row(41000,420000),{storage:b});
  const p=previewCareerImport(exportCareerCode(a),{storage:b}); assert.equal(p.summary.addedRecords,1);
  assert.ok((await commitCareerImport(p.token,{storage:b,confirmed:true})).ok);
  const r=readCareer(b).data.trackRecords; assert.equal(r.length,1); assert.deepEqual([r[0].lap.ms,r[0].finish.ms],[40000,420000]);
  const epoch=readCareer(b).data.epoch;
  assert.ok((await resetCareer({storage:b,confirmed:true,confirmText:'커리어 초기화',expectedRaw:b.getItem(CAREER_KEY)})).ok);
  assert.equal(readCareer(b).data.trackRecords,undefined);
  assert.equal((await saveTrackRecord(row(1000,20000),{storage:b,epoch})).ok,false);
  // 망가진 줄이 있어도 커리어는 열린다
  const c=JSON.parse(a.getItem(CAREER_KEY)); c.trackRecords.push({trackId:'x'}); a.setItem(CAREER_KEY,JSON.stringify(c));
  assert.equal(readCareer(a).data.trackRecords.length,1);
});
test('실제 4랩 경기: 완주한 순간의 공식 시간으로 한 번만 저장하고 경기 결과는 그대로다', async () => {
  const drive=createRaceLoop(courseTrack('harbor-ring'),{carId:'car-0',seed:3,laps:4,selectAugments:true,selectOpponentAugments:true,catalog30:true,selectionSeed:5,
    legendaryTrial:'candidate',legendaryOverrides:INTEGRATED_FACTORS,evolution:true,extendedEvolution:true,enableSynergy:enableSynergies,startReaction:{seed:1,difficulty:'normal'}});
  const {race}=drive, storage=memory();
  const profile={race,trackId:'harbor-ring',difficulty:'normal',fixture:null,ag07:true,fullCatalog:true,cardCount:32,legendary:'integrated',synergy:true,extendedEvolution:true,
    damage:'guard',recovery:'both',stewarding:false,selection:true,opponentSelection:true};
  assert.ok(officialAG07Race(profile));
  for(const [k,v] of [['ag07',false],['fullCatalog',false],['cardCount',30],['legendary',null],['synergy',false],['damage',null],['recovery','off'],['stewarding',true],['selection',false],['fixture','heavy']])
    assert.equal(trackRecorder({...profile,[k]:v},{storage}),null,k);
  const save=trackRecorder(profile,{storage}); assert.equal(typeof save,'function');
  assert.equal(trackRecordOf(race,'harbor-ring','normal'),null,'완주 전에는 기록이 없다');
  setDriver(race,'car-0',createAiDriver('car-0',race.track,{pace:1}),{log:false});
  let now=0; const reset=()=>{drive.hide();drive.show();now=0;drive.frame(0,true,true);}; reset();
  while(!race.byId['car-0'].finished&&race.tick<40000){
    if(drive.selection.held){
      const v=drive.selection.snapshot(); assert.ok(drive.confirmSelection({offerId:v.offer.id,cardId:v.offer.candidates[0],actionToken:v.actionToken}).ok); reset();
    }
    drive.frame(++now*1000/60,true,true);
  }
  assert.ok(race.byId['car-0'].finished,'완주');
  // 저장 공간이 막혀도 오류를 던지지 않는다
  let full=false; const blocked={getItem:k=>null,setItem:()=>{full=true;throw new Error('quota');},removeItem(){}};
  const tick=race.tick; race.tick=0; race.byId['car-0'].driver.type='human'; const failing=trackRecorder(profile,{storage:blocked}); race.tick=tick;
  assert.equal((await failing()).ok,false); assert.ok(full); assert.equal(storage.getItem(CAREER_KEY),null);
  const [a,b]=await Promise.all([save(),save()]); assert.ok(a.ok,a.error); assert.equal(a,b);
  const own=race.byId['car-0'], r=readCareer(storage).data.trackRecords[0];
  assert.equal(r.laps,4); assert.equal(r.recordVersion,CAREER_RECORD_VERSION); assert.equal(r.lap.ms,Math.round(own.session.bestLap*1000)); assert.equal(r.finish.augments.length,2);
  assert.ok(Math.abs(r.finish.ms-own.session.lapTimes.reduce((n,t)=>n+t,0)*1000)<6000,'완주 시간 = 랩 합 + 출발 구간');
});
