// 온라인 주행 화면의 자동 화질과 '왜 끊기는지' 판단. 순수 계산이고 물리·입력·서버와 무관하다. 값은 모두 제안이다.
// 느리면 한 단계씩 낮춰 보고, 빨라지지 않으면 되돌리고 그만둔다(저전력 모드처럼 30FPS로 묶인 기기).
// 해상도가 소용없으면 그만두기 전에 처음 해상도에서 거울만 꺼 본다. 거울 때문에 느린 기기는 끈 채로 둔다.
// 오래 빠르면 한 번만 한 단계 올려 본다. 올리기, 되돌리기, 거울 시험, 처음 화질 확인이 모두 한 번뿐이라 오르내림이 되풀이되지 않는다.
export const QUALITY=Object.freeze({slowFps:45,windowMs:2000,slowWindows:2,settleMs:1000,gapMs:3000,caps:Object.freeze([1.5,1.25,1,.75]),gain:1.1,fastFps:48,raiseMs:20000});
export const NET=Object.freeze({lateMs:120,quietMs:700,windowMs:2000,look:5,bad:2,calm:4});
export const NOTE_MS=6000;

export function createAutoQuality({enabled=true}={}){
  let at=0,mirror=true,kept=false,last=null,from=0,start=null,frames=0,recent=[],fps=null,loweredAt=null;
  let trial=null,fastMs=0,raised=false,noGain=false,steps=[]; // 낮추기 전 화질들. 맨 뒤가 바로 전 단계다.
  // base: 처음 화질을 다시 재는 중, rear: 처음 해상도에서 거울만 꺼 보는 중. 둘 다 low(효과가 있어 보였던 낮은 해상도)를 기억한다.
  // stopped: 시험이 끝났다. 그 뒤에는 꺼 둔 거울을 한 번 켜 보고(hold = 끈 때의 FPS) 정하는 것만 남는다.
  let mirrorTried=false,base=null,rear=null,stopped=false,rechecked=false,hold=null;
  let proved=false,proof=null; // 다 낮췄는데도 느리면 처음 화질과 한 번 견준다. proof = 견주는 동안 기억해 둔 낮춘 화질
  const restart=t=>{last=t;from=t+QUALITY.settleMs;start=null;frames=0;recent=[];};
  const mean=()=>recent.reduce((a,b)=>a+b,0)/recent.length;
  const undo=()=>{const was=steps.pop(),kind=was.mirror!==mirror?'mirror':'resolution';({at,mirror}=was);return kind;};
  // 다음 해상도 단계. 기기 배율이 낮아 그대로인 단계는 건너뛴다(배율 1인 PC는 1.5·1.25·1이 모두 같다).
  function lowerResolution(dpr){
    const now=Math.min(dpr,QUALITY.caps[at]),next=QUALITY.caps.findIndex((cap,i)=>i>at&&Math.min(dpr,cap)<now-1e-6);
    if(next<0)return false;
    steps.push({at,mirror});at=next;return true;
  }
  const useLow=(low,fps)=>{if(!low||low.fps<=fps*QUALITY.gain)return false;at=low.at;return true;};
  function judge(t,dpr,hasMirror){
    if(stopped)return recheck();
    if(proof){
      const was=proof;proof=null;
      if(was.fps<=mean()*QUALITY.gain){stopped=noGain=true;return null;}
      ({at,steps}=was);if(!was.mirror&&kept)steps.pop();else mirror=was.mirror;
      return mirror?'resolution':'mirror';
    }
    if(base){
      // 처음 화질로 돌아가 다시 쟀다. 앞서 잰 값은 출발 직후의 버벅임일 수 있어 쓰지 않는다.
      const {low}=base,fps=mean();base=null;
      if(!mirrorTried&&mirror&&!kept&&hasMirror&&fps<QUALITY.slowFps){rear={low,fps};mirrorTried=true;mirror=false;return 'mirror';}
      stopped=noGain=true;return useLow(low,fps)?'resolution':null;
    }
    if(rear){
      const {low,fps}=rear,off=mean();rear=null;stopped=true;
      if(off>fps*QUALITY.gain){loweredAt=t;return off<QUALITY.slowFps&&useLow(low,fps)?'resolution':null;}
      mirror=true;noGain=true;useLow(low,fps);return 'mirror';
    }
    if(trial){
      if(mean()>trial.fps*QUALITY.gain)trial=null;
      // 한 단계로는 티가 안 나도 두세 단계면 빨라지는 기기가 있다(화면 주사율에 맞춰 30과 60 사이가 없는 기기, 조금씩만 빨라지는 기기).
      // 그래서 바로 포기하지 않고, 낮추기 시작한 화질과 견주며 남은 해상도 단계까지 본다.
      else if(!trial.mirror&&lowerResolution(dpr)){loweredAt=t;return 'resolution';}
      else{
        let kind;while(steps.length>trial.depth)kind=undo();
        // 처음 화질로 돌아가 한 번 더 잰다. 효과가 있다고 봤던 단계가 남았거나 거울을 아직 안 꺼 봤을 때다.
        const low=steps.length?{at,fps:trial.fps}:null;trial=null;steps=[];
        if(low||!mirrorTried){base={low};at=0;}else stopped=noGain=true;
        return kind;
      }
    }
    if(recent.every(v=>v<QUALITY.slowFps)){
      const depth=steps.length,before=mean();let kind=null;
      if(lowerResolution(dpr))kind='resolution';
      else if(mirror&&!kept&&hasMirror){steps.push({at,mirror});mirror=false;mirrorTried=true;kind='mirror';}
      else if(steps.length&&!proved){proved=true;proof={at,mirror,steps,fps:before};kind=mirror?'resolution':'mirror';at=0;mirror=true;steps=[];return kind;}
      if(kind){trial={depth,fps:before,mirror:kind==='mirror'};loweredAt=t;}
      return kind;
    }
    if(!raised&&steps.length&&fastMs>=QUALITY.raiseMs){raised=true;return undo();}
    return null;
  }
  // 꺼 둔 거울은 딱 한 번 켜 본다. 그래도 느리면(버벅임이 뒤늦게 풀린 것일 수 있다) 바로, 빨라졌으면 오래 빠른 뒤에.
  function recheck(){
    const fps=mean();
    if(hold!==null){
      const was=hold;hold=null;
      if(mirror&&!kept&&fps<QUALITY.slowFps&&was>fps*QUALITY.gain){mirror=false;return 'mirror';}
      noGain=true;return null;
    }
    if(mirror||rechecked||fps>=QUALITY.slowFps&&fastMs<QUALITY.raiseMs)return null;
    rechecked=true;hold=fps;mirror=true;return 'mirror';
  }
  return {
    get cap(){return QUALITY.caps[at];},
    // 실제로 그린 경기 장면마다 부른다. 화질이 바뀌면 무엇이 바뀌었는지('resolution'·'mirror') 돌려준다. 새 값은 cap과 state()에 있다.
    frame(t,{dpr=1,hasMirror=true}={}){
      if(last!==null&&t-last>QUALITY.gapMs){fastMs=0;last=null;}
      if(last===null){restart(t);return null;}
      last=t;if(t<from)return null;
      if(start===null){start=t;frames=0;return null;}
      frames++;const span=t-start;if(span<QUALITY.windowMs)return null;
      fps=frames*1000/span;start=t;frames=0;
      fastMs=fps>=QUALITY.fastFps?fastMs+span:0;
      recent.push(fps);if(recent.length>QUALITY.slowWindows)recent.shift();
      if(!enabled||recent.length<QUALITY.slowWindows)return null;
      const change=judge(t,dpr,hasMirror);
      if(change)restart(t);
      return change;
    },
    // 사람이 거울을 직접 켜면 그 뒤로 자동으로 끄지 않는다.
    keepMirror(){
      kept=true;if(mirror)return;
      if(rear){useLow(rear.low,rear.fps);rear=null;stopped=noGain=true;}
      else if(!stopped){undo();trial=null;}
      mirror=true;
    },
    // 정지·선택·숨김: 이 사이의 시간은 느린 것으로 세지 않는다.
    pause(){last=null;},
    // 낮춘 직후와, 낮췄는데도 계속 느린 동안만 알린다. 낮춰도 소용없어 그만둔 뒤에는 알리지 않는다.
    note:t=>!noGain&&!rear&&(at>0||!mirror)&&(t-loweredAt<NOTE_MS||fps!==null&&fps<QUALITY.slowFps),
    state:()=>({level:at+Number(!mirror),cap:QUALITY.caps[at],mirrorOff:!mirror,noGain,recentFps:fps===null?null:Math.round(fps*10)/10}),
  };
}

