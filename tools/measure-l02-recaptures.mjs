// Deterministic Augment GP P2 repro: run unchanged against both checkouts.
// AGP_CHECKOUT=/path node tools/measure-l02-recaptures.mjs [--matrix | --validation | --blind] [--case=3:hard:2718] [--events]
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const root=process.env.AGP_CHECKOUT??'.';
const sim=name=>import(pathToFileURL(resolve(root,'js/sim',name+'.js')));
const {buildTrack,deltaS}=await sim('track');
const {createRace,stepRace,setDriver,raceStandings,validProgress,goTickOf}=await sim('race');
const {createAiDriver}=await sim('ai');
const {grantTrialAugment,augmentationView}=await sim('augment');
const {getRaceResult}=await sim('race-results');
const {teamOf,aiPace}=await sim('teams');
const {createSeasonGrid}=await sim('season-grid');
const track=buildTrack(JSON.parse(readFileSync(resolve(root,'data/tracks.json'),'utf8')).tracks['harbor-ring']);
const eventDetails=process.argv.includes('--events');
const matrix=process.argv.includes('--matrix'), validation=process.argv.includes('--validation'), blind=process.argv.includes('--blind');
const specific=process.argv.find(a=>a.startsWith('--case='))?.slice(7);
if(Number(matrix)+Number(validation)+Number(blind)+Number(!!specific)>1)throw Error('Choose one fixed matrix or case');
const selected=specific?.split(':');
if(selected&&(!/^[123]$/.test(selected[0]) || !['easy','normal','hard'].includes(selected[1])
    || !/^[0-9]+$/.test(selected[2]) || Number(selected[2])>0xffffffff || selected.length!==3))throw Error('Invalid case');
const single=process.argv.find(a=>a.startsWith('--arm='))?.slice(6);
const picked=new Set(['empty','trial','twin-turbo','without-r01']);
if(single&&!picked.has(single))throw Error('Unknown arm');
const rounded=n=>+n.toFixed(6);
const seconds=n=>+(n/60).toFixed(3);
const pair=(a,b)=>[a,b].sort().join(':');
const bins=()=>({lt1:0,lt4:0,gte4:0});
function addBin(b,d) {if(d<1)b.lt1++;if(d<4)b.lt4++;else b.gte4++;}
const primary=[3,'hard',2718];
// Declared before observing results; no selecting seeds on performance.
const heldOut=[[3,'hard',1],[3,'hard',42],[3,'hard',2026],[3,'hard',4294967295],[1,'normal',1],[1,'normal',42]];
// Supplemental seeds declared before observing the narrowed proposal.
const validationCases=[[3,'hard',31],[3,'hard',718],[3,'hard',31337],[1,'normal',7]];
const blindCases=[[3,'hard',999],[3,'hard',2701],[3,'hard',4957]];
const scheduleFor=arm=>new Map(arm==='empty'?[]:[[0,'L06'],[2,arm==='twin-turbo'?'L01':'L02'],[4,'L07'],...(arm==='without-r01'?[]:[[6,'R01']])]);

