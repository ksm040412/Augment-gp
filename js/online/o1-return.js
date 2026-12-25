// 끊긴 뒤 같은 차로 돌아오는 판단만 한다. 화면·소켓을 모른다. 시간 값은 유예(서버 규칙) 말고는 모두 제안이다.
export const GRACE_MS=15000,LOBBY_GRACE_MS=120000,WAIT_GRACE_MS=10*60000,DONE_GRACE_MS=30*60000; // room.mjs의 재접속 유예(경기 중, 대기실, 혼자 친구를 기다리는 대기실)와 같은 값. 완주한 차는 방이 열려 있는 동안(최대 30분) 돌아올 수 있다
export const RETURN=Object.freeze({firstMs:300,retryMs:2000,attemptMs:6000,maxTries:12,windowMs:60000});
// 저절로 끊긴 이유. 직접 해제(manual)와 장면 준비 실패(scene)는 넣지 않는다.
const SELF=new Set(['hidden','offline','closed','heartbeat','blocked','timeout','socket-error','server-backpressure','server-busy']);
// 서버가 아직 끊김을 모르면(신호가 최대 10초 늦음) 잠깐 invalid-seat로 거절한다. 유예 안에서는 다시 물어본다.
const AGAIN=new Set([...SELF,'invalid-seat']);
const CAUSE={hidden:'다른 앱이나 화면으로 넘어가서 연결이 끊겼어요.',offline:'인터넷 연결이 끊겼어요.',
  manual:'진단 창에서 직접 연결을 해제했어요.',webgl:'3D 화면이 멈춰서 연결을 끊었어요.',scene:'3D 화면을 열지 못해서 연결을 끊었어요.',
  heartbeat:'서버가 한동안 답하지 않아 연결이 끊겼어요.',timeout:'서버가 한동안 답하지 않아 연결이 끊겼어요.',
  backpressure:'인터넷이 느려서 연결이 끊겼어요.','send-failed':'인터넷이 느려서 연결이 끊겼어요.','server-backpressure':'인터넷이 느려서 연결이 끊겼어요.'};
export const causeText=reason=>CAUSE[reason]??'서버와의 연결이 갑자기 끊겼어요.';

export function createReturn({lostFor,resume,visible=()=>true,online=()=>true,now=()=>performance.now(),
  later=(f,ms)=>setTimeout(f,ms),cancel=clearTimeout}){
  let cause=null,auto=false,busyAt=null,timer=null,tries=[],finished=false,completed=false,grace=GRACE_MS;
  const stop=()=>{if(timer!==null)cancel(timer);timer=null;};
  const inGrace=()=>{const t=lostFor();return t!==null&&t<grace;};
  const spare=()=>{tries=tries.filter(t=>now()-t<RETURN.windowMs);return tries.length<RETURN.maxTries;};
  const can=()=>cause!==null&&auto&&busyAt===null&&visible()&&online()&&inGrace()&&spare();
  function plan(ms){
    stop();if(!can())return;
    timer=later(()=>{timer=null;if(can()){tries.push(now());resume();}},ms);
  }
  return {
    // 달리던 연결이 끊겼다. allow: 원래는 자동이 아닌 이유도 이번만 자동으로 돌아간다(화면 전환 직후의 3D 멈춤).
    lost(reason,{allow=false,ended=false,lobby=false,alone=false,done=false}={}){
      grace=done?DONE_GRACE_MS:lobby?(alone?WAIT_GRACE_MS:LOBBY_GRACE_MS):GRACE_MS;busyAt=null;finished=ended||done;completed=done;cause=!online()&&reason!=='manual'&&SELF.has(reason)&&reason!=='hidden'?'offline':reason;
      auto=allow||SELF.has(reason);plan(RETURN.firstMs);
    },
    // 재접속 시도가 실패했다. 다시 해도 소용없는 이유면 자동 시도를 멈춘다.
    failed(reason,{allow=false}={}){
      busyAt=null;if(cause===null)return;
      if(!allow&&!AGAIN.has(reason))auto=false;
      if(reason==='hidden'||reason==='offline')cause=reason;
      plan(RETURN.retryMs);
    },
    connecting(){stop();busyAt??=now();},
    clear(){stop();cause=null;auto=false;busyAt=null;finished=false;}, // 연결됨 또는 방을 나감
    comeBack(){if(cause!==null&&busyAt===null)plan(0);}, // 화면이 다시 보이거나 인터넷이 돌아옴
    byUser(){if(cause!==null)auto=true;stop();},
    // 한 번의 시도가 오래 멈춰 유예를 다 쓰지 않게 한다.
    stuck:()=>cause!==null&&busyAt!==null&&now()-busyAt>=RETURN.attemptMs,
    view(){
      if(cause===null)return null;
      const lost=lostFor(),left=lost===null?0:Math.max(0,grace-lost),busy=busyAt!==null;
      const expired=left<=0&&!finished;
      const next=busy?'같은 차에 다시 연결하고 있어요.':finished&&left<=0?'경기는 이미 끝났어요. 결과를 다시 보려면 아래 버튼을 눌러 주세요.':
        expired&&grace>GRACE_MS?'돌아올 수 있는 '+grace/60000+'분이 지나 자리가 비워졌어요. 방을 나가 새로 시작해 주세요.':
        expired?'돌아올 수 있는 15초가 지났어요. 이 경기는 끝났을 거예요. 방을 나가 새로 시작해 주세요.':
        auto&&!online()?'인터넷이 돌아오면 같은 차에 자동으로 다시 연결해요.':
        auto&&!visible()?'이 화면으로 돌아오면 같은 차에 자동으로 다시 연결해요.':
        auto&&timer!==null?'같은 차에 자동으로 다시 연결할게요.':'같은 차로 돌아오려면 아래 버튼을 눌러 주세요.';
      return {cause,busy,expired,text:causeText(cause)+(completed?' 완주 기록은 그대로예요.':'')+' '+next,seconds:finished||left<=0?null:Math.ceil(left/1000)};
    },
  };
}
