// Presentation diagnostics only. Fixed-length buffers; summaries requested on demand, never per tick.
const round=n=>Math.round(n*100)/100;
export function timing(values) {
  if(!values.length)return {n:0,mean:null,median:null,p95:null,max:null,jitter:null};
  const sorted=Array.from(values).sort((a,b)=>a-b),n=sorted.length,mid=n>>1;
  const jitter=n>1?round(values.slice(1).reduce((sum,v,i)=>sum+Math.abs(v-values[i]),0)/(n-1)):null;
  return {n,mean:round(values.reduce((a,b)=>a+b,0)/n),median:round(n%2?sorted[mid]:(sorted[mid-1]+sorted[mid])/2),
    p95:round(sorted[Math.ceil(n*.95)-1]),max:round(sorted[n-1]),jitter};
}
function windowOf(cap){
  const data=new Float64Array(cap);let pos=0,count=0;
  return {push(v){data[pos]=v;pos=(pos+1)%cap;count=Math.min(count+1,cap);},clear(){pos=count=0;},
    values(){return Array.from({length:count},(_,i)=>data[(pos-count+i+cap)%cap]);}};
}
export function createCadence(){
  const draw=windowOf(240),arrival=windowOf(120),source=windowOf(120);
  let lastDraw=null,lastPacket=null,lastSource=null,lastTick=null,arrivalStalls=0,submitStalls=0,draws=0,packets=0,late=false,bursts=0;
  const boundary=()=>{lastDraw=lastPacket=lastSource=lastTick=null;late=false;};
  return {
    reset(){boundary();arrivalStalls=submitStalls=draws=packets=bursts=0;draw.clear();arrival.clear();source.clear();},
    boundary,
    draw(t){if(!Number.isFinite(t))return;if(lastDraw!==null&&t>lastDraw){const dt=t-lastDraw;draw.push(dt);if(dt>100)submitStalls++;}lastDraw=t;draws++;},
    snapshot(received,m){if(!Number.isFinite(received)||!Number.isFinite(m.serverNow)||!Number.isSafeInteger(m.tick))return;
      if(lastTick!==null&&m.tick<=lastTick)return;
      if(lastPacket!==null&&received>=lastPacket&&m.serverNow>=lastSource){
        const elapsed=received-lastPacket,produced=m.serverNow-lastSource;arrival.push(elapsed);source.push(produced);
        if(late&&elapsed<12&&produced>=25)bursts++;
        late=elapsed>150&&produced<100;
        if(elapsed>150)arrivalStalls++; // arrival+dispatch time, not proof of TCP packet loss or HOL
      }
      lastPacket=received;lastSource=m.serverNow;lastTick=m.tick;packets++;
    },
    read(now){const submitted=timing(draw.values()),age=t=>t===null?null:Math.max(0,Math.round(now-t));
      return {submittedFrames:draws,submittedIntervalsMs:submitted,
        submissionFps:submitted.mean>0?round(1000/submitted.mean):null,lastSubmitAgeMs:age(lastDraw),submitGapsOver100ms:submitStalls,
        snapshots:packets,arrivalIntervalsMs:timing(arrival.values()),serverStampIntervalsMs:timing(source.values()),
        lastSnapAgeMs:age(lastPacket),arrivalGapsOver150ms:arrivalStalls,lateThenBurstCount:bursts};
    },
  };
}

// Explicit and small allowlist: never export raw protocol messages, room code, seat, access key,
// private offers or URL query. Samples and thresholds describe the client, not a network diagnosis.
export function qualityReport({endpoint,phase,connected,render,net,pred,screen=null,now=new Date()}){
  const hz=net.telemetry?.recent,serverTraffic=net.telemetry?.traffic;
  return {format:'agp-online-diagnostic-1',utc:now.toISOString(),endpoint: endpoint||null,phase,connected,
    screen:screen?{widthPx:screen.width,heightPx:screen.height,deviceRatio:screen.ratio,renderWidth:screen.renderWidth,renderHeight:screen.renderHeight,
      qualityLevel:screen.level,resolutionCap:screen.cap,mirror:screen.mirror,mirrorAutoOff:screen.mirrorOff,loweringNoGain:!!screen.noGain}:null,
    rttMs:net.rttSummary,view:render,server:{physicsHz:hz?.physicsHz??null,snapshotHz:hz?.snapshotHz??null,recentRaceMs:hz?.raceMs??null,droppedMs:Number.isFinite(net.telemetry?.droppedMs)?net.telemetry.droppedMs:null,
      roomTrafficBytes:serverTraffic?{rx:serverTraffic.inBytes,tx:serverTraffic.outBytes}:null},
    localApplicationBytes:{rx:net.inBytes,tx:net.outBytes},disconnects:net.drops,lastClose:net.lastDisconnect,
    schedulerStalls:net.schedulerGaps,peakQueuedSendBytes:net.peakQueuedSendBytes,correction:{comparisons:pred?.corrections??null,
      over10cm:pred?.correctionsOver10cm??null,lastM:pred?.lastCorrectionM??null,
      maxM:pred?.maxCorrectionM??null,impacts:pred?.impactRebases??null,impactMaxM:pred?.impactMaxCorrectionM??null,hardResets:pred?.hardResets??null,sameTickErrorP95M:pred?.errorP95M??null,
      interpolationStops:pred?.interpolationStops??null,rivalSkipsOver30cm:pred?.rivalSkips??null,rivalMaxSkipM:pred?.rivalMaxSkipM??null,
      rivalJoltOver5cmPercent:pred?.rivalJoltFrames?round(100*pred.rivalJolts/pred.rivalJoltFrames):null}};
}
