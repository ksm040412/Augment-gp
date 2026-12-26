// Explicit user-opened overlay. It does not pause the authority, send packets or record a replay.
const fmt=(n,unit='')=>Number.isFinite(n)?Number(n.toFixed(2))+unit:'—';
export function diagnosticPanel(read){
  const trigger=document.createElement('button'),panel=document.createElement('section');
  trigger.id='o1-quality';trigger.type='button';trigger.textContent='진단';trigger.setAttribute('aria-controls','o1-quality-panel');trigger.setAttribute('aria-expanded','false');
  document.querySelector('#o1-stage header nav').append(trigger);
  panel.id='o1-quality-panel';panel.dataset.scroll='';panel.setAttribute('aria-label','주행 품질 진단');panel.hidden=true;
  panel.innerHTML='<header><b>주행 품질 진단</b><button type="button" data-close>닫기</button></header><p>경기를 멈추지 않습니다. 최근 주행 표본 기준.</p><pre data-values></pre><button type="button" data-copy>결과 복사</button><span data-status role="status"></span><textarea hidden readonly aria-label="복사용 진단 결과"></textarea>';
  document.body.append(panel);const values=panel.querySelector('pre'),status=panel.querySelector('[data-status]'),fallback=panel.querySelector('textarea');
  function refresh(){if(panel.hidden)return;
    const r=read(),v=r.view,w=r.screen,s=r.server,k=r.correction,p=r.rttMs,a=v.arrivalIntervalsMs;
    values.textContent=[
      (r.endpoint??'서버 미선택')+' · '+r.phase,
      '화면 제출 '+fmt(v.submissionFps,' FPS')+' · 프레임 간격 p95 '+fmt(v.submittedIntervalsMs.p95,'ms')+' · 100ms 초과 '+v.submitGapsOver100ms+'회',
      w?'화면 '+w.widthPx+'×'+w.heightPx+' (배율 '+fmt(w.deviceRatio)+') · 그리는 해상도 '+w.renderWidth+'×'+w.renderHeight:'화면 —',
      w?'화질 단계 '+w.qualityLevel+' (0이 원래 화질) · 해상도 상한 '+w.resolutionCap+' · 후방 거울 '+(w.mirrorAutoOff?'자동으로 끔':w.mirror?'켬':'끔')+(w.loweringNoGain?' · 화질을 '+(w.qualityLevel?'더 ':'')+'낮춰도 빨라지지 않음':''):'화질 —',
      'RTT 평균 / 중앙 / p95 / 최대 (ms): '+[p.mean,p.median,p.p95,p.max].map(n=>fmt(n)).join(' / '),
      '연속 RTT 차이 평균 '+fmt(p.jitter,'ms')+' · 표본 '+p.n,
      '스냅샷 수신 간격 p50 / p95 / 최대 (ms): '+[a.median,a.p95,a.max].map(n=>fmt(n)).join(' / '),
      '수신 150ms 초과 '+v.arrivalGapsOver150ms+'회 · 정체 후 몰림 '+v.lateThenBurstCount+'회 · 서버 송신 간격 p95 '+fmt(v.serverStampIntervalsMs.p95,'ms'),
      '서버 물리 '+fmt(s.physicsHz,' Hz')+' · 스냅샷 '+fmt(s.snapshotHz,' Hz')+' · 서버가 버린 시간 '+fmt(s.droppedMs,'ms'),
      '이 좌석 수신 / 송신 '+r.localApplicationBytes.rx+' / '+r.localApplicationBytes.tx+' B · 끊김 '+r.disconnects+'회',
      '상대 차 튐(30cm 초과) '+fmt(k.rivalSkipsOver30cm)+'회 · 최대 '+fmt(k.rivalMaxSkipM,'m')+' · 자료가 비어 멈춘 횟수 '+fmt(k.interpolationStops)+'회',
      '상대 차 작은 덜컥임(5cm 초과) '+fmt(k.rivalJoltOver5cmPercent,'%'),
      '10cm 초과 보정 '+fmt(k.over10cm)+'회 · 최근 / 최대 '+fmt(k.lastM,'m')+' / '+fmt(k.maxM,'m')+' · 강제 재설정 '+fmt(k.hardResets)+'회',
      '그중 충돌 때 '+fmt(k.impacts)+'회 · 최대 '+fmt(k.impactMaxM,'m'),
      '마지막 화면 / 스냅샷 경과 '+fmt(v.lastSubmitAgeMs,'ms')+' / '+fmt(v.lastSnapAgeMs,'ms'),
      '화면 제출은 GPU·디스플레이 완료 시점이 아니며, 수신 지연에는 브라우저 정체도 포함됩니다.',
    ].join('\n');
  }
  function toggle(show){
    panel.hidden=!show;trigger.setAttribute('aria-expanded',String(show));fallback.hidden=true;status.textContent='';
    if(show){refresh();panel.querySelector('[data-close]').focus();}else (lobby.hidden?trigger:lobbyTrigger).focus();
  }
  const lobby=document.getElementById('o1-lobby'),lobbyTrigger=document.createElement('button');
  lobbyTrigger.type='button';lobbyTrigger.textContent='주행 진단 결과';lobbyTrigger.setAttribute('aria-controls',panel.id);
  lobbyTrigger.id='o1-diag-open';document.getElementById('o1-note').after(lobbyTrigger);
  lobbyTrigger.onclick=()=>toggle(true);trigger.onclick=()=>toggle(panel.hidden);panel.querySelector('[data-close]').onclick=()=>toggle(false);
  panel.onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();toggle(false);}};
  panel.querySelector('[data-copy]').onclick=async()=>{
    const data=JSON.stringify(read(),null,2);
    try{await navigator.clipboard.writeText(data);status.textContent=' 복사했습니다.';}
    catch{fallback.value=data;fallback.hidden=false;fallback.focus();fallback.select();status.textContent=' 선택한 내용을 직접 복사하세요.';}
  };
  return {refresh,add:node=>panel.append(node),close(){if(!panel.hidden)toggle(false);}};
}
