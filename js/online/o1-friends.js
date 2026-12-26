// 멀티플레이 안의 '친구' 화면. 서버가 준 목록을 보여 주고 누른 일을 요청할 뿐, 관계를 스스로 정하지 않는다.
// 다른 사람의 글자는 모두 textContent로만 넣는다. 보이는 것은 닉네임·스킨·헬멧·친구 코드 네 칸뿐이다.
import {friendLink,readBackupCode,readFriendCode,showFriendCode} from './o1-friend-code.js';
import {cleanPerson} from './o1-people.js';
import {personCard} from './o1-profile.js';
import {copyText} from './o1-copy.js';
const REST=' 방 만들기와 코드 참가는 그대로 할 수 있어요.';
export const FRIEND_WHY=Object.freeze({
  'no-address':'온라인 서버 주소가 아직 설정되지 않았어요.',
  offline:'인터넷에 연결되어 있지 않아요. 인터넷이 돌아오면 다시 해 주세요.',
  blocked:'친구 서버에 닿지 못했어요. 잠시 뒤 다시 해 주세요.'+REST,
  'friends-off':'지금은 친구 기능을 쉬고 있어요. 친구 목록은 지워지지 않아요.'+REST,
  'friends-busy':'친구 서버가 요청을 받지 못했어요. 잠시 뒤 다시 해 주세요.'+REST,
  'friends-daily':'오늘 친구 기능 사용량이 다 찼어요. 오전 9시(한국 시간)부터 다시 쓸 수 있어요.'+REST,
  'friends-new-limit':'오늘은 새 온라인 ID를 더 만들 수 없어요. 오전 9시(한국 시간)부터 다시 만들 수 있어요.'+REST,
  'place-new-limit':'이 인터넷에서는 오늘 새 온라인 ID를 많이 만들었어요. 오전 9시(한국 시간)부터 다시 만들 수 있어요.'+REST,
  'too-many-tries':'짧은 시간에 너무 여러 번 했어요. 10분쯤 뒤에 다시 해 주세요.',
  'signed-out':'이 기기의 온라인 ID 연결이 끊겼어요. 백업 코드를 넣으면 되찾을 수 있어요.',
  'no-storage':'이 브라우저가 저장을 막고 있어서 온라인 ID를 쓸 수 없어요. 개인 정보 보호(시크릿) 창이면 보통 창에서 열어 주세요.',
  'bad-code':'코드를 읽을 수 없어요. 친구 코드는 AGP-ABCD-EFGH 모양이에요. 숫자 0·1과 글자 I·L·O·U는 쓰지 않아요.',
  'no-such-code':'그런 친구 코드가 없어요. 친구에게 코드를 다시 받아 주세요.',
  'own-code':'내 친구 코드예요. 친구의 코드를 넣어 주세요.','already-friends':'이미 친구예요.','already-sent':'이미 신청했어요. 친구가 수락하면 친구 목록에 나와요.',
  'you-blocked':'내가 차단한 사람이에요. 신청하려면 먼저 차단을 풀어 주세요.','already-blocked':'이미 차단했어요.',
  'friends-full':'친구가 50명이라 더 추가할 수 없어요.','their-friends-full':'상대의 친구 목록이 꽉 차서 친구가 될 수 없어요.',
  'sent-full':'답을 기다리는 신청이 20개예요. 안 쓰는 신청을 취소한 뒤 다시 해 주세요.','their-inbox-full':'상대에게 밀린 신청이 많아요. 나중에 다시 해 주세요.',
  'blocks-full':'차단은 100명까지 할 수 있어요.','not-found':'이미 바뀐 내용이에요. 목록을 새로 불러왔어요.',
  'wrong-backup':'맞는 백업 코드가 아니에요. 새 코드를 만들었다면 옛 코드는 쓸 수 없어요.'});
const TABS=[['friends','친구'],['requests','신청'],['blocked','차단'],['id','내 ID']];
const REFRESH_MS=30_000; // 제안: 화면으로 돌아왔을 때 이보다 자주 다시 묻지 않는다
const el=(tag,props={},...kids)=>{const n=Object.assign(document.createElement(tag),props);n.append(...kids);return n;};

