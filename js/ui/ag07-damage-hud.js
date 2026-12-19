// 차량 파손 HUD (AG07 시험판, 주소 &damage=1 에서만). 그리기·안내만 하고 경기 계산을 바꾸지 않는다.
// 위치: 왼쪽 미니맵·후방 카메라 묶음 바로 아래. 그 아래에 조향 버튼이 있어 자리가 모자라면 묶음 오른쪽 위로 옮긴다.
// 위치 측정은 표시가 바뀌는 순간·화면 크기 변경 때만 한다(매 프레임 DOM 측정 없음).
import { damageOf, damageNotices, DAMAGE_PARTS, DAMAGE_PART_LABELS } from '../sim/damage.js';

// 색만으로 구분하지 않게 단계마다 기호와 글자를 함께 쓴다(제안).
export const STAGE_MARK = Object.freeze({ ok: '', minor: '△', moderate: '◆', severe: '✕' });
const SHORT = Object.freeze({ frontWing: 'F윙', rearWing: 'R윙', sidepod: '사이드', suspension: '서스' });
const STAT_ORDER = ['grip', 'yawGripMargin', 'vmax', 'steerRise', 'maxYaw', 'spinDamp'];
const STAT_LABEL = Object.freeze({ grip: '코너링 그립', yawGripMargin: '고속 코너 그립', vmax: '최고속도', steerRise: '조향 반응', maxYaw: '회전 한계', spinDamp: '자세 안정성' });
const pct = (v) => (v < 0 ? '−' : '+') + Math.abs(v).toLocaleString('ko-KR', { maximumFractionDigits: 1 }) + '%';
const STAGE_LABEL = Object.freeze({ ok: '정상', minor: '경미', moderate: '중간', severe: '심각' });

// 순수: 파손 상태 → 화면 글자. damage 는 damageOf() 결과.
export function damageHudState(damage, showResidual=false) {
  if (!damage || (!damage.damaged && !(showResidual && DAMAGE_PARTS.some(p=>damage.parts[p]>0)))) return { hidden: true, parts: [], effects: [], key: 'none' };
  const parts = DAMAGE_PARTS.map((p) => ({ part: p, label: DAMAGE_PART_LABELS[p], short: SHORT[p], stage: damage.stages[p], stageLabel: STAGE_LABEL[damage.stages[p]], mark: STAGE_MARK[damage.stages[p]], value: damage.parts[p] }));
  const effects = STAT_ORDER.filter((k) => damage.performance[k] !== undefined).map((k) => ({ stat: k, label: STAT_LABEL[k], pct: damage.performance[k], text: STAT_LABEL[k] + ' ' + pct(damage.performance[k]) }));
  return { hidden: false, parts, effects, key: parts.map((x) => x.value).join(',') + '|' + effects.map((e) => e.pct).join(',') };
}
// 순수: 단계 상승 알림 글자. 예) '프론트 윙 손상 · 코너링 그립 −6%'
export function damageNoticeText(n) {
  const fx = n.effects.map((e) => e.label + ' ' + pct(e.pct)).join(' · ');
  return `${n.label} ${n.stage === 'severe' ? '심각 손상' : n.stage === 'moderate' ? '손상' : '경미 손상'}${fx ? ' · ' + fx : ''}`;
}

