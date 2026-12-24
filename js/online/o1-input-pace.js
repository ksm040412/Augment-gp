// 입력 전송 묶음 (제안). 평소에는 바로 보내고, 몰리면 최신 값으로 묶어 평균 초당 20번을 넘지 않게 한다.
// 묶는 동안에도 짧은 조향 탭(누름 → 뗌)은 각각 한 번씩 순서대로 보낸다.
export const PACE=Object.freeze({perSecond:18,burst:3,maxWaiting:4});
const same=(a,b)=>a.steer===b.steer&&a.throttle===b.throttle&&a.brake===b.brake;
export function createInputPace({send,now=()=>performance.now(),later=(f,ms)=>setTimeout(f,ms),cancel=clearTimeout}){
  let tokens=PACE.burst,at=now(),sent=null,waiting=[],timer=null;
  const refill=()=>{const t=now();tokens=Math.min(PACE.burst,tokens+Math.max(0,t-at)*PACE.perSecond/1000);at=t;};
  function pump(){
    timer=null;refill();
    while(waiting.length&&tokens>=1-1e-9){
      const v=waiting.shift();
      if(sent&&same(v,sent))continue;
      if(send(v)===false){waiting=[];sent=null;return;}
      tokens-=1;sent=v;
    }
    if(waiting.length)timer=later(pump,Math.max(1,Math.ceil((1-tokens)*1000/PACE.perSecond)));
  }
  return {
    push(value){
      const v={steer:value.steer,throttle:value.throttle,brake:value.brake},last=waiting.at(-1);
      if(!last)waiting.push(v);
      // 아직 못 보낸 조향 변화(누름·뗌)가 사라지게 되면 덮어쓰지 않고 뒤에 붙인다. 페달만 바뀌면 덮어쓴다.
      else if(last.steer!==v.steer&&last.steer!==((waiting.at(-2)??sent)?.steer??0)&&waiting.length<PACE.maxWaiting)waiting.push(v);
      else waiting[waiting.length-1]=v;
      if(timer===null)pump();
    },
    clear(){if(timer!==null)cancel(timer);timer=null;waiting=[];sent=null;},
    waiting:()=>waiting.length,
  };
}
