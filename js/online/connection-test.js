// 연결 시험 화면. 싱글플레이 파일에서 부르지 않는다. 접속 키는 결과·주소·저장소에 넣지 않는다.
import {openSocket} from './o1-session.js';
import {requestEntry} from './o1-entry.js';
import {runProbe,PROBE} from './o1-probe.js';
import {serverFor} from './o1-server.js';
const $=id=>document.getElementById(id);
const WHY={
  'invalid-access':'접속 키가 맞지 않아요. 다시 확인해 주세요.','authorization-required':'접속 키를 넣어 주세요.',
  'not-configured':'서버에 접속 키가 아직 저장되지 않았어요. 안내서의 "접속 키 저장" 순서를 해 주세요.',
  'no-server':'이 주소에는 온라인 서버가 없어요. Cloudflare에서 받은 주소로 열어 주세요.',
  'no-address':'온라인 서버 주소가 아직 설정되지 않았어요.','too-many-tries':'틀린 접속 키를 여러 번 넣어서 잠시 막았어요. 10분쯤 뒤에 다시 해 주세요.',
  'room-limit':'지금 다른 시험이 많아요. 잠시 뒤 다시 해 주세요.',
  'daily-limit':'오늘 무료 사용량이 거의 찼어요. 내일 오전 9시(한국 시간) 이후에 다시 해 주세요.',
  'server-busy':'서버가 요청을 받지 못했어요. 오늘 무료 사용량을 다 썼을 수도 있어요.',
  'forbidden-origin':'이 화면 주소는 서버에서 허용되지 않았어요.',
  stopped:'시험 중에 화면이 꺼지거나 바뀌어 멈췄어요. 화면을 켠 채로 다시 해 주세요.'};
const BLOCKED={https:'서버에 닿지 못했어요. 인터넷이 끊겼거나 이 네트워크에서 막은 주소일 수 있어요.',
  live:'서버에는 닿았지만 실시간 연결이 열리지 않았어요. 이 네트워크에서 실시간 연결을 막았을 수 있어요.'};
// 안내 기준(제안): 실기기 결과를 보고 다시 정한다.
const advice=r=>r.drops||r.lost>r.count*.02?'연결이 불안정해요. 다른 Wi-Fi나 휴대폰 데이터에서도 시험해 보세요.':
  r.mean<=80&&r.slow<=150?'1대1 주행 시험을 해 볼 만해요.':'연결은 되지만 지연이 큰 편이에요. 상대 차가 조금 끊겨 보일 수 있어요.';
const ms=v=>Math.round(v)+'ms';
let running=null,text='';
function show(r){
  const known=!!WHY[r.reason],rows=[];
  $('test-verdict').textContent=r.ok?'접속됨':known?'시험하지 못함':'막힘';
  if(r.ok){
    rows.push(['평균 지연',ms(r.mean)],['심할 때 지연',ms(r.slow)+' (가장 느린 순간 '+ms(r.max)+')'],['끊김 횟수',r.drops+'번']);
    if(r.lost)rows.push(['응답 없음',r.lost+'번']);
  }
  if(r.room)rows.push(['서버 위치',r.room]);else if(r.ok)rows.push(['서버 위치','확인 안 됨']);
  if(r.entrance)rows.push(['가까운 접속 지점',r.entrance]);
  const note=r.ok?advice(r):known?WHY[r.reason]:BLOCKED[r.step]??BLOCKED.https;
  $('test-rows').replaceChildren(...rows.flatMap(([k,v])=>{const a=document.createElement('dt'),b=document.createElement('dd');a.textContent=k;b.textContent=v;return [a,b];}));
  $('test-advice').textContent=note;$('test-result').dataset.ok=String(r.ok);$('test-result').hidden=false;
  text=['[증강 GP 온라인 연결 시험]',new Date().toLocaleString('ko-KR'),'결과: '+$('test-verdict').textContent,...rows.map(([k,v])=>k+': '+v),note].join('\n');
  $('test-text').value=text;$('test-text').hidden=true;$('test-copied').textContent='';
}
$('test-start').onclick=async()=>{
  if(running)return;running=new AbortController();
  $('test-start').disabled=true;$('test-result').hidden=true;$('test-progress').hidden=false;$('test-progress').value=0;
  $('test-status').textContent='서버에 연결하고 있어요.';
  let r;
  try{
    r=await runProbe({entry:requestEntry,openSocket,page:location.href,access:$('test-key').value,stop:running.signal,onProgress:p=>{
      $('test-progress').value=p.elapsed;
      $('test-status').textContent='시험 중이에요. '+Math.max(0,Math.ceil(PROBE.seconds-p.elapsed))+'초 남았어요.';
    }});
  }catch{r={ok:false,reason:'blocked',step:'live'};}
  running=null;$('test-start').disabled=false;$('test-progress').hidden=true;$('test-start').textContent='다시 시험하기';
  $('test-status').textContent='시험이 끝났어요.';show(r);$('test-result').scrollIntoView({block:'nearest'});
};
$('test-copy').onclick=async()=>{
  try{await navigator.clipboard.writeText(text);$('test-copied').textContent='복사했어요.';}
  catch{$('test-text').hidden=false;$('test-text').focus();$('test-text').select();$('test-copied').textContent='아래 글을 길게 눌러 복사해 주세요.';}
};
// 비상 스위치: 새 방만 막는다. 열려 있는 방과 돌아오기는 막지 않는다.
async function door(closed){
  const buttons=[...document.querySelectorAll('#door button')],endpoint=serverFor(location.href);
  if(!endpoint){$('door-state').textContent=WHY['no-address'];return;}
  for(const b of buttons)b.disabled=true;$('door-state').textContent='서버에 물어보고 있어요.';
  try{
    const r=await requestEntry({endpoint,action:'switch',access:$('test-key').value,...(closed===undefined?{}:{closed})});
    $('door-state').textContent=(r.closed?'지금은 새 방을 막고 있어요.':'지금은 새 방을 받고 있어요.')+' 열려 있는 방 '+r.rooms+'개.';$('door').dataset.closed=String(r.closed);
  }catch(e){$('door-state').textContent=WHY[e.reason]??BLOCKED.https;}
  for(const b of buttons)b.disabled=false;
}
$('door-check').onclick=()=>door();$('door-close').onclick=()=>door(true);$('door-open').onclick=()=>door(false);
const quit=()=>running?.abort();
document.addEventListener('visibilitychange',()=>{if(document.hidden)quit();});
addEventListener('pagehide',quit);