// opener: 첫 화면의 '친구' 버튼, onToggle(열림): 첫 화면을 가리거나 되돌린다
export function createFriends({root,opener,api,page=()=>location.href,onToggle,now=()=>performance.now()}){
  let data=null,tab='friends',ask=null,busy=false,open=false,at=-Infinity,turn=0;const drafts={};
  const say=(text='',bad=false)=>{line.textContent=text;line.toggleAttribute('data-bad',bad);};
  const button=(text,act,{cls='',name}={})=>{const b=el('button',{type:'button',textContent:text,className:cls,disabled:busy});if(name)b.setAttribute('aria-label',name+' '+text);b.onclick=()=>act(b);return b;};
  const line=el('p',{id:'o1-friends-say'});line.setAttribute('role','status');
  const tabs=el('div',{id:'o1-friends-tabs'}),body=el('div',{id:'o1-friends-body'}),head=el('header',{id:'o1-friends-head'});
  body.dataset.scroll='';tabs.setAttribute('role','group');tabs.setAttribute('aria-label','친구 화면 고르기');
  const title=el('h2',{textContent:'친구',tabIndex:-1}),again=el('button',{type:'button',id:'o1-friends-refresh',textContent:'새로 고침',onclick:()=>refresh(true)});
  head.append(title,line,again,el('button',{type:'button',id:'o1-friends-close',textContent:'멀티플레이로',onclick:()=>{close();opener.focus();}}));
  root.append(head,tabs,body);

  // 요청 하나. 답이 늦게 와도 그사이 닫거나 다른 일을 한 화면을 덮어쓰지 않는다.
  async function call(action,more){
    if(busy)return null;
    busy=true;const mine=++turn;paint();
    let r;try{r=await api.ask(action,more);}catch{r={reason:'blocked'};}
    busy=false;
    if(r.me){data=r;at=now();}
    if(r.reason==='signed-out'||r.deleted)data=null;
    if(mine!==turn)r=null;
    paint();return r;
  }
  const fail=r=>say(FRIEND_WHY[r.reason]??'요청이 되지 않았어요. 잠시 뒤 다시 해 주세요.',true);
  // done: 잘됐을 때 보여 줄 말
  async function act(action,more,done){
    const r=await call(action,more);if(!r)return null;
    if(r.reason){if(r.reason==='not-found'){const s=await call('state');if(!s||s.reason)return r;}fail(r);return r;}
    say(typeof done==='function'?done(r):done);return r;
  }
  async function refresh(byUser=false){
    if(!api.has()||busy)return;
    if(!byUser&&now()-at<REFRESH_MS)return;
    const r=await call('state');if(!r)return;
    if(r.reason){if(open)fail(r);}else if(open&&byUser)say('새로 불러왔어요.');
  }
  // 확인을 한 번 더 받는다. 아니요를 누르거나 Esc를 누르면 아무 일도 하지 않는다.
  function confirm(q){ask=q;say();paint();(body.querySelector('[data-no]')??title).focus();}
  const settle=()=>{ask=null;paint();title.focus();};
  async function send(text){
    const code=readFriendCode(text);if(!code){fail({reason:'bad-code'});return;}
    if(!api.has()){const made=await call('create');if(!made)return;if(made.reason){fail(made);return;}}
    const r=await act('request',{code:showFriendCode(code)},r=>r.result==='friends'?'서로 신청해서 바로 친구가 됐어요!':'친구 신청을 보냈어요. 친구가 수락하면 목록에 나와요.');
    if(r&&!r.reason){drafts['o1-friend-input']='';tab=r.result==='friends'?'friends':'requests';}
    paint();return r;
  }
  async function backup(){
    const r=await call('backup');if(!r)return;
    // 답을 못 받았어도 서버에서는 바뀌었을 수 있다.
    if(r.reason){if(['blocked','friends-busy'].includes(r.reason))say('백업 코드를 받지 못했어요. 전에 만든 코드도 안 될 수 있으니 인터넷을 확인하고 다시 만들어 주세요.',true);else fail(r);return;}
    ask={kind:'backup',code:r.backupCode};say();paint();title.focus();
  }
  async function restore(code,yes=false){
    const r=await call('restore',{code,...(yes?{confirm:true}:{})});if(!r)return;
    if(r.reason==='confirm-switch'){confirm({kind:'switch',code,from:r.from,to:r.to,lost:r.lost===true});return;}
    if(r.reason){ask=null;paint();fail(r);return;}
    ask=null;delete drafts['o1-backup-input'];tab='friends';say('온라인 ID를 이어서 써요. 싱글 기록은 이 기기의 것 그대로예요.');paint();title.focus();
  }
  function question(text,yes,go,{danger=true,extra=[]}={}){
    const no=button('취소',settle);no.dataset.no='';
    return el('div',{className:'o1-ask'},el('p',{textContent:text}),...extra,el('div',{className:'o1-ask-buttons'},button(yes,go,{cls:danger?'o1-act-danger':'o1-act-main'}),no));
  }
  const then=(action,more,done)=>async()=>{const r=await act(action,more,done);if(r){ask=null;paint();title.focus();}};
  function asking(){
    const q=ask,p=q.person;
    if(q.kind==='link')return question('이 친구에게 신청할까요?','친구 신청 보내기',async()=>{const r=await send(q.code);if(r)ask=null;paint();title.focus();},{danger:false,
      extra:[el('strong',{className:'o1-big-code',textContent:showFriendCode(q.code)}),...(api.has()?[]:[el('p',{className:'o1-small',textContent:'처음이라 온라인 ID가 함께 만들어져요. 이메일이나 이름은 받지 않아요.'})])]});
    if(q.kind==='unfriend')return question(p.nickname+' 님을 친구에서 삭제할까요? 상대 목록에서도 사라져요.','친구 삭제',then('unfriend',{code:p.code},'친구에서 삭제했어요.'),{extra:[row(p)]});
    if(q.kind==='block')return question(p.nickname+' 님을 차단할까요? 친구였다면 친구에서 빠지고, 이 사람의 신청이 보이지 않아요. 차단했다는 것은 상대에게 알리지 않아요.','차단하기',then('block',{code:p.code},'차단했어요. 차단 칸에서 풀 수 있어요.'),{extra:[row(p)]});
    if(q.kind==='cutoff')return question('이 기기만 남기고 다른 기기의 연결을 모두 끊을까요? 백업 코드로는 다시 들어올 수 있어요. 코드를 남이 알게 됐다면 새 백업 코드를 먼저 만들어 주세요.','다른 기기 모두 끊기',then('cutoff',{},'다른 기기를 모두 끊었어요.'));
    if(q.kind==='delete')return question('온라인 ID를 지울까요? 친구, 신청, 차단, 백업 코드가 모두 사라지고 되돌릴 수 없어요. 싱글 기록과 시즌은 그대로 남아요.','온라인 ID 지우기',async()=>{
      const r=await act('delete',{confirm:true},'온라인 ID를 지웠어요. 싱글 기록은 그대로예요.');if(r){ask=null;tab='friends';paint();title.focus();}});
    if(q.kind==='renew')return question('새 백업 코드를 만들까요? 전에 만든 코드는 더 이상 쓸 수 없어요.','새 코드 만들기',backup,{danger:false});
    if(q.kind==='switch')return question(q.lost?'이 기기의 온라인 ID가 바뀌어요. 지금 ID는 백업 코드가 없고 다른 기기도 없어서, 바꾸면 다시 돌아올 수 없어요.':'이 기기의 온라인 ID가 바뀌어요. 지금 ID는 지워지지 않아요.','바꾸기',()=>restore(q.code,true),{danger:q.lost,
      extra:[el('div',{className:'o1-switch'},row(q.from,[],'지금'),row(q.to,[],'바뀐 뒤')),el('p',{className:'o1-small',textContent:'친구 목록은 바뀐 ID의 것으로 나와요. 싱글 기록은 옮기거나 지우지 않아요.'})]});
    // 백업 코드는 서버에도 원래 글자로 남지 않는다. 여기서 한 번만 보인다.
    const shown=el('strong',{className:'o1-big-code',id:'o1-backup-code',textContent:q.code});
    return el('div',{className:'o1-ask'},el('p',{textContent:'백업 코드예요. 지금 한 번만 보여요. 메모장이나 종이에 적어 두세요. 이 코드를 아는 사람은 내 온라인 ID를 쓸 수 있으니 친구에게도 알려 주지 마세요.'}),shown,
      el('div',{className:'o1-ask-buttons'},button('백업 코드 복사',b=>copyText(q.code,b,'백업 코드 복사',body),{cls:'o1-act-main'}),button('적어 뒀어요',()=>{say('백업 코드를 만들었어요.');settle();})));
  }
  function row(raw,buttons=[],tag=''){
    const code=typeof raw?.code==='string'?raw.code:'',card=personCard(cleanPerson(raw),{tag,note:code});
    return el('div',{className:'o1-friend-item'},card,...(buttons.length?[el('div',{className:'o1-friend-buttons'},...buttons)]:[]));
  }
  const list=(name,rows,make,empty)=>[el('h3',{textContent:name+(rows.length?' '+rows.length:'')}),...(rows.length?rows.map(make):[el('p',{className:'o1-small',textContent:empty})])];
  function start(){
    // 온라인 ID가 아직 없다. 화면을 여는 것만으로는 만들지 않는다.
    return [...(api.lost()?[el('p',{className:'o1-lost',textContent:FRIEND_WHY['signed-out']})]:[]),el('p',{textContent:'친구를 추가하려면 온라인 ID가 필요해요. 이메일, 전화번호, 이름은 받지 않아요. 친구에게는 닉네임, 차량 스킨, 헬멧, 친구 코드만 보여요.'}),
      button('온라인 ID 만들기',async()=>{const r=await call('create');if(!r)return;if(r.reason)fail(r);else say('온라인 ID를 만들었어요.');title.focus();},{cls:'o1-act-main'}),el('h3',{textContent:'다른 기기에서 쓰던 ID가 있나요?'}),restoreForm()];
  }
  function form(id,label,holder,go,text){
    const input=el('input',{id,placeholder:holder,maxLength:200,spellcheck:false,autocomplete:'off',value:drafts[id]??'',oninput:()=>{drafts[id]=input.value;}});input.setAttribute('autocapitalize','characters');input.setAttribute('enterkeyhint','send');
    const f=el('form',{className:'o1-friend-form'},el('label',{htmlFor:id,textContent:label}),input,el('button',{type:'submit',className:'o1-act-main',textContent:text,disabled:busy}));
    f.onsubmit=e=>{e.preventDefault();if(busy)return;const v=input.value;input.blur();go(v);};return f;
  }
  const restoreForm=()=>form('o1-backup-input','백업 코드','AGB-…',v=>{const code=readBackupCode(v);if(!code)say('백업 코드를 읽을 수 없어요. AGB로 시작하는 24글자를 모두 넣어 주세요.',true);else restore(code);},'이 ID 쓰기');
  function mine(){
    const code=data.me.code,url=friendLink(page(),readFriendCode(code)),kids=[el('span',{textContent:'내 친구 코드'}),el('strong',{id:'o1-my-code',textContent:code}),
      button('코드 복사',b=>copyText(code,b,'코드 복사',body)),button('링크 복사',b=>copyText(url,b,'링크 복사',body))];
    if(typeof navigator.share==='function')kids.push(button('공유',async()=>{try{await navigator.share({title:'증강 GP 친구',text:'증강 GP에서 친구 해요! 친구 코드 '+code,url});}catch(e){if(e?.name!=='AbortError')say('공유 창을 열지 못했어요. 링크 복사를 눌러 주세요.',true);}}));
    return el('div',{id:'o1-my-friend'},...kids);
  }
  function content(){
    const d=data,person=(kind,p)=>()=>confirm({kind,person:p});
    if(tab==='friends'){
      const out=[mine(),form('o1-friend-input','친구 코드나 링크','AGP-ABCD-EFGH',send,'친구 신청')];
      if(!d.me.backup)out.push(el('div',{className:'o1-nudge'},el('span',{textContent:'백업 코드를 만들어 두세요. 없으면 브라우저 기록을 지우거나 기기를 바꿨을 때 친구를 되찾을 수 없어요.'}),button('백업 코드 만들기',backup)));
      if(d.received.length)out.push(el('div',{className:'o1-nudge'},el('span',{textContent:'받은 친구 신청이 '+d.received.length+'개 있어요.'}),button('신청 보기',()=>{tab='requests';paint();})));
      return [...out,...list('친구',d.friends,p=>row(p,[button('삭제',person('unfriend',p),{name:p.nickname}),button('차단',person('block',p),{name:p.nickname})]),'아직 친구가 없어요. 내 코드나 링크를 친구에게 보내거나, 친구에게 받은 코드를 위 칸에 넣어 신청하세요. 친구가 수락하면 여기에 나와요.')];
    }
    if(tab==='requests')return [...list('받은 신청',d.received,p=>row(p,[button('수락',()=>act('accept',{code:p.code},p.nickname+' 님과 친구가 됐어요!'),{cls:'o1-act-main',name:p.nickname}),button('거절',()=>act('reject',{code:p.code},'신청을 거절했어요. 상대에게 따로 알리지 않아요.'),{name:p.nickname}),button('차단',person('block',p),{name:p.nickname})]),'받은 신청이 없어요.'),
      ...list('보낸 신청',d.sent,p=>row(p,[button('신청 취소',()=>act('cancel',{code:p.code},'신청을 취소했어요.'),{name:p.nickname})]),'보낸 신청이 없어요.')];
    if(tab==='blocked')return list('차단한 사람',d.blocked,p=>row(p,[button('차단 해제',()=>act('unblock',{code:p.code},'차단을 풀었어요. 친구가 되려면 다시 신청해야 해요.'),{name:p.nickname})]),'차단한 사람이 없어요. 차단하면 그 사람의 신청이 보이지 않아요. 상대에게는 알리지 않아요.');
    return [mine(),el('h3',{textContent:'백업 코드'}),el('p',{className:'o1-small',textContent:d.me.backup?'백업 코드가 있어요. 잊어버렸다면 새로 만들어 주세요. 새로 만들면 전 코드는 쓸 수 없어요.':'아직 없어요. 다른 기기에서도 같은 친구 목록을 쓰거나, 기록이 지워졌을 때 되찾는 데 필요해요.'}),
      button(d.me.backup?'새 백업 코드 만들기':'백업 코드 만들기',()=>d.me.backup?confirm({kind:'renew'}):backup(),{cls:d.me.backup?'':'o1-act-main'}),
      el('h3',{textContent:'다른 ID로 바꾸기'}),restoreForm(),
      el('h3',{textContent:'연결된 기기 '+d.me.devices+'대'}),button('다른 기기 모두 끊기',()=>confirm({kind:'cutoff'})),
      el('h3',{textContent:'온라인 ID 삭제'}),button('온라인 ID 지우기',()=>confirm({kind:'delete'}),{cls:'o1-act-danger'})];
  }
  function badge(){
    const n=data?.received.length??0;opener.querySelector('small').textContent=n?'받은 신청 '+n+'개':'추가하고 관리하기';opener.toggleAttribute('data-new',n>0);
  }
  function paint(){
    badge();if(!open)return;
    // 다시 그려도 적던 칸의 커서와 밀어 둔 자리를 지킨다.
    const was=document.activeElement,id=body.contains(was)?was.id:'',inside=body.contains(was),top=body.scrollTop;
    root.toggleAttribute('aria-busy',busy);root.setAttribute('aria-busy',String(busy));again.hidden=!data||!!ask;again.disabled=busy;
    tabs.hidden=!data||!!ask;
    tabs.replaceChildren(...TABS.map(([key,name])=>{
      const n=!data?0:{friends:data.friends.length,requests:data.received.length}[key]??0,b=el('button',{type:'button',textContent:name+(n?' '+n:''),onclick:()=>{tab=key;say();paint();body.scrollTop=0;tabs.querySelector('[data-tab='+key+']').focus();}});
      b.dataset.tab=key;b.setAttribute('aria-pressed',String(tab===key));return b;}));
    body.replaceChildren(...(ask?[asking()]:data?content():api.has()?[el('p',{className:'o1-small',textContent:busy?'친구 목록을 불러오고 있어요.':'친구 목록을 불러오지 못했어요.'}),...(busy?[]:[button('다시 불러오기',()=>refresh(true),{cls:'o1-act-main'})])]:start()));
    body.scrollTop=top;
    if(inside)((id&&document.getElementById(id))||title).focus({preventScroll:true});
  }
  function show(){open=true;root.hidden=false;onToggle(true);}
  function close(){if(!open)return;open=false;turn++;ask=null;for(const k in drafts)delete drafts[k];say();body.replaceChildren();root.hidden=true;onToggle(false);badge();}
  opener.onclick=()=>{ask=null;say();show();paint();title.focus();refresh();};
  root.addEventListener('keydown',e=>{if(e.key!=='Escape'||busy)return;e.preventDefault();if(ask?.kind==='backup')return;if(ask)settle();else{close();opener.focus();}});
  badge();
  return {close,isOpen:()=>open,refresh:()=>refresh(),
    // 친구 링크. 여는 것만으로는 아무것도 보내지 않고, 버튼을 눌러야 신청한다.
    invite(code){show();if(code)confirm({kind:'link',code});else{ask=null;paint();say('친구 링크가 잘렸거나 잘못됐어요. 친구에게 링크를 다시 받거나 코드를 넣어 주세요.',true);}refresh();}};
}
