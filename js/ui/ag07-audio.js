// Original AG07 Web Audio sound, presentation only. Playback starts exclusively
// after an app-owned, explicit enable gesture. No worklet, microphone, audio
// assets, downloads, pseudo-RPM state, gearing, or simulation mutation.
const LIMIT=Object.freeze({speed:120,distance:48,voices:2,volume:.62,
  updatesPerSecond:28,suspendMs:190,resumeMs:1700});
const clamp=(x,min=0,max=1)=>Math.max(min,Math.min(max,x));
const safe=(x,f=0)=>Number.isFinite(x)?x:f;
const AUGMENT_CUE=Object.freeze({
  accel:[540,734,.101,.057], grip:[720,554,.108,.057],
  charge:[505,677,.125,.067], legendary:[440,659,.154,.065],
  other:[560,560,.086,.049], evolution:[523.25,1046.5,.19,.06], repair:[391.995,587.33,.115,.053], synergy:[698.46,1046.5,.15,.052],
});
function smooth(lo,hi,x){
  const t=clamp((x-lo)/(hi-lo));
  return t*t*(3-2*t);
}
function byDefault(){
  const Constructor=globalThis.AudioContext??globalThis.webkitAudioContext;
  return Constructor?new Constructor():null;
}
function harmonics(context, ratios){
  if(typeof context.createPeriodicWave!=='function')return null;
  const real=new Float32Array(ratios.length+1), imag=new Float32Array(ratios.length+1);
  ratios.forEach((amplitude,h)=>{imag[h+1]=amplitude;});
  return context.createPeriodicWave(real,imag);
}
// Original V10-inspired five-pulse exhaust rhythm. The fifth order supplies
// the silky firing note, stronger low orders give the body, and the upper
// orders roll off faster than the V8 mix instead of sharpening every sweep.
// These pitches shape the sound only: they are not RPM or gear telemetry.
const EXHAUST_ORDERS=Object.freeze([
  [.12,0],[.27,-.34],[.19,.39],[.16,-.30],[1,0],
  [.077,.39],[.083,-.42],[.074,.58],[.107,-.55],[.275,.18],
  [.063,.39],[.045,-.50],[.04,.58],[.038,.94],[.105,.51],
  [.030,.60],[.021,-.50],[.018,.89],[.015,.70],[.044,.75],
]);
function exhaustWave(context){
  if(typeof context.createPeriodicWave!=='function')return null;
  const real=new Float32Array(EXHAUST_ORDERS.length+1),imag=new Float32Array(real.length);
  for(let i=0;i<EXHAUST_ORDERS.length;i++){
    const [level,phase]=EXHAUST_ORDERS[i];
    real[i+1]=level*Math.sin(phase);
    imag[i+1]=level*Math.cos(phase);
  }
  return context.createPeriodicWave(real,imag);
}
function setInitial(parameter,value){parameter.value=value;}
function filter(context,type,f,q){
  const node=context.createBiquadFilter();node.type=type;
  setInitial(node.frequency,f);setInitial(node.Q,q);
  return node;
}
function gain(context,level=0){
  const node=context.createGain();setInitial(node.gain,level);return node;
}
function oscillator(context,type,frequency,wave=null){
  const node=context.createOscillator();node.type=type;
  if(wave)node.setPeriodicWave(wave);
  setInitial(node.frequency,frequency);
  return node;
}
function noise(context){
  // Stable, zero-centered filtered noise plus softer wash. The loop is made
  // once, rather than allocating buffers from the presentation/frame thread.
  const length=Math.max(128,Math.floor(context.sampleRate*2.137));
  const buffer=context.createBuffer(1,length,context.sampleRate);
  const array=buffer.getChannelData(0);
  let state=0x6e082ec5, slow=0,mid=0;
  for(let i=0;i<length;i++){
    state^=state<<13;state^=state>>>17;state^=state<<5;
    const white=(state>>>0)/2147483648-1;
    slow=slow*.975+white*.025;
    mid=mid*.64+white*.36;
    const edge=clamp(Math.min(i,length-i)/32);
    array[i]=(.61*white+.28*mid+.55*slow)*edge;
  }
  const stream=context.createBufferSource();stream.buffer=buffer;stream.loop=true;
  return stream;
}
function createGraph(context){
  const master=gain(context);master.connect(context.destination);
  const motorFilter=filter(context,'lowpass',455,.52),motorLevel=gain(context);
  const wave=exhaustWave(context);
  const motor=oscillator(context,'triangle',wave?25:125,wave);
  const sub=oscillator(context,'triangle',50),subLevel=gain(context,.30);
  motor.connect(motorFilter);sub.connect(subLevel);subLevel.connect(motorFilter);
  motorFilter.connect(motorLevel);motorLevel.connect(master);

  const stream=noise(context);
  const windHP=filter(context,'highpass',180,.46),windLP=filter(context,'lowpass',790,.47),windLevel=gain(context);
  stream.connect(windHP);windHP.connect(windLP);windLP.connect(windLevel);windLevel.connect(master);
  const tireColor=filter(context,'bandpass',880,.64),tireLevel=gain(context);
  stream.connect(tireColor);tireColor.connect(tireLevel);tireLevel.connect(master);

  const aiWave=harmonics(context,[1,.52,.29,.18,.13,.077,.051,.039]);
  const rivals=[], sources=[motor,sub,stream];
  for(let i=0;i<LIMIT.voices;i++){
    const voice=oscillator(context,'triangle',80,aiWave);
    const level=gain(context),tone=filter(context,'lowpass',950,.48);
    const stereo=typeof context.createStereoPanner==='function'?context.createStereoPanner():null;
    voice.connect(tone);tone.connect(level);
    if(stereo){level.connect(stereo);stereo.connect(master);}else level.connect(master);
    rivals.push({id:null,voice,level,tone,stereo});sources.push(voice);
  }
  const cue=oscillator(context,'sine',530),cueLevel=gain(context);
  cue.connect(cueLevel);cueLevel.connect(master);sources.push(cue);
  for(const source of sources)source.start();
  return {context,master,motor,motorFilter,motorLevel,wave,sub,subLevel,windHP,windLP,windLevel,
    tireColor,tireLevel,rivals,cue,cueLevel,sources};
}
function speedOf(frame){
  const speed=safe(frame?.speed,Number.NaN);
  if(Number.isFinite(speed))return clamp(speed,0,LIMIT.speed);
  const car=frame?.player;
  return clamp(Math.hypot(safe(car?.vx),safe(car?.vy)),0,LIMIT.speed);
}
function slipOf(frame,speed){
  if(Number.isFinite(frame?.slip))return clamp(frame.slip);
  const car=frame?.player;
  if(!car||!Number.isFinite(car.heading)||!Number.isFinite(car.vx)||!Number.isFinite(car.vy))return 0;
  const side=car.vy*Math.cos(car.heading)-car.vx*Math.sin(car.heading);
  return smooth(.38,6.50,Math.abs(side))*smooth(3,11,speed);
}
function voiceFrequency(speed,throttle){
  // This is an illustrative oscillator frequency, not drivetrain telemetry.
  // Continuous tonality avoids invented shift events.
  return 41+114*(1-Math.exp(-speed/48))+14*throttle;
}
function exhaustPitch(speed,load){
  // A continuous sound control, not engine RPM: the real speed sweeps the
  // firing note, input load opens it, and lift drops/softens it smoothly.
  // A held throttle on the grid can rev audibly without moving the car.
  return clamp(25+126*(1-Math.exp(-speed/55))+load*(22+18*(1-smooth(0,18,speed))),25,174);
}
function chooseRivals(frame,out,cache){
  out[0]=out[1]=null;
  const player=frame?.player;
  if(!Array.isArray(frame?.rivals)||!Number.isFinite(player?.x)||!Number.isFinite(player?.y))return;
  for(const rival of frame.rivals){
    if(!rival||rival.ghost||rival.finished||!Object.hasOwn(rival,'id')||
      !Number.isFinite(rival.x)||!Number.isFinite(rival.y))continue;
    if(out[0]?.car.id===rival.id||out[1]?.car.id===rival.id)continue;
    const dx=rival.x-player.x,dy=rival.y-player.y,sq=dx*dx+dy*dy;
    if(sq>LIMIT.distance**2)continue;
    // Preserve a live voice in near-ties rather than reassigning every frame.
    const stayed=cache[0].id===rival.id||cache[1].id===rival.id;
    const score=sq*(stayed?.88:1);
    if(!out[0]||score<out[0].score){
      const insert=out[1]??(out[0]===cache[2]?cache[3]:cache[2]);
      out[1]=out[0];
      insert.car=rival;insert.dist2=sq;insert.score=score;
      out[0]=insert;
    }else if(!out[1]||score<out[1].score){
      const insert=out[1]??(out[0]===cache[2]?cache[3]:cache[2]);
      insert.car=rival;insert.dist2=sq;insert.score=score;
      out[1]=insert;
    }
  }
}

