// Two physical browsers use one real socket apiece. Recovery credentials live only in this page.
// No gameplay state is authored here: both seats, selection deadline, ticks and receipts come from the server.
window.createPairProbe = function ({el,put,endpoint,health,telemetry,net,stats,event,isBusy,claim,release}) {
  const display=['pair-label','pair-race','pair-peers','pair-count','pair-owned'];
  let current=null;
  const button=(id,enabled)=>{el(id).disabled=!enabled};
  function controls(a){
    const up=!!a?.online;
    button('pair-ready',up&&a.phase==='LOBBY'&&!a.ready);
    if(up)button('stop',false);
    button('pair-drop',up&&!a.ending);button('pair-resume',!!a?.resume&&!a.socket);
    button('pair-end',up&&a.host&&!a.ending);el('pair-forget').hidden=!(a?.resume&&!a.socket);
    el('pair-code').readOnly=!!a;
  }
  function clear(){
    if(current)return;
    display.forEach(id=>put(id,''));el('pair-picks').replaceChildren();controls(null);
  }
  function send(a,m){if(a.socket?.readyState===WebSocket.OPEN)a.socket.send(JSON.stringify(m));}
  function cut(a,reason){
    const s=a.socket;a.socket=null;a.online=false;a.abort?.abort();
    clearTimeout(a.connectTimeout);clearTimeout(a.endTimeout);clearInterval(a.interval);a.pending.clear();
    if(s&&s.readyState<2){try{s.close(1000,reason)}catch{}}
    el('pair-picks').replaceChildren();put('pair-count','');controls(a);
  }
  function done(a,msg){
    if(current!==a)return;
    cut(a,'done');a.resume=null;current=null;release(a);controls(null);
    el('pair-code').value='';put('state',msg);put('pair-label',msg);event(msg);
  }
  function lost(a){
    if(current!==a)return;
    if(!a.resume)return done(a,'연결 실패 · 서버 기동, 접속 키, 네트워크를 확인한 후 재시험하세요.');
    if(a.online){a.drops++;a.lostAt=performance.now()}a.ending=false;
    cut(a,'connection interrupted');
    put('pair-label','연결 중단 · 같은 좌석 재접속을 누르세요.');put('state','연결 끊김 · 15초 유예, 자동 재접속 없음');
    put('results','이 기기 · '+net(stats(a.rtts))+' · 연결 끊김 '+a.drops+'회');event('시험 좌석 연결 중단');
  }
  function updateOffer(a){
    const wrap=el('pair-picks');wrap.replaceChildren();const m=a.offer;
    if(!m||a.phase!=='PICK'||!a.online)return;
    for(const [slot,card] of m.offers.entries()){
      const b=document.createElement('button');b.type='button';b.textContent=card+' 선택';
      b.disabled=!!m.locked||a.pendingPick;
      b.onclick=()=>{if(current!==a||m!==a.offer||a.pendingPick)return;
        a.pendingPick=true;updateOffer(a);send(a,{type:'pick',seq:m.seq,revision:m.revision,slot});};
      wrap.append(b);
    }
    const clock=()=>Math.max(0,(a.deadline-performance.now())/1000).toFixed(1);
    if(!m.locked && m.rolls>0){
      for(const [slot,card] of m.offers.entries()){
        const b=document.createElement('button');b.type='button';b.textContent=card+' 리롤';b.disabled=a.pendingPick;
        b.onclick=()=>{if(current!==a||m!==a.offer||a.pendingPick)return;
          a.pendingPick=true;updateOffer(a);send(a,{type:'reroll',seq:m.seq,revision:m.revision,op:m.op+1,slot});};
        wrap.append(b);
      }
    }
    put('pair-count',m.stage+' · 제한시간 약 '+clock()+'초'+(m.locked?' · 선택 확정':' · 내 후보 중 하나 선택'));
  }
  function open(a,resuming){
    let s;try{s=new WebSocket(a.url.href)}catch{return lost(a)}
    a.socket=s;a.abort=new AbortController();a.pending.clear();
    put('state',resuming?'좌석 재접속 중…':'연결 중… 무료 서버 기동에 약 1분이 걸릴 수 있습니다.');
    put('health','HTTP /healthz 확인 중');health(a,a.url);
    controls(a);a.connectTimeout=setTimeout(()=>lost(a),90000);
    const participate=()=>send(a,resuming?{type:'resume',diagnostic:true,code:a.resume.code,token:a.resume.token}
      :a.mode==='host'?{type:'create',diagnostic:true,aiCount:6}:{type:'join',code:a.joinCode,diagnostic:true});
    s.onopen=()=>{if(s!==a.socket)return;const key=el('access').value;if(key)send(a,{type:'authorize',token:key});else participate();};
    s.onclose=()=>{if(s===a.socket)lost(a)};
    s.onerror=()=>{if(s===a.socket)put('state','WebSocket 연결 오류 · 주소, TLS, 네트워크 확인 필요');};
    s.onmessage=ev=>{
      if(current!==a||s!==a.socket||typeof ev.data!=='string'||ev.data.length>65536)return;
      let m;try{m=JSON.parse(ev.data)}catch{return}if(!m)return;
      if(m.type==='authorized'){participate();return}
      if(m.type==='error'){
        if(resuming&&m.reason==='invalid-seat'&&performance.now()-a.lostAt<15000){
          // The old socket may not have detached on the server yet. Keep, never replace, its credential.
          cut(a,'resume refused');put('state','좌석을 아직 복구할 수 없습니다. 유예 시간 안에 직접 재시도하세요.');return;
        }
        if(m.reason==='stale-stage'||m.reason==='choice-locked'||m.reason==='stale-offer'){
          put('pair-count','선택 시간이 끝났거나 이미 확정됐습니다. 서버 정산을 기다립니다.');return;
        }
        const why={'room-limit':'기존 시험방이 열려 있습니다. 방장이 종료한 뒤 재시험하세요.',
          'invalid-room':'방이 없거나 이미 종료됐습니다. 방 코드를 다시 확인하세요.',
          'invalid-seat':'좌석을 복구할 수 없습니다. 만석 또는 재접속 유예 만료일 수 있습니다.',
          'invalid-access':'접속 키를 확인하세요.','authorization-required':'운영자가 알려준 접속 키가 필요합니다.',
          'not-diagnostic':'진단 전용 방 코드를 입력하세요.'};
        done(a,why[m.reason]||'시험 요청 거절 · 서버 버전과 방 상태를 확인하세요.');return;
      }
      if(m.type==='welcome'){
        if(!m.diagnostic|| (a.resume&&m.runId!==a.resume.runId))return done(a,'같은 진단 전용 방을 확인하지 못했습니다.');
        clearTimeout(a.connectTimeout);a.online=true;a.host=!!m.host;a.car=m.carId;
        a.resume={code:m.code,token:m.token,runId:m.runId};a.phase=m.phase;a.ready=false;a.offer=null;a.pendingPick=false;
        put('pair-label',(a.host?'방장':'참가자')+' · 방 코드 '+m.code+' · 내 좌석 '+a.car);
        el('pair-code').value=m.code;put('state',resuming?'좌석 재접속 성공 · 서버 기록 복원':'서버 연결 성공 · 두 기기 준비를 눌러주세요.');
        event(resuming?'시험 좌석 재접속 성공':'시험방 입장');controls(a);
        const pulse=()=>{
          if(a.socket!==s||!a.online)return;
          const t=performance.now();
          if(a.offer&&a.phase==='PICK')put('pair-count',a.offer.stage+' · 제한시간 약 '+Math.max(0,(a.deadline-t)/1000).toFixed(1)+'초'+(a.offer.locked?' · 선택 확정':''));
          // Take twelve samples in the lobby, then stop. Continue measuring only while the test runs.
          if(a.phase==='FINISHED'||(a.phase==='LOBBY'&&a.sentInLobby>=12)||t-a.lastPing<1000)return;
          a.lastPing=t;if(a.phase==='LOBBY')a.sentInLobby++;
          const id=++a.serial;if(a.pending.size>=12)a.pending.delete(a.pending.keys().next().value);
          a.pending.set(id,t);send(a,{type:'ping',id});
        };
        a.interval=setInterval(pulse,250);pulse();return;
      }
      if(m.type==='diagnosticEnded'&&m.runId===a.resume?.runId){done(a,'시험방 정상 종료 · 바로 재시험할 수 있습니다.');return}
      if(m.type==='abandoned'||m.type==='expired'){done(a,'시험방 만료 · 새 시험방을 만드세요.');return}
      if(!a.online)return;
      if(m.type==='pong'&&a.pending.has(m.id)){
        a.rtts.push(performance.now()-a.pending.get(m.id));a.pending.delete(m.id);
        if(a.rtts.length>60)a.rtts.shift();const n=stats(a.rtts);
        put('results','이 기기 · 최근 '+n.samples+'개 응답 · '+net(n)+' · 연결 끊김 '+a.drops+'회');
        send(a,{type:'diagnosticNetwork',network:{...n,disconnects:a.drops}});
      }else if(m.type==='diagnosticStatus'&&m.runId===a.resume.runId&&Array.isArray(m.seats)){
        put('pair-peers',m.seats.map(p=>(p.carId===a.car?'내 기기':'상대 기기')+' '+p.carId+' · '+(p.connected?'연결':'끊김')+' · '+(p.ready?'준비':'미준비')+(p.selected?' · 선택 확정':'')+'\n'+(p.network?net(p.network)+' · 끊김 '+p.network.disconnects+'회 (기기 보고)':'기기 측정 대기')).join('\n'));
        if(m.phase!=='RACING'&&m.phase!=='FINISHED'){
          put('pair-race','서버 '+m.phase+' · 틱 '+m.tick+' · 차량 8대 · 증강 단계 '+m.seq+'/4');
        }
        const me=m.seats.find(p=>p.carId===a.car);a.ready=!!me?.ready;a.phase=m.phase;controls(a);
      }else if(m.type==='snapshot'){
        a.phase=m.phase;controls(a);
        if((m.tick===0||m.tick-a.tickShown>=12||m.phase!=='RACING')&&Array.isArray(m.cars)){
          a.tickShown=m.tick;put('pair-race','서버 '+m.phase+' · 틱 '+m.tick+' · 차량 '+m.cars.length+'대 · 증강 단계 '+m.seq+'/4');
        }
      }else if(m.type==='stage'){
        a.phase='PICK';a.offer=m;a.pendingPick=!!m.locked;a.deadline=performance.now()+Math.max(0,m.deadline-m.serverNow);
        updateOffer(a);controls(a);
      }else if(m.type==='selectionState'){
        put('pair-owned','내 보유 증강 '+(m.owned.length?m.owned.join(' · '):'없음')+' / 남은 리롤 '+m.rolls+' / 확정 '+m.committed.length+'회');
        if(!m.active){a.offer=null;el('pair-picks').replaceChildren();put('pair-count','')}
        else if(a.offer&&m.active.lockedCard){a.offer={...a.offer,locked:true};updateOffer(a)}
      }else if(m.type==='telemetry'){telemetry(a,m)}
      else if(m.type==='result'){a.phase='FINISHED';put('state','10랩 종료 · 서버 정산 수신');put('pair-race','서버 FINISHED · 틱 '+m.tick+' · '+m.entries.length+'대 · 총점 '+m.pointsTotal);controls(a)}
    };
  }
  function start(mode){
    if(isBusy())return;let url;
    try{url=endpoint()}catch{put('state','승인된 루트 WSS 주소 또는 로컬 루프백을 입력하세요.');return;}
    if(el('access').value&&url.protocol!=='wss:'){put('state','키는 암호화된 WSS에만 보냅니다.');return;}
    const joinCode=el('pair-code').value.trim().toUpperCase();
    if(mode==='guest'&&!/^[2-9A-HJKMNP-TV-Z]{8}$/.test(joinCode)){put('pair-label','방 코드 8자리를 입력하세요.');return}
    clear();const a={pair:true,mode,url,joinCode,online:false,socket:null,resume:null,phase:'LOBBY',
      tickShown:-12,pending:new Map(),rtts:[],serial:0,drops:0,sentInLobby:0,lastPing:-Infinity};
    if(!claim(a,mode))return;current=a;put('results','이 기기 측정 전');put('room','두 기기 방의 서버 계측 대기');open(a,false);
  }
  el('pair-create').onclick=()=>start('host');el('pair-join').onclick=()=>start('guest');
  el('pair-ready').onclick=()=>{if(current?.online){button('pair-ready',false);send(current,{type:'ready'})}};
  el('pair-drop').onclick=()=>{if(current?.online)lost(current)};
  el('pair-resume').onclick=()=>{if(current?.resume&&!current.socket)open(current,true)};
  el('pair-forget').onclick=()=>{if(current&&!current.socket)done(current,'이 기기의 재접속 정보를 놓았습니다. 새 시험을 시작할 수 있습니다.')};
  el('pair-end').onclick=()=>{
    const a=current;if(!a?.online||!a.host||a.ending)return;
    a.ending=true;controls(a);put('state','서버의 정상 종료 확인 대기 중…');
    send(a,{type:'endDiagnostic',runId:a.resume.runId});
    a.endTimeout=setTimeout(()=>{a.ending=false;lost(a)},4000);
  };
  controls(null);return {clear,suspend(){if(current?.socket)lost(current)}};
};
