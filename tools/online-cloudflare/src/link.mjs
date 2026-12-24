// Cloudflare 서버 소켓을 공용 방 처리기의 link로 바꾼다. 네이티브 ping과 대기열 크기 정보는 없다.
export function bindSocket(ws,connect,{onOver=()=>{},onMessage=()=>{}}={}){
  let open=true,done=false,peer=null;
  const over=code=>{open=false;if(done)return;done=true;peer?.closed(code);onOver();};
  const link={isOpen:()=>open,buffered:()=>0,
    send:text=>{try{ws.send(text);}catch{queueMicrotask(()=>over(1006));}},
    // 상대가 응답하지 않아도 자리는 바로 정리한다.
    close:(code,reason)=>{if(!open)return;open=false;try{ws.close(code,reason);}catch{}queueMicrotask(()=>over(code));},
    terminate:()=>link.close(1011,'connection lost')};
  peer=connect(link);
  ws.addEventListener('message',e=>{
    if(!open)return;
    const text=typeof e.data==='string';
    peer.message(text?e.data:new Uint8Array(),!text);onMessage();
  });
  ws.addEventListener('close',e=>{if(open)try{ws.close(1000);}catch{}over(e.code??1006);});
  ws.addEventListener('error',()=>{if(open){peer.error();over(1006);}});
  return link;
}