function run([round,difficulty,gridSeed],arm) {
  const schedule=scheduleFor(arm),race=createRace(track,{seed:1,order:createSeasonGrid(gridSeed)});
  const roles=race.cars.map(car=>{
    const team=teamOf(car.id),pace=team?aiPace(team.tier,round,difficulty):1,style=team?.style??null;
    setDriver(race,car.id,createAiDriver(car.id,track,{pace,style}));
    return [car.id,car.slot,pace,style];
  });
  const cards=new Map(), timerUntil=new Map(), lastPair=new Map(), byPair={}, passes=[];
  const close={road:bins(),progress:bins(),world:bins()};
  const motionHistory=new Map(), follows=new Map(), r01={first:0,refresh:0,sameTick:0};
  const chaseStarts=[],lastChase=new Map();
  let rapid3=0,rapid5=0,stops=0,trainTicks=0,parallelTicks=0,totalFollow=0,maxFollow=0,grassTicks=0, stallTicks=0;
  while(race.finishOrder.length<8&&race.tick<36000) {
    for(const car of race.cars) {
      const id=schedule.get(car.session.lap), owned=cards.get(car.id)??new Set();
      if(car.finished||!id||owned.has(id))continue;
      if(!grantTrialAugment(race,car.id,id))throw Error(`Failed ${id} for ${car.id} lap ${car.session.lap+1}`);
      if(!cards.has(car.id))cards.set(car.id,owned);
      owned.add(id);
    }
    if (eventDetails && schedule.get(2)==='L02') {
      const rows=raceStandings(race);
      for (const [i,row] of rows.entries()) {
        if(!cards.get(row.id)?.has('L02'))continue;
        const c=race.byId[row.id], t=race.byId[rows[i-1]?.id];
        const s=c.session, gap=t?deltaS(track,s.s,t.session.s):0;
        const eligible=!c.finished&&!c.ghost&&t&&!t.finished&&!t.ghost&&s.started&&t.session.started&&
          s.lap===t.session.lap&&gap>0&&gap<=20?t.id:null;
        if(eligible!==lastChase.get(c.id)&&eligible)chaseStarts.push([c.id,eligible,race.tick+1,rounded(gap)]);
        lastChase.set(c.id,eligible);
      }
    }
    const from=race.overtakes.log.length;
    stepRace(race);
    for(const pass of race.overtakes.log.slice(from)) {
      const a=race.byId[pass.passerId],b=race.byId[pass.passedId],k=pair(a.id,b.id);
      const prev=lastPair.get(k), reverse=prev&&prev.passerId!==a.id,elapsed=prev?pass.tick-prev.tick:null;
      byPair[k]=(byPair[k]??0)+1;
      if(reverse&&elapsed<=180)rapid3++;
      if(reverse&&elapsed<=300)rapid5++;
      lastPair.set(k,pass);
      const roadS=Math.abs(deltaS(track,a.session.s,b.session.s));
      const progress=Math.abs(validProgress(race,a)-validProgress(race,b));
      const world=Math.hypot(a.session.car.x-b.session.car.x,a.session.car.y-b.session.car.y);
      addBin(close.road,roadS);addBin(close.progress,progress);addBin(close.world,world);
      let trigger=null;
      if(cards.get(a.id)?.has('R01')) {
        const at=augmentationView(race,a.id).cards.find(x=>x.id==='R01')?.progress[0];
        if(at?.startsAt===pass.tick+1) {
          const prev=timerUntil.get(a.id);
          trigger=prev?.from===at.startsAt?'sameTick':prev?.until>pass.tick?'refresh':'first';
          r01[trigger]++;
          timerUntil.set(a.id,{from:at.startsAt,until:at.startsAt+180});
        }
      }
      passes.push({...pass,roadS:rounded(roadS),progress:rounded(progress),world:rounded(world),previousPairTicks:elapsed,reverse:!!reverse,r01:trigger});
    }
    if(race.tick<=goTickOf(race.lights))continue;
    const fronts=new Map();
    let parallel=false;
    for(const car of race.cars) {
      if(car.finished)continue;
      const s=car.session, speed=Math.hypot(s.car.vx,s.car.vy);
      if(speed>5)motionHistory.set(car.id,true);
      if(speed<1&&motionHistory.get(car.id)) {stops++;motionHistory.set(car.id,false);}
      if(speed<1)stallTicks++;
      if(s.surface==='grass')grassTicks++;
      let best=Math.min(40,speed), front=null;
      for(const other of race.cars) {
        if(other===car||other.finished)continue;
        const ds=deltaS(track,s.s,other.session.s),wide=Math.abs(s.lateral-other.session.lateral);
        if(ds>=5&&ds<=best&&wide<2.4){best=ds;front=other.id;}
        if(Math.abs(ds)<5&&wide>=1.95&&speed>=5)parallel=true;
      }
      fronts.set(car.id,front);
      const old=follows.get(car.id), run=front===null?0:old?.front===front?old.run+1:1;
      follows.set(car.id,{front,run});maxFollow=Math.max(maxFollow,run);
      if(front)totalFollow++;
    }
    if(parallel)parallelTicks++;
    if([...fronts.values()].some(front=>front&&fronts.get(front)))trainTicks++;
  }
  const counts=type=>race.contact.log.filter(e=>e.type===type).length;
  const results=getRaceResult(race);
  return {
    gridSeed,round,difficulty,arm,roles,tick:race.tick,finished:race.finishOrder.length,
    points:results?.pointsTotal??null,total:passes.length,pair13:byPair['car-1:car-3']??0,
    unique:Object.keys(byPair).length,repeats:passes.length-Object.keys(byPair).length,rapid3,rapid5,
    close,r01,contacts:counts('start'),contactEvents:race.contact.log.filter(e=>e.type==='start').map(e=>[e.tick,e.a,e.b,rounded(e.impulse)]),spins:counts('spin'),recoveries:race.cars.reduce((n,c)=>n+c.session.recoveries,0),
    stops,stallTicks,grassTicks,train:seconds(trainTicks),parallel:seconds(parallelTicks),
    maxFollow:seconds(maxFollow),totalFollow:seconds(totalFollow),byPair,
    signature:createHash('sha256').update(JSON.stringify([race.tick,results,race.finishOrder,race.overtakes.log,race.contact.log,
      race.cars.map(c=>[c.session.car,c.session.lapTimes,c.driver.plan])])).digest('hex'),
    ...(eventDetails?{passes,chaseStarts}:{}),
  };
}
for(const settings of selected?[[+selected[0],selected[1],+selected[2]]]:blind?blindCases:validation?validationCases:matrix?[primary,...heldOut]:[primary]) {
  for(const arm of (single?[single]:(matrix||validation||blind)?['empty','trial']:['empty','trial','twin-turbo','without-r01']))
    console.log(JSON.stringify(run(settings,arm)));
}