export function createAG07Audio(createContext=byDefault,{
  document=globalThis.document,
  setTimer=(callback,ms)=>globalThis.setTimeout(callback,ms),
  clearTimer=id=>globalThis.clearTimeout(id),
}={}){
  let graph=null,disposed=false,requested=false,unlocked=false,muted=false,volume=LIMIT.volume,
    active=false,hidden=!!document?.hidden,awaitedFrame=false,gate=false,
    timer=null,wakeup=null,unavailable=false,requiresGesture=false,
    frame=null,previousMix=-Infinity,activation=0,resumeGeneration=0,starting=false,confirmation=null;
  const targets=new WeakMap(),heard=new Set(),nearest=[null,null];
  const types=[null,null,{car:null,score:0,dist2:0},{car:null,score:0,dist2:0}];
  function smoothTo(parameter,value,t,tau){
    const previous=targets.get(parameter);
    if(previous===value||!Number.isFinite(value))return;
    targets.set(parameter,value);
    parameter.cancelScheduledValues(t);
    parameter.setTargetAtTime(value,t,tau);
  }
  function shouldPlay(){
    return !disposed&&requested&&unlocked&&!muted&&volume>0&&active&&!hidden&&!awaitedFrame;
  }
  function cancelTimer(){
    if(timer===null)return;
    clearTimer(timer);timer=null;
  }
  function applyRival(row,pick,time,view){
    if(!pick){
      smoothTo(row.level.gain,0,time,.085);
      row.id=null;
      return;
    }
    const p=frame.player,r=pick.car,distance=Math.sqrt(pick.dist2);
    if(row.id!==r.id){
      row.id=r.id;
      smoothTo(row.level.gain,0,time,.026);
      // Retuning a still-audible voice to a different car is distracting.
      // Fade the previous identity before exposing the new pitch.
      row.readyAt=time+.045;
    }
    const heading=safe(p.heading);
    const dx=r.x-p.x,dy=r.y-p.y;
    const lateral=dy*Math.cos(heading)-dx*Math.sin(heading);
    const radial=(Number.isFinite(p.vx)&&Number.isFinite(p.vy)&&Number.isFinite(r.vx)&&Number.isFinite(r.vy)&&distance>.5)
      ?((r.vx-p.vx)*dx+(r.vy-p.vy)*dy)/distance:0;
    const speed=clamp(safe(r.speed,Math.hypot(safe(r.vx),safe(r.vy))),0,LIMIT.speed);
    const pitch=voiceFrequency(speed,.18)*clamp(343/(343+radial),.88,1.13);
    const attenuation=(1-smooth(4,LIMIT.distance,distance))/(1+.045*distance);
    const level=(view==='cockpit'?.062:.078)*attenuation;
    smoothTo(row.voice.frequency,pitch,time,.092);
    smoothTo(row.tone.frequency,lerpRange(1600,490,clamp(distance/LIMIT.distance)),time,.14);
    if(row.stereo)smoothTo(row.stereo.pan,.86*clamp(lateral/(9+distance*.52),-1,1),time,.10);
    if(time>=row.readyAt)smoothTo(row.level.gain,level,time,.076);
  }
  function lerpRange(a,b,t){return a+(b-a)*t;}
  function applyFrame(force=false){
    if(!graph||!gate||!frame||graph.context.state!=='running')return;
    const t=graph.context.currentTime;
    if(!force&&t>=previousMix&&t-previousMix<1/LIMIT.updatesPerSecond)return;
    previousMix=t;
    const speed=speedOf(frame),throttle=clamp(safe(frame.throttle)),brake=clamp(safe(frame.brake));
    const motion=smooth(1.4,77,speed),velocity=smooth(4,61,speed);
    const grip=smooth(.018,.79,slipOf(frame,speed)),steering=Math.abs(clamp(safe(frame.steer),-1,1));
    const road=frame.surface??'asphalt',rough=road==='grass'||road==='gravel'||road==='dirt'||road==='sand';
    const cockpit=frame.view==='cockpit';
    const load=throttle*(1-brake),open=Math.pow(load,.73);
    const pitch=exhaustPitch(speed,load);
    smoothTo(graph.motor.frequency,graph.wave?pitch:5*pitch,t,.068);
    smoothTo(graph.sub.frequency,2*pitch,t,.090);
    smoothTo(graph.subLevel.gain,.31-.027*motion*open,t,.09);
    smoothTo(graph.motorFilter.frequency,455+730*motion+1060*open-110*brake,t,.081);
    smoothTo(graph.motorLevel.gain,(.067+.093*open+.045*motion)*(cockpit?.86:1),t,.071);
    smoothTo(graph.windHP.frequency,95+245*velocity,t,.13);
    smoothTo(graph.windLP.frequency,511+2510*motion,t,.15);
    smoothTo(graph.windLevel.gain,.152*Math.pow(motion,1.4)*(cockpit?.76:1),t,.115);

    smoothTo(graph.tireColor.frequency,rough?349+470*motion:741+565*grip+252*brake,t,.09);
    smoothTo(graph.tireColor.Q,rough?.42:.66+grip*.36,t,.092);
    const rubber=.012*velocity+.085*grip+.066*brake*velocity+.021*steering*motion;
    smoothTo(graph.tireLevel.gain,rough?.116*velocity+.055*grip:rubber,t,.085);

    types[0]=graph.rivals[0];types[1]=graph.rivals[1];
    chooseRivals(frame,nearest,types);
    const rows=graph.rivals;
    // Hold each voice's identity through changes in nearest ordering.
    const a=nearest[0],b=nearest[1];
    let first=a,second=b;
    if(b&&(rows[0].id===b.car.id||rows[1].id===a?.car.id)){
      first=b;second=a;
    }else if(a&&!b&&rows[1].id===a.car.id){
      first=null;second=a;
    }
    applyRival(rows[0],first,t,frame.view);
    applyRival(rows[1],second,t,frame.view);
  }
  function watchState(){
    if(!graph)return;
    const c=graph.context;
    if(c.state==='running'){
      if(gate){requiresGesture=false;previousMix=-Infinity;applyFrame(true);}
      smoothTo(graph.master.gain,gate?volume:0,c.currentTime,.026);
      if(!gate&&(!requested||hidden||(!unlocked&&!starting)))scheduleSleep();
    }else if((c.state==='suspended'||c.state==='interrupted')&&gate&&!wakeup){
      // Safari can interrupt a previously unlocked session after an app
      // transition. Do not spin frame-by-frame on rejected resume promises.
      requiresGesture=true;
    }
  }
  function resume(explicit=false){
    if(!graph)return Promise.resolve(false);
    const c=graph.context;
    if(c.state==='running'){
      ++resumeGeneration;wakeup=null;
      requiresGesture=false;
      watchState();
      return Promise.resolve(true);
    }
    if(wakeup&&!explicit)return wakeup;
    const generation=++resumeGeneration;
    let native;
    try{native=c.resume();}catch{
      requiresGesture=requested;
      return Promise.resolve(false);
    }
    // Some touch WebKit failure/interruption states leave resume() pending.
    // Resolve this UI attempt rather than permanently disabling the sound
    // control. A late completion cannot make a retired attempt audible.
    let timeout;
    const deadline=new Promise(resolve=>{
      timeout=setTimer(()=>resolve(false),LIMIT.resumeMs);
      timeout?.unref?.();
    });
    const pending=Promise.race([
      Promise.resolve(native).then(()=>c.state==='running',()=>false),
      deadline,
    ]).then(ok=>{
      if(disposed||generation!==resumeGeneration)return false;
      requiresGesture=requested&&!ok;
      if(ok)watchState();
      return ok;
    }).finally(()=>{
      clearTimer(timeout);
      if(wakeup===pending)wakeup=null;
    });
    wakeup=pending;
    return pending;
  }
  function cancelTest(){
    const sound=confirmation;
    confirmation=null;
    if(!sound)return;
    const t=sound.context.currentTime;
    try{
      sound.level.gain.cancelScheduledValues(t);
      if(sound.context.state==='running'){
        sound.level.gain.setTargetAtTime(0,t,.006);
        sound.osc.stop(t+.027);
      }else{
        sound.level.gain.setValueAtTime(0,t);
        sound.level.disconnect();
        sound.osc.stop(t);
      }
    }catch{/* ended or context no longer running */}
  }
  function confirmationTone(){
    if(disposed||!graph||!requested||!unlocked||muted||volume<=0||hidden||
      graph.context.state!=='running')return false;
    cancelTest();
    const c=graph.context, osc=oscillator(c,'sine',620),level=gain(c), t=c.currentTime+.008;
    confirmation={context:c,osc,level,end:t+.227};
    const thisSound=confirmation;
    osc.connect(level);
    // Dedicated opt-in feedback only, not the race bus. A deliberate sound
    // test is useful while paused, but it must not wake the race synth.
    level.connect(c.destination);
    osc.frequency.setValueAtTime(620,t);
    osc.frequency.setValueAtTime(827,t+.099);
    level.gain.setValueAtTime(0,t);
    level.gain.linearRampToValueAtTime(.178*volume,t+.019);
    level.gain.exponentialRampToValueAtTime(.003,t+.078);
    level.gain.linearRampToValueAtTime(.146*volume,t+.118);
    level.gain.exponentialRampToValueAtTime(.0001,t+.212);
    level.gain.setValueAtTime(0,t+.221);
    osc.onended=()=>{
      osc.disconnect();level.disconnect();
      if(confirmation===thisSound)confirmation=null;
    };
    osc.start(t);osc.stop(t+.227);
    return true;
  }
  function scheduleSleep(){
    if(!graph||timer!==null||graph.context.state!=='running')return;
    timer=setTimer(()=>{
      timer=null;
      if(shouldPlay()||!graph||disposed)return;
      const current=graph.context;
      try{Promise.resolve(current.suspend()).then(()=>{
        if(shouldPlay()&&graph?.context===current)void resume();
      }).catch(()=>{});}catch{/* background or a rolling Safari state */}
    },LIMIT.suspendMs);
    timer?.unref?.();
  }
  function reconcile({force=false,skipResume=false}={}){
    const on=shouldPlay(),changed=gate!==on;
    gate=on;
    if(!graph)return;
    if(on){
      cancelTimer();
      if(graph.context.state==='running'){
        smoothTo(graph.master.gain,volume,graph.context.currentTime,.026);
        applyFrame(changed||force);
      }else if((changed||force)&&!skipResume){
        void resume();
      }
    }else{
      smoothTo(graph.master.gain,0,graph.context.currentTime,.019);
      if(changed){
        const t=graph.context.currentTime;
        graph.cueLevel.gain.cancelScheduledValues(t);
        graph.cueLevel.gain.setTargetAtTime(0,t,.018);
        for(const row of graph.rivals){
          row.id=null;
          smoothTo(row.level.gain,0,t,.034);
        }
      }
      if(!requested||hidden)scheduleSleep();
      else cancelTimer();
    }
  }
  function cueNow(cue){
    if(!cue||(cue.kind!=='red'&&cue.kind!=='resume'&&cue.kind!=='augment')||
      !(typeof cue.token==='string'||Number.isFinite(cue.token)))return;
    const augment=cue.kind==='augment'&&Object.hasOwn(AUGMENT_CUE,cue.type)?AUGMENT_CUE[cue.type]:null;
    if(cue.kind==='augment'&&!augment)return;
    if(cue.kind==='red'&&!(Number.isInteger(cue.lit)&&cue.lit>=1&&cue.lit<=5))return;
    const signature=cue.kind+':'+String(cue.token);
    if(heard.has(signature))return;
    heard.add(signature);
    if(heard.size>24)heard.delete(heard.values().next().value);
    if(!gate||!graph||graph.context.state!=='running')return;
    const t=graph.context.currentTime+.004,f=graph.cue.frequency,v=graph.cueLevel.gain;
    f.cancelScheduledValues(t);v.cancelScheduledValues(t);
    v.setValueAtTime(0,t);
    if(cue.kind==='red'){
      // One identical short, original tone per new red lamp. Lights-out
      // intentionally has no signal tone; only the live race mix continues.
      f.setValueAtTime(880,t);
      v.linearRampToValueAtTime(.126,t+.009);
      v.setValueAtTime(.119,t+.031);
      v.exponentialRampToValueAtTime(.0003,t+.075);
      v.setValueAtTime(0,t+.082);
    }else if(augment){
      // Same already-unlocked race osc/bus; shaped short envelopes, no assets,
      // no additional voice, no queued/deferred graph creation.
      const [first,last,duration,peak]=augment;
      f.setValueAtTime(first,t);
      f.setValueAtTime(last,t+duration*.50);
      v.linearRampToValueAtTime(peak,t+.011);
      v.setValueAtTime(peak*.82,t+duration*.56);
      v.exponentialRampToValueAtTime(.0003,t+duration-.004);
      v.setValueAtTime(0,t+duration);
    }else{
      f.setValueAtTime(659.25,t);
      v.linearRampToValueAtTime(.086,t+.018);
      v.exponentialRampToValueAtTime(.0003,t+.150);
      v.setValueAtTime(0,t+.156);
    }
  }
  function visibility(){
    hidden=!!document?.hidden;
    if(hidden)cancelTest();
    awaitedFrame=true; // don't revive stale motion before the next live snapshot
    reconcile();
  }
  document?.addEventListener?.('visibilitychange',visibility);
  function enable({test=false}={}){
    if(disposed)return Promise.resolve(false);
    const attempt=++activation;
    starting=true;requested=true;muted=false;
    if(!graph){
      let instance=null;
      try{
        instance=createContext();
        if(instance){
          graph=createGraph(instance);
          instance.addEventListener?.('statechange',watchState);
        }
      }catch{
        try{void instance?.close?.()?.catch?.(()=>{});}catch{/* unavailable */}
        graph=null;
      }
      unavailable=!graph;
      if(!graph){requested=false;starting=false;return Promise.resolve(false);}
    }
    // Constructor and native resume happen inside the user's gesture, not
    // after a loading promise (required by touch Safari).
    reconcile({force:true,skipResume:true});
    return resume(true).then(ok=>{
      if(disposed||attempt!==activation||!requested)return false;
      starting=false;
      if(ok)unlocked=true;
      reconcile({force:ok,skipResume:true});
      if(ok&&test)confirmationTone();
      return ok;
    });
  }
  function disable(){
    ++activation;starting=false;requested=false;requiresGesture=false;
    cancelTest();
    reconcile();
  }
  function mute(on=true){
    muted=!!on;
    if(muted)cancelTest();
    reconcile();
  }
  function setVolume(value){
    volume=clamp(safe(value,volume));
    if(volume===0)cancelTest();
    reconcile();
  }
  function setActive(value){
    active=!!value;
    // This is an explicit lifecycle call by the existing race controller.
    awaitedFrame=false;
    reconcile();
  }
  return {
    enable,disable,mute,setVolume,setActive,cancelTest,
    update(next){
      if(disposed||!next||typeof next!=='object')return;
      frame=next;
      active=next.active===true;
      awaitedFrame=false;
      reconcile();
      applyFrame();
      cueNow(next.cue);
    },
    status:()=>({enabled:requested&&unlocked,muted,playing:!!graph&&gate&&graph.context.state==='running',
      needsGesture:requested&&requiresGesture,starting,testing:!!confirmation&&
        confirmation.context.state==='running'&&confirmation.context.currentTime<confirmation.end,volume,available:!unavailable,
      rivalVoices:graph?.rivals.length??0,context:graph?.context.state??null}),
    dispose(){
      if(disposed)return;
      disposed=true;requested=false;active=false;gate=false;starting=false;
      ++activation;++resumeGeneration;
      cancelTimer();cancelTest();
      document?.removeEventListener?.('visibilitychange',visibility);
      if(!graph)return;
      const c=graph.context; c.removeEventListener?.('statechange',watchState);
      for(const source of graph.sources){try{source.stop();}catch{/* already stopped */}}
      graph.master.disconnect();
      try{void c.close().catch(()=>{});}catch{/* unsupported or already closed */}
      graph=null;frame=null;heard.clear();
    },
  };
}
