// 온라인 주행 화면의 자동 화질과 '왜 끊기는지' 판단. 순수 계산이고 물리·입력·서버와 무관하다. 값은 모두 제안이다.
// 화질은 느린 기기에서 내려가기만 한다. 화면을 새로 열기 전에는 다시 올리지 않아 오르내리지 않는다.
export const QUALITY=Object.freeze({slowFps:45,windowMs:2000,slowWindows:2,settleMs:1000,gapMs:3000,caps:Object.freeze([1.5,1.25,1,.75])});
export const NET=Object.freeze({lateMs:120,quietMs:700,windowMs:2000,look:5,bad:2,calm:4});
export const NOTE_MS=6000;

export function createAutoQuality({enabled=true}={}){
  let at=0,mirror=true,kept=false,last=null,from=0,start=null,frames=0,slow=0,fps=null,loweredAt=null;
  const restart=t=>{last=t;from=t+QUALITY.settleMs;start=null;frames=0;slow=0;};
  // 다음 단계. 기기 배율이 낮아 그대로인 단계는 건너뛴다(배율 1인 PC는 1.5·1.25·1이 모두 같다).
  function lower(dpr,hasMirror){
    const now=Math.min(dpr,QUALITY.caps[at]),next=QUALITY.caps.findIndex((cap,i)=>i>at&&Math.min(dpr,cap)<now-1e-6);
    if(next>0){at=next;return 'resolution';}
    if(mirror&&!kept&&hasMirror){mirror=false;return 'mirror';}
    return null;
  }
  return {
    get cap(){return QUALITY.caps[at];},
    // 실제로 그린 경기 장면마다 부른다. 화질을 내려야 하면 무엇을 내릴지 돌려준다.
    frame(t,{dpr=1,hasMirror=true}={}){
      if(last===null||t-last>QUALITY.gapMs){restart(t);return null;}
      last=t;if(t<from)return null;
      if(start===null){start=t;frames=0;return null;}
      frames++;if(t-start<QUALITY.windowMs)return null;
      fps=frames*1000/(t-start);start=t;frames=0;
      slow=fps<QUALITY.slowFps?slow+1:0;
      if(!enabled||slow<QUALITY.slowWindows)return null;
      const change=lower(dpr,hasMirror);slow=0;
      if(change){loweredAt=t;restart(t);}
      return change;
    },
    // 사람이 거울을 직접 켜면 그 뒤로 자동으로 끄지 않는다.
    keepMirror(){kept=true;mirror=true;},
    // 정지·선택·숨김: 이 사이의 시간은 느린 것으로 세지 않는다.
    pause(){last=null;},
    // 낮춘 직후와, 낮췄는데도 계속 느린 동안만 알린다.
    note:t=>loweredAt!==null&&(t-loweredAt<NOTE_MS||fps!==null&&fps<QUALITY.slowFps),
    state:()=>({level:at+Number(!mirror),cap:QUALITY.caps[at],mirrorOff:!mirror,recentFps:fps===null?null:Math.round(fps*10)/10}),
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