const SVG = 'http://www.w3.org/2000/svg';
// 위에서 본 단순한 차 실루엣(앞 = 위). 부위마다 data-part 로 색을 칠한다.
function silhouette(doc) {
  const svg = doc.createElementNS(SVG, 'svg');
  svg.setAttribute('viewBox', '0 0 40 76');
  svg.setAttribute('class', 'ag07-damage-car');
  svg.setAttribute('aria-hidden', 'true');
  const shape = (tag, attrs, part) => {
    const n = doc.createElementNS(SVG, tag);
    for (const [k, v] of Object.entries(attrs)) n.setAttribute(k, v);
    if (part) n.dataset.part = part;
    svg.append(n);
    return n;
  };
  shape('path', { d: 'M17 6h6l2 14 3 6v24l-3 8v10h-10v-10l-3-8V26l3-6z', class: 'ag07-damage-body' });
  shape('rect', { x: 4, y: 1, width: 32, height: 6, rx: 1.5 }, 'frontWing');
  shape('rect', { x: 6, y: 68, width: 28, height: 6, rx: 1.5 }, 'rearWing');
  shape('rect', { x: 7, y: 30, width: 6, height: 20, rx: 2 }, 'sidepod');
  shape('rect', { x: 27, y: 30, width: 6, height: 20, rx: 2 }, 'sidepod');
  for (const [x, y] of [[1, 12], [33, 12], [1, 54], [33, 54]]) shape('rect', { x, y, width: 6, height: 11, rx: 1.5 }, 'suspension');
  return svg;
}