// 서버가 제때 보낸 자료가 늦게 닿는 일이 이어지는가. 서버가 늦게 만든 자료와, 내 기기가 멈춰 늦게 읽은 시간은 뺀다.
export function createNetWatch(){
  let last=null,stamp=null,drawn=null,stall=0,start=null,bad=false,rows=[],shown=false;
  const reset=()=>{last=stamp=drawn=start=null;stall=0;bad=false;rows=[];shown=false;};
  return {
    reset,
    snapshot(t,serverNow){
      if(last!==null&&serverNow>=stamp&&t-last-(serverNow-stamp)-stall>NET.lateMs)bad=true;
      last=t;stamp=serverNow;stall=0;
    },
    frame(t){
      if(drawn!==null)stall=Math.max(stall,t-drawn);
      drawn=t;start??=t;
      if(last!==null&&t-last-stall>NET.quietMs)bad=true;
      if(t-start>=NET.windowMs){
        rows.push(bad);if(rows.length>NET.look)rows.shift();start=t;bad=false;
        if(rows.filter(Boolean).length>=NET.bad)shown=true;
        else if(rows.slice(-NET.calm).length===NET.calm&&!rows.slice(-NET.calm).some(Boolean))shown=false;
      }
      return shown;
    },
  };
}
export const troubleText=(net,slow)=>[net&&'인터넷이 불안정해요',slow&&'기기가 느려 화질을 낮췄어요'].filter(Boolean).join(' · ');