export function mountAG07DamageHud({ root, race, carId, repairApi=null }) {
  const doc = root.ownerDocument;
  const panel = doc.createElement('aside');
  panel.className = 'ag07-damage';
  panel.hidden = true;
  panel.setAttribute('aria-label', '내 차 파손 상태');
  const car = silhouette(doc);
  const list = doc.createElement('div');
  list.className = 'ag07-damage-list';
  const notice = doc.createElement('p');
  notice.className = 'ag07-damage-notice';
  notice.hidden = true;
  notice.setAttribute('role', 'status');
  const meter=doc.createElement('div'), meterLabel=doc.createElement('span'), bar=doc.createElement('progress');
  meter.className='ag07-clean-meter';meter.hidden=true;bar.max=100;bar.setAttribute('aria-label','클린 주행 복구 진행률');meter.append(meterLabel,bar);
  panel.append(car, list, meter, notice);
  root.append(panel);
  let key = '', noticeCursor = 0, noticeUntil = 0, lastCue = -Infinity, cueSeq = 0, detailKey = '';
  const readRepair=()=>repairApi?.readRepair(race,carId)??null;
  const mode=repairApi?.readRepairMode(race);
  const basic=mode==='auto'||mode==='both',emergency=mode==='emergency'||mode==='both';
  let repairAt=-1,repairView=null,meterKey='',lastEvent=null,noticeSource='';
  const cleanReason = why=>why==='severe-wall'?'단독 벽 충돌':'중대 충돌';
  const fmt=n=>Number(n).toLocaleString('ko-KR',{maximumFractionDigits:1});
  const nodes = new Map([...car.querySelectorAll('[data-part]')].map((n) => [n, n.dataset.part]));

  function place() {
    if (panel.hidden) return;
    const hud = root.querySelector('#view3d-left-hud');
    const pad = doc.getElementById('pads')?.querySelector('[data-control="left"]');
    const hr = hud?.getClientRects().length ? hud.getBoundingClientRect() : null;
    const left = hr ? hr.left : 10, top = hr ? hr.bottom + 4 : 62, width = hr ? Math.max(120, hr.width) : 164;
    const padTop = pad?.getClientRects().length ? pad.getBoundingClientRect().top : doc.documentElement.clientHeight;
    const room = padTop - top - 6;
    if (room >= 30) { // 미니맵·후방 묶음 바로 아래, 같은 폭
      panel.dataset.place = 'below';
      panel.dataset.size = room < 64 ? 'small' : 'full';
      panel.style.left = left + 'px'; panel.style.top = top + 'px'; panel.style.width = width + 'px';
      panel.style.maxHeight = room + 'px'; panel.style.bottom = '';
    } else { // 낮은 휴대폰: 아래 자리가 없으면 후방 화면 오른쪽 아래 모서리에 작은 아이콘만(가운데 시야·버튼 밖)
      panel.dataset.place = 'side';
      panel.dataset.size = 'icon';
      panel.style.left = (hr ? hr.right + 4 : 10) + 'px';
      panel.style.top = ''; panel.style.width = ''; panel.style.maxHeight = '';
      panel.style.bottom = (doc.documentElement.clientHeight - (hr ? hr.bottom : 200)) + 'px';
    }
  }
  doc.defaultView?.addEventListener('resize', place, { passive: true });
  // 미니맵·후방 카메라 묶음의 크기가 바뀔 때(지도 첫 그리기, 후방 카메라 켬·끔) 다시 잰다. 매 프레임 측정은 하지 않는다.
  const RO = doc.defaultView?.ResizeObserver;
  if (RO) { const ro = new RO(() => place()); const hud = root.querySelector('#view3d-left-hud'); if (hud) ro.observe(hud); }

  function render(state) {
    for (const [n, part] of nodes) n.dataset.stage = state.parts.find((x) => x.part === part)?.stage ?? 'ok';
    const rows = state.parts.filter((x) => x.value > 0).map((x) => {
      const row = doc.createElement('span');
      row.dataset.stage = x.stage;
      row.textContent = `${x.mark} ${x.short} ${x.stageLabel}`;
      row.title = `${x.label} ${x.stageLabel} (${x.value})`;
      return row;
    });
    const fx = doc.createElement('small');
    fx.textContent = state.effects.map((e) => e.text).join(' · ');
    const worst = ['severe', 'moderate', 'minor'].find((st) => state.parts.some((x) => x.stage === st))??'ok';
    const badge = doc.createElement('b');
    badge.className = 'ag07-damage-badge';
    badge.dataset.stage = worst;
    badge.textContent = `${STAGE_MARK[worst]}${STAGE_LABEL[worst]}`;
    list.replaceChildren(badge, ...rows, fx);
    panel.setAttribute('aria-label', '내 차 파손: ' + state.parts.filter((x) => x.stage !== 'ok').map((x) => `${x.label} ${x.stageLabel}`).join(', ') + '. ' + fx.textContent);
  }

  // 매 프레임: 파손 상태가 바뀔 때만 DOM 을 고친다. live 가 아니면(정지·선택·결과) 새 알림 소리를 내지 않는다.
  function update({ live = true, now = 0, shown = true } = {}) {
    if(repairApi && (repairAt!==race.tick||!live)){repairAt=race.tick;repairView=readRepair();}
    const state = damageHudState(damageOf(race, carId), !!repairView);
    const target=repairView?.target,percent=Math.floor(100*Math.max(0,Math.min(1,repairView?.fraction??0)));
    const event=repairView?.history?.at(-1);
    const eventKey=event?[event.tick,event.type,event.part,event.before,event.after,event.reason].join('|'):null;
    const fresh=eventKey&&eventKey!==lastEvent&&race.tick-event.tick<=8;
    lastEvent=eventKey;
    const meterNow=basic&&target&&!state.hidden?target+':'+percent:'';
    if(meterKey!==meterNow){meterKey=meterNow;meter.hidden=!meterNow;
      if(meterNow){meterLabel.textContent=SHORT[target]+' 복구 '+percent+'%';bar.value=percent;}}
    let repairCue=null;
    if(fresh && live && (event.type==='auto'||event.type==='reset')){
      notice.textContent=event.type==='reset'?cleanReason(event.reason)+' · 복구 진행도 초기화':
        DAMAGE_PART_LABELS[event.part]+' 복구 · '+fmt(event.before)+' → '+fmt(event.after);
      notice.dataset.stage=event.type==='reset'?'reset':'repair';notice.hidden=false;
      noticeUntil=now+1350;noticeSource='repair';
      if(event.type==='auto')repairCue={kind:'augment',type:'repair',token:'repair:'+eventKey};
    }
    const toastOnly=state.hidden && live && now<noticeUntil && noticeSource==='repair';
    const wantHidden = (!toastOnly&&state.hidden) || !shown;
    if(panel.dataset.toast!==String(!!toastOnly))panel.dataset.toast=String(!!toastOnly);
    if (state.key !== key) { key = state.key; if (!state.hidden) render(state); }
    if (panel.hidden !== wantHidden) { panel.hidden = wantHidden; place(); }
    // 단계 상승 알림: 내 차만, 같은 부위 같은 단계는 한 번(damage.js 가 단계 상승 때만 기록)
    const all = damageNotices(race);
    const mine = [];
    for (; noticeCursor < all.length; noticeCursor += 1) if (all[noticeCursor].carId === carId) mine.push(all[noticeCursor]);
    let cue = null;
    if (mine.length && live) {
      const n = mine.at(-1);
      noticeSource='damage';notice.textContent = damageNoticeText(n)+(fresh&&event.type==='reset'?' · 복구 진행도 초기화':'');
      notice.dataset.stage = n.stage;
      notice.hidden = false;
      noticeUntil = now + 2400;
      if (now - lastCue > 1500) { lastCue = now; cue = { kind: 'augment', type: 'other', token: 'damage:' + (++cueSeq) }; }
    }
    if(!notice.hidden&&(!live||now>=noticeUntil))notice.hidden=true;
    const repairToast=!notice.hidden&&(noticeSource==='repair'||notice.textContent.includes('복구 진행도 초기화'));
    if(panel.dataset.repairToast!==String(repairToast))panel.dataset.repairToast=String(repairToast);
    return cue ?? repairCue;
  }

  // 일시정지 메뉴 첫 화면에 부위별 상세(상태·손실). 모든 경로에서 읽기 전용이다.
  let detail = null;
  function syncDetail() {
    const home = root.querySelector('#ag06-pause-menu .ag06-menu-page-home');
    if (!home) return;
    const damage = damageOf(race, carId);
    const rv=readRepair(),distance=Number.isFinite(rv?.remainingMeters)?Math.ceil(rv.remainingMeters):null;
    const k=JSON.stringify([damage?.parts??null,rv?.target,distance,rv?.emergencyUses,rv?.lastReset]);
    if (detail && detail.isConnected && k === detailKey) return;
    detailKey = k;
    if (!detail || !detail.isConnected) {
      detail = doc.createElement('section');
      detail.className = 'ag07-damage-detail';
      home.append(detail);
    }
    const state = damageHudState(damage,!!rv);
    const title = doc.createElement('h3');
    title.textContent = '차량 상태';
    const rows = DAMAGE_PARTS.map((p) => {
      const x = state.parts.find((y) => y.part === p) ?? { stage: 'ok', stageLabel: '정상', mark: '', value: 0, label: DAMAGE_PART_LABELS[p] };
      const row = doc.createElement('p');
      row.dataset.stage = x.stage;
      const name = doc.createElement('span'); name.textContent = x.label;
      const st = doc.createElement('strong'); st.textContent = `${x.mark} ${x.stageLabel}`.trim();
      const val = doc.createElement('small'); val.textContent = `파손 ${Math.round(x.value)} / 100`;
      row.append(name, st, val);
      return row;
    });
    const fx = doc.createElement('p');
    fx.className = 'ag07-damage-effects';
    fx.textContent = state.effects.length ? '현재 손실: ' + state.effects.map((e) => e.text).join(' · ') : '현재 손실 없음';
    const extra=[];
    if(rv){
      const add=text=>{const p=doc.createElement('p');p.textContent=text;extra.push(p);};
      if(basic&&rv.target&&distance!==null)add('클린 주행 복구: '+DAMAGE_PART_LABELS[rv.target]+' · '+fmt(rv.meters)+'m 진행 · '+distance+'m 남음');
      if(rv.lastReset?.reason)add('최근 진행도 초기화: '+cleanReason(rv.lastReset.reason));
      if(emergency)add('긴급 정비 사용: '+rv.emergencyUses+' / 2회');
    }
    detail.replaceChildren(title, ...rows, fx,...extra);
  }
  return { update, syncDetail, place, node: panel };
}
